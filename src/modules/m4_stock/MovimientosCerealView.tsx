// ==============================================================================
// LANDA360: FN-4.3 - REGISTRO DE MOVIMIENTOS DE CEREAL & MERMAS SAGyP
// Carta de porte, bruto/tara, tabla oficial SAGyP de secado + manipuleo + zaranda
// ==============================================================================

import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { stockService, calcularMermaSAGyP } from '../../services/stockService';
import {
  SiloAcopio,
  MovimientoGrano,
  TipoMovimientoGrano,
  TABLA_SAGYP,
} from '../../types/stock';
import {
  Truck,
  ArrowUpRight,
  ArrowDownLeft,
  Calculator,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

interface Props {
  preselectedSiloId?: string | null;
  onDataChange?: () => void;
}

const TIPO_MOV_LABELS: Record<TipoMovimientoGrano, { label: string; ingreso: boolean }> = {
  ingreso_cosecha: { label: 'Ingreso de Cosecha / Tolva', ingreso: true },
  egreso_venta: { label: 'Egreso por Venta / Camión', ingreso: false },
  extraccion_parcial: { label: 'Extracción Parcial de Bolsa', ingreso: false },
  consumo_ganadero: { label: 'Consumo Ganadero / Feedlot', ingreso: false },
  traslado_interno: { label: 'Traslado Interno', ingreso: false },
  ajuste_merma: { label: 'Ajuste por Merma de Acopio', ingreso: false },
};

export const MovimientosCerealView: React.FC<Props> = ({ preselectedSiloId, onDataChange }) => {
  const { tenant, user } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [silos, setSilos] = useState<SiloAcopio[]>([]);
  const [movimientos, setMovimientos] = useState<MovimientoGrano[]>([]);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    siloId: preselectedSiloId || '',
    tipoMovimiento: 'ingreso_cosecha' as TipoMovimientoGrano,
    fecha: new Date().toISOString().split('T')[0],
    cartaPorte: '',
    patenteCamion: '',
    chofer: '',
    origenDestino: '',
    pesoBrutoKg: 45000,
    taraKg: 15000,
    humedadPct: 15.2,
    zarandaPct: 0.5,
    observaciones: '',
  });

  const cargar = async () => {
    const [s, m] = await Promise.all([
      stockService.obtenerSilos(tenantId),
      stockService.obtenerMovimientosGranos(tenantId),
    ]);
    setSilos(s);
    setMovimientos(m);
    if (!form.siloId && s.length > 0) {
      setForm((prev) => ({
        ...prev,
        siloId: preselectedSiloId || s[0].id,
        humedadPct: s[0].humedadPct,
      }));
    }
  };

  useEffect(() => {
    cargar();
  }, [tenantId, preselectedSiloId]);

  const siloSeleccionado = silos.find((s) => s.id === form.siloId);
  const cultivoActual = siloSeleccionado?.cultivo || 'Soja';

  // Cálculo SAGyP en tiempo real
  const preview = calcularMermaSAGyP(
    cultivoActual,
    form.pesoBrutoKg,
    form.taraKg,
    form.humedadPct,
    form.zarandaPct
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setMensajeExito(null);

    if (!siloSeleccionado) {
      setErrorMsg('Primero debes registrar al menos un Silo o Silobolsa en FN-4.1.');
      return;
    }
    if (preview.pesoNetoFisicoKg <= 0) {
      setErrorMsg('El Peso Bruto debe ser mayor que la Tara.');
      return;
    }

    try {
      const res = await stockService.registrarMovimientoGrano(tenantId, {
        ...form,
        origenDestino: form.origenDestino.trim() || (form.tipoMovimiento === 'ingreso_cosecha' ? 'Cosecha Propia' : 'Puerto / Acopio'),
        usuarioRegistro: user?.nombreCompleto || 'Balancero',
      });
      setMensajeExito(
        `Movimiento asentado: ${res.movimiento.toneladasNetasComerciales.toFixed(3)} tn netas comerciales (merma SAGyP ${res.movimiento.mermaTotalPct}%). Nuevo saldo de ${res.siloActualizado.codigo}: ${res.siloActualizado.toneladasActuales} tn.`
      );
      setForm((prev) => ({ ...prev, cartaPorte: '', observaciones: '' }));
      await cargar();
      onDataChange?.();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al registrar el movimiento.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* FORMULARIO DE CARGA DE BALANZA / CARTA DE PORTE */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-white p-6 rounded-2xl border border-[#DDDCD1] shadow-sm space-y-4 text-xs"
        >
          <div className="flex items-center justify-between border-b border-[#E9E5D9] pb-3">
            <div className="flex items-center gap-2">
              <Truck className="w-5 h-5 text-[#83A653]" />
              <div>
                <h3 className="text-sm font-black text-[#24382C]">Registro de Balanza & Carta de Porte (FN-4.3)</h3>
                <p className="text-[11px] text-[#74796D]">Aplica tabla oficial reglamentaria SAGyP de secado, manipuleo y zaranda.</p>
              </div>
            </div>
          </div>

          {mensajeExito && (
            <div className="p-3 rounded-xl bg-[#38845A]/15 border border-[#38845A]/30 text-[#24382C] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#38845A] shrink-0 mt-0.5" />
              <span>{mensajeExito}</span>
            </div>
          )}
          {errorMsg && (
            <div className="p-3 rounded-xl bg-[#C65B50]/15 border border-[#C65B50]/30 text-[#C65B50] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-[#24382C] mb-1">Silo / Silobolsa *</label>
              <select
                required
                value={form.siloId}
                onChange={(e) => setForm({ ...form, siloId: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-semibold"
              >
                {silos.length === 0 && <option value="">Sin silos cargados...</option>}
                {silos.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.codigo} — {s.cultivo} ({s.toneladasActuales} tn)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-[#24382C] mb-1">Tipo de Movimiento *</label>
              <select
                value={form.tipoMovimiento}
                onChange={(e) => setForm({ ...form, tipoMovimiento: e.target.value as TipoMovimientoGrano })}
                className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
              >
                {Object.entries(TIPO_MOV_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.ingreso ? '▲ ' : '▼ '}
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-bold text-[#24382C] mb-1">Fecha</label>
              <input
                type="date"
                required
                value={form.fecha}
                onChange={(e) => setForm({ ...form, fecha: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
              />
            </div>
            <div>
              <label className="block font-bold text-[#24382C] mb-1">N° Carta de Porte</label>
              <input
                value={form.cartaPorte}
                onChange={(e) => setForm({ ...form, cartaPorte: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                placeholder="CP-0001-00084912"
              />
            </div>
            <div>
              <label className="block font-bold text-[#24382C] mb-1">Patente / Chofer</label>
              <input
                value={form.patenteCamion}
                onChange={(e) => setForm({ ...form, patenteCamion: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                placeholder="AF 421 KL"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-[#24382C] mb-1">Origen / Destino *</label>
            <input
              required
              value={form.origenDestino}
              onChange={(e) => setForm({ ...form, origenDestino: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
              placeholder="Ej: Lote 3 Cosecha / Terminal Cargill Puerto Rosario"
            />
          </div>

          {/* Pesajes y Calidad */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#E9E5D9]">
            <div>
              <label className="block font-bold text-[#24382C] mb-1">Peso Bruto (kg)</label>
              <input
                type="number"
                min="0"
                step="10"
                required
                value={form.pesoBrutoKg}
                onChange={(e) => setForm({ ...form, pesoBrutoKg: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono font-bold"
              />
            </div>
            <div>
              <label className="block font-bold text-[#24382C] mb-1">Tara (kg)</label>
              <input
                type="number"
                min="0"
                step="10"
                required
                value={form.taraKg}
                onChange={(e) => setForm({ ...form, taraKg: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-[#24382C] mb-1">Humedad (%)</label>
              <input
                type="number"
                min="5"
                max="35"
                step="0.1"
                required
                value={form.humedadPct}
                onChange={(e) => setForm({ ...form, humedadPct: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono font-bold"
              />
            </div>
            <div>
              <label className="block font-bold text-[#24382C] mb-1">Zaranda / CE (%)</label>
              <input
                type="number"
                min="0"
                max="20"
                step="0.1"
                value={form.zarandaPct}
                onChange={(e) => setForm({ ...form, zarandaPct: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={silos.length === 0}
            className="w-full py-2.5 rounded-xl bg-[#24382C] hover:bg-[#38845A] disabled:opacity-40 text-white font-bold transition-colors"
          >
            Asentar Movimiento y Actualizar Stock de Acopio
          </button>
        </form>

        {/* PANEL CALCULADORA REGLAMENTARIA SAGyP EN VIVO */}
        <div className="lg:col-span-5 bg-[#24382C] text-white p-6 rounded-2xl shadow-md flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2 border-b border-white/10 pb-3">
              <Calculator className="w-5 h-5 text-[#83A653]" />
              <div>
                <h4 className="text-sm font-black">Liquidación de Mermas SAGyP (Res. 1075/94)</h4>
                <p className="text-[11px] text-[#E9E5D9]/70">
                  Cultivo: <strong>{cultivoActual}</strong> • Base recibo:{' '}
                  <strong className="font-mono">{TABLA_SAGYP[cultivoActual].humedadBasePct}%</strong>
                </p>
              </div>
            </div>

            <div className="space-y-2 text-xs font-mono">
              <div className="flex justify-between py-1 border-b border-white/10">
                <span className="text-[#E9E5D9]/80">Peso Neto Físico (Bruto - Tara)</span>
                <span className="font-bold">{preview.pesoNetoFisicoKg.toLocaleString('es-AR')} kg</span>
              </div>
              <div className="flex justify-between py-1 border-b border-white/10">
                <span className="text-[#E9E5D9]/80">Merma por Secado (SAGyP)</span>
                <span className="text-[#D9A441] font-bold">-{preview.mermaSecadoPct.toFixed(3)}%</span>
              </div>
              <div className="flex justify-between py-1 border-b border-white/10">
                <span className="text-[#E9E5D9]/80">Manipuleo Reglamentario</span>
                <span className="text-[#D9A441] font-bold">-{preview.mermaManipuleoPct.toFixed(2)}%</span>
              </div>
              <div className="flex justify-between py-1 border-b border-white/10">
                <span className="text-[#E9E5D9]/80">Zaranda / Cuerpos Extraños</span>
                <span className="text-[#D9A441] font-bold">-{preview.zarandaPct.toFixed(2)}%</span>
              </div>
              <div className="flex justify-between py-1.5 text-[#C65B50] bg-black/20 px-2.5 rounded-lg">
                <span>Merma Total Descontada ({preview.mermaTotalPct.toFixed(2)}%)</span>
                <span className="font-bold">-{preview.mermaTotalKg.toLocaleString('es-AR')} kg</span>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#83A653]/20 border border-[#83A653]/40">
            <span className="text-[11px] uppercase tracking-wider text-[#E9E5D9]/80 block">
              Toneladas Netas Comerciales a Asentar
            </span>
            <div className="text-3xl font-black font-mono text-white mt-1">
              {preview.toneladasNetasComerciales.toFixed(3)} tn
            </div>
            <span className="text-[11px] font-mono text-[#E9E5D9]/70">
              ({preview.pesoNetoComercialKg.toLocaleString('es-AR')} kg netos comerciales)
            </span>
          </div>
        </div>
      </div>

      {/* HISTORIAL DE MOVIMIENTOS DE CEREAL */}
      <div className="bg-white rounded-2xl border border-[#DDDCD1] shadow-sm overflow-hidden">
        <div className="p-4 border-b border-[#E9E5D9] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-[#83A653]" />
            <h3 className="text-sm font-black text-[#24382C]">Libro de Movimientos de Cereal ({movimientos.length})</h3>
          </div>
        </div>

        {movimientos.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#74796D]">
            Aún no hay movimientos registrados. Usá el formulario superior para ingresar cosechas o despachar camiones.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#F7F7F2] text-[#74796D] uppercase text-[10px] font-bold border-b border-[#DDDCD1]">
                <tr>
                  <th className="px-4 py-3">Fecha</th>
                  <th className="px-4 py-3">Movimiento</th>
                  <th className="px-4 py-3">Silo / Bolsa</th>
                  <th className="px-4 py-3">Carta Porte / Destino</th>
                  <th className="px-4 py-3 text-right">Neto Físico</th>
                  <th className="px-4 py-3 text-center">Hum. / Merma</th>
                  <th className="px-4 py-3 text-right">Neto Comercial</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9E5D9]">
                {movimientos.map((m) => {
                  const meta = TIPO_MOV_LABELS[m.tipoMovimiento];
                  return (
                    <tr key={m.id} className="hover:bg-[#F7F7F2]/60">
                      <td className="px-4 py-3 font-mono text-[#74796D]">{m.fecha}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-bold text-[11px] ${
                            meta.ingreso
                              ? 'bg-[#38845A]/15 text-[#38845A]'
                              : 'bg-[#C65B50]/15 text-[#C65B50]'
                          }`}
                        >
                          {meta.ingreso ? (
                            <ArrowDownLeft className="w-3 h-3" />
                          ) : (
                            <ArrowUpRight className="w-3 h-3" />
                          )}
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono font-bold text-[#24382C]">{m.siloCodigo || 'Silo'}</span>
                        <span className="block text-[10px] text-[#74796D]">{m.cultivo}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono font-semibold text-[#24382C]">{m.cartaPorte || 'Sin CP'}</span>
                        <span className="block text-[10px] text-[#74796D]">{m.origenDestino}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-[#74796D]">
                        {(m.pesoNetoFisicoKg / 1000).toFixed(2)} tn
                      </td>
                      <td className="px-4 py-3 text-center font-mono">
                        <span className="text-[#24382C]">{m.humedadPct}%</span>
                        <span className="block text-[10px] text-[#D9A441]">
                          -{m.mermaTotalPct.toFixed(2)}% ({m.mermaTotalKg.toFixed(0)} kg)
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-black text-[#24382C]">
                        {meta.ingreso ? '+' : '-'}
                        {m.toneladasNetasComerciales.toFixed(3)} tn
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
