import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { camposService, CampoEstablecimiento } from '../../services/camposService';
import {
  Building2,
  MapPin,
  Plus,
  Edit2,
  Trash2,
  Check,
  X,
  Layers,
} from 'lucide-react';

export const CamposManager: React.FC = () => {
  const { tenant } = useAuth();
  const tenantId = tenant?.id;

  const [campos, setCampos] = useState<CampoEstablecimiento[]>(() => camposService.getCampos(tenantId));
  const [nuevoCampo, setNuevoCampo] = useState({ nombre: '', localidad: '', superficieHa: '' });
  const [editingCampoId, setEditingCampoId] = useState<string | null>(null);
  const [editCampoDraft, setEditCampoDraft] = useState({ nombre: '', localidad: '', superficieHa: '' });

  useEffect(() => {
    const recargar = () => setCampos(camposService.getCampos(tenantId));
    recargar();
    window.addEventListener('landa360:campos-updated', recargar);
    return () => window.removeEventListener('landa360:campos-updated', recargar);
  }, [tenantId]);

  const handleAgregarCampo = (e: React.FormEvent) => {
    e.preventDefault();
    const nombre = nuevoCampo.nombre.trim();
    if (!nombre) return;
    const updated = camposService.saveCampo(
      {
        id: `campo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        tenantId: tenantId || '',
        nombre,
        localidad: nuevoCampo.localidad.trim(),
        superficieHa: Number(nuevoCampo.superficieHa) || 0,
        activo: true,
      },
      tenantId
    );
    setCampos(updated);
    setNuevoCampo({ nombre: '', localidad: '', superficieHa: '' });
  };

  const handleGuardarEdicionCampo = (campo: CampoEstablecimiento) => {
    const nombre = editCampoDraft.nombre.trim();
    if (!nombre) return;
    const updated = camposService.saveCampo(
      {
        ...campo,
        nombre,
        localidad: editCampoDraft.localidad.trim(),
        superficieHa: Number(editCampoDraft.superficieHa) || 0,
      },
      tenantId
    );
    setCampos(updated);
    setEditingCampoId(null);
  };

  const handleEliminarCampo = (campo: CampoEstablecimiento) => {
    if (campos.length <= 1) {
      alert('Debe existir al menos un campo activo en el establecimiento.');
      return;
    }
    if (window.confirm(`¿Eliminar el campo "${campo.nombre}"? Los lotes existentes no se borran.`)) {
      setCampos(camposService.deleteCampo(campo.id, tenantId));
    }
  };

  const totalHa = campos.reduce((acc, c) => acc + (Number(c.superficieHa) || 0), 0);

  return (
    <div className="space-y-5">
      {/* Cabecera central */}
      <div className="bg-campo-card border border-campo-borde rounded-2xl p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-campo-bosque text-white flex items-center justify-center shrink-0 shadow-sm">
            <Building2 className="w-5 h-5 text-campo-verde" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-campo-texto">
              Mis Campos / Establecimientos
            </h2>
            <p className="text-xs text-campo-muted mt-0.5">
              Cada campo es un establecimiento agrupador bajo tu mismo CUIT ({tenant?.cuit || '—'}) que contiene sus propios Lotes agrícolas y ganaderos.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 bg-campo-arena/70 px-4 py-2 rounded-xl border border-campo-borde font-mono text-xs shrink-0">
          <div>
            <span className="text-[10px] text-campo-muted uppercase block">Campos</span>
            <span className="font-bold text-campo-bosque text-sm">{campos.length}</span>
          </div>
          <div className="border-l border-campo-borde pl-3">
            <span className="text-[10px] text-campo-muted uppercase block">Superficie Total</span>
            <span className="font-bold text-campo-oliva text-sm">{totalHa.toLocaleString('es-AR')} ha</span>
          </div>
        </div>
      </div>

      {/* Formulario de alta de Campo */}
      <div className="bg-campo-card border border-campo-borde rounded-2xl p-5 space-y-4 shadow-sm">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-campo-bosque">
          <Plus className="w-4 h-4 text-campo-verde" />
          <span>Registrar Nuevo Campo</span>
        </div>

        <form onSubmit={handleAgregarCampo} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <input
            type="text"
            required
            value={nuevoCampo.nombre}
            onChange={(e) => setNuevoCampo({ ...nuevoCampo, nombre: e.target.value })}
            placeholder="Nombre del campo (ej. Estancia Tunquelén, Los Vasquitos...)"
            className="sm:col-span-5 bg-campo-blanco border border-campo-borde rounded-xl px-3.5 py-2 text-xs text-campo-texto focus:outline-none focus:border-campo-verde"
          />
          <input
            type="text"
            value={nuevoCampo.localidad}
            onChange={(e) => setNuevoCampo({ ...nuevoCampo, localidad: e.target.value })}
            placeholder="Localidad / Partido (opcional)"
            className="sm:col-span-3 bg-campo-blanco border border-campo-borde rounded-xl px-3.5 py-2 text-xs text-campo-texto focus:outline-none focus:border-campo-verde"
          />
          <input
            type="number"
            min="0"
            step="0.1"
            value={nuevoCampo.superficieHa}
            onChange={(e) => setNuevoCampo({ ...nuevoCampo, superficieHa: e.target.value })}
            placeholder="Superficie (ha)"
            className="sm:col-span-2 bg-campo-blanco border border-campo-borde rounded-xl px-3.5 py-2 text-xs font-mono text-campo-texto focus:outline-none focus:border-campo-verde"
          />
          <button
            type="submit"
            className="sm:col-span-2 flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-campo-verde hover:bg-campo-oliva text-white text-xs font-bold transition-colors shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Agregar Campo</span>
          </button>
        </form>

        {/* Listado de campos */}
        <div className="divide-y divide-campo-borde/70 border border-campo-borde rounded-xl overflow-hidden bg-campo-blanco">
          {campos.map((campo) => {
            const isEditing = editingCampoId === campo.id;
            return (
              <div
                key={campo.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 hover:bg-campo-arena/30 transition-colors"
              >
                {isEditing ? (
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={editCampoDraft.nombre}
                      onChange={(e) => setEditCampoDraft({ ...editCampoDraft, nombre: e.target.value })}
                      className="sm:col-span-5 bg-campo-card border border-campo-verde rounded-lg px-2.5 py-1.5 text-xs text-campo-texto focus:outline-none"
                    />
                    <input
                      type="text"
                      value={editCampoDraft.localidad}
                      onChange={(e) => setEditCampoDraft({ ...editCampoDraft, localidad: e.target.value })}
                      placeholder="Localidad"
                      className="sm:col-span-4 bg-campo-card border border-campo-borde rounded-lg px-2.5 py-1.5 text-xs text-campo-texto focus:outline-none"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={editCampoDraft.superficieHa}
                      onChange={(e) => setEditCampoDraft({ ...editCampoDraft, superficieHa: e.target.value })}
                      placeholder="ha"
                      className="sm:col-span-2 bg-campo-card border border-campo-borde rounded-lg px-2.5 py-1.5 text-xs font-mono text-campo-texto focus:outline-none"
                    />
                    <div className="sm:col-span-1 flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => handleGuardarEdicionCampo(campo)}
                        title="Guardar"
                        className="p-1.5 rounded-lg bg-campo-verde text-white hover:bg-campo-oliva"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingCampoId(null)}
                        title="Cancelar"
                        className="p-1.5 rounded-lg bg-campo-arena text-campo-muted hover:text-campo-texto"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-start gap-3">
                      <div className="w-8 h-8 rounded-lg bg-campo-arena flex items-center justify-center text-campo-bosque shrink-0 mt-0.5">
                        <Layers className="w-4 h-4 text-campo-verde" />
                      </div>
                      <div>
                        <span className="text-sm font-bold text-campo-texto block">{campo.nombre}</span>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-campo-muted mt-0.5">
                          {campo.localidad && (
                            <span className="flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-campo-oliva" />
                              {campo.localidad}
                            </span>
                          )}
                          <span className="font-mono font-semibold text-campo-oliva">
                            {(Number(campo.superficieHa) || 0).toLocaleString('es-AR')} ha
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCampoId(campo.id);
                          setEditCampoDraft({
                            nombre: campo.nombre,
                            localidad: campo.localidad || '',
                            superficieHa: String(campo.superficieHa || ''),
                          });
                        }}
                        title="Editar campo"
                        className="p-1.5 rounded-lg text-campo-muted hover:text-campo-bosque hover:bg-campo-arena transition-colors"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEliminarCampo(campo)}
                        title="Eliminar campo"
                        className="p-1.5 rounded-lg text-campo-muted hover:text-campo-error hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
