import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { agricolaService } from '../../services/agricolaService';
import { stockService } from '../../services/stockService';
import { parametrosService } from '../../services/parametrosService';
import { camposService, CampoEstablecimiento } from '../../services/camposService';
import { OrdenTrabajo, Lote, Campana, TipoLabor, OTInsumo, OTLote } from '../../types/agricola';
import { InsumoGalpon } from '../../types/stock';
import { PermisoRestringidoCard } from '../../components/PermisoRestringidoCard';
import {
  Tractor,
  Plus,
  FileCheck,
  CheckCircle,
  Lock,
  Printer,
  X,
  Droplets,
  Building2,
  Copy,
  PackageCheck,
  Play,
} from 'lucide-react';

// ==============================================================================
// CONVERSIÓN AUTOMÁTICA DE UNIDADES (cc/ha -> litros, grs/ha -> grs o kg)
// Idéntica a las planillas reales de OT (Fungicida cebada, Postemergencia maíz, Urea)
// ==============================================================================
function calcularTotalInsumo(
  dosisHa: number,
  unidad: string,
  superficieHa: number
): { total: number; unidadTotal: string } {
  const bruto = (Number(dosisHa) || 0) * (Number(superficieHa) || 0);
  if (unidad === 'cc/ha') {
    return { total: Number((bruto / 1000).toFixed(3)), unidadTotal: 'litros' };
  }
  if (unidad === 'lt/ha') {
    return { total: Number(bruto.toFixed(3)), unidadTotal: 'litros' };
  }
  if (unidad === 'grs/ha') {
    if (bruto >= 1000) {
      return { total: Number((bruto / 1000).toFixed(3)), unidadTotal: 'kg' };
    }
    return { total: Number(bruto.toFixed(2)), unidadTotal: 'grs' };
  }
  if (unidad === 'kg/ha') {
    return { total: Number(bruto.toFixed(2)), unidadTotal: 'kg' };
  }
  if (unidad === 'bolsas/ha') {
    return { total: Number(bruto.toFixed(2)), unidadTotal: 'bolsas' };
  }
  return { total: Number(bruto.toFixed(2)), unidadTotal: unidad.split('/')[0] || 'unid' };
}

interface RequerimientoConsolidado {
  productoNombre: string;
  total: number;
  unidadTotal: string;
}

function consolidarRequerimientos(bloques: { superficieHa: number; insumos: OTInsumo[] }[]): RequerimientoConsolidado[] {
  const mapa = new Map<string, { productoNombre: string; baseAmount: number; familia: 'vol' | 'peso' | 'bolsas' | 'otro'; unidadOtro: string }>();

  for (const b of bloques) {
    for (const ins of b.insumos) {
      const nombre = ins.productoNombre.trim();
      if (!nombre || ins.dosisHa <= 0 || b.superficieHa <= 0) continue;

      const bruto = ins.dosisHa * b.superficieHa;
      let familia: 'vol' | 'peso' | 'bolsas' | 'otro' = 'otro';
      let baseAmount = bruto; // litros para vol, gramos para peso
      let unidadOtro = ins.unidad.split('/')[0] || 'unid';

      if (ins.unidad === 'cc/ha') {
        familia = 'vol';
        baseAmount = bruto / 1000; // en litros
      } else if (ins.unidad === 'lt/ha') {
        familia = 'vol';
        baseAmount = bruto; // en litros
      } else if (ins.unidad === 'grs/ha') {
        familia = 'peso';
        baseAmount = bruto; // en gramos
      } else if (ins.unidad === 'kg/ha') {
        familia = 'peso';
        baseAmount = bruto * 1000; // en gramos
      } else if (ins.unidad === 'bolsas/ha') {
        familia = 'bolsas';
        baseAmount = bruto;
      }

      const key = `${nombre.toLowerCase()}__${familia}`;
      const prev = mapa.get(key);
      if (prev) {
        prev.baseAmount += baseAmount;
      } else {
        mapa.set(key, { productoNombre: nombre, baseAmount, familia, unidadOtro });
      }
    }
  }

  return Array.from(mapa.values()).map((item) => {
    if (item.familia === 'vol') {
      return { productoNombre: item.productoNombre, total: Number(item.baseAmount.toFixed(3)), unidadTotal: 'litros' };
    }
    if (item.familia === 'peso') {
      if (item.baseAmount >= 1000) {
        return { productoNombre: item.productoNombre, total: Number((item.baseAmount / 1000).toFixed(3)), unidadTotal: 'kg' };
      }
      return { productoNombre: item.productoNombre, total: Number(item.baseAmount.toFixed(2)), unidadTotal: 'grs' };
    }
    if (item.familia === 'bolsas') {
      return { productoNombre: item.productoNombre, total: Number(item.baseAmount.toFixed(2)), unidadTotal: 'bolsas' };
    }
    return { productoNombre: item.productoNombre, total: Number(item.baseAmount.toFixed(2)), unidadTotal: item.unidadOtro };
  });
}

interface LoteDraftOT {
  loteId: string;
  loteNombre: string;
  campoId?: string;
  campoNombre?: string;
  superficieCatastralHa: number;
  superficieAplicarHa: number;
  indicacionesTecnicas: string;
  insumos: OTInsumo[];
}

