// ==============================================================================
// LANDA360: NAVEGACIÓN VANGUARDISTA — ISLA FLOTANTE + MEDIALUNA RADIAL + BENTO 360°
// Al pasar el cursor sobre cualquier módulo del dock se despliega una medialuna
// semicircular glassmorphic con acceso directo en 1 clic a cada función del módulo.
// ==============================================================================

import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldCheck,
  Tractor,
  Beef,
  Warehouse,
  Landmark,
  CloudSun,
  Sparkles,
  Pin,
  PinOff,
  X,
  ArrowUpRight,
  LayoutGrid,
  Users,
  FileText,
  Download,
  Sprout,
  Map,
  Bug,
  TrendingUp,
  Compass,
  Cpu,
  Scale,
  Award,
  HeartPulse,
  DollarSign,
  Truck,
  Package,
  AlertTriangle,
  ClipboardCheck,
  CreditCard,
  CalendarClock,
  Camera,
  Activity,
  CloudRain,
  CloudLightning,
  Sun,
  Wrench,
  Settings,
  Sliders,
} from 'lucide-react';

export type NavModuleKey = 'M1' | 'M2' | 'M3' | 'M4' | 'M5' | 'M6';

export interface NavSubItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export interface NavModuleMeta {
  key: NavModuleKey;
  shortLabel: string;
  title: string;
  subtitle: string;
  badge?: string;
  icon: React.ComponentType<{ className?: string }>;
  subItems: NavSubItem[];
}

export const LANDA_MODULES_META: NavModuleMeta[] = [
  {
    key: 'M1',
    shortLabel: 'Configuración',
    title: 'Configuración',
    subtitle: 'Colaboradores, roles, auditoría, respaldo y parámetros generales',
    icon: Settings,
    subItems: [
      { id: 'colaboradores', label: 'Colaboradores', icon: Users },
      { id: 'roles', label: 'Roles', icon: ShieldCheck },
      { id: 'auditoria', label: 'Auditoría', icon: FileText },
      { id: 'respaldo', label: 'Respaldo', icon: Download },
      { id: 'parametros_agricolas', label: 'P. Agrícolas', icon: Sprout },
      { id: 'parametros_generales', label: 'P. Ganaderos', icon: Sliders },
    ],
  },
  {
    key: 'M2',
    shortLabel: 'Agrícola',
    title: 'Gestión Agrícola & Lotes',
    subtitle: 'Catastro satelital KML, órdenes de trabajo, plagas y margen',
    icon: Tractor,
    subItems: [
      { id: 'catastro', label: 'Catastro KML', icon: Map },
      { id: 'ots', label: 'Labores & OT', icon: Tractor },
      { id: 'plagas', label: 'Plagas', icon: Bug },
      { id: 'margen', label: 'Margen', icon: TrendingUp },
    ],
  },
  {
    key: 'M3',
    shortLabel: 'Ganadería',
    title: 'Ganadería & RFID',
    subtitle: 'Inventario, mapa táctico de potreros, IATF y bastón RFID',
    icon: Beef,
    subItems: [
      { id: 'inventario', label: 'Inventario', icon: Users },
      { id: 'potreros', label: 'Potreros', icon: Compass },
      { id: 'rfid', label: 'Bastón RFID', icon: Cpu },
      { id: 'pesadas', label: 'Pesadas GDP', icon: Scale },
      { id: 'ficha', label: 'Ficha', icon: Award },
      { id: 'sanidad', label: 'Sanidad', icon: HeartPulse },
      { id: 'costos', label: 'Costos $/kg', icon: DollarSign },
    ],
  },
  {
    key: 'M4',
    shortLabel: 'Stock',
    title: 'Stock & Galpón',
    subtitle: 'Silos, granos a pizarra, insumos PPP y alertas de reposición',
    icon: Warehouse,
    subItems: [
      { id: 'silos', label: 'Silos & Bolsas', icon: Warehouse },
      { id: 'pizarra', label: 'Pizarra BCR', icon: DollarSign },
      { id: 'movimientos', label: 'Movimientos', icon: Truck },
      { id: 'galpon', label: 'Galpón PPP', icon: Package },
      { id: 'alertas', label: 'Alertas', icon: AlertTriangle },
      { id: 'auditoria', label: 'Auditoría', icon: ClipboardCheck },
    ],
  },
  {
    key: 'M5',
    shortLabel: 'Finanzas',
    title: 'Finanzas, IVA & OCR',
    subtitle: 'Tesorería bimonetaria, conciliación IVA AFIP, cheques y Cash Flow',
    icon: Landmark,
    subItems: [
      { id: 'tesoreria', label: 'Tesorería', icon: Landmark },
      { id: 'comprobantes', label: 'IVA & Gastos', icon: FileText },
      { id: 'cheques', label: 'Cheques', icon: CreditCard },
      { id: 'vencimientos', label: 'Vencimientos', icon: CalendarClock },
      { id: 'cashflow', label: 'Cash Flow', icon: TrendingUp },
      { id: 'ocr', label: 'OCR IA', icon: Camera },
      { id: 'monitor', label: 'Mercados', icon: Activity },
    ],
  },
  {
    key: 'M6',
    shortLabel: 'Clima',
    title: 'Clima & Maquinaria',
    subtitle: 'Pluviómetro 12M, pronóstico, horómetros, service y nómina ART',
    badge: 'Nuevo',
    icon: CloudSun,
    subItems: [
      { id: 'pluviometro', label: 'Lluvias 12M', icon: CloudRain },
      { id: 'eventos', label: 'Eventos', icon: CloudLightning },
      { id: 'pronostico', label: 'Pronóstico', icon: Sun },
      { id: 'maquinaria', label: 'Maquinaria', icon: Wrench },
      { id: 'nomina', label: 'Nómina ART', icon: Users },
    ],
  },
];

