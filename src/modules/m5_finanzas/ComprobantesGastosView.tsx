// ==============================================================================
// LANDA360: FN-5.2 & FN-5.3 - COMPROBANTES DE GASTOS, FACTURAS Y LIBRO IVA
// Imputación directa a Lote (M2), Rodeo (M3), Galpón (M4) o Estructura con TC Inmutable
// ==============================================================================

import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  finanzasService,
  validarCuitModulo11,
  calcularBimonetarioInmutable,
} from '../../services/finanzasService';
import { ivaConciliacionService } from '../../services/ivaConciliacionService';
import { ConciliacionIvaPanel } from './ConciliacionIvaPanel';
import { agricolaService } from '../../services/agricolaService';
import { ganaderiaService } from '../../services/ganaderiaService';
import { stockService } from '../../services/stockService';
import {
  ComprobanteAfipImportado,
  ComprobanteFinanciero,
  TipoComprobanteFiscal,
  CentroCostoTipo,
  MonedaFinanciera,
  RUBROS_GASTO_RURAL,
} from '../../types/finanzas';
import { Lote } from '../../types/agricola';
import { Rodeo } from '../../types/ganaderia';
import {
  FileText,
  Plus,
  CheckCircle2,
  AlertCircle,
  Lock,
  Sparkles,
  X,
  Edit3,
  Trash2,
} from 'lucide-react';

interface Props {
  onGoToOcr?: () => void;
  onDataChange?: () => void;
}

