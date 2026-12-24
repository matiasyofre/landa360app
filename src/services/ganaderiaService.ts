// ==============================================================================
// LANDA360: SERVICIO INTEGRADO DE GANADERÍA & RFID
// Manejo de catálogos paramétricos, inventario real, cálculos EV/ha, GDP y
// Parser de alta compatibilidad para bastones y balanzas Tru-Test oficiales
// ==============================================================================

import {
  CategoriaGanadera,
  Rodeo,
  PotreroGanadero,
  RazaGanadera,
  FarmacoVeterinario,
  Animal,
  MovimientoHacienda,
  PesadaAnimal,
  EventoSanitario,
  CostoGanadero,
  InconsistenciaGanadera,
  LecturaRFID
} from '../types/ganaderia';
import { auditService } from './auditService';

const STORAGE_KEY_CATEGORIAS = 'landa360_ganaderia_categorias';
const STORAGE_KEY_RODEOS = 'landa360_ganaderia_rodeos';
const STORAGE_KEY_POTREROS = 'landa360_ganaderia_potreros';
const STORAGE_KEY_RAZAS = 'landa360_ganaderia_razas';
const STORAGE_KEY_FARMACOS = 'landa360_ganaderia_farmacos';
const STORAGE_KEY_ANIMALES = 'landa360_ganaderia_animales';
const STORAGE_KEY_MOVIMIENTOS = 'landa360_ganaderia_movimientos';
const STORAGE_KEY_PESADAS = 'landa360_ganaderia_pesadas';
const STORAGE_KEY_SANIDAD = 'landa360_ganaderia_sanidad';
const STORAGE_KEY_COSTOS = 'landa360_ganaderia_costos';

function getActiveTenantId(): string {
  try {
    const raw = localStorage.getItem('landa360_active_tenant');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.id) return String(parsed.id);
    }
  } catch {}
  return 'default';
}

function tenantStorageKey(baseKey: string): string {
  return `${baseKey}_${getActiveTenantId()}`;
}

// Catálogos Paramétricos Base (Sin datos mock de animales)
const DEFAULT_CATEGORIAS: CategoriaGanadera[] = [
  { id: 'cat-1', tenant_id: 'default', nombre: 'Vaca de Cría', sexo: 'Hembra', factor_ev: 1.00, peso_referencia_kg: 420, activo: true },
  { id: 'cat-2', tenant_id: 'default', nombre: 'Vaquillona', sexo: 'Hembra', factor_ev: 0.75, peso_referencia_kg: 320, activo: true },
  { id: 'cat-3', tenant_id: 'default', nombre: 'Ternero / Ternera', sexo: 'Indefinido', factor_ev: 0.40, peso_referencia_kg: 160, activo: true },
  { id: 'cat-4', tenant_id: 'default', nombre: 'Novillito', sexo: 'Macho', factor_ev: 0.75, peso_referencia_kg: 340, activo: true },
  { id: 'cat-5', tenant_id: 'default', nombre: 'Novillo', sexo: 'Macho', factor_ev: 1.00, peso_referencia_kg: 460, activo: true },
  { id: 'cat-6', tenant_id: 'default', nombre: 'Toro', sexo: 'Macho', factor_ev: 1.50, peso_referencia_kg: 750, activo: true },
];

const DEFAULT_RODEOS: Rodeo[] = [
  { id: 'rod-cria', tenant_id: 'default', nombre: 'Rodeo Cría General', finalidad: 'Cría', color_identificador: '#83A653', potrero_id: 'pot-1', potrero_nombre: 'Lote 1 - La Laguna', observaciones: 'Vacas y vaquillonas de cría', activo: true },
  { id: 'rod-invernada', tenant_id: 'default', nombre: 'Invernada Novillos', finalidad: 'Invernada / Engorde', color_identificador: '#536747', potrero_id: 'pot-2', potrero_nombre: 'Lote 2 - El Trébol', observaciones: 'Engorde pastoril', activo: true },
  { id: 'rod-recria', tenant_id: 'default', nombre: 'Vaquillonas Reposición', finalidad: 'Recría', color_identificador: '#B6A77D', potrero_id: 'pot-3', potrero_nombre: 'Lote 3 - El Monte', observaciones: 'Hembras para reposición', activo: true },
];

const DEFAULT_POTREROS: PotreroGanadero[] = [
  { id: 'pot-1', tenant_id: 'default', nombre: 'Lote 1 - La Laguna', superficie_ha: 110, recurso_forrajero: 'Pastura Cultivada Alfalfa', receptividad_objetivo_ev_ha: 1.0, dias_descanso_actual: 18, activo: true },
  { id: 'pot-2', tenant_id: 'default', nombre: 'Lote 2 - El Trébol', superficie_ha: 88, recurso_forrajero: 'Pastura Consociada', receptividad_objetivo_ev_ha: 0.9, dias_descanso_actual: 24, activo: true },
  { id: 'pot-3', tenant_id: 'default', nombre: 'Lote 3 - El Monte', superficie_ha: 120, recurso_forrajero: 'Campo Natural', receptividad_objetivo_ev_ha: 0.7, dias_descanso_actual: 32, activo: true },
];

const DEFAULT_RAZAS: RazaGanadera[] = [
  { id: 'raz-1', tenant_id: 'default', nombre: 'Hereford', activo: true },
  { id: 'raz-2', tenant_id: 'default', nombre: 'Polled Hereford', activo: true },
  { id: 'raz-3', tenant_id: 'default', nombre: 'Careta', activo: true },
  { id: 'raz-4', tenant_id: 'default', nombre: 'Braford', activo: true },
];

const DEFAULT_FARMACOS: FarmacoVeterinario[] = [
  { id: 'far-1', tenant_id: 'default', nombre_comercial: 'Aftosa Bivalente Oficial', principio_activo: 'Virus inactivado Aftosa', tipo: 'Vacuna', dias_carencia_faena: 0, dosis_sugerida: '2 ml vía subcutánea', activo: true },
  { id: 'far-2', tenant_id: 'default', nombre_comercial: 'Carbunclo Cepa Pasteur', principio_activo: 'Bacillus anthracis vivo atenuado', tipo: 'Vacuna', dias_carencia_faena: 0, dosis_sugerida: '2 ml SC', activo: true },
  { id: 'far-3', tenant_id: 'default', nombre_comercial: 'Ivermectina 3.15%', principio_activo: 'Ivermectina', tipo: 'Antiparasitario', dias_carencia_faena: 48, dosis_sugerida: '1 ml cada 50 kg', activo: true },
];

