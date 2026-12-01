// ==============================================================================
// LANDA360: FN-4.7 - AJUSTES DE INVENTARIO Y AUDITORÍA FÍSICA DE GALPÓN
// Conteo físico vs. teórico con justificación obligatoria y firma en audit_log
// ==============================================================================

import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { stockService } from '../../services/stockService';
import {
  InsumoGalpon,
  AjusteAuditoriaGalpon,
  MotivoAjusteInventario,
  MOTIVOS_AJUSTE_LABELS,
} from '../../types/stock';
import {
  ClipboardCheck,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  UserCheck,
  Scale,
} from 'lucide-react';

interface Props {
  canViewFinancials: boolean;
  onDataChange?: () => void;
}

export const AuditoriaGalponView: React.FC<Props> = ({ canViewFinancials, onDataChange }) => {
  const { tenant, user, rolActivo } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [insumos, setInsumos] = useState<InsumoGalpon[]>([]);
  const [ajustes, setAjustes] = useState<AjusteAuditoriaGalpon[]>([]);
  const [insumoId, setInsumoId] = useState('');
  const [conteoFisico, setConteoFisico] = useState<string>('');
  const [motivo, setMotivo] = useState<MotivoAjusteInventario>('rotura_envase');
  const [justificacion, setJustificacion] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  const cargar = async () => {
    const [ins, ajs] = await Promise.all([
      stockService.obtenerInsumos(tenantId),
      stockService.obtenerAjustesAuditoria(tenantId),
    ]);
    setInsumos(ins);
    setAjustes(ajs);
    if (!insumoId && ins.length > 0) {
      setInsumoId(ins[0].id);
      setConteoFisico(String(ins[0].stockActual));
    }
  };

  useEffect(() => {
    cargar();
  }, [tenantId]);

  const insumoSel = insumos.find((i) => i.id === insumoId);
  const fisicoNum = parseFloat(conteoFisico);
  const diferencia =
    insumoSel && !isNaN(fisicoNum) ? Number((fisicoNum - insumoSel.stockActual).toFixed(3)) : 0;
  const impactoUsd = insumoSel ? Number((diferencia * insumoSel.pppUsd).toFixed(2)) : 0;

  const handleSelectInsumo = (id: string) => {
    setInsumoId(id);
    const found = insumos.find((i) => i.id === id);
    if (found) setConteoFisico(String(found.stockActual));
    setErrorMsg(null);
    setOkMsg(null);
  };

  const handleConfirmarAjuste = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setOkMsg(null);

    if (!insumoSel) {
      setErrorMsg('Seleccioná un insumo del galpón.');
      return;
    }

    try {
      const res = await stockService.registrarAjusteAuditoria(tenantId, {
        insumoId: insumoSel.id,
        stockFisicoContado: fisicoNum,
        motivo,
        justificacion,
        usuarioFirmante: user?.nombreCompleto || user?.email || '',
        rolFirmante: rolActivo?.nombre || 'Administrador',
      });

      setOkMsg(
        `Ajuste firmado y registrado en audit_log: ${res.ajuste.insumoNombre} corregido de ${res.ajuste.stockTeorico} a ${res.ajuste.stockFisicoContado} ${res.ajuste.unidad} (Firma: ${res.ajuste.usuarioFirmante}).`
      );
      setJustificacion('');
      await cargar();
      onDataChange?.();
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo confirmar el ajuste.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* FORMULARIO DE CONTEO FÍSICO Y AJUSTE FIRMADO */}
        <form
          onSubmit={handleConfirmarAjuste}
          className="lg:col-span-6 bg-white p-6 rounded-2xl border border-[#DDDCD1] shadow-sm space-y-4 text-xs"
        >
          <div className="flex items-center gap-2 border-b border-[#E9E5D9] pb-3">
            <ClipboardCheck className="w-5 h-5 text-[#83A653]" />
            <div>
              <h3 className="text-sm font-black text-[#24382C]">
                Recuento Físico y Ajuste Auditado (FN-4.7)
              </h3>
              <p className="text-[11px] text-[#74796D]">
                No se permiten ajustes anónimos; todo cambio queda firmado en la bitácora inmutable `audit_log`.
              </p>
            </div>
          </div>

          {okMsg && (
            <div className="p-3 rounded-xl bg-[#38845A]/15 border border-[#38845A]/30 text-[#24382C] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#38845A] shrink-0 mt-0.5" />
              <span>{okMsg}</span>
            </div>
          )}
          {errorMsg && (
            <div className="p-3 rounded-xl bg-[#C65B50]/15 border border-[#C65B50]/30 text-[#C65B50] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label className="block font-bold text-[#24382C] mb-1">Insumo a Auditar *</label>
            <select
              value={insumoId}
              onChange={(e) => handleSelectInsumo(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-semibold"
            >
              {insumos.length === 0 && <option value="">Sin insumos cargados en galpón...</option>}
              {insumos.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.codigo} — {i.nombre} (Teórico: {i.stockActual} {i.unidad})
                </option>
              ))}
            </select>
          </div>

          {insumoSel && (
            <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-[#F7F7F2] border border-[#E9E5D9] font-mono">
              <div>
                <span className="text-[10px] text-[#74796D] block">Saldo Teórico</span>
                <span className="text-sm font-black text-[#24382C]">
                  {insumoSel.stockActual} {insumoSel.unidad}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-[#74796D] block">Conteo Físico Real</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={conteoFisico}
                  onChange={(e) => setConteoFisico(e.target.value)}
                  className="w-full mt-0.5 px-2 py-1 rounded-lg border border-[#83A653] bg-white font-bold text-[#24382C]"
                />
              </div>
              <div>
                <span className="text-[10px] text-[#74796D] block">Diferencia</span>
                <span
                  className={`text-sm font-black ${
                    diferencia < 0
                      ? 'text-[#C65B50]'
                      : diferencia > 0
                        ? 'text-[#38845A]'
                        : 'text-[#74796D]'
                  }`}
                >
                  {diferencia > 0 ? '+' : ''}
                  {diferencia} {insumoSel.unidad}
                </span>
                {canViewFinancials && diferencia !== 0 && (
                  <span className="block text-[10px] text-[#74796D]">
                    {impactoUsd > 0 ? '+' : ''}USD {impactoUsd.toFixed(2)}
                  </span>
                )}
              </div>
            </div>
          )}

          <div>
            <label className="block font-bold text-[#24382C] mb-1">Motivo Tipificado *</label>
            <select
              value={motivo}
              onChange={(e) => setMotivo(e.target.value as MotivoAjusteInventario)}
              className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
            >
              {Object.entries(MOTIVOS_AJUSTE_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>{lbl}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-bold text-[#24382C] mb-1">
              Justificación Detallada del Ajuste * (Obligatoria)
            </label>
            <textarea
              rows={3}
              required
              minLength={8}
              value={justificacion}
              onChange={(e) => setJustificacion(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
              placeholder="Ej: Recuento físico mensual en galpón casco. Se constató 1 bidón de 20L pinchado durante descarga..."
            />
          </div>

          {/* Bloque de Firma Digital Automática */}
          <div className="p-3 rounded-xl bg-[#24382C]/5 border border-[#24382C]/15 flex items-center justify-between text-[11px]">
            <div className="flex items-center gap-2 text-[#24382C]">
              <UserCheck className="w-4 h-4 text-[#38845A]" />
              <span>
                Firma registrada: <strong>{user?.nombreCompleto || 'Usuario Activo'}</strong> ({rolActivo?.nombre || 'Admin'})
              </span>
            </div>
            <ShieldCheck className="w-4 h-4 text-[#38845A]" />
          </div>

          <button
            type="submit"
            disabled={!insumoSel || diferencia === 0}
            className="w-full py-2.5 rounded-xl bg-[#24382C] hover:bg-[#38845A] disabled:opacity-40 text-white font-bold transition-colors"
          >
            Confirmar Ajuste y Firmar en Bitácora Inmutable
          </button>
        </form>

        {/* BITÁCORA DE AJUSTES AUDITADOS */}
        <div className="lg:col-span-6 bg-white p-6 rounded-2xl border border-[#DDDCD1] shadow-sm flex flex-col space-y-4">
          <div className="flex items-center justify-between border-b border-[#E9E5D9] pb-3">
            <div className="flex items-center gap-2">
              <Scale className="w-5 h-5 text-[#83A653]" />
              <div>
                <h3 className="text-sm font-black text-[#24382C]">
                  Historial de Auditorías Físicas ({ajustes.length})
                </h3>
                <p className="text-[11px] text-[#74796D]">Asientos inmutables con firma de responsable y fecha.</p>
              </div>
            </div>
          </div>

          {ajustes.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-10 text-xs text-[#74796D] space-y-2">
              <ShieldCheck className="w-10 h-10 text-[#83A653] opacity-50" />
              <p>No se registran diferencias de inventario aún.</p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
              {ajustes.map((a) => (
                <div
                  key={a.id}
                  className="p-3.5 rounded-xl bg-[#F7F7F2] border border-[#E9E5D9] space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-bold text-[#24382C]">{a.insumoNombre}</span>
                      <span className="block text-[10px] text-[#536747] font-semibold">
                        {MOTIVOS_AJUSTE_LABELS[a.motivo]}
                      </span>
                    </div>
                    <div className="text-right font-mono">
                      <span
                        className={`font-black ${
                          a.diferencia < 0 ? 'text-[#C65B50]' : 'text-[#38845A]'
                        }`}
                      >
                        {a.diferencia > 0 ? '+' : ''}
                        {a.diferencia} {a.unidad}
                      </span>
                      <span className="block text-[10px] text-[#74796D]">
                        {a.stockTeorico} → {a.stockFisicoContado}
                      </span>
                    </div>
                  </div>

                  <p className="text-[11px] text-[#343B2D] bg-white p-2 rounded-lg border border-[#E9E5D9]">
                    "{a.justificacion}"
                  </p>

                  <div className="flex items-center justify-between text-[10px] text-[#74796D] font-mono pt-1">
                    <span>
                      Firmado por: <strong className="text-[#24382C]">{a.usuarioFirmante}</strong> ({a.rolFirmante})
                    </span>
                    <span>{new Date(a.fechaAuditoria).toLocaleString('es-AR')}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
