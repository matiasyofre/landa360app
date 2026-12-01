// ==============================================================================
// LANDA360: FN-5.7 - MONITOR DE COTIZACIONES AGRÍCOLAS Y FINANCIERAS EN VIVO
// Divisas (DolarAPI) + Granos Pizarra BCR (sync-pizarra-bcr) + Hacienda MAG Cañuelas
// ==============================================================================

import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { stockService, TipoCambioResumen } from '../../services/stockService';
import { finanzasService } from '../../services/finanzasService';
import { CotizacionPizarra } from '../../types/stock';
import { CotizacionHaciendaMAG } from '../../types/finanzas';
import { RefreshCw, DollarSign, Sprout, Beef, Edit2, Check, Info } from 'lucide-react';

export const MonitorCotizacionesView: React.FC = () => {
  const { tenant } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [tc, setTc] = useState<TipoCambioResumen | null>(null);
  const [granos, setGranos] = useState<CotizacionPizarra[]>([]);
  const [hacienda, setHacienda] = useState<CotizacionHaciendaMAG[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [editCat, setEditCat] = useState<string | null>(null);
  const [editVal, setEditVal] = useState('');

  const cargar = async () => {
    const [t, g, h] = await Promise.all([
      stockService.obtenerTipoCambioEnVivo(tenantId),
      stockService.obtenerPizarra(tenantId),
      finanzasService.obtenerHaciendaMAG(tenantId),
    ]);
    setTc(t);
    setGranos(g);
    setHacienda(h);
  };

  useEffect(() => {
    cargar();
  }, [tenantId]);

  const handleSyncTodo = async () => {
    setSyncing(true);
    setStatusMsg(null);
    const [resBcr, resMag] = await Promise.all([
      stockService.sincronizarCierreDiarioBCR(tenantId),
      finanzasService.sincronizarHaciendaMAG(tenantId),
    ]);
    setTc(resBcr.tipoCambio);
    setGranos(resBcr.pizarra);
    setHacienda(resMag.cotizaciones);
    setStatusMsg(`${resBcr.mensaje} | Hacienda: ${resMag.mensaje}`);
    setSyncing(false);
  };

  const handleGuardarHacienda = async (categoria: string) => {
    const num = parseFloat(editVal);
    if (isNaN(num) || num <= 0) return;
    const next = await finanzasService.actualizarHaciendaManual(
      tenantId,
      categoria,
      num,
      tc?.bnaDivisaComprador || tc?.oficialBna || 1596
    );
    setHacienda(next);
    setEditCat(null);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-black text-[#24382C]">Monitor Unificado de Mercados en Vivo (FN-5.7)</h3>
          <p className="text-[11px] text-[#74796D]">
            DolarAPI (Divisas) • CAC BCR Rosario (Granos vía Edge Function) • MAG Cañuelas (Hacienda en pie)
          </p>
        </div>
        <button
          onClick={handleSyncTodo}
          disabled={syncing}
          className="px-4 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white text-xs font-bold flex items-center gap-2"
        >
          <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Sincronizando los 3 mercados...' : 'Actualizar Todos los Mercados'}
        </button>
      </div>

      {statusMsg && (
        <div className="p-3 rounded-xl bg-[#52849A]/10 border border-[#52849A]/30 text-xs text-[#24382C] flex items-center gap-2">
          <Info className="w-4 h-4 text-[#52849A] shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* BLOQUE 1: DIVISAS */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-xs font-black text-[#24382C] uppercase">
          <DollarSign className="w-4 h-4 text-[#83A653]" />
          <span>Mercado de Divisas (DolarAPI.com)</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'TC BNA Divisas (BCR)', val: tc?.bnaDivisaComprador || 1596, sub: 'Referencia liquidación granos' },
            { label: 'Dólar Oficial BNA', val: tc?.oficialBna || 1630, sub: 'Minorista venta' },
            { label: 'Dólar Mayorista', val: tc?.mayorista || 1610, sub: 'Comercio exterior' },
            { label: 'Dólar MEP (Bolsa)', val: tc?.mepBolsa || 1668, sub: 'Referencia financiera' },
          ].map((d) => (
            <div key={d.label} className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
              <span className="text-[10px] font-bold uppercase text-[#74796D]">{d.label}</span>
              <div className="text-2xl font-black font-mono text-[#24382C] mt-1">
                $ {d.val.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <span className="text-[10px] text-[#74796D]">{d.sub}</span>
            </div>
          ))}
        </div>
      </div>

      {/* BLOQUE 2: GRANOS PIZARRA BCR */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-xs font-black text-[#24382C] uppercase">
          <Sprout className="w-4 h-4 text-[#83A653]" />
          <span>Granos — Pizarra CAC Bolsa de Comercio de Rosario</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {granos.map((g) => (
            <div
              key={g.cultivo}
              className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm flex items-center justify-between"
            >
              <div>
                <span className="text-sm font-black text-[#24382C]">{g.cultivo}</span>
                <span className="block text-[10px] text-[#74796D]">{g.fuente}</span>
              </div>
              <div className="text-right font-mono">
                <div className="text-base font-black text-[#38845A]">
                  USD {g.precioUsdTn.toFixed(2)}/tn
                </div>
                <div className="text-[11px] text-[#24382C]">
                  $ {g.precioArsTn.toLocaleString('es-AR')}/tn
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* BLOQUE 3: HACIENDA MAG CAÑUELAS */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-xs font-black text-[#24382C] uppercase">
          <Beef className="w-4 h-4 text-[#83A653]" />
          <span>Hacienda en Pie — Mercado Agroganadero de Cañuelas (MAG)</span>
        </div>
        <div className="bg-white rounded-2xl border border-[#DDDCD1] shadow-sm overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F7F7F2] text-[#74796D] uppercase text-[10px] font-bold border-b border-[#DDDCD1]">
              <tr>
                <th className="px-4 py-3">Categoría / Índice</th>
                <th className="px-4 py-3 text-right">Precio ARS / kg vivo</th>
                <th className="px-4 py-3 text-right">Equivalente USD / kg</th>
                <th className="px-4 py-3 text-center">Fuente</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9E5D9]">
              {hacienda.map((h) => {
                const editing = editCat === h.categoria;
                return (
                  <tr key={h.categoria} className="hover:bg-[#F7F7F2]/60">
                    <td className="px-4 py-3 font-bold text-[#24382C]">{h.categoria}</td>
                    <td className="px-4 py-3 text-right font-mono font-black text-[#24382C]">
                      {editing ? (
                        <div className="inline-flex items-center gap-1">
                          <input
                            type="number"
                            value={editVal}
                            onChange={(e) => setEditVal(e.target.value)}
                            className="w-24 px-2 py-1 rounded border border-[#83A653] text-right"
                            autoFocus
                          />
                          <button
                            onClick={() => handleGuardarHacienda(h.categoria)}
                            className="p-1 rounded bg-[#38845A] text-white"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-2">
                          <span>$ {h.precioArsKg.toLocaleString('es-AR')}</span>
                          <button
                            onClick={() => {
                              setEditCat(h.categoria);
                              setEditVal(String(h.precioArsKg));
                            }}
                            className="text-[#74796D] hover:text-[#24382C]"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-[#38845A]">
                      USD {h.precioUsdKg.toFixed(2)}/kg
                    </td>
                    <td className="px-4 py-3 text-center text-[10px] text-[#74796D]">{h.fuente}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
