// ==============================================================================
// LANDA360: FN-5.8 - CAPTURA INTELIGENTE DE FACTURAS POR FOTO / PDF CON OCR IA
// Lector QR ARCA RG 5003 + Edge Function Gemini 2.5 Flash Vision + Pantalla Dividida
// + Validación Matemática & Módulo 11 + Prorrateo Percepciones -> Ingreso PPP M4
// ==============================================================================

import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  finanzasService,
  decodificarQrArcaRG5003,
  validarCuitModulo11,
  validarCaeArca,
  prorratearPercepcionesEnRenglones,
} from '../../services/finanzasService';
import { stockService } from '../../services/stockService';
import { agricolaService } from '../../services/agricolaService';
import { ganaderiaService } from '../../services/ganaderiaService';
import {
  TipoComprobanteFiscal,
  MonedaFinanciera,
  CentroCostoTipo,
  RenglonComprobante,
  DatosQrArca,
  RUBROS_GASTO_RURAL,
} from '../../types/finanzas';
import { Lote } from '../../types/agricola';
import { Rodeo } from '../../types/ganaderia';
import {
  Camera,
  Upload,
  QrCode,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Trash2,
  PackageCheck,
  FileCheck2,
  Loader2,
} from 'lucide-react';

interface Props {
  onSaved?: () => void;
}

