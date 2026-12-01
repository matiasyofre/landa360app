// ==============================================================================
// LANDA360: TIPOS DE DATOS PARA MÓDULO 6 - CLIMA, LLUVIAS & MAQUINARIA (FN-6.1 A FN-6.8)
// ==============================================================================

export type ModoHistorialLluvia = 'calendario' | 'campana';

export type TipoEventoClimatico =
  | 'granizo'
  | 'helada_tardia'
  | 'helada_temprana'
  | 'anegamiento'
  | 'viento_fuerte'
  | 'sequia_extrema';

export type SeveridadEventoClimatico = 'leve' | 'moderada' | 'severa' | 'catastrofica';

export type TipoMaquinaria =
  | 'tractor'
  | 'cosechadora'
  | 'pulverizadora'
  | 'sembradora'
  | 'camioneta'
  | 'tolva_carro'
  | 'implemento'
  | 'otro';

export type EstadoMaquinaria = 'operativa' | 'en_taller' | 'fuera_de_servicio';
export type UnidadUsoMaquinaria = 'hs' | 'km';
export type SemaforoService = 'ok' | 'proximo' | 'vencido';

export type TipoVinculoPersonal =
  | 'personal_fijo'
  | 'contratista'
  | 'fletero'
  | 'asesor_tecnico';

export type EstadoArt = 'vigente' | 'por_vencer' | 'vencida' | 'sin_datos';

// Media mensual de referencia (mm) Zona Núcleo / Pampa Húmeda (Ene=0 .. Dic=11), editable por el usuario
export const MEDIA_HISTORICA_10A_DEFAULT: number[] = [
  115, // Ene
  105, // Feb
  125, // Mar
  95,  // Abr
  55,  // May
  35,  // Jun
  32,  // Jul
  38,  // Ago
  60,  // Sep
  102, // Oct
  112, // Nov
  118, // Dic
];

export const MESES_CORTOS = [
  'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
  'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic',
] as const;

export const TIPO_EVENTO_CLIMATICO_LABELS: Record<TipoEventoClimatico, string> = {
  granizo: 'Granizo / Pedrada',
  helada_tardia: 'Helada Tardía',
  helada_temprana: 'Helada Temprana',
  anegamiento: 'Anegamiento / Exceso Hídrico',
  viento_fuerte: 'Viento Fuerte / Volcado',
  sequia_extrema: 'Estrés Térmico / Sequía',
};

export const TIPO_MAQUINARIA_LABELS: Record<TipoMaquinaria, string> = {
  tractor: 'Tractor',
  cosechadora: 'Cosechadora',
  pulverizadora: 'Pulverizadora',
  sembradora: 'Sembradora',
  camioneta: 'Camioneta / Utilitario',
  tolva_carro: 'Tolva / Carro',
  implemento: 'Implemento',
  otro: 'Otro Equipo',
};

export const TIPO_VINCULO_LABELS: Record<TipoVinculoPersonal, string> = {
  personal_fijo: 'Personal Fijo',
  contratista: 'Contratista Rural',
  fletero: 'Fletero / Transporte',
  asesor_tecnico: 'Asesor Técnico / Veterinario',
};

// ==============================================================================
// BLOQUE A: CLIMA, PLUVIOMETRÍA Y PRONÓSTICO (FN-6.1 A FN-6.4)
// ==============================================================================

/** Estación / Pluviómetro físico del establecimiento */
export interface PluviometroEstacion {
  id: string;
  tenantId: string;
  nombre: string;
  ubicacion: string;
  latitud: number;
  longitud: number;
  mediaMensual10a: number[]; // 12 posiciones (Ene..Dic) en mm
  esPrincipal: boolean;
  activo: boolean;
  createdAt?: string;
}

/** FN-6.1: Registro individual de precipitación */
export interface RegistroLluvia {
  id: string;
  tenantId: string;
  fecha: string; // YYYY-MM-DD
  milimetros: number;
  pluviometroId: string;
  pluviometroNombre: string;
  loteId?: string;
  loteNombre?: string;
  observaciones?: string;
  usuarioRegistro: string;
  pendienteSyncOffline?: boolean;
  createdAt?: string;
}

/** FN-6.2: Punto mensual del gráfico 12 meses con desvío vs media histórica */
export interface PuntoPluviometricoMes {
  key: string; // YYYY-MM
  etiqueta: string; // Ej: "Oct 26"
  mesIndex: number; // 0..11
  anio: number;
  milimetros: number;
  promedioHistoricoMm: number;
  desvioPct: number; // [(Lluvia_Mes - Promedio_10_Anos) / Promedio_10_Anos] * 100
  cantidadEventos: number;
}

