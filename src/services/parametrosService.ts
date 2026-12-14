// ==============================================================================
// LANDA360: SERVICIO CENTRALIZADO DE PARÁMETROS CONFIGURABLES (M1 CONFIGURACIÓN)
// Permite gestionar sin hardcoding:
// - Tipos de Labor Agrícola (M2)
// - Tipos de Amenaza / Monitoreo Sanitario (M2)
// - Motivos de Movimiento de Potreros (M3)
// - Rubros de Costo Ganadero (M3)
// ==============================================================================

export interface ParametroItem {
  id: string;
  nombre: string;
  codigo?: string;
}

const KEYS = {
  tiposLabor: 'landa360_param_tipos_labor',
  tiposAmenaza: 'landa360_param_tipos_amenaza',
  motivosMovimiento: 'landa360_param_motivos_movimiento',
  rubrosCosto: 'landa360_param_rubros_costo',
  finalidadesRodeo: 'landa360_param_finalidades_rodeo',
};

export const DEFAULT_FINALIDADES_RODEO: ParametroItem[] = [
  { id: 'cria', nombre: 'Cría', codigo: 'Cría' },
  { id: 'recria', nombre: 'Recría', codigo: 'Recría' },
  { id: 'invernada', nombre: 'Invernada / Engorde', codigo: 'Invernada / Engorde' },
  { id: 'feedlot', nombre: 'Feedlot', codigo: 'Feedlot' },
  { id: 'cabana', nombre: 'Cabaña', codigo: 'Cabaña' },
  { id: 'tambo', nombre: 'Tambo', codigo: 'Tambo' },
];

export const DEFAULT_TIPOS_LABOR: ParametroItem[] = [
  { id: 'pulverizacion', nombre: 'Pulverización Terrestre', codigo: 'pulverizacion' },
  { id: 'siembra', nombre: 'Siembra Directa / Convencional', codigo: 'siembra' },
  { id: 'fertilizacion', nombre: 'Fertilización al Voleo / Líquida', codigo: 'fertilizacion' },
  { id: 'barbecho', nombre: 'Barbecho Químico', codigo: 'barbecho' },
  { id: 'cosecha', nombre: 'Cosecha de Grano', codigo: 'cosecha' },
  { id: 'otra', nombre: 'Otra Labor Mecánica', codigo: 'otra' },
];

export const DEFAULT_TIPOS_AMENAZA: ParametroItem[] = [
  { id: 'plaga', nombre: 'Insecto / Oruga / Chinche', codigo: 'plaga' },
  { id: 'maleza', nombre: 'Maleza Resistente', codigo: 'maleza' },
  { id: 'enfermedad', nombre: 'Enfermedad Fúngica / Roya', codigo: 'enfermedad' },
  { id: 'otro', nombre: 'Otro', codigo: 'otro' },
];

export const DEFAULT_MOTIVOS_MOVIMIENTO: ParametroItem[] = [
  { id: 'rotacion', nombre: 'Rotación de pasturas / Descanso' },
  { id: 'encierre', nombre: 'Encierre a corral / Destete' },
  { id: 'manga', nombre: 'Control de manga / Balanza' },
  { id: 'sanitario', nombre: 'Tratamiento Sanitario' },
  { id: 'climatico', nombre: 'Climático / Emergencia' },
];

export const DEFAULT_RUBROS_COSTO: ParametroItem[] = [
  { id: 'alimentacion', nombre: 'Alimentación y Pasturas', codigo: 'Alimentación y Pasturas' },
  { id: 'sanidad', nombre: 'Sanidad y Veterinaria', codigo: 'Sanidad y Veterinaria' },
  { id: 'manga', nombre: 'Manga y Personal', codigo: 'Manga y Personal' },
  { id: 'fletes', nombre: 'Fletes y Guías', codigo: 'Fletes y Guías' },
  { id: 'otros', nombre: 'Otros', codigo: 'Otros' },
];

