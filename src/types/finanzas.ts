// ==============================================================================
// LANDA360: TIPOS DE DATOS PARA MÓDULO 5 - FINANZAS BIMONETARIAS, TESORERÍA & OCR
// Cubre FN-5.1 a FN-5.8 (ARCA RG 5003, Módulo 11, Cash Flow y MAG Cañuelas)
// ==============================================================================

export type MonedaFinanciera = 'ARS' | 'USD';

export type TipoCuentaTesoreria =
  | 'banco_cc'
  | 'banco_ca'
  | 'caja_efectivo'
  | 'cuenta_comitente'
  | 'billetera';

export type TipoComprobanteFiscal =
  | 'Factura A'
  | 'Factura B'
  | 'Factura C'
  | 'Nota de Crédito'
  | 'Nota de Débito'
  | 'Liquidación Granos'
  | 'Remito / Recibo';

export type CentroCostoTipo =
  | 'lote_agricola'
  | 'rodeo_ganadero'
  | 'galpon_insumos'
  | 'maquinaria'
  | 'estructura';

export type EstadoPagoComprobante = 'pendiente' | 'pagado_parcial' | 'pagado' | 'anulado';

export type TipoCarteraCheque = 'propio_emitido' | 'tercero_recibido';
export type FormatoCheque = 'fisico' | 'echeq';
export type EstadoCheque =
  | 'en_cartera'
  | 'emitido_pendiente'
  | 'depositado'
  | 'debitado'
  | 'cobrado'
  | 'endosado'
  | 'rechazado';

export const RUBROS_GASTO_RURAL = [
  'Insumos y Agroquímicos',
  'Semillas y Fertilizantes',
  'Combustible y Lubricantes',
  'Labores y Contratistas',
  'Sanidad y Alimentación Ganadera',
  'Repuestos y Mantenimiento',
  'Fletes y Acopio',
  'Impuestos y Tasas',
  'Estructura y Administración',
  'Otros Gastos',
] as const;

export const TIPO_CUENTA_LABELS: Record<TipoCuentaTesoreria, string> = {
  banco_cc: 'Cuenta Corriente Bancaria',
  banco_ca: 'Caja de Ahorro Bancaria',
  caja_efectivo: 'Caja Efectivo Casco',
  cuenta_comitente: 'Cuenta Comitente / MEP',
  billetera: 'Billetera Digital',
};

// ==============================================================================
// ENTIDADES DE TESORERÍA Y COMPROBANTES
// ==============================================================================

/** FN-5.1: Cuenta Bancaria o Caja */
export interface CuentaTesoreria {
  id: string;
  tenantId: string;
  nombre: string;
  tipo: TipoCuentaTesoreria;
  entidad: string;
  moneda: MonedaFinanciera;
  cbuAlias?: string;
  saldoActual: number;
  saldoExtractoConciliado?: number;
  fechaUltimaConciliacion?: string;
  activo: boolean;
  createdAt?: string;
}

/** Renglón extraído por OCR o cargado manualmente en una factura */
export interface RenglonComprobante {
  id: string;
  descripcion: string;
  cantidad: number;
  unidad: string;
  precioUnitario: number;
  alicuotaIva: 21 | 10.5 | 0;
  subtotal: number;
  costoConPercepcionProrrateadaUsd?: number; // Para imputación PPP en M4
  vincularInsumoM4?: boolean;
}

/** FN-5.2, FN-5.3 & FN-5.8: Comprobante de Compra / Gasto con TC Inmutable */
export interface ComprobanteFinanciero {
  id: string;
  tenantId: string;
  tipoComprobante: TipoComprobanteFiscal;
  puntoVenta: string;
  numeroComprobante: string;
  fechaEmision: string;
  fechaVencimiento: string;
  proveedorRazonSocial: string;
  proveedorCuit: string;
  caeNumero?: string;
  caeValido?: boolean;
  qrArcaRaw?: string;

  // Moneda e Inmutabilidad Cambiaria (FN-5.3)
  moneda: MonedaFinanciera;
  tcOperacionInmutable: number;
  netoGravado: number;
  iva21: number;
  iva105: number;
  percepcionesOtros: number;
  totalOriginal: number;
  montoUsdInmutable: number;
  montoArsInmutable: number;

  // Imputación cruzada
  centroCostoTipo: CentroCostoTipo;
  centroCostoId?: string;
  centroCostoNombre?: string;
  rubro: string;