/** FN-6.3: Registro de Evento Climático Adverso (Granizo / Heladas) */
export interface EventoClimaticoAdverso {
  id: string;
  tenantId: string;
  fecha: string;
  tipo: TipoEventoClimatico;
  severidad: SeveridadEventoClimatico;
  loteId?: string;
  loteNombre: string;
  campanaId?: string;
  campanaNombre?: string;
  danoFoliarPct: number; // 0..100
  superficieAfectadaHa?: number;
  aseguradoraNotificada: boolean;
  nroSiniestro?: string;
  observaciones?: string;
  usuarioRegistro: string;
  createdAt?: string;
}

/** FN-6.4: Pronóstico Diario 7 Días (Open-Meteo por coordenadas exactas) */
export interface DiaPronostico {
  fecha: string;
  weatherCode: number;
  descripcion: string;
  tempMinC: number;
  tempMaxC: number;
  lluviaMm: number;
  probLluviaPct: number;
  vientoMaxKmh: number;
  ventanaPulverizacion: 'optima' | 'precaucion' | 'no_aplicar';
}

export interface PronosticoEstablecimiento {
  latitud: number;
  longitud: number;
  fuenteCoordenadas: string;
  actualizadoEn: string;
  temperaturaActualC?: number;
  vientoActualKmh?: number;
  humedadActualPct?: number;
  dias: DiaPronostico[];
  enVivo: boolean;
}

// ==============================================================================
// BLOQUE B: PARQUE DE MAQUINARIA, HORÓMETROS Y SERVICE PREVENTIVO (FN-6.5 A FN-6.7)
// ==============================================================================

/** FN-6.5 & FN-6.7: Ficha Técnica de Máquina Propia */
export interface MaquinaPropia {
  id: string;
  tenantId: string;
  codigo: string;
  nombre: string;
  tipo: TipoMaquinaria;
  marca: string;
  modelo: string;
  anio?: number;
  nroChasisMotor?: string;
  patente?: string;
  implementosAsociados?: string;
  unidadUso: UnidadUsoMaquinaria;
  horometroActual: number;
  ultimoServiceHs: number;
  intervaloServiceHs: number; // Ej: 250 hs o 10000 km
  fechaUltimoService?: string;
  estado: EstadoMaquinaria;
  observaciones?: string;
  activo: boolean;
  createdAt?: string;
}

/** FN-6.7: Cálculo de estado preventivo de mantenimiento */
export interface EstadoMantenimientoCalc {
  proximoServiceEn: number; // Ultimo_Service + Intervalo
  horasRestantes: number;   // (Ultimo_Service + Intervalo) - Horometro_Actual
  porcentajeConsumido: number; // 0..100+
  semaforo: SemaforoService; // ok (>25 hs / >500 km), proximo (1..umbral), vencido (<=0)
  umbralAlerta: number;
}

/** FN-6.6: Lectura histórica de horómetro / kilómetros */
export interface LecturaHorometro {
  id: string;
  tenantId: string;
  maquinariaId: string;
  maquinariaNombre?: string;
  fecha: string;
  unidadUso: UnidadUsoMaquinaria;
  lecturaAnterior: number;
  lecturaNueva: number;
  deltaUso: number;
  operario: string;
  observaciones?: string;
  createdAt?: string;
}

/** FN-6.5 & FN-6.7: Registro de Service Mecánico / Repuestos */
export interface RegistroServiceMaquinaria {
  id: string;
  tenantId: string;
  maquinariaId: string;
  maquinariaNombre?: string;
  fecha: string;
  horometroAlService: number;
  tipoService: string; // Ej: "Service 250 hs - Aceite y Filtros"
  repuestosDetalle: string;
  costoUsd: number;
  tallerResponsable: string;
  imputadoFinanzasM5: boolean;
  observaciones?: string;
  usuarioRegistro: string;
  createdAt?: string;
}

// ==============================================================================
// BLOQUE C: NÓMINA DE PERSONAL Y PRESTADORES DE SERVICIOS (FN-6.8)
// ==============================================================================

export interface PrestadorPersonal {
  id: string;
  tenantId: string;
  nombreCompleto: string;
  dniCuit: string;
  tipoVinculo: TipoVinculoPersonal;
  rolOficio: string;
  telefono: string;
  email?: string;
  artAseguradora?: string;
  artPoliza?: string;
  artVencimiento?: string; // YYYY-MM-DD
  activo: boolean;
  observaciones?: string;
  createdAt?: string;
}

/** Cola de sincronización offline (FN-6.1) */
export interface ItemColaOfflineM6 {
  id: string;
  entidad: 'lluvia';
  tenantId: string;
  payload: RegistroLluvia;
  creadoEn: string;
}

/** Resumen consolidado para Dashboard Ejecutivo (M7) */
export interface ResumenM6Dashboard {
  lluviaUltimos30DiasMm: number;
  lluviaAcumulada12mMm: number;
  pendientesSyncOffline: number;
  maquinasTotal: number;
  maquinasServiceVencido: number;
  maquinasServiceProximo: number;
  prestadoresArtVencida: number;
  prestadoresArtPorVencer: number;
}
