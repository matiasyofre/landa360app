// ==============================================================================
// LANDA360: FN-5.5 - CALENDARIO DE VENCIMIENTOS Y CUENTAS POR PAGAR
// Alerta NARANJA automática a <= 4 días hábiles + emisión de Orden de Pago
// ==============================================================================

import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { finanzasService, calcularDiasHabilesHasta } from '../../services/finanzasService';
import { stockService } from '../../services/stockService';
import { ComprobanteFinanciero, ChequeCartera, CuentaTesoreria } from '../../types/finanzas';
import { CalendarClock, CheckCircle2, AlertTriangle, Wallet, X } from 'lucide-react';

interface Props {
  onDataChange?: () => void;
}

export const VencimientosPagosView: React.FC<Props> = ({ onDataChange }) => {
  const { tenant, user } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [comprobantes, setComprobantes] = useState<ComprobanteFinanciero[]>([]);
  const [cheques, setCheques] = useState<ChequeCartera[]>([]);
  const [cuentas, setCuentas] = useState<CuentaTesoreria[]>([]);
  const [tcActual, setTcActual] = useState(1596);

  const [pagarComp, setPagarComp] = useState<ComprobanteFinanciero | null>(null);
  const [cuentaPagoId, setCuentaPagoId] = useState('');
  const [fechaPago, setFechaPago] = useState(new Date().toISOString().split('T')[0]);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  const cargar = async () => {
    const [comps, chs, ctas, tc] = await Promise.all([
      finanzasService.obtenerComprobantes(tenantId),
      finanzasService.obtenerCheques(tenantId),
      finanzasService.obtenerCuentas(tenantId),
      stockService.obtenerTipoCambioEnVivo(tenantId),
    ]);
    setComprobantes(comps);
    setCheques(chs);
    setCuentas(ctas);
    setTcActual(tc.bnaDivisaComprador || tc.oficialBna || 1596);
    if (!cuentaPagoId && ctas.length > 0) setCuentaPagoId(ctas[0].id);
  };

  useEffect(() => {
    cargar();
  }, [tenantId]);

  const facturasPendientes = comprobantes.filter(
    (c) => c.estadoPago === 'pendiente' || c.estadoPago === 'pagado_parcial'
  );
  const chequesPropiosPendientes = cheques.filter(
    (c) => c.tipoCartera === 'propio_emitido' && c.estado === 'emitido_pendiente'
  );

  // Consolidado cronológico de obligaciones
  const agenda = [
    ...facturasPendientes.map((f) => ({
      id: f.id,
      origen: 'factura' as const,
      fechaVencimiento: f.fechaVencimiento,
      diasHabiles: calcularDiasHabilesHasta(f.fechaVencimiento),
      titulo: `${f.tipoComprobante} ${f.puntoVenta}-${f.numeroComprobante}`,
      contraparte: f.proveedorRazonSocial,
      moneda: f.moneda,
      montoPendiente: Math.max(0, f.totalOriginal - f.montoPagado),
      montoUsd: f.montoUsdInmutable,
      rawFactura: f,
    })),
    ...chequesPropiosPendientes.map((ch) => ({
      id: ch.id,
      origen: 'cheque' as const,
      fechaVencimiento: ch.fechaVencimiento,
      diasHabiles: calcularDiasHabilesHasta(ch.fechaVencimiento),
      titulo: `${ch.formato === 'echeq' ? 'e-Cheq' : 'Cheque'} #${ch.numeroCheque} (${ch.bancoLibrador})`,
      contraparte: ch.libradorBeneficiario,
      moneda: ch.moneda,
      montoPendiente: ch.importe,
      montoUsd: ch.importeUsdInmutable,
      rawFactura: null,
    })),
  ].sort((a, b) => a.fechaVencimiento.localeCompare(b.fechaVencimiento));

  const urgentes4Dias = agenda.filter((i) => i.diasHabiles >= 0 && i.diasHabiles <= 4);
  const vencidas = agenda.filter((i) => i.diasHabiles < 0);

  const handleEmitirOrdenPago = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pagarComp || !cuentaPagoId) return;
    const res = await finanzasService.emitirOrdenPago(tenantId, {
      comprobanteId: pagarComp.id,
      cuentaId: cuentaPagoId,
      fechaPago,
      tcOperacionInmutable: tcActual,
      usuarioRegistro: user?.nombreCompleto || 'Administrador',
    });
    setOkMsg(`Orden de Pago ${res.ordenPagoNro} emitida y descontada de tesorería.`);
    setPagarComp(null);
    await cargar();
    onDataChange?.();
  };

  return (
    <div className="space-y-6">
      {okMsg && (
        <div className="p-3.5 rounded-2xl bg-[#38845A]/15 border border-[#38845A]/30 text-xs text-[#24382C] font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#38845A]" />
          <span>{okMsg}</span>
        </div>
      )}

      {/* Resumen de Alertas */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[11px] font-bold uppercase text-[#74796D]">Obligaciones Vencidas</span>
          <div className={`text-2xl font-black font-mono mt-1 ${vencidas.length > 0 ? 'text-[#C65B50]' : 'text-[#38845A]'}`}>
            {vencidas.length}
          </div>
          <span className="text-xs text-[#74796D]">Requieren regularización inmediata</span>
        </div>
        <div className="bg-orange-50 p-4 rounded-2xl border-2 border-orange-400 shadow-sm">
          <span className="text-[11px] font-bold uppercase text-orange-800">Próximos 4 Días Hábiles (FN-5.5)</span>
          <div className="text-2xl font-black font-mono text-orange-600 mt-1">{urgentes4Dias.length}</div>
          <span className="text-xs text-orange-700">Alerta naranja preventiva de vencimiento</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[11px] font-bold uppercase text-[#74796D]">Total Compromisos Pendientes</span>
          <div className="text-2xl font-black font-mono text-[#24382C] mt-1">
            USD {agenda.reduce((s, a) => s + a.montoUsd, 0).toLocaleString('es-AR', { maximumFractionDigits: 0 })}
          </div>
          <span className="text-xs text-[#74796D]">{agenda.length} vencimientos en agenda</span>
        </div>
      </div>

      {/* Lista Cronológica Priorizada */}
      {agenda.length === 0 ? (
        <div className="bg-white p-12 rounded-3xl border border-dashed border-[#DDDCD1] text-center space-y-2">
          <CheckCircle2 className="w-10 h-10 text-[#38845A] mx-auto opacity-70" />
          <h4 className="text-sm font-bold text-[#24382C]">Sin cuentas por pagar pendientes</h4>
          <p className="text-xs text-[#74796D]">Todas las facturas y cheques emitidos están al día.</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {agenda.map((item) => {
            const esVencida = item.diasHabiles < 0;
            const esAlertaNaranja = item.diasHabiles >= 0 && item.diasHabiles <= 4;

            const cardCls = esVencida
              ? 'bg-[#C65B50]/8 border-2 border-[#C65B50]'
              : esAlertaNaranja
                ? 'bg-orange-50 border-2 border-orange-400'
                : 'bg-white border border-[#DDDCD1]';

            return (
              <div
                key={`${item.origen}-${item.id}`}
                className={`${cardCls} p-4 rounded-2xl shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`p-2 rounded-xl shrink-0 ${
                      esVencida
                        ? 'bg-[#C65B50] text-white'
                        : esAlertaNaranja
                          ? 'bg-orange-500 text-white'
                          : 'bg-[#F7F7F2] text-[#536747]'
                    }`}
                  >
                    {esVencida || esAlertaNaranja ? (
                      <AlertTriangle className="w-4 h-4" />
                    ) : (
                      <CalendarClock className="w-4 h-4" />
                    )}
                  </div>
                  <div className="text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-[#24382C]">{item.fechaVencimiento}</span>
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                          esVencida
                            ? 'bg-[#C65B50] text-white'
                            : esAlertaNaranja
                              ? 'bg-orange-500 text-white'
                              : 'bg-[#E9E5D9] text-[#536747]'
                        }`}
                      >
                        {esVencida
                          ? `VENCIDA (${Math.abs(item.diasHabiles)} días hábiles)`
                          : item.diasHabiles === 0
                            ? 'VENCE HOY'
                            : `En ${item.diasHabiles} días hábiles`}
                      </span>
                      <span className="text-[10px] uppercase font-mono text-[#74796D]">{item.origen}</span>
                    </div>
                    <h4 className="font-black text-[#24382C] text-sm mt-1">{item.contraparte}</h4>
                    <p className="text-[#74796D]">{item.titulo}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4">
                  <div className="text-right font-mono">
                    <span className="text-sm font-black text-[#24382C] block">
                      {item.moneda === 'USD' ? 'USD ' : '$ '}
                      {item.montoPendiente.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                    </span>
                    <span className="text-[10px] text-[#74796D]">
                      Equiv. USD {item.montoUsd.toLocaleString('es-AR')}
                    </span>
                  </div>

                  {item.rawFactura && (
                    <button
                      onClick={() => setPagarComp(item.rawFactura)}
                      className="px-3.5 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Wallet className="w-3.5 h-3.5" />
                      Emitir Orden de Pago
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Emitir Orden de Pago */}
      {pagarComp && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#DDDCD1] shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E9E5D9] pb-3">
              <div>
                <h3 className="text-base font-black text-[#24382C]">Emitir Orden de Pago</h3>
                <p className="text-xs text-[#74796D]">
                  {pagarComp.proveedorRazonSocial} • {pagarComp.puntoVenta}-{pagarComp.numeroComprobante}
                </p>
              </div>
              <button onClick={() => setPagarComp(null)} className="p-1 rounded-lg hover:bg-[#F7F7F2]">
                <X className="w-4 h-4 text-[#74796D]" />
              </button>
            </div>
            <form onSubmit={handleEmitirOrdenPago} className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-[#F7F7F2] border border-[#E9E5D9] font-mono">
                <span className="text-[10px] text-[#74796D] block">Importe a Cancelar</span>
                <span className="text-lg font-black text-[#24382C]">
                  {pagarComp.moneda === 'USD' ? 'USD ' : '$ '}
                  {(pagarComp.totalOriginal - pagarComp.montoPagado).toLocaleString('es-AR', {
                    minimumFractionDigits: 2,
                  })}
                </span>
              </div>
              <div>
                <label className="block font-bold text-[#24382C] mb-1">Cuenta Bancaria / Caja Pagadora *</label>
                {cuentas.length === 0 ? (
                  <p className="text-[#C65B50] font-semibold">
                    Primero creá una cuenta bancaria o caja en FN-5.1 Tesorería.
                  </p>
                ) : (
                  <select
                    required
                    value={cuentaPagoId}
                    onChange={(e) => setCuentaPagoId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-semibold"
                  >
                    {cuentas.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre} ({c.moneda} • Saldo {c.saldoActual.toLocaleString('es-AR')})
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div>
                <label className="block font-bold text-[#24382C] mb-1">Fecha de Pago</label>
                <input
                  type="date"
                  required
                  value={fechaPago}
                  onChange={(e) => setFechaPago(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPagarComp(null)}
                  className="px-4 py-2 rounded-xl border border-[#DDDCD1] text-[#74796D] font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={cuentas.length === 0}
                  className="px-5 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] disabled:opacity-40 text-white font-bold"
                >
                  Confirmar Pago
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
