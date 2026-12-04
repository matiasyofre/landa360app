// ==============================================================================
// LANDA360: SERVICIO DE MÓDULO 6 - CLIMA, LLUVIAS 12M, MAQUINARIA & NÓMINA ART
// Arquitectura Dual: Supabase + localStorage aislado por tenantId + Cola Offline
// Integrado con Open-Meteo (FN-6.4), Lotes M2 (FN-6.1/6.3/6.4) y Finanzas M5 (FN-6.7)
// ==============================================================================

import { supabase } from '../config/supabase';
import { isValidUUID } from './tenantRbacService';
import { agricolaService } from './agricolaService';
import { finanzasService } from './finanzasService';
import { stockService } from './stockService';
import {
  PluviometroEstacion,
  RegistroLluvia,
  ModoHistorialLluvia,
  PuntoPluviometricoMes,
  EventoClimaticoAdverso,
  PronosticoEstablecimiento,
  DiaPronostico,
  MaquinaPropia,
  EstadoMantenimientoCalc,
  LecturaHorometro,
  RegistroServiceMaquinaria,
  PrestadorPersonal,
  EstadoArt,
  ItemColaOfflineM6,
  ResumenM6Dashboard,
  MEDIA_HISTORICA_10A_DEFAULT,
  MESES_CORTOS,
} from '../types/climaMaquinaria';

function keyFor(entity: string, tenantId: string): string {
  return `landa360_m6_${entity}_${tenantId || 'default'}`;
}

