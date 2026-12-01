// ==============================================================================
// LANDA360: FN-5.1 & FN-5.3 - TABLERO DE TESORERÍA BIMONETARIA CONSOLIDADA
// Cajas y Bancos ARS/USD, conciliación con extracto y movimientos con TC Inmutable
// ==============================================================================

import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { finanzasService } from '../../services/finanzasService';
import { stockService, TipoCambioResumen } from '../../services/stockService';
import {
  CuentaTesoreria,
  MovimientoTesoreria,
  MonedaFinanciera,
  TipoCuentaTesoreria,
  TIPO_CUENTA_LABELS,
} from '../../types/finanzas';
import {
  Landmark,
  Plus,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Edit3,
  X,
  Lock,
} from 'lucide-react';

interface Props {
  onDataChange?: () => void;
}

export const TesoreriaBimonetariaView: React.FC<Props> = ({ onDataChange }) => {
  const { tenant, user } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [cuentas, setCuentas] = useState<CuentaTesoreria[]>([]);
  const [movimientos, setMovimientos] = useState<MovimientoTesoreria[]>([]);
  const [tc, setTc] = useState<TipoCambioResumen | null>(null);

  const [showCuentaModal, setShowCuentaModal] = useState(false);
  const [editingCuentaId, setEditingCuentaId] = useState<string | null>(null);
  const [formCuenta, setFormCuenta] = useState({
    nombre: '',
    tipo: 'banco_cc' as TipoCuentaTesoreria,
    entidad: '',
    moneda: 'ARS' as MonedaFinanciera,
    cbuAlias: '',
    saldoActual: 0,
    saldoExtractoConciliado: 0,
  });

  const [showMovModal, setShowMovModal] = useState(false);
  const [formMov, setFormMov] = useState({
    cuentaId: '',
    tipo: 'ingreso' as 'ingreso' | 'egreso',
    fecha: new Date().toISOString().split('T')[0],
    concepto: '',
    monto: 0,
    tcOperacionInmutable: 1596,
  });

  const cargar = async () => {
    const [c, m, tipoC] = await Promise.all([
      finanzasService.obtenerCuentas(tenantId),
      finanzasService.obtenerMovimientosCaja(tenantId),
      stockService.obtenerTipoCambioEnVivo(tenantId),
    ]);
    setCuentas(c);
    setMovimientos(m);
    setTc(tipoC);
    setFormMov((prev) => ({
      ...prev,
      cuentaId: prev.cuentaId || c[0]?.id || '',
      tcOperacionInmutable: tipoC.bnaDivisaComprador || tipoC.oficialBna || 1596,
    }));
  };

  useEffect(() => {
    cargar();
  }, [tenantId]);

  const tcRef = tc?.bnaDivisaComprador || tc?.oficialBna || 1596;
  const totalArs = cuentas.filter((c) => c.moneda === 'ARS').reduce((s, c) => s + c.saldoActual, 0);
  const totalUsd = cuentas.filter((c) => c.moneda === 'USD').reduce((s, c) => s + c.saldoActual, 0);
  const consolidadoUsd = Number((totalUsd + totalArs / tcRef).toFixed(2));

  const abrirNuevaCuenta = () => {
    setEditingCuentaId(null);
    setFormCuenta({
      nombre: '',
      tipo: 'banco_cc',
      entidad: 'Banco Galicia',
      moneda: 'ARS',
      cbuAlias: '',
      saldoActual: 0,
      saldoExtractoConciliado: 0,
    });
    setShowCuentaModal(true);
  };

  const abrirEditarCuenta = (c: CuentaTesoreria) => {
    setEditingCuentaId(c.id);
    setFormCuenta({
      nombre: c.nombre,
      tipo: c.tipo,
      entidad: c.entidad,
      moneda: c.moneda,
      cbuAlias: c.cbuAlias || '',
      saldoActual: c.saldoActual,
      saldoExtractoConciliado: c.saldoExtractoConciliado ?? c.saldoActual,
    });
    setShowCuentaModal(true);
  };

  const handleGuardarCuenta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formCuenta.nombre.trim()) return;
    await finanzasService.guardarCuenta(tenantId, {
      ...formCuenta,
      id: editingCuentaId || undefined,
    });
    setShowCuentaModal(false);
    await cargar();
    onDataChange?.();
  };

  const handleEliminarCuenta = async (c: CuentaTesoreria) => {
    if (!window.confirm(`¿Dar de baja la cuenta "${c.nombre}"?`)) return;
    await finanzasService.eliminarCuenta(tenantId, c.id);
    await cargar();
    onDataChange?.();
  };

  const handleRegistrarMov = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formMov.cuentaId || formMov.monto <= 0) return;
    await finanzasService.registrarMovimientoCaja(tenantId, {
      ...formMov,
      usuarioRegistro: user?.nombreCompleto || 'Tesorería',
    });
    setShowMovModal(false);
    setFormMov((prev) => ({ ...prev, concepto: '', monto: 0 }));
    await cargar();
    onDataChange?.();
  };

  return (
    <div className="space-y-6">
      {/* KPIs Posición Neta Bimonetaria Consolidada */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-gradient-to-br from-[#24382C] to-[#1a2b21] text-white p-5 rounded-2xl shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#E9E5D9]/70">
            Disponibilidad Consolidada (USD)
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono mt-1">
            USD {consolidadoUsd.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <span className="text-[11px] font-mono text-[#83A653]">
            TC Ref. BNA Divisas: ${tcRef.toLocaleString('es-AR')} • {cuentas.length} cuentas activas
          </span>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#74796D]">
            Disponibilidad en Pesos (ARS)
          </span>
          <div className="text-2xl font-black font-mono text-[#24382C] mt-1">
            $ {totalArs.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <span className="text-[11px] font-mono text-[#74796D]">
            Equiv. USD {(totalArs / tcRef).toLocaleString('es-AR', { maximumFractionDigits: 0 })}
          </span>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#74796D]">
            Disponibilidad en Dólares (USD)
          </span>
          <div className="text-2xl font-black font-mono text-[#38845A] mt-1">
            USD {totalUsd.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <span className="text-[11px] text-[#74796D]">Bancos USD, Caja Casco y Comitente MEP</span>
        </div>
      </div>

      {/* Acciones */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
        <div className="flex items-center gap-2 text-xs text-[#24382C]">
          <Lock className="w-4 h-4 text-[#83A653]" />
          <span>
            <strong>FN-5.3 Blindaje Cambiario Activo:</strong> cada movimiento fija de forma inmutable el TC oficial del día.
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowMovModal(true)}
            disabled={cuentas.length === 0}
            className="px-4 py-2 rounded-xl bg-[#83A653] hover:bg-[#38845A] disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Registrar Movimiento
          </button>
          <button
            onClick={abrirNuevaCuenta}
            className="px-4 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white text-xs font-bold flex items-center gap-1.5"
          >
            <Landmark className="w-4 h-4" />
            Nueva Cuenta / Caja
          </button>
        </div>
      </div>

      {/* Tarjetas de Cuentas Bancarias y Cajas */}
      {cuentas.length === 0 ? (
        <div className="bg-white p-12 rounded-3xl border border-dashed border-[#DDDCD1] text-center space-y-3">
          <Landmark className="w-12 h-12 text-[#83A653] mx-auto opacity-60" />
          <h3 className="text-base font-bold text-[#24382C]">Sin cuentas bancarias ni cajas configuradas</h3>
          <p className="text-xs text-[#74796D] max-w-md mx-auto">
            Cargá tus cuentas corrientes (Galicia, BBVA, BNA), Caja Efectivo Casco y Cuenta Comitente MEP para consolidar liquidez y emitir Órdenes de Pago.
          </p>
          <button
            onClick={abrirNuevaCuenta}
            className="px-4 py-2 rounded-xl bg-[#24382C] text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Crear Primera Cuenta
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {cuentas.map((c) => {
            const diffConcil =
              c.saldoExtractoConciliado !== undefined
                ? Number((c.saldoActual - c.saldoExtractoConciliado).toFixed(2))
                : 0;
            const conciliada = Math.abs(diffConcil) < 0.01;

            return (
              <div
                key={c.id}
                className="bg-white p-5 rounded-2xl border border-[#DDDCD1] shadow-sm flex flex-col justify-between gap-4 hover:border-[#83A653] transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span
                        className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${
                          c.moneda === 'USD'
                            ? 'bg-[#38845A]/15 text-[#38845A]'
                            : 'bg-[#52849A]/15 text-[#52849A]'
                        }`}
                      >
                        {c.moneda} • {TIPO_CUENTA_LABELS[c.tipo]}
                      </span>
                      <h4 className="text-sm font-black text-[#24382C] mt-1.5">{c.nombre}</h4>
                      <p className="text-[11px] text-[#74796D]">
                        {c.entidad}
                        {c.cbuAlias ? ` • ${c.cbuAlias}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => abrirEditarCuenta(c)}
                        className="p-1.5 rounded-lg bg-[#F7F7F2] hover:bg-[#E9E5D9] text-[#536747]"
                        title="Editar / Conciliar Extracto"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleEliminarCuenta(c)}
                        className="p-1.5 rounded-lg bg-[#C65B50]/10 hover:bg-[#C65B50] text-[#C65B50] hover:text-white"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-[#F7F7F2] border border-[#E9E5D9]">
                    <span className="text-[10px] text-[#74796D] block uppercase font-bold">Saldo Disponible</span>
                    <div className="text-xl font-black font-mono text-[#24382C]">
                      {c.moneda === 'USD' ? 'USD ' : '$ '}
                      {c.saldoActual.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                  </div>

                  {/* Estado de Conciliación Bancaria */}
                  <div
                    className={`flex items-center justify-between text-[11px] px-2.5 py-1.5 rounded-lg border ${
                      conciliada
                        ? 'bg-[#38845A]/10 border-[#38845A]/25 text-[#38845A]'
                        : 'bg-[#D9A441]/15 border-[#D9A441]/30 text-[#9A6F1F]'
                    }`}
                  >
                    <span className="flex items-center gap-1 font-bold">
                      {conciliada ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                      {conciliada ? 'Conciliada c/ extracto' : `Diferencia: ${diffConcil > 0 ? '+' : ''}${diffConcil}`}
                    </span>
                    <span className="font-mono text-[10px]">{c.fechaUltimaConciliacion || '—'}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Libro de Movimientos de Caja / Banco con TC Inmutable */}
      <div className="bg-white rounded-2xl border border-[#DDDCD1] shadow-sm overflow-hidden">
        <div className="p-4 border-b border-[#E9E5D9] flex items-center justify-between">
          <h3 className="text-sm font-black text-[#24382C]">
            Movimientos de Tesorería con TC Inmutable ({movimientos.length})
          </h3>
          <span className="text-[11px] text-[#74796D]">Equivalente USD congelado al día de operación (FN-5.3)</span>
        </div>

        {movimientos.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#74796D]">
            Aún no hay movimientos registrados en caja o bancos.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#F7F7F2] text-[#74796D] uppercase text-[10px] font-bold border-b border-[#DDDCD1]">
                <tr>
                  <th className="px-4 py-3">Fecha</th>
                  <th className="px-4 py-3">Cuenta</th>
                  <th className="px-4 py-3">Concepto</th>
                  <th className="px-4 py-3 text-right">Monto Original</th>
                  <th className="px-4 py-3 text-center">TC Fijado</th>
                  <th className="px-4 py-3 text-right">USD Inmutable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9E5D9]">
                {movimientos.map((m) => (
                  <tr key={m.id} className="hover:bg-[#F7F7F2]/60">
                    <td className="px-4 py-3 font-mono text-[#74796D]">{m.fecha}</td>
                    <td className="px-4 py-3 font-bold text-[#24382C]">{m.cuentaNombre || 'Cuenta'}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#343B2D]">
                        {m.tipo === 'ingreso' ? (
                          <ArrowDownLeft className="w-3.5 h-3.5 text-[#38845A]" />
                        ) : (
                          <ArrowUpRight className="w-3.5 h-3.5 text-[#C65B50]" />
                        )}
                        {m.concepto}
                      </span>
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-bold ${
                        m.tipo === 'ingreso' ? 'text-[#38845A]' : 'text-[#C65B50]'
                      }`}
                    >
                      {m.tipo === 'ingreso' ? '+' : '-'}
                      {m.moneda === 'USD' ? 'USD ' : '$ '}
                      {m.monto.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-4 py-3 text-center font-mono text-[11px] text-[#74796D]">
                      ${m.tcOperacionInmutable.toLocaleString('es-AR')}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-black text-[#24382C]">
                      USD {m.montoUsdInmutable.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Alta/Edición Cuenta */}
      {showCuentaModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#DDDCD1] shadow-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E9E5D9] pb-3">
              <h3 className="text-base font-black text-[#24382C]">
                {editingCuentaId ? 'Editar / Conciliar Cuenta' : 'Nueva Cuenta Bancaria o Caja (FN-5.1)'}
              </h3>
              <button onClick={() => setShowCuentaModal(false)} className="p-1 rounded-lg hover:bg-[#F7F7F2]">
                <X className="w-4 h-4 text-[#74796D]" />
              </button>
            </div>
            <form onSubmit={handleGuardarCuenta} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Nombre de Cuenta *</label>
                  <input
                    required
                    value={formCuenta.nombre}
                    onChange={(e) => setFormCuenta({ ...formCuenta, nombre: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                    placeholder="Banco Galicia CC ARS"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Entidad / Banco *</label>
                  <input
                    required
                    value={formCuenta.entidad}
                    onChange={(e) => setFormCuenta({ ...formCuenta, entidad: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                    placeholder="Banco Galicia / Casco"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Tipo</label>
                  <select
                    value={formCuenta.tipo}
                    onChange={(e) => setFormCuenta({ ...formCuenta, tipo: e.target.value as TipoCuentaTesoreria })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  >
                    {Object.entries(TIPO_CUENTA_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Moneda</label>
                  <select
                    value={formCuenta.moneda}
                    onChange={(e) => setFormCuenta({ ...formCuenta, moneda: e.target.value as MonedaFinanciera })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-bold"
                  >
                    <option value="ARS">ARS (Pesos Argentinos)</option>
                    <option value="USD">USD (Dólares)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Saldo Actual</label>
                  <input
                    type="number"
                    step="0.01"
                    value={formCuenta.saldoActual}
                    onChange={(e) => setFormCuenta({ ...formCuenta, saldoActual: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Saldo Extracto Bancario (Conciliación)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={formCuenta.saldoExtractoConciliado}
                    onChange={(e) =>
                      setFormCuenta({ ...formCuenta, saldoExtractoConciliado: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-[#24382C] mb-1">CBU / Alias (Opcional)</label>
                <input
                  value={formCuenta.cbuAlias}
                  onChange={(e) => setFormCuenta({ ...formCuenta, cbuAlias: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  placeholder="CAMPO.LANDA.GALICIA"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCuentaModal(false)}
                  className="px-4 py-2 rounded-xl border border-[#DDDCD1] text-[#74796D] font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white font-bold"
                >
                  Guardar Cuenta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Movimiento de Caja */}
      {showMovModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#DDDCD1] shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E9E5D9] pb-3">
              <h3 className="text-base font-black text-[#24382C]">Registrar Movimiento de Caja / Banco</h3>
              <button onClick={() => setShowMovModal(false)} className="p-1 rounded-lg hover:bg-[#F7F7F2]">
                <X className="w-4 h-4 text-[#74796D]" />
              </button>
            </div>
            <form onSubmit={handleRegistrarMov} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-[#24382C] mb-1">Cuenta *</label>
                <select
                  required
                  value={formMov.cuentaId}
                  onChange={(e) => setFormMov({ ...formMov, cuentaId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-semibold"
                >
                  {cuentas.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre} ({c.moneda})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Tipo</label>
                  <select
                    value={formMov.tipo}
                    onChange={(e) => setFormMov({ ...formMov, tipo: e.target.value as 'ingreso' | 'egreso' })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  >
                    <option value="ingreso">▲ Ingreso / Cobro</option>
                    <option value="egreso">▼ Egreso / Pago</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Fecha</label>
                  <input
                    type="date"
                    required
                    value={formMov.fecha}
                    onChange={(e) => setFormMov({ ...formMov, fecha: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-[#24382C] mb-1">Concepto *</label>
                <input
                  required
                  value={formMov.concepto}
                  onChange={(e) => setFormMov({ ...formMov, concepto: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  placeholder="Liquidación venta soja / Pago anticipo contratista"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Monto *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={formMov.monto}
                    onChange={(e) => setFormMov({ ...formMov, monto: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">TC Oficial Inmutable (FN-5.3)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="1"
                    required
                    value={formMov.tcOperacionInmutable}
                    onChange={(e) =>
                      setFormMov({ ...formMov, tcOperacionInmutable: parseFloat(e.target.value) || 1596 })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowMovModal(false)}
                  className="px-4 py-2 rounded-xl border border-[#DDDCD1] text-[#74796D] font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white font-bold"
                >
                  Confirmar Movimiento
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
