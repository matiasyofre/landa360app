// ==============================================================================
// LANDA360: TIPOS DE DATOS PARA MÓDULO 4 - STOCK DE GRANOS, INSUMOS & GALPÓN
// Cubre FN-4.1 a FN-4.7 con Tabla Oficial de Mermas SAGyP y Pizarra BCR Rosario
// ==============================================================================

export type TipoSilo = 'silobolsa' | 'silo_chapa' | 'celda' | 'tolva_acopio';

export type EstadoConservacionSilo =
  | 'optimo'
  | 'alerta_humedad'
  | 'alerta_temperatura'
  | 'critico'
  | 'vacio';

export type CultivoGrano = 'Soja' | 'Maíz' | 'Trigo' | 'Girasol' | 'Sorgo' | 'Cebada';

export type TipoMovimientoGrano =
  | 'ingreso_cosecha'
  | 'egreso_venta'
  | 'extraccion_parcial'
  | 'consumo_ganadero'
  | 'traslado_interno'
  | 'ajuste_merma';

export type FamiliaInsumo =
  | 'Herbicida'
  | 'Insecticida'
  | 'Fungicida'
  | 'Fertilizante'
  | 'Semilla'
  | 'Combustible'
  | 'Coadyuvante'
  | 'Veterinario'
  | 'Otro';

export type UnidadInsumo = 'lt' | 'kg' | 'bolsas' | 'dosis' | 'unidad';

export type TipoMovimientoInsumo =
  | 'ingreso_compra'
  | 'egreso_ot'
  | 'ajuste_positivo'
  | 'ajuste_negativo'
  | 'devolucion';

export type MotivoAjusteInventario =
  | 'rotura_envase'
  | 'merma_evaporacion'
  | 'derrame'
  | 'error_carga'
  | 'sobrante_conteo'
  | 'vencimiento'
  | 'otro';

export type PrioridadReposicion = 'critica' | 'alta' | 'normal';
export type EstadoPedidoReposicion = 'borrador' | 'enviado' | 'recibido' | 'cancelado';

// ==============================================================================
// TABLA OFICIAL DE HUMEDAD BASE Y PARÁMETROS SAGyP (Res. 1075/94 Argentina)
// ==============================================================================

export interface ParametroSAGyP {
  cultivo: CultivoGrano;
  humedadBasePct: number;        // % de recibo sin merma
  humedadMaxSeguraSilo: number;  // % máximo recomendado para embolsado seguro
  manipuleoSecadoPct: number;    // % adicional reglamentario de manipuleo si excede base
  colorHex: string;
}

export const TABLA_SAGYP: Record<CultivoGrano, ParametroSAGyP> = {
  Soja: {
    cultivo: 'Soja',
    humedadBasePct: 13.5,
    humedadMaxSeguraSilo: 14.0,
    manipuleoSecadoPct: 0.10,
    colorHex: '#38845A',
  },
  Maíz: {
    cultivo: 'Maíz',
    humedadBasePct: 14.5,
    humedadMaxSeguraSilo: 15.0,
    manipuleoSecadoPct: 0.10,
    colorHex: '#D9A441',
  },
  Trigo: {
    cultivo: 'Trigo',
    humedadBasePct: 14.0,
    humedadMaxSeguraSilo: 14.0,
    manipuleoSecadoPct: 0.10,
    colorHex: '#B6A77D',
  },
  Girasol: {
    cultivo: 'Girasol',
    humedadBasePct: 11.0,
    humedadMaxSeguraSilo: 11.5,
    manipuleoSecadoPct: 0.10,
    colorHex: '#C98A2E',
  },
  Sorgo: {
    cultivo: 'Sorgo',
    humedadBasePct: 15.0,
    humedadMaxSeguraSilo: 15.0,
    manipuleoSecadoPct: 0.10,
    colorHex: '#C65B50',
  },
  Cebada: {
    cultivo: 'Cebada',
    humedadBasePct: 12.0,
    humedadMaxSeguraSilo: 12.5,
    manipuleoSecadoPct: 0.10,
    colorHex: '#52849A',
  },
};

export const CULTIVOS_GRANOS_LIST: CultivoGrano[] = [
  'Soja',
  'Maíz',
  'Trigo',
  'Girasol',
  'Sorgo',
  'Cebada',
];

export const FAMILIAS_INSUMO_LIST: FamiliaInsumo[] = [
  'Herbicida',
  'Insecticida',
  'Fungicida',
  'Fertilizante',
  'Semilla',
  'Combustible',
  'Coadyuvante',
  'Veterinario',
  'Otro',
];

export const MOTIVOS_AJUSTE_LABELS: Record<MotivoAjusteInventario, string> = {
  rotura_envase: 'Rotura de Envase / Bidón',
  merma_evaporacion: 'Merma / Evaporación',
  derrame: 'Derrame Accidental',
  error_carga: 'Error de Carga / Remito Anterior',
  sobrante_conteo: 'Sobrante Detectado en Conteo',
  vencimiento: 'Baja por Vencimiento',
  otro: 'Otro Motivo Justificado',
};

// ==============================================================================
// INTERFACES DE ENTIDADES M4
// ==============================================================================