export const OrdenesTrabajoManager: React.FC = () => {
  const { tenant, rolActivo, funcionesActivas } = useAuth();
  const tenantId = tenant?.id || 'demo-tenant-id';

  const puedeVerPrecios = funcionesActivas.includes('fn_1_3_privacidad_precios');
  const puedePrescribirOT = funcionesActivas.includes('fn_2_3_receta_labor');
  const puedeEmitirOT = funcionesActivas.includes('fn_2_4_emision_ot') || puedePrescribirOT;
  const puedeCerrarLabor = funcionesActivas.includes('fn_2_5_cierre_labor');
  const tieneAccesoOTs = puedePrescribirOT || puedeEmitirOT || puedeCerrarLabor;
  const tiposLaborDisponibles = parametrosService.getTiposLabor();

  const [ots, setOts] = useState<OrdenTrabajo[]>([]);
  const [lotes, setLotes] = useState<Lote[]>([]);
  const [campanas, setCampanas] = useState<Campana[]>([]);
  const [campos, setCampos] = useState<CampoEstablecimiento[]>(() => camposService.getCampos(tenantId));
  const [insumosEnStock, setInsumosEnStock] = useState<InsumoGalpon[]>([]);
  const [filtroEstado, setFiltroEstado] = useState<string>('todas');
  const [filtroCampoId, setFiltroCampoId] = useState<string>('todos');

  // Modales
  const [modalNuevaOTOpen, setModalNuevaOTOpen] = useState(false);
  const [modalCierreOpen, setModalCierreOpen] = useState(false);
  const [modalDetalleOpen, setModalDetalleOpen] = useState(false);
  const [otSeleccionada, setOtSeleccionada] = useState<OrdenTrabajo | null>(null);

  // Formulario Nueva OT
  const [tituloOT, setTituloOT] = useState('');
  const [campoOTId, setCampoOTId] = useState<string>('');
  const [campanaOTId, setCampanaOTId] = useState<string>('');
  const [fechaEmisionOT, setFechaEmisionOT] = useState<string>(new Date().toISOString().split('T')[0]);
  const [estadoInicialOT, setEstadoInicialOT] = useState<'pendiente' | 'en_curso'>('pendiente');
  const [tipoLabor, setTipoLabor] = useState<TipoLabor>(
    (tiposLaborDisponibles[0]?.codigo || tiposLaborDisponibles[0]?.nombre || 'pulverizacion') as TipoLabor
  );
  const [contratista, setContratista] = useState('');
  const [maquinaria, setMaquinaria] = useState('');
  const [tarifaContratista, setTarifaContratista] = useState<number>(12);
  const [observaciones, setObservaciones] = useState('');
  const [lotesDraft, setLotesDraft] = useState<LoteDraftOT[]>([]);

  // Formulario Cierre
  const [fechaCierre, setFechaCierre] = useState(new Date().toISOString().split('T')[0]);
  const [observacionesAplicador, setObservacionesAplicador] = useState('');
  const [lotesCierre, setLotesCierre] = useState<{ loteId: string; loteNombre: string; superficieTeoricaHa: number; superficieRealHa: number }[]>([]);
  const [insumosCierre, setInsumosCierre] = useState<{ id?: string; productoNombre: string; cantidadReal: number; unidad: string }[]>([]);

  useEffect(() => {
    cargarDatos();
  }, [tenantId]);

  const cargarDatos = async () => {
    try {
      const camposData = camposService.getCampos(tenantId);
      setCampos(camposData);

      const [lotesData, campanasData, otsData, insumosData] = await Promise.all([
        agricolaService.obtenerLotes(tenantId),
        agricolaService.obtenerCampanas(tenantId),
        agricolaService.obtenerOTs(tenantId),
        stockService.obtenerInsumos(tenantId).catch(() => [] as InsumoGalpon[]),
      ]);
      setLotes(lotesData);
      setCampanas(campanasData);
      setOts(otsData);
      setInsumosEnStock(insumosData.filter((i) => Number(i.stockActual) > 0));

      const activa = campanasData.find((c) => c.activa) || campanasData[0];
      if (activa) setCampanaOTId(activa.id);
      if (camposData[0] && !campoOTId) setCampoOTId(camposData[0].id);
    } catch (err) {
      console.error('Error al cargar OTs:', err);
    }
  };

  const crearInsumoVacio = (): OTInsumo => {
    const primero = insumosEnStock[0];
    return {
      productoNombre: primero?.nombre || '',
      dosisHa: 1.0,
      unidad: primero?.unidad === 'kg' ? 'kg/ha' : primero?.unidad === 'bolsas' ? 'bolsas/ha' : 'lt/ha',
      cantidadTotalCalculada: 0,
    };
  };

  // Lotes disponibles según el Campo elegido en el modal de Nueva OT
  const lotesDisponiblesParaCampo = useMemo(() => {
    if (!campoOTId || campoOTId === 'todos') return lotes;
    const esPrincipal = campos[0]?.id === campoOTId;
    return lotes.filter((l) => l.campoId === campoOTId || (esPrincipal && !l.campoId));
  }, [lotes, campoOTId, campos]);

  const toggleLoteEnDraft = (lote: Lote) => {
    const existe = lotesDraft.some((d) => d.loteId === lote.id);
    if (existe) {
      setLotesDraft((prev) => prev.filter((d) => d.loteId !== lote.id));
    } else {
      const campoMatch = campos.find((c) => c.id === lote.campoId) || campos[0];
      setLotesDraft((prev) => [
        ...prev,
        {
          loteId: lote.id,
          loteNombre: lote.nombre,
          campoId: lote.campoId || campoMatch?.id,
          campoNombre: lote.campoNombre || campoMatch?.nombre,
          superficieCatastralHa: lote.superficieHa,
          superficieAplicarHa: lote.superficieHa,
          indicacionesTecnicas: '',
          insumos: [crearInsumoVacio()],
        },
      ]);
    }
  };

  const copiarRecetaATodos = (sourceIdx: number) => {
    const origen = lotesDraft[sourceIdx];
    if (!origen) return;
    setLotesDraft((prev) =>
      prev.map((bloque, idx) =>
        idx === sourceIdx
          ? bloque
          : {
              ...bloque,
              insumos: origen.insumos.map((ins) => ({ ...ins })),
              indicacionesTecnicas: bloque.indicacionesTecnicas || origen.indicacionesTecnicas,
            }
      )
    );
  };

  const superficieTotalSeleccionada = useMemo(
    () => Number(lotesDraft.reduce((acc, l) => acc + (Number(l.superficieAplicarHa) || 0), 0).toFixed(2)),
    [lotesDraft]
  );

  const requerimientosTotalesDraft = useMemo(
    () => consolidarRequerimientos(lotesDraft.map((b) => ({ superficieHa: b.superficieAplicarHa, insumos: b.insumos }))),
    [lotesDraft]
  );

  const costoTotalEstimado = Number((superficieTotalSeleccionada * tarifaContratista).toFixed(2));

  const handleAbrirNuevaOT = () => {
    const camposActuales = camposService.getCampos(tenantId);
    setCampos(camposActuales);
    const defaultCampoId = filtroCampoId !== 'todos' ? filtroCampoId : (camposActuales[0]?.id || '');
    setCampoOTId(defaultCampoId);
    setTituloOT('');
    setFechaEmisionOT(new Date().toISOString().split('T')[0]);
    setObservaciones('');
    setLotesDraft([]);
    setModalNuevaOTOpen(true);
  };

  const handleCrearOT = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lotesDraft.length === 0) {
      alert('Debés seleccionar al menos un lote para la orden de trabajo.');
      return;
    }

    const supTotal = superficieTotalSeleccionada || 1;
    const lotesParaOT: OTLote[] = lotesDraft.map((d) => ({
      loteId: d.loteId,
      loteNombre: d.loteNombre,
      campoId: d.campoId,
      campoNombre: d.campoNombre,
      superficieHa: Number(d.superficieAplicarHa) || d.superficieCatastralHa,
      porcentajeProrrateo: Number((((Number(d.superficieAplicarHa) || 0) / supTotal) * 100).toFixed(1)),
      indicacionesTecnicas: d.indicacionesTecnicas.trim() || undefined,
      insumos: d.insumos
        .filter((i) => i.productoNombre.trim() && i.dosisHa > 0)
        .map((i) => {
          const calc = calcularTotalInsumo(i.dosisHa, i.unidad, d.superficieAplicarHa);
          return {
            ...i,
            cantidadTotalCalculada: calc.total,
            unidadTotal: calc.unidadTotal,
          };
        }),
    }));

    // Insumos consolidados totales de toda la OT (para Stock M4 y resumen)
    const insumosConsolidados: OTInsumo[] = requerimientosTotalesDraft.map((req) => ({
      productoNombre: req.productoNombre,
      dosisHa: Number((req.total / supTotal).toFixed(3)),
      unidad: `${req.unidadTotal}/ha`,
      cantidadTotalCalculada: req.total,
      unidadTotal: req.unidadTotal,
    }));

    const numeroOt = `OT-${new Date().getFullYear()}-${String(ots.length + 1).padStart(4, '0')}`;
    const campoObj = campos.find((c) => c.id === campoOTId);
    const campanaObj = campanas.find((c) => c.id === campanaOTId);

    try {
      await agricolaService.crearOrdenTrabajo(tenantId, {
        campoId: campoObj?.id,
        campoNombre: campoObj?.nombre,
        campanaId: campanaOTId,
        campanaNombre: campanaObj?.nombre,
        numeroOt,
        titulo: tituloOT.trim() || undefined,
        tipoLabor,
        contratista: contratista || 'Equipo Propio',
        maquinaria: maquinaria || 'Maquinaria del Campo',
        fechaEmision: fechaEmisionOT,
        estado: estadoInicialOT,
        superficieTotalHa: superficieTotalSeleccionada,
        tarifaContratistaUsdHa: tarifaContratista,
        costoTotalEstimadoUsd: costoTotalEstimado,
        observaciones: observaciones.trim() || undefined,
        lotes: lotesParaOT,
        insumos: insumosConsolidados,
      });

      setModalNuevaOTOpen(false);
      setContratista('');
      setMaquinaria('');
      setObservaciones('');
      setTituloOT('');
      setEstadoInicialOT('pendiente');
      setLotesDraft([]);
      await cargarDatos();
    } catch (err) {
      console.error('Error al emitir OT:', err);
    }
  };

  const handleIniciarLabor = async (ot: OrdenTrabajo) => {
    try {
      await agricolaService.cambiarEstadoOT(tenantId, ot.id, 'en_curso');
      await cargarDatos();
    } catch (err) {
      console.error('Error al iniciar labor:', err);
    }
  };

  const handleAbrirCierre = (ot: OrdenTrabajo) => {
    setOtSeleccionada(ot);
    setFechaCierre(new Date().toISOString().split('T')[0]);
    setObservacionesAplicador(ot.observacionesAplicador || '');
    setLotesCierre(
      ot.lotes.map((l) => ({
        loteId: l.loteId,
        loteNombre: l.loteNombre || 'Lote',
        superficieTeoricaHa: l.superficieHa,
        superficieRealHa: l.superficieRealHa ?? l.superficieHa,
      }))
    );
    setInsumosCierre(
      (ot.insumos || []).map((ins) => ({
        id: ins.id,
        productoNombre: ins.productoNombre,
        cantidadReal: ins.cantidadRealConsumida ?? ins.cantidadTotalCalculada ?? 0,
        unidad: ins.unidadTotal || (ins.unidad || 'lt/ha').split('/')[0],
      }))
    );
    setModalCierreOpen(true);
  };

  const superficieRealTotalCierre = Number(
    lotesCierre.reduce((acc, l) => acc + (Number(l.superficieRealHa) || 0), 0).toFixed(2)
  );

  const handleConfirmarCierre = async () => {
    if (!otSeleccionada) return;
    try {
      await agricolaService.cerrarLaborOT(tenantId, otSeleccionada.id, {
        superficieRealHa: superficieRealTotalCierre || otSeleccionada.superficieTotalHa,
        fechaCierre,
        observacionesAplicador: observacionesAplicador.trim() || undefined,
        lotesReales: lotesCierre.map((l) => ({ loteId: l.loteId, superficieRealHa: Number(l.superficieRealHa) || 0 })),
        insumosConsumidos: insumosCierre
          .filter((i) => i.cantidadReal > 0 && i.productoNombre.trim())
          .map((i) => ({
            id: i.id,
            productoNombre: i.productoNombre,
            cantidadReal: Number(i.cantidadReal),
          })),
      });
      setModalCierreOpen(false);
      setOtSeleccionada(null);
      setInsumosCierre([]);
      await cargarDatos();
    } catch (err) {
      console.error('Error al cerrar labor:', err);
    }
  };

  const otsFiltradas = ots.filter((ot) => {
    const matchEstado = filtroEstado === 'todas' || ot.estado === filtroEstado;
    const matchCampo =
      filtroCampoId === 'todos' ||
      ot.campoId === filtroCampoId ||
      (campos[0]?.id === filtroCampoId && !ot.campoId);
    return matchEstado && matchCampo;
  });

  if (!tieneAccesoOTs) {
    return (
      <PermisoRestringidoCard
        codigo="FN-2.3 / FN-2.4 / FN-2.5"
        titulo="Órdenes de Trabajo Restringidas"
        descripcion={`Tu rol actual (${rolActivo?.nombre || 'Operativo'}) no tiene habilitados los permisos de prescripción, emisión ni cierre de Órdenes de Trabajo. Solicitá al Administrador activarlos en Configuración → Roles y Permisos.`}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-campo-card p-5 rounded-2xl border border-campo-borde shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          {!puedeVerPrecios && (
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                <Lock className="w-3 h-3" />
                Tarifas Contratista Confidenciales
              </span>
            </div>
          )}
          <h2 className="text-xl font-extrabold text-campo-texto">
            Prescripciones Técnicas y Órdenes de Trabajo (OT)
          </h2>
          <p className="text-xs text-campo-muted">
            Recetas diferenciadas por lote, conversión automática de unidades (cc→lt, grs→kg), requerimientos totales y cierre de labor
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
          <div className="flex items-center gap-1.5 bg-campo-blanco px-3 py-1.5 rounded-xl border border-campo-borde">
            <Building2 className="w-3.5 h-3.5 text-campo-verde" />
            <select
              value={filtroCampoId}
              onChange={(e) => setFiltroCampoId(e.target.value)}
              className="bg-transparent text-xs font-bold text-campo-texto focus:outline-none cursor-pointer"
            >
              <option value="todos">Todos los campos ({campos.length})</option>
              {campos.map((c) => (
                <option key={c.id} value={c.id}>{c.nombre}</option>
              ))}
            </select>
          </div>

          {puedePrescribirOT && (
            <button
              onClick={handleAbrirNuevaOT}
              className="px-4 py-2 text-xs font-bold bg-campo-verde hover:bg-campo-oliva text-white rounded-xl shadow-sm flex items-center gap-2 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva Prescripción / OT</span>
            </button>
          )}
        </div>
      </div>

      {/* Filtros de Estado */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {['todas', 'pendiente', 'en_curso', 'completada'].map((est) => (
          <button
            key={est}
            onClick={() => setFiltroEstado(est)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition-all ${
              filtroEstado === est
                ? 'bg-campo-bosque text-white shadow-xs'
                : 'bg-campo-blanco text-campo-muted hover:text-campo-texto border border-campo-borde'
            }`}
          >
            {est === 'todas' ? 'Todas las Órdenes' : est.replace('_', ' ')}
          </button>
        ))}
      </div>

      {/* Grid de Órdenes de Trabajo */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {otsFiltradas.map((ot) => (
          <div
            key={ot.id}
            className="bg-campo-card border border-campo-borde hover:border-campo-verde rounded-2xl p-5 shadow-sm transition-all flex flex-col justify-between"
          >
            <div>
              {/* Cabecera */}
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-campo-borde">
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono text-xs font-extrabold text-campo-texto">{ot.numeroOt}</span>
                    {ot.campoNombre && (
                      <span className="px-2 py-0.5 rounded bg-campo-arena text-campo-bosque text-[10px] font-bold border border-campo-borde">
                        {ot.campoNombre}
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                        ot.estado === 'completada'
                          ? 'bg-campo-verde/20 text-campo-bosque'
                          : ot.estado === 'en_curso'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-campo-arena text-campo-muted'
                      }`}
                    >
                      {ot.estado.replace('_', ' ')}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-campo-texto mt-1 flex items-center gap-1.5">
                    <Tractor className="w-4 h-4 text-campo-oliva shrink-0" />
                    <span>{ot.titulo || ot.tipoLabor}</span>
                  </h3>
                  <span className="text-[11px] text-campo-muted block mt-0.5">
                    {ot.campanaNombre ? `${ot.campanaNombre} • ` : ''}
                    Fecha: {ot.fechaEmision}
                  </span>
                </div>

                <span className="font-mono text-xs font-bold text-campo-verde bg-campo-verde/10 px-2 py-1 rounded-lg shrink-0">
                  {ot.superficieTotalHa} ha
                </span>
              </div>

              {/* Lotes */}
              <div className="mt-3 space-y-1.5">
                <span className="text-[11px] font-semibold text-campo-muted block">
                  Lotes ({ot.lotes.length}):
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {ot.lotes.map((l, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 text-[11px] font-medium bg-campo-blanco border border-campo-borde rounded-md text-campo-texto flex items-center gap-1"
                    >
                      <span>{l.loteNombre || `Lote ${i + 1}`}</span>
                      <b className="text-campo-oliva font-mono">{l.superficieHa} ha</b>
                    </span>
                  ))}
                </div>
              </div>

              {/* Requerimientos Totales */}
              <div className="mt-3 pt-2.5 border-t border-campo-borde/70 space-y-1">
                <span className="text-[11px] font-semibold text-campo-muted block">
                  Requerimientos Totales:
                </span>
                {ot.insumos.map((ins, i) => (
                  <div key={i} className="flex justify-between items-center text-xs text-campo-texto">
                    <span className="truncate pr-2">{ins.productoNombre}</span>
                    <span className="font-mono font-bold text-campo-oliva shrink-0">
                      {ins.cantidadTotalCalculada} {ins.unidadTotal || ins.unidad.split('/')[0]}
                    </span>
                  </div>
                ))}
              </div>

              {/* Contratista & Costo */}
              <div className="mt-3 pt-2.5 border-t border-campo-borde flex items-center justify-between text-xs">
                <span className="text-campo-muted">Contratista: <strong>{ot.contratista}</strong></span>
                {puedeVerPrecios ? (
                  <div className="text-right">
                    <span className="text-[10px] text-campo-muted block">Costo Estimado</span>
                    <span className="font-mono font-bold text-campo-texto text-xs">
                      ${ot.costoTotalEstimadoUsd?.toLocaleString()} USD
                    </span>
                  </div>
                ) : (
                  <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 flex items-center gap-1">
                    <Lock className="w-3 h-3" />
                    Tarifa Confidencial
                  </span>
                )}
              </div>
            </div>

            {/* Acciones */}
            <div className="mt-4 pt-3 border-t border-campo-borde flex items-center justify-between gap-2">
              {puedeEmitirOT ? (
                <button
                  onClick={() => {
                    setOtSeleccionada(ot);
                    setModalDetalleOpen(true);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-campo-texto hover:bg-campo-arena border border-campo-borde rounded-lg flex items-center gap-1.5 transition-colors"
                  title="Ver y emitir OT formal para el contratista"
                >
                  <Printer className="w-3.5 h-3.5 text-campo-oliva" />
                  <span>Emitir OT</span>
                </button>
              ) : <div />}

              {ot.estado !== 'completada' ? (
                <div className="flex items-center gap-1.5">
                  {ot.estado === 'pendiente' && (puedeEmitirOT || puedeCerrarLabor) && (
                    <button
                      onClick={() => handleIniciarLabor(ot)}
                      className="px-2.5 py-1.5 text-xs font-bold bg-sky-600 hover:bg-sky-700 text-white rounded-lg flex items-center gap-1 transition-colors shadow-xs"
                      title="Marcar esta OT como En Curso"
                    >
                      <Play className="w-3 h-3" />
                      <span>Iniciar</span>
                    </button>
                  )}
                  {puedeCerrarLabor ? (
                    <button
                      onClick={() => handleAbrirCierre(ot)}
                      className="px-3 py-1.5 text-xs font-bold bg-campo-verde hover:bg-campo-oliva text-white rounded-lg flex items-center gap-1.5 transition-colors shadow-xs"
                    >
                      <CheckCircle className="w-3.5 h-3.5" />
                      <span>Cerrar Labor</span>
                    </button>
                  ) : (
                    <span className="text-[11px] text-campo-muted font-mono">
                      {ot.estado === 'en_curso' ? 'En Curso' : 'Pendiente'}
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-xs text-campo-verde font-bold flex items-center gap-1">
                  <FileCheck className="w-4 h-4" />
                  <span>Labor Asentada</span>
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {otsFiltradas.length === 0 && (
        <div className="text-center py-16 bg-campo-card border border-dashed border-campo-borde rounded-2xl">
          <Tractor className="w-10 h-10 text-campo-oliva mx-auto mb-2 opacity-50" />
          <h3 className="text-sm font-bold text-campo-texto">No hay Órdenes de Trabajo emitidas</h3>
          <p className="text-xs text-campo-muted mt-1">
            Creá la primera prescripción técnica con recetas por lote y cálculo automático de requerimientos totales.
          </p>
          {puedePrescribirOT && (
            <button
              onClick={handleAbrirNuevaOT}
              className="mt-3 px-4 py-2 text-xs font-bold bg-campo-verde text-white rounded-xl shadow-sm"
            >
              Nueva Prescripción Técnica
            </button>
          )}
        </div>
      )}

      {/* ====================================================================== */}
      {/* MODAL NUEVA PRESCRIPCIÓN TÉCNICA / ORDEN DE TRABAJO                    */}
      {/* ====================================================================== */}
      {modalNuevaOTOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-campo-card border border-campo-borde rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden max-h-[92vh] flex flex-col animate-in fade-in zoom-in-95 duration-150">
            <div className="p-5 bg-campo-blanco border-b border-campo-borde flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-campo-verde/20 text-campo-bosque flex items-center justify-center">
                  <Tractor className="w-5 h-5 text-campo-oliva" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-campo-texto">
                    Prescripción Técnica de Labores e Insumos
                  </h3>
                  <p className="text-xs text-campo-muted">
                    Confección de receta agronómica por lote, conversión automática y requerimientos totales
                  </p>
                </div>
              </div>
              <button onClick={() => setModalNuevaOTOpen(false)} className="text-campo-muted hover:text-campo-texto">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCrearOT} className="p-5 overflow-y-auto space-y-5 flex-1">
              {/* Fila 1: Campo, Campaña y Fecha */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-campo-texto mb-1">Campo / Establecimiento *</label>
                  <select
                    value={campoOTId}
                    onChange={(e) => {
                      setCampoOTId(e.target.value);
                      setLotesDraft([]);
                    }}
                    className="w-full px-3 py-2 text-xs bg-campo-blanco border border-campo-borde rounded-lg text-campo-texto font-semibold focus:outline-none focus:border-campo-verde"
                  >
                    <option value="todos">Todos los campos</option>
                    {campos.map((c) => (
                      <option key={c.id} value={c.id}>{c.nombre}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-campo-texto mb-1">Campaña *</label>
                  <select
                    value={campanaOTId}
                    onChange={(e) => setCampanaOTId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-campo-blanco border border-campo-borde rounded-lg text-campo-texto font-semibold focus:outline-none focus:border-campo-verde"
                  >
                    {campanas.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre} {c.activa ? '(Vigente)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-campo-texto mb-1">Fecha de Emisión / Aplicación *</label>
                  <input
                    type="date"
                    required
                    value={fechaEmisionOT}
                    onChange={(e) => setFechaEmisionOT(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-campo-blanco border border-campo-borde rounded-lg text-campo-texto font-mono focus:outline-none focus:border-campo-verde"
                  />
                </div>
              </div>

              {/* Fila 2: Título libre, Tipo de Labor y Estado Inicial */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-campo-texto mb-1">
                    Título / Referencia de la OT
                  </label>
                  <input
                    type="text"
                    placeholder="Ej. Fungicida de cebada, Postemergencia maíz..."
                    value={tituloOT}
                    onChange={(e) => setTituloOT(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-campo-blanco border border-campo-borde rounded-lg text-campo-texto focus:outline-none focus:border-campo-verde"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-campo-texto mb-1">Tipo de Labor *</label>
                  <select
                    value={tipoLabor}
                    onChange={(e) => setTipoLabor(e.target.value as TipoLabor)}
                    className="w-full px-3 py-2 text-xs bg-campo-blanco border border-campo-borde rounded-lg text-campo-texto focus:outline-none focus:border-campo-verde"
                  >
                    {tiposLaborDisponibles.map((t) => (
                      <option key={t.id} value={t.codigo || t.nombre}>{t.nombre}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-campo-texto mb-1">Estado Inicial</label>
                  <select
                    value={estadoInicialOT}
                    onChange={(e) => setEstadoInicialOT(e.target.value as 'pendiente' | 'en_curso')}
                    className="w-full px-3 py-2 text-xs bg-campo-blanco border border-campo-borde rounded-lg text-campo-texto font-semibold focus:outline-none focus:border-campo-verde"
                  >
                    <option value="pendiente">Pendiente (Planificada)</option>
                    <option value="en_curso">En Curso (Ejecutándose)</option>
                  </select>
                </div>
              </div>

              {/* Fila 3: Contratista & Maquinaria */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-campo-texto mb-1">Contratista / Aplicador</label>
                  <input
                    type="text"
                    placeholder="Ej. Contratista Don Carlos, Equipo Propio..."
                    value={contratista}
                    onChange={(e) => setContratista(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-campo-blanco border border-campo-borde rounded-lg text-campo-texto focus:outline-none focus:border-campo-verde"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-campo-texto mb-1">Equipo / Maquinaria</label>
                  <input
                    type="text"
                    placeholder="Ej. Pla MAP 3 3250, Fertilizadora..."
                    value={maquinaria}
                    onChange={(e) => setMaquinaria(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-campo-blanco border border-campo-borde rounded-lg text-campo-texto focus:outline-none focus:border-campo-verde"
                  />
                </div>
              </div>

              {/* Selección de Lotes */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-campo-texto">
                    Seleccioná los Lotes de esta OT &bull; Total:{' '}
                    <span className="text-campo-verde font-mono font-bold">{superficieTotalSeleccionada} ha</span>
                  </label>
                  <span className="text-[11px] text-campo-muted">
                    Cada lote puede llevar productos, dosis e indicaciones distintas
                  </span>
                </div>

                {lotesDisponiblesParaCampo.length === 0 ? (
                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
                    No hay lotes cargados para el campo seleccionado. Creá o importá lotes en Catastro primero.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-28 overflow-y-auto p-2 bg-campo-blanco border border-campo-borde rounded-xl">
                    {lotesDisponiblesParaCampo.map((lote) => {
                      const selected = lotesDraft.some((d) => d.loteId === lote.id);
                      if (!tieneAccesoOTs) {
    return (
      <PermisoRestringidoCard
        codigo="FN-2.3 / FN-2.4 / FN-2.5"
        titulo="Órdenes de Trabajo Restringidas"
        descripcion={`Tu rol actual (${rolActivo?.nombre || 'Operativo'}) no tiene habilitados los permisos de prescripción, emisión ni cierre de Órdenes de Trabajo. Solicitá al Administrador activarlos en Configuración → Roles y Permisos.`}
      />
    );
  }

  return (
                        <button
                          type="button"
                          key={lote.id}
                          onClick={() => toggleLoteEnDraft(lote)}
                          className={`p-2 rounded-lg text-left text-xs border transition-all flex items-center justify-between ${
                            selected
                              ? 'bg-campo-verde/15 border-campo-verde text-campo-bosque font-bold'
                              : 'bg-campo-card border-campo-borde text-campo-texto hover:border-campo-oliva'
                          }`}
                        >
                          <span className="truncate">{lote.nombre}</span>
                          <span className="font-mono text-[10px] text-campo-muted ml-1">{lote.superficieHa} ha</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* RECETA INDIVIDUAL POR CADA LOTE SELECCIONADO */}
              {insumosEnStock.length === 0 && lotesDraft.length > 0 && (
                <p className="text-[11px] text-campo-oliva bg-campo-arena/50 border border-campo-borde rounded-lg px-3 py-2">
                  Sin stock cargado en Depósito: podés escribir manualmente el nombre de cada insumo en la receta.
                </p>
              )}

              {lotesDraft.length > 0 && (
                <div className="space-y-4">
                  {lotesDraft.map((bloque, bIdx) => (
                    <div
                      key={bloque.loteId}
                      className="bg-campo-blanco border border-campo-borde rounded-2xl p-4 space-y-3"
                    >
                      {/* Cabecera del Lote con Superficie Editable */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-campo-borde">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-campo-bosque text-white text-[11px] font-bold">
                            {bloque.campoNombre ? `${bloque.campoNombre} • ` : ''}{bloque.loteNombre}
                          </span>
                          <div className="flex items-center gap-1.5 text-xs">
                            <span className="text-campo-muted text-[11px]">Has a aplicar:</span>
                            <input
                              type="number"
                              step="0.1"
                              min="0.1"
                              value={bloque.superficieAplicarHa}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value) || 0;
                                setLotesDraft((prev) =>
                                  prev.map((item, i) => (i === bIdx ? { ...item, superficieAplicarHa: val } : item))
                                );
                              }}
                              className="w-20 px-2 py-1 bg-campo-card border border-campo-borde rounded-lg font-mono font-bold text-xs text-campo-bosque focus:outline-none focus:border-campo-verde"
                            />
                            <span className="text-[10px] text-campo-muted">(catastro: {bloque.superficieCatastralHa} ha)</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {lotesDraft.length > 1 && (
                            <button
                              type="button"
                              onClick={() => copiarRecetaATodos(bIdx)}
                              className="text-[11px] font-semibold text-campo-oliva hover:text-campo-bosque flex items-center gap-1 px-2 py-1 rounded-lg bg-campo-arena/60 hover:bg-campo-arena"
                              title="Copiar estos productos y dosis al resto de lotes seleccionados"
                            >
                              <Copy className="w-3 h-3" />
                              Copiar al resto
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setLotesDraft((prev) =>
                                prev.map((item, i) =>
                                  i === bIdx ? { ...item, insumos: [...item.insumos, crearInsumoVacio()] } : item
                                )
                              );
                            }}
                            className="text-xs font-bold text-campo-verde hover:underline"
                          >
                            + Insumo
                          </button>
                        </div>
                      </div>

                      {/* Filas de Productos del Lote */}
                      <div className="space-y-2">
                        <div className="grid grid-cols-12 gap-2 text-[10px] font-bold uppercase text-campo-muted px-1">
                          <span className="col-span-5">
                            {insumosEnStock.length > 0 ? 'Producto (Stock Depósito)' : 'Producto / Insumo'}
                          </span>
                          <span className="col-span-2">Dosis/ha</span>
                          <span className="col-span-2">Unidad</span>
                          <span className="col-span-2 text-right">Total Producto</span>
                          <span className="col-span-1"></span>
                        </div>
                        {bloque.insumos.map((ins, iIdx) => {
                          const calc = calcularTotalInsumo(ins.dosisHa, ins.unidad, bloque.superficieAplicarHa);
                          if (!tieneAccesoOTs) {
    return (
      <PermisoRestringidoCard
        codigo="FN-2.3 / FN-2.4 / FN-2.5"
        titulo="Órdenes de Trabajo Restringidas"
        descripcion={`Tu rol actual (${rolActivo?.nombre || 'Operativo'}) no tiene habilitados los permisos de prescripción, emisión ni cierre de Órdenes de Trabajo. Solicitá al Administrador activarlos en Configuración → Roles y Permisos.`}
      />
    );
  }

  return (
                            <div key={iIdx} className="grid grid-cols-12 gap-2 items-center text-xs">
                              <div className="col-span-5">
                                {insumosEnStock.length > 0 ? (
                                  <select
                                    value={ins.productoNombre}
                                    onChange={(e) => {
                                      const selectedName = e.target.value;
                                      const found = insumosEnStock.find((s) => s.nombre === selectedName);
                                      setLotesDraft((prev) =>
                                        prev.map((item, bi) => {
                                          if (bi !== bIdx) return item;
                                          const nextIns = item.insumos.map((row, ri) =>
                                            ri === iIdx
                                              ? {
                                                  ...row,
                                                  productoNombre: selectedName,
                                                  unidad: found
                                                    ? found.unidad === 'kg'
                                                      ? 'kg/ha'
                                                      : found.unidad === 'bolsas'
                                                      ? 'bolsas/ha'
                                                      : 'lt/ha'
                                                    : row.unidad,
                                                }
                                              : row
                                          );
                                          return { ...item, insumos: nextIns };
                                        })
                                      );
                                    }}
                                    className="w-full px-2 py-1.5 bg-campo-card border border-campo-borde rounded text-xs text-campo-texto focus:outline-none focus:border-campo-verde"
                                  >
                                    <option value="">Seleccionar insumo en stock...</option>
                                    {insumosEnStock.map((s) => (
                                      <option key={s.id} value={s.nombre}>
                                        {s.nombre} ({s.stockActual} {s.unidad} disp.)
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <input
                                    type="text"
                                    value={ins.productoNombre}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setLotesDraft((prev) =>
                                        prev.map((item, bi) =>
                                          bi === bIdx
                                            ? {
                                                ...item,
                                                insumos: item.insumos.map((row, ri) =>
                                                  ri === iIdx ? { ...row, productoNombre: val } : row
                                                ),
                                              }
                                            : item
                                        )
                                      );
                                    }}
                                    placeholder="Ej. Glifosato 66%, 2,4-D Éster..."
                                    className="w-full px-2 py-1.5 bg-campo-card border border-campo-borde rounded text-xs text-campo-texto focus:outline-none focus:border-campo-verde"
                                  />
                                )}
                              </div>
                              <div className="col-span-2">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={ins.dosisHa || ''}
                                  onChange={(e) => {
                                    const val = parseFloat(e.target.value) || 0;
                                    setLotesDraft((prev) =>
                                      prev.map((item, bi) =>
                                        bi === bIdx
                                          ? {
                                              ...item,
                                              insumos: item.insumos.map((row, ri) =>
                                                ri === iIdx ? { ...row, dosisHa: val } : row
                                              ),
                                            }
                                          : item
                                      )
                                    );
                                  }}
                                  className="w-full px-2 py-1.5 bg-campo-card border border-campo-borde rounded text-xs font-mono text-campo-texto focus:outline-none focus:border-campo-verde"
                                />
                              </div>
                              <div className="col-span-2">
                                <select
                                  value={ins.unidad}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setLotesDraft((prev) =>
                                      prev.map((item, bi) =>
                                        bi === bIdx
                                          ? {
                                              ...item,
                                              insumos: item.insumos.map((row, ri) =>
                                                ri === iIdx ? { ...row, unidad: val } : row
                                              ),
                                            }
                                          : item
                                      )
                                    );
                                  }}
                                  className="w-full px-2 py-1.5 bg-campo-card border border-campo-borde rounded text-xs text-campo-texto focus:outline-none focus:border-campo-verde"
                                >
                                  <option value="lt/ha">lt/ha</option>
                                  <option value="cc/ha">cc/ha</option>
                                  <option value="kg/ha">kg/ha</option>
                                  <option value="grs/ha">grs/ha</option>
                                  <option value="bolsas/ha">bolsas/ha</option>
                                </select>
                              </div>
                              <div className="col-span-2 text-right font-mono font-bold text-campo-oliva">
                                {calc.total} {calc.unidadTotal}
                              </div>
                              <div className="col-span-1 text-center">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setLotesDraft((prev) =>
                                      prev.map((item, bi) =>
                                        bi === bIdx
                                          ? { ...item, insumos: item.insumos.filter((_, ri) => ri !== iIdx) }
                                          : item
                                      )
                                    );
                                  }}
                                  className="text-campo-muted hover:text-campo-error"
                                >
                                  ✕
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Indicaciones técnicas específicas de este lote */}
                      <div>
                        <input
                          type="text"
                          value={bloque.indicacionesTecnicas}
                          onChange={(e) => {
                            const val = e.target.value;
                            setLotesDraft((prev) =>
                              prev.map((item, bi) => (bi === bIdx ? { ...item, indicacionesTecnicas: val } : item))
                            );
                          }}
                          placeholder="Indicaciones técnicas del lote (ej. pastilla cono hueco, caudal 90 l/ha, no pasar por ensayos...)"
                          className="w-full px-2.5 py-1.5 bg-campo-card border border-campo-borde rounded-lg text-[11px] text-campo-texto focus:outline-none focus:border-campo-verde"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* BLOQUE CONSOLIDADO: REQUERIMIENTOS TOTALES */}
              {requerimientosTotalesDraft.length > 0 && (
                <div className="bg-campo-arena/40 border border-campo-borde rounded-2xl p-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-campo-bosque">
                    <PackageCheck className="w-4 h-4 text-campo-verde" />
                    <span>Requerimientos Totales Consolidados ({lotesDraft.length} lote{lotesDraft.length > 1 ? 's' : ''})</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {requerimientosTotalesDraft.map((req, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between bg-campo-card px-3 py-2 rounded-xl border border-campo-borde text-xs"
                      >
                        <span className="font-semibold text-campo-texto">{req.productoNombre}</span>
                        <span className="font-mono font-extrabold text-campo-bosque">
                          {req.total} {req.unidadTotal}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Tarifa Contratista (oculto sin permiso financiero) */}
              {puedeVerPrecios && (
                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-campo-borde">
                  <div>
                    <label className="block text-xs font-semibold text-campo-texto mb-1">
                      Tarifa Contratista (USD/ha)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      value={tarifaContratista}
                      onChange={(e) => setTarifaContratista(parseFloat(e.target.value) || 0)}
                      className="w-full px-3 py-2 text-xs bg-campo-blanco border border-campo-borde rounded-lg text-campo-texto font-mono focus:outline-none focus:border-campo-verde"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-campo-texto mb-1">
                      Costo Total Estimado (USD)
                    </label>
                    <div className="px-3 py-2 text-xs bg-campo-arena/60 border border-campo-borde rounded-lg text-campo-texto font-mono font-bold">
                      ${costoTotalEstimado.toLocaleString()} USD
                    </div>
                  </div>
                </div>
              )}

              {/* Observaciones Generales */}
              <div>
                <label className="block text-xs font-semibold text-campo-texto mb-1">
                  Instrucciones Generales al Aplicador / Maquinista
                </label>
                <textarea
                  rows={2}
                  value={observaciones}
                  onChange={(e) => setObservaciones(e.target.value)}
                  placeholder="Condiciones de viento, orden de carga de caldo, avisos generales..."
                  className="w-full px-3 py-2 text-xs bg-campo-blanco border border-campo-borde rounded-lg text-campo-texto focus:outline-none focus:border-campo-verde resize-none"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-campo-borde">
                <button
                  type="button"
                  onClick={() => setModalNuevaOTOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-campo-muted hover:text-campo-texto rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold bg-campo-verde hover:bg-campo-oliva text-white rounded-lg shadow-sm"
                >
                  Emitir Orden de Trabajo
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================================== */}
      {/* MODAL CIERRE DE LABOR (POR LOTE + OBSERVACIONES DEL APLICADOR)         */}
      {/* ====================================================================== */}
      {modalCierreOpen && otSeleccionada && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-campo-card border border-campo-borde rounded-2xl shadow-xl w-full max-w-lg overflow-hidden max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-150">
            <div className="p-5 bg-campo-blanco border-b border-campo-borde flex items-center justify-between">
              <h3 className="text-sm font-bold text-campo-texto">
                Cierre de Labor a Campo & Rebaja de Insumos
              </h3>
              <button onClick={() => setModalCierreOpen(false)} className="text-campo-muted hover:text-campo-texto">✕</button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto flex-1">
              <div className="bg-campo-arena/40 p-3 rounded-xl border border-campo-borde text-xs space-y-1">
                <p>
                  <strong>OT:</strong> {otSeleccionada.numeroOt} &bull;{' '}
                  <span>{otSeleccionada.titulo || otSeleccionada.tipoLabor}</span>
                </p>
                {otSeleccionada.campoNombre && (
                  <p><strong>Campo:</strong> {otSeleccionada.campoNombre}</p>
                )}
                <p><strong>Contratista:</strong> {otSeleccionada.contratista}</p>
              </div>

              {/* Lote fumigado / has reales por lote */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-campo-texto">
                    Lotes Aplicados / Superficie Real (ha)
                  </label>
                  <span className="text-xs font-mono font-bold text-campo-verde">
                    Total real: {superficieRealTotalCierre} ha
                  </span>
                </div>
                <div className="space-y-1.5 p-2.5 bg-campo-blanco border border-campo-borde rounded-xl">
                  {lotesCierre.map((lc, idx) => (
                    <div key={lc.loteId} className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-campo-texto flex-1 truncate">
                        {lc.loteNombre}{' '}
                        <span className="text-[10px] text-campo-muted font-normal">(plan: {lc.superficieTeoricaHa} ha)</span>
                      </span>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={lc.superficieRealHa}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value) || 0;
                          setLotesCierre((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, superficieRealHa: val } : row))
                          );
                        }}
                        className="w-24 px-2 py-1 text-right font-mono font-bold bg-campo-card border border-campo-borde rounded-lg text-xs text-campo-texto focus:outline-none focus:border-campo-verde"
                      />
                      <span className="text-[11px] font-mono text-campo-muted">ha</span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-campo-texto mb-1">
                  Fecha de Cierre / Finalización
                </label>
                <input
                  type="date"
                  value={fechaCierre}
                  onChange={(e) => setFechaCierre(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-campo-blanco border border-campo-borde rounded-lg text-campo-texto focus:outline-none focus:border-campo-verde"
                />
              </div>

              {insumosCierre.length > 0 && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-campo-texto">
                    Insumos Reales Consumidos (se descontarán del depósito)
                  </label>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto p-2 bg-campo-blanco border border-campo-borde rounded-xl">
                    {insumosCierre.map((ins, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-medium text-campo-texto flex-1">{ins.productoNombre}</span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={ins.cantidadReal}
                          onChange={(e) => {
                            const next = [...insumosCierre];
                            next[idx] = { ...next[idx], cantidadReal: parseFloat(e.target.value) || 0 };
                            setInsumosCierre(next);
                          }}
                          className="w-24 px-2 py-1 text-right font-mono bg-campo-card border border-campo-borde rounded-lg text-xs text-campo-texto focus:outline-none focus:border-campo-verde"
                        />
                        <span className="font-mono text-[11px] text-campo-muted w-12">{ins.unidad}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-campo-texto mb-1">
                  Observaciones del Aplicador / Fumigador
                </label>
                <textarea
                  rows={2}
                  value={observacionesAplicador}
                  onChange={(e) => setObservacionesAplicador(e.target.value)}
                  placeholder="Novedades de ejecución, sectores sin aplicar, clima durante la labor..."
                  className="w-full px-3 py-2 text-xs bg-campo-blanco border border-campo-borde rounded-lg text-campo-texto focus:outline-none focus:border-campo-verde resize-none"
                />
              </div>

              <div className="p-3 bg-campo-verde/10 border border-campo-verde/30 rounded-xl text-xs text-campo-bosque">
                <CheckCircle className="w-4 h-4 text-campo-verde inline mr-1.5" />
                Al confirmar el cierre, los insumos consumidos se descontarán automáticamente del stock del depósito.
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-campo-borde">
                <button
                  onClick={() => setModalCierreOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-campo-muted hover:text-campo-texto rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleConfirmarCierre}
                  className="px-5 py-2 text-xs font-bold bg-campo-verde hover:bg-campo-oliva text-white rounded-lg shadow-sm"
                >
                  Confirmar Cierre de Labor
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================== */}
      {/* MODAL EMISIÓN FORMAL DE OT (FORMATO OFICIAL CON RECETAS POR LOTE)      */}
      {/* ====================================================================== */}
      {modalDetalleOpen && otSeleccionada && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-campo-card border border-campo-borde rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="p-5 bg-campo-bosque text-white flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-mono uppercase bg-white/20 px-2 py-0.5 rounded text-campo-arena font-semibold">
                    Orden de Trabajo &bull; {otSeleccionada.numeroOt}
                  </span>
                  {otSeleccionada.campanaNombre && (
                    <span className="text-[10px] font-mono bg-campo-verde/30 px-2 py-0.5 rounded text-white">
                      {otSeleccionada.campanaNombre}
                    </span>
                  )}
                </div>
                <h3 className="text-base font-bold text-white mt-1">
                  {otSeleccionada.campoNombre || tenant?.nombreFantasia || 'Establecimiento'} —{' '}
                  {otSeleccionada.titulo || otSeleccionada.tipoLabor}
                </h3>
              </div>
              <button onClick={() => setModalDetalleOpen(false)} className="text-campo-arena hover:text-white">✕</button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 text-xs text-campo-texto flex-1 bg-campo-blanco">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-3 border-b border-campo-borde">
                <div>
                  <span className="text-campo-muted block text-[10px] uppercase">Labor</span>
                  <strong className="capitalize">{otSeleccionada.tipoLabor}</strong>
                </div>
                <div>
                  <span className="text-campo-muted block text-[10px] uppercase">Fecha</span>
                  <strong className="font-mono">{otSeleccionada.fechaEmision}</strong>
                </div>
                <div>
                  <span className="text-campo-muted block text-[10px] uppercase">Contratista</span>
                  <strong>{otSeleccionada.contratista}</strong>
                </div>
                <div>
                  <span className="text-campo-muted block text-[10px] uppercase">Superficie Total</span>
                  <strong className="font-mono text-campo-verde">{otSeleccionada.superficieTotalHa} ha</strong>
                </div>
              </div>

              {/* Detalle por Lote (igual a los Excels oficiales) */}
              <div className="space-y-3">
                <h4 className="font-bold text-campo-bosque uppercase text-[11px] tracking-wider flex items-center gap-1.5">
                  <Droplets className="w-3.5 h-3.5 text-campo-verde" />
                  Prescripción por Lote
                </h4>
                {otSeleccionada.lotes.map((l, idx) => {
                  const insumosLote = l.insumos && l.insumos.length > 0 ? l.insumos : otSeleccionada.insumos;
                  if (!tieneAccesoOTs) {
    return (
      <PermisoRestringidoCard
        codigo="FN-2.3 / FN-2.4 / FN-2.5"
        titulo="Órdenes de Trabajo Restringidas"
        descripcion={`Tu rol actual (${rolActivo?.nombre || 'Operativo'}) no tiene habilitados los permisos de prescripción, emisión ni cierre de Órdenes de Trabajo. Solicitá al Administrador activarlos en Configuración → Roles y Permisos.`}
      />
    );
  }

  return (
                    <div key={idx} className="border border-campo-borde rounded-xl overflow-hidden bg-campo-card">
                      <div className="px-3 py-2 bg-campo-arena/50 border-b border-campo-borde flex items-center justify-between">
                        <span className="font-bold text-campo-bosque">
                          {l.campoNombre ? `${l.campoNombre}; ` : ''}{l.loteNombre || `Lote ${idx + 1}`}
                        </span>
                        <span className="font-mono font-bold text-campo-oliva">
                          {l.superficieHa} ha
                          {l.superficieRealHa !== undefined && (
                            <span className="ml-2 text-campo-verde">(real: {l.superficieRealHa} ha)</span>
                          )}
                        </span>
                      </div>
                      <table className="w-full text-left text-xs">
                        <thead className="bg-campo-blanco text-campo-muted text-[10px] uppercase border-b border-campo-borde">
                          <tr>
                            <th className="p-2">Producto</th>
                            <th className="p-2 text-right">Dosis/ha</th>
                            <th className="p-2 text-right">Total Producto</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-campo-borde/60">
                          {insumosLote.map((ins, i) => (
                            <tr key={i}>
                              <td className="p-2 font-medium">{ins.productoNombre}</td>
                              <td className="p-2 text-right font-mono">{ins.dosisHa} {ins.unidad}</td>
                              <td className="p-2 text-right font-mono font-bold text-campo-oliva">
                                {ins.cantidadTotalCalculada} {ins.unidadTotal || ins.unidad.split('/')[0]}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {l.indicacionesTecnicas && (
                        <div className="px-3 py-2 bg-amber-50/70 border-t border-campo-borde text-[11px] text-campo-texto font-medium">
                          <strong>Indicaciones:</strong> {l.indicacionesTecnicas}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* REQUERIMIENTOS TOTALES */}
              <div>
                <h4 className="font-bold text-campo-bosque uppercase text-[11px] tracking-wider mb-2">
                  Requerimientos Totales
                </h4>
                <div className="border border-campo-borde rounded-xl overflow-hidden bg-campo-card">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-campo-arena/60 text-campo-texto font-bold">
                      <tr>
                        <th className="p-2.5">Producto</th>
                        <th className="p-2.5 text-right">Totales</th>
                        <th className="p-2.5 text-right">Unidades</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-campo-borde">
                      {otSeleccionada.insumos.map((ins, i) => (
                        <tr key={i}>
                          <td className="p-2.5 font-semibold">{ins.productoNombre}</td>
                          <td className="p-2.5 text-right font-mono font-extrabold text-campo-bosque">
                            {ins.cantidadTotalCalculada}
                          </td>
                          <td className="p-2.5 text-right font-mono text-campo-muted">
                            {ins.unidadTotal || ins.unidad.split('/')[0]}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {otSeleccionada.observaciones && (
                <div className="p-3 bg-campo-arena/40 border border-campo-borde rounded-xl">
                  <span className="text-campo-muted block font-semibold mb-0.5">Instrucciones Generales:</span>
                  <p>{otSeleccionada.observaciones}</p>
                </div>
              )}

              {/* Bloque para completar por aplicador/fumigador */}
              <div className="p-3 bg-campo-card border border-dashed border-campo-borde rounded-xl space-y-1.5">
                <span className="text-campo-muted block font-semibold text-[11px]">
                  Observaciones (completar por aplicador / fumigador):
                </span>
                <p className="text-xs text-campo-texto min-h-[24px]">
                  {otSeleccionada.observacionesAplicador || '____________________________________________________________'}
                </p>
                <span className="text-[11px] text-campo-muted block pt-1">
                  Lote aplicado / has:{' '}
                  {otSeleccionada.superficieRealHa !== undefined
                    ? `${otSeleccionada.superficieRealHa} ha reales (${otSeleccionada.fechaCierre || ''})`
                    : '________________________________________'}
                </span>
              </div>

              <div className="text-[11px] text-campo-muted border-t border-campo-borde pt-2 flex items-center justify-between">
                <span>Impresión operativa sin precios para el contratista</span>
                {puedeVerPrecios && (
                  <span className="font-mono text-campo-texto">Tarifa Dueño: ${otSeleccionada.costoTotalEstimadoUsd} USD</span>
                )}
              </div>
            </div>

            <div className="p-4 bg-campo-card border-t border-campo-borde flex items-center justify-between">
              <button
                onClick={() => window.print()}
                className="px-4 py-2 text-xs font-semibold bg-campo-blanco border border-campo-borde hover:border-campo-verde text-campo-texto rounded-lg flex items-center gap-2"
              >
                <Printer className="w-4 h-4 text-campo-oliva" />
                <span>Imprimir OT</span>
              </button>
              <button
                onClick={() => setModalDetalleOpen(false)}
                className="px-4 py-2 text-xs font-bold bg-campo-verde text-white rounded-lg shadow-sm"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
