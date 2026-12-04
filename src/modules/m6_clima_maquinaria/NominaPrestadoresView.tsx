// ==============================================================================
// LANDA360: FN-6.8 - NÓMINA DE PERSONAL Y PRESTADORES DE SERVICIOS (CONTROL ART)
// Directorio operativo de personal fijo, contratistas y fleteros con alerta ART
// ==============================================================================

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  climaMaquinariaService,
  calcularEstadoArt,
} from '../../services/climaMaquinariaService';
import { validarCuitModulo11 } from '../../services/finanzasService';
import {
  PrestadorPersonal,
  TipoVinculoPersonal,
  TIPO_VINCULO_LABELS,
} from '../../types/climaMaquinaria';
import {
  Users,
  UserPlus,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Clock,
  Edit3,
  Trash2,
  Search,
  X,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

interface Props {
  onDataChange?: () => void;
}

export const NominaPrestadoresView: React.FC<Props> = ({ onDataChange }) => {
  const { tenant } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [nomina, setNomina] = useState<PrestadorPersonal[]>([]);
  const [filtroVinculo, setFiltroVinculo] = useState<string>('TODOS');
  const [busqueda, setBusqueda] = useState<string>('');
  const [showModal, setShowModal] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [msgOk, setMsgOk] = useState<string | null>(null);
  const [errorForm, setErrorForm] = useState<string | null>(null);

  const [form, setForm] = useState({
    nombreCompleto: '',
    dniCuit: '',
    tipoVinculo: 'contratista' as TipoVinculoPersonal,
    rolOficio: '',
    telefono: '',
    email: '',
    artAseguradora: '',
    artPoliza: '',
    artVencimiento: '',
    observaciones: '',
  });

  const cargar = useCallback(async () => {
    const list = await climaMaquinariaService.obtenerNomina(tenantId);
    setNomina(list);
  }, [tenantId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const abrirNuevo = () => {
    setEditingId(null);
    setErrorForm(null);
    setForm({
      nombreCompleto: '',
      dniCuit: '',
      tipoVinculo: 'contratista',
      rolOficio: '',
      telefono: '',
      email: '',
      artAseguradora: '',
      artPoliza: '',
      artVencimiento: '',
      observaciones: '',
    });
    setShowModal(true);
  };

  const abrirEditar = (p: PrestadorPersonal) => {
    setEditingId(p.id);
    setErrorForm(null);
    setForm({
      nombreCompleto: p.nombreCompleto,
      dniCuit: p.dniCuit,
      tipoVinculo: p.tipoVinculo,
      rolOficio: p.rolOficio,
      telefono: p.telefono,
      email: p.email || '',
      artAseguradora: p.artAseguradora || '',
      artPoliza: p.artPoliza || '',
      artVencimiento: p.artVencimiento || '',
      observaciones: p.observaciones || '',
    });
    setShowModal(true);
  };

  const handleGuardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorForm(null);
    if (!form.nombreCompleto.trim() || !form.dniCuit.trim() || !form.telefono.trim()) return;
    const digits = form.dniCuit.replace(/\D/g, '');
    if (digits.length === 11 && !validarCuitModulo11(form.dniCuit)) {
      setErrorForm('El CUIT ingresado es inválido (falla validación de dígito verificador Módulo 11). Corregilo para guardar.');
      return;
    }
    await climaMaquinariaService.guardarPrestador(tenantId, form, editingId || undefined);
    setShowModal(false);
    setMsgOk(editingId ? `Ficha de "${form.nombreCompleto}" actualizada.` : `"${form.nombreCompleto}" agregado al directorio operativo.`);
    await cargar();
    onDataChange?.();
  };

  const handleEliminar = async (p: PrestadorPersonal) => {
    if (!window.confirm(`¿Dar de baja a "${p.nombreCompleto}" de la nómina?`)) return;
    await climaMaquinariaService.eliminarPrestador(tenantId, p.id);
    await cargar();
    onDataChange?.();
  };

  const enriquecidos = nomina.map((p) => ({
    ...p,
    artCalc: calcularEstadoArt(p.artVencimiento),
  }));

  const filtrados = enriquecidos.filter((p) => {
    if (filtroVinculo !== 'TODOS' && p.tipoVinculo !== filtroVinculo) return false;
    if (busqueda.trim()) {
      const q = busqueda.toLowerCase();
      return (
        p.nombreCompleto.toLowerCase().includes(q) ||
        p.dniCuit.toLowerCase().includes(q) ||
        p.rolOficio.toLowerCase().includes(q) ||
        (p.artAseguradora || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const artVencidas = enriquecidos.filter((p) => p.artCalc.estado === 'vencida');
  const artPorVencer = enriquecidos.filter((p) => p.artCalc.estado === 'por_vencer');

  const cleanDigits = form.dniCuit.replace(/\D/g, '');
  const cuitCheck = cleanDigits.length === 11 ? validarCuitModulo11(form.dniCuit) : null;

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

      {/* Alerta Crítica de Cobertura ART Vencida (FN-6.8) */}
      {artVencidas.length > 0 && (
        <div className="p-4 rounded-2xl bg-[#C65B50]/10 border border-[#C65B50]/40 text-xs space-y-1">
          <div className="flex items-center gap-2 font-black text-[#C65B50]">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              ALERTA LEGAL ART (FN-6.8): {artVencidas.length} prestador(es) / colaborador(es) tienen cobertura de ART VENCIDA — no habilitar ingreso a lotes sin certificado vigente.
            </span>
          </div>
          <p className="text-[#24382C]">
            {artVencidas
              .map(
                (p) =>
                  `${p.nombreCompleto} (${TIPO_VINCULO_LABELS[p.tipoVinculo]} • venció ${p.artVencimiento})`
              )
              .join(' • ')}
          </p>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[10px] font-bold uppercase text-[#74796D]">Directorio Activo</span>
          <div className="text-2xl font-black font-mono text-[#24382C] mt-1">{nomina.length}</div>
          <span className="text-xs text-[#74796D]">Personal fijo y prestadores</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[10px] font-bold uppercase text-[#74796D]">Contratistas y Fleteros</span>
          <div className="text-2xl font-black font-mono text-[#52849A] mt-1">
            {nomina.filter((p) => p.tipoVinculo === 'contratista' || p.tipoVinculo === 'fletero').length}
          </div>
          <span className="text-xs text-[#74796D]">Terceros con ingreso al campo</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[10px] font-bold uppercase text-[#74796D]">ART Por Vencer (≤ 15d)</span>
          <div className="text-2xl font-black font-mono text-[#D9A441] mt-1">{artPorVencer.length}</div>
          <span className="text-xs text-[#74796D]">Solicitar renovación</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[10px] font-bold uppercase text-[#74796D]">ART Vencidas</span>
          <div className="text-2xl font-black font-mono text-[#C65B50] mt-1">{artVencidas.length}</div>
          <span className="text-xs text-[#74796D]">Bloqueo preventivo de ingreso</span>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-[#74796D] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar nombre, DNI/CUIT, oficio, ART..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
            />
          </div>
          <select
            value={filtroVinculo}
            onChange={(e) => setFiltroVinculo(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-semibold text-[#24382C]"
          >
            <option value="TODOS">Todos los vínculos</option>
            {Object.entries(TIPO_VINCULO_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>

        <button
          onClick={abrirNuevo}
          className="px-4 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white font-bold flex items-center gap-1.5 shadow-sm"
        >
          <UserPlus className="w-4 h-4" />
          Alta Personal / Contratista
        </button>
      </div>

      {/* Tabla Nómina */}
      {filtrados.length === 0 ? (
        <div className="bg-white p-12 rounded-3xl border border-dashed border-[#DDDCD1] text-center space-y-2">
          <Users className="w-8 h-8 text-[#83A653] mx-auto opacity-60" />
          <p className="text-sm font-bold text-[#24382C]">Sin personal o prestadores cargados</p>
          <p className="text-xs text-[#74796D]">
            Registrá puesteros, tractoristas, contratistas y fleteros para controlar teléfonos y vigencia de pólizas ART.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-3xl border border-[#DDDCD1] shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F7F2] text-[#74796D] uppercase text-[10px] font-bold">
                <tr>
                  <th className="px-4 py-3">Nombre y DNI/CUIT</th>
                  <th className="px-4 py-3">Vínculo / Oficio</th>
                  <th className="px-4 py-3">Contacto</th>
                  <th className="px-4 py-3">ART & Póliza</th>
                  <th className="px-4 py-3">Vigencia ART</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9E5D9]">
                {filtrados.map((p) => {
                  const st = p.artCalc.estado;
                  const waNum = p.telefono.replace(/\D/g, '');
                  return (
                    <tr
                      key={p.id}
                      className={st === 'vencida' ? 'bg-[#C65B50]/5' : 'hover:bg-[#F7F7F2]/60'}
                    >
                      <td className="px-4 py-3">
                        <div className="font-bold text-[#24382C]">{p.nombreCompleto}</div>
                        <div className="font-mono text-[10px] text-[#74796D]">{p.dniCuit}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded-md bg-[#E9E5D9] text-[#24382C] font-bold text-[10px]">
                          {TIPO_VINCULO_LABELS[p.tipoVinculo]}
                        </span>
                        <div className="text-[11px] text-[#536747] mt-0.5">{p.rolOficio}</div>
                      </td>
                      <td className="px-4 py-3">
                        <a
                          href={`https://wa.me/${waNum}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono font-semibold text-[#38845A] hover:underline"
                        >
                          <Phone className="w-3 h-3" />
                          {p.telefono}
                        </a>
                        {p.email && <div className="text-[10px] text-[#74796D]">{p.email}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#24382C]">{p.artAseguradora || 'Sin informar'}</div>
                        {p.artPoliza && <div className="font-mono text-[10px] text-[#74796D]">Póliza: {p.artPoliza}</div>}
                      </td>
                      <td className="px-4 py-3">
                        {st === 'vencida' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#C65B50] text-white font-bold text-[10px]">
                            <AlertTriangle className="w-3 h-3" />
                            VENCIDA ({p.artVencimiento})
                          </span>
                        ) : st === 'por_vencer' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#D9A441]/20 text-[#9A6F1F] border border-[#D9A441]/40 font-bold text-[10px]">
                            <Clock className="w-3 h-3" />
                            Vence en {p.artCalc.diasRestantes}d ({p.artVencimiento})
                          </span>
                        ) : st === 'vigente' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#38845A]/15 text-[#38845A] font-bold text-[10px]">
                            <ShieldCheck className="w-3 h-3" />
                            Vigente ({p.artVencimiento})
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-[#E9E5D9] text-[#74796D] text-[10px] font-bold">
                            Sin vencimiento
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => abrirEditar(p)}
                            className="p-1.5 rounded-lg bg-[#F7F7F2] hover:bg-[#E9E5D9] border border-[#DDDCD1] text-[#536747]"
                            title="Editar"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleEliminar(p)}
                            className="p-1.5 rounded-lg bg-[#C65B50]/10 hover:bg-[#C65B50] text-[#C65B50] hover:text-white"
                            title="Dar de baja"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL ALTA / EDICIÓN PERSONAL O PRESTADOR (FN-6.8) */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#DDDCD1] shadow-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E9E5D9] pb-3">
              <h3 className="text-base font-black text-[#24382C]">
                {editingId ? 'Editar Personal / Prestador' : 'Alta en Nómina y Control ART (FN-6.8)'}
              </h3>
              <button onClick={() => setShowModal(false)}>
                <X className="w-4 h-4 text-[#74796D]" />
              </button>
            </div>

            <form onSubmit={handleGuardar} className="space-y-3 text-xs">
              {errorForm && (
                <div className="p-2.5 rounded-xl bg-[#C65B50]/10 border border-[#C65B50]/40 text-[#C65B50] font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{errorForm}</span>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block font-bold text-[#24382C] mb-1">Nombre Completo / Razón Social *</label>
                  <input
                    required
                    value={form.nombreCompleto}
                    onChange={(e) => setForm({ ...form, nombreCompleto: e.target.value })}
                    placeholder="Ej: Contratista AgroSur S.R.L. / Ramón López"
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">DNI o CUIT *</label>
                  <input
                    required
                    value={form.dniCuit}
                    onChange={(e) => {
                      setForm({ ...form, dniCuit: e.target.value });
                      if (errorForm) setErrorForm(null);
                    }}
                    placeholder="30-70987654-2 o 28.451.200"
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                  {cuitCheck !== null && (
                    <span className={`text-[10px] font-bold block mt-0.5 ${cuitCheck ? 'text-[#38845A]' : 'text-[#C65B50]'}`}>
                      {cuitCheck ? 'CUIT Módulo 11 válido' : 'CUIT inválido (revisar dígito verificador)'}
                    </span>
                  )}
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Tipo de Vínculo</label>
                  <select
                    value={form.tipoVinculo}
                    onChange={(e) => setForm({ ...form, tipoVinculo: e.target.value as TipoVinculoPersonal })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  >
                    {Object.entries(TIPO_VINCULO_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Rol / Oficio *</label>
                  <input
                    required
                    value={form.rolOficio}
                    onChange={(e) => setForm({ ...form, rolOficio: e.target.value })}
                    placeholder="Puestero / Tractorista / Pulverizador"
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Teléfono / WhatsApp *</label>
                  <input
                    required
                    value={form.telefono}
                    onChange={(e) => setForm({ ...form, telefono: e.target.value })}
                    placeholder="+54 9 2392 441122"
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#F7F7F2] border border-[#DDDCD1] space-y-2.5">
                <span className="font-black text-[#24382C] block">Cobertura ART / Seguro de Accidentes Personales</span>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block font-bold text-[#74796D] mb-1">Aseguradora ART</label>
                    <input
                      value={form.artAseguradora}
                      onChange={(e) => setForm({ ...form, artAseguradora: e.target.value })}
                      placeholder="Prevención ART"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#DDDCD1] bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#74796D] mb-1">N° Póliza</label>
                    <input
                      value={form.artPoliza}
                      onChange={(e) => setForm({ ...form, artPoliza: e.target.value })}
                      placeholder="POL-88921"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#DDDCD1] bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#74796D] mb-1">Vencimiento ART</label>
                    <input
                      type="date"
                      value={form.artVencimiento}
                      onChange={(e) => setForm({ ...form, artVencimiento: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#DDDCD1] bg-white font-mono"
                    />
                  </div>
                </div>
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
                  Guardar en Nómina
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
