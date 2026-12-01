// ==============================================================================
// LANDA360: FN-4.2 - VALUACIÓN DINÁMICA A PRECIO PIZARRA ROSARIO (BCR)
// Algoritmo: Valuacion_USD = Sumatoria(Toneladas_Almacenadas * Precio_Pizarra_USD_tn)
// Protegido por Matriz de Privacidad Estricta (FN-1.3)
// ==============================================================================

import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { stockService } from '../../services/stockService';
import { SiloAcopio, CotizacionPizarra, CultivoGrano, TABLA_SAGYP } from '../../types/stock';
import {
  TrendingUp,
  TrendingDown,
  RefreshCw,
  DollarSign,
  Lock,
  Check,
  Edit2,
  Building,
} from 'lucide-react';

interface Props {
  canViewFinancials: boolean;
}

export const ValuacionPizarraView: React.FC<Props> = ({ canViewFinancials }) => {
  const { tenant } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [silos, setSilos] = useState<SiloAcopio[]>([]);
  const [pizarra, setPizarra] = useState<CotizacionPizarra[]>([]);
  const [editingCultivo, setEditingCultivo] = useState<CultivoGrano | null>(null);
  const [editPrice, setEditPrice] = useState<string>('');
  const [syncing, setSyncing] = useState(false);

  const cargar = async () => {
    const [s, p] = await Promise.all([
      stockService.obtenerSilos(tenantId),
      stockService.obtenerPizarra(tenantId),
    ]);
    setSilos(s);
    setPizarra(p);
  };

  useEffect(() => {
    cargar();
  }, [tenantId]);

  if (!canViewFinancials) {
    return (
      <div className="bg-white p-10 rounded-3xl border border-[#DDDCD1] text-center space-y-3 shadow-sm">
        <div className="w-12 h-12 rounded-2xl bg-[#C65B50]/10 text-[#C65B50] flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-black text-[#24382C]">Acceso Financiero Restringido (FN-1.3)</h3>
        <p className="text-xs text-[#74796D] max-w-md mx-auto">
          Tu rol actual no tiene permisos para visualizar valuaciones patrimoniales en USD ni cotizaciones financieras de Pizarra Rosario. Solo Dueño, Administrador o Contador pueden acceder a esta vista.
        </p>
      </div>
    );
  }

  const handleSincronizarBCR = async () => {
    setSyncing(true);
    const updated = await stockService.sincronizarCierreDiarioBCR(tenantId);
    setPizarra(updated);
    setTimeout(() => setSyncing(false), 400);
  };

  const handleGuardarPrecio = async (cultivo: CultivoGrano) => {
    const val = parseFloat(editPrice);
    if (isNaN(val) || val < 0) return;
    const updated = await stockService.actualizarCotizacionPizarra(tenantId, cultivo, val);
    setPizarra(updated);
    setEditingCultivo(null);
  };

  // Agrupación patrimonial por cultivo
  const resumenPorCultivo = pizarra.map((cot) => {
    const silosCultivo = silos.filter((s) => s.cultivo === cot.cultivo);
    const toneladas = silosCultivo.reduce((acc, s) => acc + s.toneladasActuales, 0);
    const valuacionUsd = Number((toneladas * cot.precioUsdTn).toFixed(2));
    return {
      cotizacion: cot,
      unidades: silosCultivo.length,
      toneladas,
      valuacionUsd,
    };
  });

  const totalToneladas = resumenPorCultivo.reduce((acc, r) => acc + r.toneladas, 0);
  const totalActivoRealizableUsd = resumenPorCultivo.reduce((acc, r) => acc + r.valuacionUsd, 0);
  const ultimaActualizacion = pizarra[0]?.fechaCotizacion
    ? new Date(pizarra[0].fechaCotizacion).toLocaleString('es-AR')
    : '—';

  return (
    <div className="space-y-6">
      {/* Banner Patrimonial Principal */}
      <div className="bg-gradient-to-br from-[#24382C] to-[#1a2b21] text-white p-6 rounded-3xl shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#83A653]/30 text-[#E9E5D9] border border-[#83A653]/50 uppercase">
              FN-4.2 • Valuación Patrimonial en Tiempo Real
            </span>
            <span className="text-[11px] text-[#B6A77D] font-mono">BCR Rosario</span>
          </div>
          <p className="text-xs text-[#E9E5D9]/80">Activo Realizable en Cereal Almacenado</p>
          <div className="text-3xl sm:text-4xl font-black font-mono tracking-tight text-white flex items-baseline gap-2">
            <span>USD {totalActivoRealizableUsd.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
          <p className="text-[11px] text-[#E9E5D9]/70 font-mono">
            Fórmula: Σ(Toneladas_Almacenadas × Precio_Pizarra_USD_tn) • Total: {totalToneladas.toLocaleString('es-AR', { maximumFractionDigits: 2 })} tn
          </p>
        </div>

        <div className="flex flex-col items-start lg:items-end gap-2">
          <button
            onClick={handleSincronizarBCR}
            disabled={syncing}
            className="px-4 py-2.5 rounded-xl bg-[#83A653] hover:bg-[#38845A] text-white text-xs font-bold flex items-center gap-2 transition-all shadow-sm"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Sincronizando BCR...' : 'Actualizar Cierre Pizarra BCR'}
          </button>
          <span className="text-[10px] text-[#E9E5D9]/60 font-mono">
            Última actualización: {ultimaActualizacion}
          </span>
        </div>
      </div>

      {/* Pizarra Rosario Editable + Valuación por Cultivo */}
      <div className="bg-white rounded-2xl border border-[#DDDCD1] shadow-sm overflow-hidden">
        <div className="p-4 border-b border-[#E9E5D9] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Building className="w-4 h-4 text-[#83A653]" />
            <h3 className="text-sm font-black text-[#24382C]">Pizarra Bolsa de Comercio de Rosario & Desglose</h3>
          </div>
          <span className="text-[11px] text-[#74796D]">Hacé clic en el lápiz para ajustar un precio manualmente</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F7F7F2] text-[#74796D] uppercase text-[10px] font-bold border-b border-[#DDDCD1]">
              <tr>
                <th className="px-4 py-3">Cultivo</th>
                <th className="px-4 py-3 text-right">Precio Pizarra (USD/tn)</th>
                <th className="px-4 py-3 text-center">Var. Diaria</th>
                <th className="px-4 py-3 text-right">Stock Físico (tn)</th>
                <th className="px-4 py-3 text-center">Unidades</th>
                <th className="px-4 py-3 text-right">Valuación Total (USD)</th>
                <th className="px-4 py-3 text-right">% Cartera</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9E5D9]">
              {resumenPorCultivo.map(({ cotizacion, unidades, toneladas, valuacionUsd }) => {
                const participacion =
                  totalActivoRealizableUsd > 0 ? (valuacionUsd / totalActivoRealizableUsd) * 100 : 0;
                const isEditing = editingCultivo === cotizacion.cultivo;

                return (
                  <tr key={cotizacion.cultivo} className="hover:bg-[#F7F7F2]/60">
                    <td className="px-4 py-3 font-bold text-[#24382C] flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: TABLA_SAGYP[cotizacion.cultivo].colorHex }}
                      />
                      {cotizacion.cultivo}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-[#24382C]">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-1">
                          <input
                            type="number"
                            step="0.5"
                            value={editPrice}
                            onChange={(e) => setEditPrice(e.target.value)}
                            className="w-24 px-2 py-1 rounded border border-[#83A653] bg-white text-right font-mono"
                            autoFocus
                          />
                          <button
                            onClick={() => handleGuardarPrecio(cotizacion.cultivo)}
                            className="p-1 rounded bg-[#38845A] text-white"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-2">
                          <span>USD {cotizacion.precioUsdTn.toFixed(2)}</span>
                          <button
                            onClick={() => {
                              setEditingCultivo(cotizacion.cultivo);
                              setEditPrice(String(cotizacion.precioUsdTn));
                            }}
                            className="text-[#74796D] hover:text-[#24382C]"
                            title="Editar cotización"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center font-mono">
                      <span
                        className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          cotizacion.variacionDiariaPct > 0
                            ? 'bg-[#38845A]/15 text-[#38845A]'
                            : cotizacion.variacionDiariaPct < 0
                              ? 'bg-[#C65B50]/15 text-[#C65B50]'
                              : 'bg-[#E9E5D9] text-[#74796D]'
                        }`}
                      >
                        {cotizacion.variacionDiariaPct > 0 ? (
                          <TrendingUp className="w-3 h-3" />
                        ) : cotizacion.variacionDiariaPct < 0 ? (
                          <TrendingDown className="w-3 h-3" />
                        ) : null}
                        {cotizacion.variacionDiariaPct > 0 ? '+' : ''}
                        {cotizacion.variacionDiariaPct.toFixed(2)}%
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#343B2D]">
                      {toneladas.toLocaleString('es-AR', { maximumFractionDigits: 2 })} tn
                    </td>
                    <td className="px-4 py-3 text-center font-mono text-[#74796D]">{unidades}</td>
                    <td className="px-4 py-3 text-right font-mono font-black text-[#38845A]">
                      USD {valuacionUsd.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <div className="w-16 h-2 bg-[#E9E5D9] rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${participacion}%`,
                              backgroundColor: TABLA_SAGYP[cotizacion.cultivo].colorHex,
                            }}
                          />
                        </div>
                        <span className="font-mono text-[11px] w-10 text-right">{participacion.toFixed(0)}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detalle por Silo / Bolsa */}
      {silos.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#DDDCD1] shadow-sm p-4 space-y-3">
          <div className="flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-[#83A653]" />
            <h3 className="text-sm font-black text-[#24382C]">Valuación Individual por Unidad de Acopio</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {silos.map((s) => {
              const cot = pizarra.find((p) => p.cultivo === s.cultivo);
              const valor = s.toneladasActuales * (cot?.precioUsdTn || 0);
              return (
                <div
                  key={s.id}
                  className="p-3.5 rounded-xl bg-[#F7F7F2] border border-[#E9E5D9] flex items-center justify-between"
                >
                  <div>
                    <span className="font-mono text-[10px] font-bold text-[#536747]">{s.codigo}</span>
                    <p className="text-xs font-bold text-[#24382C]">{s.nombre}</p>
                    <p className="text-[11px] text-[#74796D] font-mono">
                      {s.toneladasActuales} tn {s.cultivo} × USD {(cot?.precioUsdTn || 0).toFixed(1)}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-sm font-black font-mono text-[#38845A]">
                      USD {valor.toLocaleString('es-AR', { maximumFractionDigits: 0 })}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
