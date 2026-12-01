// ==============================================================================
// LANDA360: FN-6.3 - REGISTRO DE EVENTOS CLIMÁTICOS ADVERSOS (GRANIZO Y HELADAS)
// Siniestros vinculados a Lotes y Campaña de M2 para aseguradoras y mermas de rinde
// ==============================================================================

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { climaMaquinariaService } from '../../services/climaMaquinariaService';
import { agricolaService } from '../../services/agricolaService';
import {
  EventoClimaticoAdverso,
  TipoEventoClimatico,
  SeveridadEventoClimatico,
  TIPO_EVENTO_CLIMATICO_LABELS,
} from '../../types/climaMaquinaria';
import { Lote, Campana } from '../../types/agricola';
import {
  CloudLightning,
  Plus,
  ShieldAlert,
  FileWarning,
  Trash2,
  CheckCircle2,
  X,
} from 'lucide-react';

interface Props {
  onDataChange?: () => void;
}

export const EventosAdversosView: React.FC<Props> = ({ onDataChange }) => {
  const { tenant, user } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [eventos, setEventos] = useState<EventoClimaticoAdverso[]>([]);
  const [lotes, setLotes] = useState<Lote[]>([]);
  const [campanaActiva, setCampanaActiva] = useState<Campana | null>(null);
  const [filtroLote, setFiltroLote] = useState<string>('TODOS');
  const [showModal, setShowModal] = useState<boolean>(false);
  const [msgOk, setMsgOk] = useState<string | null>(null);

  const [form, setForm] = useState({
    fecha: new Date().toISOString().split('T')[0],
    tipo: 'granizo' as TipoEventoClimatico,
    severidad: 'moderada' as SeveridadEventoClimatico,
    loteId: '',
    danoFoliarPct: 25,
    superficieAfectadaHa: '',
    aseguradoraNotificada: false,
    nroSiniestro: '',
    observaciones: '',
  });

  const cargar = useCallback(async () => {
    const [evts, lts, camps] = await Promise.all([
      climaMaquinariaService.obtenerEventosAdversos(tenantId),
      agricolaService.obtenerLotes(tenantId).catch(() => []),
      agricolaService.obtenerCampanas(tenantId).catch(() => []),
    ]);
    setEventos(evts);
    setLotes(lts);
    const activa = camps.find((c) => c.activa) || camps[0] || null;
    setCampanaActiva(activa);
    if (!form.loteId && lts.length > 0) {
      setForm((prev) => ({ ...prev, loteId: lts[0].id }));
    }
  }, [tenantId, form.loteId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const handleGuardar = async (e: React.FormEvent) => {
    e.preventDefault();
    const loteSel = lotes.find((l) => l.id === form.loteId);
    const loteNombre = loteSel ? loteSel.nombre : 'Establecimiento General';

    await climaMaquinariaService.registrarEventoAdverso(tenantId, {
      fecha: form.fecha,
      tipo: form.tipo,
      severidad: form.severidad,
      loteId: loteSel?.id,
      loteNombre,
      campanaId: campanaActiva?.id,
      campanaNombre: campanaActiva?.nombre || 'Campaña Vigente',
      danoFoliarPct: Number(form.danoFoliarPct) || 0,
      superficieAfectadaHa: form.superficieAfectadaHa ? parseFloat(form.superficieAfectadaHa) : loteSel?.superficieHa,
      aseguradoraNotificada: form.aseguradoraNotificada,
      nroSiniestro: form.nroSiniestro.trim() || undefined,
      observaciones: form.observaciones.trim() || undefined,
      usuarioRegistro: user?.nombreCompleto || 'Ing. Agrónomo',
    });

    setShowModal(false);
    setMsgOk(`Evento "${TIPO_EVENTO_CLIMATICO_LABELS[form.tipo]}" asentado en el historial de ${loteNombre}.`);
    setForm((prev) => ({ ...prev, nroSiniestro: '', observaciones: '', superficieAfectadaHa: '' }));
    await cargar();
    onDataChange?.();
  };

  const handleEliminar = async (id: string) => {
    if (!window.confirm('¿Eliminar este evento climático adverso?')) return;
    await climaMaquinariaService.eliminarEventoAdverso(tenantId, id);
    await cargar();
    onDataChange?.();
  };

  const filtrados =
    filtroLote === 'TODOS' ? eventos : eventos.filter((e) => (e.loteId || 'general') === filtroLote);

  const promedioDano =
    filtrados.length > 0
      ? (filtrados.reduce((s, e) => s + e.danoFoliarPct, 0) / filtrados.length).toFixed(1)
      : '0';
  const conReclamo = filtrados.filter((e) => e.aseguradoraNotificada).length;

  const sevBadge = (sev: SeveridadEventoClimatico) => {
    if (sev === 'catastrofica') return 'bg-[#C65B50] text-white';
    if (sev === 'severa') return 'bg-[#C65B50]/15 text-[#C65B50] border border-[#C65B50]/30';
    if (sev === 'moderada') return 'bg-[#D9A441]/20 text-[#9A6F1F] border border-[#D9A441]/40';
    return 'bg-[#83A653]/15 text-[#38845A] border border-[#83A653]/30';
  };

  return (
    <div className="space-y-6">
      {msgOk && (
        <div className="p-3.5 rounded-2xl bg-[#38845A]/15 border border-[#38845A]/30 text-xs text-[#24382C] font-semibold flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#38845A]" />
            <span>{msgOk}</span>
          </div>
          <button onClick={() => setMsgOk(null)}>
            <X className="w-4 h-4 text-[#74796D]" />
          </button>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[10px] font-bold uppercase text-[#74796D]">Siniestros Registrados</span>
          <div className="text-2xl font-black font-mono text-[#24382C] mt-1">{filtrados.length}</div>
          <span className="text-xs text-[#74796D]">Campaña: {campanaActiva?.nombre || 'Vigente'}</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[10px] font-bold uppercase text-[#74796D]">Daño Foliar Promedio</span>
          <div className="text-2xl font-black font-mono text-[#C65B50] mt-1">{promedioDano}%</div>
          <span className="text-xs text-[#74796D]">Trazabilidad de merma de rinde</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[10px] font-bold uppercase text-[#74796D]">Notificados a Aseguradora</span>
          <div className="text-2xl font-black font-mono text-[#52849A] mt-1">{conReclamo}</div>
          <span className="text-xs text-[#74796D]">Con denuncia de siniestro activa</span>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CloudLightning className="w-5 h-5 text-[#C65B50]" />
          <div>
            <h3 className="text-sm font-black text-[#24382C]">
              Eventos Climáticos Adversos (FN-6.3)
            </h3>
            <p className="text-[11px] text-[#74796D]">
              Pedradas, heladas tardías y anegamientos vinculados a lotes M2
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filtroLote}
            onChange={(e) => setFiltroLote(e.target.value)}
            className="text-xs font-semibold bg-[#F7F7F2] border border-[#DDDCD1] rounded-xl px-3 py-2 text-[#24382C]"
          >
            <option value="TODOS">Todos los lotes</option>
            {lotes.map((l) => (
              <option key={l.id} value={l.id}>
                {l.nombre}
              </option>
            ))}
          </select>

          <button
            onClick={() => setShowModal(true)}
            className="px-4 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Registrar Siniestro Climático
          </button>
        </div>
      </div>

      {/* Lista de Eventos */}
      {filtrados.length === 0 ? (
        <div className="bg-white p-12 rounded-3xl border border-dashed border-[#DDDCD1] text-center space-y-2">
          <ShieldAlert className="w-8 h-8 text-[#83A653] mx-auto opacity-60" />
          <p className="text-sm font-bold text-[#24382C]">Sin eventos climáticos adversos registrados</p>
          <p className="text-xs text-[#74796D]">
            Asentá granizos, heladas o anegamientos para documentar reclamos al seguro y explicar mermas al cierre de cosecha.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtrados.map((ev) => (
            <div
              key={ev.id}
              className="bg-white p-5 rounded-3xl border border-[#DDDCD1] shadow-sm space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono font-bold text-[#74796D]">{ev.fecha}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${sevBadge(ev.severidad)}`}>
                      {ev.severidad}
                    </span>
                    {ev.aseguradoraNotificada && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#52849A]/15 text-[#52849A]">
                        Seguro notificado {ev.nroSiniestro ? `• #${ev.nroSiniestro}` : ''}
                      </span>
                    )}
                  </div>
                  <h4 className="text-base font-black text-[#24382C] mt-1">
                    {TIPO_EVENTO_CLIMATICO_LABELS[ev.tipo]}
                  </h4>
                  <p className="text-xs text-[#536747] font-semibold">
                    {ev.loteNombre} {ev.superficieAfectadaHa ? `(${ev.superficieAfectadaHa} ha)` : ''} &bull;{' '}
                    {ev.campanaNombre || 'Campaña Vigente'}
                  </p>
                </div>
                <button
                  onClick={() => handleEliminar(ev.id)}
                  className="p-1.5 rounded-lg text-[#C65B50] hover:bg-[#C65B50]/10"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {/* Barra visual de daño foliar */}
              <div className="space-y-1">
                <div className="flex justify-between text-xs font-bold">
                  <span className="text-[#74796D]">Daño Foliar / Afectación Estimada</span>
                  <span className="font-mono text-[#C65B50]">{ev.danoFoliarPct}%</span>
                </div>
                <div className="h-2.5 w-full bg-[#E9E5D9] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      ev.danoFoliarPct >= 50
                        ? 'bg-[#C65B50]'
                        : ev.danoFoliarPct >= 20
                          ? 'bg-[#D9A441]'
                          : 'bg-[#83A653]'
                    }`}
                    style={{ width: `${Math.min(100, ev.danoFoliarPct)}%` }}
                  />
                </div>
              </div>

              {ev.observaciones && (
                <p className="text-xs text-[#74796D] bg-[#F7F7F2] p-3 rounded-xl border border-[#E9E5D9]">
                  {ev.observaciones}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Modal Alta Evento Adverso */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#DDDCD1] shadow-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E9E5D9] pb-3">
              <div className="flex items-center gap-2">
                <FileWarning className="w-5 h-5 text-[#C65B50]" />
                <h3 className="text-base font-black text-[#24382C]">Registrar Evento Climático Adverso</h3>
              </div>
              <button onClick={() => setShowModal(false)}>
                <X className="w-4 h-4 text-[#74796D]" />
              </button>
            </div>

            <form onSubmit={handleGuardar} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Fecha *</label>
                  <input
                    type="date"
                    required
                    value={form.fecha}
                    onChange={(e) => setForm({ ...form, fecha: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Tipo de Evento *</label>
                  <select
                    value={form.tipo}
                    onChange={(e) => setForm({ ...form, tipo: e.target.value as TipoEventoClimatico })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  >
                    {Object.entries(TIPO_EVENTO_CLIMATICO_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Lote Afectado (M2)</label>
                  <select
                    value={form.loteId}
                    onChange={(e) => setForm({ ...form, loteId: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  >
                    <option value="">Establecimiento General</option>
                    {lotes.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.nombre} ({l.superficieHa} ha)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Severidad</label>
                  <select
                    value={form.severidad}
                    onChange={(e) => setForm({ ...form, severidad: e.target.value as SeveridadEventoClimatico })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  >
                    <option value="leve">Leve</option>
                    <option value="moderada">Moderada</option>
                    <option value="severa">Severa</option>
                    <option value="catastrofica">Catastrófica</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">
                    Daño Foliar Estimado: <span className="font-mono text-[#C65B50]">{form.danoFoliarPct}%</span>
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="5"
                    value={form.danoFoliarPct}
                    onChange={(e) => setForm({ ...form, danoFoliarPct: parseInt(e.target.value, 10) })}
                    className="w-full accent-[#C65B50]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Superficie Afectada (ha)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    placeholder="Opcional"
                    value={form.superficieAfectadaHa}
                    onChange={(e) => setForm({ ...form, superficieAfectadaHa: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#F7F7F2] border border-[#DDDCD1] space-y-2">
                <label className="flex items-center gap-2 font-bold text-[#24382C] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.aseguradoraNotificada}
                    onChange={(e) => setForm({ ...form, aseguradoraNotificada: e.target.checked })}
                    className="accent-[#24382C]"
                  />
                  Denuncia / Reclamo notificado a compañía aseguradora
                </label>
                {form.aseguradoraNotificada && (
                  <input
                    value={form.nroSiniestro}
                    onChange={(e) => setForm({ ...form, nroSiniestro: e.target.value })}
                    placeholder="N° de siniestro / póliza (ej. SIN-2026-4412)"
                    className="w-full px-3 py-1.5 rounded-lg border border-[#DDDCD1] bg-white font-mono"
                  />
                )}
              </div>

              <div>
                <label className="block font-bold text-[#24382C] mb-1">Observaciones Agronómicas</label>
                <textarea
                  rows={2}
                  value={form.observaciones}
                  onChange={(e) => setForm({ ...form, observaciones: e.target.value })}
                  placeholder="Estadio fenológico afectado, porcentaje de defoliación, fotos de peritaje..."
                  className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E9E5D9]">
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
                  Asentar en Historial
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