/** FN-4.1: Silo Fijo o Silobolsa */
export interface SiloAcopio {
  id: string;
  tenantId: string;
  codigo: string;
  nombre: string;
  tipo: TipoSilo;
  cultivo: CultivoGrano;
  campana: string;
  ubicacion: string;
  capacidadTn: number;
  toneladasActuales: number;
  humedadPct: number;
  temperaturaC: number;
  estadoConservacion: EstadoConservacionSilo;
  fechaEmbolsado: string;
  calidadGrado: string;
  observaciones?: string;
  activo: boolean;
  createdAt?: string;
  updatedAt?: string;
}

/** FN-4.2: Cotización Pizarra Rosario (BCR) */
export interface CotizacionPizarra {
  id: string;
  tenantId: string;
  cultivo: CultivoGrano;
  precioUsdTn: number;
  precioArsTn: number;
  variacionDiariaPct: number;
  fuente: string;
  fechaCotizacion: string;
}

/** FN-4.3: Cálculo Detallado de Merma SAGyP */
export interface CalculoMermaSAGyP {
  pesoNetoFisicoKg: number;
  humedadBasePct: number;
  mermaSecadoPct: number;
  mermaManipuleoPct: number;
  zarandaPct: number;
  mermaTotalPct: number;
  mermaTotalKg: number;
  pesoNetoComercialKg: number;
  toneladasNetasComerciales: number;
}

/** FN-4.3: Movimiento de Cereal */
export interface MovimientoGrano {
  id: string;
  tenantId: string;
  siloId: string;
  siloCodigo?: string;
  siloNombre?: string;
  tipoMovimiento: TipoMovimientoGrano;
  fecha: string;
  cultivo: CultivoGrano;
  cartaPorte?: string;
  patenteCamion?: string;
  chofer?: string;
  origenDestino: string;
  pesoBrutoKg: number;
  taraKg: number;
  pesoNetoFisicoKg: number;
  humedadPct: number;
  humedadBaseSagypPct: number;
  zarandaPct: number;
  mermaSecadoPct: number;
  mermaManipuleoPct: number;
  mermaTotalPct: number;
  mermaTotalKg: number;
  toneladasNetasComerciales: number;
  precioPizarraUsdTn?: number;
  usuarioRegistro: string;
  observaciones?: string;
  createdAt?: string;
}

/** FN-4.4 & FN-4.5: Insumo de Galpón */
export interface InsumoGalpon {
  id: string;
  tenantId: string;
  codigo: string;
  nombre: string;
  familia: FamiliaInsumo;
  principioActivo?: string;
  unidad: UnidadInsumo;
  deposito: string;
  loteFabricacion?: string;
  fechaVencimiento?: string;
  stockActual: number;
  stockMinimo: number;
  pppUsd: number;
  ultimoPrecioCompraUsd: number;
  proveedorHabitual?: string;
  activo: boolean;
  createdAt?: string;
  updatedAt?: string;
}

/** Vista enriquecida de insumo con stock comprometido desde M2 (OTs activas) */
export interface InsumoConCompromiso extends InsumoGalpon {
  stockComprometidoOT: number;
  stockDisponibleReal: number;
  otsAsociadas: { numeroOt: string; cantidad: number; estado: string }[];
  valorTotalPppUsd: number;
  nivelAlerta: 'critica_ot' | 'reposicion_minimo' | 'ok';
}

/** FN-4.4 & FN-4.5: Movimiento de Galpón (Compra PPP / Egreso OT / Ajuste) */
export interface MovimientoInsumo {
  id: string;
  tenantId: string;
  insumoId: string;
  insumoNombre?: string;
  tipo: TipoMovimientoInsumo;
  fecha: string;
  cantidad: number;
  unidad: UnidadInsumo;
  precioUnitarioUsd: number;
  pppAnteriorUsd: number;
  pppNuevoUsd: number;
  stockAnterior: number;
  stockPosterior: number;
  referenciaDocumento: string;
  otId?: string;
  proveedor?: string;
  usuarioResponsable: string;
  observaciones?: string;
  createdAt?: string;
}

/** FN-4.6: Pedido de Reposición */
export interface PedidoReposicion {
  id: string;
  tenantId: string;
  numeroPedido: string;
  insumoId: string;
  insumoNombre: string;
  unidad: UnidadInsumo;
  stockAlMomento: number;
  stockComprometidoOt: number;
  cantidadSolicitada: number;
  costoEstimadoUsd: number;
  prioridad: PrioridadReposicion;
  proveedorSugerido?: string;
  estado: EstadoPedidoReposicion;
  solicitadoPor: string;
  fechaSolicitud: string;
  observaciones?: string;
}

/** FN-4.7: Ajuste de Inventario y Auditoría Física */
export interface AjusteAuditoriaGalpon {
  id: string;
  tenantId: string;
  insumoId: string;
  insumoNombre: string;
  unidad: UnidadInsumo;
  stockTeorico: number;
  stockFisicoContado: number;
  diferencia: number;
  impactoUsd: number;
  motivo: MotivoAjusteInventario;
  justificacion: string;
  usuarioFirmante: string;
  rolFirmante: string;
  fechaAuditoria: string;
}
