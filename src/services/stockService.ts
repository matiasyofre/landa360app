// ==============================================================================
// LANDA360: SERVICIO INTEGRADO DE MÓDULO 4 - STOCK DE GRANOS & GALPÓN
// Algoritmos oficiales: Mermas SAGyP (Res. 1075/94), Valuación Pizarra BCR,
// Costo Promedio Ponderado (PPP), Cruce con OTs de M2 y Auditoría Inmutable.
// ==============================================================================

import { supabase } from '../config/supabase';
import { isValidUUID } from './tenantRbacService';
import { agricolaService } from './agricolaService';
import {
  SiloAcopio,
  CotizacionPizarra,
  MovimientoGrano,
  InsumoGalpon,
  InsumoConCompromiso,
  MovimientoInsumo,
  PedidoReposicion,
  AjusteAuditoriaGalpon,
  CultivoGrano,
  EstadoConservacionSilo,
  CalculoMermaSAGyP,
  MotivoAjusteInventario,
  TipoMovimientoGrano,
  TABLA_SAGYP,
} from '../types/stock';

const keyFor = (base: string, tenantId: string) => `landa360_m4_${base}_${tenantId || 'default'}`;

// Cotizaciones base iniciales de referencia (editables manualmente o sincronizables vía API)
const DEFAULT_PIZARRA_BCR: Omit<CotizacionPizarra, 'id' | 'tenantId' | 'fechaCotizacion'>[] = [
  { cultivo: 'Soja', precioUsdTn: 312.5, precioArsTn: 375000, variacionDiariaPct: 0, fuente: 'Referencia inicial (editable)' },
  { cultivo: 'Maíz', precioUsdTn: 194.0, precioArsTn: 232800, variacionDiariaPct: 0, fuente: 'Referencia inicial (editable)' },
  { cultivo: 'Trigo', precioUsdTn: 218.0, precioArsTn: 261600, variacionDiariaPct: 0, fuente: 'Referencia inicial (editable)' },
  { cultivo: 'Girasol', precioUsdTn: 345.0, precioArsTn: 414000, variacionDiariaPct: 0, fuente: 'Referencia inicial (editable)' },
  { cultivo: 'Sorgo', precioUsdTn: 182.0, precioArsTn: 218400, variacionDiariaPct: 0, fuente: 'Referencia inicial (editable)' },
  { cultivo: 'Cebada', precioUsdTn: 205.0, precioArsTn: 246000, variacionDiariaPct: 0, fuente: 'Referencia inicial (editable)' },
];

export interface TipoCambioResumen {
  bnaDivisaComprador: number; // TC oficial usado por la Pizarra BCR Rosario
  oficialBna: number;         // Dólar Oficial Minorista Venta
  mayorista: number;
  mepBolsa: number;
  enVivo: boolean;
  fuente: string;
  fechaActualizacion: string;
}

const DEFAULT_TC: TipoCambioResumen = {
  bnaDivisaComprador: 1596,
  oficialBna: 1630,
  mayorista: 1610,
  mepBolsa: 1668,
  enVivo: false,
  fuente: 'Referencia local (offline)',
  fechaActualizacion: new Date().toISOString(),
};

// ==============================================================================
// MOTORES DE CÁLCULO PUROS (FN-4.1, FN-4.2, FN-4.3, FN-4.5)
// ==============================================================================

/**
 * FN-4.1: Clasifica el estado de conservación de un silo o silobolsa
 */
export function calcularEstadoSilo(
  toneladasActuales: number,
  cultivo: CultivoGrano,
  humedadPct: number,
  temperaturaC: number
): EstadoConservacionSilo {
  if (toneladasActuales <= 0.001) return 'vacio';
  const param = TABLA_SAGYP[cultivo] || TABLA_SAGYP.Soja;
  const excesoHumedad = humedadPct > param.humedadMaxSeguraSilo;
  const excesoTemp = temperaturaC >= 28;
  const alertaTemp = temperaturaC >= 25;

  if ((excesoHumedad && alertaTemp) || temperaturaC >= 32 || humedadPct > param.humedadMaxSeguraSilo + 2.5) {
    return 'critico';
  }
  if (excesoTemp || alertaTemp) return 'alerta_temperatura';
  if (excesoHumedad) return 'alerta_humedad';
  return 'optimo';
}

/**
 * FN-4.3: Algoritmo Oficial de Mermas Reglamentarias SAGyP (Secado + Manipuleo + Zaranda)
 * Fórmula oficial: Merma_Secado_% = ((Humedad_Real - Humedad_Base) / (100 - Humedad_Base)) * 100
 */
export function calcularMermaSAGyP(
  cultivo: CultivoGrano,
  pesoBrutoKg: number,
  taraKg: number,
  humedadPct: number,
  zarandaPct: number = 0
): CalculoMermaSAGyP {
  const param = TABLA_SAGYP[cultivo] || TABLA_SAGYP.Soja;
  const pesoNetoFisicoKg = Math.max(0, Number(pesoBrutoKg || 0) - Number(taraKg || 0));
  const humedadBasePct = param.humedadBasePct;
  const zaranda = Math.max(0, Number(zarandaPct || 0));

  let mermaSecadoPct = 0;
  let mermaManipuleoPct = 0;

  if (humedadPct > humedadBasePct) {
    mermaSecadoPct = ((humedadPct - humedadBasePct) / (100 - humedadBasePct)) * 100;
    mermaManipuleoPct = param.manipuleoSecadoPct; // 0.10% reglamentario por manipuleo de secado
  }

  const mermaTotalPct = Number((mermaSecadoPct + mermaManipuleoPct + zaranda).toFixed(3));
  const mermaTotalKg = Number(((pesoNetoFisicoKg * mermaTotalPct) / 100).toFixed(2));
  const pesoNetoComercialKg = Math.max(0, Number((pesoNetoFisicoKg - mermaTotalKg).toFixed(2)));
  const toneladasNetasComerciales = Number((pesoNetoComercialKg / 1000).toFixed(3));

  return {
    pesoNetoFisicoKg: Number(pesoNetoFisicoKg.toFixed(2)),
    humedadBasePct,
    mermaSecadoPct: Number(mermaSecadoPct.toFixed(3)),
    mermaManipuleoPct: Number(mermaManipuleoPct.toFixed(3)),
    zarandaPct: Number(zaranda.toFixed(3)),
    mermaTotalPct,
    mermaTotalKg,
    pesoNetoComercialKg,
    toneladasNetasComerciales,
  };
}

/**
 * FN-4.5: Algoritmo de Costo Promedio Ponderado (PPP)
 * PPP_Nuevo = [(Stock_Actual * PPP_Ant) + (Cant_Comp * Precio_Comp)] / (Stock_Act + Cant_Comp)
 */
export function calcularNuevoPPP(
  stockActual: number,
  pppAnteriorUsd: number,
  cantidadComprada: number,
  precioCompraUsd: number
): { nuevoStock: number; nuevoPppUsd: number; variacionPct: number } {
  const stockAct = Math.max(0, Number(stockActual || 0));
  const pppAnt = Math.max(0, Number(pppAnteriorUsd || 0));
  const cantComp = Math.max(0, Number(cantidadComprada || 0));
  const precioComp = Math.max(0, Number(precioCompraUsd || 0));

  const nuevoStock = Number((stockAct + cantComp).toFixed(3));
  if (nuevoStock <= 0) {
    return { nuevoStock: 0, nuevoPppUsd: precioComp, variacionPct: 0 };
  }

  const nuevoPppRaw = ((stockAct * pppAnt) + (cantComp * precioComp)) / nuevoStock;
  const nuevoPppUsd = Number(nuevoPppRaw.toFixed(4));
  const variacionPct = pppAnt > 0 ? Number((((nuevoPppUsd - pppAnt) / pppAnt) * 100).toFixed(2)) : 0;

  return { nuevoStock, nuevoPppUsd, variacionPct };
}

