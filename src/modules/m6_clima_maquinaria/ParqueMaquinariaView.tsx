// ==============================================================================
// LANDA360: FN-6.5, FN-6.6 & FN-6.7 - PARQUE DE MAQUINARIA, HORÓMETROS Y SERVICE
// Ficha técnica, avance monótono de horómetros, semáforo 25 hs y cruce opcional M5
// ==============================================================================

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  climaMaquinariaService,
  calcularEstadoService,
} from '../../services/climaMaquinariaService';
import {
  MaquinaPropia,
  TipoMaquinaria,
  EstadoMaquinaria,
  UnidadUsoMaquinaria,
  LecturaHorometro,
  RegistroServiceMaquinaria,
  TIPO_MAQUINARIA_LABELS,
} from '../../types/climaMaquinaria';
import {
  Tractor,
  Plus,
  Gauge,
  Wrench,
  History,
  Edit3,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  X,
  AlertCircle,
} from 'lucide-react';

interface Props {
  canViewFinancials?: boolean;
  onDataChange?: () => void;
}

export const ParqueMaquinariaView: React.FC<Props> = ({
  canViewFinancials = true,
  onDataChange,
}) => {
  const { tenant, user } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [maquinas, setMaquinas] = useState<MaquinaPropia[]>([]);
  const [filtroTipo, setFiltroTipo] = useState<string>('TODOS');
  const [filtroSemaforo, setFiltroSemaforo] = useState<string>('TODOS');
  const [msgOk, setMsgOk] = useState<string | null>(null);

  // Modal Alta/Edición Máquina (FN-6.5)
  const [showModalMaq, setShowModalMaq] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formMaq, setFormMaq] = useState({
    codigo: 'MAQ-01',
    nombre: '',
    tipo: 'tractor' as TipoMaquinaria,
    marca: '',
    modelo: '',
    anio: new Date().getFullYear(),
    nroChasisMotor: '',
    patente: '',
    implementosAsociados: '',
    unidadUso: 'hs' as UnidadUsoMaquinaria,
    horometroActual: 0,
    ultimoServiceHs: 0,
    intervaloServiceHs: 250,
    estado: 'operativa' as EstadoMaquinaria,
    observaciones: '',
  });

  // Modal Lectura Horómetro / Km (FN-6.6)
  const [horoMaq, setHoroMaq] = useState<MaquinaPropia | null>(null);
  const [formHoro, setFormHoro] = useState({
    fecha: new Date().toISOString().split('T')[0],
    lecturaNueva: '',
    operario: '',
    observaciones: '',
  });
  const [errorHoro, setErrorHoro] = useState<string | null>(null);

  // Modal Registrar Service Mecánico (FN-6.7)
  const [srvMaq, setSrvMaq] = useState<MaquinaPropia | null>(null);
  const [formSrv, setFormSrv] = useState({
    fecha: new Date().toISOString().split('T')[0],
    horometroAlService: '',
    tipoService: 'Service Preventivo (Aceite motor + Filtros + Engrase)',
    repuestosDetalle: '',
    costoUsd: 0,
    tallerResponsable: 'Taller Propio / Mecánico Rural',
    imputarEnFinanzasM5: false,
    observaciones: '',
  });

  // Modal Ficha e Historial (FN-6.5)
  const [fichaMaq, setFichaMaq] = useState<MaquinaPropia | null>(null);
  const [fichaTab, setFichaTab] = useState<'services' | 'lecturas'>('services');
  const [fichaServices, setFichaServices] = useState<RegistroServiceMaquinaria[]>([]);
  const [fichaLecturas, setFichaLecturas] = useState<LecturaHorometro[]>([]);

  const cargar = useCallback(async () => {
    const list = await climaMaquinariaService.obtenerMaquinaria(tenantId);
    setMaquinas(list);
  }, [tenantId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const abrirNuevaMaquina = () => {
    setEditingId(null);
    setFormMaq({
      codigo: `MAQ-${String(maquinas.length + 1).padStart(2, '0')}`,
      nombre: '',
      tipo: 'tractor',
      marca: '',
      modelo: '',
      anio: new Date().getFullYear(),
      nroChasisMotor: '',
      patente: '',
      implementosAsociados: '',
      unidadUso: 'hs',
      horometroActual: 0,
      ultimoServiceHs: 0,
      intervaloServiceHs: 250,
      estado: 'operativa',
      observaciones: '',
    });
    setShowModalMaq(true);
  };

  const abrirEditarMaquina = (m: MaquinaPropia) => {
    setEditingId(m.id);
    setFormMaq({
      codigo: m.codigo,
      nombre: m.nombre,
      tipo: m.tipo,
      marca: m.marca,
      modelo: m.modelo,
      anio: m.anio || new Date().getFullYear(),
      nroChasisMotor: m.nroChasisMotor || '',
      patente: m.patente || '',
      implementosAsociados: m.implementosAsociados || '',
      unidadUso: m.unidadUso,
      horometroActual: m.horometroActual,
      ultimoServiceHs: m.ultimoServiceHs,
      intervaloServiceHs: m.intervaloServiceHs,
      estado: m.estado,
      observaciones: m.observaciones || '',
    });
    setShowModalMaq(true);
  };

  const handleGuardarMaquina = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formMaq.nombre.trim() || !formMaq.marca.trim()) return;
    await climaMaquinariaService.guardarMaquina(tenantId, formMaq, editingId || undefined);
    setShowModalMaq(false);
    setMsgOk(editingId ? `Ficha de "${formMaq.nombre}" actualizada.` : `Máquina "${formMaq.nombre}" incorporada al parque.`);
    await cargar();
    onDataChange?.();
  };

  const handleEliminarMaquina = async (m: MaquinaPropia) => {
    if (!window.confirm(`¿Dar de baja "${m.nombre}" del parque de maquinaria?`)) return;
    await climaMaquinariaService.eliminarMaquina(tenantId, m.id);
    await cargar();
    onDataChange?.();
  };

  const abrirModalHorometro = (m: MaquinaPropia) => {
    setHoroMaq(m);
    setErrorHoro(null);
    setFormHoro({
      fecha: new Date().toISOString().split('T')[0],
      lecturaNueva: String(m.horometroActual),
      operario: user?.nombreCompleto || 'Tractorista',
      observaciones: '',
    });
  };

  const handleGuardarHorometro = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!horoMaq) return;
    setErrorHoro(null);
    try {
      const nuevaLect = parseFloat(formHoro.lecturaNueva);
      const res = await climaMaquinariaService.registrarLecturaHorometro(tenantId, horoMaq, {
        fecha: formHoro.fecha,
        lecturaNueva: nuevaLect,
        operario: formHoro.operario,
        observaciones: formHoro.observaciones,
      });
      setHoroMaq(null);
      setMsgOk(
        `Horómetro de "${horoMaq.nombre}" actualizado a ${res.lecturaNueva.toLocaleString('es-AR')} ${res.unidadUso} (+${res.deltaUso} ${res.unidadUso}).`
      );
      await cargar();
      onDataChange?.();
    } catch (err: unknown) {
      setErrorHoro((err as Error).message || 'Error al registrar lectura.');
    }
  };

  const abrirModalService = (m: MaquinaPropia) => {
    setSrvMaq(m);
    setFormSrv({
      fecha: new Date().toISOString().split('T')[0],
      horometroAlService: String(m.horometroActual),
      tipoService: `Service Preventivo ${m.intervaloServiceHs} ${m.unidadUso} — Aceite, filtros y engrase`,
      repuestosDetalle: '',
      costoUsd: 0,
      tallerResponsable: 'Taller Propio / Mecánico Rural',
      imputarEnFinanzasM5: false,
      observaciones: '',
    });
  };

  const handleGuardarService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!srvMaq || !formSrv.tipoService.trim() || !formSrv.repuestosDetalle.trim()) return;
    const res = await climaMaquinariaService.registrarServiceMaquinaria(tenantId, srvMaq, {
      fecha: formSrv.fecha,
      horometroAlService: parseFloat(formSrv.horometroAlService) || srvMaq.horometroActual,
      tipoService: formSrv.tipoService,
      repuestosDetalle: formSrv.repuestosDetalle,
      costoUsd: canViewFinancials ? Number(formSrv.costoUsd) || 0 : 0,
      tallerResponsable: formSrv.tallerResponsable,
      imputarEnFinanzasM5: canViewFinancials && formSrv.imputarEnFinanzasM5,
      observaciones: formSrv.observaciones,
      usuarioRegistro: user?.nombreCompleto || 'Administrador',
    });
    setSrvMaq(null);
    setMsgOk(
      `Service registrado en "${srvMaq.nombre}" a los ${res.horometroAlService} ${srvMaq.unidadUso}. Contador preventivo reiniciado.${
        res.imputadoFinanzasM5 ? ' Gasto imputado en Finanzas M5 (Maquinaria).' : ''
      }`
    );
    await cargar();
    onDataChange?.();
  };

  const abrirFichaHistorial = async (m: MaquinaPropia) => {
    setFichaMaq(m);
    setFichaTab('services');
    const [srvs, lecs] = await Promise.all([
      climaMaquinariaService.obtenerServicesMaquinaria(tenantId, m.id),
      climaMaquinariaService.obtenerLecturasHorometro(tenantId, m.id),
    ]);
    setFichaServices(srvs);
    setFichaLecturas(lecs);
  };

  const enriquecidas = maquinas.map((m) => ({
    ...m,
    calc: calcularEstadoService(m),
  }));

  const filtradas = enriquecidas.filter((m) => {
    if (filtroTipo !== 'TODOS' && m.tipo !== filtroTipo) return false;
    if (filtroSemaforo !== 'TODOS' && m.calc.semaforo !== filtroSemaforo) return false;
    return true;
  });

  const vencidos = enriquecidas.filter((m) => m.calc.semaforo === 'vencido');
  const proximos = enriquecidas.filter((m) => m.calc.semaforo === 'proximo');
  const operativas = enriquecidas.filter((m) => m.estado === 'operativa').length;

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

      {/* Alerta Preventiva Destacada (FN-6.7) */}
      {(vencidos.length > 0 || proximos.length > 0) && (
        <div className="p-4 rounded-2xl bg-[#C65B50]/10 border border-[#C65B50]/30 space-y-1.5 text-xs">
          <div className="flex items-center gap-2 font-black text-[#C65B50]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Alertas de Mantenimiento Preventivo (FN-6.7): {vencidos.length} service(s) vencido(s) y {proximos.length} próximo(s) (≤ 25 hs / 500 km)
            </span>
          </div>
          <p className="text-[#24382C]">
            Equipos en alerta:{' '}
            {[...vencidos, ...proximos]
              .map(
                (m) =>
                  `${m.nombre} (${
                    m.calc.horasRestantes <= 0
                      ? `VENCIDO por ${Math.abs(m.calc.horasRestantes)} ${m.unidadUso}`
                      : `faltan ${m.calc.horasRestantes} ${m.unidadUso}`
                  })`
              )
              .join(' • ')}
          </p>
        </div>
      )}

      {/* KPIs Flota */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[10px] font-bold uppercase text-[#74796D]">Parque Total</span>
          <div className="text-2xl font-black font-mono text-[#24382C] mt-1">{maquinas.length}</div>
          <span className="text-xs text-[#74796D]">{operativas} operativa(s)</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[10px] font-bold uppercase text-[#74796D]">Service Al Día</span>
          <div className="text-2xl font-black font-mono text-[#38845A] mt-1">
            {enriquecidas.filter((m) => m.calc.semaforo === 'ok').length}
          </div>
          <span className="text-xs text-[#74796D]">&gt; 25 hs / 500 km restantes</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[10px] font-bold uppercase text-[#74796D]">Próximos a Service</span>
          <div className="text-2xl font-black font-mono text-[#D9A441] mt-1">{proximos.length}</div>
          <span className="text-xs text-[#74796D]">Semáforo Amarillo (≤ 25 hs)</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[10px] font-bold uppercase text-[#74796D]">Services Vencidos</span>
          <div className="text-2xl font-black font-mono text-[#C65B50] mt-1">{vencidos.length}</div>
          <span className="text-xs text-[#74796D]">Semáforo Rojo (atención inmediata)</span>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={filtroTipo}
            onChange={(e) => setFiltroTipo(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-semibold text-[#24382C]"
          >
            <option value="TODOS">Todos los equipos</option>
            {Object.entries(TIPO_MAQUINARIA_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select
            value={filtroSemaforo}
            onChange={(e) => setFiltroSemaforo(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-semibold text-[#24382C]"
          >
            <option value="TODOS">Todos los estados de service</option>
            <option value="vencido">Solo Services Vencidos (Rojo)</option>
            <option value="proximo">Solo Próximos (Amarillo)</option>
            <option value="ok">Al Día (Verde)</option>
          </select>
        </div>

        <button
          onClick={abrirNuevaMaquina}
          className="px-4 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
        >
          <Plus className="w-4 h-4" />
          Registrar Máquina Propia
        </button>
      </div>

      {/* Grilla de Maquinaria */}
      {filtradas.length === 0 ? (
        <div className="bg-white p-12 rounded-3xl border border-dashed border-[#DDDCD1] text-center space-y-2">
          <Tractor className="w-9 h-9 text-[#83A653] mx-auto opacity-60" />
          <p className="text-sm font-bold text-[#24382C]">Sin maquinaria cargada</p>
          <p className="text-xs text-[#74796D]">
            Registrá tus tractores, cosechadoras, pulverizadoras y camionetas para controlar horómetros y evitar roturas de motor.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtradas.map((m) => {
            const sem = m.calc.semaforo;
            const borderCls =
              sem === 'vencido'
                ? 'border-l-4 border-l-[#C65B50] border-[#DDDCD1]'
                : sem === 'proximo'
                  ? 'border-l-4 border-l-[#D9A441] border-[#DDDCD1]'
                  : 'border-[#DDDCD1]';

            const badgeCls =
              sem === 'vencido'
                ? 'bg-[#C65B50] text-white'
                : sem === 'proximo'
                  ? 'bg-[#D9A441]/20 text-[#9A6F1F] border border-[#D9A441]/40'
                  : 'bg-[#38845A]/15 text-[#38845A] border border-[#38845A]/30';

            const badgeText =
              sem === 'vencido'
                ? `SERVICE VENCIDO (${Math.abs(m.calc.horasRestantes)} ${m.unidadUso})`
                : sem === 'proximo'
                  ? `Service en ${m.calc.horasRestantes} ${m.unidadUso}`
                  : `Al día (${m.calc.horasRestantes} ${m.unidadUso} rest.)`;

            return (
              <div
                key={m.id}
                className={`bg-white p-5 rounded-3xl border shadow-sm space-y-4 ${borderCls}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded bg-[#E9E5D9] text-[#24382C] font-mono text-[10px] font-bold">
                        {m.codigo}
                      </span>
                      <span className="text-[11px] font-bold text-[#536747]">
                        {TIPO_MAQUINARIA_LABELS[m.tipo]}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#F7F7F2] border border-[#DDDCD1] text-[#74796D] capitalize">
                        {m.estado.replace('_', ' ')}
                      </span>
                    </div>
                    <h4 className="text-base font-black text-[#24382C] mt-1">{m.nombre}</h4>
                    <p className="text-xs text-[#74796D]">
                      {m.marca} {m.modelo} {m.anio ? `(${m.anio})` : ''}{' '}
                      {m.patente ? `• Patente: ${m.patente}` : ''}
                    </p>
                  </div>
                  <span className={`px-2.5 py-1 rounded-full text-[10px] font-black shrink-0 ${badgeCls}`}>
                    {badgeText}
                  </span>
                </div>

                {/* Bloque Horómetro & Progreso Preventivo */}
                <div className="bg-[#F7F7F2] p-3.5 rounded-2xl border border-[#E9E5D9] space-y-2 text-xs">
                  <div className="grid grid-cols-3 gap-2 font-mono">
                    <div>
                      <span className="text-[10px] text-[#74796D] block uppercase">Actual</span>
                      <strong className="text-sm text-[#24382C]">
                        {m.horometroActual.toLocaleString('es-AR')} {m.unidadUso}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#74796D] block uppercase">Últ. Service</span>
                      <strong className="text-[#536747]">
                        {m.ultimoServiceHs.toLocaleString('es-AR')} {m.unidadUso}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#74796D] block uppercase">Próx. Service</span>
                      <strong className="text-[#24382C]">
                        {m.calc.proximoServiceEn.toLocaleString('es-AR')} {m.unidadUso}
                      </strong>
                    </div>
                  </div>
                  <div className="h-2 w-full bg-[#E9E5D9] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        sem === 'vencido'
                          ? 'bg-[#C65B50]'
                          : sem === 'proximo'
                            ? 'bg-[#D9A441]'
                            : 'bg-[#83A653]'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(4, m.calc.porcentajeConsumido))}%` }}
                    />
                  </div>
                  {m.implementosAsociados && (
                    <div className="text-[11px] text-[#74796D]">
                      <strong>Implementos:</strong> {m.implementosAsociados}
                    </div>
                  )}
                </div>

                {/* Acciones Operativas */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      onClick={() => abrirModalHorometro(m)}
                      className="px-3 py-1.5 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white text-[11px] font-bold flex items-center gap-1"
                    >
                      <Gauge className="w-3.5 h-3.5 text-[#83A653]" />
                      + Horómetro / Km
                    </button>
                    <button
                      onClick={() => abrirModalService(m)}
                      className="px-3 py-1.5 rounded-xl bg-[#83A653] hover:bg-[#38845A] text-white text-[11px] font-bold flex items-center gap-1"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      Registrar Service
                    </button>
                    <button
                      onClick={() => abrirFichaHistorial(m)}
                      className="px-3 py-1.5 rounded-xl bg-[#F7F7F2] hover:bg-[#E9E5D9] border border-[#DDDCD1] text-[#24382C] text-[11px] font-bold flex items-center gap-1"
                    >
                      <History className="w-3.5 h-3.5" />
                      Historial
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => abrirEditarMaquina(m)}
                      className="p-1.5 rounded-lg bg-[#F7F7F2] hover:bg-[#E9E5D9] border border-[#DDDCD1] text-[#536747]"
                      title="Editar Ficha Técnica"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleEliminarMaquina(m)}
                      className="p-1.5 rounded-lg bg-[#C65B50]/10 hover:bg-[#C65B50] text-[#C65B50] hover:text-white"
                      title="Dar de baja"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL ALTA / EDICIÓN MÁQUINA (FN-6.5) */}
      {showModalMaq && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#DDDCD1] shadow-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E9E5D9] pb-3">
              <h3 className="text-base font-black text-[#24382C]">
                {editingId ? 'Editar Ficha Técnica de Máquina' : 'Alta de Maquinaria Propia (FN-6.5)'}
              </h3>
              <button onClick={() => setShowModalMaq(false)}>
                <X className="w-4 h-4 text-[#74796D]" />
              </button>
            </div>
            <form onSubmit={handleGuardarMaquina} className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Código *</label>
                  <input
                    required
                    value={formMaq.codigo}
                    onChange={(e) => setFormMaq({ ...formMaq, codigo: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-bold text-[#24382C] mb-1">Nombre / Identificador *</label>
                  <input
                    required
                    value={formMaq.nombre}
                    onChange={(e) => setFormMaq({ ...formMaq, nombre: e.target.value })}
                    placeholder="Ej: Tractor John Deere 7200R"
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Tipo</label>
                  <select
                    value={formMaq.tipo}
                    onChange={(e) => {
                      const t = e.target.value as TipoMaquinaria;
                      setFormMaq({
                        ...formMaq,
                        tipo: t,
                        unidadUso: t === 'camioneta' ? 'km' : 'hs',
                        intervaloServiceHs: t === 'camioneta' ? 10000 : 250,
                      });
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  >
                    {Object.entries(TIPO_MAQUINARIA_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Marca *</label>
                  <input
                    required
                    value={formMaq.marca}
                    onChange={(e) => setFormMaq({ ...formMaq, marca: e.target.value })}
                    placeholder="John Deere / Case / Pla"
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Modelo *</label>
                  <input
                    required
                    value={formMaq.modelo}
                    onChange={(e) => setFormMaq({ ...formMaq, modelo: e.target.value })}
                    placeholder="7200R / Axial Flow 8230"
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Año</label>
                  <input
                    type="number"
                    value={formMaq.anio}
                    onChange={(e) => setFormMaq({ ...formMaq, anio: parseInt(e.target.value, 10) || 2020 })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">N° Chasis / Motor</label>
                  <input
                    value={formMaq.nroChasisMotor}
                    onChange={(e) => setFormMaq({ ...formMaq, nroChasisMotor: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Patente / Dominio</label>
                  <input
                    value={formMaq.patente}
                    onChange={(e) => setFormMaq({ ...formMaq, patente: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono uppercase"
                  />
                </div>
              </div>

              <div className="grid grid-cols-4 gap-3 pt-2 border-t border-[#E9E5D9]">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Unidad</label>
                  <select
                    value={formMaq.unidadUso}
                    onChange={(e) => setFormMaq({ ...formMaq, unidadUso: e.target.value as UnidadUsoMaquinaria })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  >
                    <option value="hs">Horas (hs)</option>
                    <option value="km">Kilómetros (km)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Lectura Actual</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={formMaq.horometroActual}
                    onChange={(e) => setFormMaq({ ...formMaq, horometroActual: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Último Service</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={formMaq.ultimoServiceHs}
                    onChange={(e) => setFormMaq({ ...formMaq, ultimoServiceHs: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Intervalo Service</label>
                  <input
                    type="number"
                    min="1"
                    step="10"
                    value={formMaq.intervaloServiceHs}
                    onChange={(e) => setFormMaq({ ...formMaq, intervaloServiceHs: parseFloat(e.target.value) || 250 })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Implementos Asociados</label>
                  <input
                    value={formMaq.implementosAsociados}
                    onChange={(e) => setFormMaq({ ...formMaq, implementosAsociados: e.target.value })}
                    placeholder="Ej: Sembradora Crucianelli 16 surcos"
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Estado Operativo</label>
                  <select
                    value={formMaq.estado}
                    onChange={(e) => setFormMaq({ ...formMaq, estado: e.target.value as EstadoMaquinaria })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  >
                    <option value="operativa">Operativa</option>
                    <option value="en_taller">En Taller</option>
                    <option value="fuera_de_servicio">Fuera de Servicio</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E9E5D9]">
                <button
                  type="button"
                  onClick={() => setShowModalMaq(false)}
                  className="px-4 py-2 rounded-xl border border-[#DDDCD1] text-[#74796D] font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white font-bold"
                >
                  Guardar Máquina
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL LECTURA DE HORÓMETRO / KM (FN-6.6 CON AVANCE MONÓTONO) */}
      {horoMaq && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#DDDCD1] shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E9E5D9] pb-3">
              <div>
                <h3 className="text-base font-black text-[#24382C]">Reportar Horómetro / Km (FN-6.6)</h3>
                <p className="text-xs text-[#74796D]">
                  {horoMaq.nombre} &bull; Última lectura:{' '}
                  <strong className="font-mono">{horoMaq.horometroActual} {horoMaq.unidadUso}</strong>
                </p>
              </div>
              <button onClick={() => setHoroMaq(null)}>
                <X className="w-4 h-4 text-[#74796D]" />
              </button>
            </div>

            <form onSubmit={handleGuardarHorometro} className="space-y-3 text-xs">
              {errorHoro && (
                <div className="p-3 rounded-xl bg-[#C65B50]/10 border border-[#C65B50]/30 text-[#C65B50] font-semibold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorHoro}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Fecha *</label>
                  <input
                    type="date"
                    required
                    value={formHoro.fecha}
                    onChange={(e) => setFormHoro({ ...formHoro, fecha: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">
                    Nueva Lectura ({horoMaq.unidadUso}) *
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    required
                    value={formHoro.lecturaNueva}
                    onChange={(e) => {
                      setFormHoro({ ...formHoro, lecturaNueva: e.target.value });
                      setErrorHoro(null);
                    }}
                    className="w-full px-3 py-2 rounded-xl border-2 border-[#83A653] bg-white font-mono font-black text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#24382C] mb-1">Operario / Tractorista *</label>
                <input
                  required
                  value={formHoro.operario}
                  onChange={(e) => setFormHoro({ ...formHoro, operario: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                />
              </div>

              <div>
                <label className="block font-bold text-[#24382C] mb-1">Observaciones</label>
                <input
                  value={formHoro.observaciones}
                  onChange={(e) => setFormHoro({ ...formHoro, observaciones: e.target.value })}
                  placeholder="Ej: Cierre de semana siembra Lote 2"
                  className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                />
              </div>

              <div className="p-2.5 rounded-xl bg-[#F7F7F2] border border-[#DDDCD1] text-[11px] text-[#74796D]">
                Validación monótona activa: el sistema rechazará cualquier lectura inferior a{' '}
                <strong className="font-mono text-[#24382C]">
                  {horoMaq.horometroActual} {horoMaq.unidadUso}
                </strong>.
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setHoroMaq(null)}
                  className="px-4 py-2 rounded-xl border border-[#DDDCD1] text-[#74796D] font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white font-bold"
                >
                  Asentar Lectura
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL REGISTRAR SERVICE MECÁNICO (FN-6.7 + CRUCE OPCIONAL M5) */}
      {srvMaq && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#DDDCD1] shadow-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E9E5D9] pb-3">
              <div>
                <h3 className="text-base font-black text-[#24382C]">Registrar Service Mecánico (FN-6.7)</h3>
                <p className="text-xs text-[#74796D]">
                  {srvMaq.nombre} &bull; Reinicia intervalo cada {srvMaq.intervaloServiceHs} {srvMaq.unidadUso}
                </p>
              </div>
              <button onClick={() => setSrvMaq(null)}>
                <X className="w-4 h-4 text-[#74796D]" />
              </button>
            </div>

            <form onSubmit={handleGuardarService} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Fecha Service *</label>
                  <input
                    type="date"
                    required
                    value={formSrv.fecha}
                    onChange={(e) => setFormSrv({ ...formSrv, fecha: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">
                    Lectura al Service ({srvMaq.unidadUso}) *
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    required
                    value={formSrv.horometroAlService}
                    onChange={(e) => setFormSrv({ ...formSrv, horometroAlService: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#24382C] mb-1">Tipo / Descripción del Service *</label>
                <input
                  required
                  value={formSrv.tipoService}
                  onChange={(e) => setFormSrv({ ...formSrv, tipoService: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                />
              </div>

              <div>
                <label className="block font-bold text-[#24382C] mb-1">Repuestos y Fluidos Colocados *</label>
                <textarea
                  required
                  rows={2}
                  value={formSrv.repuestosDetalle}
                  onChange={(e) => setFormSrv({ ...formSrv, repuestosDetalle: e.target.value })}
                  placeholder="Ej: 24 lt Aceite 15W40, Filtro aceite JD RE504836, Filtro aire primario/secundario..."
                  className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Taller / Responsable *</label>
                  <input
                    required
                    value={formSrv.tallerResponsable}
                    onChange={(e) => setFormSrv({ ...formSrv, tallerResponsable: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  />
                </div>
                {canViewFinancials && (
                  <div>
                    <label className="block font-bold text-[#24382C] mb-1">Costo Total (USD)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={formSrv.costoUsd}
                      onChange={(e) => setFormSrv({ ...formSrv, costoUsd: parseFloat(e.target.value) || 0 })}
                      className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono font-bold"
                    />
                  </div>
                )}
              </div>

              {/* Integración opcional M6 -> M5 (solo visible con FN-1.3) */}
              {canViewFinancials && (
                <label className="flex items-center gap-2 p-3 rounded-xl bg-[#83A653]/10 border border-[#83A653]/30 cursor-pointer font-bold text-[#24382C]">
                  <input
                    type="checkbox"
                    checked={formSrv.imputarEnFinanzasM5}
                    onChange={(e) => setFormSrv({ ...formSrv, imputarEnFinanzasM5: e.target.checked })}
                    className="accent-[#24382C]"
                  />
                  <span>Registrar también este costo como comprobante en Finanzas (M5 — Centro de Costo: Maquinaria)</span>
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E9E5D9]">
                <button
                  type="button"
                  onClick={() => setSrvMaq(null)}
                  className="px-4 py-2 rounded-xl border border-[#DDDCD1] text-[#74796D] font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white font-bold"
                >
                  Confirmar Service
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL FICHA TÉCNICA E HISTORIAL DE SERVICES / LECTURAS (FN-6.5) */}
      {fichaMaq && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#DDDCD1] shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="p-5 bg-[#24382C] text-white flex items-center justify-between">
              <div>
                <span className="text-[10px] font-mono uppercase text-[#E9E5D9]/80">
                  {fichaMaq.codigo} &bull; {TIPO_MAQUINARIA_LABELS[fichaMaq.tipo]}
                </span>
                <h3 className="text-base font-black">{fichaMaq.nombre}</h3>
                <p className="text-xs text-[#E9E5D9]/80">
                  {fichaMaq.marca} {fichaMaq.modelo} {fichaMaq.nroChasisMotor ? `• Chasis/Motor: ${fichaMaq.nroChasisMotor}` : ''}
                </p>
              </div>
              <button onClick={() => setFichaMaq(null)} className="text-white/80 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 border-b border-[#E9E5D9] flex items-center gap-2 text-xs font-bold">
              <button
                onClick={() => setFichaTab('services')}
                className={`px-3.5 py-1.5 rounded-xl ${
                  fichaTab === 'services' ? 'bg-[#83A653] text-white' : 'bg-[#F7F7F2] text-[#24382C]'
                }`}
              >
                Services y Repuestos ({fichaServices.length})
              </button>
              <button
                onClick={() => setFichaTab('lecturas')}
                className={`px-3.5 py-1.5 rounded-xl ${
                  fichaTab === 'lecturas' ? 'bg-[#83A653] text-white' : 'bg-[#F7F7F2] text-[#24382C]'
                }`}
              >
                Lecturas de Horómetro ({fichaLecturas.length})
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-3 text-xs">
              {fichaTab === 'services' ? (
                fichaServices.length === 0 ? (
                  <p className="text-center py-8 text-[#74796D]">Sin services mecánicos registrados aún.</p>
                ) : (
                  fichaServices.map((s) => (
                    <div key={s.id} className="p-4 rounded-2xl bg-[#F7F7F2] border border-[#DDDCD1] space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-[#24382C]">{s.tipoService}</strong>
                        <span className="font-mono text-[#74796D]">
                          {s.fecha} • {s.horometroAlService} {fichaMaq.unidadUso}
                        </span>
                      </div>
                      <p className="text-[#536747]">
                        <strong>Repuestos:</strong> {s.repuestosDetalle}
                      </p>
                      <div className="flex items-center justify-between text-[11px] text-[#74796D] pt-1">
                        <span>Taller: {s.tallerResponsable}</span>
                        {canViewFinancials && (
                          <strong className="font-mono text-[#38845A]">
                            USD {s.costoUsd.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                            {s.imputadoFinanzasM5 ? ' • Imputado M5' : ''}
                          </strong>
                        )}
                      </div>
                    </div>
                  ))
                )
              ) : fichaLecturas.length === 0 ? (
                <p className="text-center py-8 text-[#74796D]">Sin lecturas históricas de horómetro aún.</p>
              ) : (
                fichaLecturas.map((l) => (
                  <div
                    key={l.id}
                    className="p-3 rounded-xl bg-[#F7F7F2] border border-[#DDDCD1] flex items-center justify-between"
                  >
                    <div>
                      <span className="font-mono font-bold text-[#24382C]">{l.fecha}</span>
                      <span className="text-[#74796D] ml-2">Operario: {l.operario}</span>
                      {l.observaciones && <p className="text-[11px] text-[#74796D]">{l.observaciones}</p>}
                    </div>
                    <div className="text-right font-mono">
                      <strong className="text-[#24382C]">
                        {l.lecturaAnterior} → {l.lecturaNueva} {l.unidadUso}
                      </strong>
                      <span className="block text-[10px] text-[#38845A] font-bold">
                        +{l.deltaUso} {l.unidadUso}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
