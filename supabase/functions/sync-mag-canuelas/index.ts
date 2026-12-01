// ==============================================================================
// LANDA360 — SUPABASE EDGE FUNCTION: sync-mag-canuelas (FN-5.7)
// Lee cotizaciones en vivo del Mercado Agroganadero de Cañuelas (MAG)
// + DolarAPI para expresar precios de hacienda en ARS/kg y USD/kg.
// ==============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

interface HaciendaItem {
  categoria: string;
  precioArsKg: number;
  precioUsdKg: number;
  variacionPct: number;
  fuente: string;
  fechaCotizacion: string;
}

function parseNumAR(raw: string): number {
  const cleaned = raw.replace(/[^\d.,-]/g, '').replace(/\./g, '').replace(',', '.');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

async function fetchTcOficial(): Promise<number> {
  try {
    const res = await fetch('https://dolarapi.com/v1/dolares/oficial');
    if (res.ok) {
      const json = await res.json();
      return Number(json?.venta || json?.compra || 1600);
    }
  } catch {}
  return 1600;
}

function extraerCategoriasMAG(html: string, tc: number): HaciendaItem[] {
  const now = new Date().toISOString();
  const cleanText = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ');

  const targets: Array<{ categoria: string; regex: RegExp }> = [
    { categoria: 'Novillito (351-390 kg)', regex: /NOVILLITO[S]?[^0-9]{0,40}/i },
    { categoria: 'Novillo (431-460 kg)', regex: /NOVILLO[S]?\s+(?:MED|PES|431|461|LIV)?[^0-9]{0,35}/i },
    { categoria: 'Vaquillona (351-390 kg)', regex: /VAQUILLONA[S]?[^0-9]{0,40}/i },
    { categoria: 'Vaca Buena / Consumo', regex: /VACA[S]?\s+(?:BUENA|CONS|REG)?[^0-9]{0,35}/i },
    { categoria: 'Ternero / Ternera', regex: /TERNERO[S]?[^0-9]{0,40}/i },
    { categoria: 'Toro', regex: /TORO[S]?[^0-9]{0,35}/i },
  ];

  const items: HaciendaItem[] = [];

  for (const t of targets) {
    for (const m of cleanText.matchAll(new RegExp(t.regex.source, 'gi'))) {
      if (m.index === undefined) continue;
      const slice = cleanText.slice(m.index, m.index + 240);
      // Buscar precios por kilo vivo en rango realista ($1.200 a $15.000 ARS/kg)
      const numMatches = [...slice.matchAll(/\$?\s*([\d]{1,2}\.\d{3}(?:,\d{1,3})?)/g)];
      const validos = numMatches
        .map((x) => parseNumAR(x[1]))
        .filter((v) => v >= 1000 && v <= 15000);

      if (validos.length > 0) {
        // Tomar el promedio o el valor más representativo de la fila
        const precioArsKg = Number(validos[validos.length >= 2 ? 1 : 0].toFixed(2));
        items.push({
          categoria: t.categoria,
          precioArsKg,
          precioUsdKg: Number((precioArsKg / tc).toFixed(3)),
          variacionPct: 0,
          fuente: 'MAG Cañuelas (Oficial)',
          fechaCotizacion: now,
        });
        break;
      }
    }
  }

  // Buscar Índice Novillo Arrendamiento
  const idxMatch = cleanText.match(/[ÍI]ndice\s+Novillo[^0-9]{0,60}([\d]{1,2}\.\d{3}(?:,\d{1,3})?)/i);
  if (idxMatch) {
    const val = parseNumAR(idxMatch[1]);
    if (val >= 1000 && val <= 15000) {
      items.unshift({
        categoria: 'Índice Novillo Arrendamiento',
        precioArsKg: Number(val.toFixed(2)),
        precioUsdKg: Number((val / tc).toFixed(3)),
        variacionPct: 0,
        fuente: 'MAG Cañuelas (Oficial)',
        fechaCotizacion: now,
      });
    }
  }

  return items;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    let body: { tenant_id?: string } = {};
    if (req.method === 'POST') {
      try {
        body = await req.json();
      } catch {
        body = {};
      }
    }

    const tc = await fetchTcOficial();
    let cotizaciones: HaciendaItem[] = [];

    const urls = [
      'https://www.mercadoagroganadero.com.ar/dll/hacienda2.dll/haciinfo000002',
      'https://www.mercadoagroganadero.com.ar/dll/hacienda1.dll/haciinfo000011',
      'https://www.mercadoagroganadero.com.ar/',
    ];

    for (const url of urls) {
      try {
        const res = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            Accept: 'text/html,application/xhtml+xml',
          },
        });
        if (res.ok) {
          const html = await res.text();
          const parsed = extraerCategoriasMAG(html, tc);
          if (parsed.length > cotizaciones.length) {
            cotizaciones = parsed;
          }
          if (cotizaciones.length >= 4) break;
        }
      } catch (err) {
        console.warn('Fallo fetch MAG:', url, err);
      }
    }

    // Persistir en Supabase si vino tenant_id
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (cotizaciones.length > 0 && body.tenant_id && supabaseUrl && serviceRoleKey) {
      const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);
      const rows = cotizaciones.map((c) => ({
        tenant_id: body.tenant_id,
        categoria: c.categoria,
        precio_ars_kg: c.precioArsKg,
        precio_usd_kg: c.precioUsdKg,
        variacion_pct: c.variacionPct,
        fuente: c.fuente,
        fecha_cotizacion: c.fechaCotizacion,
      }));
      await supabaseAdmin
        .from('finanzas_cotizaciones_hacienda')
        .upsert(rows, { onConflict: 'tenant_id,categoria' });
    }

    return new Response(
      JSON.stringify({
        ok: cotizaciones.length > 0,
        fuente: cotizaciones.length > 0 ? 'MAG Cañuelas (Oficial)' : 'Sin rueda activa / fallback manual',
        tcReferencia: tc,
        cotizaciones,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : 'Error consultando MAG Cañuelas',
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