export const ComprobantesGastosView: React.FC<Props> = ({ onGoToOcr, onDataChange }) => {
  const { tenant, user } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [comprobantes, setComprobantes] = useState<ComprobanteFinanciero[]>([]);
  const [afipCompras, setAfipCompras] = useState<ComprobanteAfipImportado[]>([]);
  const [afipVentas, setAfipVentas] = useState<ComprobanteAfipImportado[]>([]);
  const [periodoIva, setPeriodoIva] = useState<string>('TODOS');
  const [lotes, setLotes] = useState<Lote[]>([]);
  const [rodeos, setRodeos] = useState<Rodeo[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tcDefault, setTcDefault] = useState<number>(1596);
  const [filtroCentro, setFiltroCentro] = useState<string>('TODOS');
  const [msgOk, setMsgOk] = useState<string | null>(null);
  const [errorForm, setErrorForm] = useState<string | null>(null);

  const [form, setForm] = useState({
    tipoComprobante: 'Factura A' as TipoComprobanteFiscal,
    puntoVenta: '0001',
    numeroComprobante: '',
    fechaEmision: new Date().toISOString().split('T')[0],
    fechaVencimiento: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
    proveedorRazonSocial: '',
    proveedorCuit: '',
    caeNumero: '',
    moneda: 'ARS' as MonedaFinanciera,
    tcOperacionInmutable: 1596,
    netoGravado: 0,
    iva21: 0,
    iva105: 0,
    iva27: 0,
    percepcionesOtros: 0,
    centroCostoTipo: 'lote_agricola' as CentroCostoTipo,
    centroCostoId: '',
    rubro: RUBROS_GASTO_RURAL[0] as string,
    observaciones: '',
  });

  const cargar = async () => {
    const [comps, lts, tc] = await Promise.all([
      finanzasService.obtenerComprobantes(tenantId),
      agricolaService.obtenerLotes(tenantId).catch(() => []),
      stockService.obtenerTipoCambioEnVivo(tenantId),
    ]);
    setComprobantes(comps);
    setAfipCompras(ivaConciliacionService.obtenerImportados(tenantId, 'compras'));
    setAfipVentas(ivaConciliacionService.obtenerImportados(tenantId, 'ventas'));
    setLotes(lts);
    setRodeos(ganaderiaService.getRodeos());
    const tcVal = tc.bnaDivisaComprador || tc.oficialBna || 1596;
    setTcDefault(tcVal);
    setForm((prev) => ({
      ...prev,
      tcOperacionInmutable: tcVal,
    }));
  };

  useEffect(() => {
    cargar();
  }, [tenantId]);

  const totalCalculado = Number(
    (form.netoGravado + form.iva21 + form.iva105 + (form.iva27 || 0) + form.percepcionesOtros).toFixed(2)
  );
  const bimonetarioPreview = calcularBimonetarioInmutable(
    form.moneda,
    totalCalculado,
    form.tcOperacionInmutable
  );
  const cuitValido = form.proveedorCuit.replace(/\D/g, '').length === 0 || validarCuitModulo11(form.proveedorCuit);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorForm(null);
    if (!form.proveedorRazonSocial.trim() || !form.numeroComprobante.trim()) return;

    // BUG-18: Bloquear registro si el CUIT ingresado no cumple Módulo 11 o si el total es 0
    if (form.proveedorCuit.replace(/\D/g, '').length > 0 && !cuitValido) {
      setErrorForm('El CUIT ingresado no supera la validación oficial Módulo 11. Verificá el dígito verificador.');
      return;
    }

    if (totalCalculado <= 0) {
      setErrorForm('El importe total del comprobante debe ser mayor a 0.');
      return;
    }

    let centroCostoNombre = 'Estructura General';
    if (form.centroCostoTipo === 'lote_agricola') {
      const l = lotes.find((x) => x.id === form.centroCostoId);
      centroCostoNombre = l ? `Lote: ${l.nombre}` : 'Agrícola General';
    } else if (form.centroCostoTipo === 'rodeo_ganadero') {
      const r = rodeos.find((x) => x.id === form.centroCostoId);
      centroCostoNombre = r ? `Rodeo: ${r.nombre}` : 'Ganadería General';
    } else if (form.centroCostoTipo === 'galpon_insumos') {
      centroCostoNombre = 'Galpón de Insumos (M4)';
    } else if (form.centroCostoTipo === 'maquinaria') {
      centroCostoNombre = 'Parque de Maquinaria';
    }

    if (editingId) {
      await finanzasService.actualizarComprobante(tenantId, editingId, {
        ...form,
        totalOriginal: totalCalculado,
        centroCostoNombre,
      });
      setShowModal(false);
      setEditingId(null);
      setMsgOk(
        `Comprobante ${form.puntoVenta}-${form.numeroComprobante} actualizado (Imputación: ${centroCostoNombre} • Equiv. USD ${bimonetarioPreview.montoUsdInmutable.toLocaleString('es-AR')}).`
      );
    } else {
      await finanzasService.registrarComprobante(tenantId, {
        ...form,
        totalOriginal: totalCalculado,
        centroCostoNombre,
        estadoPago: 'pendiente',
        montoPagado: 0,
        origenCarga: 'manual',
        renglones: [],
        ingresadoGalponM4: false,
        usuarioRegistro: user?.nombreCompleto || 'Administración',
      });
      setShowModal(false);
      setMsgOk(
        `Comprobante ${form.puntoVenta}-${form.numeroComprobante} registrado con TC inmutable $${form.tcOperacionInmutable} (Equiv. USD ${bimonetarioPreview.montoUsdInmutable.toLocaleString('es-AR')}) e imputado a ${centroCostoNombre}.`
      );
    }
    await cargar();
    onDataChange?.();
  };

  const abrirNuevo = () => {
    setEditingId(null);
    setErrorForm(null);
    setForm({
      tipoComprobante: 'Factura A',
      puntoVenta: '0001',
      numeroComprobante: '',
      fechaEmision: new Date().toISOString().split('T')[0],
      fechaVencimiento: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
      proveedorRazonSocial: '',
      proveedorCuit: '',
      caeNumero: '',
      moneda: 'ARS',
      tcOperacionInmutable: tcDefault,
      netoGravado: 0,
      iva21: 0,
      iva105: 0,
      iva27: 0,
      percepcionesOtros: 0,
      centroCostoTipo: 'lote_agricola',
      centroCostoId: '',
      rubro: RUBROS_GASTO_RURAL[0] as string,
      observaciones: '',
    });
    setShowModal(true);
  };

  const abrirEditar = (c: ComprobanteFinanciero) => {
    setEditingId(c.id);
    setErrorForm(null);
    setForm({
      tipoComprobante: c.tipoComprobante,
      puntoVenta: c.puntoVenta,
      numeroComprobante: c.numeroComprobante,
      fechaEmision: c.fechaEmision,
      fechaVencimiento: c.fechaVencimiento,
      proveedorRazonSocial: c.proveedorRazonSocial,
      proveedorCuit: c.proveedorCuit,
      caeNumero: c.caeNumero || '',
      moneda: c.moneda,
      tcOperacionInmutable: c.tcOperacionInmutable,
      netoGravado: c.netoGravado,
      iva21: c.iva21,
      iva105: c.iva105,
      iva27: c.iva27 || 0,
      percepcionesOtros: c.percepcionesOtros,
      centroCostoTipo: c.centroCostoTipo,
      centroCostoId: c.centroCostoId || '',
      rubro: c.rubro,
      observaciones: c.observaciones || '',
    });
    setShowModal(true);
  };

  const handleEliminar = async (c: ComprobanteFinanciero) => {
    if (
      !window.confirm(
        `¿Eliminar el comprobante ${c.tipoComprobante} ${c.puntoVenta}-${c.numeroComprobante} (${c.proveedorRazonSocial})? También dejará de figurar en Vencimientos y Cash Flow.`
      )
    ) {
      return;
    }
    await finanzasService.eliminarComprobante(tenantId, c.id);
    setMsgOk(`Comprobante ${c.puntoVenta}-${c.numeroComprobante} eliminado.`);
    await cargar();
    onDataChange?.();
  };

  const filtrados = comprobantes.filter((c) => filtroCentro === 'TODOS' || c.centroCostoTipo === filtroCentro);
  const totalIva21App = filtrados.reduce((s, c) => s + (c.moneda === 'ARS' ? c.iva21 : c.iva21 * c.tcOperacionInmutable), 0);
  const totalIva105App = filtrados.reduce((s, c) => s + (c.moneda === 'ARS' ? c.iva105 : c.iva105 * c.tcOperacionInmutable), 0);
  const totalIva27App = filtrados.reduce((s, c) => s + (c.moneda === 'ARS' ? (c.iva27 || 0) : (c.iva27 || 0) * c.tcOperacionInmutable), 0);
  const totalUsdInmutable = filtrados.reduce((s, c) => s + c.montoUsdInmutable, 0);

  const posicionIva = useMemo(
    () => ivaConciliacionService.calcularPosicionIva(periodoIva, afipVentas, afipCompras, comprobantes),
    [periodoIva, afipVentas, afipCompras, comprobantes]
  );

  const creditoIva21Visible = posicionIva.fuenteCreditoUsada === 'afip' ? posicionIva.creditoAfipIva21 : totalIva21App;
  const creditoIva105Visible = posicionIva.fuenteCreditoUsada === 'afip' ? posicionIva.creditoAfipIva105 : totalIva105App;
  const creditoIva27Visible = posicionIva.fuenteCreditoUsada === 'afip' ? posicionIva.creditoAfipIva27 : totalIva27App;

  return (
    <div className="space-y-6">
      {msgOk && (
        <div className="p-3.5 rounded-2xl bg-[#38845A]/15 border border-[#38845A]/30 text-xs text-[#24382C] font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#38845A]" />
          <span>{msgOk}</span>
        </div>
      )}

      {/* Resumen Libro IVA Compras / Ventas y Blindaje Inmutable */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[10px] font-bold uppercase text-[#74796D]">Comprobantes Cargados</span>
          <div className="text-2xl font-black font-mono text-[#24382C] mt-1">{filtrados.length}</div>
          <span className="text-[10px] text-[#74796D] font-mono">
            USD {totalUsdInmutable.toLocaleString('es-AR', { maximumFractionDigits: 0 })} inmutable
          </span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[10px] font-bold uppercase text-[#74796D]">Crédito Fiscal IVA 21%</span>
          <div className="text-xl font-black font-mono text-[#52849A] mt-1">
            $ {creditoIva21Visible.toLocaleString('es-AR', { maximumFractionDigits: 0 })}
          </div>
          <span className="text-[10px] text-[#74796D]">
            {posicionIva.fuenteCreditoUsada === 'afip' ? 'Desde AFIP Compras' : 'Cargado en Landa360'}
          </span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[10px] font-bold uppercase text-[#74796D]">Crédito Fiscal IVA 10.5%</span>
          <div className="text-xl font-black font-mono text-[#52849A] mt-1">
            $ {creditoIva105Visible.toLocaleString('es-AR', { maximumFractionDigits: 0 })}
          </div>
          <span className="text-[10px] text-[#74796D]">
            {creditoIva27Visible > 0
              ? `IVA 27%: $ ${creditoIva27Visible.toLocaleString('es-AR', { maximumFractionDigits: 0 })}`
              : 'Granos / Hacienda / Labores'}
          </span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm">
          <span className="text-[10px] font-bold uppercase text-[#74796D]">Débito Fiscal IVA (Ventas)</span>
          <div className="text-xl font-black font-mono text-[#24382C] mt-1">
            $ {posicionIva.debitoIvaTotal.toLocaleString('es-AR', { maximumFractionDigits: 0 })}
          </div>
          <span className="text-[10px] text-[#74796D]">
            {posicionIva.ventasCantidad > 0
              ? `${posicionIva.ventasCantidad} comp. (10.5/21/27%)`
              : 'Importar archivo Ventas AFIP'}
          </span>
        </div>
        <div
          className={`p-4 rounded-2xl border shadow-sm ${
            posicionIva.estadoPosicion === 'saldo_a_pagar'
              ? 'bg-[#C65B50]/10 border-[#C65B50]'
              : posicionIva.estadoPosicion === 'saldo_a_favor'
              ? 'bg-[#38845A]/10 border-[#38845A]'
              : 'bg-white border-[#DDDCD1]'
          }`}
        >
          <span className="text-[10px] font-bold uppercase text-[#74796D]">
            {posicionIva.estadoPosicion === 'saldo_a_pagar'
              ? 'IVA Saldo a Pagar'
              : posicionIva.estadoPosicion === 'saldo_a_favor'
              ? 'IVA Saldo a Favor'
              : 'Posición IVA Neta'}
          </span>
          <div
            className={`text-xl font-black font-mono mt-1 ${
              posicionIva.estadoPosicion === 'saldo_a_pagar'
                ? 'text-[#C65B50]'
                : posicionIva.estadoPosicion === 'saldo_a_favor'
                ? 'text-[#38845A]'
                : 'text-[#74796D]'
            }`}
          >
            $ {Math.abs(posicionIva.saldoNetoIva).toLocaleString('es-AR', { maximumFractionDigits: 0 })}
          </div>
          <span className="text-[10px] font-semibold text-[#74796D]">
            Período: {periodoIva}
          </span>
        </div>
      </div>

      {/* Panel de Conciliación de IVA & Importador AFIP Compras/Ventas */}
      <ConciliacionIvaPanel
        tenantId={tenantId}
        usuarioRegistro={user?.nombreCompleto || 'Administración'}
        tcReferencia={form.tcOperacionInmutable}
        comprobantesApp={comprobantes}
        afipCompras={afipCompras}
        afipVentas={afipVentas}
        periodoSeleccionado={periodoIva}
        onPeriodoChange={setPeriodoIva}
        onAfipDataChanged={(c, v) => {
          setAfipCompras(c);
          setAfipVentas(v);
        }}
        onAppDataChanged={async () => {
          await cargar();
          onDataChange?.();
        }}
        posicionIva={posicionIva}
      />

      {/* Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm flex flex-wrap items-center justify-between gap-3">
        <select
          value={filtroCentro}
          onChange={(e) => setFiltroCentro(e.target.value)}
          className="text-xs font-semibold bg-[#F7F7F2] border border-[#DDDCD1] rounded-xl px-3 py-2 text-[#24382C]"
        >
          <option value="TODOS">Todos los centros de costo</option>
          <option value="lote_agricola">Lotes Agrícolas (M2)</option>
          <option value="rodeo_ganadero">Rodeos Ganaderos (M3)</option>
          <option value="galpon_insumos">Galpón de Insumos (M4)</option>
          <option value="maquinaria">Maquinaria</option>
          <option value="estructura">Estructura Indirecta</option>
        </select>

        <div className="flex items-center gap-2">
          {onGoToOcr && (
            <button
              onClick={onGoToOcr}
              className="px-4 py-2 rounded-xl bg-[#83A653] hover:bg-[#38845A] text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Sparkles className="w-4 h-4" />
              Escanear Foto / PDF (OCR FN-5.8)
            </button>
          )}
          <button
            onClick={abrirNuevo}
            className="px-4 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Carga Manual de Factura
          </button>
        </div>
      </div>

      {/* Tabla Comprobantes */}
      {filtrados.length === 0 ? (
        <div className="bg-white p-12 rounded-3xl border border-dashed border-[#DDDCD1] text-center space-y-2">
          <FileText className="w-10 h-10 text-[#83A653] mx-auto opacity-60" />
          <h4 className="text-sm font-bold text-[#24382C]">Sin comprobantes registrados</h4>
          <p className="text-xs text-[#74796D]">
            Cargá una factura manualmente o usá el escáner OCR con AI Vision (FN-5.8) para extraerla en segundos.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#DDDCD1] shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#F7F7F2] text-[#74796D] uppercase text-[10px] font-bold border-b border-[#DDDCD1]">
                <tr>
                  <th className="px-4 py-3">Fecha / Venc.</th>
                  <th className="px-4 py-3">Comprobante / Proveedor</th>
                  <th className="px-4 py-3">Imputación</th>
                  <th className="px-4 py-3 text-right">Total Original</th>
                  <th className="px-4 py-3 text-center">TC Fijado</th>
                  <th className="px-4 py-3 text-right">USD Inmutable</th>
                  <th className="px-4 py-3 text-center">Estado</th>
                  <th className="px-4 py-3 text-center">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9E5D9]">
                {filtrados.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F7F7F2]/60">
                    <td className="px-4 py-3 font-mono">
                      <span className="font-bold text-[#24382C] block">{c.fechaEmision}</span>
                      <span className="text-[10px] text-[#74796D]">Vto: {c.fechaVencimiento}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#E9E5D9] text-[#24382C]">
                          {c.tipoComprobante} {c.puntoVenta}-{c.numeroComprobante}
                        </span>
                        {c.origenCarga !== 'manual' && (
                          <span className="px-1.5 py-0.5 rounded bg-[#83A653]/20 text-[#38845A] text-[9px] font-bold uppercase">
                            {c.origenCarga === 'afip_import' ? 'AFIP' : 'OCR IA'}
                          </span>
                        )}
                      </div>
                      <span className="font-bold text-[#24382C] block mt-1">{c.proveedorRazonSocial}</span>
                      <span className="text-[10px] font-mono text-[#74796D]">CUIT: {c.proveedorCuit}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-[#24382C] block">{c.centroCostoNombre}</span>
                      <span className="text-[10px] text-[#74796D]">{c.rubro}</span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-[#24382C]">
                      {c.moneda === 'USD' ? 'USD ' : '$ '}
                      {c.totalOriginal.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-4 py-3 text-center font-mono text-[11px] text-[#74796D]">
                      <span className="inline-flex items-center gap-1">
                        <Lock className="w-3 h-3 text-[#83A653]" />${c.tcOperacionInmutable}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-black text-[#38845A]">
                      USD {c.montoUsdInmutable.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-lg font-bold text-[10px] ${
                          c.estadoPago === 'pagado'
                            ? 'bg-[#38845A]/15 text-[#38845A]'
                            : 'bg-[#D9A441]/20 text-[#9A6F1F]'
                        }`}
                      >
                        {c.estadoPago === 'pagado' ? `Pagado (${c.ordenPagoNro || 'OK'})` : 'Pendiente'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => abrirEditar(c)}
                          title="Editar comprobante / imputación"
                          className="p-1.5 rounded-lg text-[#52849A] hover:bg-[#52849A]/15 transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEliminar(c)}
                          title="Eliminar comprobante"
                          className="p-1.5 rounded-lg text-[#C65B50] hover:bg-red-50 transition-colors"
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

      {/* Modal Carga Manual */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#DDDCD1] shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E9E5D9] pb-3">
              <h3 className="text-base font-black text-[#24382C]">
                {editingId
                  ? 'Editar Comprobante / Imputación (FN-5.2)'
                  : 'Registrar Comprobante de Compra / Gasto (FN-5.2)'}
              </h3>
              <button
                onClick={() => {
                  setShowModal(false);
                  setEditingId(null);
                }}
                className="p-1 rounded-lg hover:bg-[#F7F7F2]"
              >
                <X className="w-4 h-4 text-[#74796D]" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              {errorForm && (
                <div className="p-2.5 rounded-xl bg-[#C65B50]/10 border border-[#C65B50]/30 text-[#C65B50] font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorForm}</span>
                </div>
              )}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Tipo Comprobante</label>
                  <select
                    value={form.tipoComprobante}
                    onChange={(e) => setForm({ ...form, tipoComprobante: e.target.value as TipoComprobanteFiscal })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  >
                    <option value="Factura A">Factura A</option>
                    <option value="Factura B">Factura B</option>
                    <option value="Factura C">Factura C</option>
                    <option value="Nota de Débito">Nota de Débito</option>
                    <option value="Nota de Crédito">Nota de Crédito</option>
                    <option value="Remito / Recibo">Remito / Recibo</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Pto. Venta</label>
                  <input
                    required
                    value={form.puntoVenta}
                    onChange={(e) => setForm({ ...form, puntoVenta: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Número *</label>
                  <input
                    required
                    value={form.numeroComprobante}
                    onChange={(e) => setForm({ ...form, numeroComprobante: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                    placeholder="00045210"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Razón Social Proveedor *</label>
                  <input
                    required
                    value={form.proveedorRazonSocial}
                    onChange={(e) => setForm({ ...form, proveedorRazonSocial: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                    placeholder="Agronomía Pampeana S.A."
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">CUIT Emisor (Módulo 11)</label>
                  <input
                    required
                    value={form.proveedorCuit}
                    onChange={(e) => setForm({ ...form, proveedorCuit: e.target.value })}
                    className={`w-full px-3 py-2 rounded-xl border font-mono ${
                      cuitValido ? 'border-[#DDDCD1] bg-[#F7F7F2]' : 'border-[#C65B50] bg-[#C65B50]/10'
                    }`}
                    placeholder="30-71234567-9"
                  />
                  {!cuitValido && (
                    <span className="text-[10px] text-[#C65B50] flex items-center gap-1 mt-0.5">
                      <AlertCircle className="w-3 h-3" /> Dígito verificador CUIT inválido
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Emisión</label>
                  <input
                    type="date"
                    required
                    value={form.fechaEmision}
                    onChange={(e) => setForm({ ...form, fechaEmision: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Vencimiento</label>
                  <input
                    type="date"
                    required
                    value={form.fechaVencimiento}
                    onChange={(e) => setForm({ ...form, fechaVencimiento: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Moneda</label>
                  <select
                    value={form.moneda}
                    onChange={(e) => setForm({ ...form, moneda: e.target.value as MonedaFinanciera })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-bold"
                  >
                    <option value="ARS">ARS</option>
                    <option value="USD">USD</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">TC Inmutable</label>
                  <input
                    type="number"
                    step="0.1"
                    min="1"
                    required
                    value={form.tcOperacionInmutable}
                    onChange={(e) =>
                      setForm({ ...form, tcOperacionInmutable: parseFloat(e.target.value) || 1596 })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Neto Gravado</label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.netoGravado}
                    onChange={(e) => {
                      const n = parseFloat(e.target.value) || 0;
                      setForm({ ...form, netoGravado: n, iva21: Number((n * 0.21).toFixed(2)) });
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">IVA 21%</label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.iva21}
                    onChange={(e) => setForm({ ...form, iva21: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">IVA 10.5%</label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.iva105}
                    onChange={(e) => setForm({ ...form, iva105: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Percepciones</label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.percepcionesOtros}
                    onChange={(e) => setForm({ ...form, percepcionesOtros: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
                  />
                </div>
              </div>

              {/* Imputación a Centro de Costo */}
              <div className="grid grid-cols-3 gap-3 pt-2 border-t border-[#E9E5D9]">
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Imputar a Centro de Costo</label>
                  <select
                    value={form.centroCostoTipo}
                    onChange={(e) =>
                      setForm({ ...form, centroCostoTipo: e.target.value as CentroCostoTipo, centroCostoId: '' })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  >
                    <option value="lote_agricola">Lote Agrícola (M2)</option>
                    <option value="rodeo_ganadero">Rodeo Ganadero (M3)</option>
                    <option value="galpon_insumos">Galpón de Insumos (M4)</option>
                    <option value="maquinaria">Maquinaria</option>
                    <option value="estructura">Estructura Indirecta</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Destino Específico</label>
                  {form.centroCostoTipo === 'lote_agricola' ? (
                    <select
                      value={form.centroCostoId}
                      onChange={(e) => setForm({ ...form, centroCostoId: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                    >
                      <option value="">Agrícola General</option>
                      {lotes.map((l) => (
                        <option key={l.id} value={l.id}>{l.nombre} ({l.superficieHa} ha)</option>
                      ))}
                    </select>
                  ) : form.centroCostoTipo === 'rodeo_ganadero' ? (
                    <select
                      value={form.centroCostoId}
                      onChange={(e) => setForm({ ...form, centroCostoId: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                    >
                      <option value="">Ganadería General</option>
                      {rodeos.map((r) => (
                        <option key={r.id} value={r.id}>{r.nombre}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      disabled
                      value={form.centroCostoTipo === 'galpon_insumos' ? 'Galpón Principal' : 'Administración / Campo'}
                      className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#E9E5D9] text-[#74796D]"
                    />
                  )}
                </div>
                <div>
                  <label className="block font-bold text-[#24382C] mb-1">Rubro</label>
                  <select
                    value={form.rubro}
                    onChange={(e) => setForm({ ...form, rubro: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                  >
                    {RUBROS_GASTO_RURAL.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#24382C] text-white flex items-center justify-between font-mono">
                <div>
                  <span className="text-[10px] text-white/70 block">Total Comprobante</span>
                  <span className="text-base font-black">
                    {form.moneda === 'USD' ? 'USD ' : '$ '}
                    {totalCalculado.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-[#83A653] block">Valor USD Inmutable (FN-5.3)</span>
                  <span className="text-base font-black text-[#83A653]">
                    USD {bimonetarioPreview.montoUsdInmutable.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowModal(false);
                    setEditingId(null);
                  }}
                  className="px-4 py-2 rounded-xl border border-[#DDDCD1] text-[#74796D] font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white font-bold"
                >
                  {editingId ? 'Guardar Cambios' : 'Registrar Comprobante'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
