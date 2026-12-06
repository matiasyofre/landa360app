// ==============================================================================
// LANDA360: CONCILIACIÓN DE IVA & IMPORTACIÓN AFIP / ARCA (COMPRAS Y VENTAS)
// Soporta CSV (Portal IVA) y XLSX (Mis Comprobantes), calcula Débito vs Crédito
// (IVA 10.5%, 21%, 27%), concilia compras vs Landa360 y actualiza Cash Flow FN-5.6
// ==============================================================================

import React, { useState, useRef, useMemo } from 'react';
import {
  ComprobanteAfipImportado,
  ComprobanteFinanciero,
  ResumenPosicionIva,
} from '../../types/finanzas';
import {
  ivaConciliacionService,
  mapAfipATipoComprobanteApp,
} from '../../services/ivaConciliacionService';
import { finanzasService } from '../../services/finanzasService';
import {
  Upload,
  CheckCircle2,
  AlertTriangle,
  Scale,
  ArrowDownCircle,
  ArrowUpCircle,
  TrendingUp,
  FileSpreadsheet,
  CalendarClock,
  Trash2,
  Loader2,
  RefreshCw,
} from 'lucide-react';

interface Props {
  tenantId: string;
  usuarioRegistro: string;
  tcReferencia: number;
  comprobantesApp: ComprobanteFinanciero[];
  afipCompras: ComprobanteAfipImportado[];
  afipVentas: ComprobanteAfipImportado[];
  periodoSeleccionado: string;
  onPeriodoChange: (periodo: string) => void;
  onAfipDataChanged: (compras: ComprobanteAfipImportado[], ventas: ComprobanteAfipImportado[]) => void;
  onAppDataChanged: () => Promise<void>;
  posicionIva: ResumenPosicionIva;
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00`);
  if (isNaN(d.getTime())) return new Date(Date.now() + days * 86400000).toISOString().split('T')[0];
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

function fmtArs(n: number): string {
  return `$ ${n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const ConciliacionIvaPanel: React.FC<Props> = ({
  tenantId,
  usuarioRegistro,
  tcReferencia,
  comprobantesApp,
  afipCompras,
  afipVentas,
  periodoSeleccionado,
  onPeriodoChange,
  onAfipDataChanged,
  onAppDataChanged,
  posicionIva,
}) => {
  const inputComprasRef = useRef<HTMLInputElement>(null);
  const inputVentasRef = useRef<HTMLInputElement>(null);

  const [subTab, setSubTab] = useState<'compras' | 'ventas'>('compras');
  const [filtroEstadoCompra, setFiltroEstadoCompra] = useState<'TODOS' | 'faltante_en_app' | 'conciliado' | 'diferencia_monto'>('TODOS');
  const [procesando, setProcesando] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);

  const periodosDisponibles = useMemo(() => {
    const set = new Set<string>();
    afipCompras.forEach((c) => set.add(c.periodo));
    afipVentas.forEach((v) => set.add(v.periodo));
    comprobantesApp.forEach((c) => {
      if (c.fechaEmision && c.fechaEmision.length >= 7) set.add(c.fechaEmision.slice(0, 7));
    });
    return Array.from(set).sort().reverse();
  }, [afipCompras, afipVentas, comprobantesApp]);

  const conciliacionCompras = useMemo(
    () => ivaConciliacionService.conciliarComprasContraApp(periodoSeleccionado, afipCompras, comprobantesApp),
    [periodoSeleccionado, afipCompras, comprobantesApp]
  );

  const ventasPeriodo = useMemo(
    () => afipVentas.filter((v) => periodoSeleccionado === 'TODOS' || v.periodo === periodoSeleccionado),
    [afipVentas, periodoSeleccionado]
  );

  const faltantesCompras = conciliacionCompras.filter((r) => r.estado === 'faltante_en_app');
  const conciliadosCompras = conciliacionCompras.filter((r) => r.estado === 'conciliado');
  const diferenciasCompras = conciliacionCompras.filter((r) => r.estado === 'diferencia_monto');

  const comprasVisibles = conciliacionCompras.filter(
    (r) => filtroEstadoCompra === 'TODOS' || r.estado === filtroEstadoCompra
  );

  const ventasPendientesCashFlow = ventasPeriodo.filter((v) => !v.esNotaCredito && !v.enviadoACashFlow);

  const handleFileImport = async (file: File | undefined, libroForzado: 'compras' | 'ventas') => {
    if (!file) return;
    setProcesando(true);
    setFeedback(null);
    try {
      const res = await ivaConciliacionService.importarArchivoAfip(tenantId, file, libroForzado);
      const comprasNext = res.libro === 'compras' ? res.registrosTotales : afipCompras;
      const ventasNext = res.libro === 'ventas' ? res.registrosTotales : afipVentas;
      onAfipDataChanged(comprasNext, ventasNext);

      if (res.periodosDetectados.length > 0 && periodoSeleccionado === 'TODOS') {
        onPeriodoChange(res.periodosDetectados[0]);
      }
      setSubTab(res.libro);
      setFeedback({
        tipo: 'ok',
        texto: `Archivo AFIP ${res.libro.toUpperCase()} importado (${file.name}): ${res.totalEnArchivo} comprobantes leídos (${res.importadosNuevos} nuevos, ${res.actualizados} actualizados). Período: ${res.periodosDetectados.join(', ') || '—'}.`,
      });
    } catch (err: any) {
      setFeedback({
        tipo: 'error',
        texto: err?.message || 'No se pudo procesar el archivo AFIP. Verificá que sea CSV de Portal IVA o XLSX de Mis Comprobantes.',
      });
    } finally {
      setProcesando(false);
    }
  };

  const incorporarComprasAlSistema = async (items: ComprobanteAfipImportado[]) => {
    if (items.length === 0) return;
    setProcesando(true);
    setFeedback(null);
    try {
      const idsOk: string[] = [];
      for (const item of items) {
        const fechaVto = item.fechaVencimiento || addDaysIso(item.fechaEmision, 30);
        await finanzasService.registrarComprobante(tenantId, {
          tipoComprobante: mapAfipATipoComprobanteApp(item.tipoCodigo, item.tipoDescripcion),
          puntoVenta: item.puntoVenta,
          numeroComprobante: item.numeroComprobante,
          fechaEmision: item.fechaEmision,
          fechaVencimiento: fechaVto,
          proveedorRazonSocial: item.razonSocialContraparte,
          proveedorCuit: item.cuitContraparte,
          moneda: 'ARS',
          tcOperacionInmutable: item.tipoCambio > 1 ? item.tipoCambio : tcReferencia,
          netoGravado: item.netoGravado,
          iva21: item.iva21,
          iva105: item.iva105,
          iva27: item.iva27,
          percepcionesOtros: item.percepcionesOtros,
          totalOriginal: item.importeTotal,
          centroCostoTipo: 'estructura',
          centroCostoNombre: 'Pendiente de Imputación (AFIP)',
          rubro: 'Otros Gastos',
          estadoPago: item.esNotaCredito ? 'pagado' : 'pendiente',
          montoPagado: item.esNotaCredito ? item.importeTotal : 0,
          origenCarga: 'afip_import',
          renglones: [],
          ingresadoGalponM4: false,
          usuarioRegistro,
          observaciones: `Importado desde AFIP (${item.archivoOrigen}) • ${item.tipoDescripcion}${item.iva27 > 0 ? ` • IVA 27%: ${fmtArs(item.iva27)}` : ''}`,
        });
        idsOk.push(item.id);
      }
      const comprasAct = ivaConciliacionService.marcarIncorporadoEnApp(tenantId, idsOk);
      onAfipDataChanged(comprasAct, afipVentas);
      await onAppDataChanged();
      setFeedback({
        tipo: 'ok',
        texto: `Se incorporaron ${idsOk.length} comprobante(s) de AFIP Compras a Landa360. Ya concilian IVA y figuran como compromisos a futuro en Vencimientos (FN-5.5) y Cash Flow (FN-5.6).`,
      });
    } catch (err: any) {
      setFeedback({
        tipo: 'error',
        texto: err?.message || 'Error al incorporar comprobantes al libro de compras.',
      });
    } finally {
      setProcesando(false);
    }
  };

  const enviarVentasAlCashFlow = async (items: ComprobanteAfipImportado[]) => {
    const elegibles = items.filter((v) => !v.esNotaCredito && !v.enviadoACashFlow);
    if (elegibles.length === 0) return;
    setProcesando(true);
    setFeedback(null);
    try {
      const idsOk: string[] = [];
      for (const v of elegibles) {
        const esHacienda =
          ['186', '190', '183'].includes(v.tipoCodigo) ||
          v.tipoDescripcion.toLowerCase().includes('pecuario');
        const fechaCobro = v.fechaVencimiento || addDaysIso(v.fechaEmision, 15);
        await finanzasService.guardarCobranza(tenantId, {
          fechaCobroEstimada: fechaCobro,
          clienteComprador: v.razonSocialContraparte,
          concepto: `AFIP ${v.tipoDescripcion} ${v.puntoVenta}-${v.numeroComprobante}`,
          origen: esHacienda ? 'venta_hacienda' : 'venta_granos',
          moneda: 'ARS',
          monto: v.importeTotal,
          tcEstimado: v.tipoCambio > 1 ? v.tipoCambio : tcReferencia,
          estado: 'pendiente',
        });
        idsOk.push(v.id);
      }
      const ventasAct = ivaConciliacionService.marcarEnviadoACashFlow(tenantId, idsOk);
      onAfipDataChanged(afipCompras, ventasAct);
      await onAppDataChanged();
      setFeedback({
        tipo: 'ok',
        texto: `Se enviaron ${idsOk.length} factura(s) de venta al Cash Flow Proyectado (FN-5.6) como cobranzas proyectadas.`,
      });
    } catch (err: any) {
      setFeedback({
        tipo: 'error',
        texto: err?.message || 'Error al actualizar el Cash Flow con las ventas.',
      });
    } finally {
      setProcesando(false);
    }
  };

  const handleLimpiar = (libro: 'compras' | 'ventas') => {
    const etiqueta = periodoSeleccionado === 'TODOS' ? 'todos los períodos' : `el período ${periodoSeleccionado}`;
    if (!window.confirm(`¿Eliminar los comprobantes AFIP de ${libro.toUpperCase()} importados para ${etiqueta}?`)) {
      return;
    }
    const restantes = ivaConciliacionService.limpiarLibro(tenantId, libro, periodoSeleccionado);
    onAfipDataChanged(
      libro === 'compras' ? restantes : afipCompras,
      libro === 'ventas' ? restantes : afipVentas
    );
  };

  const hayDatosAfip = afipCompras.length > 0 || afipVentas.length > 0;

  return (
    <div className="bg-white rounded-3xl border border-[#DDDCD1] shadow-sm p-5 space-y-5">
      {/* Cabecera del Módulo de Conciliación de IVA */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E9E5D9] pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-lg bg-[#24382C] text-white text-[10px] font-mono font-bold">
              AFIP / ARCA &bull; CONCILIACIÓN IVA
            </span>
            <span className="text-[11px] font-semibold text-[#74796D]">
              CSV Portal IVA &bull; XLSX Mis Comprobantes
            </span>
          </div>
          <h3 className="text-base font-black text-[#24382C] flex items-center gap-2">
            <Scale className="w-5 h-5 text-[#83A653]" />
            Posición Mensual de IVA, Conciliación de Compras y Cash Flow de Ventas
          </h3>
          <p className="text-xs text-[#74796D]">
            Importá los archivos oficiales de <strong>Compras</strong> y <strong>Ventas</strong> para calcular IVA (10.5%, 21%, 27%), detectar facturas faltantes de proveedores, cargar compromisos futuros y actualizar el Cash Flow.
          </p>
        </div>

        {/* Controles de Período e Importación */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={periodoSeleccionado}
            onChange={(e) => onPeriodoChange(e.target.value)}
            aria-label="Período de Conciliación IVA"
            className="text-xs font-mono font-bold bg-[#F7F7F2] border border-[#DDDCD1] rounded-xl px-3 py-2 text-[#24382C]"
          >
            <option value="TODOS">Todos los períodos</option>
            {periodosDisponibles.map((p) => (
              <option key={p} value={p}>
                Período {p}
              </option>
            ))}
          </select>

          <input
            ref={inputComprasRef}
            type="file"
            accept=".csv,.xlsx"
            className="hidden"
            onChange={(e) => {
              handleFileImport(e.target.files?.[0], 'compras');
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={procesando}
            onClick={() => inputComprasRef.current?.click()}
            className="px-3.5 py-2 rounded-xl bg-[#52849A] hover:bg-[#3d697d] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs disabled:opacity-50"
          >
            {procesando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            Importar AFIP Compras
          </button>

          <input
            ref={inputVentasRef}
            type="file"
            accept=".csv,.xlsx"
            className="hidden"
            onChange={(e) => {
              handleFileImport(e.target.files?.[0], 'ventas');
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={procesando}
            onClick={() => inputVentasRef.current?.click()}
            className="px-3.5 py-2 rounded-xl bg-[#38845A] hover:bg-[#24382C] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs disabled:opacity-50"
          >
            {procesando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            Importar AFIP Ventas
          </button>
        </div>
      </div>

      {/* Feedback */}
      {feedback && (
        <div
          className={`p-3 rounded-2xl text-xs font-semibold flex items-center justify-between gap-2 ${
            feedback.tipo === 'ok'
              ? 'bg-[#38845A]/15 border border-[#38845A]/30 text-[#24382C]'
              : 'bg-[#C65B50]/10 border border-[#C65B50]/40 text-[#C65B50]'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.tipo === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-[#38845A] shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-[#C65B50] shrink-0" />
            )}
            <span>{feedback.texto}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-[11px] underline opacity-75 hover:opacity-100">
            Cerrar
          </button>
        </div>
      )}

      {/* TABLERO DE POSICIÓN DE IVA (3 COLUMNAS: DÉBITO, CRÉDITO, SALDO A PAGAR / A FAVOR) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 1. Débito Fiscal (Ventas) */}
        <div className="p-4 rounded-2xl bg-[#F7F7F2] border border-[#DDDCD1] space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-[#24382C] flex items-center gap-1.5">
              <ArrowUpCircle className="w-4 h-4 text-[#C65B50]" />
              Débito Fiscal (IVA Ventas)
            </span>
            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-white border border-[#DDDCD1] text-[#74796D]">
              {posicionIva.ventasCantidad} comp.
            </span>
          </div>
          <div className="text-2xl font-black font-mono text-[#24382C]">
            {fmtArs(posicionIva.debitoIvaTotal)}
          </div>
          <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-[#DDDCD1]/80 text-[11px] font-mono">
            <div className="bg-white rounded-lg p-1.5 border border-[#E9E5D9]">
              <span className="text-[9px] text-[#74796D] block">IVA 10.5%</span>
              <span className="font-bold text-[#24382C]">{fmtArs(posicionIva.debitoIva105)}</span>
            </div>
            <div className="bg-white rounded-lg p-1.5 border border-[#E9E5D9]">
              <span className="text-[9px] text-[#74796D] block">IVA 21%</span>
              <span className="font-bold text-[#24382C]">{fmtArs(posicionIva.debitoIva21)}</span>
            </div>
            <div className="bg-white rounded-lg p-1.5 border border-[#E9E5D9]">
              <span className="text-[9px] text-[#74796D] block">IVA 27%</span>
              <span className="font-bold text-[#24382C]">{fmtArs(posicionIva.debitoIva27)}</span>
            </div>
          </div>
        </div>

        {/* 2. Crédito Fiscal (Compras) */}
        <div className="p-4 rounded-2xl bg-[#F7F7F2] border border-[#DDDCD1] space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-[#24382C] flex items-center gap-1.5">
              <ArrowDownCircle className="w-4 h-4 text-[#52849A]" />
              Crédito Fiscal (IVA Compras)
            </span>
            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-white border border-[#DDDCD1] text-[#52849A]">
              {posicionIva.fuenteCreditoUsada === 'afip'
                ? `AFIP (${posicionIva.comprasAfipCantidad})`
                : `App (${posicionIva.comprasAppCantidad})`}
            </span>
          </div>
          <div className="text-2xl font-black font-mono text-[#52849A]">
            {fmtArs(
              posicionIva.fuenteCreditoUsada === 'afip'
                ? posicionIva.creditoAfipIvaTotal
                : posicionIva.creditoAppIvaTotal
            )}
          </div>
          <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-[#DDDCD1]/80 text-[11px] font-mono">
            <div className="bg-white rounded-lg p-1.5 border border-[#E9E5D9]">
              <span className="text-[9px] text-[#74796D] block">IVA 10.5%</span>
              <span className="font-bold text-[#52849A]">
                {fmtArs(
                  posicionIva.fuenteCreditoUsada === 'afip'
                    ? posicionIva.creditoAfipIva105
                    : posicionIva.creditoAppIva105
                )}
              </span>
            </div>
            <div className="bg-white rounded-lg p-1.5 border border-[#E9E5D9]">
              <span className="text-[9px] text-[#74796D] block">IVA 21%</span>
              <span className="font-bold text-[#52849A]">
                {fmtArs(
                  posicionIva.fuenteCreditoUsada === 'afip'
                    ? posicionIva.creditoAfipIva21
                    : posicionIva.creditoAppIva21
                )}
              </span>
            </div>
            <div className="bg-white rounded-lg p-1.5 border border-[#E9E5D9]">
              <span className="text-[9px] text-[#74796D] block">IVA 27%</span>
              <span className="font-bold text-[#52849A]">
                {fmtArs(
                  posicionIva.fuenteCreditoUsada === 'afip'
                    ? posicionIva.creditoAfipIva27
                    : posicionIva.creditoAppIva27
                )}
              </span>
            </div>
          </div>
        </div>

        {/* 3. Posición Neta IVA (Saldo a Pagar vs Saldo a Favor) */}
        <div
          className={`p-4 rounded-2xl border-2 flex flex-col justify-between ${
            posicionIva.estadoPosicion === 'saldo_a_pagar'
              ? 'bg-[#C65B50]/10 border-[#C65B50]'
              : posicionIva.estadoPosicion === 'saldo_a_favor'
              ? 'bg-[#38845A]/10 border-[#38845A]'
              : 'bg-[#F7F7F2] border-[#DDDCD1]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-[#24382C]">
              Posición Neta IVA ({periodoSeleccionado})
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                posicionIva.estadoPosicion === 'saldo_a_pagar'
                  ? 'bg-[#C65B50] text-white'
                  : posicionIva.estadoPosicion === 'saldo_a_favor'
                  ? 'bg-[#38845A] text-white'
                  : 'bg-[#DDDCD1] text-[#24382C]'
              }`}
            >
              {posicionIva.estadoPosicion === 'saldo_a_pagar'
                ? 'Saldo a Pagar'
                : posicionIva.estadoPosicion === 'saldo_a_favor'
                ? 'Saldo a Favor'
                : 'Sin Movimientos'}
            </span>
          </div>

          <div
            className={`text-2xl font-black font-mono my-1 ${
              posicionIva.estadoPosicion === 'saldo_a_pagar'
                ? 'text-[#C65B50]'
                : posicionIva.estadoPosicion === 'saldo_a_favor'
                ? 'text-[#38845A]'
                : 'text-[#74796D]'
            }`}
          >
            {fmtArs(Math.abs(posicionIva.saldoNetoIva))}
          </div>

          <div className="text-[11px] text-[#24382C] pt-2 border-t border-black/10 space-y-0.5">
            <div className="flex justify-between font-mono">
              <span className="text-[#74796D]">Débito − Crédito:</span>
              <span className="font-bold">
                {posicionIva.saldoNetoIva >= 0 ? '+' : '−'} {fmtArs(Math.abs(posicionIva.saldoNetoIva))}
              </span>
            </div>
            {posicionIva.comprasAfipCantidad > 0 && (
              <div className="flex justify-between font-mono text-[10px]">
                <span className="text-[#74796D]">Brecha IVA Compras (AFIP vs App):</span>
                <span
                  className={
                    Math.abs(posicionIva.diferenciaCreditoAfipVsApp) > 10
                      ? 'font-bold text-[#9A6F1F]'
                      : 'font-bold text-[#38845A]'
                  }
                >
                  {fmtArs(posicionIva.diferenciaCreditoAfipVsApp)}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* DETALLE DE CONCILIACIÓN (COMPRAS vs VENTAS) */}
      {!hayDatosAfip ? (
        <div className="p-6 rounded-2xl border border-dashed border-[#DDDCD1] bg-[#F7F7F2]/60 text-center space-y-2">
          <FileSpreadsheet className="w-8 h-8 text-[#83A653] mx-auto opacity-75" />
          <p className="text-xs font-bold text-[#24382C]">
            Todavía no importaste archivos de Comprobantes AFIP / ARCA
          </p>
          <p className="text-[11px] text-[#74796D] max-w-xl mx-auto">
            Usá los botones <strong>Importar AFIP Compras</strong> y <strong>Importar AFIP Ventas</strong> con tus archivos <code>.csv</code> (Portal IVA) o <code>.xlsx</code> (Mis Comprobantes) para conciliar IVA al instante, detectar facturas faltantes y actualizar el Cash Flow.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Sub-tabs Compras vs Ventas */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E9E5D9] pb-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSubTab('compras')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  subTab === 'compras'
                    ? 'bg-[#24382C] text-white'
                    : 'bg-[#F7F7F2] text-[#74796D] hover:text-[#24382C]'
                }`}
              >
                Conciliación Compras AFIP ({conciliacionCompras.length})
              </button>
              <button
                type="button"
                onClick={() => setSubTab('ventas')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  subTab === 'ventas'
                    ? 'bg-[#24382C] text-white'
                    : 'bg-[#F7F7F2] text-[#74796D] hover:text-[#24382C]'
                }`}
              >
                Ventas AFIP &amp; Cash Flow ({ventasPeriodo.length})
              </button>
            </div>

            {subTab === 'compras' ? (
              <div className="flex flex-wrap items-center gap-2">
                {faltantesCompras.length > 0 && (
                  <button
                    type="button"
                    disabled={procesando}
                    onClick={() => incorporarComprasAlSistema(faltantesCompras.map((f) => f.afip))}
                    className="px-3 py-1.5 rounded-xl bg-[#83A653] hover:bg-[#38845A] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <CalendarClock className="w-3.5 h-3.5" />
                    Incorporar {faltantesCompras.length} Faltantes a Compromisos (FN-5.5)
                  </button>
                )}
                {conciliacionCompras.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleLimpiar('compras')}
                    className="p-1.5 rounded-lg text-[#74796D] hover:text-[#C65B50] hover:bg-red-50"
                    title="Limpiar importación AFIP Compras"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {ventasPendientesCashFlow.length > 0 && (
                  <button
                    type="button"
                    disabled={procesando}
                    onClick={() => enviarVentasAlCashFlow(ventasPendientesCashFlow)}
                    className="px-3 py-1.5 rounded-xl bg-[#38845A] hover:bg-[#24382C] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <TrendingUp className="w-3.5 h-3.5" />
                    Actualizar Cash Flow con {ventasPendientesCashFlow.length} Venta(s) (FN-5.6)
                  </button>
                )}
                {ventasPeriodo.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleLimpiar('ventas')}
                    className="p-1.5 rounded-lg text-[#74796D] hover:text-[#C65B50] hover:bg-red-50"
                    title="Limpiar importación AFIP Ventas"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* SUB-SOLAPA COMPRAS: CONCILIACIÓN CONTRA APP */}
          {subTab === 'compras' && (
            <div className="space-y-3">
              {/* Contadores / Filtros rápidos */}
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setFiltroEstadoCompra('TODOS')}
                  className={`px-2.5 py-1 rounded-lg font-bold border ${
                    filtroEstadoCompra === 'TODOS'
                      ? 'bg-[#24382C] text-white border-[#24382C]'
                      : 'bg-[#F7F7F2] text-[#24382C] border-[#DDDCD1]'
                  }`}
                >
                  Todos ({conciliacionCompras.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFiltroEstadoCompra('faltante_en_app')}
                  className={`px-2.5 py-1 rounded-lg font-bold border ${
                    filtroEstadoCompra === 'faltante_en_app'
                      ? 'bg-[#D9A441] text-white border-[#D9A441]'
                      : 'bg-amber-50 text-[#9A6F1F] border-amber-200'
                  }`}
                >
                  Faltantes en Landa360 ({faltantesCompras.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFiltroEstadoCompra('conciliado')}
                  className={`px-2.5 py-1 rounded-lg font-bold border ${
                    filtroEstadoCompra === 'conciliado'
                      ? 'bg-[#38845A] text-white border-[#38845A]'
                      : 'bg-emerald-50 text-[#38845A] border-emerald-200'
                  }`}
                >
                  Conciliados ({conciliadosCompras.length})
                </button>
                {diferenciasCompras.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setFiltroEstadoCompra('diferencia_monto')}
                    className={`px-2.5 py-1 rounded-lg font-bold border ${
                      filtroEstadoCompra === 'diferencia_monto'
                        ? 'bg-[#C65B50] text-white border-[#C65B50]'
                        : 'bg-red-50 text-[#C65B50] border-red-200'
                    }`}
                  >
                    Con diferencia IVA/Total ({diferenciasCompras.length})
                  </button>
                )}
              </div>

              {comprasVisibles.length === 0 ? (
                <p className="text-xs text-[#74796D] text-center py-6">
                  No hay comprobantes AFIP de compras para el filtro seleccionado.
                </p>
              ) : (
                <div className="overflow-x-auto max-h-[340px] border border-[#E9E5D9] rounded-2xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#F7F7F2] text-[#74796D] uppercase text-[10px] font-bold sticky top-0 border-b border-[#DDDCD1]">
                      <tr>
                        <th className="px-3 py-2.5">Fecha</th>
                        <th className="px-3 py-2.5">Comprobante / Proveedor</th>
                        <th className="px-3 py-2.5 text-right">IVA 10.5%</th>
                        <th className="px-3 py-2.5 text-right">IVA 21%</th>
                        <th className="px-3 py-2.5 text-right">IVA 27%</th>
                        <th className="px-3 py-2.5 text-right">Total ARS</th>
                        <th className="px-3 py-2.5 text-center">Conciliación</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E9E5D9]">
                      {comprasVisibles.map(({ afip, estado, diferenciaIvaArs }) => {
                        const sign = afip.esNotaCredito ? -1 : 1;
                        return (
                          <tr key={afip.id} className="hover:bg-[#F7F7F2]/60">
                            <td className="px-3 py-2 font-mono text-[11px] whitespace-nowrap">
                              {afip.fechaEmision}
                            </td>
                            <td className="px-3 py-2">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                    afip.esNotaCredito
                                      ? 'bg-red-50 text-[#C65B50]'
                                      : 'bg-[#E9E5D9] text-[#24382C]'
                                  }`}
                                >
                                  {afip.tipoDescripcion.split(' - ')[1] || afip.tipoDescripcion} {afip.puntoVenta}-{afip.numeroComprobante}
                                </span>
                                {afip.alicuotaInferida && (
                                  <span className="text-[9px] text-[#74796D]" title="Alícuota inferida desde IVA/Neto (XLSX Mis Comprobantes)">
                                    (est.)
                                  </span>
                                )}
                              </div>
                              <span className="font-bold text-[#24382C] block mt-0.5">{afip.razonSocialContraparte}</span>
                              <span className="text-[10px] font-mono text-[#74796D]">CUIT: {afip.cuitContraparte}</span>
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-[11px]">
                              {afip.iva105 ? fmtArs(sign * afip.iva105) : '—'}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-[11px]">
                              {afip.iva21 ? fmtArs(sign * afip.iva21) : '—'}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-[11px]">
                              {afip.iva27 ? fmtArs(sign * afip.iva27) : '—'}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-[#24382C]">
                              {fmtArs(sign * afip.importeTotal)}
                            </td>
                            <td className="px-3 py-2 text-center">
                              {estado === 'conciliado' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#38845A]/15 text-[#38845A] text-[10px] font-bold">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Conciliado
                                </span>
                              ) : estado === 'diferencia_monto' ? (
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-red-50 text-[#C65B50] text-[10px] font-bold"
                                  title={`Diferencia de IVA: ${fmtArs(diferenciaIvaArs)}`}
                                >
                                  <AlertTriangle className="w-3 h-3" />
                                  Dif. IVA {fmtArs(diferenciaIvaArs)}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={procesando}
                                  onClick={() => incorporarComprasAlSistema([afip])}
                                  className="px-2 py-1 rounded-lg bg-amber-100 hover:bg-[#83A653] text-[#9A6F1F] hover:text-white text-[10px] font-bold transition-colors"
                                >
                                  Faltante &bull; Incorporar
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* SUB-SOLAPA VENTAS: CONCILIACIÓN IVA & CASH FLOW */}
          {subTab === 'ventas' && (
            <div className="space-y-3">
              {ventasPeriodo.length === 0 ? (
                <p className="text-xs text-[#74796D] text-center py-6">
                  No hay comprobantes AFIP de ventas importados para este período.
                </p>
              ) : (
                <div className="overflow-x-auto max-h-[340px] border border-[#E9E5D9] rounded-2xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#F7F7F2] text-[#74796D] uppercase text-[10px] font-bold sticky top-0 border-b border-[#DDDCD1]">
                      <tr>
                        <th className="px-3 py-2.5">Emisión / Vto.</th>
                        <th className="px-3 py-2.5">Comprobante / Cliente</th>
                        <th className="px-3 py-2.5 text-right">IVA 10.5%</th>
                        <th className="px-3 py-2.5 text-right">IVA 21%</th>
                        <th className="px-3 py-2.5 text-right">IVA 27%</th>
                        <th className="px-3 py-2.5 text-right">Total ARS</th>
                        <th className="px-3 py-2.5 text-center">Cash Flow (FN-5.6)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E9E5D9]">
                      {ventasPeriodo.map((v) => {
                        const sign = v.esNotaCredito ? -1 : 1;
                        return (
                          <tr key={v.id} className="hover:bg-[#F7F7F2]/60">
                            <td className="px-3 py-2 font-mono text-[11px] whitespace-nowrap">
                              <span className="block font-bold text-[#24382C]">{v.fechaEmision}</span>
                              {v.fechaVencimiento && (
                                <span className="text-[10px] text-[#74796D]">Vto: {v.fechaVencimiento}</span>
                              )}
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                  v.esNotaCredito
                                    ? 'bg-red-50 text-[#C65B50]'
                                    : 'bg-[#E9E5D9] text-[#24382C]'
                                }`}
                              >
                                {v.tipoDescripcion.split(' - ')[1] || v.tipoDescripcion} {v.puntoVenta}-{v.numeroComprobante}
                              </span>
                              <span className="font-bold text-[#24382C] block mt-0.5">{v.razonSocialContraparte}</span>
                              <span className="text-[10px] font-mono text-[#74796D]">CUIT: {v.cuitContraparte}</span>
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-[11px]">
                              {v.iva105 ? fmtArs(sign * v.iva105) : '—'}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-[11px]">
                              {v.iva21 ? fmtArs(sign * v.iva21) : '—'}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-[11px]">
                              {v.iva27 ? fmtArs(sign * v.iva27) : '—'}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-[#38845A]">
                              {fmtArs(sign * v.importeTotal)}
                            </td>
                            <td className="px-3 py-2 text-center">
                              {v.esNotaCredito ? (
                                <span className="text-[10px] font-mono text-[#74796D]">Nota de Crédito</span>
                              ) : v.enviadoACashFlow ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#38845A]/15 text-[#38845A] text-[10px] font-bold">
                                  <CheckCircle2 className="w-3 h-3" />
                                  En Cash Flow
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={procesando}
                                  onClick={() => enviarVentasAlCashFlow([v])}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#38845A]/15 hover:bg-[#38845A] text-[#38845A] hover:text-white text-[10px] font-bold transition-colors"
                                >
                                  <RefreshCw className="w-3 h-3" />
                                  A Cash Flow
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
