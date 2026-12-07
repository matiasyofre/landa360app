// ==============================================================================
// LANDA360: SERVICIO INTEGRADO DE MÓDULO 5 - FINANZAS BIMONETARIAS, TESORERÍA & OCR
// Motores: TC Inmutable (FN-5.3), Módulo 11 CUIT/CAE, QR ARCA RG 5003, Cash Flow,
// Edge Functions (ocr-factura-ia + sync-mag-canuelas) y hooks cruzados M2/M3/M4.
// ==============================================================================

import { supabase } from '../config/supabase';
import { isValidUUID } from './tenantRbacService';
import { stockService } from './stockService';
import { ganaderiaService } from './ganaderiaService';
import {
  CuentaTesoreria,
  ComprobanteFinanciero,
  ChequeCartera,
  MovimientoTesoreria,
  CobranzaProyectada,
  PuntoCashFlow,
  CotizacionHaciendaMAG,
  DatosQrArca,
  ResultadoOcrFactura,
  RenglonComprobante,
  MonedaFinanciera,
  TipoComprobanteFiscal,
} from '../types/finanzas';

const keyFor = (base: string, tenantId: string) => `landa360_m5_${base}_${tenantId || 'default'}`;

const DEFAULT_HACIENDA_MAG: Omit<CotizacionHaciendaMAG, 'id' | 'tenantId' | 'fechaCotizacion'>[] = [
  { categoria: 'Índice Novillo Arrendamiento', precioArsKg: 2680, precioUsdKg: 1.679, variacionPct: 0, fuente: 'Referencia inicial (editable)' },
  { categoria: 'Novillito (351-390 kg)', precioArsKg: 2850, precioUsdKg: 1.786, variacionPct: 0, fuente: 'Referencia inicial (editable)' },
  { categoria: 'Novillo (431-460 kg)', precioArsKg: 2740, precioUsdKg: 1.717, variacionPct: 0, fuente: 'Referencia inicial (editable)' },
  { categoria: 'Vaquillona (351-390 kg)', precioArsKg: 2720, precioUsdKg: 1.704, variacionPct: 0, fuente: 'Referencia inicial (editable)' },
  { categoria: 'Vaca Buena / Consumo', precioArsKg: 1980, precioUsdKg: 1.241, variacionPct: 0, fuente: 'Referencia inicial (editable)' },
  { categoria: 'Ternero / Ternera', precioArsKg: 3120, precioUsdKg: 1.955, variacionPct: 0, fuente: 'Referencia inicial (editable)' },
];

// ==============================================================================
// MOTORES DE VALIDACIÓN FISCAL Y CÁLCULO FINANCIERO (FN-5.3, FN-5.5, FN-5.6, FN-5.8)
// ==============================================================================

/**
 * Validación oficial de CUIT argentino mediante Algoritmo Módulo 11
 */
export function validarCuitModulo11(cuitRaw: string): boolean {
  const digits = (cuitRaw || '').replace(/\D/g, '');
  if (digits.length !== 11) return false;
  const mult = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number(digits[i]) * mult[i];
  }
  const resto = 11 - (sum % 11);
  const verificador = resto === 11 ? 0 : resto === 10 ? 9 : resto;
  return verificador === Number(digits[10]);
}

/**
 * Validación estructural de CAE oficial ARCA (14 dígitos numéricos)
 */
export function validarCaeArca(caeRaw?: string): boolean {
  if (!caeRaw) return false;
  const digits = caeRaw.replace(/\D/g, '');
  return /^\d{14}$/.test(digits);
}

/**
 * Formatea CUIT a XX-XXXXXXXX-X
 */
export function formatearCuit(raw: string): string {
  const d = (raw || '').replace(/\D/g, '');
  if (d.length !== 11) return raw;
  return `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}`;
}

/**
 * FN-5.8: Decodificador nativo de Código QR Oficial ARCA / AFIP (RG 5003)
 * Soporta URL completa https://www.afip.gob.ar/fe/qr/?p=<base64> o base64 directo
 */
export function decodificarQrArcaRG5003(input: string): {
  datos: DatosQrArca;
  tipoComprobante: TipoComprobanteFiscal;
  moneda: MonedaFinanciera;
} | null {
  try {
    const trimmed = (input || '').trim();
    if (!trimmed) return null;

    let base64Payload = trimmed;
    const matchParam = trimmed.match(/[?&]p=([^&\s]+)/i);
    if (matchParam) {
      base64Payload = decodeURIComponent(matchParam[1]);
    }

    // Normalizar URL-safe base64
    const normalized = base64Payload.replace(/-/g, '+').replace(/_/g, '/');
    const jsonText = atob(normalized);
    const parsed = JSON.parse(jsonText) as DatosQrArca;

    if (!parsed || !parsed.cuit || !parsed.nroCmp) return null;

    const mapTipo: Record<number, TipoComprobanteFiscal> = {
      1: 'Factura A',
      2: 'Nota de Débito',
      3: 'Nota de Crédito',
      6: 'Factura B',
      7: 'Nota de Débito',
      8: 'Nota de Crédito',
      11: 'Factura C',
      12: 'Nota de Débito',
      13: 'Nota de Crédito',
      51: 'Factura A',
    };

    const tipoComprobante: TipoComprobanteFiscal = mapTipo[Number(parsed.tipoCmp)] || 'Factura A';
    const moneda: MonedaFinanciera =
      String(parsed.moneda || '').toUpperCase().startsWith('DOL') ||
      String(parsed.moneda || '').toUpperCase() === 'USD'
        ? 'USD'
        : 'ARS';

    return {
      datos: {
        ...parsed,
        cuit: formatearCuit(String(parsed.cuit)),
        codAut: String(parsed.codAut || ''),
      },
      tipoComprobante,
      moneda,
    };
  } catch {
    return null;
  }
}

/**
 * FN-5.3: Fijación Inmutable de Montos Bimonetarios
 * Monto_USD = Monto_ARS / TC_Oficial_Fecha_Operacion
 */
export function calcularBimonetarioInmutable(
  moneda: MonedaFinanciera,
  montoOriginal: number,
  tcOperacion: number
): { montoArsInmutable: number; montoUsdInmutable: number } {
  const tc = tcOperacion > 0 ? tcOperacion : 1596;
  const monto = Number(montoOriginal || 0);
  if (moneda === 'USD') {
    return {
      montoUsdInmutable: Number(monto.toFixed(2)),
      montoArsInmutable: Number((monto * tc).toFixed(2)),
    };
  }
  return {
    montoArsInmutable: Number(monto.toFixed(2)),
    montoUsdInmutable: Number((monto / tc).toFixed(2)),
  };
}

/**
 * FN-5.8: Prorrateo de percepciones sobre costo unitario USD de cada renglón para M4 PPP
 */
