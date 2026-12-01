// ==============================================================================
// LANDA360 — SUPABASE EDGE FUNCTION: sync-mag-canuelas (FN-5.7)
// Consulta vía POST (últimos 7 días: txtFechaIni / txtFechaFin) las tablas HTML
// oficiales de Mercado Agroganadero de Cañuelas (mercadoagroganadero.com.ar)
// con decodificación ISO-8859-1 y parseo de filas <tr>/<td> con decimales.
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
  const s = String(raw || '').replace(/[^\d.,-]/g, '').trim();
  if (!s) return 0;
  if (s.includes(',') && (!s.includes('.') || s.lastIndexOf(',') > s.lastIndexOf('.'))) {
    const n = parseFloat(s.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : 0;
  }
  const n = parseFloat(s.replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function formatFechaDMY(dt: Date): string {
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const yyyy = dt.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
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

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchLatin1(url: string, init: RequestInit): Promise<{ ok: boolean; status: number; html: string }> {
  const res = await fetch(url, init);
  const buf = await res.arrayBuffer();
  const html = new TextDecoder('iso-8859-1').decode(buf);
  return { ok: res.ok, status: res.status, html };
}

/**
 * Parsea tablas reales <tr>/<td> de precios por categoría de MAG Cañuelas.
 */
function parsearTablasMAG(html: string, tc: number): { items: HaciendaItem[]; sampleRows: string[] } {
  const now = new Date().toISOString();
  const cleanHtml = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<select[\s\S]*?<\/select>/gi, '');

  const rows = [...cleanHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  const mapaCategorias = new Map<string, number[]>();
  const sampleRows: string[] = [];

  const normalizarCategoria = (texto: string): string | null => {
    const u = texto.toUpperCase();
    if (/TOTAL|SUBTOTAL|PROMEDIO GENERAL|PROM\.|CATEGORIA|MINIMO|MAXIMO/.test(u)) return null;
    if (/NOVILLITO/.test(u)) return 'Novillito';
    if (/NOVILLO/.test(u)) return 'Novillo';
    if (/VAQUILLONA/.test(u)) return 'Vaquillona';
    if (/TERNER/.test(u)) return 'Ternero / Ternera';
    if (/VACA/.test(u)) return 'Vaca';
    if (/TORO/.test(u)) return 'Toro';
    if (/\bMEJ\b/.test(u)) return 'MEJ';
    return null;
  };

  for (const rowMatch of rows) {
    const cells = [...rowMatch[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => stripTags(c[1]));
    if (cells.length >= 3 && sampleRows.length < 6 && cells.some((c) => /\d/.test(c))) {
      sampleRows.push(cells.slice(0, 6).join(' | '));
    }
    if (cells.length < 4) continue;

    const cat = normalizarCategoria(cells[0]);
    if (!cat) continue;

    const preciosFila: number[] = [];
    for (let i = 1; i < cells.length; i++) {
      const cell = cells[i];
      // Acepta formato decimal argentino ("2.850,50" o "2850,00") o punto decimal ("2850.50")
      if (!/\d[.,]\d{2,3}/.test(cell)) continue;
      const val = parseNumAR(cell);
      if (val >= 1000 && val <= 15000) {
        preciosFila.push(val);
      }
    }

    if (preciosFila.length >= 2) {
      const promedio = preciosFila.length >= 3 ? preciosFila[2] : preciosFila[Math.floor(preciosFila.length / 2)];
      const arr = mapaCategorias.get(cat) || [];
      arr.push(promedio);
      mapaCategorias.set(cat, arr);
    }
  }

  const out: HaciendaItem[] = [];
  for (const [categoria, valores] of mapaCategorias.entries()) {
    const avg = valores.reduce((a, b) => a + b, 0) / valores.length;
    out.push({
      categoria,
      precioArsKg: Number(avg.toFixed(2)),
      precioUsdKg: Number((avg / tc).toFixed(3)),
      variacionPct: 0,
      fuente: 'MAG Cañuelas (Oficial)',
      fechaCotizacion: now,
    });
  }

  return { items: out, sampleRows };
}

function extraerInmagHtml(html: string, tc: number): HaciendaItem | null {
  const cleanHtml = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');

  const rows = [...cleanHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  // Recorrer de abajo hacia arriba o tomar la última fecha válida
  let ultimo: HaciendaItem | null = null;
  for (const rowMatch of rows) {
    const cells = [...rowMatch[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => stripTags(c[1]));
    const rowText = cells.join(' ');
    if (/\d{2}\/\d{2}\/\d{4}/.test(rowText)) {
      for (const cell of cells) {
        if (/\d[\d.]*[.,]\d{2,3}/.test(cell)) {
          const val = parseNumAR(cell);
          if (val >= 1200 && val <= 15000) {
            ultimo = {
              categoria: 'Índice Novillo MAG (INMAG)',
              precioArsKg: Number(val.toFixed(2)),
              precioUsdKg: Number((val / tc).toFixed(3)),
              variacionPct: 0,
              fuente: 'MAG Cañuelas (Oficial)',
              fechaCotizacion: new Date().toISOString(),
            };
            break;
          }
        }
      }
    }
  }
  return ultimo;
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

    // Rango de los últimos 10 días (asegura capturar la última rueda aunque hoy sea lunes/madrugada/feriado)
    const hoy = new Date();
    const desde = new Date(hoy.getTime() - 10 * 86400000);
    const fechaIni = formatFechaDMY(desde);
    const fechaFin = formatFechaDMY(hoy);

    const formBody = new URLSearchParams({
      txtFechaIni: fechaIni,
      txtFechaFin: fechaFin,
      CP: '',
      Filtro: '',
    }).toString();

    const postHeaders = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'text/html,application/xhtml+xml',
      Referer: 'https://www.mercadoagroganadero.com.ar/dll/hacienda1.dll/haciinfo000002',
    };

    let cotizaciones: HaciendaItem[] = [];
    let inmag: HaciendaItem | null = null;
    const debugLog: string[] = [`rango=${fechaIni}..${fechaFin}`];
    let sampleRows: string[] = [];

    // 1. POST con rango de fechas a Precios por Categoría
    const urlsPrecios = [
      'https://www.mercadoagroganadero.com.ar/dll/hacienda2.dll/haciinfo000002',
      'https://www.mercadoagroganadero.com.ar/dll/hacienda1.dll/haciinfo000002',
    ];
    for (const url of urlsPrecios) {
      try {
        const res = await fetchLatin1(url, { method: 'POST', headers: postHeaders, body: formBody });
        debugLog.push(`POST ${url} -> ${res.status} (${res.html.length}B)`);
        if (res.ok) {
          const parsed = parsearTablasMAG(res.html, tc);
          if (parsed.sampleRows.length > 0 && sampleRows.length === 0) sampleRows = parsed.sampleRows;
          if (parsed.items.length > cotizaciones.length) cotizaciones = parsed.items;
          if (cotizaciones.length >= 4) break;
        }
      } catch (e) {
        debugLog.push(`POST precios err: ${String(e)}`);
      }
    }

    // 2. POST con rango de fechas a Índice INMAG (haciinfo000011)
    const urlsInmag = [
      'https://www.mercadoagroganadero.com.ar/dll/hacienda2.dll/haciinfo000011',
      'https://www.mercadoagroganadero.com.ar/dll/hacienda1.dll/haciinfo000011',
    ];
    for (const url of urlsInmag) {
      try {
        const resIdx = await fetchLatin1(url, { method: 'POST', headers: postHeaders, body: formBody });
        debugLog.push(`POST inmag ${url} -> ${resIdx.status}`);
        if (resIdx.ok) {
          inmag = extraerInmagHtml(resIdx.html, tc);
          if (inmag) break;
        }
      } catch (e) {
        debugLog.push(`POST inmag err: ${String(e)}`);
      }
    }

    if (inmag) {
      cotizaciones = [inmag, ...cotizaciones.filter((c) => c.categoria !== inmag!.categoria)];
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
        fuente: cotizaciones.length > 0 ? 'MAG Cañuelas (Oficial)' : 'Sin tabla de rueda en rango',
        tcReferencia: tc,
        cotizaciones,
        debugFuentes: debugLog,
        ...(cotizaciones.length === 0 ? { sampleRows } : {}),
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
