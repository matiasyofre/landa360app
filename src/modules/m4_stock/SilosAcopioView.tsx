// ==============================================================================
// LANDA360: FN-4.1 - GESTIÓN DE SILOS FIJOS Y SILOBOLSAS
// Alta/edición, barra gráfica de ocupación, monitoreo humedad/temp y extracción parcial
// ==============================================================================

import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { stockService, calcularEstadoSilo } from '../../services/stockService';
import {
  SiloAcopio,
  CultivoGrano,
  TipoSilo,
  CULTIVOS_GRANOS_LIST,
  TABLA_SAGYP,
} from '../../types/stock';
import {
  Warehouse,
  Plus,
  Thermometer,
  Droplets,
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Trash2,
  ArrowDownCircle,
  X,
  MapPin,
  Calendar,
} from 'lucide-react';

interface Props {
  onNavigateMovimientos?: (siloId: string) => void;
  onDataChange?: () => void;
}

const TIPO_LABELS: Record<TipoSilo, string> = {
  silobolsa: 'Silobolsa',
  silo_chapa: 'Silo Fijo de Chapa',
  celda: 'Celda de Acopio',
  tolva_acopio: 'Tolva / Semillero',
};

export const SilosAcopioView: React.FC<Props> = ({ onNavigateMovimientos, onDataChange }) => {
  const { tenant, user } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [silos, setSilos] = useState<SiloAcopio[]>([]);
  const [filtroCultivo, setFiltroCultivo] = useState<string>('TODOS');
  const [filtroTipo, setFiltroTipo] = useState<string>('TODOS');
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Modal extracción parcial rápida (Criterio QA FN-4.1)
  const [extraccionSilo, setExtraccionSilo] = useState<SiloAcopio | null>(null);
  const [extraccionTn, setExtraccionTn] = useState<string>('');
  const [extraccionDestino, setExtraccionDestino] = useState<string>('');
  const [extraccionCartaPorte, setExtraccionCartaPorte] = useState<string>('');

  // Form state
  const [form, setForm] = useState({
    codigo: '',
    nombre: '',
    tipo: 'silobolsa' as TipoSilo,
    cultivo: 'Soja' as CultivoGrano,
    campana: '2025/2026',
    ubicacion: '',
    capacidadTn: 200,
    toneladasActuales: 185,
    humedadPct: 13.5,
    temperaturaC: 19.5,
    fechaEmbolsado: new Date().toISOString().split('T')[0],
    calidadGrado: 'Grado 2',
    observaciones: '',
  });

  const cargar = async () => {
    const data = await stockService.obtenerSilos(tenantId);
    setSilos(data);
  };

  useEffect(() => {
    cargar();
  }, [tenantId]);

  const abrirNuevo = () => {
    const num = String(silos.length + 1).padStart(2, '0');
    setEditingId(null);
    setForm({
      codigo: `SB-2026-${num}`,
      nombre: `Silobolsa #${num}`,
      tipo: 'silobolsa',
      cultivo: 'Soja',
      campana: '2025/2026',
      ubicacion: 'Lote Principal / Casco',
      capacidadTn: 200,
      toneladasActuales: 180,
      humedadPct: 13.5,
      temperaturaC: 19.0,
      fechaEmbolsado: new Date().toISOString().split('T')[0],
      calidadGrado: 'Grado 2',
      observaciones: '',
    });
    setShowModal(true);
  };

  const abrirEditar = (s: SiloAcopio) => {
    setEditingId(s.id);
    setForm({
      codigo: s.codigo,
      nombre: s.nombre,
      tipo: s.tipo,
      cultivo: s.cultivo,
      campana: s.campana,
      ubicacion: s.ubicacion,
      capacidadTn: s.capacidadTn,
      toneladasActuales: s.toneladasActuales,
      humedadPct: s.humedadPct,
      temperaturaC: s.temperaturaC,
      fechaEmbolsado: s.fechaEmbolsado,
      calidadGrado: s.calidadGrado,
      observaciones: s.observaciones || '',
    });
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.codigo.trim() || !form.nombre.trim()) return;
    await stockService.guardarSilo(tenantId, {
      ...form,
      id: editingId || undefined,
    });
    setShowModal(false);
    await cargar();
    onDataChange?.();
  };

  const handleEliminar = async (s: SiloAcopio) => {
    if (!window.confirm(`¿Dar de baja la unidad de acopio "${s.nombre}" (${s.codigo})?`)) return;
    await stockService.eliminarSilo(tenantId, s.id);
    await cargar();
    onDataChange?.();
  };

  const handleExtraccionParcial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extraccionSilo) return;
    const tn = parseFloat(extraccionTn);
    if (isNaN(tn) || tn <= 0) return;

    await stockService.registrarMovimientoGrano(tenantId, {
      siloId: extraccionSilo.id,
      tipoMovimiento: 'extraccion_parcial',
      fecha: new Date().toISOString().split('T')[0],
      cartaPorte: extraccionCartaPorte || undefined,
      origenDestino: extraccionDestino.trim() || 'Extracción parcial a camión / planta',
      pesoBrutoKg: tn * 1000,
      taraKg: 0,
      // Extracción física directa en toneladas (sin merma de secado adicional para coincidir 1:1 con el saldo previsualizado)
      humedadPct: TABLA_SAGYP[extraccionSilo.cultivo].humedadBasePct,
      zarandaPct: 0,
      usuarioRegistro: user?.nombreCompleto || 'Encargado de Silos',
      observaciones: `Extracción parcial física trazada sobre ${extraccionSilo.codigo} (Humedad silo: ${extraccionSilo.humedadPct}%)`,
    });

    setExtraccionSilo(null);
    setExtraccionTn('');
    setExtraccionDestino('');
    setExtraccionCartaPorte('');
    await cargar();
    onDataChange?.();
  };

  const silosFiltrados = silos.filter((s) => {
    if (filtroCultivo !== 'TODOS' && s.cultivo !== filtroCultivo) return false;
    if (filtroTipo !== 'TODOS' && s.tipo !== filtroTipo) return false;
    return true;
  });

  const totalTn = silosFiltrados.reduce((acc, s) => acc + s.toneladasActuales, 0);
  const totalCapacidad = silosFiltrados.reduce((acc, s) => acc + s.capacidadTn, 0);
  const ocupacionGlobal = totalCapacidad > 0 ? (totalTn / totalCapacidad) * 100 : 0;
  const alertasCount = silosFiltrados.filter(
    (s) => s.estadoConservacion !== 'optimo' && s.estadoConservacion !== 'vacio'
  ).length;

  const estadoBadge = (estado: SiloAcopio['estadoConservacion']) => {
    switch (estado) {
      case 'optimo':
        return { label: 'Conservación Óptima', cls: 'bg-[#38845A]/15 text-[#38845A] border-[#38845A]/30' };
      case 'alerta_humedad':
        return { label: 'Alerta Humedad', cls: 'bg-[#D9A441]/15 text-[#9A6F1F] border-[#D9A441]/40' };
      case 'alerta_temperatura':
        return { label: 'Alerta Temperatura', cls: 'bg-[#D9A441]/15 text-[#9A6F1F] border-[#D9A441]/40' };
      case 'critico':
        return { label: 'Estado Crítico', cls: 'bg-[#C65B50]/15 text-[#C65B50] border-[#C65B50]/40' };
      default:
        return { label: 'Vacío / Disponible', cls: 'bg-[#E9E5D9] text-[#74796D] border-[#DDDCD1]' };
    }
  };

  const estadoPreview = calcularEstadoSilo(
    form.toneladasActuales,
    form.cultivo,
    form.humedadPct,
    form.temperaturaC
  );

  return (
    <div className="space-y-6">
      {/* KPIs Acopio */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[11px] font-bold uppercase text-[#74796D]">Unidades de Acopio</span>
          <div className="text-2xl font-black text-[#24382C] font-mono mt-1">{silosFiltrados.length}</div>
          <span className="text-xs text-[#74796D]">Silos chapa y silobolsas activos</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[11px] font-bold uppercase text-[#74796D]">Cereal Acopiado</span>
          <div className="text-2xl font-black text-[#38845A] font-mono mt-1">
            {totalTn.toLocaleString('es-AR', { maximumFractionDigits: 1 })} tn
          </div>
          <span className="text-xs text-[#74796D]">
            Capacidad instalada: {totalCapacidad.toLocaleString('es-AR')} tn
          </span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[11px] font-bold uppercase text-[#74796D]">Ocupación Física</span>
          <div className="text-2xl font-black text-[#24382C] font-mono mt-1">
            {ocupacionGlobal.toFixed(1)}%
          </div>
          <div className="w-full h-2 bg-[#E9E5D9] rounded-full mt-2 overflow-hidden">
            <div
              className="h-full bg-[#83A653] rounded-full transition-all"
              style={{ width: `${Math.min(100, ocupacionGlobal)}%` }}
            />
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[11px] font-bold uppercase text-[#74796D]">Alertas de Conservación</span>
          <div
            className={`text-2xl font-black font-mono mt-1 ${
              alertasCount > 0 ? 'text-[#C65B50]' : 'text-[#38845A]'
            }`}
          >
            {alertasCount}
          </div>
          <span className="text-xs text-[#74796D]">
            {alertasCount > 0 ? 'Requieren revisión de humedad/temp' : 'Sin anomalías detectadas'}
          </span>
        </div>
      </div>

      {/* Toolbar de Filtros y Alta */}
      <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filtroCultivo}
            onChange={(e) => setFiltroCultivo(e.target.value)}
            className="text-xs font-semibold bg-[#F7F7F2] border border-[#DDDCD1] rounded-xl px-3 py-2 text-[#24382C]"
          >
            <option value="TODOS">Todos los cultivos</option>
            {CULTIVOS_GRANOS_LIST.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={filtroTipo}
            onChange={(e) => setFiltroTipo(e.target.value)}
            className="text-xs font-semibold bg-[#F7F7F2] border border-[#DDDCD1] rounded-xl px-3 py-2 text-[#24382C]"
          >
            <option value="TODOS">Todos los tipos</option>
            <option value="silobolsa">Silobolsas</option>
            <option value="silo_chapa">Silos Fijos de Chapa</option>
            <option value="celda">Celdas de Acopio</option>
            <option value="tolva_acopio">Tolvas / Semilleros</option>
          </select>
        </div>

        <button
          onClick={abrirNuevo}
          className="px-4 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white text-xs font-bold flex items-center gap-2 transition-colors shadow-sm"
        >
          <Plus className="w-4 h-4" />
          Nuevo Silo / Silobolsa
        </button>
      </div>

      {/* Grilla de Silos y Silobolsas */}
      {silosFiltrados.length === 0 ? (
        <div className="bg-white p-12 rounded-3xl border border-dashed border-[#DDDCD1] text-center space-y-3">
          <Warehouse className="w-12 h-12 text-[#83A653] mx-auto opacity-60" />
          <h3 className="text-base font-bold text-[#24382C]">Sin unidades de acopio registradas</h3>
          <p className="text-xs text-[#74796D] max-w-md mx-auto">
            Cargá tus silobolsas y silos de chapa con cultivo, toneladas, humedad y temperatura para habilitar el control de conservación y valuación Pizarra Rosario.
          </p>
          <button
            onClick={abrirNuevo}
            className="px-4 py-2 rounded-xl bg-[#83A653] text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Registrar Primer Silo / Silobolsa
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {silosFiltrados.map((s) => {
            const pct = s.capacidadTn > 0 ? Math.min(100, (s.toneladasActuales / s.capacidadTn) * 100) : 0;
            const badge = estadoBadge(s.estadoConservacion);
            const param = TABLA_SAGYP[s.cultivo];
            const humedadAlta = s.humedadPct > param.humedadMaxSeguraSilo;
            const tempAlta = s.temperaturaC >= 25;

            return (
              <div
                key={s.id}
                className="bg-white rounded-2xl border border-[#DDDCD1] shadow-sm p-5 flex flex-col justify-between gap-4 hover:border-[#83A653] transition-colors"
              >
                <div className="space-y-3">
                  {/* Cabecera tarjeta */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-[#24382C] text-white">
                          {s.codigo}
                        </span>
                        <span
                          className="text-[11px] font-bold px-2 py-0.5 rounded text-white"
                          style={{ backgroundColor: param.colorHex }}
                        >
                          {s.cultivo}
                        </span>
                      </div>
                      <h3 className="text-sm font-extrabold text-[#24382C] mt-1.5">{s.nombre}</h3>
                      <p className="text-[11px] text-[#74796D] flex items-center gap-1 mt-0.5">
                        <span>{TIPO_LABELS[s.tipo]}</span>
                        <span>•</span>
                        <span>Campaña {s.campana}</span>
                      </p>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-1 rounded-lg border ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>

                  {/* Barra de Capacidad Gráfica */}
                  <div className="bg-[#F7F7F2] p-3 rounded-xl border border-[#E9E5D9]">
                    <div className="flex items-baseline justify-between text-xs mb-1.5">
                      <span className="font-bold text-[#24382C] font-mono text-base">
                        {s.toneladasActuales.toLocaleString('es-AR', { maximumFractionDigits: 2 })} tn
                      </span>
                      <span className="text-[11px] text-[#74796D] font-mono">
                        de {s.capacidadTn.toLocaleString('es-AR')} tn ({pct.toFixed(0)}%)
                      </span>
                    </div>
                    <div className="w-full h-3 bg-[#E9E5D9] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${pct}%`,
                          backgroundColor:
                            s.estadoConservacion === 'critico'
                              ? '#C65B50'
                              : s.estadoConservacion === 'optimo'
                                ? '#83A653'
                                : '#D9A441',
                        }}
                      />
                    </div>
                  </div>

                  {/* Sensores físicos (Humedad y Temperatura) */}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div
                      className={`p-2.5 rounded-xl border flex items-center gap-2 ${
                        humedadAlta
                          ? 'bg-[#C65B50]/10 border-[#C65B50]/30 text-[#C65B50]'
                          : 'bg-[#F7F7F2] border-[#DDDCD1] text-[#24382C]'
                      }`}
                    >
                      <Droplets className="w-4 h-4 shrink-0" />
                      <div>
                        <span className="block text-[10px] opacity-80">Humedad</span>
                        <span className="font-mono font-bold">{s.humedadPct.toFixed(1)}%</span>
                        <span className="text-[9px] block opacity-75">Base: {param.humedadBasePct}%</span>
                      </div>
                    </div>
                    <div
                      className={`p-2.5 rounded-xl border flex items-center gap-2 ${
                        tempAlta
                          ? 'bg-[#D9A441]/15 border-[#D9A441]/40 text-[#9A6F1F]'
                          : 'bg-[#F7F7F2] border-[#DDDCD1] text-[#24382C]'
                      }`}
                    >
                      <Thermometer className="w-4 h-4 shrink-0" />
                      <div>
                        <span className="block text-[10px] opacity-80">Temperatura</span>
                        <span className="font-mono font-bold">{s.temperaturaC.toFixed(1)} °C</span>
                        <span className="text-[9px] block opacity-75">Seguro &lt; 25°C</span>
                      </div>
                    </div>
                  </div>

                  {/* Ubicación y Fecha */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#74796D]">
                    <span className="flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-[#83A653]" />
                      {s.ubicacion || 'Sin ubicación'}
                    </span>
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-[#83A653]" />
                      {s.fechaEmbolsado}
                    </span>
                  </div>
                </div>

                {/* Acciones */}
                <div className="flex items-center gap-2 pt-3 border-t border-[#E9E5D9]">
                  <button
                    onClick={() => {
                      setExtraccionSilo(s);
                      setExtraccionTn('');
                      setExtraccionDestino('');
                      setExtraccionCartaPorte('');
                    }}
                    disabled={s.toneladasActuales <= 0}
                    className="flex-1 px-3 py-2 rounded-xl bg-[#83A653]/15 hover:bg-[#83A653] text-[#24382C] hover:text-white disabled:opacity-40 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <ArrowDownCircle className="w-3.5 h-3.5" />
                    Extracción Parcial
                  </button>
                  {onNavigateMovimientos && (
                    <button
                      onClick={() => onNavigateMovimientos(s.id)}
                      title="Ver / Cargar Movimientos SAGyP"
                      className="px-2.5 py-2 rounded-xl bg-[#F7F7F2] hover:bg-[#E9E5D9] border border-[#DDDCD1] text-[#24382C] text-xs font-bold"
                    >
                      Mov.
                    </button>
                  )}
                  <button
                    onClick={() => abrirEditar(s)}
                    title="Editar Silo"
                    className="p-2 rounded-xl bg-[#F7F7F2] hover:bg-[#E9E5D9] border border-[#DDDCD1] text-[#536747]"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleEliminar(s)}
                    title="Eliminar"
                    className="p-2 rounded-xl bg-[#C65B50]/10 hover:bg-[#C65B50] text-[#C65B50] hover:text-white transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL ALTA / EDICIÓN SILO */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#DDDCD1] shadow-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[#E9E5D9] pb-3">
              <div>
                <h3 className="text-lg font-black text-[#24382C]">
                  {editingId ? 'Editar Unidad de Acopio' : 'Alta de Silo Fijo / Silobolsa (FN-4.1)'}
                </h3>
                <p className="text-xs text-[#74796D]">
                  Control de capacidad física, humedad y temperatura de conservación.
                </p>
              </div>
              <button onClick={() => setShowModal(false)} className="p-1.5 rounded-lg hover:bg-[#F7F7F2]">
                <X className="w-5 h-5 text-[#74796D]" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Código / N° de Bolsa *</label>
                  <input
                    required
                    value={form.codigo}
                    onChange={(e) => setForm({ ...form, codigo: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                    placeholder="SB-2026-01"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Tipo de Acopio</label>
                  <select
                    value={form.tipo}
                    onChange={(e) => setForm({ ...form, tipo: e.target.value as TipoSilo })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  >
                    <option value="silobolsa">Silobolsa</option>
                    <option value="silo_chapa">Silo Fijo de Chapa</option>
                    <option value="celda">Celda de Acopio</option>
                    <option value="tolva_acopio">Tolva / Semillero</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Nombre Descriptivo *</label>
                  <input
                    required
                    value={form.nombre}
                    onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                    placeholder="Silobolsa #1 Lote Norte"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Cultivo / Cereal</label>
                  <select
                    value={form.cultivo}
                    onChange={(e) => setForm({ ...form, cultivo: e.target.value as CultivoGrano })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  >
                    {CULTIVOS_GRANOS_LIST.map((c) => (
                      <option key={c} value={c}>
                        {c} (Base SAGyP {TABLA_SAGYP[c].humedadBasePct}%)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Capacidad Total (tn)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="1"
                    required
                    value={form.capacidadTn}
                    onChange={(e) => setForm({ ...form, capacidadTn: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Toneladas Actuales (tn)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.toneladasActuales}
                    onChange={(e) => setForm({ ...form, toneladasActuales: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Humedad (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="5"
                    max="35"
                    value={form.humedadPct}
                    onChange={(e) => setForm({ ...form, humedadPct: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Temperatura (°C)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="-5"
                    max="60"
                    value={form.temperaturaC}
                    onChange={(e) => setForm({ ...form, temperaturaC: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Fecha Embolsado</label>
                  <input
                    type="date"
                    value={form.fechaEmbolsado}
                    onChange={(e) => setForm({ ...form, fechaEmbolsado: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Ubicación / Lote</label>
                  <input
                    value={form.ubicacion}
                    onChange={(e) => setForm({ ...form, ubicacion: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                    placeholder="Cabecera Lote 4"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Campaña</label>
                  <input
                    value={form.campana}
                    onChange={(e) => setForm({ ...form, campana: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  />
                </div>
              </div>

              {/* Diagnóstico automático */}
              <div className="p-3 rounded-xl bg-[#F7F7F2] border border-[#DDDCD1] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {estadoPreview === 'optimo' ? (
                    <CheckCircle2 className="w-4 h-4 text-[#38845A]" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-[#D9A441]" />
                  )}
                  <span className="font-semibold text-[#24382C]">Diagnóstico Automático:</span>
                </div>
                <span className={`px-2 py-0.5 rounded font-bold border ${estadoBadge(estadoPreview).cls}`}>
                  {estadoBadge(estadoPreview).label}
                </span>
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
                  Guardar Unidad
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL EXTRACCIÓN PARCIAL TRAZADA */}
      {extraccionSilo && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#DDDCD1] shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E9E5D9] pb-3">
              <div>
                <h3 className="text-base font-black text-[#24382C]">Extracción Parcial — {extraccionSilo.codigo}</h3>
                <p className="text-xs text-[#74796D]">
                  Saldo disponible: <strong className="font-mono">{extraccionSilo.toneladasActuales} tn</strong> de {extraccionSilo.cultivo}
                </p>
              </div>
              <button onClick={() => setExtraccionSilo(null)} className="p-1 rounded-lg hover:bg-[#F7F7F2]">
                <X className="w-4 h-4 text-[#74796D]" />
              </button>
            </div>

            <form onSubmit={handleExtraccionParcial} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-[#24382C] mb-1">Toneladas a Extraer (tn) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={extraccionSilo.toneladasActuales}
                  required
                  value={extraccionTn}
                  onChange={(e) => setExtraccionTn(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono text-sm font-bold"
                  placeholder="Ej: 28.5"
                />
              </div>
              <div>
                <label className="block font-bold text-[#24382C] mb-1">Carta de Porte / Remito (Opcional)</label>
                <input
                  value={extraccionCartaPorte}
                  onChange={(e) => setExtraccionCartaPorte(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  placeholder="CP-0001-00045210"
                />
              </div>
              <div>
                <label className="block font-bold text-[#24382C] mb-1">Destino / Motivo</label>
                <input
                  value={extraccionDestino}
                  onChange={(e) => setExtraccionDestino(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  placeholder="Acopio Puerto Rosario / Consumo Feedlot"
                />
              </div>
              <div className="p-3 rounded-xl bg-[#83A653]/10 border border-[#83A653]/30 text-[#24382C] text-[11px]">
                El saldo remanente de la bolsa será:{' '}
                <strong className="font-mono">
                  {Math.max(0, extraccionSilo.toneladasActuales - (parseFloat(extraccionTn) || 0)).toFixed(2)} tn
                </strong>{' '}
                manteniendo intacta la trazabilidad de la bolsa.
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setExtraccionSilo(null)}
                  className="px-4 py-2 rounded-xl border border-[#DDDCD1] text-[#74796D] font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white font-bold"
                >
                  Confirmar Extracción
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
