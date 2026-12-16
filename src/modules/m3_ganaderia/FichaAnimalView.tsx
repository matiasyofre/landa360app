// ==============================================================================
// LANDA360: FN-3.7 FICHA INDIVIDUAL DE ANIMAL Y TRAZABILIDAD DE VIDA
// Historial cronológico de pesadas, cambios de potrero, sanidad y genealogía
// ==============================================================================

import React, { useState } from 'react';
import { ganaderiaService } from '../../services/ganaderiaService';
import { Animal, PesadaAnimal, EventoSanitario, CategoriaGanadera, Rodeo, PotreroGanadero } from '../../types/ganaderia';
import { Award, ArrowLeft, HeartPulse, Scale, Edit2, Trash2, X } from 'lucide-react';

interface Props {
  animalInicial?: Animal | null;
  onVolver?: () => void;
}

export const FichaAnimalView: React.FC<Props> = ({ animalInicial, onVolver }) => {
  const [animales, setAnimales] = useState<Animal[]>(ganaderiaService.getAnimales());
  const [animalActivo, setAnimalActivo] = useState<Animal | null>(animalInicial || (animales.length > 0 ? animales[0] : null));
  const [pesadas] = useState<PesadaAnimal[]>(ganaderiaService.getPesadas());
  const [eventosSanitarios] = useState<EventoSanitario[]>(ganaderiaService.getEventosSanitarios());
  const [categorias] = useState<CategoriaGanadera[]>(ganaderiaService.getCategorias());
  const [rodeos] = useState<Rodeo[]>(ganaderiaService.getRodeos());
  const [potreros] = useState<PotreroGanadero[]>(ganaderiaService.getPotreros());

  const [modalEditar, setModalEditar] = useState(false);
  const [editForm, setEditForm] = useState<Partial<Animal>>({});

  const handleAbrirEditar = () => {
    if (!animalActivo) return;
    setEditForm({ ...animalActivo });
    setModalEditar(true);
  };

  const handleGuardarEdicion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!animalActivo || !editForm.caravana_visual?.trim()) return;

    const actualizado: Animal = {
      ...animalActivo,
      caravana_visual: editForm.caravana_visual.trim(),
      caravana_rfid: editForm.caravana_rfid?.trim() || undefined,
      rp: editForm.rp?.trim() || undefined,
      categoria_id: editForm.categoria_id || animalActivo.categoria_id,
      rodeo_id: editForm.rodeo_id || undefined,
      potrero_id: editForm.potrero_id || undefined,
      raza: editForm.raza || animalActivo.raza,
      sexo: (editForm.sexo as Animal['sexo']) || animalActivo.sexo,
      peso_actual_kg: Number(editForm.peso_actual_kg) || 0,
      estado: (editForm.estado as Animal['estado']) || animalActivo.estado,
      origen: (editForm.origen as Animal['origen']) || animalActivo.origen,
      fecha_nacimiento: editForm.fecha_nacimiento || undefined,
      madre_caravana: editForm.madre_caravana?.trim() || undefined,
      padre_caravana: editForm.padre_caravana?.trim() || undefined,
      notas: editForm.notas?.trim() || undefined,
    };

    const updatedList = ganaderiaService.saveAnimal(actualizado);
    setAnimales(updatedList);
    const refreshed = updatedList.find(a => a.id === actualizado.id) || actualizado;
    setAnimalActivo(refreshed);
    setModalEditar(false);
  };

  const handleEliminarAnimal = () => {
    if (!animalActivo) return;
    if (!window.confirm(`¿Eliminar permanentemente la ficha del animal "${animalActivo.caravana_visual}"?`)) return;
    const updatedList = ganaderiaService.deleteAnimal(animalActivo.id);
    setAnimales(updatedList);
    setAnimalActivo(updatedList.length > 0 ? updatedList[0] : null);
    if (updatedList.length === 0 && onVolver) onVolver();
  };

  if (!animalActivo || animales.length === 0) {
    return (
      <div className="bg-[#FFFFFF] rounded-2xl border border-dashed border-[#DDDCD1] p-12 text-center text-[#74796D] shadow-sm">
        <Award className="w-12 h-12 text-[#B6A77D] mx-auto mb-3 opacity-50" />
        <h4 className="font-bold text-base text-[#24382C] mb-1">No hay animales en el inventario</h4>
        <p className="text-xs max-w-sm mx-auto mb-4">
          Para visualizar fichas individuales con trazabilidad, cargue primero un archivo de bastón Tru-Test en la pestaña RFID o registre un animal en el inventario.
        </p>
        {onVolver && (
          <button
            onClick={onVolver}
            className="px-4 py-2 bg-[#83A653] hover:bg-[#536747] text-white text-xs font-bold rounded-xl transition-all"
          >
            Ir al Inventario
          </button>
        )}
      </div>
    );
  }

  // Filtrar eventos de este animal
  const historialPesadas = pesadas.filter(p => p.animal_id === animalActivo.id);
  const historialSanitario = eventosSanitarios.filter(s => s.animal_id === animalActivo.id || s.rodeo_id === animalActivo.rodeo_id);

  return (
    <div className="space-y-6">
      {/* HEADER & SELECTOR DE ANIMAL */}
      <div className="bg-[#FFFFFF] p-5 rounded-2xl border border-[#DDDCD1] shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {onVolver && (
            <button
              onClick={onVolver}
              className="p-2 border border-[#DDDCD1] hover:bg-[#F7F7F2] rounded-xl text-[#74796D] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div>
            <div className="flex items-center gap-2">
              <Award className="w-5 h-5 text-[#83A653]" />
              <h3 className="text-lg font-bold text-[#24382C]">Ficha Individual & Trazabilidad de Vida</h3>
            </div>
            <p className="text-xs text-[#74796D] mt-0.5">
              Hoja de vida completa, genealogía, pesadas históricas y eventos sanitarios.
            </p>
          </div>
        </div>

        {/* Selector rápido de animal + Editar / Eliminar */}
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          <span className="text-xs font-semibold text-[#74796D] whitespace-nowrap">Cambiar animal:</span>
          <select
            value={animalActivo.id}
            onChange={e => {
              const a = animales.find(item => item.id === e.target.value);
              if (a) setAnimalActivo(a);
            }}
            className="text-xs px-3 py-2 border border-[#DDDCD1] rounded-xl font-bold text-[#24382C] focus:outline-none focus:border-[#83A653] w-full md:w-56"
          >
            {animales.map(a => (
              <option key={a.id} value={a.id}>
                {a.caravana_visual} ({a.categoria_nombre || a.raza}) - {a.peso_actual_kg} kg
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleAbrirEditar}
            className="flex items-center gap-1.5 px-3 py-2 bg-[#F7F7F2] hover:bg-[#E9E5D9] text-[#24382C] border border-[#DDDCD1] text-xs font-bold rounded-xl transition-colors"
          >
            <Edit2 className="w-3.5 h-3.5 text-[#83A653]" />
            Editar
          </button>
          <button
            type="button"
            onClick={handleEliminarAnimal}
            className="flex items-center gap-1.5 px-3 py-2 bg-[#C65B50]/10 hover:bg-[#C65B50] text-[#C65B50] hover:text-white border border-[#C65B50]/30 text-xs font-bold rounded-xl transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Eliminar
          </button>
        </div>
      </div>

      {/* TARJETA DE IDENTIFICACIÓN & GENEALOGÍA */}
      <div className="bg-[#FFFFFF] rounded-2xl border border-[#DDDCD1] p-6 shadow-sm">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between pb-4 border-b border-[#DDDCD1] gap-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-[#24382C] text-[#F7F7F2] flex flex-col items-center justify-center font-bold font-mono">
              <span className="text-[10px] text-[#83A653] uppercase">Caravana</span>
              <span className="text-lg">{animalActivo.caravana_visual}</span>
            </div>
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="px-2.5 py-0.5 bg-[#83A653]/15 text-[#38845A] font-bold text-xs rounded-full">
                  {animalActivo.estado}
                </span>
                <span className="text-xs text-[#74796D]">•</span>
                <span className="text-xs font-semibold text-[#24382C]">{animalActivo.raza}</span>
                <span className="text-xs text-[#74796D]">({animalActivo.sexo})</span>
              </div>
              <p className="text-xs text-[#74796D] font-mono">
                Transponder RFID ISO: <span className="text-[#536747] font-bold">{animalActivo.caravana_rfid || 'Sin Chip'}</span>
                {animalActivo.rp && (
                  <span className="ml-3 px-2 py-0.5 bg-[#E9E5D9] text-[#24382C] rounded font-bold">
                    RP: {animalActivo.rp}
                  </span>
                )}
              </p>
              {(animalActivo.condicion_corporal || animalActivo.tacto) && (
                <div className="flex items-center gap-2 mt-1 text-xs">
                  {animalActivo.condicion_corporal && (
                    <span className="px-2 py-0.5 bg-[#B6A77D]/20 text-[#343B2D] rounded-full font-bold">
                      Condición Corporal: {animalActivo.condicion_corporal}/9
                    </span>
                  )}
                  {animalActivo.tacto && (
                    <span className="px-2 py-0.5 bg-[#38845A]/15 text-[#38845A] rounded-full font-bold">
                      Tacto: {animalActivo.tacto}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-6">
            <div className="text-right">
              <span className="text-[10px] text-[#74796D] uppercase block">Peso Actual</span>
              <span className="text-2xl font-bold font-mono text-[#24382C]">{animalActivo.peso_actual_kg} kg</span>
            </div>
            <div className="text-right">
              <span className="text-[10px] text-[#74796D] uppercase block">Ganancia Diaria (GDP)</span>
              <span className={`text-2xl font-bold font-mono ${animalActivo.gdp_historica_kg_dia >= 0 ? 'text-[#83A653]' : 'text-[#C65B50]'}`}>
                {animalActivo.gdp_historica_kg_dia >= 0 ? '+' : ''}{animalActivo.gdp_historica_kg_dia.toFixed(3)} kg/d
              </span>
            </div>
          </div>
        </div>

        {/* METADATOS Y GENEALOGÍA */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4 pt-2 text-xs">
          <div className="p-3 bg-[#F7F7F2] rounded-xl border border-[#DDDCD1]/60">
            <span className="text-[10px] text-[#74796D] uppercase block">Categoría Asignada</span>
            <span className="font-bold text-[#24382C]">{animalActivo.categoria_nombre || 'General'}</span>
            <span className="text-[10px] text-[#83A653] font-bold block mt-0.5">Factor: {(animalActivo.factor_ev || 1.0).toFixed(2)} EV</span>
          </div>

          <div className="p-3 bg-[#F7F7F2] rounded-xl border border-[#DDDCD1]/60">
            <span className="text-[10px] text-[#74796D] uppercase block">Rodeo y Potrero</span>
            <span className="font-bold text-[#24382C] block">{animalActivo.rodeo_nombre || 'Sin rodeo'}</span>
            <span className="text-[11px] text-[#536747] block mt-0.5">{animalActivo.potrero_nombre || 'Sin potrero'}</span>
          </div>

          <div className="p-3 bg-[#F7F7F2] rounded-xl border border-[#DDDCD1]/60">
            <span className="text-[10px] text-[#74796D] uppercase block">Origen y Nacimiento</span>
            <span className="font-bold text-[#24382C] block">{animalActivo.origen}</span>
            <span className="text-[11px] text-[#74796D] block mt-0.5">{animalActivo.fecha_nacimiento || 'Fecha no informada'}</span>
          </div>

          <div className="p-3 bg-[#F7F7F2] rounded-xl border border-[#DDDCD1]/60">
            <span className="text-[10px] text-[#74796D] uppercase block">Genealogía / Padres</span>
            <span className="text-[#343B2D] block">Madre: <b className="font-mono">{animalActivo.madre_caravana || 'Desconocida'}</b></span>
            <span className="text-[#343B2D] block">Padre: <b className="font-mono">{animalActivo.padre_caravana || 'Desconocido'}</b></span>
          </div>
        </div>

        {/* BLOQUE REPRODUCTIVO / IATF (si aplica) */}
        {(animalActivo.iatf_estado || animalActivo.toro_iatf || animalActivo.eco_diagnostico || animalActivo.padre_repaso || animalActivo.iatf_campana_actual) && (
          <div className="mt-4 pt-3 border-t border-[#DDDCD1] grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
            <div className="p-2.5 bg-[#F7F7F2] rounded-xl border border-[#DDDCD1]/60">
              <span className="text-[10px] text-[#74796D] uppercase block">IATF Anterior</span>
              <span className="font-bold text-[#24382C]">{animalActivo.iatf_estado || '—'}</span>
            </div>
            <div className="p-2.5 bg-[#F7F7F2] rounded-xl border border-[#DDDCD1]/60">
              <span className="text-[10px] text-[#74796D] uppercase block">Toro IATF</span>
              <span className="font-bold font-mono text-[#52849A]">{animalActivo.toro_iatf || '—'}</span>
            </div>
            <div className="p-2.5 bg-[#F7F7F2] rounded-xl border border-[#DDDCD1]/60">
              <span className="text-[10px] text-[#74796D] uppercase block">Ecografía</span>
              <span className={`font-bold ${animalActivo.eco_diagnostico === 'P' ? 'text-[#38845A]' : animalActivo.eco_diagnostico === 'V' ? 'text-[#C65B50]' : 'text-[#24382C]'}`}>
                {animalActivo.eco_diagnostico === 'P' ? 'Preñada (P)' : animalActivo.eco_diagnostico === 'V' ? 'Vacía (V)' : animalActivo.eco_diagnostico || '—'}
              </span>
            </div>
            <div className="p-2.5 bg-[#F7F7F2] rounded-xl border border-[#DDDCD1]/60">
              <span className="text-[10px] text-[#74796D] uppercase block">Padre Repaso</span>
              <span className="font-bold text-[#24382C]">{animalActivo.padre_repaso || '—'}</span>
            </div>
            <div className="p-2.5 bg-[#F7F7F2] rounded-xl border border-[#DDDCD1]/60">
              <span className="text-[10px] text-[#74796D] uppercase block">IATF Actual</span>
              <span className="font-bold font-mono text-[#38845A]">{animalActivo.iatf_campana_actual || '—'}</span>
            </div>
          </div>
        )}
      </div>

      {/* LÍNEA DE TIEMPO: HISTORIAL DE PESADAS & SANIDAD */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* HISTORIAL DE PESADAS */}
        <div className="bg-[#FFFFFF] rounded-2xl border border-[#DDDCD1] p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <Scale className="w-4 h-4 text-[#83A653]" />
            <h4 className="font-bold text-sm text-[#24382C]">Historial de Pesadas & Curva de Peso</h4>
          </div>

          {historialPesadas.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#74796D] bg-[#F7F7F2] rounded-xl border border-dashed border-[#DDDCD1]">
              Peso inicial registrado: <b>{animalActivo.peso_actual_kg} kg</b> ({animalActivo.fecha_ultima_pesada || 'Hoy'}).
              <br />Las pesadas futuras en manga calcularán la GDP automáticamente.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-[#343B2D]">
                <thead className="bg-[#F7F7F2] text-[#74796D] uppercase text-[10px] tracking-wider border-b border-[#DDDCD1]">
                  <tr>
                    <th className="py-2.5 px-3">Fecha</th>
                    <th className="py-2.5 px-3 text-right">Peso (kg)</th>
                    <th className="py-2.5 px-3 text-right">Días</th>
                    <th className="py-2.5 px-3 text-right">GDP (kg/d)</th>
                    <th className="py-2.5 px-3">Balanza</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DDDCD1]">
                  {historialPesadas.map(p => (
                    <tr key={p.id}>
                      <td className="py-2 px-3 font-mono">{p.fecha}</td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-[#24382C]">{p.peso_kg} kg</td>
                      <td className="py-2 px-3 text-right font-mono text-[#74796D]">{p.dias_transcurridos || '-'}</td>
                      <td className={`py-2 px-3 text-right font-mono font-bold ${p.gdp_kg_dia !== undefined && p.gdp_kg_dia < 0 ? 'text-[#C65B50]' : 'text-[#83A653]'}`}>
                        {p.gdp_kg_dia !== undefined ? `${p.gdp_kg_dia >= 0 ? '+' : ''}${p.gdp_kg_dia.toFixed(3)}` : '-'}
                      </td>
                      <td className="py-2 px-3 text-[#74796D] text-[11px]">{p.origen_pesada}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* EVENTOS SANITARIOS APLICADOS */}
        <div className="bg-[#FFFFFF] rounded-2xl border border-[#DDDCD1] p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <HeartPulse className="w-4 h-4 text-[#C65B50]" />
            <h4 className="font-bold text-sm text-[#24382C]">Tratamientos y Vacunaciones</h4>
          </div>

          {historialSanitario.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#74796D] bg-[#F7F7F2] rounded-xl border border-dashed border-[#DDDCD1]">
              Sin intervenciones sanitarias o vacunas pendientes para este animal.
            </div>
          ) : (
            <div className="space-y-2.5">
              {historialSanitario.map(s => (
                <div key={s.id} className="p-3 bg-[#F7F7F2] rounded-xl border border-[#DDDCD1]/60 flex items-center justify-between text-xs">
                  <div>
                    <h5 className="font-bold text-[#24382C]">{s.farmaco_nombre}</h5>
                    <p className="text-[11px] text-[#74796D]">
                      Aplicado: {s.fecha} • {s.dosis_aplicada || 'Dosis reglamentaria'}
                    </p>
                  </div>
                  <div className="text-right">
                    {s.fecha_fin_carencia ? (
                      <span className="text-[10px] font-bold text-[#C65B50] bg-[#C65B50]/10 px-2 py-0.5 rounded-full block">
                        Carencia hasta {s.fecha_fin_carencia}
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold text-[#38845A] bg-[#38845A]/10 px-2 py-0.5 rounded-full block">
                        Libre de Carencia
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* MODAL EDITAR FICHA ANIMAL */}
      {modalEditar && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-[100] p-4">
          <form
            onSubmit={handleGuardarEdicion}
            className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-[#DDDCD1] max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#DDDCD1]">
              <h3 className="text-base font-bold text-[#24382C]">Editar Ficha del Animal</h3>
              <button
                type="button"
                onClick={() => setModalEditar(false)}
                className="p-1 text-[#74796D] hover:text-[#24382C]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-[#343B2D] mb-1">Caravana Visual *</label>
                  <input
                    type="text"
                    required
                    value={editForm.caravana_visual || ''}
                    onChange={e => setEditForm({ ...editForm, caravana_visual: e.target.value })}
                    className="w-full px-3 py-2 border border-[#DDDCD1] rounded-lg font-mono focus:outline-none focus:border-[#83A653]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#343B2D] mb-1">Chip RFID</label>
                  <input
                    type="text"
                    value={editForm.caravana_rfid || ''}
                    onChange={e => setEditForm({ ...editForm, caravana_rfid: e.target.value })}
                    className="w-full px-3 py-2 border border-[#DDDCD1] rounded-lg font-mono focus:outline-none focus:border-[#83A653]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#343B2D] mb-1">RP (Registro Particular)</label>
                  <input
                    type="text"
                    value={editForm.rp || ''}
                    onChange={e => setEditForm({ ...editForm, rp: e.target.value })}
                    className="w-full px-3 py-2 border border-[#DDDCD1] rounded-lg font-mono focus:outline-none focus:border-[#83A653]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-[#343B2D] mb-1">Categoría</label>
                  <select
                    value={editForm.categoria_id || ''}
                    onChange={e => setEditForm({ ...editForm, categoria_id: e.target.value })}
                    className="w-full px-3 py-2 border border-[#DDDCD1] rounded-lg focus:outline-none focus:border-[#83A653]"
                  >
                    {categorias.map(c => (
                      <option key={c.id} value={c.id}>{c.nombre} ({c.factor_ev} EV)</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#343B2D] mb-1">Rodeo</label>
                  <select
                    value={editForm.rodeo_id || ''}
                    onChange={e => setEditForm({ ...editForm, rodeo_id: e.target.value })}
                    className="w-full px-3 py-2 border border-[#DDDCD1] rounded-lg focus:outline-none focus:border-[#83A653]"
                  >
                    <option value="">Sin rodeo</option>
                    {rodeos.map(r => (
                      <option key={r.id} value={r.id}>{r.nombre}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#343B2D] mb-1">Potrero</label>
                  <select
                    value={editForm.potrero_id || ''}
                    onChange={e => setEditForm({ ...editForm, potrero_id: e.target.value })}
                    className="w-full px-3 py-2 border border-[#DDDCD1] rounded-lg focus:outline-none focus:border-[#83A653]"
                  >
                    <option value="">Sin potrero</option>
                    {potreros.map(p => (
                      <option key={p.id} value={p.id}>{p.nombre}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-[#343B2D] mb-1">Raza</label>
                  <input
                    type="text"
                    value={editForm.raza || ''}
                    onChange={e => setEditForm({ ...editForm, raza: e.target.value })}
                    className="w-full px-3 py-2 border border-[#DDDCD1] rounded-lg focus:outline-none focus:border-[#83A653]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#343B2D] mb-1">Sexo</label>
                  <select
                    value={editForm.sexo || 'Hembra'}
                    onChange={e => setEditForm({ ...editForm, sexo: e.target.value as Animal['sexo'] })}
                    className="w-full px-3 py-2 border border-[#DDDCD1] rounded-lg focus:outline-none focus:border-[#83A653]"
                  >
                    <option value="Hembra">Hembra</option>
                    <option value="Macho">Macho</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#343B2D] mb-1">Peso Actual (kg)</label>
                  <input
                    type="number"
                    value={editForm.peso_actual_kg ?? 0}
                    onChange={e => setEditForm({ ...editForm, peso_actual_kg: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-[#DDDCD1] rounded-lg font-mono focus:outline-none focus:border-[#83A653]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#343B2D] mb-1">Estado</label>
                  <select
                    value={editForm.estado || 'Activo'}
                    onChange={e => setEditForm({ ...editForm, estado: e.target.value as Animal['estado'] })}
                    className="w-full px-3 py-2 border border-[#DDDCD1] rounded-lg focus:outline-none focus:border-[#83A653]"
                  >
                    <option value="Activo">Activo</option>
                    <option value="Vendido">Vendido</option>
                    <option value="Muerto">Muerto</option>
                    <option value="Consumido">Consumido</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-[#343B2D] mb-1">Fecha de Nacimiento</label>
                  <input
                    type="date"
                    value={editForm.fecha_nacimiento || ''}
                    onChange={e => setEditForm({ ...editForm, fecha_nacimiento: e.target.value })}
                    className="w-full px-3 py-2 border border-[#DDDCD1] rounded-lg font-mono focus:outline-none focus:border-[#83A653]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#343B2D] mb-1">Madre (Caravana)</label>
                  <input
                    type="text"
                    value={editForm.madre_caravana || ''}
                    onChange={e => setEditForm({ ...editForm, madre_caravana: e.target.value })}
                    placeholder="Desconocida"
                    className="w-full px-3 py-2 border border-[#DDDCD1] rounded-lg focus:outline-none focus:border-[#83A653]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#343B2D] mb-1">Padre / Toro</label>
                  <input
                    type="text"
                    value={editForm.padre_caravana || ''}
                    onChange={e => setEditForm({ ...editForm, padre_caravana: e.target.value })}
                    placeholder="Desconocido"
                    className="w-full px-3 py-2 border border-[#DDDCD1] rounded-lg focus:outline-none focus:border-[#83A653]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#343B2D] mb-1">Notas / Observaciones</label>
                <textarea
                  rows={2}
                  value={editForm.notas || ''}
                  onChange={e => setEditForm({ ...editForm, notas: e.target.value })}
                  className="w-full px-3 py-2 border border-[#DDDCD1] rounded-lg focus:outline-none focus:border-[#83A653]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 mt-6 pt-3 border-t border-[#DDDCD1]">
              <button
                type="button"
                onClick={() => setModalEditar(false)}
                className="px-4 py-2 border border-[#DDDCD1] rounded-lg text-xs font-semibold text-[#74796D] hover:bg-[#F7F7F2]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-[#83A653] hover:bg-[#536747] text-white rounded-lg text-xs font-bold transition-colors shadow-sm"
              >
                Guardar Cambios
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