function normalizarNombre(str: string): string {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

// ==============================================================================
// SERVICIO PRINCIPAL M4 (Supabase + Fallback Local Multi-Tenant)
// ==============================================================================

export const stockService = {
  // --------------------------------------------------------------------------
  // FN-4.1: SILOS FIJOS Y SILOBOLSAS
  // --------------------------------------------------------------------------
  async obtenerSilos(tenantId: string): Promise<SiloAcopio[]> {
    const storageKey = keyFor('silos', tenantId);
    if (isValidUUID(tenantId)) {
      try {
        const { data, error } = await supabase
          .from('stock_silos')
          .select('*')
          .eq('tenant_id', tenantId)
          .eq('activo', true)
          .order('created_at', { ascending: false });

        if (!error && data && data.length > 0) {
          const mapped: SiloAcopio[] = data.map((r: any) => ({
            id: r.id,
            tenantId: r.tenant_id,
            codigo: r.codigo,
            nombre: r.nombre,
            tipo: r.tipo,
            cultivo: r.cultivo as CultivoGrano,
            campana: r.campana || '2025/2026',
            ubicacion: r.ubicacion || '',
            capacidadTn: Number(r.capacidad_tn),
            toneladasActuales: Number(r.toneladas_actuales),
            humedadPct: Number(r.humedad_pct),
            temperaturaC: Number(r.temperatura_c),
            estadoConservacion: r.estado_conservacion,
            fechaEmbolsado: r.fecha_embolsado,
            calidadGrado: r.calidad_grado || 'Grado 2',
            observaciones: r.observaciones || '',
            activo: r.activo,
            createdAt: r.created_at,
            updatedAt: r.updated_at,
          }));
          localStorage.setItem(storageKey, JSON.stringify(mapped));
          return mapped;
        }
      } catch (err) {
        console.warn('Fallback local obtenerSilos:', err);
      }
    }

    const raw = localStorage.getItem(storageKey);
    return raw ? JSON.parse(raw) : [];
  },

  async guardarSilo(
    tenantId: string,
    input: Omit<SiloAcopio, 'id' | 'tenantId' | 'estadoConservacion' | 'activo'> & { id?: string }
  ): Promise<SiloAcopio> {
    const id = input.id && isValidUUID(input.id) ? input.id : crypto.randomUUID();
    const estadoConservacion = calcularEstadoSilo(
      input.toneladasActuales,
      input.cultivo,
      input.humedadPct,
      input.temperaturaC
    );
    const now = new Date().toISOString();

    const silo: SiloAcopio = {
      id,
      tenantId,
      codigo: input.codigo.trim(),
      nombre: input.nombre.trim(),
      tipo: input.tipo,
      cultivo: input.cultivo,
      campana: input.campana || '2025/2026',
      ubicacion: input.ubicacion || '',
      capacidadTn: Number(input.capacidadTn),
      toneladasActuales: Number(input.toneladasActuales),
      humedadPct: Number(input.humedadPct),
      temperaturaC: Number(input.temperaturaC),
      estadoConservacion,
      fechaEmbolsado: input.fechaEmbolsado,
      calidadGrado: input.calidadGrado || 'Grado 2',
      observaciones: input.observaciones || '',
      activo: true,
      updatedAt: now,
    };

    if (isValidUUID(tenantId)) {
      try {
        await supabase.from('stock_silos').upsert({
          id: silo.id,
          tenant_id: tenantId,
          codigo: silo.codigo,
          nombre: silo.nombre,
          tipo: silo.tipo,
          cultivo: silo.cultivo,
          campana: silo.campana,
          ubicacion: silo.ubicacion,
          capacidad_tn: silo.capacidadTn,
          toneladas_actuales: silo.toneladasActuales,
          humedad_pct: silo.humedadPct,
          temperatura_c: silo.temperaturaC,
          estado_conservacion: silo.estadoConservacion,
          fecha_embolsado: silo.fechaEmbolsado,
          calidad_grado: silo.calidadGrado,
          observaciones: silo.observaciones,
          activo: true,
          updated_at: now,
        });
      } catch (err) {
        console.warn('Offline save stock_silos:', err);
      }
    }

    const storageKey = keyFor('silos', tenantId);
    const actuales = await this.obtenerSilos(tenantId);
    const idx = actuales.findIndex((s) => s.id === silo.id);
    if (idx >= 0) actuales[idx] = silo;
    else actuales.unshift(silo);
    localStorage.setItem(storageKey, JSON.stringify(actuales));
    return silo;
  },

  async eliminarSilo(tenantId: string, siloId: string): Promise<void> {
    if (isValidUUID(tenantId) && isValidUUID(siloId)) {
      try {
        await supabase
          .from('stock_silos')
          .update({ activo: false, updated_at: new Date().toISOString() })
          .eq('id', siloId)
          .eq('tenant_id', tenantId);
      } catch (err) {
        console.warn('Offline delete stock_silos:', err);
      }
    }

    const storageKey = keyFor('silos', tenantId);
    const actuales = (await this.obtenerSilos(tenantId)).filter((s) => s.id !== siloId);
    localStorage.setItem(storageKey, JSON.stringify(actuales));
  },

  // --------------------------------------------------------------------------
  // FN-4.2: VALUACIÓN DINÁMICA A PRECIO PIZARRA ROSARIO (BCR)
  // --------------------------------------------------------------------------
  async obtenerPizarra(tenantId: string): Promise<CotizacionPizarra[]> {
    const storageKey = keyFor('pizarra', tenantId);
    if (isValidUUID(tenantId)) {
      try {
        const { data, error } = await supabase
          .from('stock_pizarra_precios')
          .select('*')
          .eq('tenant_id', tenantId);

        if (!error && data && data.length > 0) {
          const mapped: CotizacionPizarra[] = data.map((r: any) => ({
            id: r.id,
            tenantId: r.tenant_id,
            cultivo: r.cultivo as CultivoGrano,
            precioUsdTn: Number(r.precio_usd_tn),
            precioArsTn: Number(r.precio_ars_tn || 0),
            variacionDiariaPct: Number(r.variacion_diaria_pct || 0),
            fuente: r.fuente || 'Pizarra BCR Rosario',
            fechaCotizacion: r.fecha_cotizacion,
          }));
          localStorage.setItem(storageKey, JSON.stringify(mapped));
          return mapped;
        }
      } catch (err) {
        console.warn('Fallback local obtenerPizarra:', err);
      }
    }

    const raw = localStorage.getItem(storageKey);
    if (raw) return JSON.parse(raw);

    const now = new Date().toISOString();
    const inicial: CotizacionPizarra[] = DEFAULT_PIZARRA_BCR.map((c) => ({
      ...c,
      id: crypto.randomUUID(),
      tenantId,
      fechaCotizacion: now,
    }));
    localStorage.setItem(storageKey, JSON.stringify(inicial));
    return inicial;
  },

  async obtenerTipoCambioEnVivo(tenantId: string): Promise<TipoCambioResumen> {
    const storageKey = keyFor('tipo_cambio', tenantId);
    let cachedBnaDivisa: number | undefined;
    try {
      const prev = localStorage.getItem(storageKey);
      if (prev) {
        const parsedPrev = JSON.parse(prev);
        if (parsedPrev?.bnaDivisaComprador) cachedBnaDivisa = Number(parsedPrev.bnaDivisaComprador);
      }
    } catch {}
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const res = await fetch('https://dolarapi.com/v1/dolares', { signal: controller.signal });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data: Array<{ casa: string; venta?: number; compra?: number; fechaActualizacion?: string }> =
          await res.json();
        const oficial = data.find((d) => d.casa === 'oficial');
        const mayorista = data.find((d) => d.casa === 'mayorista');
        const bolsa = data.find((d) => d.casa === 'bolsa');

        const resumen: TipoCambioResumen = {
          bnaDivisaComprador: Number(
            cachedBnaDivisa || mayorista?.compra || mayorista?.venta || oficial?.compra || DEFAULT_TC.bnaDivisaComprador
          ),
          oficialBna: Number(oficial?.venta || oficial?.compra || DEFAULT_TC.oficialBna),
          mayorista: Number(mayorista?.venta || mayorista?.compra || oficial?.compra || DEFAULT_TC.mayorista),
          mepBolsa: Number(bolsa?.venta || bolsa?.compra || DEFAULT_TC.mepBolsa),
          enVivo: true,
          fuente: 'DolarAPI.com (En vivo)',
          fechaActualizacion: oficial?.fechaActualizacion || new Date().toISOString(),
        };
        localStorage.setItem(storageKey, JSON.stringify(resumen));
        return resumen;
      }
    } catch (err) {
      console.warn('No se pudo conectar a DolarAPI, usando último TC guardado:', err);
    }

    const cached = localStorage.getItem(storageKey);
    if (cached) {
      try {
        return { ...JSON.parse(cached), enVivo: false, fuente: 'Último TC en caché (offline)' };
      } catch {}
    }
    return DEFAULT_TC;
  },

  async actualizarCotizacionPizarra(
    tenantId: string,
    cultivo: CultivoGrano,
    valorIngresado: number,
    tipoCambioArs: number = 1200,
    monedaIngreso: 'USD' | 'ARS' = 'USD',
    variacionDiariaPct?: number
  ): Promise<CotizacionPizarra[]> {
    const lista = await this.obtenerPizarra(tenantId);
    const now = new Date().toISOString();
    const existente = lista.find((c) => c.cultivo === cultivo);
    const tcSeguro = tipoCambioArs > 0 ? tipoCambioArs : 1200;

    const precioUsdTn =
      monedaIngreso === 'USD'
        ? Number(valorIngresado.toFixed(2))
        : Number((valorIngresado / tcSeguro).toFixed(2));
    const precioArsTn =
      monedaIngreso === 'ARS'
        ? Number(valorIngresado.toFixed(0))
        : Number((valorIngresado * tcSeguro).toFixed(0));

    const varPct =
      variacionDiariaPct !== undefined
        ? variacionDiariaPct
        : existente && existente.precioUsdTn > 0
          ? Number((((precioUsdTn - existente.precioUsdTn) / existente.precioUsdTn) * 100).toFixed(2))
          : 0;

    const updatedItem: CotizacionPizarra = {
      id: existente?.id || crypto.randomUUID(),
      tenantId,
      cultivo,
      precioUsdTn,
      precioArsTn,
      variacionDiariaPct: varPct,
      fuente: 'Ajuste manual usuario',
      fechaCotizacion: now,
    };

    if (isValidUUID(tenantId)) {
      try {
        await supabase.from('stock_pizarra_precios').upsert(
          {
            id: updatedItem.id,
            tenant_id: tenantId,
            cultivo: updatedItem.cultivo,
            precio_usd_tn: updatedItem.precioUsdTn,
            precio_ars_tn: updatedItem.precioArsTn,
            variacion_diaria_pct: updatedItem.variacionDiariaPct,
            fuente: updatedItem.fuente,
            fecha_cotizacion: now,
            updated_at: now,
          },
          { onConflict: 'tenant_id,cultivo' }
        );
      } catch (err) {
        console.warn('Offline save pizarra:', err);
      }
    }

    const next = existente
      ? lista.map((c) => (c.cultivo === cultivo ? updatedItem : c))
      : [...lista, updatedItem];

    localStorage.setItem(keyFor('pizarra', tenantId), JSON.stringify(next));
    return next;
  },

  async sincronizarCierreDiarioBCR(
    tenantId: string
  ): Promise<{
    pizarra: CotizacionPizarra[];
    tipoCambio: TipoCambioResumen;
    pizarraEnVivo: boolean;
    mensaje: string;
  }> {
    const lista = await this.obtenerPizarra(tenantId);
    const now = new Date().toISOString();
    let pizarraEnVivo = false;
    let actualizada = lista;
    let mensaje = '';
    let tipoCambio: TipoCambioResumen | null = null;

    // 0. PRIORIDAD 1: Supabase Edge Function propia (lee directo de cac.bcr.com.ar sin CORS)
    try {
      const { data: fnData, error: fnError } = await supabase.functions.invoke('sync-pizarra-bcr', {
        body: { tenant_id: isValidUUID(tenantId) ? tenantId : undefined },
      });

      if (!fnError && fnData?.ok && Array.isArray(fnData.cotizaciones) && fnData.cotizaciones.length > 0) {
        if (fnData.tipoCambio) {
          tipoCambio = fnData.tipoCambio as TipoCambioResumen;
          localStorage.setItem(keyFor('tipo_cambio', tenantId), JSON.stringify(tipoCambio));
        }
        const tcOficial = tipoCambio?.bnaDivisaComprador || tipoCambio?.oficialBna || 1596;

        actualizada = lista.map((c) => {
          const match = fnData.cotizaciones.find((x: any) => x.cultivo === c.cultivo);
          if (match) {
            return {
              ...c,
              precioUsdTn: Number(match.precioUsdTn),
              precioArsTn: Number(match.precioArsTn),
              variacionDiariaPct: Number(match.variacionDiariaPct || 0),
              fuente: match.fuente || 'CAC BCR Rosario (Oficial)',
              fechaCotizacion: match.fechaCotizacion || now,
            };
          }
          return {
            ...c,
            precioArsTn: Number((c.precioUsdTn * tcOficial).toFixed(0)),
          };
        });

        pizarraEnVivo = true;
        mensaje = `Sincronizado en vivo vía Edge Function (${fnData.fuente}) • TC BNA Divisas BCR $${tcOficial.toLocaleString('es-AR')}.`;
        localStorage.setItem(keyFor('pizarra', tenantId), JSON.stringify(actualizada));
        return {
          pizarra: actualizada,
          tipoCambio: tipoCambio || (await this.obtenerTipoCambioEnVivo(tenantId)),
          pizarraEnVivo: true,
          mensaje,
        };
      }
    } catch (err) {
      console.warn('Edge Function sync-pizarra-bcr no desplegada aún, usando fallback directo:', err);
    }

    // 1. Obtener Tipo de Cambio real desde DolarAPI si no vino de la Edge Function
    tipoCambio = tipoCambio || (await this.obtenerTipoCambioEnVivo(tenantId));

    // 2. PRIORIDAD 2: Feed JSON público comunitario (granos.ar)
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const res = await fetch('https://granosar.lfcaucino.workers.dev/api/v1/pizarra', {
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const json = await res.json();
        const granos = json?.granos || json?.data || {};
        const tcPizarra = Number(json?.tipo_cambio_bna_divisas || tipoCambio.oficialBna || 1200);

        const mapaClaves: Record<CultivoGrano, string> = {
          Soja: 'soja',
          Maíz: 'maiz',
          Trigo: 'trigo',
          Girasol: 'girasol',
          Sorgo: 'sorgo',
          Cebada: 'cebada',
        };

        let huboAlgunDato = false;
        actualizada = lista.map((c) => {
          const entry = granos[mapaClaves[c.cultivo]];
          if (entry && (entry.ars_tn || entry.usd_tn)) {
            huboAlgunDato = true;
            const ars = Number(entry.ars_tn || Number(entry.usd_tn) * tcPizarra);
            const usd = Number(entry.usd_tn || ars / tcPizarra);
            const varPct = Number(entry.variacion_pct_vs_rueda_anterior || 0);
            return {
              ...c,
              precioUsdTn: Number(usd.toFixed(2)),
              precioArsTn: Number(ars.toFixed(0)),
              variacionDiariaPct: Number(varPct.toFixed(2)),
              fuente: 'Pizarra BCR en vivo',
              fechaCotizacion: json?.fecha ? new Date(json.fecha).toISOString() : now,
            };
          }
          return {
            ...c,
            precioArsTn: Number((c.precioUsdTn * tipoCambio!.oficialBna).toFixed(0)),
          };
        });

        if (huboAlgunDato) {
          pizarraEnVivo = true;
          mensaje = `Pizarra BCR y Tipo de Cambio (${tipoCambio.enVivo ? 'DolarAPI' : 'TC Pizarra'}) sincronizados en vivo.`;
        }
      }
    } catch (err) {
      console.warn('Endpoint externo Pizarra BCR no disponible, manteniendo valores vigentes sin simular:', err);
    }

    // 2. Si el feed de granos no respondió, NO inventamos precios random: solo recalculamos ARS con el TC real
    if (!pizarraEnVivo) {
      actualizada = lista.map((c) => ({
        ...c,
        precioArsTn: Number((c.precioUsdTn * tipoCambio.oficialBna).toFixed(0)),
      }));
      mensaje = tipoCambio.enVivo
        ? `Tipo de cambio actualizado en vivo desde DolarAPI (Oficial $${tipoCambio.oficialBna.toLocaleString('es-AR')} / MEP $${tipoCambio.mepBolsa.toLocaleString('es-AR')}). El feed público de granos no respondió; se conservan tus valores de pizarra editables.`
        : 'Sin conexión a APIs externas: se mantienen las cotizaciones guardadas localmente (podés editarlas manualmente con el lápiz).';
    }

    if (isValidUUID(tenantId)) {
      for (const item of actualizada) {
        try {
          await supabase.from('stock_pizarra_precios').upsert(
            {
              id: item.id,
              tenant_id: tenantId,
              cultivo: item.cultivo,
              precio_usd_tn: item.precioUsdTn,
              precio_ars_tn: item.precioArsTn,
              variacion_diaria_pct: item.variacionDiariaPct,
              fuente: item.fuente,
              fecha_cotizacion: item.fechaCotizacion,
              updated_at: now,
            },
            { onConflict: 'tenant_id,cultivo' }
          );
        } catch {}
      }
    }

    localStorage.setItem(keyFor('pizarra', tenantId), JSON.stringify(actualizada));
    return { pizarra: actualizada, tipoCambio, pizarraEnVivo, mensaje };
  },

  // --------------------------------------------------------------------------
  // FN-4.3: MOVIMIENTOS DE CEREAL (COSECHA, VENTA, EXTRACCIÓN Y MERMAS SAGyP)
  // --------------------------------------------------------------------------
  async obtenerMovimientosGranos(tenantId: string): Promise<MovimientoGrano[]> {
    const storageKey = keyFor('mov_granos', tenantId);
    if (isValidUUID(tenantId)) {
      try {
        const { data, error } = await supabase
          .from('stock_movimientos_granos')
          .select('*, stock_silos(codigo, nombre)')
          .eq('tenant_id', tenantId)
          .order('fecha', { ascending: false })
          .order('created_at', { ascending: false });

        if (!error && data && data.length > 0) {
          const mapped: MovimientoGrano[] = data.map((r: any) => ({
            id: r.id,
            tenantId: r.tenant_id,
            siloId: r.silo_id,
            siloCodigo: r.stock_silos?.codigo,
            siloNombre: r.stock_silos?.nombre,
            tipoMovimiento: r.tipo_movimiento,
            fecha: r.fecha,
            cultivo: r.cultivo as CultivoGrano,
            cartaPorte: r.carta_porte || '',
            patenteCamion: r.patente_camion || '',
            chofer: r.chofer || '',
            origenDestino: r.origen_destino || '',
            pesoBrutoKg: Number(r.peso_bruto_kg),
            taraKg: Number(r.tara_kg),
            pesoNetoFisicoKg: Number(r.peso_neto_fisico_kg),
            humedadPct: Number(r.humedad_pct),
            humedadBaseSagypPct: Number(r.humedad_base_sagyp_pct),
            zarandaPct: Number(r.zaranda_pct),
            mermaSecadoPct: Number(r.merma_secado_pct),
            mermaManipuleoPct: Number(r.merma_manipuleo_pct),
            mermaTotalPct: Number(r.merma_total_pct),
            mermaTotalKg: Number(r.merma_total_kg),
            toneladasNetasComerciales: Number(r.toneladas_netas_comerciales),
            precioPizarraUsdTn: r.precio_pizarra_usd_tn ? Number(r.precio_pizarra_usd_tn) : undefined,
            usuarioRegistro: r.usuario_registro || '',
            observaciones: r.observaciones || '',
            createdAt: r.created_at,
          }));
          localStorage.setItem(storageKey, JSON.stringify(mapped));
          return mapped;
        }
      } catch (err) {
        console.warn('Fallback local obtenerMovimientosGranos:', err);
      }
    }

    const raw = localStorage.getItem(storageKey);
    return raw ? JSON.parse(raw) : [];
  },

  async registrarMovimientoGrano(
    tenantId: string,
    input: {
      siloId: string;
      tipoMovimiento: TipoMovimientoGrano;
      fecha: string;
      cartaPorte?: string;
      patenteCamion?: string;
      chofer?: string;
      origenDestino: string;
      pesoBrutoKg: number;
      taraKg: number;
      humedadPct: number;
      zarandaPct: number;
      usuarioRegistro: string;
      observaciones?: string;
    }
  ): Promise<{ movimiento: MovimientoGrano; siloActualizado: SiloAcopio }> {
    const silos = await this.obtenerSilos(tenantId);
    const silo = silos.find((s) => s.id === input.siloId);
    if (!silo) throw new Error('Unidad de acopio (silo/silobolsa) no encontrada.');

    const calc = calcularMermaSAGyP(
      silo.cultivo,
      input.pesoBrutoKg,
      input.taraKg,
      input.humedadPct,
      input.zarandaPct
    );

    const esIngreso = input.tipoMovimiento === 'ingreso_cosecha';
    const deltaTn = esIngreso ? calc.toneladasNetasComerciales : -calc.toneladasNetasComerciales;
    const nuevasToneladas = Math.max(0, Number((silo.toneladasActuales + deltaTn).toFixed(3)));

    const pizarra = await this.obtenerPizarra(tenantId);
    const cotiz = pizarra.find((p) => p.cultivo === silo.cultivo);

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    const movimiento: MovimientoGrano = {
      id,
      tenantId,
      siloId: silo.id,
      siloCodigo: silo.codigo,
      siloNombre: silo.nombre,
      tipoMovimiento: input.tipoMovimiento,
      fecha: input.fecha,
      cultivo: silo.cultivo,
      cartaPorte: input.cartaPorte?.trim() || '',
      patenteCamion: input.patenteCamion?.trim() || '',
      chofer: input.chofer?.trim() || '',
      origenDestino: input.origenDestino.trim(),
      pesoBrutoKg: Number(input.pesoBrutoKg),
      taraKg: Number(input.taraKg),
      pesoNetoFisicoKg: calc.pesoNetoFisicoKg,
      humedadPct: Number(input.humedadPct),
      humedadBaseSagypPct: calc.humedadBasePct,
      zarandaPct: calc.zarandaPct,
      mermaSecadoPct: calc.mermaSecadoPct,
      mermaManipuleoPct: calc.mermaManipuleoPct,
      mermaTotalPct: calc.mermaTotalPct,
      mermaTotalKg: calc.mermaTotalKg,
      toneladasNetasComerciales: calc.toneladasNetasComerciales,
      precioPizarraUsdTn: cotiz?.precioUsdTn,
      usuarioRegistro: input.usuarioRegistro,
      observaciones: input.observaciones || '',
      createdAt: now,
    };

    if (isValidUUID(tenantId)) {
      try {
        await supabase.from('stock_movimientos_granos').insert({
          id: movimiento.id,
          tenant_id: tenantId,
          silo_id: movimiento.siloId,
          tipo_movimiento: movimiento.tipoMovimiento,
          fecha: movimiento.fecha,
          cultivo: movimiento.cultivo,
          carta_porte: movimiento.cartaPorte || null,
          patente_camion: movimiento.patenteCamion || null,
          chofer: movimiento.chofer || null,
          origen_destino: movimiento.origenDestino,
          peso_bruto_kg: movimiento.pesoBrutoKg,
          tara_kg: movimiento.taraKg,
          peso_neto_fisico_kg: movimiento.pesoNetoFisicoKg,
          humedad_pct: movimiento.humedadPct,
          humedad_base_sagyp_pct: movimiento.humedadBaseSagypPct,
          zaranda_pct: movimiento.zarandaPct,
          merma_secado_pct: movimiento.mermaSecadoPct,
          merma_manipuleo_pct: movimiento.mermaManipuleoPct,
          merma_total_pct: movimiento.mermaTotalPct,
          merma_total_kg: movimiento.mermaTotalKg,
          toneladas_netas_comerciales: movimiento.toneladasNetasComerciales,
          precio_pizarra_usd_tn: movimiento.precioPizarraUsdTn || null,
          usuario_registro: movimiento.usuarioRegistro,
          observaciones: movimiento.observaciones || null,
        });
      } catch (err) {
        console.warn('Offline save stock_movimientos_granos:', err);
      }
    }

    const movs = await this.obtenerMovimientosGranos(tenantId);
    localStorage.setItem(keyFor('mov_granos', tenantId), JSON.stringify([movimiento, ...movs]));

    // Actualizar saldo y humedad ponderada (si es ingreso) en el silo/silobolsa
    let nuevaHumedad = silo.humedadPct;
    if (esIngreso && nuevasToneladas > 0) {
      nuevaHumedad = Number(
        (
          (silo.toneladasActuales * silo.humedadPct + calc.toneladasNetasComerciales * input.humedadPct) /
          nuevasToneladas
        ).toFixed(2)
      );
    }

    const siloActualizado = await this.guardarSilo(tenantId, {
      ...silo,
      toneladasActuales: nuevasToneladas,
      humedadPct: nuevaHumedad,
    });

    return { movimiento, siloActualizado };
  },

  // --------------------------------------------------------------------------
  // FN-4.4 & FN-4.5: GALPÓN DE INSUMOS, COMPROMISO M2 Y MOTOR PPP
  // --------------------------------------------------------------------------
  async obtenerInsumos(tenantId: string): Promise<InsumoGalpon[]> {
    const storageKey = keyFor('insumos', tenantId);
    if (isValidUUID(tenantId)) {
      try {
        const { data, error } = await supabase
          .from('stock_insumos')
          .select('*')
          .eq('tenant_id', tenantId)
          .eq('activo', true)
          .order('nombre', { ascending: true });

        if (!error && data && data.length > 0) {
          const mapped: InsumoGalpon[] = data.map((r: any) => ({
            id: r.id,
            tenantId: r.tenant_id,
            codigo: r.codigo,
            nombre: r.nombre,
            familia: r.familia,
            principioActivo: r.principio_activo || '',
            unidad: r.unidad,
            deposito: r.deposito || 'Galpón Principal Casco',
            loteFabricacion: r.lote_fabricacion || '',
            fechaVencimiento: r.fecha_vencimiento || undefined,
            stockActual: Number(r.stock_actual),
            stockMinimo: Number(r.stock_minimo),
            pppUsd: Number(r.ppp_usd),
            ultimoPrecioCompraUsd: Number(r.ultimo_precio_compra_usd || 0),
            proveedorHabitual: r.proveedor_habitual || '',
            activo: r.activo,
            createdAt: r.created_at,
            updatedAt: r.updated_at,
          }));
          localStorage.setItem(storageKey, JSON.stringify(mapped));
          return mapped;
        }
      } catch (err) {
        console.warn('Fallback local obtenerInsumos:', err);
      }
    }

    const raw = localStorage.getItem(storageKey);
    return raw ? JSON.parse(raw) : [];
  },

  /**
   * FN-4.4 & FN-4.6: Cruza existencias físicas con OTs activas de M2 (pendiente / en_curso)
   * para calcular Stock Comprometido, Stock Disponible Real y Nivel de Alerta.
   */
  async obtenerInsumosConCompromiso(tenantId: string): Promise<InsumoConCompromiso[]> {
    const [insumos, ots] = await Promise.all([
      this.obtenerInsumos(tenantId),
      agricolaService.obtenerOTs(tenantId).catch(() => []),
    ]);

    const otsActivas = ots.filter((ot) => ot.estado === 'pendiente' || ot.estado === 'en_curso');

    return insumos.map((ins) => {
      const normNombre = normalizarNombre(ins.nombre);
      const otsAsociadas: { numeroOt: string; cantidad: number; estado: string }[] = [];
      let stockComprometidoOT = 0;

      for (const ot of otsActivas) {
        for (const item of ot.insumos || []) {
          const normItem = normalizarNombre(item.productoNombre);
          if (normItem && (normItem === normNombre || normNombre.includes(normItem) || normItem.includes(normNombre))) {
            const cant = Number(item.cantidadTotalCalculada || 0);
            if (cant > 0) {
              stockComprometidoOT += cant;
              otsAsociadas.push({
                numeroOt: ot.numeroOt,
                cantidad: cant,
                estado: ot.estado,
              });
            }
          }
        }
      }

      stockComprometidoOT = Number(stockComprometidoOT.toFixed(3));
      const stockDisponibleReal = Number((ins.stockActual - stockComprometidoOT).toFixed(3));
      const valorTotalPppUsd = Number((ins.stockActual * ins.pppUsd).toFixed(2));

      // Criterio QA FN-4.6: Rojo crítico si el stock no alcanza para cubrir OTs prescriptas
      let nivelAlerta: 'critica_ot' | 'reposicion_minimo' | 'ok' = 'ok';
      if (stockComprometidoOT > 0 && ins.stockActual < stockComprometidoOT) {
        nivelAlerta = 'critica_ot';
      } else if (ins.stockActual <= ins.stockMinimo || stockDisponibleReal <= ins.stockMinimo) {
        nivelAlerta = 'reposicion_minimo';
      }

      return {
        ...ins,
        stockComprometidoOT,
        stockDisponibleReal,
        otsAsociadas,
        valorTotalPppUsd,
        nivelAlerta,
      };
    });
  },

  async guardarInsumo(
    tenantId: string,
    input: Omit<InsumoGalpon, 'id' | 'tenantId' | 'activo'> & { id?: string }
  ): Promise<InsumoGalpon> {
    const id = input.id && isValidUUID(input.id) ? input.id : crypto.randomUUID();
    const now = new Date().toISOString();

    const insumo: InsumoGalpon = {
      id,
      tenantId,
      codigo: input.codigo.trim(),
      nombre: input.nombre.trim(),
      familia: input.familia,
      principioActivo: input.principioActivo?.trim() || '',
      unidad: input.unidad,
      deposito: input.deposito?.trim() || 'Galpón Principal Casco',
      loteFabricacion: input.loteFabricacion?.trim() || '',
      fechaVencimiento: input.fechaVencimiento || undefined,
      stockActual: Number(input.stockActual || 0),
      stockMinimo: Number(input.stockMinimo || 0),
      pppUsd: Number(input.pppUsd || 0),
      ultimoPrecioCompraUsd: Number(input.ultimoPrecioCompraUsd || input.pppUsd || 0),
      proveedorHabitual: input.proveedorHabitual?.trim() || '',
      activo: true,
      updatedAt: now,
    };

    if (isValidUUID(tenantId)) {
      try {
        await supabase.from('stock_insumos').upsert({
          id: insumo.id,
          tenant_id: tenantId,
          codigo: insumo.codigo,
          nombre: insumo.nombre,
          familia: insumo.familia,
          principio_activo: insumo.principioActivo || null,
          unidad: insumo.unidad,
          deposito: insumo.deposito,
          lote_fabricacion: insumo.loteFabricacion || null,
          fecha_vencimiento: insumo.fechaVencimiento || null,
          stock_actual: insumo.stockActual,
          stock_minimo: insumo.stockMinimo,
          ppp_usd: insumo.pppUsd,
          ultimo_precio_compra_usd: insumo.ultimoPrecioCompraUsd,
          proveedor_habitual: insumo.proveedorHabitual || null,
          activo: true,
          updated_at: now,
        });
      } catch (err) {
        console.warn('Offline save stock_insumos:', err);
      }
    }

    const storageKey = keyFor('insumos', tenantId);
    const actuales = await this.obtenerInsumos(tenantId);
    const idx = actuales.findIndex((i) => i.id === insumo.id);
    if (idx >= 0) actuales[idx] = insumo;
    else actuales.push(insumo);
    actuales.sort((a, b) => a.nombre.localeCompare(b.nombre));
    localStorage.setItem(storageKey, JSON.stringify(actuales));
    return insumo;
  },

  async eliminarInsumo(tenantId: string, insumoId: string): Promise<void> {
    if (isValidUUID(tenantId) && isValidUUID(insumoId)) {
      try {
        await supabase
          .from('stock_insumos')
          .update({ activo: false, updated_at: new Date().toISOString() })
          .eq('id', insumoId)
          .eq('tenant_id', tenantId);
      } catch (err) {
        console.warn('Offline delete stock_insumos:', err);
      }
    }

    const storageKey = keyFor('insumos', tenantId);
    const actuales = (await this.obtenerInsumos(tenantId)).filter((i) => i.id !== insumoId);
    localStorage.setItem(storageKey, JSON.stringify(actuales));
  },

  async obtenerMovimientosInsumos(tenantId: string, insumoId?: string): Promise<MovimientoInsumo[]> {
    const storageKey = keyFor('mov_insumos', tenantId);
    if (isValidUUID(tenantId)) {
      try {
        let query = supabase
          .from('stock_movimientos_insumos')
          .select('*, stock_insumos(nombre)')
          .eq('tenant_id', tenantId)
          .order('fecha', { ascending: false })
          .order('created_at', { ascending: false });

        if (insumoId && isValidUUID(insumoId)) query = query.eq('insumo_id', insumoId);

        const { data, error } = await query;
        if (!error && data && data.length > 0) {
          const mapped: MovimientoInsumo[] = data.map((r: any) => ({
            id: r.id,
            tenantId: r.tenant_id,
            insumoId: r.insumo_id,
            insumoNombre: r.stock_insumos?.nombre,
            tipo: r.tipo,
            fecha: r.fecha,
            cantidad: Number(r.cantidad),
            unidad: r.unidad,
            precioUnitarioUsd: Number(r.precio_unitario_usd || 0),
            pppAnteriorUsd: Number(r.ppp_anterior_usd || 0),
            pppNuevoUsd: Number(r.ppp_nuevo_usd || 0),
            stockAnterior: Number(r.stock_anterior || 0),
            stockPosterior: Number(r.stock_posterior || 0),
            referenciaDocumento: r.referencia_documento || '',
            otId: r.ot_id || undefined,
            proveedor: r.proveedor || '',
            usuarioResponsable: r.usuario_responsable || '',
            observaciones: r.observaciones || '',
            createdAt: r.created_at,
          }));
          if (!insumoId) localStorage.setItem(storageKey, JSON.stringify(mapped));
          return mapped;
        }
      } catch (err) {
        console.warn('Fallback local obtenerMovimientosInsumos:', err);
      }
    }

    const raw = localStorage.getItem(storageKey);
    const list: MovimientoInsumo[] = raw ? JSON.parse(raw) : [];
    return insumoId ? list.filter((m) => m.insumoId === insumoId) : list;
  },

  async _guardarMovimientoInsumo(tenantId: string, mov: MovimientoInsumo): Promise<void> {
    if (isValidUUID(tenantId)) {
      try {
        await supabase.from('stock_movimientos_insumos').insert({
          id: mov.id,
          tenant_id: tenantId,
          insumo_id: mov.insumoId,
          tipo: mov.tipo,
          fecha: mov.fecha,
          cantidad: mov.cantidad,
          unidad: mov.unidad,
          precio_unitario_usd: mov.precioUnitarioUsd,
          ppp_anterior_usd: mov.pppAnteriorUsd,
          ppp_nuevo_usd: mov.pppNuevoUsd,
          stock_anterior: mov.stockAnterior,
          stock_posterior: mov.stockPosterior,
          referencia_documento: mov.referenciaDocumento,
          ot_id: mov.otId && isValidUUID(mov.otId) ? mov.otId : null,
          proveedor: mov.proveedor || null,
          usuario_responsable: mov.usuarioResponsable,
          observaciones: mov.observaciones || null,
        });
      } catch (err) {
        console.warn('Offline save stock_movimientos_insumos:', err);
      }
    }

    const storageKey = keyFor('mov_insumos', tenantId);
    const raw = localStorage.getItem(storageKey);
    const actuales: MovimientoInsumo[] = raw ? JSON.parse(raw) : [];
    localStorage.setItem(storageKey, JSON.stringify([mov, ...actuales]));
  },

  /**
   * FN-4.5: Ingreso de Compra con Recálculo Automático del Costo Promedio Ponderado (PPP)
   */
  async registrarCompraInsumoPPP(
    tenantId: string,
    input: {
      insumoId: string;
      fecha: string;
      cantidadComprada: number;
      precioUnitarioUsd: number;
      referenciaDocumento: string; // Remito o Factura
      proveedor: string;
      usuarioResponsable: string;
      observaciones?: string;
    }
  ): Promise<{ insumoActualizado: InsumoGalpon; movimiento: MovimientoInsumo }> {
    const insumos = await this.obtenerInsumos(tenantId);
    const insumo = insumos.find((i) => i.id === input.insumoId);
    if (!insumo) throw new Error('Insumo no encontrado en el galpón.');

    const { nuevoStock, nuevoPppUsd } = calcularNuevoPPP(
      insumo.stockActual,
      insumo.pppUsd,
      input.cantidadComprada,
      input.precioUnitarioUsd
    );

    const mov: MovimientoInsumo = {
      id: crypto.randomUUID(),
      tenantId,
      insumoId: insumo.id,
      insumoNombre: insumo.nombre,
      tipo: 'ingreso_compra',
      fecha: input.fecha,
      cantidad: Number(input.cantidadComprada),
      unidad: insumo.unidad,
      precioUnitarioUsd: Number(input.precioUnitarioUsd),
      pppAnteriorUsd: insumo.pppUsd,
      pppNuevoUsd: nuevoPppUsd,
      stockAnterior: insumo.stockActual,
      stockPosterior: nuevoStock,
      referenciaDocumento: input.referenciaDocumento.trim(),
      proveedor: input.proveedor.trim(),
      usuarioResponsable: input.usuarioResponsable,
      observaciones: input.observaciones || '',
      createdAt: new Date().toISOString(),
    };

    await this._guardarMovimientoInsumo(tenantId, mov);

    const insumoActualizado = await this.guardarInsumo(tenantId, {
      ...insumo,
      stockActual: nuevoStock,
      pppUsd: nuevoPppUsd,
      ultimoPrecioCompraUsd: Number(input.precioUnitarioUsd),
      proveedorHabitual: input.proveedor.trim() || insumo.proveedorHabitual,
    });

    return { insumoActualizado, movimiento: mov };
  },

  /**
   * FN-4.4 & FN-4.5: Descuento de Insumos respaldado por Orden de Trabajo (M2) usando PPP vigente
   * Defensivo y no bloqueante para retrocompatibilidad con stage.
   */
  async descontarPorCierreOT(
    tenantId: string,
    otId: string,
    numeroOt: string,
    fechaCierre: string,
    insumosConsumidos: { productoNombre: string; cantidadReal: number }[],
    usuarioResponsable: string = 'Sistema M2 (Cierre OT)'
  ): Promise<{ descontados: number; costoTotalImputadoUsd: number }> {
    if (!insumosConsumidos || insumosConsumidos.length === 0) {
      return { descontados: 0, costoTotalImputadoUsd: 0 };
    }

    const insumos = await this.obtenerInsumos(tenantId);
    let descontados = 0;
    let costoTotalImputadoUsd = 0;

    for (const item of insumosConsumidos) {
      const cantidad = Number(item.cantidadReal || 0);
      if (cantidad <= 0) continue;

      const normItem = normalizarNombre(item.productoNombre);
      const match = insumos.find((i) => {
        const normInsumo = normalizarNombre(i.nombre);
        return normInsumo === normItem || normInsumo.includes(normItem) || normItem.includes(normInsumo);
      });

      if (!match) continue;

      const stockAnterior = match.stockActual;
      const stockPosterior = Math.max(0, Number((stockAnterior - cantidad).toFixed(3)));
      const pppVigente = match.pppUsd;

      const mov: MovimientoInsumo = {
        id: crypto.randomUUID(),
        tenantId,
        insumoId: match.id,
        insumoNombre: match.nombre,
        tipo: 'egreso_ot',
        fecha: fechaCierre,
        cantidad,
        unidad: match.unidad,
        precioUnitarioUsd: pppVigente,
        pppAnteriorUsd: pppVigente,
        pppNuevoUsd: pppVigente,
        stockAnterior,
        stockPosterior,
        referenciaDocumento: numeroOt,
        otId,
        usuarioResponsable,
        observaciones: `Consumo automático por cierre de Orden de Trabajo ${numeroOt} (imputado a PPP vigente USD ${pppVigente.toFixed(2)})`,
        createdAt: new Date().toISOString(),
      };

      await this._guardarMovimientoInsumo(tenantId, mov);
      await this.guardarInsumo(tenantId, { ...match, stockActual: stockPosterior });

      // Actualizar referencia local en el loop por si se repite producto
      match.stockActual = stockPosterior;
      descontados++;
      costoTotalImputadoUsd += cantidad * pppVigente;
    }

    return { descontados, costoTotalImputadoUsd: Number(costoTotalImputadoUsd.toFixed(2)) };
  },

  // --------------------------------------------------------------------------
  // FN-4.6: PEDIDOS DE REPOSICIÓN DESDE ALERTAS CRÍTICAS
  // --------------------------------------------------------------------------
  async obtenerPedidosReposicion(tenantId: string): Promise<PedidoReposicion[]> {
    const storageKey = keyFor('pedidos_repo', tenantId);
    if (isValidUUID(tenantId)) {
      try {
        const { data, error } = await supabase
          .from('stock_pedidos_reposicion')
          .select('*')
          .eq('tenant_id', tenantId)
          .order('fecha_solicitud', { ascending: false });

        if (!error && data && data.length > 0) {
          const mapped: PedidoReposicion[] = data.map((r: any) => ({
            id: r.id,
            tenantId: r.tenant_id,
            numeroPedido: r.numero_pedido,
            insumoId: r.insumo_id,
            insumoNombre: r.insumo_nombre,
            unidad: r.unidad,
            stockAlMomento: Number(r.stock_al_momento),
            stockComprometidoOt: Number(r.stock_comprometido_ot || 0),
            cantidadSolicitada: Number(r.cantidad_solicitada),
            costoEstimadoUsd: Number(r.costo_estimado_usd || 0),
            prioridad: r.prioridad,
            proveedorSugerido: r.proveedor_sugerido || '',
            estado: r.estado,
            solicitadoPor: r.solicitado_por,
            fechaSolicitud: r.fecha_solicitud,
            observaciones: r.observaciones || '',
          }));
          localStorage.setItem(storageKey, JSON.stringify(mapped));
          return mapped;
        }
      } catch (err) {
        console.warn('Fallback local obtenerPedidosReposicion:', err);
      }
    }

    const raw = localStorage.getItem(storageKey);
    return raw ? JSON.parse(raw) : [];
  },

  async crearPedidoReposicion(
    tenantId: string,
    input: Omit<PedidoReposicion, 'id' | 'tenantId' | 'numeroPedido' | 'fechaSolicitud'>
  ): Promise<PedidoReposicion> {
    const existentes = await this.obtenerPedidosReposicion(tenantId);
    const seq = String(existentes.length + 1).padStart(4, '0');
    const now = new Date().toISOString();

    const pedido: PedidoReposicion = {
      ...input,
      id: crypto.randomUUID(),
      tenantId,
      numeroPedido: `PR-${new Date().getFullYear()}-${seq}`,
      fechaSolicitud: now,
    };

    if (isValidUUID(tenantId)) {
      try {
        await supabase.from('stock_pedidos_reposicion').insert({
          id: pedido.id,
          tenant_id: tenantId,
          numero_pedido: pedido.numeroPedido,
          insumo_id: isValidUUID(pedido.insumoId) ? pedido.insumoId : null,
          insumo_nombre: pedido.insumoNombre,
          unidad: pedido.unidad,
          stock_al_momento: pedido.stockAlMomento,
          stock_comprometido_ot: pedido.stockComprometidoOt,
          cantidad_solicitada: pedido.cantidadSolicitada,
          costo_estimado_usd: pedido.costoEstimadoUsd,
          prioridad: pedido.prioridad,
          proveedor_sugerido: pedido.proveedorSugerido || null,
          estado: pedido.estado,
          solicitado_por: pedido.solicitadoPor,
          fecha_solicitud: pedido.fechaSolicitud,
          observaciones: pedido.observaciones || null,
        });
      } catch (err) {
        console.warn('Offline save pedido reposición:', err);
      }
    }

    localStorage.setItem(keyFor('pedidos_repo', tenantId), JSON.stringify([pedido, ...existentes]));
    return pedido;
  },

  async actualizarEstadoPedido(
    tenantId: string,
    pedidoId: string,
    estado: PedidoReposicion['estado']
  ): Promise<PedidoReposicion[]> {
    if (isValidUUID(tenantId) && isValidUUID(pedidoId)) {
      try {
        await supabase
          .from('stock_pedidos_reposicion')
          .update({ estado })
          .eq('id', pedidoId)
          .eq('tenant_id', tenantId);
      } catch {}
    }

    const lista = await this.obtenerPedidosReposicion(tenantId);
    const updated = lista.map((p) => (p.id === pedidoId ? { ...p, estado } : p));
    localStorage.setItem(keyFor('pedidos_repo', tenantId), JSON.stringify(updated));
    return updated;
  },

  // --------------------------------------------------------------------------
  // FN-4.7: AJUSTES DE INVENTARIO Y AUDITORÍA FÍSICA DE GALPÓN (audit_log)
  // --------------------------------------------------------------------------
  async obtenerAjustesAuditoria(tenantId: string): Promise<AjusteAuditoriaGalpon[]> {
    const storageKey = keyFor('ajustes_auditoria', tenantId);
    if (isValidUUID(tenantId)) {
      try {
        const { data, error } = await supabase
          .from('stock_ajustes_auditoria')
          .select('*')
          .eq('tenant_id', tenantId)
          .order('fecha_auditoria', { ascending: false });

        if (!error && data && data.length > 0) {
          const mapped: AjusteAuditoriaGalpon[] = data.map((r: any) => ({
            id: r.id,
            tenantId: r.tenant_id,
            insumoId: r.insumo_id,
            insumoNombre: r.insumo_nombre,
            unidad: r.unidad,
            stockTeorico: Number(r.stock_teorico),
            stockFisicoContado: Number(r.stock_fisico_contado),
            diferencia: Number(r.diferencia),
            impactoUsd: Number(r.impacto_usd || 0),
            motivo: r.motivo,
            justificacion: r.justificacion,
            usuarioFirmante: r.usuario_firmante,
            rolFirmante: r.rol_firmante,
            fechaAuditoria: r.fecha_auditoria,
          }));
          localStorage.setItem(storageKey, JSON.stringify(mapped));
          return mapped;
        }
      } catch (err) {
        console.warn('Fallback local obtenerAjustesAuditoria:', err);
      }
    }

    const raw = localStorage.getItem(storageKey);
    return raw ? JSON.parse(raw) : [];
  },

  async registrarAjusteAuditoria(
    tenantId: string,
    input: {
      insumoId: string;
      stockFisicoContado: number;
      motivo: MotivoAjusteInventario;
      justificacion: string;
      usuarioFirmante: string;
      rolFirmante: string;
    }
  ): Promise<{ ajuste: AjusteAuditoriaGalpon; insumoActualizado: InsumoGalpon }> {
    // Criterio QA FN-4.7: No se permiten ajustes anónimos ni sin justificación
    if (!input.usuarioFirmante?.trim()) {
      throw new Error('Ajuste rechazado: no se permiten ajustes anónimos (usuario firmante obligatorio).');
    }
    if (!input.justificacion?.trim() || input.justificacion.trim().length < 8) {
      throw new Error('Debe ingresar una justificación detallada del recuento físico (mínimo 8 caracteres).');
    }

    const insumos = await this.obtenerInsumos(tenantId);
    const insumo = insumos.find((i) => i.id === input.insumoId);
    if (!insumo) throw new Error('Insumo no encontrado.');

    const stockTeorico = insumo.stockActual;
    const stockFisicoContado = Math.max(0, Number(input.stockFisicoContado));
    const diferencia = Number((stockFisicoContado - stockTeorico).toFixed(3));
    if (diferencia === 0) {
      throw new Error('El conteo físico coincide exactamente con el saldo teórico; no se requiere ajuste.');
    }

    const impactoUsd = Number((diferencia * insumo.pppUsd).toFixed(2));
    const now = new Date().toISOString();

    const ajuste: AjusteAuditoriaGalpon = {
      id: crypto.randomUUID(),
      tenantId,
      insumoId: insumo.id,
      insumoNombre: insumo.nombre,
      unidad: insumo.unidad,
      stockTeorico,
      stockFisicoContado,
      diferencia,
      impactoUsd,
      motivo: input.motivo,
      justificacion: input.justificacion.trim(),
      usuarioFirmante: input.usuarioFirmante.trim(),
      rolFirmante: input.rolFirmante.trim(),
      fechaAuditoria: now,
    };

    // 1. Registrar en tabla específica de auditoría física
    if (isValidUUID(tenantId)) {
      try {
        await supabase.from('stock_ajustes_auditoria').insert({
          id: ajuste.id,
          tenant_id: tenantId,
          insumo_id: ajuste.insumoId,
          insumo_nombre: ajuste.insumoNombre,
          unidad: ajuste.unidad,
          stock_teorico: ajuste.stockTeorico,
          stock_fisico_contado: ajuste.stockFisicoContado,
          diferencia: ajuste.diferencia,
          impacto_usd: ajuste.impactoUsd,
          motivo: ajuste.motivo,
          justificacion: ajuste.justificacion,
          usuario_firmante: ajuste.usuarioFirmante,
          rol_firmante: ajuste.rolFirmante,
          fecha_auditoria: ajuste.fechaAuditoria,
        });

        // 2. Asiento firmado en audit_log inmutable de M1 (FN-1.4 & FN-4.7)
        await supabase.from('audit_log').insert({
          tenant_id: tenantId,
          tabla_afectada: 'stock_insumos',
          registro_id: insumo.id,
          accion: 'UPDATE',
          valores_anteriores: {
            insumo: insumo.nombre,
            stock_actual: stockTeorico,
            unidad: insumo.unidad,
          },
          valores_nuevos: {
            insumo: insumo.nombre,
            stock_actual: stockFisicoContado,
            diferencia,
            motivo: input.motivo,
            justificacion: ajuste.justificacion,
            firmado_por: `${ajuste.usuarioFirmante} (${ajuste.rolFirmante})`,
            fecha_firma: now,
          },
        });
      } catch (err) {
        console.warn('Offline audit_log ajuste inventario:', err);
      }
    }

    const ajustesActuales = await this.obtenerAjustesAuditoria(tenantId);
    localStorage.setItem(keyFor('ajustes_auditoria', tenantId), JSON.stringify([ajuste, ...ajustesActuales]));

    // 3. Asentar en histórico de movimientos del insumo
    const mov: MovimientoInsumo = {
      id: crypto.randomUUID(),
      tenantId,
      insumoId: insumo.id,
      insumoNombre: insumo.nombre,
      tipo: diferencia > 0 ? 'ajuste_positivo' : 'ajuste_negativo',
      fecha: now.split('T')[0],
      cantidad: Math.abs(diferencia),
      unidad: insumo.unidad,
      precioUnitarioUsd: insumo.pppUsd,
      pppAnteriorUsd: insumo.pppUsd,
      pppNuevoUsd: insumo.pppUsd,
      stockAnterior: stockTeorico,
      stockPosterior: stockFisicoContado,
      referenciaDocumento: `AUD-${ajuste.id.slice(0, 6).toUpperCase()}`,
      usuarioResponsable: `${ajuste.usuarioFirmante} (${ajuste.rolFirmante})`,
      observaciones: `[${ajuste.motivo}] ${ajuste.justificacion}`,
      createdAt: now,
    };
    await this._guardarMovimientoInsumo(tenantId, mov);

    // 4. Actualizar saldo físico del insumo
    const insumoActualizado = await this.guardarInsumo(tenantId, {
      ...insumo,
      stockActual: stockFisicoContado,
    });

    return { ajuste, insumoActualizado };
  },
};