export const OcrFacturasView: React.FC<Props> = ({ onSaved }) => {
  const { tenant, user } = useAuth();
  const tenantId = tenant?.id || 'default';
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [archivo, setArchivo] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>('');
  const [qrInput, setQrInput] = useState('');
  const [qrDecodificado, setQrDecodificado] = useState<DatosQrArca | null>(null);

  const [procesandoIA, setProcesandoIA] = useState(false);
  const [tiempoOcrMs, setTiempoOcrMs] = useState<number | null>(null);
  const [advertencias, setAdvertencias] = useState<string[]>([]);
  const [infoStatus, setInfoStatus] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const [lotes, setLotes] = useState<Lote[]>([]);
  const [rodeos, setRodeos] = useState<Rodeo[]>([]);
  const [ingresarGalponM4, setIngresarGalponM4] = useState(true);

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
    percepcionesOtros: 0,
    totalOriginal: 0,
    centroCostoTipo: 'galpon_insumos' as CentroCostoTipo,
    centroCostoId: '',
    rubro: RUBROS_GASTO_RURAL[0] as string,
  });

  const [renglones, setRenglones] = useState<RenglonComprobante[]>([]);

  useEffect(() => {
    Promise.all([
      stockService.obtenerTipoCambioEnVivo(tenantId),
      agricolaService.obtenerLotes(tenantId).catch(() => []),
    ]).then(([tc, lts]) => {
      setForm((prev) => ({ ...prev, tcOperacionInmutable: tc.bnaDivisaComprador || tc.oficialBna || 1596 }));
      setLotes(lts);
      setRodeos(ganaderiaService.getRodeos());
    });
  }, [tenantId]);

  /** Intenta leer QR oficial ARCA directo desde la imagen usando BarcodeDetector nativo del navegador */
  const intentarLeerQrEnImagen = async (dataUrl: string): Promise<DatosQrArca | null> => {
    try {
      const BD = (window as any).BarcodeDetector;
      if (!BD) return null;
      const detector = new BD({ formats: ['qr_code'] });
      const img = new Image();
      img.src = dataUrl;
      await new Promise((res, rej) => {
        img.onload = res;
        img.onerror = rej;
      });
      const codes = await detector.detect(img);
      for (const code of codes) {
        const parsed = decodificarQrArcaRG5003(code.rawValue);
        if (parsed) {
          setQrInput(code.rawValue);
          aplicarDatosQr(parsed.datos, parsed.tipoComprobante, parsed.moneda);
          return parsed.datos;
        }
      }
    } catch {}
    return null;
  };

  const aplicarDatosQr = (
    datos: DatosQrArca,
    tipoComprobante: TipoComprobanteFiscal,
    moneda: MonedaFinanciera
  ) => {
    setQrDecodificado(datos);
    setForm((prev) => ({
      ...prev,
      tipoComprobante,
      puntoVenta: String(datos.ptoVta).padStart(4, '0'),
      numeroComprobante: String(datos.nroCmp).padStart(8, '0'),
      fechaEmision: datos.fecha || prev.fechaEmision,
      proveedorCuit: datos.cuit,
      caeNumero: datos.codAut,
      moneda,
      totalOriginal: Number(datos.importe || prev.totalOriginal),
      tcOperacionInmutable:
        moneda === 'USD' && datos.ctz > 1 ? Number(datos.ctz) : prev.tcOperacionInmutable,
    }));
  };

  const handlePegarQr = () => {
    const parsed = decodificarQrArcaRG5003(qrInput);
    if (!parsed) {
      setAdvertencias(['El texto pegado no corresponde a un código QR válido de AFIP/ARCA (RG 5003).']);
      return;
    }
    aplicarDatosQr(parsed.datos, parsed.tipoComprobante, parsed.moneda);
    setAdvertencias([]);
    setInfoStatus(
      `QR ARCA RG 5003 decodificado al instante: CUIT ${parsed.datos.cuit} • Comprobante ${String(parsed.datos.ptoVta).padStart(4, '0')}-${String(parsed.datos.nroCmp).padStart(8, '0')} • CAE ${parsed.datos.codAut}.`
    );
  };

  const handleFileSelected = async (file: File) => {
    setArchivo(file);
    const detectedMime = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
    setMimeType(detectedMime);
    setAdvertencias([]);
    setInfoStatus(null);

    // Usar Object URL (blob:) para que Chrome renderice el PDF dentro del iframe sin bloqueo de data: URL
    if (pdfBlobUrl) URL.revokeObjectURL(pdfBlobUrl);
    if (detectedMime === 'application/pdf') {
      setPdfBlobUrl(URL.createObjectURL(file));
    } else {
      setPdfBlobUrl(null);
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      setPreviewUrl(dataUrl);

      let qrDetected: DatosQrArca | null = qrDecodificado;
      if (detectedMime.startsWith('image/')) {
        const autoQr = await intentarLeerQrEnImagen(dataUrl);
        if (autoQr) qrDetected = autoQr;
      }

      // Invocar Edge Function ocr-factura-ia (Gemini Vision)
      setProcesandoIA(true);
      const res = await finanzasService.procesarFacturaOcrIA(dataUrl, detectedMime, qrDetected);
      setProcesandoIA(false);

      if (res.ok && res.resultado) {
        const r = res.resultado;
        setTiempoOcrMs(r.tiempoMs);
        setAdvertencias(r.advertencias);
        setInfoStatus(
          `Extracción AI Vision completada en ${(r.tiempoMs / 1000).toFixed(2)}s (Confianza ${r.confianzaPct}%). Validá los montos y confirmá en 1 clic.`
        );
        setForm((prev) => ({
          ...prev,
          tipoComprobante: r.tipoComprobante,
          puntoVenta: r.puntoVenta,
          numeroComprobante: r.numeroComprobante,
          fechaEmision: r.fechaEmision,
          fechaVencimiento: r.fechaVencimiento || prev.fechaVencimiento,
          proveedorRazonSocial: r.proveedorRazonSocial,
          proveedorCuit: r.proveedorCuit,
          caeNumero: r.caeNumero || prev.caeNumero,
          moneda: r.moneda,
          netoGravado: r.netoGravado,
          iva21: r.iva21,
          iva105: r.iva105,
          percepcionesOtros: r.percepcionesOtros,
          totalOriginal: r.totalOriginal,
        }));
        setRenglones(r.renglones);
      } else {
        setAdvertencias([
          res.missingKey
            ? 'Falta configurar GEMINI_API_KEY en Supabase Dashboard -> Edge Functions -> Secrets (ver README de ocr-factura-ia). Podés validar con QR ARCA o completar manualmente a la derecha.'
            : res.error || 'Edge Function ocr-factura-ia aún no desplegada. Podés completar o decodificar el QR ARCA en pantalla dividida.',
        ]);
      }
    };
    reader.readAsDataURL(file);
  };

  const agregarRenglon = () => {
    setRenglones((prev) => [
      ...prev,
      {
        id: `rng-${Date.now()}`,
        descripcion: '',
        cantidad: 1,
        unidad: 'lt',
        precioUnitario: 0,
        alicuotaIva: 21,
        subtotal: 0,
        vincularInsumoM4: true,
      },
    ]);
  };

  const sumaFiscal = Number((form.netoGravado + form.iva21 + form.iva105 + form.percepcionesOtros).toFixed(2));
  const cierreMatematicoOk = Math.abs(sumaFiscal - form.totalOriginal) <= 1;
  const cuitOk = form.proveedorCuit ? validarCuitModulo11(form.proveedorCuit) : false;
  const caeOk = form.caeNumero ? validarCaeArca(form.caeNumero) : false;

  const renglonesProrrateados = prorratearPercepcionesEnRenglones(
    renglones,
    form.percepcionesOtros,
    form.moneda,
    form.tcOperacionInmutable
  );

  const handleConfirmarComprobante = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.proveedorRazonSocial.trim() || !form.numeroComprobante.trim()) return;

    // BUG-18: Validación fiscal obligatoria antes de asentar comprobante
    if (form.proveedorCuit.replace(/\D/g, '').length > 0 && !cuitOk) {
      setAdvertencias([
        'El CUIT del proveedor no supera la validación oficial Módulo 11. Corregilo antes de confirmar el comprobante.',
      ]);
      return;
    }

    if (!cierreMatematicoOk) {
      const continuar = window.confirm(
        `Atención: la suma fiscal (${sumaFiscal.toLocaleString('es-AR')}) difiere del TOTAL FACTURA (${form.totalOriginal.toLocaleString('es-AR')}). ¿Deseás confirmar igualmente el comprobante?`
      );
      if (!continuar) return;
    }

    setGuardando(true);

    let storagePath: string | undefined;
    if (archivo) {
      const up = await finanzasService.subirArchivoFacturaStorage(tenantId, archivo);
      storagePath = up.storagePath;
    }

    let centroCostoNombre = 'Galpón de Insumos (M4)';
    if (form.centroCostoTipo === 'lote_agricola') {
      const l = lotes.find((x) => x.id === form.centroCostoId);
      centroCostoNombre = l ? `Lote: ${l.nombre}` : 'Agrícola General';
    } else if (form.centroCostoTipo === 'rodeo_ganadero') {
      const r = rodeos.find((x) => x.id === form.centroCostoId);
      centroCostoNombre = r ? `Rodeo: ${r.nombre}` : 'Ganadería General';
    } else if (form.centroCostoTipo === 'estructura') {
      centroCostoNombre = 'Estructura General';
    }

    const res = await finanzasService.registrarComprobante(tenantId, {
      ...form,
      totalOriginal: form.totalOriginal || sumaFiscal,
      centroCostoNombre,
      estadoPago: 'pendiente',
      montoPagado: 0,
      origenCarga: qrDecodificado ? 'qr_arca' : 'ocr_ia_vision',
      qrArcaRaw: qrInput || undefined,
      archivoStoragePath: storagePath,
      archivoNombre: archivo?.name,
      renglones: renglonesProrrateados,
      ingresadoGalponM4: ingresarGalponM4 && renglonesProrrateados.length > 0,
      usuarioRegistro: user?.nombreCompleto || 'Administración',
    });

    setGuardando(false);
    setInfoStatus(
      `Comprobante ${res.comprobante.puntoVenta}-${res.comprobante.numeroComprobante} asentado en Cuentas por Pagar y Libro IVA.${
        res.insumosIngresadosM4 > 0
          ? ` Además se ingresaron ${res.insumosIngresadosM4} insumo(s) al Galpón M4 con recálculo automático de PPP.`
          : ''
      }`
    );
    onSaved?.();
  };

  return (
    <div className="space-y-5">
      {/* Barra superior de captura rápida + QR ARCA RG 5003 */}
      <div className="bg-white p-4 rounded-2xl border border-[#DDDCD1] shadow-sm grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        <div className="lg:col-span-6 flex flex-wrap items-center gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFileSelected(f);
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2.5 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white text-xs font-bold flex items-center gap-2 shadow-sm"
          >
            <Camera className="w-4 h-4 text-[#83A653]" />
            Tomar Foto / Subir Factura (PDF o JPG)
          </button>
          <span className="text-[11px] text-[#74796D]">
            Motor: <strong>Gemini 3.0 Flash Vision</strong> + Storage privado
          </span>
        </div>

        {/* Decodificador directo QR ARCA RG 5003 */}
        <div className="lg:col-span-6 flex items-center gap-2">
          <div className="relative flex-1">
            <QrCode className="w-4 h-4 text-[#83A653] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              placeholder="Pegar URL del QR oficial ARCA (afip.gob.ar/fe/qr/?p=...)"
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] text-xs font-mono"
            />
          </div>
          <button
            type="button"
            onClick={handlePegarQr}
            className="px-3.5 py-2 rounded-xl bg-[#83A653] hover:bg-[#38845A] text-white text-xs font-bold whitespace-nowrap"
          >
            Leer QR ARCA
          </button>
        </div>
      </div>

      {/* Alertas / Feedback */}
      {infoStatus && (
        <div className="p-3.5 rounded-2xl bg-[#38845A]/15 border border-[#38845A]/30 text-xs text-[#24382C] font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#38845A] shrink-0" />
          <span>{infoStatus}</span>
        </div>
      )}
      {advertencias.length > 0 && (
        <div className="p-3.5 rounded-2xl bg-[#D9A441]/15 border border-[#D9A441]/40 text-xs text-[#24382C] space-y-1">
          {advertencias.map((a, i) => (
            <div key={i} className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-[#9A6F1F] shrink-0 mt-0.5" />
              <span>{a}</span>
            </div>
          ))}
        </div>
      )}

      {/* PANTALLA DIVIDIDA (Imagen / PDF a la izquierda — Validación Fiscal & Renglones a la derecha) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* PANEL IZQUIERDO: VISOR DE DOCUMENTO */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#DDDCD1] shadow-sm p-4 flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-[#E9E5D9] mb-3">
            <span className="text-xs font-black text-[#24382C]">Comprobante Original</span>
            {tiempoOcrMs && (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#83A653]/15 text-[#38845A] font-bold">
                AI Vision {(tiempoOcrMs / 1000).toFixed(2)}s
              </span>
            )}
          </div>

          {procesandoIA ? (
            <div className="flex-1 min-h-[380px] flex flex-col items-center justify-center gap-3 text-center">
              <Loader2 className="w-10 h-10 text-[#83A653] animate-spin" />
              <p className="text-sm font-black text-[#24382C]">Analizando comprobante con Gemini Vision...</p>
              <p className="text-xs text-[#74796D]">Extrayendo CUIT, CAE, IVA 21%/10.5%, percepciones y renglones.</p>
            </div>
          ) : previewUrl ? (
            <div className="flex-1 min-h-[380px] bg-[#F7F7F2] rounded-xl border border-[#E9E5D9] overflow-hidden flex flex-col">
              {mimeType === 'application/pdf' ? (
                <>
                  <iframe
                    src={`${pdfBlobUrl || previewUrl}#toolbar=1&navpanes=0`}
                    title="PDF Factura"
                    className="w-full h-[520px] border-0"
                  />
                  {pdfBlobUrl && (
                    <a
                      href={pdfBlobUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-center py-2 text-[11px] font-bold text-[#38845A] hover:underline bg-white border-t border-[#E9E5D9]"
                    >
                      Abrir PDF en pestaña completa ({archivo?.name})
                    </a>
                  )}
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center p-2">
                  <img src={previewUrl} alt="Factura escaneada" className="max-h-[520px] w-auto object-contain" />
                </div>
              )}
            </div>
          ) : (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 min-h-[380px] rounded-2xl border-2 border-dashed border-[#DDDCD1] hover:border-[#83A653] bg-[#F7F7F2] cursor-pointer flex flex-col items-center justify-center p-6 text-center space-y-3 transition-colors"
            >
              <Upload className="w-10 h-10 text-[#83A653]" />
              <h4 className="text-sm font-bold text-[#24382C]">Arrastrá o tocá para subir tu factura</h4>
              <p className="text-xs text-[#74796D] max-w-xs">
                Soporta fotos de celular (JPG/PNG) y PDFs electrónicos de ARCA. Se almacena en tu bucket privado de Supabase.
              </p>
            </div>
          )}
        </div>

        {/* PANEL DERECHO: VALIDACIÓN FISCAL CRUZADA Y CONFIRMACIÓN */}
        <form
          onSubmit={handleConfirmarComprobante}
          className="lg:col-span-7 bg-white rounded-2xl border border-[#DDDCD1] shadow-sm p-5 space-y-4 text-xs"
        >
          {/* Badges de Validación Fiscal Automática */}
          <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-[#E9E5D9]">
            <span className="text-sm font-black text-[#24382C] mr-auto flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#83A653]" />
              Validación Rápida (Confirmación en 1 Clic)
            </span>
            <span
              className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                cuitOk ? 'bg-[#38845A]/15 text-[#38845A]' : 'bg-[#E9E5D9] text-[#74796D]'
              }`}
            >
              CUIT Mód.11: {cuitOk ? 'VÁLIDO' : 'PEND.'}
            </span>
            <span
              className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                caeOk ? 'bg-[#38845A]/15 text-[#38845A]' : 'bg-[#E9E5D9] text-[#74796D]'
              }`}
            >
              CAE 14d: {caeOk ? 'OK' : 'S/D'}
            </span>
            <span
              className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                cierreMatematicoOk
                  ? 'bg-[#38845A]/15 text-[#38845A]'
                  : 'bg-[#C65B50]/15 text-[#C65B50]'
              }`}
            >
              Cruce Matemático: {cierreMatematicoOk ? 'EXACTO' : 'REVISAR'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="col-span-2">
              <label className="block font-bold text-[#24382C] mb-1">Proveedor (Razón Social) *</label>
              <input
                required
                value={form.proveedorRazonSocial}
                onChange={(e) => setForm({ ...form, proveedorRazonSocial: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-semibold"
              />
            </div>
            <div>
              <label className="block font-bold text-[#24382C] mb-1">CUIT *</label>
              <input
                required
                value={form.proveedorCuit}
                onChange={(e) => setForm({ ...form, proveedorCuit: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-[#24382C] mb-1">CAE (14 dígitos)</label>
              <input
                value={form.caeNumero}
                onChange={(e) => setForm({ ...form, caeNumero: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
            <div>
              <label className="block font-bold text-[#24382C] mb-1">Tipo</label>
              <select
                value={form.tipoComprobante}
                onChange={(e) => setForm({ ...form, tipoComprobante: e.target.value as TipoComprobanteFiscal })}
                className="w-full px-2 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
              >
                <option value="Factura A">Factura A</option>
                <option value="Factura B">Factura B</option>
                <option value="Factura C">Factura C</option>
                <option value="Nota de Crédito">NC</option>
                <option value="Nota de Débito">ND</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-[#24382C] mb-1">Pto. Vta</label>
              <input
                value={form.puntoVenta}
                onChange={(e) => setForm({ ...form, puntoVenta: e.target.value })}
                className="w-full px-2 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-[#24382C] mb-1">Número *</label>
              <input
                required
                value={form.numeroComprobante}
                onChange={(e) => setForm({ ...form, numeroComprobante: e.target.value })}
                className="w-full px-2 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-[#24382C] mb-1">Fecha</label>
              <input
                type="date"
                value={form.fechaEmision}
                onChange={(e) => setForm({ ...form, fechaEmision: e.target.value })}
                className="w-full px-2 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
              />
            </div>
            <div>
              <label className="block font-bold text-[#24382C] mb-1">Moneda</label>
              <select
                value={form.moneda}
                onChange={(e) => setForm({ ...form, moneda: e.target.value as MonedaFinanciera })}
                className="w-full px-2 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-bold"
              >
                <option value="ARS">ARS</option>
                <option value="USD">USD</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-[#24382C] mb-1">TC Oficial</label>
              <input
                type="number"
                step="0.1"
                value={form.tcOperacionInmutable}
                onChange={(e) => setForm({ ...form, tcOperacionInmutable: parseFloat(e.target.value) || 1596 })}
                className="w-full px-2 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono font-bold"
              />
            </div>
          </div>

          {/* Desglose Fiscal */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 bg-[#F7F7F2] p-3 rounded-xl border border-[#E9E5D9]">
            <div>
              <label className="block text-[10px] font-bold text-[#74796D] mb-1">Neto Gravado</label>
              <input
                type="number"
                step="0.01"
                value={form.netoGravado}
                onChange={(e) => setForm({ ...form, netoGravado: parseFloat(e.target.value) || 0 })}
                className="w-full px-2 py-1.5 rounded-lg border border-[#DDDCD1] bg-white font-mono"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-[#74796D] mb-1">IVA 21%</label>
              <input
                type="number"
                step="0.01"
                value={form.iva21}
                onChange={(e) => setForm({ ...form, iva21: parseFloat(e.target.value) || 0 })}
                className="w-full px-2 py-1.5 rounded-lg border border-[#DDDCD1] bg-white font-mono"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-[#74796D] mb-1">IVA 10.5%</label>
              <input
                type="number"
                step="0.01"
                value={form.iva105}
                onChange={(e) => setForm({ ...form, iva105: parseFloat(e.target.value) || 0 })}
                className="w-full px-2 py-1.5 rounded-lg border border-[#DDDCD1] bg-white font-mono"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-[#74796D] mb-1">Percepciones</label>
              <input
                type="number"
                step="0.01"
                value={form.percepcionesOtros}
                onChange={(e) => setForm({ ...form, percepcionesOtros: parseFloat(e.target.value) || 0 })}
                className="w-full px-2 py-1.5 rounded-lg border border-[#DDDCD1] bg-white font-mono"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-[#24382C] mb-1">TOTAL FACTURA</label>
              <input
                type="number"
                step="0.01"
                value={form.totalOriginal}
                onChange={(e) => setForm({ ...form, totalOriginal: parseFloat(e.target.value) || 0 })}
                className="w-full px-2 py-1.5 rounded-lg border-2 border-[#83A653] bg-white font-mono font-black text-[#24382C]"
              />
            </div>
          </div>

          {/* Renglones de Insumos con Prorrateo de Percepciones -> M4 PPP */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-bold text-[#24382C] flex items-center gap-1.5">
                <PackageCheck className="w-4 h-4 text-[#83A653]" />
                Renglones Detectados (Prorrateo de Percepciones → PPP Galpón M4)
              </label>
              <button
                type="button"
                onClick={agregarRenglon}
                className="px-2.5 py-1 rounded-lg bg-[#F7F7F2] hover:bg-[#E9E5D9] border border-[#DDDCD1] font-bold text-[11px] flex items-center gap-1"
              >
                <Plus className="w-3 h-3" /> Renglón
              </button>
            </div>

            {renglonesProrrateados.length > 0 && (
              <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                {renglonesProrrateados.map((r, idx) => (
                  <div
                    key={r.id}
                    className="grid grid-cols-12 gap-1.5 items-center bg-[#F7F7F2] p-2 rounded-xl border border-[#E9E5D9]"
                  >
                    <input
                      value={r.descripcion}
                      onChange={(e) => {
                        const copy = [...renglones];
                        copy[idx].descripcion = e.target.value;
                        setRenglones(copy);
                      }}
                      placeholder="Insumo / producto"
                      className="col-span-4 px-2 py-1 rounded bg-white border border-[#DDDCD1]"
                    />
                    <input
                      type="number"
                      value={r.cantidad}
                      onChange={(e) => {
                        const copy = [...renglones];
                        copy[idx].cantidad = parseFloat(e.target.value) || 0;
                        copy[idx].subtotal = Number((copy[idx].cantidad * copy[idx].precioUnitario).toFixed(2));
                        setRenglones(copy);
                      }}
                      className="col-span-2 px-2 py-1 rounded bg-white border border-[#DDDCD1] font-mono text-right"
                    />
                    <input
                      value={r.unidad}
                      onChange={(e) => {
                        const copy = [...renglones];
                        copy[idx].unidad = e.target.value;
                        setRenglones(copy);
                      }}
                      className="col-span-1 px-1.5 py-1 rounded bg-white border border-[#DDDCD1] font-mono text-center"
                    />
                    <input
                      type="number"
                      step="0.01"
                      value={r.precioUnitario}
                      onChange={(e) => {
                        const copy = [...renglones];
                        copy[idx].precioUnitario = parseFloat(e.target.value) || 0;
                        copy[idx].subtotal = Number((copy[idx].cantidad * copy[idx].precioUnitario).toFixed(2));
                        setRenglones(copy);
                      }}
                      className="col-span-2 px-2 py-1 rounded bg-white border border-[#DDDCD1] font-mono text-right"
                    />
                    <div className="col-span-2 text-right font-mono text-[10px] text-[#38845A] font-bold">
                      PPP: ${(r.costoConPercepcionProrrateadaUsd || 0).toFixed(2)}
                    </div>
                    <button
                      type="button"
                      onClick={() => setRenglones((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 p-1 text-[#C65B50] hover:bg-[#C65B50]/10 rounded flex justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <label className="flex items-center gap-2 p-2.5 rounded-xl bg-[#83A653]/10 border border-[#83A653]/30 cursor-pointer">
              <input
                type="checkbox"
                checked={ingresarGalponM4}
                onChange={(e) => setIngresarGalponM4(e.target.checked)}
                className="accent-[#24382C]"
              />
              <span className="font-bold text-[#24382C]">
                Ingresar automáticamente estos renglones al Galpón M4 y recalcular Precio Promedio Ponderado (PPP)
              </span>
            </label>
          </div>

          {/* Imputación de Destino */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-bold text-[#24382C] mb-1">Centro de Costo</label>
              <select
                value={form.centroCostoTipo}
                onChange={(e) => setForm({ ...form, centroCostoTipo: e.target.value as CentroCostoTipo, centroCostoId: '' })}
                className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
              >
                <option value="galpon_insumos">Galpón de Insumos (M4)</option>
                <option value="lote_agricola">Lote Agrícola (M2)</option>
                <option value="rodeo_ganadero">Rodeo Ganadero (M3)</option>
                <option value="maquinaria">Maquinaria</option>
                <option value="estructura">Estructura Indirecta</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-[#24382C] mb-1">
                {form.centroCostoTipo === 'lote_agricola'
                  ? 'Lote Específico (M2)'
                  : form.centroCostoTipo === 'rodeo_ganadero'
                    ? 'Rodeo Específico (M3)'
                    : 'Destino / Imputación'}
              </label>
              {form.centroCostoTipo === 'lote_agricola' ? (
                <select
                  value={form.centroCostoId}
                  onChange={(e) => setForm({ ...form, centroCostoId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                >
                  <option value="">Agrícola General</option>
                  {lotes.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.nombre} ({l.superficieHa} ha)
                    </option>
                  ))}
                </select>
              ) : form.centroCostoTipo === 'rodeo_ganadero' ? (
                <select
                  value={form.centroCostoId}
                  onChange={(e) => setForm({ ...form, centroCostoId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]"
                >
                  <option value="">Seleccionar rodeo...</option>
                  {rodeos.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.nombre}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2]/60 text-[#74796D] truncate">
                  {form.centroCostoTipo === 'galpon_insumos'
                    ? 'Stock de Galpón (M4)'
                    : form.centroCostoTipo === 'maquinaria'
                      ? 'Parque de Maquinaria'
                      : 'Estructura General'}
                </div>
              )}
            </div>
            <div>
              <label className="block font-bold text-[#24382C] mb-1">Rubro Contable</label>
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

          <button
            type="submit"
            disabled={guardando}
            className="w-full py-3 rounded-xl bg-[#24382C] hover:bg-[#38845A] disabled:opacity-50 text-white font-black text-xs flex items-center justify-center gap-2 shadow-md transition-colors"
          >
            <FileCheck2 className="w-4 h-4 text-[#83A653]" />
            {guardando ? 'Registrando comprobante...' : 'Confirmar Factura → Cuentas por Pagar + Libro IVA + Galpón M4'}
          </button>
        </form>
      </div>
    </div>
  );
};
