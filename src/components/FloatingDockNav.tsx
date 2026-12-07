// ==============================================================================
// LANDA360: NAVEGACIÓN VANGUARDISTA — ISLA FLOTANTE GLASSMORPHIC + BENTO 360°
// Respeta VITE_ENABLED_MODULES, soporta auto-ocultamiento en scroll y Ctrl+K
// ==============================================================================

import React, { useState, useEffect, useRef } from 'react';
import {
  Shield,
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
} from 'lucide-react';

export type NavModuleKey = 'M1' | 'M2' | 'M3' | 'M4' | 'M5' | 'M6';

export interface NavModuleMeta {
  key: NavModuleKey;
  shortLabel: string;
  title: string;
  subtitle: string;
  badge?: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const LANDA_MODULES_META: NavModuleMeta[] = [
  {
    key: 'M1',
    shortLabel: 'Seguridad',
    title: 'Seguridad & Equipo',
    subtitle: 'Roles RBAC, colaboradores, auditoría y respaldo 1 clic',
    icon: Shield,
  },
  {
    key: 'M2',
    shortLabel: 'Agrícola',
    title: 'Gestión Agrícola & Lotes',
    subtitle: 'Catastro satelital KML, órdenes de trabajo, plagas y margen',
    icon: Tractor,
  },
  {
    key: 'M3',
    shortLabel: 'Ganadería',
    title: 'Ganadería & RFID',
    subtitle: 'Inventario, mapa táctico de potreros, IATF y bastón RFID',
    icon: Beef,
  },
  {
    key: 'M4',
    shortLabel: 'Stock',
    title: 'Stock & Galpón',
    subtitle: 'Silos, granos a pizarra, insumos PPP y alertas de reposición',
    icon: Warehouse,
  },
  {
    key: 'M5',
    shortLabel: 'Finanzas',
    title: 'Finanzas, IVA & OCR',
    subtitle: 'Tesorería bimonetaria, conciliación IVA AFIP, cheques y Cash Flow',
    icon: Landmark,
  },
  {
    key: 'M6',
    shortLabel: 'Clima',
    title: 'Clima & Maquinaria',
    subtitle: 'Pluviómetro 12M, pronóstico, horómetros, service y nómina ART',
    badge: 'Nuevo',
    icon: CloudSun,
  },
];

interface Props {
  enabledModules: NavModuleKey[];
  moduloActivo: NavModuleKey;
  onSelectModulo: (mod: NavModuleKey) => void;
  onOpenWizard: () => void;
  tenantName: string;
  bentoOpen: boolean;
  onToggleBento: (open: boolean) => void;
}

export const FloatingDockNav: React.FC<Props> = ({
  enabledModules,
  moduloActivo,
  onSelectModulo,
  onOpenWizard,
  tenantName,
  bentoOpen,
  onToggleBento,
}) => {
  const [isPinned, setIsPinned] = useState<boolean>(true);
  const [hiddenByScroll, setHiddenByScroll] = useState<boolean>(false);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const lastScrollY = useRef<number>(0);

  const visibleModules = LANDA_MODULES_META.filter((m) => enabledModules.includes(m.key));

  // Dividir módulos a izquierda y derecha del botón central 360°
  const splitIdx = Math.ceil(visibleModules.length / 2);
  const leftModules = visibleModules.slice(0, splitIdx);
  const rightModules = visibleModules.slice(splitIdx);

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
      } else if (e.key === 'Escape' && bentoOpen) {
        onToggleBento(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [bentoOpen, onToggleBento]);

  const handleSelect = (mod: NavModuleKey) => {
    onSelectModulo(mod);
    onToggleBento(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderDockItem = (m: NavModuleMeta) => {
    const Icon = m.icon;
    const isActive = moduloActivo === m.key;
    const isHovered = hoveredKey === m.key;

    return (
      <div key={m.key} className="relative flex flex-col items-center">
        {/* Tooltip flotante sobre el ícono */}
        <div
          className={`pointer-events-none absolute -top-11 px-2.5 py-1 rounded-lg bg-[#16231B] text-white text-[11px] font-bold whitespace-nowrap shadow-lg border border-white/15 transition-all duration-150 ${
            isHovered ? 'opacity-100 -translate-y-0.5' : 'opacity-0 translate-y-1'
          }`}
        >
          {m.title}
        </div>

        <button
          type="button"
          onClick={() => handleSelect(m.key)}
          onMouseEnter={() => setHoveredKey(m.key)}
          onMouseLeave={() => setHoveredKey(null)}
          aria-label={m.title}
          aria-current={isActive ? 'page' : undefined}
          className={`group relative flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-2xl transition-all duration-200 ${
            isActive
              ? 'bg-[#83A653] text-white shadow-[0_6px_20px_rgba(131,166,83,0.45)] -translate-y-1 scale-105'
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
              onClick={() => onToggleBento(!bentoOpen)}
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
                Tip: podés fijar o auto-ocultar la isla inferior usando el ícono de pin en el dock.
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