export function prorratearPercepcionesEnRenglones(
  renglones: RenglonComprobante[],
  percepcionesOtros: number,
  moneda: MonedaFinanciera,
  tcOperacion: number
): RenglonComprobante[] {
  const tc = tcOperacion > 0 ? tcOperacion : 1596;
  const sumaSubtotales = renglones.reduce((acc, r) => acc + Number(r.subtotal || 0), 0);

  return renglones.map((r) => {
    const qty = r.cantidad > 0 ? r.cantidad : 1;
    const peso = sumaSubtotales > 0 ? r.subtotal / sumaSubtotales : 1 / Math.max(1, renglones.length);
    const percepcionAsignada = Number(percepcionesOtros || 0) * peso;
    const costoTotalRenglon = Number(r.subtotal || 0) + percepcionAsignada;
    const costoUnitarioMoneda = costoTotalRenglon / qty;
    const costoUsd = moneda === 'USD' ? costoUnitarioMoneda : costoUnitarioMoneda / tc;

    return {
      ...r,
      costoConPercepcionProrrateadaUsd: Number(costoUsd.toFixed(4)),
    };
  });
}

/**
 * FN-5.5: Calcula días hábiles restantes (lunes a viernes) desde hoy hasta una fecha
 */
export function calcularDiasHabilesHasta(fechaIso: string): number {
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const [y, m, d] = fechaIso.split('-').map(Number);
  if (!y || !m || !d) return 999;
  const target = new Date(y, m - 1, d);
  target.setHours(0, 0, 0, 0);

  if (target.getTime() === hoy.getTime()) return 0;

  const direccion = target > hoy ? 1 : -1;
  let cursor = new Date(hoy);
  let habiles = 0;

  while ((direccion === 1 && cursor < target) || (direccion === -1 && cursor > target)) {
    cursor.setDate(cursor.getDate() + direccion);
    const dow = cursor.getDay();
    if (dow !== 0 && dow !== 6) habiles += direccion;
  }
  return habiles;
}

/**
 * FN-5.6: Algoritmo de Proyección de Cash Flow a n Días (15 / 30 / 60 / 90)
 * Posicion_Neta(t) = Saldo_Disponible + Cobranzas_Futuras(t) - Pagos_Comprometidos(t)
 */
export function calcularProyeccionCashFlow(
  cuentas: CuentaTesoreria[],
  comprobantes: ComprobanteFinanciero[],
  cheques: ChequeCartera[],
  cobranzas: CobranzaProyectada[],
  horizonteDias: number,
  tcActual: number
): {
  saldoInicialUsd: number;
  puntos: PuntoCashFlow[];
  primerDiaDeficit: PuntoCashFlow | null;
  posicionMinimaUsd: number;
  posicionFinalUsd: number;
  totalIngresosProyectadosUsd: number;
  totalEgresosProyectadosUsd: number;
} {
  const tc = tcActual > 0 ? tcActual : 1596;
  const saldoInicialUsd = Number(
    cuentas
      .filter((c) => c.activo)
      .reduce((acc, c) => acc + (c.moneda === 'USD' ? c.saldoActual : c.saldoActual / tc), 0)
      .toFixed(2)
  );

  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const toIso = (dt: Date) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;

  // Indexar eventos por fecha ISO (vencidos anteriores a hoy se acumulan en el día 0)
  const hoyIso = toIso(hoy);
  const eventosPorDia: Record<string, PuntoCashFlow['eventos']> = {};
  const pushEvento = (fechaIso: string, ev: PuntoCashFlow['eventos'][number]) => {
    const key = fechaIso < hoyIso ? hoyIso : fechaIso;
    if (!eventosPorDia[key]) eventosPorDia[key] = [];
    eventosPorDia[key].push(ev);
  };

  for (const cob of cobranzas.filter((c) => c.estado === 'pendiente')) {
    const usd = cob.moneda === 'USD' ? cob.monto : cob.monto / tc;
    pushEvento(cob.fechaCobroEstimada, {
      tipo: 'cobranza',
      detalle: `Cobranza: ${cob.clienteComprador} (${cob.concepto})`,
      montoUsd: Number(usd.toFixed(2)),
    });
  }

  for (const ch of cheques) {
    const usd = ch.moneda === 'USD' ? ch.importe : ch.importe / tc;
    if (ch.tipoCartera === 'tercero_recibido' && (ch.estado === 'en_cartera' || ch.estado === 'depositado')) {
      pushEvento(ch.fechaVencimiento, {
        tipo: 'cheque_tercero',
        detalle: `Cheque #${ch.numeroCheque} (${ch.libradorBeneficiario})`,
        montoUsd: Number(usd.toFixed(2)),
      });
    } else if (ch.tipoCartera === 'propio_emitido' && ch.estado === 'emitido_pendiente') {
      pushEvento(ch.fechaVencimiento, {
        tipo: 'cheque_propio',
        detalle: `eCheq/Cheque propio #${ch.numeroCheque} (${ch.libradorBeneficiario})`,
        montoUsd: -Number(usd.toFixed(2)),
      });
    }
  }

  for (const comp of comprobantes.filter((c) => c.estadoPago === 'pendiente' || c.estadoPago === 'pagado_parcial')) {
    const saldoPendienteOrig = Math.max(0, comp.totalOriginal - comp.montoPagado);
    const usd = comp.moneda === 'USD' ? saldoPendienteOrig : saldoPendienteOrig / tc;
    if (usd > 0) {
      pushEvento(comp.fechaVencimiento, {
        tipo: 'factura',
        detalle: `${comp.tipoComprobante} ${comp.puntoVenta}-${comp.numeroComprobante} (${comp.proveedorRazonSocial})`,
        montoUsd: -Number(usd.toFixed(2)),
      });
    }
  }

  const puntos: PuntoCashFlow[] = [];
  let acumulado = saldoInicialUsd;
  let totalIngresos = 0;
  let totalEgresos = 0;
  let primerDiaDeficit: PuntoCashFlow | null = null;
  let posicionMinimaUsd = saldoInicialUsd;

  for (let i = 0; i <= horizonteDias; i++) {
    const dt = new Date(hoy);
    dt.setDate(hoy.getDate() + i);
    const iso = toIso(dt);
    const evs = eventosPorDia[iso] || [];
    const ingresos = evs.filter((e) => e.montoUsd > 0).reduce((s, e) => s + e.montoUsd, 0);
    const egresos = evs.filter((e) => e.montoUsd < 0).reduce((s, e) => s + Math.abs(e.montoUsd), 0);
    const neto = Number((ingresos - egresos).toFixed(2));
    acumulado = Number((acumulado + neto).toFixed(2));
    totalIngresos += ingresos;
    totalEgresos += egresos;

    const punto: PuntoCashFlow = {
      fecha: iso,
      etiqueta: `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`,
      ingresosUsd: Number(ingresos.toFixed(2)),
      egresosUsd: Number(egresos.toFixed(2)),
      flujoNetoDiaUsd: neto,
      posicionNetaUsd: acumulado,
      enDeficit: acumulado < 0,
      eventos: evs,
    };

    if (acumulado < posicionMinimaUsd) posicionMinimaUsd = acumulado;
    if (!primerDiaDeficit && punto.enDeficit) primerDiaDeficit = punto;
    puntos.push(punto);
  }

  return {
    saldoInicialUsd,
    puntos,
    primerDiaDeficit,
    posicionMinimaUsd: Number(posicionMinimaUsd.toFixed(2)),
    posicionFinalUsd: acumulado,
    totalIngresosProyectadosUsd: Number(totalIngresos.toFixed(2)),
    totalEgresosProyectadosUsd: Number(totalEgresos.toFixed(2)),
  };
}

// ==============================================================================
// SERVICIO PRINCIPAL M5 (Supabase + Fallback Local Multi-Tenant)
// ==============================================================================