function readLocal<T>(entity: string, tenantId: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(keyFor(entity, tenantId));
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(entity: string, tenantId: string, data: T): void {
  try {
    localStorage.setItem(keyFor(entity, tenantId), JSON.stringify(data));
  } catch (err) {
    console.warn(`Error guardando localStorage M6 (${entity}):`, err);
  }
}

// ==============================================================================
// FUNCIONES PURAS DE CÁLCULO (FN-6.2, FN-6.4, FN-6.7, FN-6.8)
// ==============================================================================

/**
 * FN-6.2: Agrupa lluvias en 12 meses calendario (Ene..Dic o últimos 12) o
 * Campaña Agrícola (1 Julio a 30 Junio) y calcula Desvío % vs Media Histórica 10 años.
 * Fórmula: Desvio_% = [(Lluvia_Mes - Promedio_10_Anos) / Promedio_10_Anos] * 100
 */
export function calcularSerie12Meses(
  lluvias: RegistroLluvia[],
  modo: ModoHistorialLluvia,
  media10Anos: number[] = MEDIA_HISTORICA_10A_DEFAULT,
  fechaReferencia: Date = new Date()
): PuntoPluviometricoMes[] {
  const mesesObjetivo: { anio: number; mesIndex: number }[] = [];

  if (modo === 'campana') {
    // Campaña agrícola argentina: 1 de Julio a 30 de Junio
    const mesActual = fechaReferencia.getMonth(); // 0..11
    const anioInicioCampana = mesActual >= 6 ? fechaReferencia.getFullYear() : fechaReferencia.getFullYear() - 1;
    for (let i = 0; i < 12; i++) {
      const m = (6 + i) % 12;
      const y = 6 + i >= 12 ? anioInicioCampana + 1 : anioInicioCampana;
      mesesObjetivo.push({ anio: y, mesIndex: m });
    }
  } else {
    // Año calendario en curso (Enero a Diciembre)
    const anioActual = fechaReferencia.getFullYear();
    for (let m = 0; m < 12; m++) {
      mesesObjetivo.push({ anio: anioActual, mesIndex: m });
    }
  }

  return mesesObjetivo.map(({ anio, mesIndex }) => {
    const mmStr = String(mesIndex + 1).padStart(2, '0');
    const prefix = `${anio}-${mmStr}`;
    const eventosMes = lluvias.filter((l) => l.fecha && l.fecha.startsWith(prefix));
    const milimetros = Number(eventosMes.reduce((acc, l) => acc + (Number(l.milimetros) || 0), 0).toFixed(1));
    const promedioHistoricoMm = Number(media10Anos[mesIndex] ?? MEDIA_HISTORICA_10A_DEFAULT[mesIndex] ?? 60);
    const desvioPct =
      promedioHistoricoMm > 0
        ? Number((((milimetros - promedioHistoricoMm) / promedioHistoricoMm) * 100).toFixed(1))
        : 0;

    return {
      key: prefix,
      etiqueta: `${MESES_CORTOS[mesIndex]} ${String(anio).slice(-2)}`,
      mesIndex,
      anio,
      milimetros,
      promedioHistoricoMm,
      desvioPct,
      cantidadEventos: eventosMes.length,
    };
  });
}

/**
 * FN-6.7: Algoritmo oficial de Mantenimiento Preventivo por Horas/Km.
 * Horas_Restantes = (Ultimo_Service + Intervalo) - Horometro_Actual
 * Semáforo: Amarillo a las 25 hs (o 500 km), Rojo al superar el intervalo (<= 0).
 */
export function calcularEstadoService(maquina: Pick<MaquinaPropia, 'horometroActual' | 'ultimoServiceHs' | 'intervaloServiceHs' | 'unidadUso'>): EstadoMantenimientoCalc {
  const intervalo = Math.max(1, Number(maquina.intervaloServiceHs) || 250);
  const ultimo = Math.max(0, Number(maquina.ultimoServiceHs) || 0);
  const actual = Math.max(0, Number(maquina.horometroActual) || 0);
  const proximoServiceEn = Number((ultimo + intervalo).toFixed(1));
  const horasRestantes = Number((proximoServiceEn - actual).toFixed(1));
  const usadasDesdeUltimo = Math.max(0, actual - ultimo);
  const porcentajeConsumido = Number(((usadasDesdeUltimo / intervalo) * 100).toFixed(1));
  const umbralAlerta = maquina.unidadUso === 'km' ? 500 : 25;

  let semaforo: EstadoMantenimientoCalc['semaforo'] = 'ok';
  if (horasRestantes <= 0) {
    semaforo = 'vencido';
  } else if (horasRestantes <= umbralAlerta) {
    semaforo = 'proximo';
  }

  return {
    proximoServiceEn,
    horasRestantes,
    porcentajeConsumido,
    semaforo,
    umbralAlerta,
  };
}

/**
 * FN-6.8: Calcula el estado de vigencia de la póliza de ART de personal/contratistas.
 */
export function calcularEstadoArt(fechaVencimiento?: string): {
  estado: EstadoArt;
  diasRestantes: number | null;
} {
  if (!fechaVencimiento) {
    return { estado: 'sin_datos', diasRestantes: null };
  }
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const venc = new Date(`${fechaVencimiento}T00:00:00`);
  if (isNaN(venc.getTime())) {
    return { estado: 'sin_datos', diasRestantes: null };
  }
  const diasRestantes = Math.round((venc.getTime() - hoy.getTime()) / 86400000);
  if (diasRestantes < 0) return { estado: 'vencida', diasRestantes };
  if (diasRestantes <= 15) return { estado: 'por_vencer', diasRestantes };
  return { estado: 'vigente', diasRestantes };
}

/** Mapeo de códigos WMO de Open-Meteo a español rural claro */
export function describirCodigoWMO(code: number): string {
  if (code === 0) return 'Despejado';
  if (code <= 2) return 'Parcialmente nublado';
  if (code === 3) return 'Nublado';
  if (code === 45 || code === 48) return 'Niebla / Neblina';
  if (code >= 51 && code <= 57) return 'Llovizna';
  if (code >= 61 && code <= 65) return 'Lluvia';
  if (code >= 66 && code <= 67) return 'Lluvia helada';
  if (code >= 71 && code <= 77) return 'Nieve / Aguanieve';
  if (code >= 80 && code <= 82) return 'Chaparrones';
  if (code >= 95) return 'Tormenta eléctrica / Granizo';
  return 'Variable';
}

/** Evalúa ventana operativa de pulverización según viento y lluvia */
function evaluarVentanaPulverizacion(
  vientoMaxKmh: number,
  probLluviaPct: number,
  lluviaMm: number
): DiaPronostico['ventanaPulverizacion'] {
  if (lluviaMm >= 3 || probLluviaPct >= 65 || vientoMaxKmh >= 24) return 'no_aplicar';
  if (lluviaMm > 0.5 || probLluviaPct >= 35 || vientoMaxKmh >= 16) return 'precaucion';
  return 'optima';
}

// ==============================================================================
// SERVICIO PRINCIPAL M6
// ==============================================================================

export const climaMaquinariaService = {
  // --------------------------------------------------------------------------
  // ESTACIONES / PLUVIÓMETROS Y COORDENADAS DEL CAMPO
  // --------------------------------------------------------------------------

  async detectarCoordenadasDesdeLotesM2(
    tenantId: string
  ): Promise<{ latitud: number; longitud: number; fuente: string }> {
    try {
      const lotes = await agricolaService.obtenerLotes(tenantId);
      const puntos: [number, number][] = [];
      for (const l of lotes) {
        const coords = l.poligonoGeo?.geometry?.coordinates?.[0];
        if (Array.isArray(coords)) {
          for (const pt of coords) {
            if (Array.isArray(pt) && pt.length >= 2 && !isNaN(pt[0]) && !isNaN(pt[1])) {
              puntos.push([Number(pt[0]), Number(pt[1])]);
            }
          }
        }
      }
      if (puntos.length > 0) {
        const avgLon = puntos.reduce((s, p) => s + p[0], 0) / puntos.length;
        const avgLat = puntos.reduce((s, p) => s + p[1], 0) / puntos.length;
        return {
          latitud: Number(avgLat.toFixed(5)),
          longitud: Number(avgLon.toFixed(5)),
          fuente: `Centroide KML de ${lotes.filter((l) => l.poligonoGeo).length} lote(s) M2`,
        };
      }
    } catch {}

    return {
      latitud: -35.473,
      longitud: -60.718,
      fuente: 'Coordenadas de referencia (editable)',
    };
  },

  async obtenerPluviometros(tenantId: string): Promise<PluviometroEstacion[]> {
    if (isValidUUID(tenantId)) {
      try {
        const { data, error } = await supabase
          .from('clima_pluviometros')
          .select('*')
          .eq('tenant_id', tenantId)
          .eq('activo', true)
          .order('es_principal', { ascending: false });

        if (!error && data && data.length > 0) {
          const mapped: PluviometroEstacion[] = data.map((d: any) => ({
            id: d.id,
            tenantId: d.tenant_id,
            nombre: d.nombre,
            ubicacion: d.ubicacion || 'Casco Principal',
            latitud: Number(d.latitud),
            longitud: Number(d.longitud),
            mediaMensual10a: Array.isArray(d.media_mensual_10a) && d.media_mensual_10a.length === 12
              ? d.media_mensual_10a.map(Number)
              : [...MEDIA_HISTORICA_10A_DEFAULT],
            esPrincipal: Boolean(d.es_principal),
            activo: Boolean(d.activo),
            createdAt: d.created_at,
          }));
          writeLocal('pluviometros', tenantId, mapped);
          return mapped;
        }
      } catch (err) {
        console.warn('Fallback local obtenerPluviometros:', err);
      }
    }

    const local = readLocal<PluviometroEstacion[]>('pluviometros', tenantId, []);
    if (local.length > 0) return local;

    // Inicializar pluviómetro principal del casco tomando centroide KML si existe
    const coords = await this.detectarCoordenadasDesdeLotesM2(tenantId);
    const inicial: PluviometroEstacion = {
      id: crypto.randomUUID(),
      tenantId,
      nombre: 'Pluviómetro Casco Principal',
      ubicacion: 'Casco / Administración',
      latitud: coords.latitud,
      longitud: coords.longitud,
      mediaMensual10a: [...MEDIA_HISTORICA_10A_DEFAULT],
      esPrincipal: true,
      activo: true,
      createdAt: new Date().toISOString(),
    };
    if (isValidUUID(tenantId)) {
      try {
        await supabase.from('clima_pluviometros').upsert({
          id: inicial.id,
          tenant_id: tenantId,
          nombre: inicial.nombre,
          ubicacion: inicial.ubicacion,
          latitud: inicial.latitud,
          longitud: inicial.longitud,
          media_mensual_10a: inicial.mediaMensual10a,
          es_principal: true,
          activo: true,
        });
      } catch (err) {
        console.warn('No se pudo persistir pluviómetro inicial en nube (usando local):', err);
      }
    }
    writeLocal('pluviometros', tenantId, [inicial]);
    return [inicial];
  },

  async guardarPluviometro(
    tenantId: string,
    input: Omit<PluviometroEstacion, 'id' | 'tenantId' | 'activo' | 'createdAt'>,
    editId?: string
  ): Promise<PluviometroEstacion> {
    const id = editId || crypto.randomUUID();
    const record: PluviometroEstacion = {
      id,
      tenantId,
      ...input,
      activo: true,
      createdAt: new Date().toISOString(),
    };

    if (isValidUUID(tenantId)) {
      try {
        await supabase.from('clima_pluviometros').upsert({
          id,
          tenant_id: tenantId,
          nombre: record.nombre.trim(),
          ubicacion: record.ubicacion.trim(),
          latitud: record.latitud,
          longitud: record.longitud,
          media_mensual_10a: record.mediaMensual10a,
          es_principal: record.esPrincipal,
          activo: true,
        });
      } catch (err) {
        console.warn('Fallback local guardarPluviometro:', err);
      }
    }

    const actuales = await this.obtenerPluviometros(tenantId);
    const next = editId
      ? actuales.map((p) => (p.id === editId ? record : p))
      : [...actuales, record];
    writeLocal('pluviometros', tenantId, next);
    return record;
  },

  // --------------------------------------------------------------------------
  // FN-6.1 & FN-6.2: REGISTRO DE LLUVIAS + COLA OFFLINE CON AUTO-SYNC
  // --------------------------------------------------------------------------

  obtenerColaOffline(tenantId: string): ItemColaOfflineM6[] {
    return readLocal<ItemColaOfflineM6[]>('offline_queue', tenantId, []);
  },

  async obtenerLluvias(tenantId: string): Promise<RegistroLluvia[]> {
    let remotas: RegistroLluvia[] = [];
    if (isValidUUID(tenantId) && (typeof navigator === 'undefined' || navigator.onLine)) {
      try {
        const { data, error } = await supabase
          .from('clima_lluvias')
          .select('*')
          .eq('tenant_id', tenantId)
          .order('fecha', { ascending: false })
          .order('created_at', { ascending: false });

        if (!error && data && data.length > 0) {
          remotas = data.map((d: any) => ({
            id: d.id,
            tenantId: d.tenant_id,
            fecha: d.fecha,
            milimetros: Number(d.milimetros),
            pluviometroId: d.pluviometro_id || '',
            pluviometroNombre: d.pluviometro_nombre || 'Casco Principal',
            loteId: d.lote_id || undefined,
            loteNombre: d.lote_nombre || undefined,
            observaciones: d.observaciones || undefined,
            usuarioRegistro: d.usuario_registro || 'Productor',
            pendienteSyncOffline: false,
            createdAt: d.created_at,
          }));
        }
      } catch (err) {
        console.warn('Fallback local obtenerLluvias:', err);
      }
    }

    const locales = readLocal<RegistroLluvia[]>('lluvias', tenantId, []);
    const pendientes = this.obtenerColaOffline(tenantId).map((q) => ({
      ...q.payload,
      pendienteSyncOffline: true,
    }));

    // Combinar priorizando remotas + pendientes offline no sincronizadas aún
    const base = remotas.length > 0 ? remotas : locales;
    const idsBase = new Set(base.map((b) => b.id));
    const combinadas = [...pendientes.filter((p) => !idsBase.has(p.id)), ...base].sort((a, b) =>
      b.fecha.localeCompare(a.fecha)
    );

    writeLocal('lluvias', tenantId, combinadas);
    return combinadas;
  },

  async registrarLluvia(
    tenantId: string,
    input: Omit<RegistroLluvia, 'id' | 'tenantId' | 'createdAt' | 'pendienteSyncOffline'>
  ): Promise<{ registro: RegistroLluvia; sincronizado: boolean }> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const registro: RegistroLluvia = {
      id,
      tenantId,
      ...input,
      milimetros: Number(Number(input.milimetros).toFixed(1)),
      createdAt: now,
      pendienteSyncOffline: false,
    };

    let sincronizado = false;
    const online = typeof navigator === 'undefined' ? true : navigator.onLine;

    if (online && isValidUUID(tenantId)) {
      try {
        // Asegurar que el pluviómetro exista en clima_pluviometros antes de insertar lluvia (evita 409 FK)
        if (isValidUUID(registro.pluviometroId)) {
          const localesPluv = readLocal<PluviometroEstacion[]>('pluviometros', tenantId, []);
          const pluvMatch = localesPluv.find((p) => p.id === registro.pluviometroId);
          if (pluvMatch) {
            await supabase.from('clima_pluviometros').upsert({
              id: pluvMatch.id,
              tenant_id: tenantId,
              nombre: pluvMatch.nombre,
              ubicacion: pluvMatch.ubicacion || 'Casco Principal',
              latitud: pluvMatch.latitud,
              longitud: pluvMatch.longitud,
              media_mensual_10a: pluvMatch.mediaMensual10a,
              es_principal: pluvMatch.esPrincipal,
              activo: true,
            });
          }
        }

        const { error } = await supabase.from('clima_lluvias').insert({
          id,
          tenant_id: tenantId,
          fecha: registro.fecha,
          milimetros: registro.milimetros,
          pluviometro_id: isValidUUID(registro.pluviometroId) ? registro.pluviometroId : null,
          pluviometro_nombre: registro.pluviometroNombre,
          lote_id: isValidUUID(registro.loteId) ? registro.loteId : null,
          lote_nombre: registro.loteNombre || null,
          observaciones: registro.observaciones || null,
          usuario_registro: registro.usuarioRegistro,
        });
        if (!error) sincronizado = true;
      } catch (err) {
        console.warn('Sin conexión para clima_lluvias, encolando offline:', err);
      }
    }

    if (!sincronizado) {
      registro.pendienteSyncOffline = true;
      const cola = this.obtenerColaOffline(tenantId);
      writeLocal('offline_queue', tenantId, [
        ...cola,
        { id, entidad: 'lluvia', tenantId, payload: registro, creadoEn: now },
      ]);
    }

    const actuales = readLocal<RegistroLluvia[]>('lluvias', tenantId, []);
    const next = [registro, ...actuales].sort((a, b) => b.fecha.localeCompare(a.fecha));
    writeLocal('lluvias', tenantId, next);

    return { registro, sincronizado };
  },

  async sincronizarColaOffline(tenantId: string): Promise<{ sincronizados: number; restantes: number }> {
    const cola = this.obtenerColaOffline(tenantId);
    if (cola.length === 0) return { sincronizados: 0, restantes: 0 };
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { sincronizados: 0, restantes: cola.length };
    }

    const restantes: ItemColaOfflineM6[] = [];
    const idsOk = new Set<string>();

    for (const item of cola) {
      if (!isValidUUID(tenantId)) {
        // En modo demo sin UUID, marcar como sincronizado localmente al recuperar señal
        idsOk.add(item.id);
        continue;
      }
      try {
        const r = item.payload;
        const { error } = await supabase.from('clima_lluvias').upsert({
          id: r.id,
          tenant_id: tenantId,
          fecha: r.fecha,
          milimetros: r.milimetros,
          pluviometro_id: isValidUUID(r.pluviometroId) ? r.pluviometroId : null,
          pluviometro_nombre: r.pluviometroNombre,
          lote_id: isValidUUID(r.loteId) ? r.loteId : null,
          lote_nombre: r.loteNombre || null,
          observaciones: r.observaciones || null,
          usuario_registro: r.usuarioRegistro,
        });
        if (error) {
          restantes.push(item);
        } else {
          idsOk.add(item.id);
        }
      } catch {
        restantes.push(item);
      }
    }

    writeLocal('offline_queue', tenantId, restantes);
    if (idsOk.size > 0) {
      const lluvias = readLocal<RegistroLluvia[]>('lluvias', tenantId, []);
      writeLocal(
        'lluvias',
        tenantId,
        lluvias.map((l) => (idsOk.has(l.id) ? { ...l, pendienteSyncOffline: false } : l))
      );
    }

    return { sincronizados: idsOk.size, restantes: restantes.length };
  },

  async eliminarLluvia(tenantId: string, id: string): Promise<void> {
    if (isValidUUID(tenantId)) {
      try {
        await supabase.from('clima_lluvias').delete().eq('id', id).eq('tenant_id', tenantId);
      } catch {}
    }
    const actuales = readLocal<RegistroLluvia[]>('lluvias', tenantId, []);
    writeLocal('lluvias', tenantId, actuales.filter((l) => l.id !== id));
    const cola = this.obtenerColaOffline(tenantId);
    writeLocal('offline_queue', tenantId, cola.filter((c) => c.id !== id));
  },

  // --------------------------------------------------------------------------
  // FN-6.3: REGISTRO DE EVENTOS CLIMÁTICOS ADVERSOS (GRANIZO / HELADAS)
  // --------------------------------------------------------------------------

  async obtenerEventosAdversos(tenantId: string): Promise<EventoClimaticoAdverso[]> {
    if (isValidUUID(tenantId)) {
      try {
        const { data, error } = await supabase
          .from('clima_eventos_adversos')
          .select('*')
          .eq('tenant_id', tenantId)
          .order('fecha', { ascending: false });

        if (!error && data && data.length > 0) {
          const mapped: EventoClimaticoAdverso[] = data.map((d: any) => ({
            id: d.id,
            tenantId: d.tenant_id,
            fecha: d.fecha,
            tipo: d.tipo,
            severidad: d.severidad,
            loteId: d.lote_id || undefined,
            loteNombre: d.lote_nombre,
            campanaId: d.campana_id || undefined,
            campanaNombre: d.campana_nombre || undefined,
            danoFoliarPct: Number(d.dano_foliar_pct || 0),
            superficieAfectadaHa: d.superficie_afectada_ha != null ? Number(d.superficie_afectada_ha) : undefined,
            aseguradoraNotificada: Boolean(d.aseguradora_notificada),
            nroSiniestro: d.nro_siniestro || undefined,
            observaciones: d.observaciones || undefined,
            usuarioRegistro: d.usuario_registro || 'Agrónomo',
            createdAt: d.created_at,
          }));
          writeLocal('eventos_adversos', tenantId, mapped);
          return mapped;
        }
      } catch (err) {
        console.warn('Fallback local obtenerEventosAdversos:', err);
      }
    }
    return readLocal<EventoClimaticoAdverso[]>('eventos_adversos', tenantId, []);
  },

  async registrarEventoAdverso(
    tenantId: string,
    input: Omit<EventoClimaticoAdverso, 'id' | 'tenantId' | 'createdAt'>
  ): Promise<EventoClimaticoAdverso> {
    const id = crypto.randomUUID();
    const record: EventoClimaticoAdverso = {
      id,
      tenantId,
      ...input,
      danoFoliarPct: Math.min(100, Math.max(0, Number(input.danoFoliarPct) || 0)),
      createdAt: new Date().toISOString(),
    };

    if (isValidUUID(tenantId)) {
      try {
        await supabase.from('clima_eventos_adversos').insert({
          id,
          tenant_id: tenantId,
          fecha: record.fecha,
          tipo: record.tipo,
          severidad: record.severidad,
          lote_id: isValidUUID(record.loteId) ? record.loteId : null,
          lote_nombre: record.loteNombre,
          campana_id: isValidUUID(record.campanaId) ? record.campanaId : null,
          campana_nombre: record.campanaNombre || null,
          dano_foliar_pct: record.danoFoliarPct,
          superficie_afectada_ha: record.superficieAfectadaHa ?? null,
          aseguradora_notificada: record.aseguradoraNotificada,
          nro_siniestro: record.nroSiniestro || null,
          observaciones: record.observaciones || null,
          usuario_registro: record.usuarioRegistro,
        });
      } catch (err) {
        console.warn('Fallback local registrarEventoAdverso:', err);
      }
    }

    const actuales = readLocal<EventoClimaticoAdverso[]>('eventos_adversos', tenantId, []);
    writeLocal('eventos_adversos', tenantId, [record, ...actuales]);
    return record;
  },

  async eliminarEventoAdverso(tenantId: string, id: string): Promise<void> {
    if (isValidUUID(tenantId)) {
      try {
        await supabase.from('clima_eventos_adversos').delete().eq('id', id).eq('tenant_id', tenantId);
      } catch {}
    }
    const actuales = readLocal<EventoClimaticoAdverso[]>('eventos_adversos', tenantId, []);
    writeLocal('eventos_adversos', tenantId, actuales.filter((e) => e.id !== id));
  },

  // --------------------------------------------------------------------------
  // FN-6.4: PRONÓSTICO METEOROLÓGICO POR COORDENADAS EXACTAS (OPEN-METEO)
  // --------------------------------------------------------------------------

  async obtenerPronosticoOpenMeteo(
    tenantId: string,
    latitud: number,
    longitud: number,
    fuenteCoordenadas: string,
    forzarRefresh = false
  ): Promise<PronosticoEstablecimiento> {
    const cached = readLocal<PronosticoEstablecimiento | null>('pronostico_cache', tenantId, null);
    if (
      !forzarRefresh &&
      cached &&
      Math.abs(cached.latitud - latitud) < 0.002 &&
      Math.abs(cached.longitud - longitud) < 0.002
    ) {
      const edadMin = (Date.now() - new Date(cached.actualizadoEn).getTime()) / 60000;
      if (edadMin < 30) {
        return cached;
      }
    }

    try {
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${latitud.toFixed(5)}&longitude=${longitud.toFixed(5)}` +
        `&current=temperature_2m,relative_humidity_2m,wind_speed_10m` +
        `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max` +
        `&timezone=America%2FArgentina%2FBuenos_Aires&forecast_days=7`;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);

      if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
      const json = await res.json();

      const times: string[] = json?.daily?.time || [];
      const dias: DiaPronostico[] = times.map((fecha, idx) => {
        const wCode = Number(json.daily.weather_code?.[idx] ?? 0);
        const tMin = Number(json.daily.temperature_2m_min?.[idx] ?? 0);
        const tMax = Number(json.daily.temperature_2m_max?.[idx] ?? 0);
        const lluviaMm = Number((json.daily.precipitation_sum?.[idx] ?? 0).toFixed(1));
        const prob = Number(json.daily.precipitation_probability_max?.[idx] ?? 0);
        const viento = Number((json.daily.wind_speed_10m_max?.[idx] ?? 0).toFixed(1));

        return {
          fecha,
          weatherCode: wCode,
          descripcion: describirCodigoWMO(wCode),
          tempMinC: Number(tMin.toFixed(1)),
          tempMaxC: Number(tMax.toFixed(1)),
          lluviaMm,
          probLluviaPct: prob,
          vientoMaxKmh: viento,
          ventanaPulverizacion: evaluarVentanaPulverizacion(viento, prob, lluviaMm),
        };
      });

      const pronostico: PronosticoEstablecimiento = {
        latitud,
        longitud,
        fuenteCoordenadas,
        actualizadoEn: new Date().toISOString(),
        temperaturaActualC:
          json?.current?.temperature_2m != null ? Number(Number(json.current.temperature_2m).toFixed(1)) : undefined,
        vientoActualKmh:
          json?.current?.wind_speed_10m != null ? Number(Number(json.current.wind_speed_10m).toFixed(1)) : undefined,
        humedadActualPct:
          json?.current?.relative_humidity_2m != null ? Number(json.current.relative_humidity_2m) : undefined,
        dias,
        enVivo: true,
      };

      writeLocal('pronostico_cache', tenantId, pronostico);
      return pronostico;
    } catch (err) {
      console.warn('Open-Meteo no disponible, usando caché local:', err);
      if (cached) return { ...cached, enVivo: false };
      return {
        latitud,
        longitud,
        fuenteCoordenadas,
        actualizadoEn: new Date().toISOString(),
        dias: [],
        enVivo: false,
      };
    }
  },

  // --------------------------------------------------------------------------
  // FN-6.5, FN-6.6 & FN-6.7: MAQUINARIA, HORÓMETROS MONÓTONOS Y SERVICES
  // --------------------------------------------------------------------------

  async obtenerMaquinaria(tenantId: string): Promise<MaquinaPropia[]> {
    if (isValidUUID(tenantId)) {
      try {
        const { data, error } = await supabase
          .from('maquinaria_flota')
          .select('*')
          .eq('tenant_id', tenantId)
          .eq('activo', true)
          .order('nombre', { ascending: true });

        if (!error && data && data.length > 0) {
          const mapped: MaquinaPropia[] = data.map((d: any) => ({
            id: d.id,
            tenantId: d.tenant_id,
            codigo: d.codigo,
            nombre: d.nombre,
            tipo: d.tipo,
            marca: d.marca,
            modelo: d.modelo,
            anio: d.anio ? Number(d.anio) : undefined,
            nroChasisMotor: d.nro_chasis_motor || undefined,
            patente: d.patente || undefined,
            implementosAsociados: d.implementos_asociados || undefined,
            unidadUso: d.unidad_uso || 'hs',
            horometroActual: Number(d.horometro_actual || 0),
            ultimoServiceHs: Number(d.ultimo_service_hs || 0),
            intervaloServiceHs: Number(d.intervalo_service_hs || 250),
            fechaUltimoService: d.fecha_ultimo_service || undefined,
            estado: d.estado || 'operativa',
            observaciones: d.observaciones || undefined,
            activo: Boolean(d.activo),
            createdAt: d.created_at,
          }));
          writeLocal('maquinaria', tenantId, mapped);
          return mapped;
        }
      } catch (err) {
        console.warn('Fallback local obtenerMaquinaria:', err);
      }
    }
    return readLocal<MaquinaPropia[]>('maquinaria', tenantId, []);
  },

  async guardarMaquina(
    tenantId: string,
    input: Omit<MaquinaPropia, 'id' | 'tenantId' | 'activo' | 'createdAt'>,
    editId?: string
  ): Promise<MaquinaPropia> {
    const id = editId || crypto.randomUUID();
    const record: MaquinaPropia = {
      id,
      tenantId,
      ...input,
      horometroActual: Math.max(0, Number(input.horometroActual) || 0),
      ultimoServiceHs: Math.max(0, Number(input.ultimoServiceHs) || 0),
      intervaloServiceHs: Math.max(1, Number(input.intervaloServiceHs) || 250),
      activo: true,
      createdAt: new Date().toISOString(),
    };

    if (isValidUUID(tenantId)) {
      try {
        await supabase.from('maquinaria_flota').upsert({
          id,
          tenant_id: tenantId,
          codigo: record.codigo.trim(),
          nombre: record.nombre.trim(),
          tipo: record.tipo,
          marca: record.marca.trim(),
          modelo: record.modelo.trim(),
          anio: record.anio || null,
          nro_chasis_motor: record.nroChasisMotor || null,
          patente: record.patente || null,
          implementos_asociados: record.implementosAsociados || null,
          unidad_uso: record.unidadUso,
          horometro_actual: record.horometroActual,
          ultimo_service_hs: record.ultimoServiceHs,
          intervalo_service_hs: record.intervaloServiceHs,
          fecha_ultimo_service: record.fechaUltimoService || null,
          estado: record.estado,
          observaciones: record.observaciones || null,
          activo: true,
        });
      } catch (err) {
        console.warn('Fallback local guardarMaquina:', err);
      }
    }

    const actuales = readLocal<MaquinaPropia[]>('maquinaria', tenantId, []);
    const next = editId
      ? actuales.map((m) => (m.id === editId ? record : m))
      : [...actuales, record];
    writeLocal('maquinaria', tenantId, next);
    return record;
  },

  async eliminarMaquina(tenantId: string, id: string): Promise<void> {
    if (isValidUUID(tenantId)) {
      try {
        await supabase.from('maquinaria_flota').update({ activo: false }).eq('id', id).eq('tenant_id', tenantId);
      } catch {}
    }
    const actuales = readLocal<MaquinaPropia[]>('maquinaria', tenantId, []);
    writeLocal('maquinaria', tenantId, actuales.filter((m) => m.id !== id));
  },

  async obtenerLecturasHorometro(tenantId: string, maquinariaId?: string): Promise<LecturaHorometro[]> {
    if (isValidUUID(tenantId)) {
      try {
        let q = supabase
          .from('maquinaria_lecturas')
          .select('*')
          .eq('tenant_id', tenantId)
          .order('fecha', { ascending: false })
          .order('created_at', { ascending: false });
        if (maquinariaId) q = q.eq('maquinaria_id', maquinariaId);

        const { data, error } = await q;
        if (!error && data && data.length > 0) {
          const mapped: LecturaHorometro[] = data.map((d: any) => ({
            id: d.id,
            tenantId: d.tenant_id,
            maquinariaId: d.maquinaria_id,
            maquinariaNombre: d.maquinaria_nombre || undefined,
            fecha: d.fecha,
            unidadUso: d.unidad_uso || 'hs',
            lecturaAnterior: Number(d.lectura_anterior),
            lecturaNueva: Number(d.lectura_nueva),
            deltaUso: Number(d.delta_uso),
            operario: d.operario,
            observaciones: d.observaciones || undefined,
            createdAt: d.created_at,
          }));
          if (!maquinariaId) writeLocal('lecturas_horometro', tenantId, mapped);
          return mapped;
        }
      } catch {}
    }
    const all = readLocal<LecturaHorometro[]>('lecturas_horometro', tenantId, []);
    return maquinariaId ? all.filter((l) => l.maquinariaId === maquinariaId) : all;
  },

  /**
   * FN-6.6: Registra lectura de horómetro/km con VALIDACIÓN DE AVANCE MONÓTONO.
   * Rechaza estrictamente cualquier lectura menor al último horómetro registrado.
   */
  async registrarLecturaHorometro(
    tenantId: string,
    maquina: MaquinaPropia,
    input: { fecha: string; lecturaNueva: number; operario: string; observaciones?: string }
  ): Promise<LecturaHorometro> {
    const lecturaNueva = Number(input.lecturaNueva);
    const lecturaAnterior = Number(maquina.horometroActual) || 0;

    if (isNaN(lecturaNueva) || lecturaNueva < lecturaAnterior) {
      throw new Error(
        `Validación de avance monótono (FN-6.6): la nueva lectura (${lecturaNueva} ${maquina.unidadUso}) no puede ser inferior al último valor registrado (${lecturaAnterior} ${maquina.unidadUso}).`
      );
    }

    const deltaUso = Number((lecturaNueva - lecturaAnterior).toFixed(2));
    const id = crypto.randomUUID();
    const lectura: LecturaHorometro = {
      id,
      tenantId,
      maquinariaId: maquina.id,
      maquinariaNombre: maquina.nombre,
      fecha: input.fecha,
      unidadUso: maquina.unidadUso,
      lecturaAnterior,
      lecturaNueva,
      deltaUso,
      operario: input.operario.trim() || 'Operario',
      observaciones: input.observaciones?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    if (isValidUUID(tenantId)) {
      try {
        await supabase.from('maquinaria_lecturas').insert({
          id,
          tenant_id: tenantId,
          maquinaria_id: maquina.id,
          maquinaria_nombre: maquina.nombre,
          fecha: lectura.fecha,
          unidad_uso: lectura.unidadUso,
          lectura_anterior: lecturaAnterior,
          lectura_nueva: lecturaNueva,
          delta_uso: deltaUso,
          operario: lectura.operario,
          observaciones: lectura.observaciones || null,
        });
      } catch (err) {
        console.warn('Fallback local registrarLecturaHorometro:', err);
      }
    }

    // Actualizar horometroActual en la máquina
    await this.guardarMaquina(
      tenantId,
      {
        codigo: maquina.codigo,
        nombre: maquina.nombre,
        tipo: maquina.tipo,
        marca: maquina.marca,
        modelo: maquina.modelo,
        anio: maquina.anio,
        nroChasisMotor: maquina.nroChasisMotor,
        patente: maquina.patente,
        implementosAsociados: maquina.implementosAsociados,
        unidadUso: maquina.unidadUso,
        horometroActual: lecturaNueva,
        ultimoServiceHs: maquina.ultimoServiceHs,
        intervaloServiceHs: maquina.intervaloServiceHs,
        fechaUltimoService: maquina.fechaUltimoService,
        estado: maquina.estado,
        observaciones: maquina.observaciones,
      },
      maquina.id
    );

    const prev = readLocal<LecturaHorometro[]>('lecturas_horometro', tenantId, []);
    writeLocal('lecturas_horometro', tenantId, [lectura, ...prev]);
    return lectura;
  },

  async obtenerServicesMaquinaria(tenantId: string, maquinariaId?: string): Promise<RegistroServiceMaquinaria[]> {
    if (isValidUUID(tenantId)) {
      try {
        let q = supabase
          .from('maquinaria_services')
          .select('*')
          .eq('tenant_id', tenantId)
          .order('fecha', { ascending: false });
        if (maquinariaId) q = q.eq('maquinaria_id', maquinariaId);

        const { data, error } = await q;
        if (!error && data && data.length > 0) {
          const mapped: RegistroServiceMaquinaria[] = data.map((d: any) => ({
            id: d.id,
            tenantId: d.tenant_id,
            maquinariaId: d.maquinaria_id,
            maquinariaNombre: d.maquinaria_nombre || undefined,
            fecha: d.fecha,
            horometroAlService: Number(d.horometro_al_service),
            tipoService: d.tipo_service,
            repuestosDetalle: d.repuestos_detalle,
            costoUsd: Number(d.costo_usd || 0),
            tallerResponsable: d.taller_responsable,
            imputadoFinanzasM5: Boolean(d.imputado_finanzas_m5),
            observaciones: d.observaciones || undefined,
            usuarioRegistro: d.usuario_registro || 'Administrador',
            createdAt: d.created_at,
          }));
          if (!maquinariaId) writeLocal('services_maquinaria', tenantId, mapped);
          return mapped;
        }
      } catch {}
    }
    const all = readLocal<RegistroServiceMaquinaria[]>('services_maquinaria', tenantId, []);
    return maquinariaId ? all.filter((s) => s.maquinariaId === maquinariaId) : all;
  },

  /**
   * FN-6.5 & FN-6.7: Registra un Service mecánico, reinicia contador preventivo
   * y (si el usuario lo solicita y tiene FN-1.3) imputa el gasto automáticamente a M5 (Maquinaria).
   */
  async registrarServiceMaquinaria(
    tenantId: string,
    maquina: MaquinaPropia,
    input: {
      fecha: string;
      horometroAlService: number;
      tipoService: string;
      repuestosDetalle: string;
      costoUsd: number;
      tallerResponsable: string;
      imputarEnFinanzasM5: boolean;
      observaciones?: string;
      usuarioRegistro: string;
    }
  ): Promise<RegistroServiceMaquinaria> {
    const hsService = Number(input.horometroAlService);
    if (isNaN(hsService) || hsService < 0) {
      throw new Error('Ingresá un horómetro válido para el service.');
    }

    const id = crypto.randomUUID();
    const costoUsd = Math.max(0, Number(input.costoUsd) || 0);
    let imputadoM5 = false;

    // Integración opcional M6 -> M5: registrar gasto en Comprobantes (Centro de Costo: Maquinaria)
    if (input.imputarEnFinanzasM5 && costoUsd > 0) {
      try {
        const tc = await stockService.obtenerTipoCambioEnVivo(tenantId);
        const tcRef = tc.bnaDivisaComprador || tc.oficialBna || 1596;
        const venc = new Date(new Date(`${input.fecha}T00:00:00`).getTime() + 15 * 86400000)
          .toISOString()
          .split('T')[0];

        await finanzasService.registrarComprobante(tenantId, {
          tipoComprobante: 'Remito / Recibo',
          puntoVenta: '0001',
          numeroComprobante: `SRV-${String(Date.now()).slice(-6)}`,
          fechaEmision: input.fecha,
          fechaVencimiento: venc,
          proveedorRazonSocial: input.tallerResponsable.trim() || 'Taller Mecánico Rural',
          proveedorCuit: '',
          moneda: 'USD',
          tcOperacionInmutable: tcRef,
          netoGravado: costoUsd,
          iva21: 0,
          iva105: 0,
          percepcionesOtros: 0,
          totalOriginal: costoUsd,
          centroCostoTipo: 'maquinaria',
          centroCostoId: maquina.id,
          centroCostoNombre: `Maquinaria: ${maquina.nombre} (${maquina.codigo})`,
          rubro: 'Repuestos y Mantenimiento',
          estadoPago: 'pendiente',
          montoPagado: 0,
          origenCarga: 'manual',
          renglones: [],
          ingresadoGalponM4: false,
          usuarioRegistro: input.usuarioRegistro,
          observaciones: `[M6 Service] ${input.tipoService} — Repuestos: ${input.repuestosDetalle}`,
        });
        imputadoM5 = true;
      } catch (err) {
        console.warn('No se pudo imputar service en Finanzas M5 (no bloqueante):', err);
      }
    }

    const record: RegistroServiceMaquinaria = {
      id,
      tenantId,
      maquinariaId: maquina.id,
      maquinariaNombre: maquina.nombre,
      fecha: input.fecha,
      horometroAlService: hsService,
      tipoService: input.tipoService.trim(),
      repuestosDetalle: input.repuestosDetalle.trim(),
      costoUsd,
      tallerResponsable: input.tallerResponsable.trim() || 'Taller Propio',
      imputadoFinanzasM5: imputadoM5,
      observaciones: input.observaciones?.trim() || undefined,
      usuarioRegistro: input.usuarioRegistro,
      createdAt: new Date().toISOString(),
    };

    if (isValidUUID(tenantId)) {
      try {
        await supabase.from('maquinaria_services').insert({
          id,
          tenant_id: tenantId,
          maquinaria_id: maquina.id,
          maquinaria_nombre: maquina.nombre,
          fecha: record.fecha,
          horometro_al_service: record.horometroAlService,
          tipo_service: record.tipoService,
          repuestos_detalle: record.repuestosDetalle,
          costo_usd: record.costoUsd,
          taller_responsable: record.tallerResponsable,
          imputado_finanzas_m5: record.imputadoFinanzasM5,
          observaciones: record.observaciones || null,
          usuario_registro: record.usuarioRegistro,
        });
      } catch (err) {
        console.warn('Fallback local registrarServiceMaquinaria:', err);
      }
    }

    // Reiniciar ultimoServiceHs (y actualizar horometroActual si el service fue a un valor mayor)
    await this.guardarMaquina(
      tenantId,
      {
        codigo: maquina.codigo,
        nombre: maquina.nombre,
        tipo: maquina.tipo,
        marca: maquina.marca,
        modelo: maquina.modelo,
        anio: maquina.anio,
        nroChasisMotor: maquina.nroChasisMotor,
        patente: maquina.patente,
        implementosAsociados: maquina.implementosAsociados,
        unidadUso: maquina.unidadUso,
        horometroActual: Math.max(maquina.horometroActual, hsService),
        ultimoServiceHs: hsService,
        intervaloServiceHs: maquina.intervaloServiceHs,
        fechaUltimoService: record.fecha,
        estado: 'operativa',
        observaciones: maquina.observaciones,
      },
      maquina.id
    );

    const prev = readLocal<RegistroServiceMaquinaria[]>('services_maquinaria', tenantId, []);
    writeLocal('services_maquinaria', tenantId, [record, ...prev]);
    return record;
  },

  // --------------------------------------------------------------------------
  // FN-6.8: NÓMINA DE PERSONAL Y PRESTADORES DE SERVICIOS (CONTROL DE ART)
  // --------------------------------------------------------------------------

  async obtenerNomina(tenantId: string): Promise<PrestadorPersonal[]> {
    if (isValidUUID(tenantId)) {
      try {
        const { data, error } = await supabase
          .from('rrhh_nomina_prestadores')
          .select('*')
          .eq('tenant_id', tenantId)
          .eq('activo', true)
          .order('nombre_completo', { ascending: true });

        if (!error && data && data.length > 0) {
          const mapped: PrestadorPersonal[] = data.map((d: any) => ({
            id: d.id,
            tenantId: d.tenant_id,
            nombreCompleto: d.nombre_completo,
            dniCuit: d.dni_cuit,
            tipoVinculo: d.tipo_vinculo,
            rolOficio: d.rol_oficio,
            telefono: d.telefono,
            email: d.email || undefined,
            artAseguradora: d.art_aseguradora || undefined,
            artPoliza: d.art_poliza || undefined,
            artVencimiento: d.art_vencimiento || undefined,
            activo: Boolean(d.activo),
            observaciones: d.observaciones || undefined,
            createdAt: d.created_at,
          }));
          writeLocal('nomina', tenantId, mapped);
          return mapped;
        }
      } catch (err) {
        console.warn('Fallback local obtenerNomina:', err);
      }
    }
    return readLocal<PrestadorPersonal[]>('nomina', tenantId, []);
  },

  async guardarPrestador(
    tenantId: string,
    input: Omit<PrestadorPersonal, 'id' | 'tenantId' | 'activo' | 'createdAt'>,
    editId?: string
  ): Promise<PrestadorPersonal> {
    const id = editId || crypto.randomUUID();
    const record: PrestadorPersonal = {
      id,
      tenantId,
      ...input,
      activo: true,
      createdAt: new Date().toISOString(),
    };

    if (isValidUUID(tenantId)) {
      try {
        await supabase.from('rrhh_nomina_prestadores').upsert({
          id,
          tenant_id: tenantId,
          nombre_completo: record.nombreCompleto.trim(),
          dni_cuit: record.dniCuit.trim(),
          tipo_vinculo: record.tipoVinculo,
          rol_oficio: record.rolOficio.trim(),
          telefono: record.telefono.trim(),
          email: record.email?.trim() || null,
          art_aseguradora: record.artAseguradora?.trim() || null,
          art_poliza: record.artPoliza?.trim() || null,
          art_vencimiento: record.artVencimiento || null,
          activo: true,
          observaciones: record.observaciones?.trim() || null,
        });
      } catch (err) {
        console.warn('Fallback local guardarPrestador:', err);
      }
    }

    const actuales = readLocal<PrestadorPersonal[]>('nomina', tenantId, []);
    const next = editId
      ? actuales.map((p) => (p.id === editId ? record : p))
      : [...actuales, record];
    writeLocal('nomina', tenantId, next);
    return record;
  },

  async eliminarPrestador(tenantId: string, id: string): Promise<void> {
    if (isValidUUID(tenantId)) {
      try {
        await supabase
          .from('rrhh_nomina_prestadores')
          .update({ activo: false })
          .eq('id', id)
          .eq('tenant_id', tenantId);
      } catch {}
    }
    const actuales = readLocal<PrestadorPersonal[]>('nomina', tenantId, []);
    writeLocal('nomina', tenantId, actuales.filter((p) => p.id !== id));
  },

  // --------------------------------------------------------------------------
  // RESUMEN CONSOLIDADO PARA HUB M6 Y FUTURO DASHBOARD EJECUTIVO (M7)
  // --------------------------------------------------------------------------

  async obtenerResumenM6(tenantId: string): Promise<ResumenM6Dashboard> {
    const [lluvias, maquinas, nomina] = await Promise.all([
      this.obtenerLluvias(tenantId),
      this.obtenerMaquinaria(tenantId),
      this.obtenerNomina(tenantId),
    ]);

    const hoy = new Date();
    const hace30d = new Date(hoy.getTime() - 30 * 86400000).toISOString().split('T')[0];
    const hace365d = new Date(hoy.getTime() - 365 * 86400000).toISOString().split('T')[0];

    const lluviaUltimos30DiasMm = Number(
      lluvias.filter((l) => l.fecha >= hace30d).reduce((s, l) => s + l.milimetros, 0).toFixed(1)
    );
    const lluviaAcumulada12mMm = Number(
      lluvias.filter((l) => l.fecha >= hace365d).reduce((s, l) => s + l.milimetros, 0).toFixed(1)
    );

    let maquinasServiceVencido = 0;
    let maquinasServiceProximo = 0;
    for (const m of maquinas) {
      const st = calcularEstadoService(m);
      if (st.semaforo === 'vencido') maquinasServiceVencido++;
      else if (st.semaforo === 'proximo') maquinasServiceProximo++;
    }

    let prestadoresArtVencida = 0;
    let prestadoresArtPorVencer = 0;
    for (const p of nomina) {
      const st = calcularEstadoArt(p.artVencimiento);
      if (st.estado === 'vencida') prestadoresArtVencida++;
      else if (st.estado === 'por_vencer') prestadoresArtPorVencer++;
    }

    return {
      lluviaUltimos30DiasMm,
      lluviaAcumulada12mMm,
      pendientesSyncOffline: this.obtenerColaOffline(tenantId).length,
      maquinasTotal: maquinas.length,
      maquinasServiceVencido,
      maquinasServiceProximo,
      prestadoresArtVencida,
      prestadoresArtPorVencer,
    };
  },
};