function readList(key: string, defaults: ParametroItem[]): ParametroItem[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return defaults;
}

function saveList(key: string, items: ParametroItem[]): ParametroItem[] {
  localStorage.setItem(key, JSON.stringify(items));
  return items;
}

export const parametrosService = {
  // --- TIPOS DE LABOR (M2) ---
  getTiposLabor: (): ParametroItem[] => readList(KEYS.tiposLabor, DEFAULT_TIPOS_LABOR),
  saveTipoLabor: (item: ParametroItem): ParametroItem[] => {
    const list = parametrosService.getTiposLabor();
    const idx = list.findIndex((x) => x.id === item.id);
    const updated = idx >= 0 ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];
    return saveList(KEYS.tiposLabor, updated);
  },
  deleteTipoLabor: (id: string): ParametroItem[] => {
    const updated = parametrosService.getTiposLabor().filter((x) => x.id !== id);
    return saveList(KEYS.tiposLabor, updated);
  },

  // --- TIPOS DE AMENAZA (M2) ---
  getTiposAmenaza: (): ParametroItem[] => readList(KEYS.tiposAmenaza, DEFAULT_TIPOS_AMENAZA),
  saveTipoAmenaza: (item: ParametroItem): ParametroItem[] => {
    const list = parametrosService.getTiposAmenaza();
    const idx = list.findIndex((x) => x.id === item.id);
    const updated = idx >= 0 ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];
    return saveList(KEYS.tiposAmenaza, updated);
  },
  deleteTipoAmenaza: (id: string): ParametroItem[] => {
    const updated = parametrosService.getTiposAmenaza().filter((x) => x.id !== id);
    return saveList(KEYS.tiposAmenaza, updated);
  },

  // --- MOTIVOS DE MOVIMIENTO (M3) ---
  getMotivosMovimiento: (): ParametroItem[] => readList(KEYS.motivosMovimiento, DEFAULT_MOTIVOS_MOVIMIENTO),
  saveMotivoMovimiento: (item: ParametroItem): ParametroItem[] => {
    const list = parametrosService.getMotivosMovimiento();
    const idx = list.findIndex((x) => x.id === item.id);
    const updated = idx >= 0 ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];
    return saveList(KEYS.motivosMovimiento, updated);
  },
  deleteMotivoMovimiento: (id: string): ParametroItem[] => {
    const updated = parametrosService.getMotivosMovimiento().filter((x) => x.id !== id);
    return saveList(KEYS.motivosMovimiento, updated);
  },

  // --- RUBROS DE COSTO GANADERO (M3) ---
  getRubrosCosto: (): ParametroItem[] => readList(KEYS.rubrosCosto, DEFAULT_RUBROS_COSTO),
  saveRubroCosto: (item: ParametroItem): ParametroItem[] => {
    const list = parametrosService.getRubrosCosto();
    const idx = list.findIndex((x) => x.id === item.id);
    const updated = idx >= 0 ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];
    return saveList(KEYS.rubrosCosto, updated);
  },
  deleteRubroCosto: (id: string): ParametroItem[] => {
    const updated = parametrosService.getRubrosCosto().filter((x) => x.id !== id);
    return saveList(KEYS.rubrosCosto, updated);
  },

  // --- FINALIDADES DE RODEO (M3) ---
  getFinalidadesRodeo: (): ParametroItem[] => readList(KEYS.finalidadesRodeo, DEFAULT_FINALIDADES_RODEO),
  saveFinalidadRodeo: (item: ParametroItem): ParametroItem[] => {
    const list = parametrosService.getFinalidadesRodeo();
    const idx = list.findIndex((x) => x.id === item.id);
    const updated = idx >= 0 ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];
    return saveList(KEYS.finalidadesRodeo, updated);
  },
  deleteFinalidadRodeo: (id: string): ParametroItem[] => {
    const updated = parametrosService.getFinalidadesRodeo().filter((x) => x.id !== id);
    return saveList(KEYS.finalidadesRodeo, updated);
  },
};
