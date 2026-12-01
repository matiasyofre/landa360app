// ==============================================================================
// LANDA360: FN-5.6 - PROYECCIÓN DE FLUJO DE FONDOS (CASH FLOW A n DÍAS)
// Algoritmo: Posicion_Neta(t) = Saldo_Disponible + Cobranzas_Futuras(t) - Pagos_Comprometidos(t)
// Alerta preventiva de déficit financiero cuando la curva cae bajo cero.
// ==============================================================================

import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { finanzasService, calcularProyeccionCashFlow } from '../../services/finanzasService';
import { stockService } from '../../services/stockService';
import {
  CuentaTesoreria,
  ComprobanteFinanciero,
  ChequeCartera,
  CobranzaProyectada,
  MonedaFinanciera,
} from '../../types/finanzas';
import { TrendingUp, AlertOctagon, Plus, CheckCircle2, X } from 'lucide-react';

interface Props {
  onDataChange?: () => void;
}

export const CashFlowProyectadoView: React.FC<Props> = ({ onDataChange }) => {
  const { tenant } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [horizonte, setHorizonte] = useState<15 | 30 | 60 | 90>(30);
  const [cuentas, setCuentas] = useState<CuentaTesoreria[]>([]);
  const [comprobantes, setComprobantes] = useState<ComprobanteFinanciero[]>([]);
  const [cheques, setCheques] = useState<ChequeCartera[]>([]);
  const [cobranzas, setCobranzas] = useState<CobranzaProyectada[]>([]);
  const [tcActual, setTcActual] = useState(1596);

  const [showCobModal, setShowCobModal] = useState(false);
  const [formCob, setFormCob] = useState({
    fechaCobroEstimada: new Date(Date.now() + 10 * 86400000).toISOString().split('T')[0],
    clienteComprador: '',
    concepto: '',
    origen: 'venta_granos' as CobranzaProyectada['origen'],
    moneda: 'USD' as MonedaFinanciera,
    monto: 0,
  });

  const cargar = async () => {
    const [ctas, comps, chs, cobs, tc] = await Promise.all([
      finanzasService.obtenerCuentas(tenantId),
      finanzasService.obtenerComprobantes(tenantId),
      finanzasService.obtenerCheques(tenantId),
      finanzasService.obtenerCobranzas(tenantId),
      stockService.obtenerTipoCambioEnVivo(tenantId),
    ]);
    setCuentas(ctas);
    setComprobantes(comps);
    setCheques(chs);
    setCobranzas(cobs);
    setTcActual(tc.bnaDivisaComprador || tc.oficialBna || 1596);
  };

  useEffect(() => {
    cargar();
  }, [tenantId]);

  const proy = calcularProyeccionCashFlow(cuentas, comprobantes, cheques, cobranzas, horizonte, tcActual);

  const handleGuardarCobranza = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formCob.clienteComprador.trim() || formCob.monto <= 0) return;
    await finanzasService.guardarCobranza(tenantId, {
      ...formCob,
      tcEstimado: tcActual,
      estado: 'pendiente',
    });
    setShowCobModal(false);
    setFormCob((prev) => ({ ...prev, clienteComprador: '', concepto: '', monto: 0 }));
    await cargar();
    onDataChange?.();
  };

  // Coordenadas SVG para curva de liquidez
  const svgW = 800;
  const svgH = 220;
  const padX = 45;
  const padY = 20;
  const vals = proy.puntos.map((p) => p.posicionNetaUsd);
  const minVal = Math.min(0, ...vals);
  const maxVal = Math.max(100, ...vals);
  const span = Math.max(1, maxVal - minVal);

  const toX = (idx: number) =>
    padX + (idx / Math.max(1, proy.puntos.length - 1)) * (svgW - padX * 2);
  const toY = (v: number) =>
    padY + (1 - (v - minVal) / span) * (svgH - padY * 2);

  const zeroY = toY(0);
  const pathLine = proy.puntos
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.posicionNetaUsd).toFixed(1)}`)
    .join(' ');

  const diasConEventos = proy.puntos.filter((p) => p.eventos.length > 0);

  return (
    <div className="space-y-6">
      {/* Alerta Preventiva de Déficit Financiero (Criterio QA FN-5.6) */}
      {proy.primerDiaDeficit ? (
        <div className="p-4 rounded-2xl bg-[#C65B50]/10 border-2 border-[#C65B50] flex items-start gap-3">
          <AlertOctagon className="w-6 h-6 text-[#C65B50] shrink-0 mt-0.5" />
          <div className="text-xs">
            <h4 className="font-black text-[#C65B50] text-sm">
              ALERTA DE DÉFICIT FINANCIERO PREVENTIVO ({proy.primerDiaDeficit.fecha})
            </h4>
            <p className="text-[#24382C] mt-0.5">
              La posición neta proyectada cae por debajo de cero el día{' '}
              <strong className="font-mono">{proy.primerDiaDeficit.etiqueta}</strong> alcanzando un piso de{' '}
              <strong className="font-mono text-[#C65B50]">
                USD {proy.posicionMinimaUsd.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
              </strong>
              . Evaluá liquidar cereal en silobolsas (M4) o reprogramar vencimientos.
            </p>
          </div>
        </div>
      ) : (
        <div className="p-4 rounded-2xl bg-[#38845A]/10 border border-[#38845A]/30 flex items-center gap-3 text-xs text-[#24382C]">
          <CheckCircle2 className="w-5 h-5 text-[#38845A] shrink-0" />
          <span>
            <strong>Semáforo de Liquidez Saludable:</strong> sin déficit proyectado en los próximos{' '}
            <strong>{horizonte} días</strong> (mínimo proyectado: USD {proy.posicionMinimaUsd.toLocaleString('es-AR')}).
          </span>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[10px] font-bold uppercase text-[#74796D]">Saldo Líquido Hoy</span>
          <div className="text-xl font-black font-mono text-[#24382C] mt-1">
            USD {proy.saldoInicialUsd.toLocaleString('es-AR', { maximumFractionDigits: 0 })}
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[10px] font-bold uppercase text-[#74796D]">Cobranzas Proyectadas</span>
          <div className="text-xl font-black font-mono text-[#38845A] mt-1">
            +USD {proy.totalIngresosProyectadosUsd.toLocaleString('es-AR', { maximumFractionDigits: 0 })}
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[10px] font-bold uppercase text-[#74796D]">Pagos Comprometidos</span>
          <div className="text-xl font-black font-mono text-[#C65B50] mt-1">
            -USD {proy.totalEgresosProyectadosUsd.toLocaleString('es-AR', { maximumFractionDigits: 0 })}
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[10px] font-bold uppercase text-[#74796D]">Posición Final ({horizonte}d)</span>
          <div
            className={`text-xl font-black font-mono mt-1 ${
              proy.posicionFinalUsd < 0 ? 'text-[#C65B50]' : 'text-[#38845A]'
            }`}
          >
            USD {proy.posicionFinalUsd.toLocaleString('es-AR', { maximumFractionDigits: 0 })}
          </div>
        </div>
      </div>

      {/* Curva de Liquidez SVG */}
      <div className="bg-white p-5 rounded-2xl border border-[#DDDCD1] shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-[#83A653]" />
            <div>
              <h3 className="text-sm font-black text-[#24382C]">Curva de Liquidez Acumulada (USD)</h3>
              <p className="text-[11px] text-[#74796D] font-mono">
                Posicion_Neta(t) = Saldo_Disponible + Cobranzas_Futuras(t) - Pagos_Comprometidos(t)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex bg-[#F7F7F2] p-1 rounded-xl border border-[#DDDCD1] text-xs font-bold">
              {([15, 30, 60, 90] as const).map((h) => (
                <button
                  key={h}
                  onClick={() => setHorizonte(h)}
                  className={`px-3 py-1 rounded-lg ${
                    horizonte === h ? 'bg-[#24382C] text-white' : 'text-[#74796D]'
                  }`}
                >
                  {h} días
                </button>
              ))}
            </div>
            <button
              onClick={() => setShowCobModal(true)}
              className="px-3.5 py-2 rounded-xl bg-[#83A653] hover:bg-[#38845A] text-white text-xs font-bold flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Cobranza Pactada
            </button>
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full min-w-[520px] h-56">
            {/* Línea de Cero (Umbral Déficit) */}
            <line
              x1={padX}
              y1={zeroY}
              x2={svgW - padX}
              y2={zeroY}
              stroke="#C65B50"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            />
            <text x={8} y={zeroY + 4} fontSize="10" fill="#C65B50" fontWeight="bold">
              USD 0
            </text>

            {/* Curva principal */}
            <path
              d={pathLine}
              fill="none"
              stroke={proy.primerDiaDeficit ? '#C65B50' : '#38845A'}
              strokeWidth="3"
              strokeLinejoin="round"
            />

            {/* Puntos con eventos */}
            {proy.puntos.map((p, idx) =>
              p.eventos.length > 0 || idx === 0 || idx === proy.puntos.length - 1 ? (
                <g key={p.fecha}>
                  <circle
                    cx={toX(idx)}
                    cy={toY(p.posicionNetaUsd)}
                    r={p.eventos.length > 0 ? 5 : 3.5}
                    fill={p.enDeficit ? '#C65B50' : '#24382C'}
                  />
                  <text
                    x={toX(idx)}
                    y={svgH - 4}
                    textAnchor="middle"
                    fontSize="9"
                    fill="#74796D"
                  >
                    {p.etiqueta}
                  </text>
                </g>
              ) : null
            )}
          </svg>
        </div>
      </div>

      {/* Desglose de Eventos Proyectados */}
      <div className="bg-white rounded-2xl border border-[#DDDCD1] shadow-sm overflow-hidden">
        <div className="p-4 border-b border-[#E9E5D9]">
          <h3 className="text-sm font-black text-[#24382C]">
            Flujo de Eventos en el Horizonte ({diasConEventos.length} días con movimiento)
          </h3>
        </div>
        {diasConEventos.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#74796D]">
            Sin cobranzas, facturas o cheques con vencimiento dentro de los próximos {horizonte} días.
          </div>
        ) : (
          <div className="divide-y divide-[#E9E5D9] text-xs">
            {diasConEventos.map((dia) => (
              <div key={dia.fecha} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-bold text-[#24382C]">{dia.fecha}</span>
                  <ul className="mt-1 space-y-0.5 text-[11px] text-[#343B2D]">
                    {dia.eventos.map((ev, i) => (
                      <li key={i}>
                        <span className={ev.montoUsd >= 0 ? 'text-[#38845A] font-bold' : 'text-[#C65B50] font-bold'}>
                          {ev.montoUsd >= 0 ? '+' : ''}USD {ev.montoUsd.toLocaleString('es-AR')}
                        </span>{' '}
                        — {ev.detalle}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="text-right font-mono">
                  <span className="text-[10px] text-[#74796D] block">Saldo Proyectado</span>
                  <span className={`font-black ${dia.enDeficit ? 'text-[#C65B50]' : 'text-[#24382C]'}`}>
                    USD {dia.posicionNetaUsd.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal Cobranza Pactada */}
      {showCobModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#DDDCD1] shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E9E5D9] pb-3">
              <h3 className="text-base font-black text-[#24382C]">Cargar Cobranza Futura Pactada</h3>
              <button onClick={() => setShowCobModal(false)} className="p-1 rounded-lg hover:bg-[#F7F7F2]">
                <X className="w-4 h-4 text-[#74796D]" />
              </button>
            </div>
            <form onSubmit={handleGuardarCobranza} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-[#24382C] mb-1">Comprador / Acopio / Consignatario *</label>
                <input
                  required
                  value={formCob.clienteComprador}
                  onChange={(e) => setFormCob({ ...formCob, clienteComprador: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  placeholder="Ej: Acopio Rosario / Consignataria"
                />
              </div>
              <div>
                <label className="block font-bold text-[#24382C] mb-1">Concepto *</label>
                <input
                  required
                  value={formCob.concepto}
                  onChange={(e) => setFormCob({ ...formCob, concepto: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  placeholder="Liquidación 120 tn Soja / Venta Novillos"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Fecha Cobro Estimada *</label>
                  <input
                    type="date"
                    required
                    value={formCob.fechaCobroEstimada}
                    onChange={(e) => setFormCob({ ...formCob, fechaCobroEstimada: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Moneda</label>
                  <select
                    value={formCob.moneda}
                    onChange={(e) => setFormCob({ ...formCob, moneda: e.target.value as MonedaFinanciera })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-bold"
                  >
                    <option value="USD">USD</option>
                    <option value="ARS">ARS</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold text-[#24382C] mb-1">Monto Esperado *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={formCob.monto}
                  onChange={(e) => setFormCob({ ...formCob, monto: parseFloat(e.target.value) || 0 })}
                  className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono font-bold"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCobModal(false)}
                  className="px-4 py-2 rounded-xl border border-[#DDDCD1] text-[#74796D] font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white font-bold"
                >
                  Agregar al Cash Flow
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
