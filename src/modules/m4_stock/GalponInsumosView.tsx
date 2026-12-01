// ==============================================================================
// LANDA360: FN-4.4 & FN-4.5 - GALPÓN DE INSUMOS Y COSTO PROMEDIO PONDERADO (PPP)
// Existencias físicas vs. comprometidas en OTs (M2) + Ingresos por Remito con PPP
// ==============================================================================

import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { stockService, calcularNuevoPPP } from '../../services/stockService';
import {
  InsumoConCompromiso,
  MovimientoInsumo,
  FamiliaInsumo,
  UnidadInsumo,
  FAMILIAS_INSUMO_LIST,
} from '../../types/stock';
import {
  Package,
  Plus,
  ShoppingCart,
  Search,
  Calculator,
  History,
  Lock,
  Trash2,
  Edit3,
  X,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';

interface Props {
  canViewFinancials: boolean;
  onDataChange?: () => void;
}

export const GalponInsumosView: React.FC<Props> = ({ canViewFinancials, onDataChange }) => {
  const { tenant, user } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [insumos, setInsumos] = useState<InsumoConCompromiso[]>([]);
  const [movimientos, setMovimientos] = useState<MovimientoInsumo[]>([]);
  const [filtroFamilia, setFiltroFamilia] = useState<string>('TODAS');
  const [busqueda, setBusqueda] = useState('');

  // Modal Alta/Edición Insumo
  const [showModalInsumo, setShowModalInsumo] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formInsumo, setFormInsumo] = useState({
    codigo: '',
    nombre: '',
    familia: 'Herbicida' as FamiliaInsumo,
    principioActivo: '',
    unidad: 'lt' as UnidadInsumo,
    deposito: 'Galpón Principal Casco',
    loteFabricacion: '',
    fechaVencimiento: '',
    stockActual: 0,
    stockMinimo: 50,
    pppUsd: 0,
    proveedorHabitual: '',
  });

  // Modal Compra / Ingreso con recálculo PPP (FN-4.5)
  const [compraInsumo, setCompraInsumo] = useState<InsumoConCompromiso | null>(null);
  const [formCompra, setFormCompra] = useState({
    fecha: new Date().toISOString().split('T')[0],
    cantidadComprada: 100,
    precioUnitarioUsd: 0,
    referenciaDocumento: '',
    proveedor: '',
    observaciones: '',
  });

  // Modal Historial de Movimientos por Insumo
  const [historialInsumo, setHistorialInsumo] = useState<InsumoConCompromiso | null>(null);

  const cargar = async () => {
    const [ins, movs] = await Promise.all([
      stockService.obtenerInsumosConCompromiso(tenantId),
      stockService.obtenerMovimientosInsumos(tenantId),
    ]);
    setInsumos(ins);
    setMovimientos(movs);
  };

  useEffect(() => {
    cargar();
  }, [tenantId]);

  const abrirNuevo = () => {
    const num = String(insumos.length + 1).padStart(3, '0');
    setEditingId(null);
    setFormInsumo({
      codigo: `INS-${num}`,
      nombre: '',
      familia: 'Herbicida',
      principioActivo: '',
      unidad: 'lt',
      deposito: 'Galpón Principal Casco',
      loteFabricacion: '',
      fechaVencimiento: '',
      stockActual: 0,
      stockMinimo: 50,
      pppUsd: 0,
      proveedorHabitual: '',
    });
    setShowModalInsumo(true);
  };

  const abrirEditar = (i: InsumoConCompromiso) => {
    setEditingId(i.id);
    setFormInsumo({
      codigo: i.codigo,
      nombre: i.nombre,
      familia: i.familia,
      principioActivo: i.principioActivo || '',
      unidad: i.unidad,
      deposito: i.deposito,
      loteFabricacion: i.loteFabricacion || '',
      fechaVencimiento: i.fechaVencimiento || '',
      stockActual: i.stockActual,
      stockMinimo: i.stockMinimo,
      pppUsd: i.pppUsd,
      proveedorHabitual: i.proveedorHabitual || '',
    });
    setShowModalInsumo(true);
  };

  const handleGuardarInsumo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formInsumo.nombre.trim()) return;
    await stockService.guardarInsumo(tenantId, {
      ...formInsumo,
      ultimoPrecioCompraUsd: formInsumo.pppUsd,
      id: editingId || undefined,
    });
    setShowModalInsumo(false);
    await cargar();
    onDataChange?.();
  };

  const handleEliminar = async (i: InsumoConCompromiso) => {
    if (!window.confirm(`¿Eliminar "${i.nombre}" del catálogo de galpón?`)) return;
    await stockService.eliminarInsumo(tenantId, i.id);
    await cargar();
    onDataChange?.();
  };

  const abrirCompraPPP = (i: InsumoConCompromiso) => {
    setCompraInsumo(i);
    setFormCompra({
      fecha: new Date().toISOString().split('T')[0],
      cantidadComprada: 100,
      precioUnitarioUsd: i.ultimoPrecioCompraUsd || i.pppUsd || 10,
      referenciaDocumento: '',
      proveedor: i.proveedorHabitual || '',
      observaciones: '',
    });
  };

  const handleRegistrarCompra = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compraInsumo) return;
    await stockService.registrarCompraInsumoPPP(tenantId, {
      insumoId: compraInsumo.id,
      fecha: formCompra.fecha,
      cantidadComprada: formCompra.cantidadComprada,
      precioUnitarioUsd: formCompra.precioUnitarioUsd,
      referenciaDocumento: formCompra.referenciaDocumento || 'Remito S/N',
      proveedor: formCompra.proveedor || 'Proveedor General',
      usuarioResponsable: user?.nombreCompleto || 'Encargado de Galpón',
      observaciones: formCompra.observaciones,
    });
    setCompraInsumo(null);
    await cargar();
    onDataChange?.();
  };

  const filtrados = insumos.filter((i) => {
    if (filtroFamilia !== 'TODAS' && i.familia !== filtroFamilia) return false;
    if (busqueda.trim()) {
      const q = busqueda.toLowerCase();
      return (
        i.nombre.toLowerCase().includes(q) ||
        i.codigo.toLowerCase().includes(q) ||
        (i.principioActivo || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const valorTotalGalponUsd = insumos.reduce((acc, i) => acc + i.valorTotalPppUsd, 0);
  const criticosOt = insumos.filter((i) => i.nivelAlerta === 'critica_ot').length;
  const bajoMinimo = insumos.filter((i) => i.nivelAlerta === 'reposicion_minimo').length;

  const pppPreview = compraInsumo
    ? calcularNuevoPPP(
        compraInsumo.stockActual,
        compraInsumo.pppUsd,
        formCompra.cantidadComprada,
        formCompra.precioUnitarioUsd
      )
    : null;

  const movsInsumoSeleccionado = historialInsumo
    ? movimientos.filter((m) => m.insumoId === historialInsumo.id)
    : [];

  return (
    <div className="space-y-6">
      {/* KPIs Galpón */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[11px] font-bold uppercase text-[#74796D]">Productos en Galpón</span>
          <div className="text-2xl font-black text-[#24382C] font-mono mt-1">{insumos.length}</div>
          <span className="text-xs text-[#74796D]">Fitosanitarios, fertilizantes y semillas</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[11px] font-bold uppercase text-[#74796D]">Valuación Galpón (PPP)</span>
          {canViewFinancials ? (
            <>
              <div className="text-2xl font-black text-[#38845A] font-mono mt-1">
                USD {valorTotalGalponUsd.toLocaleString('es-AR', { maximumFractionDigits: 0 })}
              </div>
              <span className="text-xs text-[#74796D]">Capital inmovilizado a Costo PPP</span>
            </>
          ) : (
            <div className="flex items-center gap-2 text-xs text-[#74796D] mt-2 font-semibold">
              <Lock className="w-4 h-4 text-[#C65B50]" />
              <span>Oculto por privacidad (FN-1.3)</span>
            </div>
          )}
        </div>

        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[11px] font-bold uppercase text-[#74796D]">Déficit p/ Labores M2</span>
          <div className={`text-2xl font-black font-mono mt-1 ${criticosOt > 0 ? 'text-[#C65B50]' : 'text-[#38845A]'}`}>
            {criticosOt}
          </div>
          <span className="text-xs text-[#74796D]">Stock insuficiente p/ OTs activas</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[11px] font-bold uppercase text-[#74796D]">En Punto de Reposición</span>
          <div className={`text-2xl font-black font-mono mt-1 ${bajoMinimo > 0 ? 'text-[#D9A441]' : 'text-[#38845A]'}`}>
            {bajoMinimo}
          </div>
          <span className="text-xs text-[#74796D]">Debajo del umbral mínimo definido</span>
        </div>
      </div>

      {/* Filtros y Botón Alta */}
      <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-[#74796D] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar producto o principio activo..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] text-xs"
            />
          </div>

          <select
            value={filtroFamilia}
            onChange={(e) => setFiltroFamilia(e.target.value)}
            className="text-xs font-semibold bg-[#F7F7F2] border border-[#DDDCD1] rounded-xl px-3 py-2 text-[#24382C]"
          >
            <option value="TODAS">Todas las familias</option>
            {FAMILIAS_INSUMO_LIST.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>

        <button
          onClick={abrirNuevo}
          className="px-4 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white text-xs font-bold flex items-center gap-2 transition-colors shadow-sm"
        >
          <Plus className="w-4 h-4" />
          Nuevo Insumo en Galpón
        </button>
      </div>

      {/* Tabla de Existencias de Galpón */}
      {filtrados.length === 0 ? (
        <div className="bg-white p-12 rounded-3xl border border-dashed border-[#DDDCD1] text-center space-y-3">
          <Package className="w-12 h-12 text-[#83A653] mx-auto opacity-60" />
          <h3 className="text-base font-bold text-[#24382C]">Galpón sin insumos registrados</h3>
          <p className="text-xs text-[#74796D] max-w-md mx-auto">
            Da de alta tus herbicidas, fertilizantes, semillas y combustibles. Al ingresar remitos de compra el sistema recalcula automáticamente el PPP y cruza existencias contra las Órdenes de Trabajo de M2.
          </p>
          <button
            onClick={abrirNuevo}
            className="px-4 py-2 rounded-xl bg-[#83A653] text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Registrar Primer Insumo
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#DDDCD1] shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#F7F7F2] text-[#74796D] uppercase text-[10px] font-bold border-b border-[#DDDCD1]">
                <tr>
                  <th className="px-4 py-3">Insumo / Familia</th>
                  <th className="px-4 py-3 text-right">Stock Físico</th>
                  <th className="px-4 py-3 text-right">Comprometido (OTs M2)</th>
                  <th className="px-4 py-3 text-right">Disponible Real</th>
                  <th className="px-4 py-3 text-center">Estado</th>
                  {canViewFinancials && <th className="px-4 py-3 text-right">PPP Unit. (USD)</th>}
                  {canViewFinancials && <th className="px-4 py-3 text-right">Valuación (USD)</th>}
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9E5D9]">
                {filtrados.map((ins) => (
                  <tr
                    key={ins.id}
                    className={
                      ins.nivelAlerta === 'critica_ot'
                        ? 'bg-[#C65B50]/5 hover:bg-[#C65B50]/10'
                        : 'hover:bg-[#F7F7F2]/60'
                    }
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#E9E5D9] text-[#24382C] font-bold">
                          {ins.codigo}
                        </span>
                        <span className="font-bold text-[#24382C]">{ins.nombre}</span>
                      </div>
                      <div className="text-[10px] text-[#74796D] mt-0.5">
                        {ins.familia}
                        {ins.principioActivo ? ` • ${ins.principioActivo}` : ''} • Mín: {ins.stockMinimo} {ins.unidad}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-[#24382C]">
                      {ins.stockActual.toLocaleString('es-AR')} {ins.unidad}
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      {ins.stockComprometidoOT > 0 ? (
                        <div>
                          <span className="font-bold text-[#52849A]">
                            {ins.stockComprometidoOT.toLocaleString('es-AR')} {ins.unidad}
                          </span>
                          <span className="block text-[9px] text-[#74796D]">
                            {ins.otsAsociadas.map((o) => o.numeroOt).join(', ')}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[#74796D]">0 {ins.unidad}</span>
                      )}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-black ${
                        ins.stockDisponibleReal < 0
                          ? 'text-[#C65B50]'
                          : ins.stockDisponibleReal <= ins.stockMinimo
                            ? 'text-[#D9A441]'
                            : 'text-[#38845A]'
                      }`}
                    >
                      {ins.stockDisponibleReal.toLocaleString('es-AR')} {ins.unidad}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {ins.nivelAlerta === 'critica_ot' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#C65B50] text-white text-[10px] font-bold">
                          <AlertTriangle className="w-3 h-3" /> Déficit OT
                        </span>
                      ) : ins.nivelAlerta === 'reposicion_minimo' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#D9A441]/20 text-[#9A6F1F] text-[10px] font-bold">
                          Reponer
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#38845A]/15 text-[#38845A] text-[10px] font-bold">
                          <CheckCircle2 className="w-3 h-3" /> OK
                        </span>
                      )}
                    </td>
                    {canViewFinancials && (
                      <td className="px-4 py-3 text-right font-mono font-bold text-[#24382C]">
                        USD {ins.pppUsd.toFixed(2)}
                      </td>
                    )}
                    {canViewFinancials && (
                      <td className="px-4 py-3 text-right font-mono font-bold text-[#38845A]">
                        USD {ins.valorTotalPppUsd.toLocaleString('es-AR', { maximumFractionDigits: 2 })}
                      </td>
                    )}
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {canViewFinancials && (
                          <button
                            onClick={() => abrirCompraPPP(ins)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#83A653] hover:bg-[#38845A] text-white text-[11px] font-bold inline-flex items-center gap-1"
                            title="Ingresar Compra / Remito (Recalcula PPP)"
                          >
                            <ShoppingCart className="w-3 h-3" />
                            + Compra
                          </button>
                        )}
                        <button
                          onClick={() => setHistorialInsumo(ins)}
                          className="p-1.5 rounded-lg bg-[#F7F7F2] hover:bg-[#E9E5D9] border border-[#DDDCD1] text-[#24382C]"
                          title="Ver Ficha e Historial de Movimientos"
                        >
                          <History className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => abrirEditar(ins)}
                          className="p-1.5 rounded-lg bg-[#F7F7F2] hover:bg-[#E9E5D9] border border-[#DDDCD1] text-[#536747]"
                          title="Editar Ficha"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleEliminar(ins)}
                          className="p-1.5 rounded-lg bg-[#C65B50]/10 hover:bg-[#C65B50] text-[#C65B50] hover:text-white"
                          title="Eliminar"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL ALTA / EDICIÓN INSUMO */}
      {showModalInsumo && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#DDDCD1] shadow-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E9E5D9] pb-3">
              <h3 className="text-base font-black text-[#24382C]">
                {editingId ? 'Editar Insumo de Galpón' : 'Nuevo Insumo en Galpón (FN-4.4)'}
              </h3>
              <button onClick={() => setShowModalInsumo(false)} className="p-1 rounded-lg hover:bg-[#F7F7F2]">
                <X className="w-4 h-4 text-[#74796D]" />
              </button>
            </div>

            <form onSubmit={handleGuardarInsumo} className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Código *</label>
                  <input
                    required
                    value={formInsumo.codigo}
                    onChange={(e) => setFormInsumo({ ...formInsumo, codigo: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-bold text-[#24382C] mb-1">Nombre Comercial *</label>
                  <input
                    required
                    value={formInsumo.nombre}
                    onChange={(e) => setFormInsumo({ ...formInsumo, nombre: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                    placeholder="Ej: Glifosato Premium 66%"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Familia</label>
                  <select
                    value={formInsumo.familia}
                    onChange={(e) => setFormInsumo({ ...formInsumo, familia: e.target.value as FamiliaInsumo })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  >
                    {FAMILIAS_INSUMO_LIST.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Unidad</label>
                  <select
                    value={formInsumo.unidad}
                    onChange={(e) => setFormInsumo({ ...formInsumo, unidad: e.target.value as UnidadInsumo })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  >
                    <option value="lt">Litros (lt)</option>
                    <option value="kg">Kilogramos (kg)</option>
                    <option value="bolsas">Bolsas</option>
                    <option value="dosis">Dosis</option>
                    <option value="unidad">Unidades</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Principio Activo</label>
                  <input
                    value={formInsumo.principioActivo}
                    onChange={(e) => setFormInsumo({ ...formInsumo, principioActivo: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                    placeholder="Sal Potásica"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Stock Inicial</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formInsumo.stockActual}
                    onChange={(e) => setFormInsumo({ ...formInsumo, stockActual: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Stock Mínimo (Alerta)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formInsumo.stockMinimo}
                    onChange={(e) => setFormInsumo({ ...formInsumo, stockMinimo: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">
                    {canViewFinancials ? 'PPP Inicial (USD)' : 'PPP (Privado)'}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={!canViewFinancials}
                    value={canViewFinancials ? formInsumo.pppUsd : 0}
                    onChange={(e) => setFormInsumo({ ...formInsumo, pppUsd: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono disabled:opacity-50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Depósito / Ubicación</label>
                  <input
                    value={formInsumo.deposito}
                    onChange={(e) => setFormInsumo({ ...formInsumo, deposito: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Proveedor Habitual</label>
                  <input
                    value={formInsumo.proveedorHabitual}
                    onChange={(e) => setFormInsumo({ ...formInsumo, proveedorHabitual: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                    placeholder="Agronomía Regional S.A."
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModalInsumo(false)}
                  className="px-4 py-2 rounded-xl border border-[#DDDCD1] text-[#74796D] font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white font-bold"
                >
                  Guardar Insumo
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL INGRESO DE COMPRA CON RECÁLCULO AUTOMÁTICO PPP (FN-4.5) */}
      {canViewFinancials && compraInsumo && pppPreview && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#DDDCD1] shadow-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E9E5D9] pb-3">
              <div>
                <h3 className="text-base font-black text-[#24382C]">
                  Ingreso de Compra & Recálculo PPP (FN-4.5)
                </h3>
                <p className="text-xs text-[#74796D]">
                  {compraInsumo.nombre} ({compraInsumo.codigo})
                </p>
              </div>
              <button onClick={() => setCompraInsumo(null)} className="p-1 rounded-lg hover:bg-[#F7F7F2]">
                <X className="w-4 h-4 text-[#74796D]" />
              </button>
            </div>

            <form onSubmit={handleRegistrarCompra} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">
                    Cantidad Comprada ({compraInsumo.unidad}) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={formCompra.cantidadComprada}
                    onChange={(e) =>
                      setFormCompra({ ...formCompra, cantidadComprada: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Precio Unitario Compra (USD) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formCompra.precioUnitarioUsd}
                    onChange={(e) =>
                      setFormCompra({ ...formCompra, precioUnitarioUsd: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">N° Remito / Factura *</label>
                  <input
                    required
                    value={formCompra.referenciaDocumento}
                    onChange={(e) => setFormCompra({ ...formCompra, referenciaDocumento: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                    placeholder="REM-0001-00004512"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Proveedor *</label>
                  <input
                    required
                    value={formCompra.proveedor}
                    onChange={(e) => setFormCompra({ ...formCompra, proveedor: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  />
                </div>
              </div>

              {/* Simulador en vivo de Fórmula PPP */}
              <div className="p-4 rounded-2xl bg-[#24382C] text-white space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#83A653]">
                  <Calculator className="w-4 h-4" />
                  Recálculo Automático de Costo Promedio Ponderado (PPP)
                </div>
                <div className="grid grid-cols-2 gap-2 font-mono text-[11px] pt-1">
                  <div>
                    <span className="text-white/60 block">Stock Anterior → Nuevo</span>
                    <span className="font-bold">
                      {compraInsumo.stockActual} → {pppPreview.nuevoStock} {compraInsumo.unidad}
                    </span>
                  </div>
                  <div>
                    <span className="text-white/60 block">PPP Anterior → Nuevo PPP</span>
                    <span className="font-bold text-[#83A653]">
                      USD {compraInsumo.pppUsd.toFixed(2)} → USD {pppPreview.nuevoPppUsd.toFixed(2)}
                    </span>
                  </div>
                </div>
                <p className="text-[10px] font-mono text-white/60 border-t border-white/10 pt-2">
                  [( {compraInsumo.stockActual} × {compraInsumo.pppUsd.toFixed(2)} ) + ( {formCompra.cantidadComprada} × {formCompra.precioUnitarioUsd.toFixed(2)} )] / {pppPreview.nuevoStock}
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCompraInsumo(null)}
                  className="px-4 py-2 rounded-xl border border-[#DDDCD1] text-[#74796D] font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white font-bold"
                >
                  Confirmar Ingreso y Actualizar PPP
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL HISTORIAL DE MOVIMIENTOS DEL INSUMO */}
      {historialInsumo && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#DDDCD1] shadow-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E9E5D9] pb-3">
              <div>
                <h3 className="text-base font-black text-[#24382C]">
                  Kardex de Existencias — {historialInsumo.nombre}
                </h3>
                <p className="text-xs text-[#74796D]">
                  Histórico de remitos de compra (PPP), egresos por Órdenes de Trabajo (M2) y ajustes auditados.
                </p>
              </div>
              <button onClick={() => setHistorialInsumo(null)} className="p-1 rounded-lg hover:bg-[#F7F7F2]">
                <X className="w-4 h-4 text-[#74796D]" />
              </button>
            </div>

            {movsInsumoSeleccionado.length === 0 ? (
              <p className="text-xs text-[#74796D] text-center py-6">
                Sin movimientos registrados aún para este producto.
              </p>
            ) : (
              <div className="space-y-2">
                {movsInsumoSeleccionado.map((m) => (
                  <div
                    key={m.id}
                    className="p-3 rounded-xl bg-[#F7F7F2] border border-[#E9E5D9] flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] text-[#74796D]">{m.fecha}</span>
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                            m.tipo === 'ingreso_compra' || m.tipo === 'ajuste_positivo'
                              ? 'bg-[#38845A]/15 text-[#38845A]'
                              : 'bg-[#C65B50]/15 text-[#C65B50]'
                          }`}
                        >
                          {m.tipo.replace('_', ' ').toUpperCase()}
                        </span>
                        <span className="font-mono font-bold text-[#24382C]">{m.referenciaDocumento}</span>
                      </div>
                      <p className="text-[11px] text-[#74796D] mt-1">
                        {m.proveedor ? `Prov: ${m.proveedor} • ` : ''}
                        Resp: {m.usuarioResponsable}
                        {m.observaciones ? ` — ${m.observaciones}` : ''}
                      </p>
                    </div>
                    <div className="text-right font-mono">
                      <span className="font-black text-[#24382C] block">
                        {m.tipo === 'ingreso_compra' || m.tipo === 'ajuste_positivo' ? '+' : '-'}
                        {m.cantidad} {m.unidad}
                      </span>
                      <span className="text-[10px] text-[#74796D] block">
                        Saldo: {m.stockAnterior} → {m.stockPosterior}
                      </span>
                      {canViewFinancials && (
                        <span className="text-[10px] text-[#38845A] block">
                          PPP: USD {m.pppAnteriorUsd.toFixed(2)} → {m.pppNuevoUsd.toFixed(2)}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
