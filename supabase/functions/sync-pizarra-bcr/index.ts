// ==============================================================================
// LANDA360 — SUPABASE EDGE FUNCTION: sync-pizarra-bcr
// Lee precios diarios directamente desde la Cámara Arbitral de Cereales (BCR)
// https://www.cac.bcr.com.ar/es/precios-de-pizarra + DolarAPI (Oficial / MEP)
// y opcionalmente actualiza stock_pizarra_precios en PostgreSQL.
// ==============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

type CultivoGrano = 'Soja' | 'Maíz' | 'Trigo' | 'Girasol' | 'Sorgo' | 'Cebada';

interface CotizacionExtraida {
  cultivo: CultivoGrano;
  precioArsTn: number;
  precioUsdTn: number;
  variacionDiariaPct: number;
  fuente: string;
  fechaCotizacion: string;
}

interface TipoCambioLive {
  bnaDivisaComprador: number;
  oficialBna: number;
  mayorista: number;
  mepBolsa: number;
  enVivo: boolean;
  fuente: string;
  fechaActualizacion: string;
}

/**
 * Parsea un número en formato argentino: "$ 345.500,50" -> 345500.5
 */
function parseNumeroAR(raw: string): number {
  const cleaned = raw
    .replace(/[^\d.,-]/g, '')
    .replace(/\./g, '')
    .replace(',', '.');
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

/**
 * Parsea un número en formato decimal inglés (usado por CAC en los US$ ej: "360.28")
 */
function parseNumeroUSD(raw: string): number {
  const cleaned = raw.replace(/[^\d.,-]/g, '');
  // Si tiene coma decimal y no punto (ej: 360,28) o ambos (1.234,56)
  if (cleaned.includes(',') && (!cleaned.includes('.') || cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.'))) {
    return parseNumeroAR(cleaned);
  }
  const num = parseFloat(cleaned.replace(/,/g, ''));
  return Number.isFinite(num) ? num : 0;
}

/**
 * Obtiene cotizaciones de Dólar Oficial BNA, Mayorista y MEP desde DolarAPI
 */
async function fetchTipoCambio(): Promise<TipoCambioLive> {
  try {
    const res = await fetch('https://dolarapi.com/v1/dolares', {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data: Array<{ casa: string; venta?: number; compra?: number; fechaActualizacion?: string }> =
        await res.json();
      const oficial = data.find((d) => d.casa === 'oficial');
      const mayorista = data.find((d) => d.casa === 'mayorista');
      const bolsa = data.find((d) => d.casa === 'bolsa');

      const mayoristaCompra = Number(mayorista?.compra || mayorista?.venta || oficial?.compra || 1200);
      return {
        bnaDivisaComprador: mayoristaCompra,
        oficialBna: Number(oficial?.venta || oficial?.compra || 1200),
        mayorista: Number(mayorista?.venta || mayorista?.compra || oficial?.compra || 1180),
        mepBolsa: Number(bolsa?.venta || bolsa?.compra || 1250),
        enVivo: true,
        fuente: 'DolarAPI.com (En vivo)',
        fechaActualizacion: oficial?.fechaActualizacion || new Date().toISOString(),
      };
    }
  } catch (err) {
    console.warn('Error consultando DolarAPI:', err);
  }

  return {
    bnaDivisaComprador: 1200,
    oficialBna: 1200,
    mayorista: 1180,
    mepBolsa: 1250,
    enVivo: false,
    fuente: 'Referencia fallback',
    fechaActualizacion: new Date().toISOString(),
  };
}

/**
 * Extrae cotizaciones EXACTAS (ARS/tn, US$/tn y TC BNA Divisas Comprador) desde cac.bcr.com.ar
 */
function parsearHtmlCAC(
  html: string,
  tcFallback: number
): { cotizaciones: CotizacionExtraida[]; tcBnaDivisaBcr: number | null; fechaPizarra: string | null } {
  const resultados: CotizacionExtraida[] = [];
  const now = new Date().toISOString();

  const cleanHtml = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const fullPlainText = cleanHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

  // 1. Extraer TC BNA Divisas Comprador oficial publicado en la misma pizarra (ej: "$ 1.596,00")
  let tcBnaDivisaBcr: number | null = null;
  const tcMatch = fullPlainText.match(/TC\s+BNA\s+Divisas[^$]{0,50}\$\s*([\d]{1,2}\.\d{3}(?:,\d{1,2})?)/i);
  if (tcMatch) {
    const parsedTc = parseNumeroAR(tcMatch[1]);
    if (parsedTc >= 500 && parsedTc <= 20000) {
      tcBnaDivisaBcr = parsedTc;
    }
  }

  // 2. Extraer fecha oficial de la pizarra (ej: "Precios Pizarra del día 27/11/2026")
  let fechaPizarra: string | null = null;
  const fechaMatch = fullPlainText.match(/Precios\s+Pizarra\s+del\s+d[íi]a\s+(\d{2}\/\d{2}\/\d{4})/i);
  if (fechaMatch) {
    const [dd, mm, yyyy] = fechaMatch[1].split('/');
    fechaPizarra = `${yyyy}-${mm}-${dd}T18:00:00.000Z`;
  }

  const tcConversion = tcBnaDivisaBcr || tcFallback;

  const cultivosConfig: Array<{ cultivo: CultivoGrano; slug: string; regexNombre: RegExp }> = [
    { cultivo: 'Soja', slug: 'soja', regexNombre: /board-soja|>Soja<|\bSOJA\b/i },
    { cultivo: 'Maíz', slug: 'maiz', regexNombre: /board-maiz|>Ma[íi]z<|\bMA[ÍI]Z\b/i },
    { cultivo: 'Trigo', slug: 'trigo', regexNombre: /board-trigo|>Trigo<|\bTRIGO\b/i },
    { cultivo: 'Girasol', slug: 'girasol', regexNombre: /board-girasol|>Girasol<|\bGIRASOL\b/i },
    { cultivo: 'Sorgo', slug: 'sorgo', regexNombre: /board-sorgo|>Sorgo<|\bSORGO\b/i },
  ];

  for (const cfg of cultivosConfig) {
    const candidatosIndices: number[] = [];
    const boardRegex = new RegExp(`board-${cfg.slug}\\b`, 'gi');
    for (const m of cleanHtml.matchAll(boardRegex)) {
      if (m.index !== undefined) candidatosIndices.push(m.index);
    }
    const globalNombre = new RegExp(cfg.regexNombre.source, 'gi');
    for (const m of cleanHtml.matchAll(globalNombre)) {
      if (m.index !== undefined) candidatosIndices.push(m.index);
    }

    let precioArs = 0;
    let precioUsdDirecto = 0;
    let variacion = 0;
    let esEstimativo = false;

    for (const startIdx of candidatosIndices) {
      const ventana = cleanHtml.slice(startIdx, startIdx + 1200);
      const textoPlano = ventana.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

      // Detectar precio oficial en pesos argentinos ($295.000,00 o (E) $271.320,00)
      const priceMatches = [...textoPlano.matchAll(/\$\s*([\d]{2,3}(?:\.\d{3})+(?:,\d{1,2})?)/g)];
      for (const pm of priceMatches) {
        const val = parseNumeroAR(pm[1]);
        if (val >= 50000 && val <= 5000000) {
          precioArs = val;
          break;
        }
      }

      if (precioArs > 0) {
        esEstimativo = /S\/C|\(E\)/i.test(textoPlano);

        // Extraer el US$ directo publicado por la CAC (ej: "US$ 360.28" o "US$ (E) 170.00")
        const usdMatch = textoPlano.match(/US\$\s*(?:\(E\)\s*)?([\d]{2,4}(?:[.,]\d{1,2})?)/i);
        if (usdMatch) {
          const parsedUsd = parseNumeroUSD(usdMatch[1]);
          if (parsedUsd >= 50 && parsedUsd <= 2500) {
            precioUsdDirecto = parsedUsd;
          }
        }

        // Buscar variación porcentual si estuviera presente
        const varMatch = textoPlano.match(/([+-]?\d{1,2}[.,]\d{1,2})\s*%/);
        if (varMatch) {
          variacion = parseNumeroAR(varMatch[1]);
        }
        break;
      }
    }

    if (precioArs <= 0) continue;

    // Priorizar el US$ exacto de la pizarra; si no figura, usar TC BNA Divisas Comprador oficial
    const precioUsd =
      precioUsdDirecto > 0
        ? Number(precioUsdDirecto.toFixed(2))
        : tcConversion > 0
          ? Number((precioArs / tcConversion).toFixed(2))
          : 0;

    resultados.push({
      cultivo: cfg.cultivo,
      precioArsTn: Number(precioArs.toFixed(2)),
      precioUsdTn: precioUsd,
      variacionDiariaPct: Number(variacion.toFixed(2)),
      fuente: esEstimativo ? 'CAC BCR Rosario (Estimativo)' : 'CAC BCR Rosario (Oficial)',
      fechaCotizacion: fechaPizarra || now,
    });
  }

  return { cotizaciones: resultados, tcBnaDivisaBcr, fechaPizarra };
}

/**
 * Fallback secundario a feed JSON comunitario si CAC bloquea o está en mantenimiento
 */
async function fetchFallbackGranosAr(tcOficial: number): Promise<CotizacionExtraida[]> {
  try {
    const res = await fetch('https://granosar.lfcaucino.workers.dev/api/v1/pizarra');
    if (!res.ok) return [];
    const json = await res.json();
    const granos = json?.granos || json?.data || {};
    const tc = Number(json?.tipo_cambio_bna_divisas || tcOficial || 1200);
    const fecha = json?.fecha ? new Date(json.fecha).toISOString() : new Date().toISOString();

    const map: Array<[CultivoGrano, string]> = [
      ['Soja', 'soja'],
      ['Maíz', 'maiz'],
      ['Trigo', 'trigo'],
      ['Girasol', 'girasol'],
      ['Sorgo', 'sorgo'],
      ['Cebada', 'cebada'],
    ];

    const out: CotizacionExtraida[] = [];
    for (const [cultivo, key] of map) {
      const entry = granos[key];
      if (entry && (entry.ars_tn || entry.usd_tn)) {
        const ars = Number(entry.ars_tn || Number(entry.usd_tn) * tc);
        const usd = Number(entry.usd_tn || ars / tc);
        out.push({
          cultivo,
          precioArsTn: Math.round(ars),
          precioUsdTn: Number(usd.toFixed(2)),
          variacionDiariaPct: Number((entry.variacion_pct_vs_rueda_anterior || 0).toFixed(2)),
          fuente: 'Pizarra BCR (vía granos.ar)',
          fechaCotizacion: fecha,
        });
      }
    }
    return out;
  } catch {
    return [];
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    let body: { tenant_id?: string; sync_all_tenants?: boolean } = {};
    if (req.method === 'POST') {
      try {
        body = await req.json();
      } catch {
        body = {};
      }
    }

    // 1. Obtener Tipo de Cambio real (DolarAPI)
    const tipoCambio = await fetchTipoCambio();

    // 2. Consultar directamente https://www.cac.bcr.com.ar/es/precios-de-pizarra
    let cotizaciones: CotizacionExtraida[] = [];
    let origenPrincipal = 'CAC BCR Rosario (Oficial)';

    try {
      const cacRes = await fetch('https://www.cac.bcr.com.ar/es/precios-de-pizarra', {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'es-AR,es;q=0.9',
        },
      });

      if (cacRes.ok) {
        const html = await cacRes.text();
        const parsed = parsearHtmlCAC(html, tipoCambio.bnaDivisaComprador);
        cotizaciones = parsed.cotizaciones;
        if (parsed.tcBnaDivisaBcr) {
          tipoCambio.bnaDivisaComprador = parsed.tcBnaDivisaBcr;
        }
      }
    } catch (err) {
      console.warn('Error consultando cac.bcr.com.ar:', err);
    }

    // 3. Si CAC no devolvió cotizaciones (ej: día sin pizarra o cambio de DOM), intentar fallback
    if (cotizaciones.length === 0) {
      cotizaciones = await fetchFallbackGranosAr(tipoCambio.oficialBna);
      if (cotizaciones.length > 0) {
        origenPrincipal = 'Pizarra BCR (vía granos.ar)';
      }
    }

    // 4. Persistir en Supabase si se solicitó tenant_id o sync_all_tenants (cron diario)
    let filasActualizadas = 0;
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (cotizaciones.length > 0 && supabaseUrl && serviceRoleKey) {
      const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);
      let tenantIds: string[] = [];

      if (body.sync_all_tenants) {
        const { data: tenants } = await supabaseAdmin.from('tenants').select('id').eq('activo', true);
        tenantIds = (tenants || []).map((t: { id: string }) => t.id);
      } else if (body.tenant_id) {
        tenantIds = [body.tenant_id];
      }

      const now = new Date().toISOString();
      for (const tid of tenantIds) {
        const rows = cotizaciones.map((c) => ({
          tenant_id: tid,
          cultivo: c.cultivo,
          precio_usd_tn: c.precioUsdTn,
          precio_ars_tn: c.precioArsTn,
          variacion_diaria_pct: c.variacionDiariaPct,
          fuente: c.fuente,
          fecha_cotizacion: c.fechaCotizacion,
          updated_at: now,
        }));

        const { error } = await supabaseAdmin
          .from('stock_pizarra_precios')
          .upsert(rows, { onConflict: 'tenant_id,cultivo' });

        if (!error) filasActualizadas += rows.length;
      }
    }

    return new Response(
      JSON.stringify({
        ok: cotizaciones.length > 0,
        fuente: cotizaciones.length > 0 ? origenPrincipal : 'Sin datos externos disponibles',
        fecha: new Date().toISOString(),
        tipoCambio,
        cotizaciones,
        filasActualizadas,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : 'Error interno en sync-pizarra-bcr',
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
