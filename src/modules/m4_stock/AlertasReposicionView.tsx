// ==============================================================================
// LANDA360: FN-4.6 - SISTEMA DE ALERTAS DE STOCK MÍNIMO Y REPOSICIÓN
// Detecta déficits críticos rojos frente a OTs prescriptas en M2 y genera Pedidos
// ==============================================================================

import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { stockService } from '../../services/stockService';
import { InsumoConCompromiso, PedidoReposicion } from '../../types/stock';
import {
  AlertTriangle,
  Bell,
  Send,
  CheckCircle2,
  Copy,
  Check,
  ShoppingBag,
  ClipboardList,
} from 'lucide-react';

interface Props {
  canViewFinancials: boolean;
  onDataChange?: () => void;
}

export const AlertasReposicionView: React.FC<Props> = ({ canViewFinancials, onDataChange }) => {
  const { tenant, user } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [insumos, setInsumos] = useState<InsumoConCompromiso[]>([]);
  const [pedidos, setPedidos] = useState<PedidoReposicion[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const cargar = async () => {
    const [ins, peds] = await Promise.all([
      stockService.obtenerInsumosConCompromiso(tenantId),
      stockService.obtenerPedidosReposicion(tenantId),
    ]);
    setInsumos(ins);
    setPedidos(peds);
  };

  useEffect(() => {
    cargar();
  }, [tenantId]);

  const alertasCriticasOT = insumos.filter((i) => i.nivelAlerta === 'critica_ot');
  const alertasMinimo = insumos.filter((i) => i.nivelAlerta === 'reposicion_minimo');

  const calcularSugerido = (ins: InsumoConCompromiso): number => {
    const faltanteOT = Math.max(0, ins.stockComprometidoOT - ins.stockActual);
    const objetivoMinimo = Math.max(ins.stockMinimo * 1.5, ins.stockMinimo + faltanteOT);
    const sugerido = Math.max(10, Math.ceil(objetivoMinimo - ins.stockActual + faltanteOT));
    return sugerido;
  };

  const handleGenerarPedido = async (ins: InsumoConCompromiso) => {
    const cantidadSolicitada = calcularSugerido(ins);
    const esCritica = ins.nivelAlerta === 'critica_ot';

    const nuevo = await stockService.crearPedidoReposicion(tenantId, {
      insumoId: ins.id,
      insumoNombre: ins.nombre,
      unidad: ins.unidad,
      stockAlMomento: ins.stockActual,
      stockComprometidoOt: ins.stockComprometidoOT,
      cantidadSolicitada,
      costoEstimadoUsd: Number((cantidadSolicitada * ins.pppUsd).toFixed(2)),
      prioridad: esCritica ? 'critica' : 'alta',
      proveedorSugerido: ins.proveedorHabitual || 'A cotizar',
      estado: 'borrador',
      solicitadoPor: user?.nombreCompleto || 'Administrador',
      observaciones: esCritica
        ? `URGENTE: Stock insuficiente para cubrir OTs activas (${ins.otsAsociadas.map((o) => o.numeroOt).join(', ')})`
        : `Reposición preventiva por umbral de stock mínimo (${ins.stockMinimo} ${ins.unidad})`,
    });

    setFeedback(`Pedido de Reposición ${nuevo.numeroPedido} generado para ${ins.nombre} (${cantidadSolicitada} ${ins.unidad}).`);
    await cargar();
    onDataChange?.();
  };

  const handleCambiarEstado = async (pedidoId: string, estado: PedidoReposicion['estado']) => {
    const updated = await stockService.actualizarEstadoPedido(tenantId, pedidoId, estado);
    setPedidos(updated);
  };

  const copiarTextoWhatsApp = (p: PedidoReposicion) => {
    const texto = `*PEDIDO DE REPOSICIÓN ${p.numeroPedido}* (${tenant?.nombreFantasia || 'Landa360'})\n• Producto: ${p.insumoNombre}\n• Cantidad solicitada: ${p.cantidadSolicitada} ${p.unidad}\n• Prioridad: ${p.prioridad.toUpperCase()}\n• Motivo: ${p.observaciones || 'Reposición de galpón'}`;
    navigator.clipboard?.writeText(texto);
    setCopiedId(p.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="p-3.5 rounded-2xl bg-[#38845A]/15 border border-[#38845A]/30 text-xs text-[#24382C] font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#38845A]" />
          <span>{feedback}</span>
        </div>
      )}

      {/* SECCIÓN 1: ALERTAS ROJAS CRÍTICAS (NO ALCANZA PARA CUBRIR OTs DE M2) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-[#C65B50]" />
            <h3 className="text-sm font-black text-[#24382C]">
              Alertas Críticas de Abastecimiento p/ Labores Prescriptas M2 ({alertasCriticasOT.length})
            </h3>
          </div>
          <span className="text-[11px] font-mono text-[#C65B50] font-bold">
            Prioridad Inmediata (Riesgo de Parate)
          </span>
        </div>

        {alertasCriticasOT.length === 0 ? (
          <div className="bg-white p-5 rounded-2xl border border-[#DDDCD1] flex items-center gap-3 text-xs text-[#38845A]">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>
              <strong>Sin parates operativos previstos:</strong> el stock actual del galpón cubre todas las Órdenes de Trabajo pendientes en M2.
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {alertasCriticasOT.map((ins) => {
              const faltante = Math.max(0, ins.stockComprometidoOT - ins.stockActual);
              const sugerido = calcularSugerido(ins);
              return (
                <div
                  key={ins.id}
                  className="bg-[#C65B50]/8 border-2 border-[#C65B50] rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-sm"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="px-2 py-0.5 rounded bg-[#C65B50] text-white text-[10px] font-bold uppercase">
                          DÉFICIT CRÍTICO OT
                        </span>
                        <h4 className="text-base font-black text-[#24382C] mt-1">{ins.nombre}</h4>
                        <p className="text-[11px] text-[#74796D]">{ins.familia} • {ins.deposito}</p>
                      </div>
                      <div className="text-right font-mono">
                        <span className="text-[10px] text-[#C65B50] block font-bold">FALTANTE NETO</span>
                        <span className="text-lg font-black text-[#C65B50]">
                          -{faltante.toFixed(1)} {ins.unidad}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-[11px] font-mono bg-white/80 p-2.5 rounded-xl border border-[#C65B50]/30">
                      <div>
                        <span className="text-[#74796D] block text-[9px]">En Galpón</span>
                        <strong>{ins.stockActual} {ins.unidad}</strong>
                      </div>
                      <div>
                        <span className="text-[#74796D] block text-[9px]">Comprometido OTs</span>
                        <strong className="text-[#C65B50]">{ins.stockComprometidoOT} {ins.unidad}</strong>
                      </div>
                      <div>
                        <span className="text-[#74796D] block text-[9px]">Sugerido Comprar</span>
                        <strong className="text-[#38845A]">{sugerido} {ins.unidad}</strong>
                      </div>
                    </div>

                    <p className="text-[11px] text-[#343B2D]">
                      <strong>OTs afectadas:</strong>{' '}
                      {ins.otsAsociadas.map((o) => `${o.numeroOt} (${o.cantidad} ${ins.unidad})`).join(' • ')}
                    </p>
                  </div>

                  <button
                    onClick={() => handleGenerarPedido(ins)}
                    className="w-full py-2.5 rounded-xl bg-[#C65B50] hover:bg-[#a6443a] text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    Generar Pedido de Reposición ({sugerido} {ins.unidad})
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SECCIÓN 2: ALERTAS PREVENTIVAS DE STOCK MÍNIMO */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Bell className="w-5 h-5 text-[#D9A441]" />
          <h3 className="text-sm font-black text-[#24382C]">
            Alertas de Punto de Reposición / Stock Mínimo ({alertasMinimo.length})
          </h3>
        </div>

        {alertasMinimo.length === 0 ? (
          <div className="bg-white p-5 rounded-2xl border border-[#DDDCD1] text-xs text-[#74796D]">
            Ningún otro insumo se encuentra por debajo del stock mínimo configurado.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {alertasMinimo.map((ins) => {
              const sugerido = calcularSugerido(ins);
              return (
                <div
                  key={ins.id}
                  className="bg-white border-l-4 border-l-[#D9A441] border border-[#DDDCD1] rounded-2xl p-4 flex flex-col justify-between gap-3 shadow-sm"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] font-bold text-[#9A6F1F] bg-[#D9A441]/15 px-2 py-0.5 rounded">
                        STOCK MÍNIMO
                      </span>
                      <span className="text-[11px] font-mono text-[#74796D]">{ins.codigo}</span>
                    </div>
                    <h4 className="text-sm font-black text-[#24382C] mt-1.5">{ins.nombre}</h4>
                    <div className="flex items-center justify-between text-xs font-mono mt-2 bg-[#F7F7F2] p-2 rounded-lg">
                      <span>Actual: <strong>{ins.stockActual} {ins.unidad}</strong></span>
                      <span className="text-[#9A6F1F]">Mín: {ins.stockMinimo}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => handleGenerarPedido(ins)}
                    className="w-full py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Generar Pedido ({sugerido} {ins.unidad})
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SECCIÓN 3: LISTADO DE PEDIDOS DE REPOSICIÓN GENERADOS */}
      <div className="bg-white rounded-2xl border border-[#DDDCD1] shadow-sm overflow-hidden">
        <div className="p-4 border-b border-[#E9E5D9] flex items-center gap-2">
          <ClipboardList className="w-4 h-4 text-[#83A653]" />
          <h3 className="text-sm font-black text-[#24382C]">Pedidos de Reposición Generados ({pedidos.length})</h3>
        </div>

        {pedidos.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#74796D]">
            Los pedidos generados desde las tarjetas de alerta aparecerán aquí listos para enviar al proveedor.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#F7F7F2] text-[#74796D] uppercase text-[10px] font-bold border-b border-[#DDDCD1]">
                <tr>
                  <th className="px-4 py-3">N° Pedido</th>
                  <th className="px-4 py-3">Insumo</th>
                  <th className="px-4 py-3 text-right">Cantidad</th>
                  {canViewFinancials && <th className="px-4 py-3 text-right">Estimado USD</th>}
                  <th className="px-4 py-3">Proveedor</th>
                  <th className="px-4 py-3 text-center">Estado</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9E5D9]">
                {pedidos.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F7F7F2]/60">
                    <td className="px-4 py-3 font-mono font-bold text-[#24382C]">
                      {p.numeroPedido}
                      <span className="block text-[10px] font-normal text-[#74796D]">
                        {new Date(p.fechaSolicitud).toLocaleDateString('es-AR')}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-bold text-[#24382C]">{p.insumoNombre}</span>
                      <span className="block text-[10px] text-[#74796D]">{p.observaciones}</span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold">
                      {p.cantidadSolicitada} {p.unidad}
                    </td>
                    {canViewFinancials && (
                      <td className="px-4 py-3 text-right font-mono text-[#38845A] font-bold">
                        USD {p.costoEstimadoUsd.toLocaleString('es-AR')}
                      </td>
                    )}
                    <td className="px-4 py-3 text-[#343B2D]">{p.proveedorSugerido || '—'}</td>
                    <td className="px-4 py-3 text-center">
                      <select
                        value={p.estado}
                        onChange={(e) => handleCambiarEstado(p.id, e.target.value as PedidoReposicion['estado'])}
                        className="text-[11px] font-bold px-2 py-1 rounded-lg border border-[#DDDCD1] bg-[#F7F7F2]"
                      >
                        <option value="borrador">Borrador</option>
                        <option value="enviado">Enviado a Proveedor</option>
                        <option value="recibido">Recibido</option>
                        <option value="cancelado">Cancelado</option>
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => copiarTextoWhatsApp(p)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#F7F7F2] hover:bg-[#E9E5D9] border border-[#DDDCD1] text-[#24382C] text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        {copiedId === p.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#38845A]" /> Copiado
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" /> WhatsApp
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