interface Props {
  enabledModules: NavModuleKey[];
  moduloActivo: NavModuleKey;
  activeSubTab?: string;
  onSelectModulo: (mod: NavModuleKey, subTabId?: string) => void;
  onOpenWizard: () => void;
  tenantName: string;
  bentoOpen: boolean;
  onToggleBento: (open: boolean) => void;
}

export const FloatingDockNav: React.FC<Props> = ({
  enabledModules,
  moduloActivo,
  activeSubTab,
  onSelectModulo,
  onOpenWizard,
  tenantName,
  bentoOpen,
  onToggleBento,
}) => {
  const [isPinned, setIsPinned] = useState<boolean>(true);
  const [hiddenByScroll, setHiddenByScroll] = useState<boolean>(false);
  const [hoveredMod, setHoveredMod] = useState<NavModuleKey | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const lastScrollY = useRef<number>(0);

  const visibleModules = LANDA_MODULES_META.filter((m) => enabledModules.includes(m.key));

  // Dividir módulos a izquierda y derecha del botón central 360°
  const splitIdx = Math.ceil(visibleModules.length / 2);
  const leftModules = visibleModules.slice(0, splitIdx);
  const rightModules = visibleModules.slice(splitIdx);

  const openFan = (mod: NavModuleKey) => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setHoveredMod(mod);
  };

  const scheduleCloseFan = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      setHoveredMod(null);
      closeTimerRef.current = null;
    }, 180);
  };

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  // Auto-ocultamiento suave al scrollear hacia abajo cuando no está fijado
  useEffect(() => {
    if (isPinned) {
      setHiddenByScroll(false);
      return;
    }

    const onScroll = () => {
      const y = window.scrollY;
      if (y > 90 && y > lastScrollY.current + 12) {
        setHiddenByScroll(true);
        setHoveredMod(null);
      } else if (y < lastScrollY.current - 8 || y < 60) {
        setHiddenByScroll(false);
      }
      lastScrollY.current = y;
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [isPinned]);

  // Atajos de teclado: Ctrl+K abre/cierra Bento 360°, Escape cierra
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onToggleBento(!bentoOpen);
      } else if (e.key === 'Escape') {
        if (bentoOpen) onToggleBento(false);
        if (hoveredMod) setHoveredMod(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [bentoOpen, hoveredMod, onToggleBento]);

  const handleSelect = (mod: NavModuleKey, subTabId?: string) => {
    onSelectModulo(mod, subTabId);
    onToggleBento(false);
    setHoveredMod(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderDockItem = (m: NavModuleMeta) => {
    const Icon = m.icon;
    const isActive = moduloActivo === m.key;
    const isFanOpen = hoveredMod === m.key && !bentoOpen;
    const count = m.subItems.length;
    // Arco elíptico compacto y proporcionado según la cantidad de opciones (sin hueco exagerado)
    const radiusX = count >= 7 ? 216 : count === 6 ? 192 : count === 5 ? 162 : 134;
    const radiusY = count >= 7 ? 94 : count === 6 ? 84 : count === 5 ? 70 : 58;
    const padX = 68;
    const topPad = 24;
    const baseY = radiusY + topPad;
    const boxW = radiusX * 2 + padX * 2;
    const boxH = baseY + 18;
    const startDeg = count >= 7 ? 172 : count === 6 ? 170 : 168;
    const endDeg = count >= 7 ? 8 : count === 6 ? 10 : 12;

    return (
      <div
        key={m.key}
        className="relative flex flex-col items-center"
        onMouseEnter={() => openFan(m.key)}
        onMouseLeave={scheduleCloseFan}
      >
        {/* MEDIALUNA RADIAL COMPACTA CON LAS FUNCIONES DEL MÓDULO (AL HOVER) */}
        {isFanOpen && (
          <div
            onMouseEnter={() => openFan(m.key)}
            onMouseLeave={scheduleCloseFan}
            className="hidden sm:block absolute bottom-full left-1/2 -translate-x-1/2 z-50 pointer-events-auto"
            style={{
              width: `${boxW}px`,
              height: `${boxH}px`,
              marginBottom: '-4px', // puente invisible pegado al botón para no perder el hover
            }}
          >
            {/* Domo semicircular con fondo oscuro semi-opaco hasta la barra del dock (evita ruido visual de fondo) */}
            <svg
              viewBox={`0 0 ${boxW} ${boxH}`}
              className="absolute inset-0 w-full h-full pointer-events-none drop-shadow-[0_-10px_24px_rgba(16,28,21,0.45)]"
            >
              <defs>
                <linearGradient id={`crescent-dome-${m.key}`} x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#1E3025" stopOpacity="0.93" />
                  <stop offset="100%" stopColor="#142119" stopOpacity="0.96" />
                </linearGradient>
                <linearGradient id={`crescent-stroke-${m.key}`} x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#83A653" stopOpacity="0.28" />
                  <stop offset="50%" stopColor="#A7C975" stopOpacity="0.72" />
                  <stop offset="100%" stopColor="#83A653" stopOpacity="0.28" />
                </linearGradient>
              </defs>
              {/* Fondo domo relleno desde el arco hasta la barra del dock */}
              <path
                d={`M ${padX - 18} ${boxH} L ${padX - 18} ${baseY} A ${radiusX + 18} ${radiusY + 14} 0 0 1 ${padX + radiusX * 2 + 18} ${baseY} L ${padX + radiusX * 2 + 18} ${boxH} Z`}
                fill={`url(#crescent-dome-${m.key})`}
                stroke={`url(#crescent-stroke-${m.key})`}
                strokeWidth="1.5"
              />
              {/* Línea guía curva sutil conectando los nodos */}
              <path
                d={`M ${padX} ${baseY} A ${radiusX} ${radiusY} 0 0 1 ${padX + radiusX * 2} ${baseY}`}
                fill="none"
                stroke="rgba(167, 201, 117, 0.25)"
                strokeWidth="1.2"
                strokeDasharray="3 4"
                strokeLinecap="round"
              />
            </svg>

            {/* Título central sutil pegado al dock */}
            <div
              className="absolute left-1/2 -translate-x-1/2 bottom-1.5 px-2.5 py-0.5 rounded-full bg-[#142119]/90 border border-[#83A653]/40 text-[10px] font-mono font-bold text-[#A7C975] whitespace-nowrap shadow-sm pointer-events-none"
            >
              {m.title}
            </div>

            {/* Pétalos / Nodos radiales de cada función */}
            {m.subItems.map((sub, idx) => {
              const SubIcon = sub.icon;
              const deg =
                count === 1
                  ? 90
                  : startDeg - (idx * (startDeg - endDeg)) / (count - 1);
              const rad = (deg * Math.PI) / 180;
              const cx = padX + radiusX + Math.cos(rad) * radiusX;
              const cy = baseY - Math.sin(rad) * radiusY;
              const isSubActive = isActive && activeSubTab === sub.id;

              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelect(m.key, sub.id);
                  }}
                  style={{
                    left: `${cx}px`,
                    top: `${cy}px`,
                    transform: 'translate(-50%, -50%)',
                    animationDelay: `${idx * 18}ms`,
                  }}
                  className={`absolute flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap border shadow-md backdrop-blur-md transition-all duration-150 hover:scale-105 hover:z-20 animate-in fade-in zoom-in-75 ${
                    isSubActive
                      ? 'bg-[#83A653] text-white border-[#C5E09B] shadow-[0_4px_14px_rgba(131,166,83,0.6)]'
                      : 'bg-[#1D2F24]/95 text-white border-white/20 hover:bg-[#83A653] hover:border-[#C5E09B]'
                  }`}
                >
                  <SubIcon className={`w-3.5 h-3.5 shrink-0 ${isSubActive ? 'text-white' : 'text-[#A7C975]'}`} />
                  <span>{sub.label}</span>
                </button>
              );
            })}
          </div>
        )}

        <button
          type="button"
          onClick={() => handleSelect(m.key)}
          aria-label={m.title}
          aria-current={isActive ? 'page' : undefined}
          className={`group relative flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-2xl transition-all duration-200 ${
            isActive
              ? 'bg-[#83A653] text-white shadow-[0_6px_20px_rgba(131,166,83,0.45)] -translate-y-1 scale-105'
              : isFanOpen
              ? 'bg-white/15 text-white -translate-y-1 scale-105'
              : 'text-white/75 hover:text-white hover:bg-white/12 hover:-translate-y-1 hover:scale-105'
          }`}
        >
          <Icon className={`w-4 h-4 sm:w-[18px] sm:h-[18px] shrink-0 ${isActive ? 'text-white' : 'text-[#A7C975]'}`} />
          <span className="text-[10px] sm:text-xs font-bold tracking-tight whitespace-nowrap">
            {m.shortLabel}
          </span>
          {m.badge && !isActive && (
            <span className="hidden md:inline-block w-1.5 h-1.5 rounded-full bg-[#83A653] animate-pulse" />
          )}
        </button>

        {/* Punto indicador activo */}
        <span
          className={`w-1.5 h-1.5 rounded-full mt-0.5 transition-all duration-200 ${
            isActive ? 'bg-[#A7C975] opacity-100 scale-100' : 'opacity-0 scale-0'
          }`}
        />
      </div>
    );
  };

  return (
    <>
      {/* ZONA SENSIBLE EN BORDE INFERIOR (reaparece el dock si estaba oculto por scroll) */}
      {!isPinned && hiddenByScroll && (
        <div
          onMouseEnter={() => setHiddenByScroll(false)}
          onClick={() => setHiddenByScroll(false)}
          className="fixed bottom-0 left-1/2 -translate-x-1/2 z-40 px-8 pt-3 pb-1.5 cursor-pointer group"
          title="Mostrar menú de módulos"
        >
          <div className="w-20 h-1.5 rounded-full bg-[#24382C]/50 group-hover:bg-[#83A653] transition-colors shadow-sm" />
        </div>
      )}

      {/* ISLA FLOTANTE GLASSMORPHIC (MODO DOCK INFERIOR CENTRADO) */}
      <nav
        aria-label="Navegación de Módulos Landa360"
        className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-[96vw] transition-all duration-300 ease-out ${
          hiddenByScroll && !bentoOpen
            ? 'translate-y-24 opacity-0 pointer-events-none'
            : 'translate-y-0 opacity-100'
        }`}
      >
        <div className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-[26px] bg-[#19281F]/90 backdrop-blur-xl border border-white/15 shadow-[0_14px_40px_rgba(18,32,23,0.42)]">
          {/* Módulos izquierda */}
          <div className="flex items-center gap-0.5 sm:gap-1">
            {leftModules.map(renderDockItem)}
          </div>

          {/* Botón central Bento Launcher 360° */}
          <div className="mx-1 sm:mx-2 flex flex-col items-center">
            <button
              type="button"
              onClick={() => {
                setHoveredMod(null);
                onToggleBento(!bentoOpen);
              }}
              title="Abrir Hub Bento 360° (Ctrl+K)"
              aria-expanded={bentoOpen}
              className={`relative w-11 h-11 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center transition-all duration-200 border ${
                bentoOpen
                  ? 'bg-white text-[#24382C] border-white shadow-[0_0_25px_rgba(255,255,255,0.45)] scale-105'
                  : 'bg-gradient-to-br from-[#83A653] to-[#38845A] text-white border-[#A7C975]/60 shadow-[0_6px_22px_rgba(131,166,83,0.5)] hover:scale-110 hover:-translate-y-1'
              }`}
            >
              {bentoOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <div className="flex flex-col items-center leading-none">
                  <LayoutGrid className="w-4 h-4 mb-0.5" />
                  <span className="text-[9px] font-black font-mono tracking-tighter">360°</span>
                </div>
              )}
            </button>
          </div>

          {/* Módulos derecha */}
          {rightModules.length > 0 && (
            <div className="flex items-center gap-0.5 sm:gap-1">
              {rightModules.map(renderDockItem)}
            </div>
          )}

          {/* Separador + Botón Fijar / Auto-ocultar Dock */}
          <div className="hidden md:flex items-center pl-1.5 ml-1 border-l border-white/15">
            <button
              type="button"
              onClick={() => setIsPinned((p) => !p)}
              title={
                isPinned
                  ? 'Dock fijado (clic para auto-ocultar al bajar)'
                  : 'Auto-ocultamiento activo (clic para fijar dock)'
              }
              className={`p-2 rounded-xl transition-colors ${
                isPinned
                  ? 'text-white/60 hover:text-white hover:bg-white/10'
                  : 'text-[#A7C975] bg-white/10 hover:bg-white/20'
              }`}
            >
              {isPinned ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </nav>

      {/* OVERLAY BENTO LAUNCHER 360° */}
      {bentoOpen && (
        <div
          onClick={() => onToggleBento(false)}
          className="fixed inset-0 z-50 bg-[#121D16]/60 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl bg-[#F7F7F2]/95 backdrop-blur-xl border border-white/60 rounded-3xl shadow-2xl p-5 sm:p-7 space-y-5 max-h-[88vh] overflow-y-auto"
          >
            {/* Cabecera Bento */}
            <div className="flex items-center justify-between gap-3 border-b border-[#DDDCD1] pb-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-white p-1.5 border border-[#DDDCD1] shadow-xs flex items-center justify-center shrink-0">
                  <img
                    src="/isotipo_landa360.png"
                    alt="Landa360"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base sm:text-lg font-black text-[#24382C] tracking-tight">
                      Hub de Módulos Landa360
                    </h2>
                    <span className="hidden sm:inline-block text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-[#E9E5D9] text-[#536747]">
                      Ctrl+K
                    </span>
                  </div>
                  <p className="text-xs text-[#74796D]">
                    {tenantName} &bull; Seleccioná un módulo para navegar al instante
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onToggleBento(false)}
                className="p-2 rounded-xl bg-white border border-[#DDDCD1] text-[#74796D] hover:text-[#24382C] hover:bg-[#E9E5D9] transition-colors"
                aria-label="Cerrar Hub 360°"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Grilla Bento de Módulos */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {visibleModules.map((m) => {
                const Icon = m.icon;
                const isActive = moduloActivo === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => handleSelect(m.key)}
                    className={`group text-left p-4 rounded-2xl border transition-all duration-200 flex flex-col justify-between gap-3 ${
                      isActive
                        ? 'bg-[#24382C] text-white border-[#24382C] shadow-lg ring-2 ring-[#83A653]'
                        : 'bg-white text-[#24382C] border-[#DDDCD1] hover:border-[#83A653] hover:shadow-md hover:-translate-y-0.5'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                          isActive
                            ? 'bg-[#83A653] text-white'
                            : 'bg-[#83A653]/15 text-[#38845A] group-hover:bg-[#83A653] group-hover:text-white transition-colors'
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="flex items-center gap-1.5">
                        {isActive && (
                          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-[#83A653] text-white">
                            Activo
                          </span>
                        )}
                        {m.badge && !isActive && (
                          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-[#83A653]/15 text-[#38845A]">
                            {m.badge}
                          </span>
                        )}
                        <ArrowUpRight
                          className={`w-4 h-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${
                            isActive ? 'text-[#A7C975]' : 'text-[#74796D]'
                          }`}
                        />
                      </div>
                    </div>

                    <div>
                      <h3 className={`text-sm font-black ${isActive ? 'text-white' : 'text-[#24382C]'}`}>
                        {m.title}
                      </h3>
                      <p className={`text-[11px] mt-0.5 leading-snug ${isActive ? 'text-white/75' : 'text-[#74796D]'}`}>
                        {m.subtitle}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Pie Bento: Acceso rápido al asistente Armá tu Campo */}
            <div className="pt-2 border-t border-[#DDDCD1] flex flex-col sm:flex-row items-center justify-between gap-3">
              <span className="text-[11px] text-[#74796D]">
                Tip: pasá el cursor sobre cualquier módulo del dock inferior para abrir la medialuna de accesos rápidos.
              </span>
              <button
                type="button"
                onClick={() => {
                  onToggleBento(false);
                  onOpenWizard();
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-[#24382C] bg-[#E9E5D9] hover:bg-[#83A653] hover:text-white transition-colors flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Asistente "Armá tu campo" (FN-1.6)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
