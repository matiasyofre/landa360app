// ==============================================================================
// LANDA360: CONFIGURACIÓN CENTRALIZADA DE PARÁMETROS GENERALES (M1)
// Consolida parámetros Agrícolas (Tipos de Labor, Tipos de Amenaza) y
// Ganaderos (Categorías, Rodeos, Potreros, Fármacos, Motivos de Movimiento,
// Rubros de Costo) en un único espacio de Configuración.
// ==============================================================================

import React, { useState } from 'react';
import { parametrosService, ParametroItem } from '../../services/parametrosService';
import { GanaderiaParamManager } from '../m3_ganaderia/GanaderiaParamManager';
import {
  Tractor,
  Bug,
  Beef,
  ArrowRightLeft,
  DollarSign,
  Plus,
  Edit2,
  Trash2,
  Check,
  X,
  Sliders,
  Tag,
} from 'lucide-react';

interface ListEditorProps {
  titulo: string;
  descripcion: string;
  placeholder: string;
  items: ParametroItem[];
  onSave: (item: ParametroItem) => void;
  onDelete: (id: string) => void;
}

const ParametroListEditor: React.FC<ListEditorProps> = ({
  titulo,
  descripcion,
  placeholder,
  items,
  onSave,
  onDelete,
}) => {
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingNombre, setEditingNombre] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nuevoNombre.trim();
    if (!trimmed) return;
    onSave({
      id: `param_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      nombre: trimmed,
      codigo: trimmed,
    });
    setNuevoNombre('');
  };

  const handleStartEdit = (item: ParametroItem) => {
    setEditingId(item.id);
    setEditingNombre(item.nombre);
  };

  const handleConfirmEdit = (item: ParametroItem) => {
    const trimmed = editingNombre.trim();
    if (!trimmed) return;
    onSave({ ...item, nombre: trimmed });
    setEditingId(null);
    setEditingNombre('');
  };

  return (
    <div className="bg-campo-card border border-campo-borde rounded-2xl p-5 space-y-4 shadow-sm">
      <div>
        <h3 className="text-base font-bold text-campo-texto">{titulo}</h3>
        <p className="text-xs text-campo-muted mt-0.5">{descripcion}</p>
      </div>

      {/* Formulario de alta rápida */}
      <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={nuevoNombre}
          onChange={(e) => setNuevoNombre(e.target.value)}
          placeholder={placeholder}
          className="flex-1 bg-campo-blanco border border-campo-borde rounded-xl px-3.5 py-2 text-xs text-campo-texto focus:outline-none focus:border-campo-verde"
        />
        <button
          type="submit"
          className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-campo-verde hover:bg-campo-oliva text-white text-xs font-bold transition-colors shadow-sm shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Agregar</span>
        </button>
      </form>

      {/* Listado editable */}
      <div className="divide-y divide-campo-borde/70 border border-campo-borde rounded-xl overflow-hidden bg-campo-blanco">
        {items.length === 0 ? (
          <div className="p-4 text-center text-xs text-campo-muted">
            No hay elementos cargados. Agregá el primero arriba.
          </div>
        ) : (
          items.map((item) => {
            const isEditing = editingId === item.id;
            return (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-campo-arena/30 transition-colors"
              >
                {isEditing ? (
                  <div className="flex-1 flex items-center gap-2">
                    <input
                      type="text"
                      value={editingNombre}
                      onChange={(e) => setEditingNombre(e.target.value)}
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleConfirmEdit(item);
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      className="flex-1 bg-campo-card border border-campo-verde rounded-lg px-2.5 py-1 text-xs text-campo-texto focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleConfirmEdit(item)}
                      title="Guardar"
                      className="p-1.5 rounded-lg bg-campo-verde text-white hover:bg-campo-oliva"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      title="Cancelar"
                      className="p-1.5 rounded-lg bg-campo-arena text-campo-muted hover:text-campo-texto"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <>
                    <span className="text-xs font-semibold text-campo-texto">{item.nombre}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(item)}
                        title="Editar"
                        className="p-1.5 rounded-lg text-campo-muted hover:text-campo-bosque hover:bg-campo-arena transition-colors"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`¿Eliminar "${item.nombre}"?`)) {
                            onDelete(item.id);
                          }
                        }}
                        title="Eliminar"
                        className="p-1.5 rounded-lg text-campo-muted hover:text-campo-error hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export const ParametrosGeneralesManager: React.FC = () => {
  const [seccion, setSeccion] = useState<
    'ganaderia_catalogos' | 'finalidades_rodeo' | 'motivos_movimiento' | 'rubros_costo' | 'tipos_labor' | 'tipos_amenaza'
  >('ganaderia_catalogos');

  const [tiposLabor, setTiposLabor] = useState<ParametroItem[]>(() => parametrosService.getTiposLabor());
  const [tiposAmenaza, setTiposAmenaza] = useState<ParametroItem[]>(() => parametrosService.getTiposAmenaza());
  const [motivosMovimiento, setMotivosMovimiento] = useState<ParametroItem[]>(() =>
    parametrosService.getMotivosMovimiento()
  );
  const [rubrosCosto, setRubrosCosto] = useState<ParametroItem[]>(() => parametrosService.getRubrosCosto());
  const [finalidadesRodeo, setFinalidadesRodeo] = useState<ParametroItem[]>(() =>
    parametrosService.getFinalidadesRodeo()
  );

  const tabs: {
    id: typeof seccion;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'ganaderia_catalogos', label: 'Categorías, Rodeos & Potreros', icon: Beef },
    { id: 'finalidades_rodeo', label: 'Finalidades de Rodeo', icon: Tag },
    { id: 'motivos_movimiento', label: 'Motivos de Movimiento', icon: ArrowRightLeft },
    { id: 'rubros_costo', label: 'Rubros de Costo', icon: DollarSign },
    { id: 'tipos_labor', label: 'Tipos de Labor', icon: Tractor },
    { id: 'tipos_amenaza', label: 'Tipos de Amenaza', icon: Bug },
  ];

  return (
    <div className="space-y-5">
      <div className="bg-campo-card border border-campo-borde rounded-2xl p-5 shadow-sm">
        <div className="flex items-center gap-2.5 mb-3">
          <div className="w-9 h-9 rounded-xl bg-campo-arena flex items-center justify-center text-campo-bosque">
            <Sliders className="w-4 h-4 text-campo-verde" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-campo-texto">Parámetros Generales del Establecimiento</h2>
            <p className="text-xs text-campo-muted">
              Administrá los catálogos operativos de Agricultura y Ganadería desde un solo lugar.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-2 border-t border-campo-borde">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = seccion === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSeccion(t.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                  active
                    ? 'bg-campo-bosque text-white border-campo-bosque shadow-sm'
                    : 'bg-campo-blanco text-campo-muted border-campo-borde hover:text-campo-texto hover:bg-campo-arena/50'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-campo-verde' : 'text-campo-oliva'}`} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {seccion === 'ganaderia_catalogos' && <GanaderiaParamManager />}

      {seccion === 'finalidades_rodeo' && (
        <ParametroListEditor
          titulo="Finalidades de Rodeo"
          descripcion="Configurá las opciones de finalidad disponibles al crear o editar un Rodeo (ej. Cría, Recría, Invernada, Feedlot, Tambo)."
          placeholder="Ej. Ciclo Completo, Recría Pastoril, Exportación..."
          items={finalidadesRodeo}
          onSave={(item) => setFinalidadesRodeo(parametrosService.saveFinalidadRodeo(item))}
          onDelete={(id) => setFinalidadesRodeo(parametrosService.deleteFinalidadRodeo(id))}
        />
      )}

      {seccion === 'tipos_labor' && (
        <ParametroListEditor
          titulo="Tipos de Labores Agrícolas"
          descripcion="Definí las opciones disponibles al crear Prescripciones Técnicas y Órdenes de Trabajo."
          placeholder="Ej. Siembra de Pasturas, Desmalezado, Subsolado..."
          items={tiposLabor}
          onSave={(item) => setTiposLabor(parametrosService.saveTipoLabor(item))}
          onDelete={(id) => setTiposLabor(parametrosService.deleteTipoLabor(id))}
        />
      )}

      {seccion === 'tipos_amenaza' && (
        <ParametroListEditor
          titulo="Tipos de Amenazas y Monitoreo Sanitario"
          descripcion="Definí las categorías de plagas, malezas o enfermedades disponibles en Monitoreo Sanitario."
          placeholder="Ej. Maleza Resistente, Granizo, Estrés Hídrico..."
          items={tiposAmenaza}
          onSave={(item) => setTiposAmenaza(parametrosService.saveTipoAmenaza(item))}
          onDelete={(id) => setTiposAmenaza(parametrosService.deleteTipoAmenaza(id))}
        />
      )}

      {seccion === 'motivos_movimiento' && (
        <ParametroListEditor
          titulo="Motivos de Movimiento de Potreros"
          descripcion="Configurá los motivos disponibles al trasladar animales entre potreros."
          placeholder="Ej. Destete precoz, Apartado de venta, Suplementación..."
          items={motivosMovimiento}
          onSave={(item) => setMotivosMovimiento(parametrosService.saveMotivoMovimiento(item))}
          onDelete={(id) => setMotivosMovimiento(parametrosService.deleteMotivoMovimiento(id))}
        />
      )}

      {seccion === 'rubros_costo' && (
        <ParametroListEditor
          titulo="Rubros de Costo Ganadero"
          descripcion="Alta, modificación y eliminación de rubros para imputación de gastos ganaderos."
          placeholder="Ej. Suplementación Mineral, Honorarios Veterinarios..."
          items={rubrosCosto}
          onSave={(item) => setRubrosCosto(parametrosService.saveRubroCosto(item))}
          onDelete={(id) => setRubrosCosto(parametrosService.deleteRubroCosto(id))}
        />
      )}
    </div>
  );
};
