// ==============================================================================
// LANDA360: FN-4.2 - VALUACIÓN DINÁMICA A PRECIO PIZARRA ROSARIO (BCR)
// Selector Bimonetario USD / ARS con TC BNA Divisas BCR exacto, MEP y Manual
// Protegido por Matriz de Privacidad Estricta (FN-1.3)
// ==============================================================================

import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { stockService, TipoCambioResumen } from '../../services/stockService';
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
  Info,
  Wifi,
  WifiOff,
} from 'lucide-react';

interface Props {
  canViewFinancials: boolean;
}

type MonedaVista = 'USD' | 'ARS';
type TipoCambioModo = 'bcr' | 'mep' | 'manual';

export const ValuacionPizarraView: React.FC<Props> = ({ canViewFinancials }) => {
  const { tenant } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [silos, setSilos] = useState<SiloAcopio[]>([]);
  const [pizarra, setPizarra] = useState<CotizacionPizarra[]>([]);
  const [moneda, setMoneda] = useState<MonedaVista>('USD');
  const [tcModo, setTcModo] = useState<TipoCambioModo>('bcr');
  const [tcManual, setTcManual] = useState<number>(1596);
  const [tipoCambio, setTipoCambio] = useState<TipoCambioResumen>({
    bnaDivisaComprador: 1596,
    oficialBna: 1630,
    mayorista: 1610,
    mepBolsa: 1668,
    enVivo: false,
    fuente: 'Cargando...',
    fechaActualizacion: new Date().toISOString(),
  });

  const [editingCultivo, setEditingCultivo] = useState<CultivoGrano | null>(null);
  const [editPrice, setEditPrice] = useState<string>('');
  const [syncing, setSyncing] = useState(false);
  const [statusSync, setStatusSync] = useState<string | null>(null);

  const cargar = async () => {
    const [s, p, tc] = await Promise.all([
      stockService.obtenerSilos(tenantId),
      stockService.obtenerPizarra(tenantId),
      stockService.obtenerTipoCambioEnVivo(tenantId),
    ]);
    setSilos(s);
    setPizarra(p);
    setTipoCambio(tc);
    setTcManual(tc.bnaDivisaComprador || tc.oficialBna);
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
          Tu rol actual no tiene permisos para visualizar valuaciones patrimoniales ni cotizaciones de Pizarra Rosario. Solo Dueño, Administrador o Contador pueden acceder a esta vista.
        </p>
      </div>
    );
  }

  // Tipo de cambio activo según selector
  const tcBcr = tipoCambio.bnaDivisaComprador || tipoCambio.oficialBna || 1596;
  const tcActivo =
    tcModo === 'bcr'
      ? tcBcr
      : tcModo === 'mep'
        ? tipoCambio.mepBolsa
        : tcManual > 0
          ? tcManual
          : tcBcr;

  const tcEtiqueta =
    tcModo === 'bcr' ? 'BNA Divisas BCR' : tcModo === 'mep' ? 'Dólar MEP' : 'Manual';

  const handleSincronizarBCR = async () => {
    setSyncing(true);
    setStatusSync(null);
    const res = await stockService.sincronizarCierreDiarioBCR(tenantId);
    setPizarra(res.pizarra);
    setTipoCambio(res.tipoCambio);
    if (tcModo !== 'manual') setTcManual(res.tipoCambio.bnaDivisaComprador || res.tipoCambio.oficialBna);
    setStatusSync(res.mensaje);
    setSyncing(false);
  };

  const handleGuardarPrecio = async (cultivo: CultivoGrano) => {
    const val = parseFloat(editPrice);
    if (isNaN(val) || val < 0) return;
    const updated = await stockService.actualizarCotizacionPizarra(
      tenantId,
      cultivo,
      val,
      tcActivo,
      moneda
    );
    setPizarra(updated);
    setEditingCultivo(null);
  };

  // Precio por tonelada exacto en ARS y USD según el TC elegido
  const getPrecioArs = (cot: CotizacionPizarra): number => {
    if (cot.precioArsTn && cot.precioArsTn > 0) return cot.precioArsTn;
    return Number((cot.precioUsdTn * tcBcr).toFixed(2));
  };

  const getPrecioUsd = (cot: CotizacionPizarra): number => {
    // En modo BNA Divisas BCR mostramos el US$ oficial exacto publicado por la CAC
    if (tcModo === 'bcr') return cot.precioUsdTn;
    // En modo MEP o Manual recalculamos el equivalente en dólares desde el precio oficial en ARS
    const ars = getPrecioArs(cot);
    return tcActivo > 0 ? Number((ars / tcActivo).toFixed(2)) : cot.precioUsdTn;
  };

  // Agrupación patrimonial por cultivo
  const resumenPorCultivo = pizarra.map((cot) => {
    const silosCultivo = silos.filter((s) => s.cultivo === cot.cultivo);
    const toneladas = silosCultivo.reduce((acc, s) => acc + s.toneladasActuales, 0);
    const precioArs = getPrecioArs(cot);
    const precioUsd = getPrecioUsd(cot);
    const valuacionArs = Number((toneladas * precioArs).toFixed(2));
    const valuacionUsd = Number((toneladas * precioUsd).toFixed(2));
    return {
      cotizacion: cot,
      unidades: silosCultivo.length,
      toneladas,
      precioArs,
      precioUsd,
      valuacionArs,
      valuacionUsd,
    };
  });

  const totalToneladas = resumenPorCultivo.reduce((acc, r) => acc + r.toneladas, 0);
  const totalActivoUsd = resumenPorCultivo.reduce((acc, r) => acc + r.valuacionUsd, 0);
  const totalActivoArs = resumenPorCultivo.reduce((acc, r) => acc + r.valuacionArs, 0);

  const formatArs = (v: number) =>
    `$ ${v.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const formatUsd = (v: number) =>
    `USD ${v.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const ultimaActualizacion = pizarra[0]?.fechaCotizacion
    ? new Date(pizarra[0].fechaCotizacion).toLocaleDateString('es-AR')
    : '—';

  return (
    <div className="space-y-5">
      {/* Banner Patrimonial Principal con Selector de Moneda USD / ARS */}
      <div className="bg-gradient-to-br from-[#24382C] to-[#1a2b21] text-white p-6 rounded-3xl shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#83A653]/30 text-[#E9E5D9] border border-[#83A653]/50 uppercase">
              FN-4.2 • Valuación Patrimonial Bimonetaria
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full bg-black/25 text-[#E9E5D9]">
              {tipoCambio.enVivo ? (
                <Wifi className="w-3 h-3 text-[#83A653]" />
              ) : (
                <WifiOff className="w-3 h-3 text-[#D9A441]" />
              )}
              TC {tcEtiqueta}: ${tcActivo.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>

          <p className="text-xs text-[#E9E5D9]/80">Activo Realizable en Cereal Almacenado</p>
          <div className="text-3xl sm:text-4xl font-black font-mono tracking-tight text-white">
            {moneda === 'USD' ? formatUsd(totalActivoUsd) : `${formatArs(totalActivoArs)} ARS`}
          </div>
          <p className="text-xs text-[#83A653] font-mono font-semibold">
            Equivalente: {moneda === 'USD' ? `${formatArs(totalActivoArs)} ARS` : formatUsd(totalActivoUsd)} •{' '}
            {totalToneladas.toLocaleString('es-AR', { maximumFractionDigits: 2 })} tn acopiadas
          </p>
        </div>

        {/* Controles Derecha: Switch USD/ARS + Botón Sync */}
        <div className="flex flex-col items-start lg:items-end gap-3">
          <div className="inline-flex items-center bg-black/30 p-1 rounded-xl border border-white/15">
            <button
              onClick={() => {
                setMoneda('USD');
                setEditingCultivo(null);
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                moneda === 'USD'
                  ? 'bg-[#83A653] text-white shadow-sm'
                  : 'text-[#E9E5D9]/70 hover:text-white'
              }`}
            >
              USD (Dólares)
            </button>
            <button
              onClick={() => {
                setMoneda('ARS');
                setEditingCultivo(null);
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                moneda === 'ARS'
                  ? 'bg-[#83A653] text-white shadow-sm'
                  : 'text-[#E9E5D9]/70 hover:text-white'
              }`}
            >
              ARS (Pesos)
            </button>
          </div>

          <button
            onClick={handleSincronizarBCR}
            disabled={syncing}
            className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-bold flex items-center gap-2 transition-all"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Sincronizando CAC BCR...' : 'Sincronizar Pizarra y Dólar'}
          </button>
          <span className="text-[10px] text-[#E9E5D9]/60 font-mono">
            Fecha Pizarra: {ultimaActualizacion}
          </span>
        </div>
      </div>

      {/* Barra de Tipo de Cambio & Transparencia de Fuente */}
      <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-[#24382C]">TC Conversión:</span>
          <button
            onClick={() => setTcModo('bcr')}
            className={`px-3 py-1.5 rounded-xl font-mono text-[11px] font-bold border transition-all ${
              tcModo === 'bcr'
                ? 'bg-[#24382C] text-white border-[#24382C]'
                : 'bg-[#F7F7F2] text-[#343B2D] border-[#DDDCD1]'
            }`}
          >
            BNA Divisas BCR: ${tcBcr.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
          </button>
          <button
            onClick={() => setTcModo('mep')}
            className={`px-3 py-1.5 rounded-xl font-mono text-[11px] font-bold border transition-all ${
              tcModo === 'mep'
                ? 'bg-[#24382C] text-white border-[#24382C]'
                : 'bg-[#F7F7F2] text-[#343B2D] border-[#DDDCD1]'
            }`}
          >
            Dólar MEP: ${tipoCambio.mepBolsa.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
          </button>
          <div className="inline-flex items-center gap-1.5">
            <button
              onClick={() => setTcModo('manual')}
              className={`px-3 py-1.5 rounded-xl font-mono text-[11px] font-bold border transition-all ${
                tcModo === 'manual'
                  ? 'bg-[#24382C] text-white border-[#24382C]'
                  : 'bg-[#F7F7F2] text-[#343B2D] border-[#DDDCD1]'
              }`}
            >
              Manual
            </button>
            {tcModo === 'manual' && (
              <input
                type="number"
                step="10"
                min="1"
                value={tcManual}
                onChange={(e) => setTcManual(parseFloat(e.target.value) || 0)}
                className="w-24 px-2.5 py-1.5 rounded-xl border border-[#83A653] bg-[#F7F7F2] font-mono font-bold text-xs"
              />
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-[#74796D]">
          <Info className="w-3.5 h-3.5 text-[#52849A] shrink-0" />
          <span>
            Pizarra oficial en <strong>$/tn</strong> convertida al <strong>TC BNA Divisas Comprador</strong> (criterio CAC BCR).
          </span>
        </div>
      </div>

      {statusSync && (
        <div className="p-3 rounded-xl bg-[#52849A]/10 border border-[#52849A]/30 text-xs text-[#24382C] flex items-center gap-2">
          <Info className="w-4 h-4 text-[#52849A] shrink-0" />
          <span>{statusSync}</span>
        </div>
      )}

      {/* Tabla Pizarra Rosario Editable + Valuación por Cultivo */}
      <div className="bg-white rounded-2xl border border-[#DDDCD1] shadow-sm overflow-hidden">
        <div className="p-4 border-b border-[#E9E5D9] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Building className="w-4 h-4 text-[#83A653]" />
            <h3 className="text-sm font-black text-[#24382C]">
              Pizarra Bolsa de Comercio de Rosario & Desglose ({moneda})
            </h3>
          </div>
          <span className="text-[11px] text-[#74796D]">
            Hacé clic en el lápiz para cargar el precio en <strong>{moneda}/tn</strong>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F7F7F2] text-[#74796D] uppercase text-[10px] font-bold border-b border-[#DDDCD1]">
              <tr>
                <th className="px-4 py-3">Cultivo</th>
                <th className="px-4 py-3 text-right">Precio Pizarra ({moneda}/tn)</th>
                <th className="px-4 py-3 text-center">Fuente / Var.</th>
                <th className="px-4 py-3 text-right">Stock Físico (tn)</th>
                <th className="px-4 py-3 text-center">Unidades</th>
                <th className="px-4 py-3 text-right">Valuación Total ({moneda})</th>
                <th className="px-4 py-3 text-right">% Cartera</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9E5D9]">
              {resumenPorCultivo.map(
                ({ cotizacion, unidades, toneladas, precioArs, precioUsd, valuacionArs, valuacionUsd }) => {
                  const participacion = totalActivoUsd > 0 ? (valuacionUsd / totalActivoUsd) * 100 : 0;
                  const isEditing = editingCultivo === cotizacion.cultivo;
                  const precioMostrado = moneda === 'USD' ? precioUsd : precioArs;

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
                              step={moneda === 'USD' ? '0.5' : '1000'}
                              value={editPrice}
                              onChange={(e) => setEditPrice(e.target.value)}
                              className="w-28 px-2 py-1 rounded border border-[#83A653] bg-white text-right font-mono"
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
                            <span>{moneda === 'USD' ? formatUsd(precioUsd) : formatArs(precioArs)}</span>
                            <button
                              onClick={() => {
                                setEditingCultivo(cotizacion.cultivo);
                                setEditPrice(String(precioMostrado));
                              }}
                              className="text-[#74796D] hover:text-[#24382C]"
                              title={`Editar cotización en ${moneda}/tn`}
                            >
                              <Edit2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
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
                        <span className="block text-[9px] text-[#74796D] mt-0.5">{cotizacion.fuente}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-[#343B2D]">
                        {toneladas.toLocaleString('es-AR', { maximumFractionDigits: 2 })} tn
                      </td>
                      <td className="px-4 py-3 text-center font-mono text-[#74796D]">{unidades}</td>
                      <td className="px-4 py-3 text-right font-mono font-black text-[#38845A]">
                        {moneda === 'USD' ? formatUsd(valuacionUsd) : formatArs(valuacionArs)}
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
                }
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detalle por Silo / Bolsa */}
      {silos.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#DDDCD1] shadow-sm p-4 space-y-3">
          <div className="flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-[#83A653]" />
            <h3 className="text-sm font-black text-[#24382C]">
              Valuación Individual por Unidad de Acopio ({moneda})
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {silos.map((s) => {
              const cot = pizarra.find((p) => p.cultivo === s.cultivo);
              const pUsd = cot ? getPrecioUsd(cot) : 0;
              const pArs = cot ? getPrecioArs(cot) : 0;
              return (
                <div
                  key={s.id}
                  className="p-3.5 rounded-xl bg-[#F7F7F2] border border-[#E9E5D9] flex items-center justify-between"
                >
                  <div>
                    <span className="font-mono text-[10px] font-bold text-[#536747]">{s.codigo}</span>
                    <p className="text-xs font-bold text-[#24382C]">{s.nombre}</p>
                    <p className="text-[11px] text-[#74796D] font-mono">
                      {s.toneladasActuales} tn {s.cultivo} ×{' '}
                      {moneda === 'USD' ? formatUsd(pUsd) : formatArs(pArs)}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-sm font-black font-mono text-[#38845A]">
                      {moneda === 'USD'
                        ? formatUsd(s.toneladasActuales * pUsd)
                        : formatArs(s.toneladasActuales * pArs)}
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