export const finanzasService = {
  // --------------------------------------------------------------------------
  // FN-5.1: CUENTAS DE TESORERÍA BIMONETARIA Y CONCILIACIÓN
  // --------------------------------------------------------------------------
  async obtenerCuentas(tenantId: string): Promise<CuentaTesoreria[]> {
    const storageKey = keyFor('cuentas', tenantId);
    if (isValidUUID(tenantId)) {
      try {
        const { data, error } = await supabase
          .from('finanzas_cuentas')
          .select('*')
          .eq('tenant_id', tenantId)
          .eq('activo', true)
          .order('created_at', { ascending: true });

        if (!error && data && data.length > 0) {
          const mapped: CuentaTesoreria[] = data.map((r: any) => ({
            id: r.id,
            tenantId: r.tenant_id,
            nombre: r.nombre,
            tipo: r.tipo,
            entidad: r.entidad || '',
            moneda: r.moneda,
            cbuAlias: r.cbu_alias || '',
            saldoActual: Number(r.saldo_actual),
            saldoExtractoConciliado: r.saldo_extracto_conciliado !== null ? Number(r.saldo_extracto_conciliado) : undefined,
            fechaUltimaConciliacion: r.fecha_ultima_conciliacion || undefined,
            activo: r.activo,
            createdAt: r.created_at,
          }));
          localStorage.setItem(storageKey, JSON.stringify(mapped));
          return mapped;
        }
      } catch (err) {
        console.warn('Fallback local obtenerCuentas:', err);
      }
    }

    const raw = localStorage.getItem(storageKey);
    return raw ? JSON.parse(raw) : [];
  },

  async guardarCuenta(
    tenantId: string,
    input: Omit<CuentaTesoreria, 'id' | 'tenantId' | 'activo'> & { id?: string }
  ): Promise<CuentaTesoreria> {
    const id = input.id && isValidUUID(input.id) ? input.id : crypto.randomUUID();
    const now = new Date().toISOString();

    const cuenta: CuentaTesoreria = {
      id,
      tenantId,
      nombre: input.nombre.trim(),
      tipo: input.tipo,
      entidad: input.entidad.trim(),
      moneda: input.moneda,
      cbuAlias: input.cbuAlias?.trim() || '',
      saldoActual: Number(input.saldoActual || 0),
      saldoExtractoConciliado:
        input.saldoExtractoConciliado !== undefined ? Number(input.saldoExtractoConciliado) : Number(input.saldoActual || 0),
      fechaUltimaConciliacion: input.fechaUltimaConciliacion || now.split('T')[0],
      activo: true,
    };

    if (isValidUUID(tenantId)) {
      try {
        await supabase.from('finanzas_cuentas').upsert({
          id: cuenta.id,
          tenant_id: tenantId,
          nombre: cuenta.nombre,
          tipo: cuenta.tipo,
          entidad: cuenta.entidad,
          moneda: cuenta.moneda,
          cbu_alias: cuenta.cbuAlias || null,
          saldo_actual: cuenta.saldoActual,
          saldo_extracto_conciliado: cuenta.saldoExtractoConciliado,
          fecha_ultima_conciliacion: cuenta.fechaUltimaConciliacion,
          activo: true,
          updated_at: now,
        });
      } catch (err) {
        console.warn('Offline save finanzas_cuentas:', err);
      }
    }

    const lista = await this.obtenerCuentas(tenantId);
    const idx = lista.findIndex((c) => c.id === cuenta.id);
    if (idx >= 0) lista[idx] = cuenta;
    else lista.push(cuenta);
    localStorage.setItem(keyFor('cuentas', tenantId), JSON.stringify(lista));
    return cuenta;
  },

  async eliminarCuenta(tenantId: string, cuentaId: string): Promise<void> {
    if (isValidUUID(tenantId) && isValidUUID(cuentaId)) {
      try {
        await supabase
          .from('finanzas_cuentas')
          .update({ activo: false })
          .eq('id', cuentaId)
          .eq('tenant_id', tenantId);
      } catch {}
    }
    const lista = (await this.obtenerCuentas(tenantId)).filter((c) => c.id !== cuentaId);
    localStorage.setItem(keyFor('cuentas', tenantId), JSON.stringify(lista));
  },

  async obtenerMovimientosCaja(tenantId: string): Promise<MovimientoTesoreria[]> {
    const storageKey = keyFor('mov_caja', tenantId);
    if (isValidUUID(tenantId)) {
      try {
        const { data, error } = await supabase
          .from('finanzas_movimientos_caja')
          .select('*, finanzas_cuentas(nombre)')
          .eq('tenant_id', tenantId)
          .order('fecha', { ascending: false })
          .order('created_at', { ascending: false });

        if (!error && data && data.length > 0) {
          const mapped: MovimientoTesoreria[] = data.map((r: any) => ({
            id: r.id,
            tenantId: r.tenant_id,
            cuentaId: r.cuenta_id,
            cuentaNombre: r.finanzas_cuentas?.nombre,
            tipo: r.tipo,
            fecha: r.fecha,
            concepto: r.concepto,
            moneda: r.moneda,
            monto: Number(r.monto),
            tcOperacionInmutable: Number(r.tc_operacion_inmutable),
            montoUsdInmutable: Number(r.monto_usd_inmutable),
            comprobanteId: r.comprobante_id || undefined,
            chequeId: r.cheque_id || undefined,
            ordenPagoNro: r.orden_pago_nro || undefined,
            conciliado: Boolean(r.conciliado),
            usuarioRegistro: r.usuario_registro || '',
            createdAt: r.created_at,
          }));
          localStorage.setItem(storageKey, JSON.stringify(mapped));
          return mapped;
        }
      } catch {}
    }
    const raw = localStorage.getItem(storageKey);
    return raw ? JSON.parse(raw) : [];
  },

  async registrarMovimientoCaja(
    tenantId: string,
    input: {
      cuentaId: string;
      tipo: 'ingreso' | 'egreso';
      fecha: string;
      concepto: string;
      monto: number;
      tcOperacionInmutable: number;
      comprobanteId?: string;
      chequeId?: string;
      ordenPagoNro?: string;
      usuarioRegistro: string;
    }
  ): Promise<MovimientoTesoreria> {
    const cuentas = await this.obtenerCuentas(tenantId);
    const cuenta = cuentas.find((c) => c.id === input.cuentaId);
    if (!cuenta) throw new Error('Cuenta bancaria / caja no encontrada.');

    const bim = calcularBimonetarioInmutable(cuenta.moneda, input.monto, input.tcOperacionInmutable);
    const mov: MovimientoTesoreria = {
      id: crypto.randomUUID(),
      tenantId,
      cuentaId: cuenta.id,
      cuentaNombre: cuenta.nombre,
      tipo: input.tipo,
      fecha: input.fecha,
      concepto: input.concepto.trim(),
      moneda: cuenta.moneda,
      monto: Number(input.monto),
      tcOperacionInmutable: Number(input.tcOperacionInmutable),
      montoUsdInmutable: bim.montoUsdInmutable,
      comprobanteId: input.comprobanteId,
      chequeId: input.chequeId,
      ordenPagoNro: input.ordenPagoNro,
      conciliado: false,
      usuarioRegistro: input.usuarioRegistro,
      createdAt: new Date().toISOString(),
    };

    if (isValidUUID(tenantId)) {
      try {
        await supabase.from('finanzas_movimientos_caja').insert({
          id: mov.id,
          tenant_id: tenantId,
          cuenta_id: mov.cuentaId,
          tipo: mov.tipo,
          fecha: mov.fecha,
          concepto: mov.concepto,
          moneda: mov.moneda,
          monto: mov.monto,
          tc_operacion_inmutable: mov.tcOperacionInmutable,
          monto_usd_inmutable: mov.montoUsdInmutable,
          comprobante_id: mov.comprobanteId && isValidUUID(mov.comprobanteId) ? mov.comprobanteId : null,
          cheque_id: mov.chequeId && isValidUUID(mov.chequeId) ? mov.chequeId : null,
          orden_pago_nro: mov.ordenPagoNro || null,
          conciliado: false,
          usuario_registro: mov.usuarioRegistro,
        });
      } catch (err) {
        console.warn('Offline save finanzas_movimientos_caja:', err);
      }
    }

    const movs = await this.obtenerMovimientosCaja(tenantId);
    localStorage.setItem(keyFor('mov_caja', tenantId), JSON.stringify([mov, ...movs]));

    // Actualizar saldo real de la cuenta
    const delta = input.tipo === 'ingreso' ? Number(input.monto) : -Number(input.monto);
    await this.guardarCuenta(tenantId, {
      ...cuenta,
      saldoActual: Number((cuenta.saldoActual + delta).toFixed(2)),
    });

    return mov;
  },

  // --------------------------------------------------------------------------
  // FN-5.2, FN-5.3 & FN-5.8: COMPROBANTES DE COMPRAS, STORAGE Y HOOKS M2/M3/M4
  // --------------------------------------------------------------------------
  async obtenerComprobantes(tenantId: string): Promise<ComprobanteFinanciero[]> {
    const storageKey = keyFor('comprobantes', tenantId);
    if (isValidUUID(tenantId)) {
      try {
        const { data, error } = await supabase
          .from('finanzas_comprobantes')
          .select('*')
          .eq('tenant_id', tenantId)
          .order('fecha_emision', { ascending: false })
          .order('created_at', { ascending: false });

        if (!error && data && data.length > 0) {
          const mapped: ComprobanteFinanciero[] = data.map((r: any) => ({
            id: r.id,
            tenantId: r.tenant_id,
            tipoComprobante: r.tipo_comprobante,
            puntoVenta: r.punto_venta,
            numeroComprobante: r.numero_comprobante,
            fechaEmision: r.fecha_emision,
            fechaVencimiento: r.fecha_vencimiento,
            proveedorRazonSocial: r.proveedor_razon_social,
            proveedorCuit: r.proveedor_cuit,
            caeNumero: r.cae_numero || undefined,
            caeValido: Boolean(r.cae_valido),
            qrArcaRaw: r.qr_arca_raw || undefined,
            moneda: r.moneda,
            tcOperacionInmutable: Number(r.tc_operacion_inmutable),
            netoGravado: Number(r.neto_gravado),
            iva21: Number(r.iva_21),
            iva105: Number(r.iva_105),
            percepcionesOtros: Number(r.percepciones_otros),
            totalOriginal: Number(r.total_original),
            montoUsdInmutable: Number(r.monto_usd_inmutable),
            montoArsInmutable: Number(r.monto_ars_inmutable),
            centroCostoTipo: r.centro_costo_tipo,
            centroCostoId: r.centro_costo_id || undefined,
            centroCostoNombre: r.centro_costo_nombre || undefined,
            rubro: r.rubro || 'Insumos y Agroquímicos',
            estadoPago: r.estado_pago,
            montoPagado: Number(r.monto_pagado || 0),
            fechaPago: r.fecha_pago || undefined,
            ordenPagoNro: r.orden_pago_nro || undefined,
            origenCarga: r.origen_carga || 'manual',
            archivoStoragePath: r.archivo_storage_path || undefined,
            archivoNombre: r.archivo_nombre || undefined,
            renglones: Array.isArray(r.renglones_json) ? r.renglones_json : [],
            ingresadoGalponM4: Boolean(r.ingresado_galpon_m4),
            usuarioRegistro: r.usuario_registro || '',
            observaciones: r.observaciones || '',
            createdAt: r.created_at,
          }));
          localStorage.setItem(storageKey, JSON.stringify(mapped));
          return mapped;
        }
      } catch (err) {
        console.warn('Fallback local obtenerComprobantes:', err);
      }
    }

    const raw = localStorage.getItem(storageKey);
    return raw ? JSON.parse(raw) : [];
  },

  async subirArchivoFacturaStorage(
    tenantId: string,
    file: File
  ): Promise<{ storagePath?: string; uploaded: boolean }> {
    if (!isValidUUID(tenantId)) return { uploaded: false };
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `${tenantId}/${Date.now()}_${safeName}`;
      const { error } = await supabase.storage
        .from('facturas-ocr')
        .upload(path, file, { upsert: false, contentType: file.type });

      if (error) {
        console.warn('Bucket facturas-ocr no disponible aún (fallback local):', error.message);
        return { uploaded: false };
      }
      return { storagePath: path, uploaded: true };
    } catch {
      return { uploaded: false };
    }
  },

  async procesarFacturaOcrIA(
    imageBase64: string,
    mimeType: string,
    qrData?: DatosQrArca | null
  ): Promise<{ ok: boolean; resultado?: ResultadoOcrFactura; error?: string; missingKey?: boolean }> {
    const t0 = Date.now();
    try {
      const { data, error } = await supabase.functions.invoke('ocr-factura-ia', {
        body: { imageBase64, mimeType, qrData: qrData || undefined },
      });

      if (error) {
        return { ok: false, error: `Edge Function ocr-factura-ia no desplegada o inaccesible: ${error.message}` };
      }

      if (!data?.ok) {
        return {
          ok: false,
          missingKey: data?.code === 'MISSING_GEMINI_KEY',
          error: data?.error || 'No se pudo procesar la factura con AI Vision.',
        };
      }

      const d = data.data || {};
      const renglonesRaw: any[] = Array.isArray(d.renglones) ? d.renglones : [];
      const renglones: RenglonComprobante[] = renglonesRaw.map((r, i) => ({
        id: `rng-${Date.now()}-${i}`,
        descripcion: String(r.descripcion || `Ítem ${i + 1}`),
        cantidad: Number(r.cantidad || 1),
        unidad: String(r.unidad || 'unidad'),
        precioUnitario: Number(r.precioUnitario || 0),
        alicuotaIva: r.alicuotaIva === 10.5 ? 10.5 : r.alicuotaIva === 0 ? 0 : 21,
        subtotal: Number(r.subtotal || Number(r.cantidad || 1) * Number(r.precioUnitario || 0)),
        vincularInsumoM4: ['lt', 'kg', 'bolsas', 'dosis'].includes(String(r.unidad || '').toLowerCase()),
      }));

      const advertencias: string[] = [];
      const cuit = formatearCuit(String(qrData?.cuit || d.proveedorCuit || ''));
      if (cuit && !validarCuitModulo11(cuit)) {
        advertencias.push(`El CUIT detectado (${cuit}) no supera validación Módulo 11; revisarlo antes de confirmar.`);
      }
      const cae = String(qrData?.codAut || d.caeNumero || '');
      if (cae && !validarCaeArca(cae)) {
        advertencias.push('El número de CAE no tiene 14 dígitos numéricos exactos.');
      }

      const neto = Number(d.netoGravado || 0);
      const iva21 = Number(d.iva21 || 0);
      const iva105 = Number(d.iva105 || 0);
      const perc = Number(d.percepcionesOtros || 0);
      const total = Number(qrData?.importe || d.totalOriginal || neto + iva21 + iva105 + perc);
      const suma = neto + iva21 + iva105 + perc;
      if (Math.abs(suma - total) > 2) {
        advertencias.push(
          `Diferencia matemática detectada: Neto+IVA+Percepciones ($${suma.toFixed(2)}) vs Total ($${total.toFixed(2)}).`
        );
      }

      const resultado: ResultadoOcrFactura = {
        origen: qrData ? 'mixto_qr_gemini' : 'gemini_vision',
        confianzaPct: Number(d.confianzaPct || 96),
        tiempoMs: Number(data.tiempoMs || Date.now() - t0),
        tipoComprobante: (d.tipoComprobante || 'Factura A') as TipoComprobanteFiscal,
        puntoVenta: String(qrData?.ptoVta ?? d.puntoVenta ?? '0001').padStart(4, '0'),
        numeroComprobante: String(qrData?.nroCmp ?? d.numeroComprobante ?? '00000001').padStart(8, '0'),
        fechaEmision: String(qrData?.fecha || d.fechaEmision || new Date().toISOString().split('T')[0]),
        fechaVencimiento: d.fechaVencimiento || undefined,
        proveedorRazonSocial: String(d.proveedorRazonSocial || 'Proveedor sin identificar'),
        proveedorCuit: cuit,
        caeNumero: cae || undefined,
        moneda: d.moneda === 'USD' ? 'USD' : 'ARS',
        netoGravado: neto,
        iva21,
        iva105,
        percepcionesOtros: perc,
        totalOriginal: total,
        renglones,
        advertencias,
      };

      return { ok: true, resultado };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Error de conexión con ocr-factura-ia.' };
    }
  },

  async registrarComprobante(
    tenantId: string,
    input: Omit<
      ComprobanteFinanciero,
      'id' | 'tenantId' | 'montoUsdInmutable' | 'montoArsInmutable' | 'caeValido' | 'createdAt'
    >
  ): Promise<{ comprobante: ComprobanteFinanciero; insumosIngresadosM4: number }> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    // FN-5.3: Fijación inmutable del monto bimonetario al TC exacto de la operación
    const bim = calcularBimonetarioInmutable(
      input.moneda,
      input.totalOriginal,
      input.tcOperacionInmutable
    );

    const renglonesProrrateados = prorratearPercepcionesEnRenglones(
      input.renglones || [],
      input.percepcionesOtros,
      input.moneda,
      input.tcOperacionInmutable
    );

    const comprobante: ComprobanteFinanciero = {
      ...input,
      id,
      tenantId,
      proveedorCuit: formatearCuit(input.proveedorCuit),
      caeValido: validarCaeArca(input.caeNumero),
      montoUsdInmutable: bim.montoUsdInmutable,
      montoArsInmutable: bim.montoArsInmutable,
      renglones: renglonesProrrateados,
      createdAt: now,
    };

    if (isValidUUID(tenantId)) {
      try {
        await supabase.from('finanzas_comprobantes').insert({
          id: comprobante.id,
          tenant_id: tenantId,
          tipo_comprobante: comprobante.tipoComprobante,
          punto_venta: comprobante.puntoVenta,
          numero_comprobante: comprobante.numeroComprobante,
          fecha_emision: comprobante.fechaEmision,
          fecha_vencimiento: comprobante.fechaVencimiento,
          proveedor_razon_social: comprobante.proveedorRazonSocial,
          proveedor_cuit: comprobante.proveedorCuit,
          cae_numero: comprobante.caeNumero || null,
          cae_valido: Boolean(comprobante.caeValido),
          qr_arca_raw: comprobante.qrArcaRaw || null,
          moneda: comprobante.moneda,
          tc_operacion_inmutable: comprobante.tcOperacionInmutable,
          neto_gravado: comprobante.netoGravado,
          iva_21: comprobante.iva21,
          iva_105: comprobante.iva105,
          percepciones_otros: comprobante.percepcionesOtros,
          total_original: comprobante.totalOriginal,
          monto_usd_inmutable: comprobante.montoUsdInmutable,
          monto_ars_inmutable: comprobante.montoArsInmutable,
          centro_costo_tipo: comprobante.centroCostoTipo,
          centro_costo_id: comprobante.centroCostoId || null,
          centro_costo_nombre: comprobante.centroCostoNombre || null,
          rubro: comprobante.rubro,
          estado_pago: comprobante.estadoPago,
          monto_pagado: comprobante.montoPagado,
          origen_carga: comprobante.origenCarga === 'afip_import' ? 'manual' : comprobante.origenCarga,
          archivo_storage_path: comprobante.archivoStoragePath || null,
          archivo_nombre: comprobante.archivoNombre || null,
          renglones_json: comprobante.renglones,
          ingresado_galpon_m4: comprobante.ingresadoGalponM4,
          usuario_registro: comprobante.usuarioRegistro,
          observaciones: comprobante.observaciones || null,
        });
      } catch (err) {
        console.warn('Offline save finanzas_comprobantes:', err);
      }
    }

    const lista = await this.obtenerComprobantes(tenantId);
    // No guardar preview base64 gigante en localStorage si excede
    const paraLocal = { ...comprobante, archivoPreviewDataUrl: undefined };
    localStorage.setItem(keyFor('comprobantes', tenantId), JSON.stringify([paraLocal, ...lista]));

    // IMPACTO CRUZADO M5 -> M3 (Ganadería): imputar costo directo al rodeo seleccionado
    if (comprobante.centroCostoTipo === 'rodeo_ganadero' && comprobante.centroCostoId) {
      try {
        ganaderiaService.saveCosto({
          id: `cost-m5-${comprobante.id.slice(0, 8)}`,
          tenant_id: tenantId,
          fecha: comprobante.fechaEmision,
          rodeo_id: comprobante.centroCostoId,
          rodeo_nombre: comprobante.centroCostoNombre,
          rubro: 'Sanidad y Veterinaria',
          monto_usd: comprobante.montoUsdInmutable,
          monto_ars: comprobante.montoArsInmutable,
          descripcion: `[M5] ${comprobante.tipoComprobante} ${comprobante.puntoVenta}-${comprobante.numeroComprobante} • ${comprobante.proveedorRazonSocial}`,
          comprobante_nro: `${comprobante.puntoVenta}-${comprobante.numeroComprobante}`,
        });
      } catch (err) {
        console.warn('No se pudo imputar costo en M3:', err);
      }
    }

    // IMPACTO CRUZADO M5 -> M4 (Galpón PPP): ingresar ítems de insumos con percepciones prorrateadas
    let insumosIngresadosM4 = 0;
    if (comprobante.ingresadoGalponM4 && comprobante.renglones.length > 0) {
      try {
        const existentes = await stockService.obtenerInsumos(tenantId);
        for (const r of comprobante.renglones) {
          if (r.vincularInsumoM4 === false || r.cantidad <= 0) continue;
          const normDesc = r.descripcion.toLowerCase().trim();
          let insumoMatch = existentes.find(
            (i) => i.nombre.toLowerCase().trim() === normDesc || normDesc.includes(i.nombre.toLowerCase().trim())
          );

          const unidadSegura = (['lt', 'kg', 'bolsas', 'dosis', 'unidad'].includes(r.unidad)
            ? r.unidad
            : 'unidad') as 'lt' | 'kg' | 'bolsas' | 'dosis' | 'unidad';
          const precioUnitUsd = r.costoConPercepcionProrrateadaUsd || 0;

          if (!insumoMatch) {
            insumoMatch = await stockService.guardarInsumo(tenantId, {
              codigo: `OCR-${String(existentes.length + insumosIngresadosM4 + 1).padStart(3, '0')}`,
              nombre: r.descripcion,
              familia: 'Herbicida',
              unidad: unidadSegura,
              deposito: 'Galpón Principal Casco',
              stockActual: 0,
              stockMinimo: 20,
              pppUsd: precioUnitUsd,
              ultimoPrecioCompraUsd: precioUnitUsd,
              proveedorHabitual: comprobante.proveedorRazonSocial,
            });
            existentes.push(insumoMatch);
          }

          await stockService.registrarCompraInsumoPPP(tenantId, {
            insumoId: insumoMatch.id,
            fecha: comprobante.fechaEmision,
            cantidadComprada: r.cantidad,
            precioUnitarioUsd: precioUnitUsd,
            referenciaDocumento: `${comprobante.tipoComprobante} ${comprobante.puntoVenta}-${comprobante.numeroComprobante}`,
            proveedor: comprobante.proveedorRazonSocial,
            usuarioResponsable: comprobante.usuarioRegistro,
            observaciones: 'Ingreso automático desde M5 (con prorrateo de percepciones sobre PPP)',
          });
          insumosIngresadosM4++;
        }
      } catch (err) {
        console.warn('Error en ingreso cruzado M5->M4:', err);
      }
    }

    return { comprobante, insumosIngresadosM4 };
  },

  /**
   * Actualiza un comprobante existente (manual, OCR o importado AFIP) y recalcula montos bimonetarios
   */
  async actualizarComprobante(
    tenantId: string,
    comprobanteId: string,
    updates: Partial<
      Pick<
        ComprobanteFinanciero,
        | 'tipoComprobante'
        | 'puntoVenta'
        | 'numeroComprobante'
        | 'fechaEmision'
        | 'fechaVencimiento'
        | 'proveedorRazonSocial'
        | 'proveedorCuit'
        | 'caeNumero'
        | 'moneda'
        | 'tcOperacionInmutable'
        | 'netoGravado'
        | 'iva21'
        | 'iva105'
        | 'iva27'
        | 'percepcionesOtros'
        | 'totalOriginal'
        | 'centroCostoTipo'
        | 'centroCostoId'
        | 'centroCostoNombre'
        | 'rubro'
        | 'estadoPago'
        | 'observaciones'
      >
    >
  ): Promise<ComprobanteFinanciero | null> {
    const lista = await this.obtenerComprobantes(tenantId);
    const actual = lista.find((c) => c.id === comprobanteId);
    if (!actual) return null;

    const merged: ComprobanteFinanciero = {
      ...actual,
      ...updates,
      proveedorCuit: updates.proveedorCuit !== undefined ? formatearCuit(updates.proveedorCuit) : actual.proveedorCuit,
      caeValido: updates.caeNumero !== undefined ? validarCaeArca(updates.caeNumero) : actual.caeValido,
    };

    const bim = calcularBimonetarioInmutable(
      merged.moneda,
      merged.totalOriginal,
      merged.tcOperacionInmutable
    );
    merged.montoUsdInmutable = bim.montoUsdInmutable;
    merged.montoArsInmutable = bim.montoArsInmutable;

    if (isValidUUID(tenantId) && isValidUUID(comprobanteId)) {
      try {
        await supabase
          .from('finanzas_comprobantes')
          .update({
            tipo_comprobante: merged.tipoComprobante,
            punto_venta: merged.puntoVenta,
            numero_comprobante: merged.numeroComprobante,
            fecha_emision: merged.fechaEmision,
            fecha_vencimiento: merged.fechaVencimiento,
            proveedor_razon_social: merged.proveedorRazonSocial,
            proveedor_cuit: merged.proveedorCuit,
            cae_numero: merged.caeNumero || null,
            cae_valido: Boolean(merged.caeValido),
            moneda: merged.moneda,
            tc_operacion_inmutable: merged.tcOperacionInmutable,
            neto_gravado: merged.netoGravado,
            iva_21: merged.iva21,
            iva_105: merged.iva105,
            percepciones_otros: merged.percepcionesOtros,
            total_original: merged.totalOriginal,
            monto_usd_inmutable: merged.montoUsdInmutable,
            monto_ars_inmutable: merged.montoArsInmutable,
            centro_costo_tipo: merged.centroCostoTipo,
            centro_costo_id: merged.centroCostoId || null,
            centro_costo_nombre: merged.centroCostoNombre || null,
            rubro: merged.rubro,
            estado_pago: merged.estadoPago,
            observaciones: merged.observaciones || null,
          })
          .eq('id', comprobanteId)
          .eq('tenant_id', tenantId);
      } catch (err) {
        console.warn('Offline update finanzas_comprobantes:', err);
      }
    }

    const nuevaLista = lista.map((c) => (c.id === comprobanteId ? merged : c));
    localStorage.setItem(keyFor('comprobantes', tenantId), JSON.stringify(nuevaLista));
    return merged;
  },

  /**
   * Elimina un comprobante de la tabla de gastos / compromisos
   */
  async eliminarComprobante(tenantId: string, comprobanteId: string): Promise<boolean> {
    if (isValidUUID(tenantId) && isValidUUID(comprobanteId)) {
      try {
        await supabase
          .from('finanzas_comprobantes')
          .delete()
          .eq('id', comprobanteId)
          .eq('tenant_id', tenantId);
      } catch (err) {
        console.warn('Offline delete finanzas_comprobantes:', err);
      }
    }

    const lista = await this.obtenerComprobantes(tenantId);
    const filtrados = lista.filter((c) => c.id !== comprobanteId);
    localStorage.setItem(keyFor('comprobantes', tenantId), JSON.stringify(filtrados));
    return true;
  },

  /**
   * FN-5.5: Emisión de Orden de Pago sobre una factura pendiente
   */
  async emitirOrdenPago(
    tenantId: string,
    input: {
      comprobanteId: string;
      cuentaId: string;
      fechaPago: string;
      tcOperacionInmutable: number;
      usuarioRegistro: string;
    }
  ): Promise<{ ordenPagoNro: string }> {
    const comprobantes = await this.obtenerComprobantes(tenantId);
    const comp = comprobantes.find((c) => c.id === input.comprobanteId);
    if (!comp) throw new Error('Comprobante no encontrado.');

    const saldoPendiente = Math.max(0, comp.totalOriginal - comp.montoPagado);
    const ordenPagoNro = `OP-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`;

    // 1. Registrar egreso en caja/banco elegido (convirtiendo si difiere moneda)
    const cuentas = await this.obtenerCuentas(tenantId);
    const cuenta = cuentas.find((c) => c.id === input.cuentaId);
    if (!cuenta) throw new Error('Cuenta pagadora no encontrada.');

    let montoEnMonedaCuenta = saldoPendiente;
    if (cuenta.moneda !== comp.moneda) {
      montoEnMonedaCuenta =
        cuenta.moneda === 'USD'
          ? Number((saldoPendiente / input.tcOperacionInmutable).toFixed(2))
          : Number((saldoPendiente * input.tcOperacionInmutable).toFixed(2));
    }

    await this.registrarMovimientoCaja(tenantId, {
      cuentaId: cuenta.id,
      tipo: 'egreso',
      fecha: input.fechaPago,
      concepto: `Orden de Pago ${ordenPagoNro} • ${comp.proveedorRazonSocial} (${comp.puntoVenta}-${comp.numeroComprobante})`,
      monto: montoEnMonedaCuenta,
      tcOperacionInmutable: input.tcOperacionInmutable,
      comprobanteId: comp.id,
      ordenPagoNro,
      usuarioRegistro: input.usuarioRegistro,
    });

    // 2. Actualizar comprobante a pagado
    if (isValidUUID(tenantId) && isValidUUID(comp.id)) {
      try {
        await supabase
          .from('finanzas_comprobantes')
          .update({
            estado_pago: 'pagado',
            monto_pagado: comp.totalOriginal,
            fecha_pago: input.fechaPago,
            orden_pago_nro: ordenPagoNro,
            updated_at: new Date().toISOString(),
          })
          .eq('id', comp.id)
          .eq('tenant_id', tenantId);
      } catch {}
    }

    const actualizados = comprobantes.map((c) =>
      c.id === comp.id
        ? {
            ...c,
            estadoPago: 'pagado' as const,
            montoPagado: c.totalOriginal,
            fechaPago: input.fechaPago,
            ordenPagoNro,
          }
        : c
    );
    localStorage.setItem(keyFor('comprobantes', tenantId), JSON.stringify(actualizados));

    return { ordenPagoNro };
  },

  // --------------------------------------------------------------------------
  // FN-5.4: CARTERA DE CHEQUES FÍSICOS Y E-CHEQS DIFERIDOS
  // --------------------------------------------------------------------------
  async obtenerCheques(tenantId: string): Promise<ChequeCartera[]> {
    const storageKey = keyFor('cheques', tenantId);
    if (isValidUUID(tenantId)) {
      try {
        const { data, error } = await supabase
          .from('finanzas_cheques')
          .select('*')
          .eq('tenant_id', tenantId)
          .order('fecha_vencimiento', { ascending: true });

        if (!error && data && data.length > 0) {
          const mapped: ChequeCartera[] = data.map((r: any) => ({
            id: r.id,
            tenantId: r.tenant_id,
            tipoCartera: r.tipo_cartera,
            formato: r.formato,
            numeroCheque: r.numero_cheque,
            bancoLibrador: r.banco_librador,
            libradorBeneficiario: r.librador_beneficiario,
            cuitRelacionado: r.cuit_relacionado || '',
            moneda: r.moneda,
            importe: Number(r.importe),
            tcInmutable: Number(r.tc_inmutable),
            importeUsdInmutable: Number(r.importe_usd_inmutable),
            fechaEmision: r.fecha_emision,
            fechaVencimiento: r.fecha_vencimiento,
            cuentaId: r.cuenta_id || undefined,
            comprobanteId: r.comprobante_id || undefined,
            estado: r.estado,
            observaciones: r.observaciones || '',
            createdAt: r.created_at,
          }));
          localStorage.setItem(storageKey, JSON.stringify(mapped));
          return mapped;
        }
      } catch {}
    }

    const raw = localStorage.getItem(storageKey);
    return raw ? JSON.parse(raw) : [];
  },

  async guardarCheque(
    tenantId: string,
    input: Omit<ChequeCartera, 'id' | 'tenantId' | 'importeUsdInmutable'> & { id?: string }
  ): Promise<ChequeCartera> {
    const id = input.id && isValidUUID(input.id) ? input.id : crypto.randomUUID();
    const bim = calcularBimonetarioInmutable(input.moneda, input.importe, input.tcInmutable);
    const now = new Date().toISOString();

    const cheque: ChequeCartera = {
      ...input,
      id,
      tenantId,
      importeUsdInmutable: bim.montoUsdInmutable,
      cuitRelacionado: input.cuitRelacionado ? formatearCuit(input.cuitRelacionado) : '',
      createdAt: now,
    };

    if (isValidUUID(tenantId)) {
      try {
        await supabase.from('finanzas_cheques').upsert({
          id: cheque.id,
          tenant_id: tenantId,
          tipo_cartera: cheque.tipoCartera,
          formato: cheque.formato,
          numero_cheque: cheque.numeroCheque,
          banco_librador: cheque.bancoLibrador,
          librador_beneficiario: cheque.libradorBeneficiario,
          cuit_relacionado: cheque.cuitRelacionado || null,
          moneda: cheque.moneda,
          importe: cheque.importe,
          tc_inmutable: cheque.tcInmutable,
          importe_usd_inmutable: cheque.importeUsdInmutable,
          fecha_emision: cheque.fechaEmision,
          fecha_vencimiento: cheque.fechaVencimiento,
          cuenta_id: cheque.cuentaId && isValidUUID(cheque.cuentaId) ? cheque.cuentaId : null,
          estado: cheque.estado,
          observaciones: cheque.observaciones || null,
          updated_at: now,
        });
      } catch (err) {
        console.warn('Offline save finanzas_cheques:', err);
      }
    }

    const lista = await this.obtenerCheques(tenantId);
    const idx = lista.findIndex((c) => c.id === cheque.id);
    if (idx >= 0) lista[idx] = cheque;
    else lista.push(cheque);
    lista.sort((a, b) => a.fechaVencimiento.localeCompare(b.fechaVencimiento));
    localStorage.setItem(keyFor('cheques', tenantId), JSON.stringify(lista));
    return cheque;
  },

  async actualizarEstadoCheque(
    tenantId: string,
    chequeId: string,
    estado: ChequeCartera['estado']
  ): Promise<ChequeCartera[]> {
    if (isValidUUID(tenantId) && isValidUUID(chequeId)) {
      try {
        await supabase
          .from('finanzas_cheques')
          .update({ estado, updated_at: new Date().toISOString() })
          .eq('id', chequeId)
          .eq('tenant_id', tenantId);
      } catch {}
    }

    const lista = await this.obtenerCheques(tenantId);
    const next = lista.map((c) => (c.id === chequeId ? { ...c, estado } : c));
    localStorage.setItem(keyFor('cheques', tenantId), JSON.stringify(next));
    return next;
  },

  // --------------------------------------------------------------------------
  // FN-5.6: COBRANZAS PROYECTADAS (PARA CASH FLOW)
  // --------------------------------------------------------------------------
  async obtenerCobranzas(tenantId: string): Promise<CobranzaProyectada[]> {
    const storageKey = keyFor('cobranzas', tenantId);
    if (isValidUUID(tenantId)) {
      try {
        const { data, error } = await supabase
          .from('finanzas_cobranzas_proyectadas')
          .select('*')
          .eq('tenant_id', tenantId)
          .order('fecha_cobro_estimada', { ascending: true });

        if (!error && data && data.length > 0) {
          const mapped: CobranzaProyectada[] = data.map((r: any) => ({
            id: r.id,
            tenantId: r.tenant_id,
            fechaCobroEstimada: r.fecha_cobro_estimada,
            clienteComprador: r.cliente_comprador,
            concepto: r.concepto,
            origen: r.origen,
            moneda: r.moneda,
            monto: Number(r.monto),
            tcEstimado: Number(r.tc_estimado),
            montoUsdEstimado: Number(r.monto_usd_estimado),
            estado: r.estado,
            createdAt: r.created_at,
          }));
          localStorage.setItem(storageKey, JSON.stringify(mapped));
          return mapped;
        }
      } catch {}
    }
    const raw = localStorage.getItem(storageKey);
    return raw ? JSON.parse(raw) : [];
  },

  async guardarCobranza(
    tenantId: string,
    input: Omit<CobranzaProyectada, 'id' | 'tenantId' | 'montoUsdEstimado'>
  ): Promise<CobranzaProyectada> {
    const bim = calcularBimonetarioInmutable(input.moneda, input.monto, input.tcEstimado);
    const cob: CobranzaProyectada = {
      ...input,
      id: crypto.randomUUID(),
      tenantId,
      montoUsdEstimado: bim.montoUsdInmutable,
      createdAt: new Date().toISOString(),
    };

    if (isValidUUID(tenantId)) {
      try {
        await supabase.from('finanzas_cobranzas_proyectadas').insert({
          id: cob.id,
          tenant_id: tenantId,
          fecha_cobro_estimada: cob.fechaCobroEstimada,
          cliente_comprador: cob.clienteComprador,
          concepto: cob.concepto,
          origen: cob.origen,
          moneda: cob.moneda,
          monto: cob.monto,
          tc_estimado: cob.tcEstimado,
          monto_usd_estimado: cob.montoUsdEstimado,
          estado: cob.estado,
        });
      } catch {}
    }

    const lista = await this.obtenerCobranzas(tenantId);
    const next = [...lista, cob].sort((a, b) => a.fechaCobroEstimada.localeCompare(b.fechaCobroEstimada));
    localStorage.setItem(keyFor('cobranzas', tenantId), JSON.stringify(next));
    return cob;
  },

  // --------------------------------------------------------------------------
  // FN-5.7: HACIENDA MAG CAÑUELAS EN VIVO
  // --------------------------------------------------------------------------
  async obtenerHaciendaMAG(tenantId: string): Promise<CotizacionHaciendaMAG[]> {
    const storageKey = keyFor('hacienda_mag', tenantId);
    if (isValidUUID(tenantId)) {
      try {
        const { data, error } = await supabase
          .from('finanzas_cotizaciones_hacienda')
          .select('*')
          .eq('tenant_id', tenantId);

        if (!error && data && data.length > 0) {
          const mapped: CotizacionHaciendaMAG[] = data.map((r: any) => ({
            id: r.id,
            tenantId: r.tenant_id,
            categoria: r.categoria,
            precioArsKg: Number(r.precio_ars_kg),
            precioUsdKg: Number(r.precio_usd_kg),
            variacionPct: Number(r.variacion_pct || 0),
            fuente: r.fuente || 'MAG Cañuelas',
            fechaCotizacion: r.fecha_cotizacion,
          }));
          localStorage.setItem(storageKey, JSON.stringify(mapped));
          return mapped;
        }
      } catch {}
    }

    const raw = localStorage.getItem(storageKey);
    if (raw) return JSON.parse(raw);

    const now = new Date().toISOString();
    const inicial: CotizacionHaciendaMAG[] = DEFAULT_HACIENDA_MAG.map((h) => ({
      ...h,
      id: crypto.randomUUID(),
      tenantId,
      fechaCotizacion: now,
    }));
    localStorage.setItem(storageKey, JSON.stringify(inicial));
    return inicial;
  },

  async sincronizarHaciendaMAG(
    tenantId: string
  ): Promise<{ cotizaciones: CotizacionHaciendaMAG[]; enVivo: boolean; mensaje: string }> {
    const actuales = await this.obtenerHaciendaMAG(tenantId);
    try {
      const { data, error } = await supabase.functions.invoke('sync-mag-canuelas', {
        body: { tenant_id: isValidUUID(tenantId) ? tenantId : undefined },
      });

      if (!error && data?.ok && Array.isArray(data.cotizaciones) && data.cotizaciones.length > 0) {
        const mapped: CotizacionHaciendaMAG[] = data.cotizaciones.map((c: any) => ({
          id: crypto.randomUUID(),
          tenantId,
          categoria: c.categoria,
          precioArsKg: Number(c.precioArsKg),
          precioUsdKg: Number(c.precioUsdKg),
          variacionPct: Number(c.variacionPct || 0),
          fuente: c.fuente || 'MAG Cañuelas (Oficial)',
          fechaCotizacion: c.fechaCotizacion || new Date().toISOString(),
        }));
        localStorage.setItem(keyFor('hacienda_mag', tenantId), JSON.stringify(mapped));
        return {
          cotizaciones: mapped,
          enVivo: true,
          mensaje: `Cotizaciones de hacienda actualizadas en vivo desde MAG Cañuelas (${mapped.length} categorías).`,
        };
      }
    } catch (err) {
      console.warn('Edge Function sync-mag-canuelas no desplegada aún:', err);
    }

    return {
      cotizaciones: actuales,
      enVivo: false,
      mensaje:
        'Edge Function sync-mag-canuelas aún no desplegada o sin rueda activa hoy. Se mantienen los valores locales editables.',
    };
  },

  async actualizarHaciendaManual(
    tenantId: string,
    categoria: string,
    precioArsKg: number,
    tc: number
  ): Promise<CotizacionHaciendaMAG[]> {
    const lista = await this.obtenerHaciendaMAG(tenantId);
    const now = new Date().toISOString();
    const precioUsdKg = Number((precioArsKg / (tc > 0 ? tc : 1596)).toFixed(3));
    const prevItem = lista.find((h) => h.categoria === categoria);
    const variacionPct =
      prevItem && prevItem.precioArsKg > 0
        ? Number((((precioArsKg - prevItem.precioArsKg) / prevItem.precioArsKg) * 100).toFixed(2))
        : 0;

    const next = lista.map((h) =>
      h.categoria === categoria
        ? {
            ...h,
            precioArsKg: Number(precioArsKg),
            precioUsdKg,
            variacionPct,
            fuente: 'Ajuste manual usuario',
            fechaCotizacion: now,
          }
        : h
    );
    localStorage.setItem(keyFor('hacienda_mag', tenantId), JSON.stringify(next));

    // Persistir también en Supabase para sincronizar entre dispositivos
    if (isValidUUID(tenantId)) {
      try {
        const { error } = await supabase
          .from('finanzas_cotizaciones_hacienda')
          .upsert(
            {
              tenant_id: tenantId,
              categoria,
              precio_ars_kg: Number(precioArsKg),
              precio_usd_kg: precioUsdKg,
              variacion_pct: variacionPct,
              fuente: 'Ajuste manual usuario',
              fecha_cotizacion: now,
            },
            { onConflict: 'tenant_id,categoria' }
          );
        if (error) console.warn('No se pudo persistir ajuste manual MAG en Supabase:', error.message);
      } catch (err) {
        console.warn('Fallo upsert finanzas_cotizaciones_hacienda:', err);
      }
    }

    return next;
  },
};
