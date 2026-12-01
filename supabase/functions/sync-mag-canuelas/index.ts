// ==============================================================================
// LANDA360 — SUPABASE EDGE FUNCTION: sync-mag-canuelas (FN-5.7)
// Obtiene cotizaciones reales de Hacienda en Pie del Mercado Agroganadero (MAG)
// Prioridad 1: API JSON normalizada consignatarias.com.ar/api/precios (INMAG + categorías)
// Prioridad 2: Scraping directo de mercadoagroganadero.com.ar (soporta formato con y sin punto de miles)
// + DolarAPI para expresar precios en ARS/kg y USD/kg.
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

function parseNumFlexible(raw: string | number): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  const s = String(raw || '').replace(/[^\d.,-]/g, '').trim();
  if (!s) return 0;
  // Formato argentino con coma decimal (ej: 2.850,50 o 2850,50)
  if (s.includes(',') && (!s.includes('.') || s.lastIndexOf(',') > s.lastIndexOf('.'))) {
    const n = parseFloat(s.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : 0;
  }
  // Formato con punto de miles sin decimales (ej: 2.850)
  if (/^\d{1,2}\.\d{3}$/.test(s)) {
    const n = parseFloat(s.replace(/\./g, ''));
    return Number.isFinite(n) ? n : 0;
  }
  const n = parseFloat(s.replace(/,/g, ''));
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

/**
 * Prioridad 1: API JSON de consignatarias.com.ar/api/precios (datos oficiales MAG Cañuelas)
 */
async function fetchConsignatariasApi(tc: number): Promise<{ items: HaciendaItem[]; debug: string }> {
  try {
    const res = await fetch('https://www.consignatarias.com.ar/api/precios', {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Landa360/1.0 (+https://landa360.com)',
      },
    });
    if (!res.ok) {
      return { items: [], debug: `consignatarias HTTP ${res.status}` };
    }

    const json = await res.json();
    const now = json?.fecha || json?.date || json?.ultima_actualizacion || new Date().toISOString();
    const items: HaciendaItem[] = [];

    // 1. Buscar Índice INMAG / Arrendamiento
    const inmagObj = json?.inmag || json?.data?.inmag || json?.indices?.inmag;
    const inmagVal =
      typeof inmagObj === 'number'
        ? inmagObj
        : parseNumFlexible(inmagObj?.valor ?? inmagObj?.precio ?? inmagObj?.actual ?? inmagObj?.promedio ?? 0);

    if (inmagVal >= 500 && inmagVal <= 25000) {
      items.push({
        categoria: 'Índice Novillo MAG (INMAG)',
        precioArsKg: Number(inmagVal.toFixed(2)),
        precioUsdKg: Number((inmagVal / tc).toFixed(3)),
        variacionPct: Number(parseNumFlexible(inmagObj?.variacion ?? inmagObj?.variacion_pct ?? 0).toFixed(2)),
        fuente: 'MAG Cañuelas (via consignatarias.com.ar)',
        fechaCotizacion: String(now),
      });
    }

    // 2. Buscar categorías (puede venir como objeto o como array)
    const rawCats = json?.categorias || json?.data?.categorias || json?.precios || json?.categories;
    if (Array.isArray(rawCats)) {
      for (const c of rawCats) {
        const nombre = String(c?.nombre || c?.categoria || c?.name || '').trim();
        const precio = parseNumFlexible(c?.promedio ?? c?.precio ?? c?.valor ?? c?.mediana ?? c?.maximo ?? 0);
        if (nombre && precio >= 500 && precio <= 25000) {
          items.push({
            categoria: nombre,
            precioArsKg: Number(precio.toFixed(2)),
            precioUsdKg: Number((precio / tc).toFixed(3)),
            variacionPct: Number(parseNumFlexible(c?.variacion ?? c?.variacion_pct ?? 0).toFixed(2)),
            fuente: 'MAG Cañuelas (via consignatarias.com.ar)',
            fechaCotizacion: String(now),
          });
        }
      }
    } else if (rawCats && typeof rawCats === 'object') {
      for (const [k, v] of Object.entries<any>(rawCats)) {
        const precio =
          typeof v === 'number'
            ? v
            : parseNumFlexible(v?.promedio ?? v?.precio ?? v?.valor ?? v?.mediana ?? v?.actual ?? 0);
        if (precio >= 500 && precio <= 25000) {
          const nombre = String(v?.nombre || k)
            .replace(/_/g, ' ')
            .replace(/\b\w/g, (l) => l.toUpperCase());
          items.push({
            categoria: nombre,
            precioArsKg: Number(precio.toFixed(2)),
            precioUsdKg: Number((precio / tc).toFixed(3)),
            variacionPct: Number(parseNumFlexible(v?.variacion ?? v?.variacion_pct ?? 0).toFixed(2)),
            fuente: 'MAG Cañuelas (via consignatarias.com.ar)',
            fechaCotizacion: String(now),
          });
        }
      }
    }

    return {
      items,
      debug: items.length > 0 ? `consignatarias OK (${items.length})` : `consignatarias JSON keys: ${Object.keys(json || {}).join(',')}`,
    };
  } catch (err) {
    return { items: [], debug: `consignatarias error: ${err instanceof Error ? err.message : String(err)}` };
  }
}

/**
 * Prioridad 2: Scraping directo al portal oficial de MAG Cañuelas
 */
function extraerCategoriasMAGHtml(html: string, tc: number): HaciendaItem[] {
  const now = new Date().toISOString();
  const cleanText = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ');

  const targets: Array<{ categoria: string; regex: RegExp }> = [
    { categoria: 'Índice Novillo MAG (INMAG)', regex: /(?:INMAG|[ÍI]ndice\s+Novillo(?:\s+Arrendamiento)?)/i },
    { categoria: 'Novillito', regex: /\bNOVILLITO[S]?\b/i },
    { categoria: 'Novillo', regex: /\bNOVILLO[S]?\b/i },
    { categoria: 'Vaquillona', regex: /\bVAQUILLONA[S]?\b/i },
    { categoria: 'Vaca', regex: /\bVACA[S]?\b/i },
    { categoria: 'Ternero / Ternera', regex: /\bTERNERO[S]?\b/i },
    { categoria: 'Toro', regex: /\bTORO[S]?\b/i },
  ];

  const items: HaciendaItem[] = [];

  for (const t of targets) {
    for (const m of cleanText.matchAll(new RegExp(t.regex.source, 'gi'))) {
      if (m.index === undefined) continue;
      const slice = cleanText.slice(m.index, m.index + 260);
      // Soporta tanto "2.850,50" como "2850,50" o "2850.50"
      const numMatches = [...slice.matchAll(/\$?\s*([\d]{1,2}\.?\d{3}(?:[.,]\d{1,3})?)/g)];
      const validos = numMatches
        .map((x) => parseNumFlexible(x[1]))
        .filter((v) => v >= 800 && v <= 20000);

      if (validos.length > 0) {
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
    const debugLog: string[] = [];
    let cotizaciones: HaciendaItem[] = [];
    let fuenteFinal = 'Sin rueda activa / fallback manual';

    // 1. Intentar Consignatarias API JSON (MAG Cañuelas normalizado)
    const consRes = await fetchConsignatariasApi(tc);
    debugLog.push(consRes.debug);
    if (consRes.items.length > 0) {
      cotizaciones = consRes.items;
      fuenteFinal = 'MAG Cañuelas (via consignatarias.com.ar)';
    }

    // 2. Fallback: Scraping directo a mercadoagroganadero.com.ar
    if (cotizaciones.length === 0) {
      const urls = [
        'https://www.mercadoagroganadero.com.ar/dll/hacienda1.dll/haciinfo000002',
        'https://www.mercadoagroganadero.com.ar/dll/hacienda2.dll/haciinfo000002',
        'https://www.mercadoagroganadero.com.ar/dll/inicio.dll',
        'https://www.mercadoagroganadero.com.ar/',
      ];

      for (const url of urls) {
        try {
          const res = await fetch(url, {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
              Accept: 'text/html,application/xhtml+xml',
            },
          });
          debugLog.push(`${url} -> HTTP ${res.status}`);
          if (res.ok) {
            const html = await res.text();
            const parsed = extraerCategoriasMAGHtml(html, tc);
            if (parsed.length > cotizaciones.length) {
              cotizaciones = parsed;
              fuenteFinal = 'MAG Cañuelas (Oficial)';
            }
            if (cotizaciones.length >= 4) break;
          }
        } catch (err) {
          debugLog.push(`${url} -> ERR ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }

    // 3. Persistir en Supabase si vino tenant_id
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
        fuente: fuenteFinal,
        tcReferencia: tc,
        cotizaciones,
        debugFuentes: debugLog,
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