  // Pago (FN-5.5)
  estadoPago: EstadoPagoComprobante;
  montoPagado: number;
  fechaPago?: string;
  ordenPagoNro?: string;

  // OCR & Adjunto Storage (FN-5.8)
  origenCarga: 'manual' | 'ocr_ia_vision' | 'qr_arca';
  archivoStoragePath?: string;
  archivoNombre?: string;
  archivoPreviewDataUrl?: string;
  renglones: RenglonComprobante[];
  ingresadoGalponM4: boolean;
  usuarioRegistro: string;
  observaciones?: string;
  createdAt?: string;
}

/** FN-5.4: Cheque Físico o e-Cheq Diferido */
export interface ChequeCartera {
  id: string;
  tenantId: string;
  tipoCartera: TipoCarteraCheque;
  formato: FormatoCheque;
  numeroCheque: string;
  bancoLibrador: string;
  libradorBeneficiario: string;
  cuitRelacionado?: string;
  moneda: MonedaFinanciera;
  importe: number;
  tcInmutable: number;
  importeUsdInmutable: number;
  fechaEmision: string;
  fechaVencimiento: string;
  cuentaId?: string;
  comprobanteId?: string;
  estado: EstadoCheque;
  observaciones?: string;
  createdAt?: string;
}

/** FN-5.1: Movimiento de Caja / Banco */
export interface MovimientoTesoreria {
  id: string;
  tenantId: string;
  cuentaId: string;
  cuentaNombre?: string;
  tipo: 'ingreso' | 'egreso' | 'transferencia';
  fecha: string;
  concepto: string;
  moneda: MonedaFinanciera;
  monto: number;
  tcOperacionInmutable: number;
  montoUsdInmutable: number;
  comprobanteId?: string;
  chequeId?: string;
  ordenPagoNro?: string;
  conciliado: boolean;
  usuarioRegistro: string;
  createdAt?: string;
}

/** FN-5.6: Cobranza Futura Pactada (Granos / Hacienda) */
export interface CobranzaProyectada {
  id: string;
  tenantId: string;
  fechaCobroEstimada: string;
  clienteComprador: string;
  concepto: string;
  origen: 'venta_granos' | 'venta_hacienda' | 'alquiler' | 'otro';
  moneda: MonedaFinanciera;
  monto: number;
  tcEstimado: number;
  montoUsdEstimado: number;
  estado: 'pendiente' | 'cobrada' | 'anulada';
  createdAt?: string;
}

/** FN-5.6: Punto Diario / Acumulado del Cash Flow Proyectado */
export interface PuntoCashFlow {
  fecha: string;
  etiqueta: string;
  ingresosUsd: number;
  egresosUsd: number;
  flujoNetoDiaUsd: number;
  posicionNetaUsd: number;
  enDeficit: boolean;
  eventos: { tipo: 'cobranza' | 'cheque_tercero' | 'factura' | 'cheque_propio'; detalle: string; montoUsd: number }[];
}

/** FN-5.7: Cotización de Hacienda MAG Cañuelas */
export interface CotizacionHaciendaMAG {
  id: string;
  tenantId: string;
  categoria: string;
  precioArsKg: number;
  precioUsdKg: number;
  variacionPct: number;
  fuente: string;
  fechaCotizacion: string;
}

/** FN-5.8: Payload decodificado del QR Oficial ARCA (RG 5003) */
export interface DatosQrArca {
  ver: number;
  fecha: string;
  cuit: string;
  ptoVta: number;
  tipoCmp: number;
  nroCmp: number;
  importe: number;
  moneda: string;
  ctz: number;
  tipoDocRec?: number;
  nroDocRec?: string;
  tipoCodAut?: string;
  codAut: string;
}

/** FN-5.8: Resultado estructurado devuelto por Gemini Vision / QR */
export interface ResultadoOcrFactura {
  origen: 'gemini_vision' | 'qr_arca' | 'mixto_qr_gemini';
  confianzaPct: number;
  tiempoMs: number;
  tipoComprobante: TipoComprobanteFiscal;
  puntoVenta: string;
  numeroComprobante: string;
  fechaEmision: string;
  fechaVencimiento?: string;
  proveedorRazonSocial: string;
  proveedorCuit: string;
  caeNumero?: string;
  moneda: MonedaFinanciera;
  netoGravado: number;
  iva21: number;
  iva105: number;
  percepcionesOtros: number;
  totalOriginal: number;
  renglones: RenglonComprobante[];
  qrRaw?: string;
  advertencias: string[];
}
