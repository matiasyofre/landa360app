// ==============================================================================
// LANDA360: COMPONENTE UNIFICADO DE CABECERA + MENÚ LATERAL IZQUIERDO POR MÓDULO
// Diseño limpio estilo Stripe / Notion (Propuesta C):
// - Cabecera compacta arriba + Menú vertical sticky a la izquierda (desktop)
// - En móvil/tablet colapsa a barra horizontal compacta
// - Convive con la Isla Flotante + Medialuna Radial en la parte inferior
// ==============================================================================

import React from 'react';

export interface ModuleNavTab<T extends string = string> {
  id: T;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string | number;
  highlight?: boolean;
}

export interface ModuleNavGroup<T extends string = string> {
  id: string;
  label?: string;
  tabs: ModuleNavTab<T>[];
}

interface Props<T extends string = string> {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  subtitle: string;
  statusBadge?: string;
  rightSlot?: React.ReactNode;
  groups: ModuleNavGroup<T>[];
  activeTab: T;
  onTabChange: (tabId: T) => void;
  children?: React.ReactNode;
}

export function ModuleHeaderNav<T extends string = string>({
  icon: ModuleIcon,
  title,
  subtitle,
  statusBadge,
  rightSlot,
  groups,
  activeTab,
  onTabChange,
  children,
}: Props<T>) {
  const nonEmptyGroups = groups.filter((g) => g.tabs.length > 0);
  const allTabs = nonEmptyGroups.flatMap((g) => g.tabs);

  return (
    <div className="space-y-5">
      {/* Cabecera Ultra-Limpia del Módulo */}
      <section className="bg-white rounded-3xl border border-[#DDDCD1] shadow-sm px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-[#83A653]/15 border border-[#83A653]/25 text-[#38845A] flex items-center justify-center shrink-0">
            <ModuleIcon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-black text-[#24382C] tracking-tight truncate">
                {title}
              </h2>
              {statusBadge && (
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-[#E9E5D9] text-[#536747] border border-[#DDDCD1] whitespace-nowrap">
                  {statusBadge}
                </span>
              )}
            </div>
            <p className="text-xs text-[#74796D] leading-snug mt-0.5">
              {subtitle}
            </p>
          </div>
        </div>

        {rightSlot && <div className="shrink-0">{rightSlot}</div>}
      </section>

      {/* Navegación Horizontal Compacta solo en Mobile / Tablet (< lg) */}
      <div
        role="tablist"
        aria-label={`Navegación móvil de ${title}`}
        className="lg:hidden bg-white p-1.5 rounded-2xl border border-[#DDDCD1] shadow-xs flex items-center gap-1 overflow-x-auto"
      >
        {allTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onTabChange(tab.id)}
              className={`px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap ${
                isActive
                  ? 'bg-[#24382C] text-white shadow-sm'
                  : 'text-[#536747] hover:text-[#24382C] hover:bg-[#F7F7F2]'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#A7C975]' : 'text-[#83A653]'}`} />
              <span>{tab.label}</span>
              {tab.badge !== undefined && tab.badge !== null && tab.badge !== '' && (
                <span
                  className={`text-[10px] font-mono font-bold px-1.5 rounded-full ${
                    isActive ? 'bg-[#83A653] text-white' : 'bg-[#E9E5D9] text-[#24382C]'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Layout de 2 Columnas en Desktop: Menú Lateral Izquierdo + Contenido Principal */}
      <div className="flex flex-col lg:flex-row items-start gap-6">
        {/* Sidebar Secundaria Izquierda del Módulo (sticky en desktop) */}
        <aside
          aria-label={`Menú lateral de ${title}`}
          className="hidden lg:block w-56 xl:w-60 shrink-0 sticky top-20 bg-white rounded-3xl border border-[#DDDCD1] shadow-sm p-3 space-y-3"
        >
          {nonEmptyGroups.map((group, gIdx) => (
            <div
              key={group.id}
              className={gIdx > 0 ? 'pt-3 border-t border-[#E9E5D9] space-y-1' : 'space-y-1'}
            >
              {group.label && (
                <span className="block px-3 pb-1 text-[10px] font-mono font-bold uppercase tracking-wider text-[#74796D]">
                  {group.label}
                </span>
              )}
              {group.tabs.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => onTabChange(tab.id)}
                    className={`w-full group relative flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-bold transition-all text-left ${
                      isActive
                        ? 'bg-[#24382C] text-white shadow-sm'
                        : tab.highlight
                        ? 'text-[#38845A] bg-[#83A653]/10 hover:bg-[#83A653]/20'
                        : 'text-[#536747] hover:text-[#24382C] hover:bg-[#F7F7F2]'
                    }`}
                  >
                    {/* Barra de acento lateral verde en ítem activo */}
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#83A653]"
                      />
                    )}
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-[#A7C975]' : 'text-[#83A653]'
                        }`}
                      />
                      <span className="truncate">{tab.label}</span>
                    </span>
                    {tab.badge !== undefined && tab.badge !== null && tab.badge !== '' && (
                      <span
                        className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                          isActive
                            ? 'bg-[#83A653] text-white'
                            : 'bg-[#E9E5D9] text-[#24382C]'
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </aside>

        {/* Área Principal de la Vista Activa */}
        <div className="flex-1 min-w-0 w-full space-y-6">{children}</div>
      </div>
    </div>
  );
}
