// ==============================================================================
// LANDA360: COMPONENTE UNIFICADO DE CABECERA Y SUB-MENÚ POR MÓDULO (PROPUESTA B)
// Segmented Bar agrupada en 1 sola fila con divisores verticales sutiles (|)
// Sin códigos técnicos (FN-x.x / BLOQUE A) — Diseño limpio para M1 a M6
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
}: Props<T>) {
  const nonEmptyGroups = groups.filter((g) => g.tabs.length > 0);

  return (
    <section className="bg-white rounded-3xl border border-[#DDDCD1] shadow-sm p-4 sm:p-5 space-y-4">
      {/* Fila Superior: Identidad del Módulo + Slot Contextual Derecho */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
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
            <p className="text-xs text-[#74796D] truncate sm:whitespace-normal leading-snug mt-0.5">
              {subtitle}
            </p>
          </div>
        </div>

        {rightSlot && <div className="shrink-0">{rightSlot}</div>}
      </div>

      {/* Fila Inferior: Segmented Bar Agrupada en 1 Fila con Divisores Verticales Sutiles */}
      <div
        role="tablist"
        aria-label={`Navegación interna de ${title}`}
        className="bg-[#F7F7F2] p-1.5 rounded-2xl border border-[#E9E5D9] flex items-center gap-1 overflow-x-auto"
      >
        {nonEmptyGroups.map((group, gIdx) => (
          <React.Fragment key={group.id}>
            {gIdx > 0 && (
              <span
                aria-hidden="true"
                className="w-px h-5 bg-[#DDDCD1] mx-1 shrink-0"
              />
            )}
            <div className="flex items-center gap-1 shrink-0">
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
                    className={`px-3 py-2 rounded-xl text-xs font-bold transition-all duration-150 flex items-center gap-1.5 whitespace-nowrap ${
                      isActive
                        ? 'bg-[#24382C] text-white shadow-sm'
                        : tab.highlight
                        ? 'text-[#38845A] bg-[#83A653]/12 hover:bg-[#83A653]/20'
                        : 'text-[#536747] hover:text-[#24382C] hover:bg-white/80'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isActive ? 'text-[#A7C975]' : 'text-[#83A653]'
                      }`}
                    />
                    <span>{tab.label}</span>
                    {tab.badge !== undefined && tab.badge !== null && tab.badge !== '' && (
                      <span
                        className={`text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-full ${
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
          </React.Fragment>
        ))}
      </div>
    </section>
  );
}
