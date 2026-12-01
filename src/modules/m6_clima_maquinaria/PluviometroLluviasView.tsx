// ==============================================================================
// LANDA360: FN-6.1 & FN-6.2 - PLUVIÓMETRO DIGITAL (OFFLINE) E HISTORIAL 12 MESES
// Carga en 3 segundos con cola offline + gráfico comparativo vs media 10 años
// ==============================================================================

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  climaMaquinariaService,
  calcularSerie12Meses,
} from '../../services/climaMaquinariaService';
import { agricolaService } from '../../services/agricolaService';
import {
  PluviometroEstacion,
  RegistroLluvia,
  ModoHistorialLluvia,
  MESES_CORTOS,
  MEDIA_HISTORICA_10A_DEFAULT,
} from '../../types/climaMaquinaria';
import { Lote } from '../../types/agricola';
import {
  CloudRain,
  Plus,
  Wifi,
  WifiOff,
  RefreshCw,
  Trash2,
  SlidersHorizontal,
  CheckCircle2,
  BarChart3,
  MapPin,
  X,
} from 'lucide-react';

interface Props {
  onDataChange?: () => void;
}

export const PluviometroLluviasView: React.FC<Props> = ({ onDataChange }) => {
  const { tenant, user } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [pluviometros, setPluviometros] = useState<PluviometroEstacion[]>([]);
  const [lluvias, setLluvias] = useState<RegistroLluvia[]>([]);
  const [lotes, setLotes] = useState<Lote[]>([]);
  const [modoHistorial, setModoHistorial] = useState<ModoHistorialLluvia>('campana');
  const [filtroPluviometro, setFiltroPluviometro] = useState<string>('TODOS');
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [pendientesOffline, setPendientesOffline] = useState<number>(0);
  const [sincronizando, setSincronizando] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Form rápido de carga en 3 segundos (FN-6.1)
  const [fecha, setFecha] = useState<string>(new Date().toISOString().split('T')[0]);
  const [milimetros, setMilimetros] = useState<string>('');
  const [pluviometroId, setPluviometroId] = useState<string>('');
  const [loteId, setLoteId] = useState<string>('');
  const [observaciones, setObservaciones] = useState<string>('');

  // Modal nuevo pluviómetro / editar media 10 años
  const [showModalPluv, setShowModalPluv] = useState<boolean>(false);
  const [nuevoPluvNombre, setNuevoPluvNombre] = useState<string>('');
  const [nuevoPluvUbic, setNuevoPluvUbic] = useState<string>('');
  const [showModalMedia, setShowModalMedia] = useState<boolean>(false);
  const [mediaEdit, setMediaEdit] = useState<number[]>([...MEDIA_HISTORICA_10A_DEFAULT]);

  const cargar = useCallback(async () => {
    const [pluvs, lls, lts] = await Promise.all([
      climaMaquinariaService.obtenerPluviometros(tenantId),
      climaMaquinariaService.obtenerLluvias(tenantId),
      agricolaService.obtenerLotes(tenantId).catch(() => []),
    ]);
    setPluviometros(pluvs);
    setLluvias(lls);
    setLotes(lts);
    setPendientesOffline(climaMaquinariaService.obtenerColaOffline(tenantId).length);
    if (!pluviometroId && pluvs.length > 0) {
      setPluviometroId(pluvs[0].id);
    }
    if (pluvs.length > 0) {
      setMediaEdit([...pluvs[0].mediaMensual10a]);
    }
  }, [tenantId, pluviometroId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  // Escucha automática de reconexión para sincronizar cola offline (FN-6.1)
  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      const res = await climaMaquinariaService.sincronizarColaOffline(tenantId);
      if (res.sincronizados > 0) {
        setFeedback(`Señal recuperada: se sincronizaron ${res.sincronizados} registro(s) de lluvia en la nube.`);
        await cargar();
        onDataChange?.();
      }
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [tenantId, cargar, onDataChange]);

  const handleSincronizarManual = async () => {
    setSincronizando(true);
    const res = await climaMaquinariaService.sincronizarColaOffline(tenantId);
    setSincronizando(false);
    setFeedback(
      res.sincronizados > 0
        ? `Se sincronizaron ${res.sincronizados} lluvia(s) pendientes.`
        : res.restantes > 0
          ? 'Sin conexión a internet. Los datos siguen resguardados en tu dispositivo.'
          : 'No hay registros pendientes de sincronización.'
    );
    await cargar();
    onDataChange?.();
  };

  const handleCargarLluvia = async (e: React.FormEvent) => {
    e.preventDefault();
    const mm = parseFloat(milimetros);
    if (isNaN(mm) || mm < 0) return;

    const pluv = pluviometros.find((p) => p.id === pluviometroId) || pluviometros[0];
    const lote = lotes.find((l) => l.id === loteId);

    const { sincronizado } = await climaMaquinariaService.registrarLluvia(tenantId, {
      fecha,
      milimetros: mm,
      pluviometroId: pluv?.id || '',
      pluviometroNombre: pluv?.nombre || 'Pluviómetro Casco Principal',
      loteId: lote?.id,
      loteNombre: lote?.nombre,
      observaciones: observaciones.trim() || undefined,
      usuarioRegistro: user?.nombreCompleto || 'Productor',
    });

    setMilimetros('');
    setObservaciones('');
    setFeedback(
      sincronizado
        ? `Lluvia registrada: ${mm} mm en ${pluv?.nombre || 'Casco Principal'}.`
        : `Guardado en modo OFFLINE (${mm} mm). Se sincronizará automáticamente al recuperar señal.`
    );
    await cargar();
    onDataChange?.();
  };

  const handleCrearPluviometro = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevoPluvNombre.trim()) return;
    const base = pluviometros[0];
    const nuevo = await climaMaquinariaService.guardarPluviometro(tenantId, {
      nombre: nuevoPluvNombre.trim(),
      ubicacion: nuevoPluvUbic.trim() || 'Sector Campo',
      latitud: base?.latitud ?? -35.473,
      longitud: base?.longitud ?? -60.718,
      mediaMensual10a: base?.mediaMensual10a ?? [...MEDIA_HISTORICA_10A_DEFAULT],
      esPrincipal: false,
    });
    setPluviometroId(nuevo.id);
    setNuevoPluvNombre('');
    setNuevoPluvUbic('');
    setShowModalPluv(false);
    await cargar();
  };

  const handleGuardarMedia10a = async (e: React.FormEvent) => {
    e.preventDefault();
    const principal = pluviometros[0];
    if (!principal) return;
    await climaMaquinariaService.guardarPluviometro(
      tenantId,
      {
        nombre: principal.nombre,
        ubicacion: principal.ubicacion,
        latitud: principal.latitud,
        longitud: principal.longitud,
        mediaMensual10a: mediaEdit,
        esPrincipal: true,
      },
      principal.id
    );
    setShowModalMedia(false);
    setFeedback('Media histórica de 10 años actualizada para el cálculo de desvíos.');
    await cargar();
  };

  const handleEliminarLluvia = async (id: string) => {
    if (!window.confirm('¿Eliminar este registro pluviométrico?')) return;
    await climaMaquinariaService.eliminarLluvia(tenantId, id);
    await cargar();
    onDataChange?.();
  };

  const lluviasFiltradas =
    filtroPluviometro === 'TODOS'
      ? lluvias
      : lluvias.filter((l) => l.pluviometroId === filtroPluviometro);

  const mediaActiva = pluviometros[0]?.mediaMensual10a || MEDIA_HISTORICA_10A_DEFAULT;
  const serie12m = calcularSerie12Meses(lluviasFiltradas, modoHistorial, mediaActiva);

  const totalPeriodoMm = Number(serie12m.reduce((s, m) => s + m.milimetros, 0).toFixed(1));
  const totalHistoricoMm = Number(serie12m.reduce((s, m) => s + m.promedioHistoricoMm, 0).toFixed(1));
  const desvioGlobalPct =
    totalHistoricoMm > 0
      ? Number((((totalPeriodoMm - totalHistoricoMm) / totalHistoricoMm) * 100).toFixed(1))
      : 0;
  const maxValorGrafico = Math.max(
    120,
    ...serie12m.map((m) => Math.max(m.milimetros, m.promedioHistoricoMm))
  );

  // Puntos SVG para la línea de media histórica 10 años
  const svgWidth = 720;
  const svgHeight = 200;
  const padX = 28;
  const padY = 18;
  const usableW = svgWidth - padX * 2;
  const usableH = svgHeight - padY * 2;
  const stepX = usableW / 12;

  const polylineMedia = serie12m
    .map((m, idx) => {
      const cx = padX + idx * stepX + stepX / 2;
      const cy = padY + usableH - (m.promedioHistoricoMm / maxValorGrafico) * usableH;
      return `${cx.toFixed(1)},${cy.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="space-y-6">
      {/* Banner de estado offline / feedback */}
      {(!isOnline || pendientesOffline > 0) && (
        <div className="p-4 rounded-2xl bg-[#D9A441]/15 border border-[#D9A441]/40 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 text-[#24382C]">
            {isOnline ? (
              <Wifi className="w-4 h-4 text-[#38845A]" />
            ) : (
              <WifiOff className="w-4 h-4 text-[#C65B50]" />
            )}
            <span>
              {!isOnline
                ? 'Modo Offline Activo: podés seguir cargando lluvias sin señal; se sincronizarán automáticamente al reconectar.'
                : `Tenés ${pendientesOffline} registro(s) cargado(s) sin señal listo(s) para subir a Supabase.`}
            </span>
          </div>
          {isOnline && pendientesOffline > 0 && (
            <button
              onClick={handleSincronizarManual}
              disabled={sincronizando}
              className="px-3.5 py-1.5 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white font-bold flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${sincronizando ? 'animate-spin' : ''}`} />
              Sincronizar ahora
            </button>
          )}
        </div>
      )}

      {feedback && (
        <div className="p-3.5 rounded-2xl bg-[#38845A]/15 border border-[#38845A]/30 text-xs text-[#24382C] font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#38845A]" />
            <span>{feedback}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-[#74796D] hover:text-[#24382C]">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* FN-6.1: CARGA RÁPIDA EN 3 SEGUNDOS */}
      <form
        onSubmit={handleCargarLluvia}
        className="bg-white p-5 rounded-3xl border border-[#DDDCD1] shadow-sm space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-[#83A653]/15 text-[#38845A] flex items-center justify-center">
              <CloudRain className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-[#24382C]">
                Pluviómetro Digital — Cargar Lluvia Rápida (FN-6.1)
              </h3>
              <p className="text-[11px] text-[#74796D]">
                Apto para carga a campo sin conexión (PWA Offline + Auto-Sync)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowModalPluv(true)}
            className="px-3 py-1.5 rounded-xl bg-[#F7F7F2] hover:bg-[#E9E5D9] border border-[#DDDCD1] text-xs font-bold text-[#24382C] flex items-center gap-1"
          >
            <MapPin className="w-3.5 h-3.5 text-[#83A653]" />
            + Nuevo Pluviómetro
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 text-xs items-end">
          <div className="lg:col-span-2">
            <label className="block font-bold text-[#24382C] mb-1">Fecha *</label>
            <input
              type="date"
              required
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
            />
          </div>
          <div className="lg:col-span-2">
            <label className="block font-bold text-[#24382C] mb-1">Milímetros (mm) *</label>
            <input
              type="number"
              step="0.5"
              min="0"
              required
              placeholder="Ej: 24.5"
              value={milimetros}
              onChange={(e) => setMilimetros(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border-2 border-[#83A653] bg-white font-mono font-black text-[#24382C]"
            />
          </div>
          <div className="lg:col-span-3">
            <label className="block font-bold text-[#24382C] mb-1">Pluviómetro *</label>
            <select
              value={pluviometroId}
              onChange={(e) => setPluviometroId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
            >
              {pluviometros.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label className="block font-bold text-[#24382C] mb-1">Lote M2 (Opcional)</label>
            <select
              value={loteId}
              onChange={(e) => setLoteId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
            >
              <option value="">General Campo</option>
              {lotes.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.nombre}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-3 flex gap-2">
            <input
              type="text"
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              placeholder="Obs. (chaparrón, llovizna...)"
              className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white font-bold flex items-center gap-1.5 shrink-0 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              Guardar
            </button>
          </div>
        </div>
      </form>

      {/* FN-6.2: HISTORIAL PLUVIOMÉTRICO 12 MESES + DESVÍO VS MEDIA 10 AÑOS */}
      <div className="bg-white p-6 rounded-3xl border border-[#DDDCD1] shadow-sm space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-[#38845A]" />
              <h3 className="text-base font-black text-[#24382C]">
                Acumulado 12 Meses vs Media Histórica 10 Años (FN-6.2)
              </h3>
            </div>
            <p className="text-xs text-[#74796D] mt-0.5">
              Fórmula: Desvío % = [(Lluvia_Mes − Promedio_10_Años) / Promedio_10_Años] × 100
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {/* Conmutador Año Calendario vs Campaña Agrícola */}
            <div className="inline-flex bg-[#F7F7F2] p-1 rounded-xl border border-[#DDDCD1]">
              <button
                type="button"
                onClick={() => setModoHistorial('campana')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
                  modoHistorial === 'campana'
                    ? 'bg-[#24382C] text-white shadow-xs'
                    : 'text-[#536747] hover:text-[#24382C]'
                }`}
              >
                Campaña Agrícola (Jul–Jun)
              </button>
              <button
                type="button"
                onClick={() => setModoHistorial('calendario')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
                  modoHistorial === 'calendario'
                    ? 'bg-[#24382C] text-white shadow-xs'
                    : 'text-[#536747] hover:text-[#24382C]'
                }`}
              >
                Año Calendario (Ene–Dic)
              </button>
            </div>

            <select
              value={filtroPluviometro}
              onChange={(e) => setFiltroPluviometro(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-semibold text-[#24382C]"
            >
              <option value="TODOS">Todos los pluviómetros</option>
              {pluviometros.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowModalMedia(true)}
              className="px-3 py-1.5 rounded-xl bg-[#F7F7F2] hover:bg-[#E9E5D9] border border-[#DDDCD1] font-bold text-[#24382C] flex items-center gap-1"
              title="Calibrar promedio histórico de 10 años de tu zona"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#83A653]" />
              Media 10a
            </button>
          </div>
        </div>

        {/* KPIs del Período */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl bg-[#F7F7F2] border border-[#DDDCD1]">
            <span className="text-[10px] font-bold uppercase text-[#74796D]">
              Acumulado {modoHistorial === 'campana' ? 'Campaña Agrícola' : 'Año Calendario'}
            </span>
            <div className="text-2xl font-black font-mono text-[#24382C] mt-1">
              {totalPeriodoMm.toLocaleString('es-AR')} mm
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-[#F7F7F2] border border-[#DDDCD1]">
            <span className="text-[10px] font-bold uppercase text-[#74796D]">
              Media Histórica 10 Años (Zona)
            </span>
            <div className="text-2xl font-black font-mono text-[#52849A] mt-1">
              {totalHistoricoMm.toLocaleString('es-AR')} mm
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-[#F7F7F2] border border-[#DDDCD1]">
            <span className="text-[10px] font-bold uppercase text-[#74796D]">
              Desvío Hídrico del Período
            </span>
            <div
              className={`text-2xl font-black font-mono mt-1 ${
                desvioGlobalPct >= 0 ? 'text-[#38845A]' : 'text-[#C65B50]'
              }`}
            >
              {desvioGlobalPct >= 0 ? '+' : ''}
              {desvioGlobalPct}%
            </div>
          </div>
        </div>

        {/* Gráfico SVG Barras 12 Meses + Línea Media 10 Años */}
        <div className="bg-[#F7F7F2] p-4 rounded-2xl border border-[#DDDCD1] overflow-x-auto">
          <svg viewBox={`0 0 ${svgWidth} ${svgHeight + 36}`} className="w-full min-w-[600px] h-56">
            {/* Líneas horizontales guía */}
            {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => {
              const y = padY + usableH - ratio * usableH;
              const val = Math.round(maxValorGrafico * ratio);
              return (
                <g key={i}>
                  <line
                    x1={padX}
                    y1={y}
                    x2={svgWidth - padX}
                    y2={y}
                    stroke="#DDDCD1"
                    strokeDasharray="3,3"
                  />
                  <text x={2} y={y + 3} fontSize="9" fill="#74796D" fontFamily="monospace">
                    {val}
                  </text>
                </g>
              );
            })}

            {/* Barras mensuales */}
            {serie12m.map((m, idx) => {
              const barW = stepX * 0.56;
              const bx = padX + idx * stepX + (stepX - barW) / 2;
              const bh = (m.milimetros / maxValorGrafico) * usableH;
              const by = padY + usableH - bh;
              const sobreMedia = m.milimetros >= m.promedioHistoricoMm;

              return (
                <g key={m.key}>
                  <rect
                    x={bx}
                    y={by}
                    width={barW}
                    height={Math.max(2, bh)}
                    rx={4}
                    fill={m.milimetros === 0 ? '#DDDCD1' : sobreMedia ? '#38845A' : '#83A653'}
                  />
                  {m.milimetros > 0 && (
                    <text
                      x={bx + barW / 2}
                      y={Math.max(12, by - 4)}
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="bold"
                      fill="#24382C"
                      fontFamily="monospace"
                    >
                      {m.milimetros}
                    </text>
                  )}
                  <text
                    x={bx + barW / 2}
                    y={svgHeight + 6}
                    textAnchor="middle"
                    fontSize="9.5"
                    fontWeight="bold"
                    fill="#24382C"
                  >
                    {m.etiqueta}
                  </text>
                  <text
                    x={bx + barW / 2}
                    y={svgHeight + 20}
                    textAnchor="middle"
                    fontSize="8.5"
                    fontFamily="monospace"
                    fill={m.desvioPct >= 0 ? '#38845A' : '#C65B50'}
                  >
                    {m.desvioPct >= 0 ? '+' : ''}
                    {m.desvioPct}%
                  </text>
                </g>
              );
            })}

            {/* Línea superpuesta de Media Histórica 10 Años */}
            <polyline
              fill="none"
              stroke="#52849A"
              strokeWidth="2.2"
              strokeDasharray="5,4"
              points={polylineMedia}
            />
            {serie12m.map((m, idx) => {
              const cx = padX + idx * stepX + stepX / 2;
              const cy = padY + usableH - (m.promedioHistoricoMm / maxValorGrafico) * usableH;
              return <circle key={`pt-${m.key}`} cx={cx} cy={cy} r={3.2} fill="#52849A" />;
            })}
          </svg>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#74796D] pt-2 border-t border-[#DDDCD1]">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-[#38845A] inline-block" /> Mes sobre media
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-[#83A653] inline-block" /> Mes bajo media
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-4 h-0.5 border-t-2 border-dashed border-[#52849A] inline-block" /> Media histórica 10 años
              </span>
            </div>
            <span className="font-mono">Unidad: milímetros (mm)</span>
          </div>
        </div>
      </div>

      {/* Historial de Lluvias Registradas */}
      <div className="bg-white rounded-3xl border border-[#DDDCD1] shadow-sm overflow-hidden">
        <div className="p-4 border-b border-[#E9E5D9] flex items-center justify-between">
          <h3 className="text-sm font-black text-[#24382C]">
            Bitácora de Precipitaciones ({lluviasFiltradas.length})
          </h3>
        </div>
        {lluviasFiltradas.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#74796D]">
            Todavía no hay lluvias cargadas. Usá el formulario rápido de arriba para registrar la primera precipitación.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F7F2] text-[#74796D] uppercase text-[10px] font-bold">
                <tr>
                  <th className="px-4 py-3">Fecha</th>
                  <th className="px-4 py-3">Pluviómetro</th>
                  <th className="px-4 py-3">Lote M2</th>
                  <th className="px-4 py-3 text-right">Milímetros</th>
                  <th className="px-4 py-3">Observaciones</th>
                  <th className="px-4 py-3">Sync</th>
                  <th className="px-4 py-3 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9E5D9]">
                {lluviasFiltradas.slice(0, 50).map((l) => (
                  <tr key={l.id} className="hover:bg-[#F7F7F2]/60">
                    <td className="px-4 py-2.5 font-mono font-bold text-[#24382C]">{l.fecha}</td>
                    <td className="px-4 py-2.5 font-semibold text-[#24382C]">{l.pluviometroNombre}</td>
                    <td className="px-4 py-2.5 text-[#536747]">{l.loteNombre || 'General Campo'}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-black text-[#38845A]">
                      {l.milimetros.toFixed(1)} mm
                    </td>
                    <td className="px-4 py-2.5 text-[#74796D]">{l.observaciones || '—'}</td>
                    <td className="px-4 py-2.5">
                      {l.pendienteSyncOffline ? (
                        <span className="px-2 py-0.5 rounded-full bg-[#D9A441]/20 text-[#9A6F1F] font-bold text-[10px]">
                          Pendiente Sync
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-[#38845A]/15 text-[#38845A] font-bold text-[10px]">
                          Nube OK
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        onClick={() => handleEliminarLluvia(l.id)}
                        className="p-1.5 rounded-lg text-[#C65B50] hover:bg-[#C65B50]/10"
                        title="Eliminar registro"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Nuevo Pluviómetro */}
      {showModalPluv && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#DDDCD1] shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E9E5D9] pb-3">
              <h3 className="text-base font-black text-[#24382C]">Nuevo Pluviómetro en el Campo</h3>
              <button onClick={() => setShowModalPluv(false)}>
                <X className="w-4 h-4 text-[#74796D]" />
              </button>
            </div>
            <form onSubmit={handleCrearPluviometro} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-[#24382C] mb-1">Nombre *</label>
                <input
                  required
                  value={nuevoPluvNombre}
                  onChange={(e) => setNuevoPluvNombre(e.target.value)}
                  placeholder="Ej: Pluviómetro Puesto Norte"
                  className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                />
              </div>
              <div>
                <label className="block font-bold text-[#24382C] mb-1">Ubicación / Referencia</label>
                <input
                  value={nuevoPluvUbic}
                  onChange={(e) => setNuevoPluvUbic(e.target.value)}
                  placeholder="Ej: Tranquera Lote 4"
                  className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModalPluv(false)}
                  className="px-4 py-2 rounded-xl border border-[#DDDCD1] text-[#74796D] font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white font-bold"
                >
                  Guardar Pluviómetro
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Calibrar Media Histórica 10 Años */}
      {showModalMedia && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#DDDCD1] shadow-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E9E5D9] pb-3">
              <div>
                <h3 className="text-base font-black text-[#24382C]">Media Pluviométrica Histórica (10 Años)</h3>
                <p className="text-xs text-[#74796D]">Promedio mensual de tu zona en milímetros (mm)</p>
              </div>
              <button onClick={() => setShowModalMedia(false)}>
                <X className="w-4 h-4 text-[#74796D]" />
              </button>
            </div>
            <form onSubmit={handleGuardarMedia10a} className="space-y-4 text-xs">
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                {MESES_CORTOS.map((mes, idx) => (
                  <div key={mes}>
                    <label className="block font-bold text-[#24382C] mb-1">{mes} (mm)</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={mediaEdit[idx]}
                      onChange={(e) => {
                        const copy = [...mediaEdit];
                        copy[idx] = Math.max(0, parseFloat(e.target.value) || 0);
                        setMediaEdit(copy);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono font-bold"
                    />
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#E9E5D9]">
                <button
                  type="button"
                  onClick={() => setShowModalMedia(false)}
                  className="px-4 py-2 rounded-xl border border-[#DDDCD1] text-[#74796D] font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white font-bold"
                >
                  Guardar Promedios
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