export const ganaderiaService = {
  // --- LIMPIEZA TOTAL DE DATOS MOCK O DE PRUEBA ---
  limpiarDatosDePrueba() {
    localStorage.removeItem(tenantStorageKey(STORAGE_KEY_ANIMALES));
    localStorage.removeItem(tenantStorageKey(STORAGE_KEY_PESADAS));
    localStorage.removeItem(tenantStorageKey(STORAGE_KEY_MOVIMIENTOS));
    localStorage.removeItem(tenantStorageKey(STORAGE_KEY_COSTOS));
    localStorage.removeItem(tenantStorageKey(STORAGE_KEY_SANIDAD));
    // Se conservan los catálogos maestros de potreros y rodeos
  },

  // --- MAESTROS PARAMÉTRICOS ---
  getCategorias(): CategoriaGanadera[] {
    const data = localStorage.getItem(tenantStorageKey(STORAGE_KEY_CATEGORIAS));
    if (data === null) {
      localStorage.setItem(tenantStorageKey(STORAGE_KEY_CATEGORIAS), JSON.stringify(DEFAULT_CATEGORIAS));
      return DEFAULT_CATEGORIAS;
    }
    return JSON.parse(data);
  },

  saveCategoria(categoria: CategoriaGanadera): CategoriaGanadera[] {
    const list = this.getCategorias();
    const idx = list.findIndex(c => c.id === categoria.id);
    if (idx >= 0) {
      list[idx] = categoria;
    } else {
      list.push(categoria);
    }
    localStorage.setItem(tenantStorageKey(STORAGE_KEY_CATEGORIAS), JSON.stringify(list));
    return list;
  },

  deleteCategoria(id: string): CategoriaGanadera[] {
    const list = this.getCategorias().filter(c => c.id !== id);
    localStorage.setItem(tenantStorageKey(STORAGE_KEY_CATEGORIAS), JSON.stringify(list));
    return list;
  },

  getRodeos(): Rodeo[] {
    try {
      const data = localStorage.getItem(tenantStorageKey(STORAGE_KEY_RODEOS));
      if (data === null) {
        localStorage.setItem(tenantStorageKey(STORAGE_KEY_RODEOS), JSON.stringify(DEFAULT_RODEOS));
        return DEFAULT_RODEOS;
      }
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return DEFAULT_RODEOS;
    }
  },

  saveRodeo(rodeo: Rodeo): Rodeo[] {
    const list = this.getRodeos();
    const idx = list.findIndex(r => r.id === rodeo.id);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...rodeo };
      // Actualizar nombre y potrero en animales asignados
      try {
        const animales = this.getAnimales();
        let changed = false;
        const actualizados = animales.map(a => {
          if (a.rodeo_id === rodeo.id) {
            changed = true;
            return {
              ...a,
              rodeo_nombre: rodeo.nombre,
              potrero_id: rodeo.potrero_id ?? a.potrero_id,
              potrero_nombre: rodeo.potrero_nombre ?? a.potrero_nombre
            };
          }
          return a;
        });
        if (changed) {
          localStorage.setItem(tenantStorageKey(STORAGE_KEY_ANIMALES), JSON.stringify(actualizados));
        }
      } catch (e) {
        console.warn('Error sincronizando animales con rodeo actualizado:', e);
      }
    } else {
      list.push(rodeo);
    }
    localStorage.setItem(tenantStorageKey(STORAGE_KEY_RODEOS), JSON.stringify(list));
    return list;
  },

  deleteRodeo(id: string): Rodeo[] {
    const list = this.getRodeos().filter(r => r.id !== id);
    localStorage.setItem(tenantStorageKey(STORAGE_KEY_RODEOS), JSON.stringify(list));
    // Desvincular rodeo de animales asociados
    try {
      const animales = this.getAnimales();
      let changed = false;
      const actualizados = animales.map(a => {
        if (a.rodeo_id === id) {
          changed = true;
          return { ...a, rodeo_id: undefined, rodeo_nombre: undefined };
        }
        return a;
      });
      if (changed) {
        localStorage.setItem(tenantStorageKey(STORAGE_KEY_ANIMALES), JSON.stringify(actualizados));
      }
    } catch (e) {
      console.warn('Error desvinculando rodeo de animales:', e);
    }
    return list;
  },

  restablecerRodeosBase(): Rodeo[] {
    localStorage.setItem(tenantStorageKey(STORAGE_KEY_RODEOS), JSON.stringify(DEFAULT_RODEOS));
    return DEFAULT_RODEOS;
  },

  restablecerPotrerosBase(): PotreroGanadero[] {
    localStorage.setItem(tenantStorageKey(STORAGE_KEY_POTREROS), JSON.stringify(DEFAULT_POTREROS));
    return this.getPotreros();
  },

  getPotreros(): PotreroGanadero[] {
    try {
      let data = localStorage.getItem(tenantStorageKey(STORAGE_KEY_POTREROS));
      if (data === null) {
        localStorage.setItem(tenantStorageKey(STORAGE_KEY_POTREROS), JSON.stringify(DEFAULT_POTREROS));
        data = JSON.stringify(DEFAULT_POTREROS);
      }
      const parsed = data ? JSON.parse(data) : [];
      const potreros: PotreroGanadero[] = Array.isArray(parsed) ? parsed : [];

      // Calcular carga EV, cabezas y EV/ha
      const animales = this.getAnimales().filter(a => a.estado === 'Activo');
      return potreros.map(pot => {
        const animalesEnPotrero = animales.filter(a => a.potrero_id === pot.id);
        const cabezas = animalesEnPotrero.length;
        const cargaEV = animalesEnPotrero.reduce((acc, a) => acc + (a.factor_ev || 1.0), 0);
        const cargaPorHa = pot.superficie_ha > 0 ? cargaEV / pot.superficie_ha : 0;

        const objEv = Number(pot.receptividad_objetivo_ev_ha) || 1.0;
        let estado: 'Optimo' | 'Alerta' | 'Sobrepastoreo' | 'Vacio' = 'Optimo';
        if (cabezas === 0) estado = 'Vacio';
        else if (cargaPorHa > objEv * 1.15) estado = 'Sobrepastoreo';
        else if (cargaPorHa > objEv * 0.95) estado = 'Alerta';

        return {
          ...pot,
          cabezas_actuales: cabezas,
          carga_total_ev: Number(cargaEV.toFixed(2)),
          carga_actual_ev_ha: Number(cargaPorHa.toFixed(2)),
          estado_pastoreo: estado
        };
      });
    } catch {
      return [];
    }
  },

  savePotrero(potrero: PotreroGanadero): PotreroGanadero[] {
    const data = localStorage.getItem(tenantStorageKey(STORAGE_KEY_POTREROS));
    const list: PotreroGanadero[] = data ? JSON.parse(data) : [];
    const idx = list.findIndex(p => p.id === potrero.id);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...potrero };
      // Si cambió el nombre del potrero, sincronizar en rodeos y animales vinculados
      try {
        const rodeos = this.getRodeos();
        let changedRodeos = false;
        const rodeosActualizados = rodeos.map(r => {
          if (r.potrero_id === potrero.id && r.potrero_nombre !== potrero.nombre) {
            changedRodeos = true;
            return { ...r, potrero_nombre: potrero.nombre };
          }
          return r;
        });
        if (changedRodeos) {
          localStorage.setItem(tenantStorageKey(STORAGE_KEY_RODEOS), JSON.stringify(rodeosActualizados));
        }

        const animales = this.getAnimales();
        let changedAnim = false;
        const animActualizados = animales.map(a => {
          if (a.potrero_id === potrero.id && a.potrero_nombre !== potrero.nombre) {
            changedAnim = true;
            return { ...a, potrero_nombre: potrero.nombre };
          }
          return a;
        });
        if (changedAnim) {
          localStorage.setItem(tenantStorageKey(STORAGE_KEY_ANIMALES), JSON.stringify(animActualizados));
        }
      } catch (e) {
        console.warn('Error sincronizando nombre de potrero en rodeos/animales:', e);
      }
    } else {
      list.push(potrero);
    }
    localStorage.setItem(tenantStorageKey(STORAGE_KEY_POTREROS), JSON.stringify(list));
    return this.getPotreros();
  },

  deletePotrero(id: string): PotreroGanadero[] {
    const data = localStorage.getItem(tenantStorageKey(STORAGE_KEY_POTREROS));
    let list: PotreroGanadero[] = data ? JSON.parse(data) : [];
    list = list.filter(p => p.id !== id);
    localStorage.setItem(tenantStorageKey(STORAGE_KEY_POTREROS), JSON.stringify(list));

    // Desvincular de rodeos y animales
    try {
      const rodeos = this.getRodeos();
      let changedRodeos = false;
      const rodeosActualizados = rodeos.map(r => {
        if (r.potrero_id === id) {
          changedRodeos = true;
          return { ...r, potrero_id: undefined, potrero_nombre: undefined };
        }
        return r;
      });
      if (changedRodeos) {
        localStorage.setItem(tenantStorageKey(STORAGE_KEY_RODEOS), JSON.stringify(rodeosActualizados));
      }

      const animales = this.getAnimales();
      let changedAnim = false;
      const animActualizados = animales.map(a => {
        if (a.potrero_id === id) {
          changedAnim = true;
          return { ...a, potrero_id: undefined, potrero_nombre: undefined };
        }
        return a;
      });
      if (changedAnim) {
        localStorage.setItem(tenantStorageKey(STORAGE_KEY_ANIMALES), JSON.stringify(animActualizados));
      }
    } catch (e) {
      console.warn('Error desvinculando potrero de rodeos/animales:', e);
    }

    return this.getPotreros();
  },

  getRazas(): RazaGanadera[] {
    const data = localStorage.getItem(tenantStorageKey(STORAGE_KEY_RAZAS));
    if (data === null) {
      localStorage.setItem(tenantStorageKey(STORAGE_KEY_RAZAS), JSON.stringify(DEFAULT_RAZAS));
      return DEFAULT_RAZAS;
    }
    return JSON.parse(data);
  },

  saveRaza(raza: RazaGanadera): RazaGanadera[] {
    const list = this.getRazas();
    const idx = list.findIndex(r => r.id === raza.id);
    if (idx >= 0) list[idx] = raza;
    else list.push(raza);
    localStorage.setItem(tenantStorageKey(STORAGE_KEY_RAZAS), JSON.stringify(list));
    return list;
  },

  getFarmacos(): FarmacoVeterinario[] {
    const data = localStorage.getItem(tenantStorageKey(STORAGE_KEY_FARMACOS));
    if (data === null) {
      localStorage.setItem(tenantStorageKey(STORAGE_KEY_FARMACOS), JSON.stringify(DEFAULT_FARMACOS));
      return DEFAULT_FARMACOS;
    }
    return JSON.parse(data);
  },

  saveFarmaco(farmaco: FarmacoVeterinario): FarmacoVeterinario[] {
    const list = this.getFarmacos();
    const idx = list.findIndex(f => f.id === farmaco.id);
    if (idx >= 0) list[idx] = farmaco;
    else list.push(farmaco);
    localStorage.setItem(tenantStorageKey(STORAGE_KEY_FARMACOS), JSON.stringify(list));
    return list;
  },

  deleteFarmaco(id: string): FarmacoVeterinario[] {
    const list = this.getFarmacos().filter(f => f.id !== id);
    localStorage.setItem(tenantStorageKey(STORAGE_KEY_FARMACOS), JSON.stringify(list));
    return list;
  },

  // --- ANIMALES & TRAZABILIDAD (100% LIMPIO, CERO MOCK) ---
  getAnimales(): Animal[] {
    const data = localStorage.getItem(tenantStorageKey(STORAGE_KEY_ANIMALES));
    if (!data) {
      return [];
    }
    try {
      const parsed = JSON.parse(data);
      if (!Array.isArray(parsed)) return [];

      // Sincronizar peso actual, última fecha y GDP desde el historial cronológico de pesadas
      const pesadas = this.getPesadas();
      if (pesadas.length === 0) return parsed;

      const ultimaPorAnimal = new Map<string, PesadaAnimal>();
      const ultimaGdpPorAnimal = new Map<string, number>();
      for (const p of pesadas) {
        if (!ultimaPorAnimal.has(p.animal_id)) {
          ultimaPorAnimal.set(p.animal_id, p);
        }
        if (p.gdp_kg_dia !== undefined && !ultimaGdpPorAnimal.has(p.animal_id)) {
          ultimaGdpPorAnimal.set(p.animal_id, p.gdp_kg_dia);
        }
      }

      return parsed.map((a: Animal) => {
        const ultima = ultimaPorAnimal.get(a.id);
        if (!ultima) return a;
        return {
          ...a,
          peso_actual_kg: ultima.peso_kg,
          fecha_ultima_pesada: ultima.fecha,
          gdp_historica_kg_dia: ultimaGdpPorAnimal.get(a.id) ?? 0,
        };
      });
    } catch {
      return [];
    }
  },

  saveAnimal(animal: Animal): Animal[] {
    const list = this.getAnimales();
    const categorias = this.getCategorias();
    const rodeos = this.getRodeos();
    const potreros = this.getPotreros();

    const cat = categorias.find(c => c.id === animal.categoria_id);
    const rod = rodeos.find(r => r.id === animal.rodeo_id);
    const resolvedPotreroId = animal.potrero_id || rod?.potrero_id || undefined;
    const pot = potreros.find(p => p.id === resolvedPotreroId);

    const enriched: Animal = {
      ...animal,
      potrero_id: resolvedPotreroId,
      categoria_nombre: cat ? cat.nombre : animal.categoria_nombre,
      factor_ev: cat ? cat.factor_ev : (animal.factor_ev || 1.0),
      rodeo_nombre: rod ? rod.nombre : animal.rodeo_nombre,
      potrero_nombre: pot ? pot.nombre : (resolvedPotreroId === 'corral' ? 'Corral / Manga' : animal.potrero_nombre),
    };

    const idx = list.findIndex(a =>
      a.id === animal.id ||
      (animal.caravana_rfid && a.caravana_rfid && a.caravana_rfid.replace(/\s+/g, '') === animal.caravana_rfid.replace(/\s+/g, '')) ||
      (animal.caravana_visual && a.caravana_visual === animal.caravana_visual)
    );

    const esEdicion = idx >= 0;
    const anterior = esEdicion ? { ...list[idx] } : undefined;
    if (esEdicion) {
      list[idx] = { ...list[idx], ...enriched };
    } else {
      list.push(enriched);
    }
    localStorage.setItem(tenantStorageKey(STORAGE_KEY_ANIMALES), JSON.stringify(list));

    auditService.registrarEvento({
      tablaAfectada: 'animales',
      registroId: enriched.id,
      accion: esEdicion ? 'UPDATE' : 'INSERT',
      valoresAnteriores: anterior ? { caravana: anterior.caravana_visual, peso: anterior.peso_actual_kg, potrero: anterior.potrero_nombre } : undefined,
      valoresNuevos: { caravana: enriched.caravana_visual, categoria: enriched.categoria_nombre, rodeo: enriched.rodeo_nombre, potrero: enriched.potrero_nombre, peso: enriched.peso_actual_kg },
    });

    return list;
  },

  deleteAnimal(id: string): Animal[] {
    const actuales = this.getAnimales();
    const eliminado = actuales.find(a => a.id === id);
    const list = actuales.filter(a => a.id !== id);
    localStorage.setItem(tenantStorageKey(STORAGE_KEY_ANIMALES), JSON.stringify(list));

    if (eliminado) {
      auditService.registrarEvento({
        tablaAfectada: 'animales',
        registroId: id,
        accion: 'DELETE',
        valoresAnteriores: { caravana: eliminado.caravana_visual, rfid: eliminado.caravana_rfid, rodeo: eliminado.rodeo_nombre, potrero: eliminado.potrero_nombre },
      });
    }
    return list;
  },

  // --- MOVIMIENTOS ÁGILES (FN-3.3) ---
  getMovimientos(): MovimientoHacienda[] {
    const data = localStorage.getItem(tenantStorageKey(STORAGE_KEY_MOVIMIENTOS));
    return data ? JSON.parse(data) : [];
  },

  deleteMovimiento(id: string): MovimientoHacienda[] {
    const list = this.getMovimientos().filter(m => m.id !== id);
    localStorage.setItem(tenantStorageKey(STORAGE_KEY_MOVIMIENTOS), JSON.stringify(list));
    return list;
  },

  limpiarMovimientos(): void {
    localStorage.removeItem(tenantStorageKey(STORAGE_KEY_MOVIMIENTOS));
  },

  registrarMovimiento(mov: Omit<MovimientoHacienda, 'id' | 'fecha'>): MovimientoHacienda {
    const list = this.getMovimientos();
    const potreros = this.getPotreros();
    const rodeos = this.getRodeos();

    const orig = potreros.find(p => p.id === mov.potrero_origen_id);
    const dest = potreros.find(p => p.id === mov.potrero_destino_id);
    const rod = rodeos.find(r => r.id === mov.rodeo_id);
    const origNombre = mov.potrero_origen_id === 'corral'
      ? 'Corral / Manga'
      : (orig ? orig.nombre : 'Sin especificar');
    const destNombre = mov.potrero_destino_id === 'corral'
      ? 'Corral / Manga'
      : (dest ? dest.nombre : 'Destino');

    const nuevo: MovimientoHacienda = {
      ...mov,
      id: `mov-${Date.now()}`,
      fecha: new Date().toISOString(),
      potrero_origen_nombre: origNombre,
      potrero_destino_nombre: destNombre,
      rodeo_nombre: rod ? rod.nombre : 'Rodeo',
    };

    list.unshift(nuevo);
    localStorage.setItem(tenantStorageKey(STORAGE_KEY_MOVIMIENTOS), JSON.stringify(list));

    // Actualizar potrero de los animales del rodeo (soporta movimiento total o parcial)
    const animales = this.getAnimales();
    const candidatosOrigen = animales.filter(
      a =>
        a.rodeo_id === mov.rodeo_id &&
        a.estado === 'Activo' &&
        (!mov.potrero_origen_id || !a.potrero_id || a.potrero_id === mov.potrero_origen_id)
    );
    const totalCandidatos = candidatosOrigen.length;
    const cantidadAMover =
      mov.cantidad_cabezas > 0 && mov.cantidad_cabezas < totalCandidatos
        ? mov.cantidad_cabezas
        : totalCandidatos;
    const idsAMover = new Set(candidatosOrigen.slice(0, cantidadAMover).map(a => a.id));
    const esMovimientoParcial = totalCandidatos > 0 && cantidadAMover < totalCandidatos;

    const actualizados = animales.map(a => {
      if (idsAMover.has(a.id)) {
        return {
          ...a,
          potrero_id: mov.potrero_destino_id,
          potrero_nombre: mov.potrero_destino_id === 'corral'
            ? 'Corral / Manga'
            : (dest ? dest.nombre : a.potrero_nombre)
        };
      }
      return a;
    });
    localStorage.setItem(tenantStorageKey(STORAGE_KEY_ANIMALES), JSON.stringify(actualizados));

    // Solo actualizar potrero por defecto del rodeo si se movió la totalidad (o no tenía animales cargados)
    if (!esMovimientoParcial) {
      const rodeosActuales = this.getRodeos();
      const rodeoIdx = rodeosActuales.findIndex(r => r.id === mov.rodeo_id);
      if (rodeoIdx >= 0) {
        rodeosActuales[rodeoIdx].potrero_id = mov.potrero_destino_id;
        rodeosActuales[rodeoIdx].potrero_nombre = mov.potrero_destino_id === 'corral'
          ? 'Corral / Manga'
          : (dest ? dest.nombre : undefined);
        localStorage.setItem(tenantStorageKey(STORAGE_KEY_RODEOS), JSON.stringify(rodeosActuales));
      }
    }

    // Consolidar en Bitácora Oficial de Auditoría
    auditService.registrarEvento({
      tablaAfectada: 'movimientos_hacienda',
      registroId: nuevo.id,
      accion: esMovimientoParcial ? 'MOVIMIENTO_PARCIAL_POTRERO' : 'MOVIMIENTO_POTRERO',
      valoresAnteriores: { potrero_origen: origNombre },
      valoresNuevos: {
        rodeo: nuevo.rodeo_nombre,
        potrero_origen: origNombre,
        potrero_destino: destNombre,
        cantidad_cabezas: nuevo.cantidad_cabezas,
        parcial: esMovimientoParcial,
        motivo: nuevo.motivo,
        responsable: nuevo.responsable || 'Operador de Campo',
      },
    });

    return nuevo;
  },

  // Generar potreros y rodeos de demostración interactiva (idénticos a Campo Claro pero mejorados)
  cargarDemostracionInteractiva(): { potreros: PotreroGanadero[]; rodeos: Rodeo[] } {
    const demoPotreros: PotreroGanadero[] = [
      { id: 'demo-pot-1', tenant_id: 'default', nombre: 'La Laguna', superficie_ha: 110, recurso_forrajero: 'Pastura Cultivada Alfalfa', receptividad_objetivo_ev_ha: 1.0, dias_descanso_actual: 18, activo: true },
      { id: 'demo-pot-2', tenant_id: 'default', nombre: 'El Bajo', superficie_ha: 88, recurso_forrajero: 'Bajo Dulce / Festuca', receptividad_objetivo_ev_ha: 0.9, dias_descanso_actual: 24, activo: true },
      { id: 'demo-pot-3', tenant_id: 'default', nombre: 'El Monte', superficie_ha: 110, recurso_forrajero: 'Campo Natural Mejorado', receptividad_objetivo_ev_ha: 0.8, dias_descanso_actual: 32, activo: true },
      { id: 'demo-pot-4', tenant_id: 'default', nombre: 'La Loma', superficie_ha: 88, recurso_forrajero: 'Pastura Consociada', receptividad_objetivo_ev_ha: 1.1, dias_descanso_actual: 12, activo: true },
    ];

    const demoRodeos: Rodeo[] = [
      { id: 'demo-rod-1', tenant_id: 'default', nombre: 'Vacas de cría', finalidad: 'Cría', color_identificador: '#83A653', potrero_id: 'demo-pot-1', potrero_nombre: 'La Laguna', observaciones: '30 cabezas - Rodeo General de Cría', activo: true },
      { id: 'demo-rod-2', tenant_id: 'default', nombre: 'Novillos', finalidad: 'Invernada / Engorde', color_identificador: '#536747', potrero_id: 'demo-pot-2', potrero_nombre: 'El Bajo', observaciones: '64 cab. - 381 kg prom.', activo: true },
      { id: 'demo-rod-3', tenant_id: 'default', nombre: 'Vaquillonas', finalidad: 'Recría', color_identificador: '#B6A77D', potrero_id: 'demo-pot-3', potrero_nombre: 'El Monte', observaciones: '41 cab. - 122 kg prom.', activo: true },
      { id: 'demo-rod-4', tenant_id: 'default', nombre: 'Terneros', finalidad: 'Recría', color_identificador: '#D9A441', potrero_id: 'demo-pot-4', potrero_nombre: 'La Loma', observaciones: '26 cab. - 208 kg prom.', activo: true },
    ];

    localStorage.setItem(tenantStorageKey(STORAGE_KEY_POTREROS), JSON.stringify(demoPotreros));
    localStorage.setItem(tenantStorageKey(STORAGE_KEY_RODEOS), JSON.stringify(demoRodeos));

    return { potreros: demoPotreros, rodeos: demoRodeos };
  },

  // --- PESADAS & GANANCIA DIARIA DE PESO (GDP) (FN-3.6) ---
  getPesadas(): PesadaAnimal[] {
    const data = localStorage.getItem(tenantStorageKey(STORAGE_KEY_PESADAS));
    if (!data) return [];
    try {
      const parsed = JSON.parse(data);
      if (!Array.isArray(parsed)) return [];
      return this._recalcularPesadasCronologicamente(parsed);
    } catch {
      return [];
    }
  },

  /**
   * Ordena las pesadas de cada animal cronológicamente por fecha (ascendente) y
   * recalcula días transcurridos y GDP (kg/día) entre pesadas consecutivas reales.
   * Devuelve el listado global ordenado de la fecha más reciente a la más antigua.
   */
  _recalcularPesadasCronologicamente(todas: PesadaAnimal[]): PesadaAnimal[] {
    const parseFechaMs = (fechaStr?: string): number => {
      if (!fechaStr) return 0;
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(fechaStr.trim());
      if (m) return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      const t = new Date(fechaStr).getTime();
      return Number.isFinite(t) ? t : 0;
    };

    const porAnimal = new Map<string, PesadaAnimal[]>();
    todas.forEach((p) => {
      const arr = porAnimal.get(p.animal_id) || [];
      arr.push(p);
      porAnimal.set(p.animal_id, arr);
    });

    const resultado: PesadaAnimal[] = [];

    porAnimal.forEach((lista) => {
      const ordenadasAsc = [...lista].sort((a, b) => {
        const diff = parseFechaMs(a.fecha) - parseFechaMs(b.fecha);
        if (diff !== 0) return diff;
        return (a.hora || '').localeCompare(b.hora || '');
      });

      for (let i = 0; i < ordenadasAsc.length; i++) {
        const curr = { ...ordenadasAsc[i] };
        if (i === 0) {
          curr.peso_anterior_kg = undefined;
          curr.dias_transcurridos = undefined;
          curr.gdp_kg_dia = undefined;
        } else {
          const prev = ordenadasAsc[i - 1];
          const diffMs = parseFechaMs(curr.fecha) - parseFechaMs(prev.fecha);
          const dias = Math.round(diffMs / (1000 * 60 * 60 * 24));
          if (dias > 0 && prev.peso_kg > 0) {
            curr.peso_anterior_kg = prev.peso_kg;
            curr.dias_transcurridos = dias;
            curr.gdp_kg_dia = Number(((curr.peso_kg - prev.peso_kg) / dias).toFixed(3));
          } else {
            curr.peso_anterior_kg = prev.peso_kg > 0 ? prev.peso_kg : undefined;
            curr.dias_transcurridos = undefined;
            curr.gdp_kg_dia = undefined;
          }
        }
        resultado.push(curr);
      }
    });

    return resultado.sort((a, b) => {
      const diff = parseFechaMs(b.fecha) - parseFechaMs(a.fecha);
      if (diff !== 0) return diff;
      return (b.hora || '').localeCompare(a.hora || '');
    });
  },

  registrarPesada(item: {
    animal_id: string;
    fecha: string;
    hora?: string;
    peso_kg: number;
    condicion_corporal?: number;
    tacto?: string;
    origen_pesada: string;
    observaciones?: string;
  }): PesadaAnimal {
    const pesadas = this.getPesadas();
    const animales = this.getAnimales();
    const animal = animales.find(a => a.id === item.animal_id);

    if (!animal) throw new Error('Animal no encontrado');

    const nuevaId = `pes-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;
    const borrador: PesadaAnimal = {
      id: nuevaId,
      tenant_id: 'default',
      animal_id: animal.id,
      caravana_visual: animal.caravana_visual,
      caravana_rfid: animal.caravana_rfid,
      fecha: item.fecha,
      hora: item.hora,
      peso_kg: item.peso_kg,
      condicion_corporal: item.condicion_corporal,
      tacto: item.tacto,
      origen_pesada: item.origen_pesada,
      observaciones: item.observaciones
    };

    const recalculadas = this._recalcularPesadasCronologicamente([borrador, ...pesadas]);
    localStorage.setItem(tenantStorageKey(STORAGE_KEY_PESADAS), JSON.stringify(recalculadas));

    // Actualizar ficha del animal siempre con la pesada cronológicamente MÁS RECIENTE
    const pesadasDelAnimalDesc = recalculadas.filter(p => p.animal_id === animal.id);
    const masReciente = pesadasDelAnimalDesc[0] || borrador;
    const pesadaConGdp = pesadasDelAnimalDesc.find(p => p.gdp_kg_dia !== undefined);

    animal.peso_actual_kg = masReciente.peso_kg;
    animal.fecha_ultima_pesada = masReciente.fecha;
    if (masReciente.hora) animal.hora_ultima_pesada = masReciente.hora;
    if (item.condicion_corporal) animal.condicion_corporal = item.condicion_corporal;
    if (item.tacto) animal.tacto = item.tacto;
    animal.gdp_historica_kg_dia = pesadaConGdp?.gdp_kg_dia ?? 0;
    this.saveAnimal(animal);

    return recalculadas.find(p => p.id === nuevaId) || borrador;
  },

  // --- PARSER OFICIAL Y HEURÍSTICO TRU-TEST (FN-3.4 & FN-3.5) ---
  // Diseñado para coincidir exactamente con Sesion4.csv y COLOC_VQ.csv
  parsearLecturaBastones(csvContent: string): {
    lecturas: LecturaRFID[];
    inconsistencias: InconsistenciaGanadera[];
  } {
    // 1. Limpieza de BOM y líneas
    const cleanContent = csvContent.replace(/^\uFEFF/, '').trim();
    const lineas = cleanContent.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
    if (lineas.length === 0) return { lecturas: [], inconsistencias: [] };

    // 2. Determinar separador y soportar archivos mixtos (ej. ";EID,VID,Date,Time,NOTA;;")
    const primera = lineas[0];
    const semiCount = (primera.match(/;/g) || []).length;
    const commaCount = (primera.match(/,/g) || []).length;
    const isMixedSemiComma = semiCount > 0 && commaCount >= 2;
    let sep = ',';
    if (!isMixedSemiComma && semiCount > 0 && semiCount >= commaCount) sep = ';';
    else if (primera.includes('\t')) sep = '\t';

    const splitLine = (line: string): string[] => {
      if (isMixedSemiComma) {
        // Expande cada bloque separado por ';' que a su vez contenga ',' (formato Excel regional sobre Tru-Test)
        return line
          .split(';')
          .flatMap((part) => (part.includes(',') ? part.split(',') : [part]))
          .map((c) => c.trim().replace(/^["']|["']$/g, ''));
      }
      return line.split(sep).map((c) => c.trim().replace(/^["']|["']$/g, ''));
    };

    // 3. Normalizar encabezados (quitar comillas, tildes y espacios)
    const normalizeHeader = (str: string) =>
      str.toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/["']/g, '')
        .trim();

    const encabezados = splitLine(primera).map(normalizeHeader);

    // Mapeo amplio de columnas Tru-Test / balanzas electrónicas
    const idxEid = encabezados.findIndex(h => /^(eid|rfid|chip|tag|transponder)$/.test(h) || h.includes('eid') || h.includes('rfid'));
    const idxVid = encabezados.findIndex(h => /^(vid|visual|caravana|arete)$/.test(h) || h.includes('vid') || h.includes('visual') || h.includes('caravana'));
    const idxDate = encabezados.findIndex(h => /^(date|fecha)$/.test(h) || h.includes('fecha') || h.includes('date'));
    const idxTime = encabezados.findIndex(h => /^(time|hora)$/.test(h) || h.includes('hora') || h.includes('time'));
    const idxPeso = encabezados.findIndex(
      h =>
        !h.includes('fecha') &&
        !h.includes('date') &&
        (/^(peso|weight|kg|kilos|lwt|wt|pv)$/.test(h) ||
          h.includes('peso') ||
          h.includes('weight') ||
          h.includes('kilo') ||
          /\bkg\b/.test(h))
    );
    const idxCondicion = encabezados.findIndex(h => h.includes('condicion') || h === 'cc');
    const idxTacto = encabezados.findIndex(h => h.includes('tacto') || h.includes('reprod') || h.includes('prenez'));
    const idxAdvertencia = encabezados.findIndex(h => h.includes('advertencia') || h.includes('alerta') || h.includes('warning'));
    const idxNota = encabezados.findIndex(h => /^(nota|note|observaciones|notas)$/.test(h) || h.includes('nota'));

    const animalesExistentes = this.getAnimales();
    const lecturas: LecturaRFID[] = [];
    const inconsistencias: InconsistenciaGanadera[] = [];
    const eidVistos = new Set<string>();

    const startIdx = idxEid >= 0 || idxVid >= 0 ? 1 : 0;

    const parsePesoNumero = (raw?: string): number | undefined => {
      if (!raw) return undefined;
      const cleaned = raw
        .replace(/kg|kilos/gi, '')
        .replace(/\s+/g, '')
        .replace(',', '.')
        .trim();
      if (!/^\d+(\.\d+)?$/.test(cleaned)) return undefined;
      const num = parseFloat(cleaned);
      return !isNaN(num) && num >= 20 && num <= 1500 ? num : undefined;
    };

    for (let i = startIdx; i < lineas.length; i++) {
      const cols = splitLine(lineas[i]);
      if (cols.length < 2) continue;

      const eidRaw = idxEid >= 0 ? cols[idxEid] : cols[0];
      const vidRaw = idxVid >= 0 ? cols[idxVid] : cols[1];
      const dateRaw = idxDate >= 0 && cols[idxDate] ? cols[idxDate] : new Date().toISOString().split('T')[0];
      const timeRaw = idxTime >= 0 ? cols[idxTime] : undefined;
      const advRaw = idxAdvertencia >= 0 ? cols[idxAdvertencia] : undefined;
      const tactoRaw = idxTacto >= 0 && cols[idxTacto] ? cols[idxTacto].toUpperCase() : undefined;
      const condRaw = idxCondicion >= 0 && cols[idxCondicion] ? parseInt(cols[idxCondicion]) : undefined;
      const notaRaw = idxNota >= 0 ? cols[idxNota] : undefined;

      // Sanitizar EID y VID
      const eid = eidRaw ? eidRaw.trim() : '';
      const vid = vidRaw ? vidRaw.trim() : (eid ? `CAR-${eid.slice(-4)}` : `V-${i}`);

      // LÓGICA DE DETECCIÓN DE PESO (columna explícita, columna NOTA o columna final sin encabezado)
      let pesoDetectado: number | undefined = undefined;
      let notaTexto: string | undefined = notaRaw;

      if (idxPeso >= 0 && cols[idxPeso]) {
        const val = parsePesoNumero(cols[idxPeso]);
        if (val !== undefined) pesoDetectado = val;
      }
      if (pesoDetectado === undefined && notaRaw) {
        const val = parsePesoNumero(notaRaw);
        if (val !== undefined) {
          pesoDetectado = val;
          notaTexto = undefined; // El valor era el peso
        }
      }
      if (pesoDetectado === undefined) {
        // Fallback: revisar columnas extra sin encabezado (ej. exportaciones mixtas con peso al final)
        for (let c = cols.length - 1; c >= 0; c--) {
          if (c === idxEid || c === idxVid || c === idxDate || c === idxTime || c === idxCondicion) continue;
          const val = parsePesoNumero(cols[c]);
          if (val !== undefined) {
            pesoDetectado = val;
            break;
          }
        }
      }

      // Validar Duplicados en la misma planilla (FN-3.5)
      const eidKey = eid.replace(/\s+/g, '');
      if (eidKey && eidVistos.has(eidKey)) {
        inconsistencias.push({
          tipo: 'DUPLICADO',
          gravedad: 'ALTA',
          caravana: eid || vid,
          descripcion: `La caravana RFID / EID ${eid} se leyó más de una vez en esta sesión de manga.`,
          fila: i + 1
        });
      }
      if (eidKey) eidVistos.add(eidKey);

      // Validar saltos de peso anómalos
      if (pesoDetectado) {
        const animalPrevio = animalesExistentes.find(a =>
          (eidKey && a.caravana_rfid?.replace(/\s+/g, '') === eidKey) ||
          (vid && a.caravana_visual === vid)
        );
        if (animalPrevio && animalPrevio.peso_actual_kg > 0) {
          const delta = pesoDetectado - animalPrevio.peso_actual_kg;
          if (delta < -45) {
            inconsistencias.push({
              tipo: 'SALTO_PESO',
              gravedad: 'ALTA',
              caravana: vid,
              descripcion: `Pérdida drástica de peso (${delta.toFixed(1)} kg) respecto a la pesada histórica (${animalPrevio.peso_actual_kg} kg).`,
              fila: i + 1
            });
          }
        }
      }

      lecturas.push({
        eid,
        vid,
        fecha: dateRaw,
        hora: timeRaw,
        peso: pesoDetectado,
        condicion: !isNaN(Number(condRaw)) ? condRaw : undefined,
        tacto: tactoRaw,
        advertencia: advRaw,
        nota: notaTexto
      });
    }

    return { lecturas, inconsistencias };
  },

  // --- PLAN SANITARIO & REFUERZOS (FN-3.8) ---
  getEventosSanitarios(): EventoSanitario[] {
    const data = localStorage.getItem(tenantStorageKey(STORAGE_KEY_SANIDAD));
    return data ? JSON.parse(data) : [];
  },

  deleteEventoSanitario(id: string): EventoSanitario[] {
    const list = this.getEventosSanitarios().filter(e => e.id !== id);
    localStorage.setItem(tenantStorageKey(STORAGE_KEY_SANIDAD), JSON.stringify(list));
    return list;
  },

  limpiarEventosSanitarios(): void {
    localStorage.removeItem(tenantStorageKey(STORAGE_KEY_SANIDAD));
  },

  registrarEventoSanitario(evento: Omit<EventoSanitario, 'id'>): EventoSanitario {
    const list = this.getEventosSanitarios();
    const farmacos = this.getFarmacos();
    const farm = farmacos.find(f => f.id === evento.farmaco_id);

    let fechaFinCarencia = evento.fecha_fin_carencia;
    if (!fechaFinCarencia && farm && farm.dias_carencia_faena > 0) {
      const d = new Date(evento.fecha);
      d.setDate(d.getDate() + farm.dias_carencia_faena);
      fechaFinCarencia = d.toISOString().split('T')[0];
    }

    const nuevo: EventoSanitario = {
      ...evento,
      id: `san-${Date.now()}`,
      farmaco_nombre: farm ? farm.nombre_comercial : 'Fármaco',
      fecha_fin_carencia: fechaFinCarencia
    };

    list.unshift(nuevo);
    localStorage.setItem(tenantStorageKey(STORAGE_KEY_SANIDAD), JSON.stringify(list));

    auditService.registrarEvento({
      tablaAfectada: 'eventos_sanitarios',
      registroId: nuevo.id,
      accion: 'INSERT',
      valoresNuevos: { farmaco: nuevo.farmaco_nombre, rodeo: nuevo.rodeo_nombre, cabezas: nuevo.cantidad_animales, fecha: nuevo.fecha },
    });

    return nuevo;
  },

  updateEventoSanitario(evento: EventoSanitario): EventoSanitario[] {
    const list = this.getEventosSanitarios();
    const farmacos = this.getFarmacos();
    const farm = farmacos.find(f => f.id === evento.farmaco_id);

    let fechaFinCarencia = evento.fecha_fin_carencia;
    if (farm && farm.dias_carencia_faena > 0) {
      const d = new Date(evento.fecha);
      d.setDate(d.getDate() + farm.dias_carencia_faena);
      fechaFinCarencia = d.toISOString().split('T')[0];
    } else if (farm && farm.dias_carencia_faena === 0) {
      fechaFinCarencia = undefined;
    }

    const actualizado: EventoSanitario = {
      ...evento,
      farmaco_nombre: farm ? farm.nombre_comercial : evento.farmaco_nombre,
      fecha_fin_carencia: fechaFinCarencia,
    };

    const anterior = list.find(e => e.id === evento.id);
    const updated = list.map(e => (e.id === evento.id ? actualizado : e));
    localStorage.setItem(tenantStorageKey(STORAGE_KEY_SANIDAD), JSON.stringify(updated));

    auditService.registrarEvento({
      tablaAfectada: 'eventos_sanitarios',
      registroId: actualizado.id,
      accion: 'UPDATE',
      valoresAnteriores: anterior ? { farmaco: anterior.farmaco_nombre, dosis: anterior.dosis_aplicada, cabezas: anterior.cantidad_animales } : undefined,
      valoresNuevos: { farmaco: actualizado.farmaco_nombre, dosis: actualizado.dosis_aplicada, cabezas: actualizado.cantidad_animales, fecha: actualizado.fecha },
    });

    return updated;
  },

  // --- COSTOS GANADEROS (FN-3.9) - CERO MOCK ---
  getCostos(): CostoGanadero[] {
    const data = localStorage.getItem(tenantStorageKey(STORAGE_KEY_COSTOS));
    if (!data) return [];
    return JSON.parse(data);
  },

  saveCosto(costo: CostoGanadero): CostoGanadero[] {
    const list = this.getCostos();
    const rodeos = this.getRodeos();
    const rod = rodeos.find(r => r.id === costo.rodeo_id);

    const enriched: CostoGanadero = {
      ...costo,
      rodeo_nombre: rod ? rod.nombre : costo.rodeo_nombre
    };

    const idx = list.findIndex(c => c.id === costo.id);
    if (idx >= 0) list[idx] = enriched;
    else list.unshift(enriched);

    localStorage.setItem(tenantStorageKey(STORAGE_KEY_COSTOS), JSON.stringify(list));
    return list;
  },

  deleteCosto(id: string): CostoGanadero[] {
    const list = this.getCostos().filter(c => c.id !== id);
    localStorage.setItem(tenantStorageKey(STORAGE_KEY_COSTOS), JSON.stringify(list));
    return list;
  }
};
