// ==============================================================================
// LANDA360: FN-5.4 - CARTERA DE CHEQUES FÍSICOS Y E-CHEQS DIFERIDOS
// Cheques propios emitidos y de terceros recibidos con semáforo semanal de clearing
// ==============================================================================

import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { finanzasService, calcularDiasHabilesHasta } from '../../services/finanzasService';
import { stockService } from '../../services/stockService';
import {
  ChequeCartera,
  TipoCarteraCheque,
  FormatoCheque,
  EstadoCheque,
  MonedaFinanciera,
} from '../../types/finanzas';
import { CreditCard, Plus, AlertTriangle, Calendar, X } from 'lucide-react';

interface Props {
  onDataChange?: () => void;
}

export const CarteraChequesView: React.FC<Props> = ({ onDataChange }) => {
  const { tenant } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [cheques, setCheques] = useState<ChequeCartera[]>([]);
  const [filtro, setFiltro] = useState<'TODOS' | TipoCarteraCheque>('TODOS');
  const [showModal, setShowModal] = useState(false);

  const [form, setForm] = useState({
    tipoCartera: 'propio_emitido' as TipoCarteraCheque,
    formato: 'echeq' as FormatoCheque,
    numeroCheque: '',
    bancoLibrador: 'Banco Galicia',
    libradorBeneficiario: '',
    cuitRelacionado: '',
    moneda: 'ARS' as MonedaFinanciera,
    importe: 0,
    tcInmutable: 1596,
    fechaEmision: new Date().toISOString().split('T')[0],
    fechaVencimiento: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
    observaciones: '',
  });

  const cargar = async () => {
    const [ch, tc] = await Promise.all([
      finanzasService.obtenerCheques(tenantId),
      stockService.obtenerTipoCambioEnVivo(tenantId),
    ]);
    setCheques(ch);
    setForm((prev) => ({ ...prev, tcInmutable: tc.bnaDivisaComprador || tc.oficialBna || 1596 }));
  };

  useEffect(() => {
    cargar();
  }, [tenantId]);

  const handleGuardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.numeroCheque.trim() || form.importe <= 0) return;
    await finanzasService.guardarCheque(tenantId, {
      ...form,
      estado: form.tipoCartera === 'propio_emitido' ? 'emitido_pendiente' : 'en_cartera',
    });
    setShowModal(false);
    setForm((prev) => ({ ...prev, numeroCheque: '', libradorBeneficiario: '', importe: 0 }));
    await cargar();
    onDataChange?.();
  };

  const handleEstado = async (id: string, estado: EstadoCheque) => {
    const next = await finanzasService.actualizarEstadoCheque(tenantId, id, estado);
    setCheques(next);
    onDataChange?.();
  };

  const chequesSemanaPropios = cheques.filter((c) => {
    if (c.tipoCartera !== 'propio_emitido' || c.estado !== 'emitido_pendiente') return false;
    const dh = calcularDiasHabilesHasta(c.fechaVencimiento);
    return dh <= 5;
  });

  const totalPropiosPendArs = cheques
    .filter((c) => c.tipoCartera === 'propio_emitido' && c.estado === 'emitido_pendiente' && c.moneda === 'ARS')
    .reduce((s, c) => s + c.importe, 0);

  const totalTercerosCarteraArs = cheques
    .filter((c) => c.tipoCartera === 'tercero_recibido' && (c.estado === 'en_cartera' || c.estado === 'depositado') && c.moneda === 'ARS')
    .reduce((s, c) => s + c.importe, 0);

  const filtrados = cheques.filter((c) => filtro === 'TODOS' || c.tipoCartera === filtro);

  return (
    <div className="space-y-6">
      {/* Alerta Semanal de Fondeo de Cheques (Criterio QA FN-5.4) */}
      {chequesSemanaPropios.length > 0 && (
        <div className="p-4 rounded-2xl bg-[#D9A441]/15 border-2 border-[#D9A441] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#9A6F1F] shrink-0 mt-0.5" />
            <div className="text-xs">
              <h4 className="font-black text-[#24382C]">
                Atención Fondeo Bancario: {chequesSemanaPropios.length} cheque(s) propio(s) vencen esta semana
              </h4>
              <p className="text-[#343B2D] mt-0.5">
                Verificá saldo suficiente en cuenta corriente para cubrir débitos por{' '}
                <strong className="font-mono">
                  $ {chequesSemanaPropios.reduce((s, c) => s + c.importe, 0).toLocaleString('es-AR')}
                </strong>
                .
              </p>
            </div>
          </div>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[11px] font-bold uppercase text-[#74796D]">Cheques Propios a Debitar</span>
          <div className="text-2xl font-black font-mono text-[#C65B50] mt-1">
            $ {totalPropiosPendArs.toLocaleString('es-AR')}
          </div>
          <span className="text-xs text-[#74796D]">Emitidos diferidos pendientes de clearing</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[11px] font-bold uppercase text-[#74796D]">Cheques de Terceros en Cartera</span>
          <div className="text-2xl font-black font-mono text-[#38845A] mt-1">
            $ {totalTercerosCarteraArs.toLocaleString('es-AR')}
          </div>
          <span className="text-xs text-[#74796D]">Disponibles para depositar o endosar</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[11px] font-bold uppercase text-[#74796D]">Vencen esta Semana</span>
          <div className={`text-2xl font-black font-mono mt-1 ${chequesSemanaPropios.length > 0 ? 'text-[#D9A441]' : 'text-[#38845A]'}`}>
            {chequesSemanaPropios.length}
          </div>
          <span className="text-xs text-[#74796D]">Cheques propios con clearing ≤ 5 días hábiles</span>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 text-xs font-bold">
          {(['TODOS', 'propio_emitido', 'tercero_recibido'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFiltro(f)}
              className={`px-3.5 py-2 rounded-xl transition-all ${
                filtro === f ? 'bg-[#24382C] text-white' : 'bg-[#F7F7F2] text-[#343B2D] hover:bg-[#E9E5D9]'
              }`}
            >
              {f === 'TODOS' ? 'Todos' : f === 'propio_emitido' ? 'Propios Emitidos' : 'Terceros Recibidos'}
            </button>
          ))}
        </div>

        <button
          onClick={() => setShowModal(true)}
          className="px-4 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white text-xs font-bold flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          Cargar Cheque / e-Cheq
        </button>
      </div>

      {/* Tabla de Cartera */}
      {filtrados.length === 0 ? (
        <div className="bg-white p-12 rounded-3xl border border-dashed border-[#DDDCD1] text-center space-y-2">
          <CreditCard className="w-10 h-10 text-[#83A653] mx-auto opacity-60" />
          <h4 className="text-sm font-bold text-[#24382C]">Sin cheques diferidos registrados</h4>
          <p className="text-xs text-[#74796D]">Cargá tus e-Cheqs emitidos a contratistas o cheques recibidos por ventas.</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#DDDCD1] shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#F7F7F2] text-[#74796D] uppercase text-[10px] font-bold border-b border-[#DDDCD1]">
                <tr>
                  <th className="px-4 py-3">Vencimiento</th>
                  <th className="px-4 py-3">Tipo / Formato</th>
                  <th className="px-4 py-3">N° Cheque / Banco</th>
                  <th className="px-4 py-3">Beneficiario / Librador</th>
                  <th className="px-4 py-3 text-right">Importe</th>
                  <th className="px-4 py-3 text-center">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9E5D9]">
                {filtrados.map((ch) => {
                  const dh = calcularDiasHabilesHasta(ch.fechaVencimiento);
                  const activo = ch.estado === 'emitido_pendiente' || ch.estado === 'en_cartera';
                  const semaforo = !activo
                    ? 'bg-[#E9E5D9] text-[#74796D]'
                    : dh < 0
                      ? 'bg-[#C65B50] text-white'
                      : dh <= 5
                        ? 'bg-[#D9A441] text-white'
                        : 'bg-[#38845A]/15 text-[#38845A]';

                  return (
                    <tr key={ch.id} className="hover:bg-[#F7F7F2]/60">
                      <td className="px-4 py-3">
                        <div className="font-mono font-bold text-[#24382C] flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-[#83A653]" />
                          {ch.fechaVencimiento}
                        </div>
                        <span className={`inline-block mt-1 px-2 py-0.5 rounded text-[10px] font-bold ${semaforo}`}>
                          {!activo ? 'Cerrado' : dh < 0 ? `Vencido (${Math.abs(dh)}d)` : dh === 0 ? 'Vence HOY' : `En ${dh} d. hábiles`}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                            ch.tipoCartera === 'propio_emitido'
                              ? 'bg-[#C65B50]/15 text-[#C65B50]'
                              : 'bg-[#38845A]/15 text-[#38845A]'
                          }`}
                        >
                          {ch.tipoCartera === 'propio_emitido' ? 'PROPIO' : 'TERCERO'}
                        </span>
                        <span className="block text-[10px] text-[#74796D] uppercase font-mono mt-0.5">
                          {ch.formato === 'echeq' ? 'e-Cheq' : 'Físico'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono font-bold text-[#24382C]">#{ch.numeroCheque}</span>
                        <span className="block text-[10px] text-[#74796D]">{ch.bancoLibrador}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-[#24382C]">{ch.libradorBeneficiario}</span>
                        {ch.cuitRelacionado && (
                          <span className="block text-[10px] font-mono text-[#74796D]">{ch.cuitRelacionado}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        <span className="font-black text-[#24382C] block">
                          {ch.moneda === 'USD' ? 'USD ' : '$ '}
                          {ch.importe.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                        </span>
                        <span className="text-[10px] text-[#74796D]">
                          USD {ch.importeUsdInmutable.toLocaleString('es-AR')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <select
                          value={ch.estado}
                          onChange={(e) => handleEstado(ch.id, e.target.value as EstadoCheque)}
                          className="text-[11px] font-bold px-2 py-1 rounded-lg border border-[#DDDCD1] bg-[#F7F7F2]"
                        >
                          <option value="emitido_pendiente">Emitido (Pend. Débito)</option>
                          <option value="en_cartera">En Cartera</option>
                          <option value="depositado">Depositado</option>
                          <option value="debitado">Debitado</option>
                          <option value="cobrado">Cobrado</option>
                          <option value="endosado">Endosado</option>
                          <option value="rechazado">Rechazado</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Alta Cheque */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#DDDCD1] shadow-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E9E5D9] pb-3">
              <h3 className="text-base font-black text-[#24382C]">Registrar Cheque Físico / e-Cheq (FN-5.4)</h3>
              <button onClick={() => setShowModal(false)} className="p-1 rounded-lg hover:bg-[#F7F7F2]">
                <X className="w-4 h-4 text-[#74796D]" />
              </button>
            </div>
            <form onSubmit={handleGuardar} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Cartera</label>
                  <select
                    value={form.tipoCartera}
                    onChange={(e) => setForm({ ...form, tipoCartera: e.target.value as TipoCarteraCheque })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  >
                    <option value="propio_emitido">Cheque Propio Emitido (A Pagar)</option>
                    <option value="tercero_recibido">Cheque Tercero Recibido (A Cobrar)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Formato</label>
                  <select
                    value={form.formato}
                    onChange={(e) => setForm({ ...form, formato: e.target.value as FormatoCheque })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  >
                    <option value="echeq">e-Cheq (Electrónico)</option>
                    <option value="fisico">Cheque Físico Papel</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Número de Cheque *</label>
                  <input
                    required
                    value={form.numeroCheque}
                    onChange={(e) => setForm({ ...form, numeroCheque: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                    placeholder="45890123"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Banco Librador *</label>
                  <input
                    required
                    value={form.bancoLibrador}
                    onChange={(e) => setForm({ ...form, bancoLibrador: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Beneficiario / Librador *</label>
                  <input
                    required
                    value={form.libradorBeneficiario}
                    onChange={(e) => setForm({ ...form, libradorBeneficiario: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                    placeholder="Contratista / Acopio S.A."
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">CUIT</label>
                  <input
                    value={form.cuitRelacionado}
                    onChange={(e) => setForm({ ...form, cuitRelacionado: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                    placeholder="30-71234567-9"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Importe *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={form.importe}
                    onChange={(e) => setForm({ ...form, importe: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Fecha Emisión</label>
                  <input
                    type="date"
                    required
                    value={form.fechaEmision}
                    onChange={(e) => setForm({ ...form, fechaEmision: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Fecha Pago / Clearing *</label>
                  <input
                    type="date"
                    required
                    value={form.fechaVencimiento}
                    onChange={(e) => setForm({ ...form, fechaVencimiento: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-bold"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl border border-[#DDDCD1] text-[#74796D] font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white font-bold"
                >
                  Guardar en Cartera
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
