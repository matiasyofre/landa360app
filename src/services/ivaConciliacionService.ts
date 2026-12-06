// ==============================================================================
// LANDA360: SERVICIO DE IMPORTACIÓN AFIP/ARCA Y CONCILIACIÓN DE IVA (M5)
// Soporta archivos reales de Portal IVA (.csv) y Mis Comprobantes (.xlsx)
// ==============================================================================

import JSZip from 'jszip';
import {
  ComprobanteAfipImportado,
  ComprobanteFinanciero,
  ResultadoConciliacionCompra,
  ResumenPosicionIva,
  TipoComprobanteFiscal,
  TipoLibroAfip,
} from '../types/finanzas';
import { formatearCuit } from './finanzasService';

const NC_AFIP_CODES = new Set(['3', '8', '13', '53', '203', '208', '213']);

function storageKey(tenantId: string, libro: TipoLibroAfip): string {
  return `landa360_m5_afip_${libro}_${tenantId || 'default'}`;
}

function normalizeHeader(h: string): string {
  return h
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function parseArNumber(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (raw === null || raw === undefined) return 0;
  const s = String(raw).trim().replace(/\$/g, '').replace(/\s/g, '');
  if (!s) return 0;
  // Si tiene coma y punto, el último separador define decimales
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  let cleaned = s;
  if (lastComma > lastDot) {
    cleaned = s.replace(/\./g, '').replace(',', '.');
  } else if (lastDot > lastComma && lastComma !== -1) {
    cleaned = s.replace(/,/g, '');
  } else if (lastComma !== -1) {
    cleaned = s.replace(',', '.');
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function parseFechaToIso(raw: unknown): string {
  if (raw === null || raw === undefined) return new Date().toISOString().split('T')[0];
  if (typeof raw === 'number' && raw > 25000 && raw < 80000) {
    // Número serial de fecha Excel (base 1899-12-30)
    const utcMs = Math.round((raw - 25569) * 86400 * 1000);
    return new Date(utcMs).toISOString().split('T')[0];
  }
  const s = String(raw).trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) {
    const [, dd, mm, yyyy] = dmy;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  return s.slice(0, 10);
}

function padLeft(v: unknown, len: number): string {
  const digits = String(v ?? '').replace(/\D/g, '');
  return digits ? digits.padStart(len, '0') : '0'.repeat(len);
}

function stripLeadingZeros(v: string): string {
  const d = String(v || '').replace(/\D/g, '').replace(/^0+/, '');
  return d || '0';
}

export function claveConciliacionComprobante(cuit: string, ptoVta: string, nro: string): string {
  const c = String(cuit || '').replace(/\D/g, '');
  return `${c}|${stripLeadingZeros(ptoVta)}|${stripLeadingZeros(nro)}`;
}

function isNotaCredito(tipoCodigo: string, tipoDesc: string): boolean {
  const code = String(tipoCodigo || '').trim();
  if (NC_AFIP_CODES.has(code)) return true;
  const norm = normalizeHeader(tipoDesc);
  return norm.includes('nota de credito') || norm.includes('credito');
}

function mapCodigoTipoDescripcion(code: string): string {
  const map: Record<string, string> = {
    '1': '1 - Factura A',
    '2': '2 - Nota de Débito A',
    '3': '3 - Nota de Crédito A',
    '6': '6 - Factura B',
    '7': '7 - Nota de Débito B',
    '8': '8 - Nota de Crédito B',
    '11': '11 - Factura C',
    '12': '12 - Nota de Débito C',
    '13': '13 - Nota de Crédito C',
    '51': '51 - Factura M',
    '53': '53 - Nota de Crédito M',
    '183': '183 - Liquidación Sector Pecuario',
    '186': '186 - Liquidación de Compra Directa A - Sector Pecuario',
    '190': '190 - Liquidación de Venta Directa A - Sector Pecuario',
  };
  return map[code] || `Comprobante Tipo ${code}`;
}

export function mapAfipATipoComprobanteApp(tipoCodigo: string, tipoDesc: string): TipoComprobanteFiscal {
  const norm = normalizeHeader(tipoDesc);
  if (isNotaCredito(tipoCodigo, tipoDesc)) return 'Nota de Crédito';
  if (norm.includes('debito') || tipoCodigo === '2' || tipoCodigo === '7' || tipoCodigo === '12') {
    return 'Nota de Débito';
  }
  if (norm.includes('liquidacion') || ['183', '186', '190'].includes(tipoCodigo)) {
    return 'Liquidación Granos';
  }
  if (tipoCodigo === '6' || norm.includes('factura b')) return 'Factura B';
  if (tipoCodigo === '11' || norm.includes('factura c')) return 'Factura C';
  return 'Factura A';
}

function inferirDesgloseIva(netoGravado: number, ivaTotal: number): {
  iva105: number;
  iva21: number;
  iva27: number;
  alicuotaInferida: boolean;
} {
  const iva = Number(Math.abs(ivaTotal).toFixed(2));
  if (iva <= 0) {
    return { iva105: 0, iva21: 0, iva27: 0, alicuotaInferida: false };
  }
  if (netoGravado > 0) {
    const ratio = iva / Math.abs(netoGravado);
    if (ratio < 0.145) {
      return { iva105: iva, iva21: 0, iva27: 0, alicuotaInferida: true };
    }
    if (ratio <= 0.24) {
      return { iva105: 0, iva21: iva, iva27: 0, alicuotaInferida: true };
    }
    return { iva105: 0, iva21: 0, iva27: iva, alicuotaInferida: true };
  }
  return { iva105: 0, iva21: iva, iva27: 0, alicuotaInferida: true };
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function colLettersToIndex(colRef: string): number {
  const letters = colRef.replace(/[0-9]/g, '').toUpperCase();
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

/**
 * Parsea un CSV oficial de AFIP Portal IVA / Libro IVA Digital (Compras o Ventas)
 */
export function parsearCsvAfip(
  buffer: ArrayBuffer,
  fileName: string,
  tenantId: string,
  libroForzado?: TipoLibroAfip
): { libroDetectado: TipoLibroAfip; registros: ComprobanteAfipImportado[] } {
  let text = new TextDecoder('utf-8').decode(buffer);
  if (text.includes('\uFFFD')) {
    text = new TextDecoder('windows-1252').decode(buffer);
  }
  text = text.replace(/^\uFEFF/, '');

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new Error('El archivo CSV no contiene registros válidos.');
  }

  const delimiter = lines[0].includes(';') ? ';' : ',';
  const rawHeaders = splitCsvLine(lines[0], delimiter);
  const headers = rawHeaders.map(normalizeHeader);

  const idxOf = (...patterns: string[]): number => {
    for (const pat of patterns) {
      const i = headers.findIndex((h) => h === pat || h.includes(pat));
      if (i >= 0) return i;
    }
    return -1;
  };

  const hasComprador = headers.some((h) => h.includes('comprador'));
  const hasVendedor = headers.some((h) => h.includes('vendedor'));
  const libroDetectado: TipoLibroAfip =
    libroForzado ||
    (hasComprador && !hasVendedor
      ? 'ventas'
      : hasVendedor && !hasComprador
      ? 'compras'
      : normalizeHeader(fileName).includes('venta')
      ? 'ventas'
      : 'compras');

  const iFecha = idxOf('fecha de emision', 'fecha');
  const iTipo = idxOf('tipo de comprobante', 'tipo');
  const iPtoVta = idxOf('punto de venta');
  const iNro = idxOf('numero de comprobante', 'numero desde');
  const iCuit = idxOf('nro. doc. vendedor', 'nro. doc. comprador', 'nro. doc');
  const iRazon = idxOf('denominacion vendedor', 'denominacion comprador', 'denominacion');
  const iVenc = idxOf('fecha de vencimiento');
  const iTotal = idxOf('importe total', 'total');
  const iMoneda = idxOf('moneda original', 'moneda');
  const iTc = idxOf('tipo de cambio', 'tipo cambio');
  const iNoGrav = idxOf('importe no gravado', 'no gravado');
  const iExento = idxOf('importe exento', 'exento');
  const iIva25 = idxOf('importe iva 2,5%', 'importe iva 2.5%');
  const iIva5 = idxOf('importe iva 5%');
  const iIva105 = idxOf('importe iva 10,5%', 'importe iva 10.5%');
  const iIva21 = idxOf('importe iva 21%');
  const iIva27 = idxOf('importe iva 27%');
  const iNetoTotal = idxOf('total neto gravado', 'neto gravado');
  const iIvaTotal = idxOf('total iva', 'credito fiscal computable');
  const iPercNac = idxOf('otros imp. nac');
  const iPercIibb = idxOf('ingresos brutos');
  const iPercMun = idxOf('impuestos municipales');
  const iPercIva = idxOf('percepciones o pagos a cuenta de iva');
  const iImpInt = idxOf('impuestos internos');
  const iOtrosTrib = idxOf('otros tributos');

  const now = new Date().toISOString();
  const registros: ComprobanteAfipImportado[] = [];

  for (let r = 1; r < lines.length; r++) {
    const cols = splitCsvLine(lines[r], delimiter);
    if (cols.length < 6) continue;

    const fechaEmision = parseFechaToIso(cols[iFecha]);
    if (!fechaEmision || !/^\d{4}-\d{2}-\d{2}$/.test(fechaEmision)) continue;

    const tipoRaw = String(cols[iTipo] ?? '').trim();
    const tipoCodigo = tipoRaw.split('-')[0].trim();
    const tipoDescripcion = tipoRaw.includes('-') ? tipoRaw : mapCodigoTipoDescripcion(tipoCodigo);
    const esNC = isNotaCredito(tipoCodigo, tipoDescripcion);

    const ptoVta = padLeft(cols[iPtoVta], 4);
    const nro = padLeft(cols[iNro], 8);
    const cuit = formatearCuit(String(cols[iCuit] ?? ''));
    const razon = String(cols[iRazon] ?? '').trim() || 'Sin denominación';
    const fechaVenc = iVenc >= 0 ? parseFechaToIso(cols[iVenc]) : '';

    const iva105Raw = iIva105 >= 0 ? parseArNumber(cols[iIva105]) : 0;
    const iva21Raw = iIva21 >= 0 ? parseArNumber(cols[iIva21]) : 0;
    const iva27Raw = iIva27 >= 0 ? parseArNumber(cols[iIva27]) : 0;
    const ivaOtrosRaw =
      (iIva25 >= 0 ? parseArNumber(cols[iIva25]) : 0) +
      (iIva5 >= 0 ? parseArNumber(cols[iIva5]) : 0);
    const ivaTotalColRaw = iIvaTotal >= 0 ? parseArNumber(cols[iIvaTotal]) : 0;
    const totalRaw = iTotal >= 0 ? parseArNumber(cols[iTotal]) : 0;

    // Si algún importe ya viene negativo en el archivo, garantizar flag esNotaCredito
    const esNCFinal = esNC || ivaTotalColRaw < 0 || totalRaw < 0;

    const iva105 = Math.abs(iva105Raw);
    const iva21 = Math.abs(iva21Raw);
    const iva27 = Math.abs(iva27Raw);
    const ivaOtros = Math.abs(ivaOtrosRaw);

    const sumaAlicuotas = Number((iva105 + iva21 + iva27 + ivaOtros).toFixed(2));
    const ivaTotal = sumaAlicuotas > 0 ? sumaAlicuotas : Math.abs(ivaTotalColRaw);

    const percepcionesOtros = Math.abs(
      Number(
        (
          (iPercNac >= 0 ? parseArNumber(cols[iPercNac]) : 0) +
          (iPercIibb >= 0 ? parseArNumber(cols[iPercIibb]) : 0) +
          (iPercMun >= 0 ? parseArNumber(cols[iPercMun]) : 0) +
          (iPercIva >= 0 ? parseArNumber(cols[iPercIva]) : 0) +
          (iImpInt >= 0 ? parseArNumber(cols[iImpInt]) : 0) +
          (iOtrosTrib >= 0 ? parseArNumber(cols[iOtrosTrib]) : 0)
        ).toFixed(2)
      )
    );

    const netoGravado = Math.abs(iNetoTotal >= 0 ? parseArNumber(cols[iNetoTotal]) : 0);
    const noGravado = Math.abs(iNoGrav >= 0 ? parseArNumber(cols[iNoGrav]) : 0);
    const exento = Math.abs(iExento >= 0 ? parseArNumber(cols[iExento]) : 0);
    const importeTotal =
      iTotal >= 0
        ? Math.abs(totalRaw)
        : Number((netoGravado + noGravado + exento + ivaTotal + percepcionesOtros).toFixed(2));
    const monedaOriginal = (iMoneda >= 0 ? String(cols[iMoneda] ?? '').trim() : 'PES') || 'PES';
    const tipoCambio = iTc >= 0 ? parseArNumber(cols[iTc]) || 1 : 1;

    registros.push({
      id: `${libroDetectado}_${claveConciliacionComprobante(cuit, ptoVta, nro)}_${tipoCodigo}_${fechaEmision}`,
      tenantId,
      libro: libroDetectado,
      periodo: fechaEmision.slice(0, 7),
      fechaEmision,
      fechaVencimiento: fechaVenc && /^\d{4}-\d{2}-\d{2}$/.test(fechaVenc) ? fechaVenc : undefined,
      tipoCodigo,
      tipoDescripcion,
      esNotaCredito: esNCFinal,
      puntoVenta: ptoVta,
      numeroComprobante: nro,
      cuitContraparte: cuit,
      razonSocialContraparte: razon,
      monedaOriginal,
      tipoCambio,
      netoGravado,
      noGravado,
      exento,
      iva105,
      iva21,
      iva27,
      ivaOtros,
      ivaTotal,
      percepcionesOtros,
      importeTotal,
      formatoOrigen: 'csv_portal_iva',
      archivoOrigen: fileName,
      alicuotaInferida: false,
      importadoEn: now,
    });
  }

  return { libroDetectado, registros };
}

/**
 * Parsea un XLSX oficial de AFIP "Mis Comprobantes" (Compras o Ventas) usando JSZip + DOMParser
 */
export async function parsearXlsxAfip(
  buffer: ArrayBuffer,
  fileName: string,
  tenantId: string,
  libroForzado?: TipoLibroAfip
): Promise<{ libroDetectado: TipoLibroAfip; registros: ComprobanteAfipImportado[] }> {
  const zip = await JSZip.loadAsync(buffer);
  const parser = new DOMParser();

  // 1. Leer sharedStrings.xml si existe
  const sharedStrings: string[] = [];
  const ssFile = zip.file('xl/sharedStrings.xml');
  if (ssFile) {
    const ssXml = await ssFile.async('string');
    const ssDoc = parser.parseFromString(ssXml, 'application/xml');
    const siNodes = ssDoc.getElementsByTagName('si');
    for (let i = 0; i < siNodes.length; i++) {
      const tNodes = siNodes[i].getElementsByTagName('t');
      let combined = '';
      for (let j = 0; j < tNodes.length; j++) {
        combined += tNodes[j].textContent || '';
      }
      sharedStrings.push(combined);
    }
  }

  // 2. Leer primera hoja disponible
  const sheetPath =
    Object.keys(zip.files)
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
      .sort()[0] || 'xl/worksheets/sheet1.xml';

  const sheetFile = zip.file(sheetPath);
  if (!sheetFile) {
    throw new Error('No se encontró una hoja de cálculo válida dentro del archivo XLSX.');
  }

  const sheetXml = await sheetFile.async('string');
  const sheetDoc = parser.parseFromString(sheetXml, 'application/xml');
  const rowNodes = sheetDoc.getElementsByTagName('row');

  const matrix: (string | number | null)[][] = [];
  const formulaMatrix: (string | null)[][] = [];
  for (let i = 0; i < rowNodes.length; i++) {
    const cells = rowNodes[i].getElementsByTagName('c');
    const rowArr: (string | number | null)[] = [];
    const frmArr: (string | null)[] = [];
    for (let j = 0; j < cells.length; j++) {
      const cell = cells[j];
      const ref = cell.getAttribute('r') || '';
      const colIdx = ref ? colLettersToIndex(ref) : j;
      const cellType = cell.getAttribute('t');
      const vNode = cell.getElementsByTagName('v')[0];
      const fNode = cell.getElementsByTagName('f')[0];
      const isNode = cell.getElementsByTagName('is')[0];

      let val: string | number | null = null;
      if (cellType === 's' && vNode) {
        const ssIdx = parseInt(vNode.textContent || '0', 10);
        val = sharedStrings[ssIdx] ?? '';
      } else if (cellType === 'inlineStr' && isNode) {
        val = isNode.textContent || '';
      } else if (cellType === 'str' && vNode) {
        val = vNode.textContent || '';
      } else if (vNode && vNode.textContent !== null) {
        const num = Number(vNode.textContent);
        val = Number.isFinite(num) ? num : vNode.textContent;
      }
      rowArr[colIdx] = val;
      frmArr[colIdx] = fNode?.textContent || null;
    }
    matrix.push(rowArr);
    formulaMatrix.push(frmArr);
  }

  // 3. Ubicar fila de encabezados (contiene "Fecha" y "Punto de Venta")
  const headerRowIdx = matrix.findIndex((row) => {
    const norm = row.map((c) => normalizeHeader(String(c ?? '')));
    return norm.some((h) => h === 'fecha' || h.includes('fecha')) && norm.some((h) => h.includes('punto de venta'));
  });

  if (headerRowIdx < 0) {
    throw new Error('No se reconocieron encabezados oficiales de AFIP Mis Comprobantes en el XLSX.');
  }

  const headers = matrix[headerRowIdx].map((c) => normalizeHeader(String(c ?? '')));
  const idxOf = (...patterns: string[]): number => {
    for (const pat of patterns) {
      const i = headers.findIndex((h) => h === pat || h.includes(pat));
      if (i >= 0) return i;
    }
    return -1;
  };

  const hasComprador = headers.some((h) => h.includes('comprador'));
  const hasVendedor = headers.some((h) => h.includes('vendedor'));
  const libroDetectado: TipoLibroAfip =
    libroForzado ||
    (hasComprador && !hasVendedor
      ? 'ventas'
      : hasVendedor && !hasComprador
      ? 'compras'
      : normalizeHeader(fileName).includes('venta')
      ? 'ventas'
      : 'compras');

  const iFecha = idxOf('fecha');
  const iTipo = idxOf('tipo');
  const iPtoVta = idxOf('punto de venta');
  const iNro = idxOf('numero desde', 'numero de comprobante');
  const iCuit = idxOf('nro. doc. vendedor', 'nro. doc. comprador', 'nro. doc');
  const iRazon = idxOf('denominacion vendedor', 'denominacion comprador', 'denominacion');
  const iTc = idxOf('tipo cambio', 'tipo de cambio');
  const iMoneda = idxOf('moneda');
  const iNeto = idxOf('neto gravado');
  const iNoGrav = idxOf('no gravado');
  const iExento = idxOf('exento');
  const iIva = idxOf('iva');
  const iTotal = idxOf('total');

  const tcColLetter = iTc >= 0 ? String.fromCharCode(65 + iTc) : 'G';
  const tcFormulaRegex = new RegExp(`(\\*\\s*\\$?${tcColLetter}\\$?\\d+|\\$?${tcColLetter}\\$?\\d+\\s*\\*)`, 'i');

  const now = new Date().toISOString();
  const registros: ComprobanteAfipImportado[] = [];

  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const cols = matrix[r];
    const frms = formulaMatrix[r] || [];
    if (!cols || cols.length < 5) continue;

    const fechaEmision = parseFechaToIso(cols[iFecha]);
    if (!fechaEmision || !/^\d{4}-\d{2}-\d{2}$/.test(fechaEmision)) continue;

    const tipoRaw = String(cols[iTipo] ?? '').trim();
    if (!tipoRaw) continue;
    const tipoCodigo = tipoRaw.split('-')[0].trim();
    const tipoDescripcion = tipoRaw.includes('-') ? tipoRaw : mapCodigoTipoDescripcion(tipoCodigo);
    const esNC = isNotaCredito(tipoCodigo, tipoDescripcion);

    const ptoVta = padLeft(cols[iPtoVta], 4);
    const nro = padLeft(cols[iNro], 8);
    const cuit = formatearCuit(String(cols[iCuit] ?? ''));
    const razon = String(cols[iRazon] ?? '').trim() || 'Sin denominación';
    const monedaOriginal = (iMoneda >= 0 ? String(cols[iMoneda] ?? '').trim() : '$') || '$';
    const tipoCambio = iTc >= 0 ? parseArNumber(cols[iTc]) || 1 : 1;

    // Detectar si es factura en moneda extranjera (ej. USD) cuyos montos aún no están multiplicados por TC.
    // Si el Excel ya trae fórmula multiplicando por la columna Tipo Cambio (ej. =165.63*G5), NO volver a multiplicar.
    const esMonedaExtranjera =
      !['$', 'PES', 'ARS'].includes(monedaOriginal.toUpperCase()) && tipoCambio > 1;
    const yaMultiplicadoPorTc =
      (iIva >= 0 && Boolean(frms[iIva] && tcFormulaRegex.test(frms[iIva]!))) ||
      (iNeto >= 0 && Boolean(frms[iNeto] && tcFormulaRegex.test(frms[iNeto]!))) ||
      (iTotal >= 0 && Boolean(frms[iTotal] && tcFormulaRegex.test(frms[iTotal]!)));
    const factorMoneda = esMonedaExtranjera && !yaMultiplicadoPorTc ? tipoCambio : 1;

    const netoRaw = iNeto >= 0 ? parseArNumber(cols[iNeto]) : 0;
    const noGravRaw = iNoGrav >= 0 ? parseArNumber(cols[iNoGrav]) : 0;
    const exentoRaw = iExento >= 0 ? parseArNumber(cols[iExento]) : 0;
    const ivaRaw = iIva >= 0 ? parseArNumber(cols[iIva]) : 0;
    const totalRaw = iTotal >= 0 ? parseArNumber(cols[iTotal]) : 0;

    // Normalizar montos en positivo y usar esNotaCredito como única fuente de signo (-)
    const esNCFinal = esNC || ivaRaw < 0 || totalRaw < 0;

    const netoGravado = Number((Math.abs(netoRaw) * factorMoneda).toFixed(2));
    const noGravado = Number((Math.abs(noGravRaw) * factorMoneda).toFixed(2));
    const exento = Number((Math.abs(exentoRaw) * factorMoneda).toFixed(2));
    const ivaTotal = Number((Math.abs(ivaRaw) * factorMoneda).toFixed(2));
    const importeTotal =
      iTotal >= 0
        ? Number((Math.abs(totalRaw) * factorMoneda).toFixed(2))
        : Number((netoGravado + noGravado + exento + ivaTotal).toFixed(2));
    const percepcionesOtros = Math.max(
      0,
      Number((importeTotal - (netoGravado + noGravado + exento + ivaTotal)).toFixed(2))
    );

    const { iva105, iva21, iva27, alicuotaInferida } = inferirDesgloseIva(netoGravado, ivaTotal);

    registros.push({
      id: `${libroDetectado}_${claveConciliacionComprobante(cuit, ptoVta, nro)}_${tipoCodigo}_${fechaEmision}`,
      tenantId,
      libro: libroDetectado,
      periodo: fechaEmision.slice(0, 7),
      fechaEmision,
      tipoCodigo,
      tipoDescripcion,
      esNotaCredito: esNCFinal,
      puntoVenta: ptoVta,
      numeroComprobante: nro,
      cuitContraparte: cuit,
      razonSocialContraparte: razon,
      monedaOriginal,
      tipoCambio,
      netoGravado,
      noGravado,
      exento,
      iva105,
      iva21,
      iva27,
      ivaOtros: 0,
      ivaTotal,
      percepcionesOtros,
      importeTotal,
      formatoOrigen: 'xlsx_mis_comprobantes',
      archivoOrigen: fileName,
      alicuotaInferida,
      importadoEn: now,
    });
  }

  return { libroDetectado, registros };
}

/**
 * Importa un File (.csv o .xlsx) y lo fusiona en localStorage sin duplicar comprobantes
 */
export const ivaConciliacionService = {
  obtenerImportados(tenantId: string, libro: TipoLibroAfip): ComprobanteAfipImportado[] {
    try {
      const raw = localStorage.getItem(storageKey(tenantId, libro));
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  guardarImportados(tenantId: string, libro: TipoLibroAfip, lista: ComprobanteAfipImportado[]): void {
    localStorage.setItem(storageKey(tenantId, libro), JSON.stringify(lista));
  },

  limpiarLibro(tenantId: string, libro: TipoLibroAfip, periodo?: string): ComprobanteAfipImportado[] {
    if (!periodo || periodo === 'TODOS') {
      localStorage.removeItem(storageKey(tenantId, libro));
      return [];
    }
    const restantes = this.obtenerImportados(tenantId, libro).filter((r) => r.periodo !== periodo);
    this.guardarImportados(tenantId, libro, restantes);
    return restantes;
  },

  async importarArchivoAfip(
    tenantId: string,
    file: File,
    libroForzado?: TipoLibroAfip
  ): Promise<{
    libro: TipoLibroAfip;
    importadosNuevos: number;
    actualizados: number;
    totalEnArchivo: number;
    periodosDetectados: string[];
    registrosTotales: ComprobanteAfipImportado[];
  }> {
    const buffer = await file.arrayBuffer();
    const ext = file.name.toLowerCase().split('.').pop();

    const parsed =
      ext === 'xlsx'
        ? await parsearXlsxAfip(buffer, file.name, tenantId, libroForzado)
        : parsearCsvAfip(buffer, file.name, tenantId, libroForzado);

    const libro = parsed.libroDetectado;
    const existentes = this.obtenerImportados(tenantId, libro);
    const byId = new Map<string, ComprobanteAfipImportado>();
    existentes.forEach((item) => byId.set(item.id, item));

    let importadosNuevos = 0;
    let actualizados = 0;
    const periodosSet = new Set<string>();

    for (const reg of parsed.registros) {
      periodosSet.add(reg.periodo);
      const prev = byId.get(reg.id);
      if (prev) {
        byId.set(reg.id, {
          ...reg,
          incorporadoEnApp: prev.incorporadoEnApp,
          enviadoACashFlow: prev.enviadoACashFlow,
        });
        actualizados++;
      } else {
        byId.set(reg.id, reg);
        importadosNuevos++;
      }
    }

    const merged = Array.from(byId.values()).sort((a, b) =>
      b.fechaEmision.localeCompare(a.fechaEmision)
    );
    this.guardarImportados(tenantId, libro, merged);

    return {
      libro,
      importadosNuevos,
      actualizados,
      totalEnArchivo: parsed.registros.length,
      periodosDetectados: Array.from(periodosSet).sort().reverse(),
      registrosTotales: merged,
    };
  },

  marcarEnviadoACashFlow(tenantId: string, ids: string[]): ComprobanteAfipImportado[] {
    const idSet = new Set(ids);
    const actual = this.obtenerImportados(tenantId, 'ventas').map((v) =>
      idSet.has(v.id) ? { ...v, enviadoACashFlow: true } : v
    );
    this.guardarImportados(tenantId, 'ventas', actual);
    return actual;
  },

  marcarIncorporadoEnApp(tenantId: string, ids: string[]): ComprobanteAfipImportado[] {
    const idSet = new Set(ids);
    const actual = this.obtenerImportados(tenantId, 'compras').map((c) =>
      idSet.has(c.id) ? { ...c, incorporadoEnApp: true } : c
    );
    this.guardarImportados(tenantId, 'compras', actual);
    return actual;
  },

  /**
   * Calcula Posición Mensual de IVA (Débito Fiscal Ventas vs Crédito Fiscal Compras)
   * Respeta el signo negativo de Notas de Crédito (códigos AFIP 3, 8, 13, 53, 203, 208, 213)
   */
  calcularPosicionIva(
    periodo: string,
    afipVentas: ComprobanteAfipImportado[],
    afipCompras: ComprobanteAfipImportado[],
    comprobantesApp: ComprobanteFinanciero[]
  ): ResumenPosicionIva {
    const matchPeriodo = (fecha?: string, per?: string) => {
      if (!periodo || periodo === 'TODOS') return true;
      if (per) return per === periodo;
      return Boolean(fecha && fecha.startsWith(periodo));
    };

    const ventasFil = afipVentas.filter((v) => matchPeriodo(v.fechaEmision, v.periodo));
    const comprasAfipFil = afipCompras.filter((c) => matchPeriodo(c.fechaEmision, c.periodo));
    const comprasAppFil = comprobantesApp.filter((c) => matchPeriodo(c.fechaEmision));

    let ventasTotalArs = 0;
    let debitoIva105 = 0;
    let debitoIva21 = 0;
    let debitoIva27 = 0;
    let debitoIvaOtros = 0;
    let debitoIvaTotal = 0;

    for (const v of ventasFil) {
      const sign = v.esNotaCredito ? -1 : 1;
      ventasTotalArs += sign * v.importeTotal;
      debitoIva105 += sign * v.iva105;
      debitoIva21 += sign * v.iva21;
      debitoIva27 += sign * v.iva27;
      debitoIvaOtros += sign * v.ivaOtros;
      debitoIvaTotal += sign * v.ivaTotal;
    }

    let comprasAfipTotalArs = 0;
    let creditoAfipIva105 = 0;
    let creditoAfipIva21 = 0;
    let creditoAfipIva27 = 0;
    let creditoAfipIvaOtros = 0;
    let creditoAfipIvaTotal = 0;

    for (const c of comprasAfipFil) {
      const sign = c.esNotaCredito ? -1 : 1;
      comprasAfipTotalArs += sign * c.importeTotal;
      creditoAfipIva105 += sign * c.iva105;
      creditoAfipIva21 += sign * c.iva21;
      creditoAfipIva27 += sign * c.iva27;
      creditoAfipIvaOtros += sign * c.ivaOtros;
      creditoAfipIvaTotal += sign * c.ivaTotal;
    }

    let creditoAppIva105 = 0;
    let creditoAppIva21 = 0;
    let creditoAppIva27 = 0;
    for (const c of comprasAppFil) {
      const sign = c.tipoComprobante === 'Nota de Crédito' ? -1 : 1;
      const mult = c.moneda === 'ARS' ? 1 : c.tcOperacionInmutable || 1;
      creditoAppIva105 += sign * (c.iva105 || 0) * mult;
      creditoAppIva21 += sign * (c.iva21 || 0) * mult;
      creditoAppIva27 += sign * (c.iva27 || 0) * mult;
    }
    const creditoAppIvaTotal = creditoAppIva105 + creditoAppIva21 + creditoAppIva27;

    const fuenteCreditoUsada: 'afip' | 'app' = comprasAfipFil.length > 0 ? 'afip' : 'app';
    const creditoEfectivo = fuenteCreditoUsada === 'afip' ? creditoAfipIvaTotal : creditoAppIvaTotal;
    const saldoNetoIva = Number((debitoIvaTotal - creditoEfectivo).toFixed(2));
    const estadoPosicion: ResumenPosicionIva['estadoPosicion'] =
      saldoNetoIva > 0.5 ? 'saldo_a_pagar' : saldoNetoIva < -0.5 ? 'saldo_a_favor' : 'neutro';

    return {
      periodo,
      ventasCantidad: ventasFil.length,
      ventasTotalArs: Number(ventasTotalArs.toFixed(2)),
      debitoIva105: Number(debitoIva105.toFixed(2)),
      debitoIva21: Number(debitoIva21.toFixed(2)),
      debitoIva27: Number(debitoIva27.toFixed(2)),
      debitoIvaOtros: Number(debitoIvaOtros.toFixed(2)),
      debitoIvaTotal: Number(debitoIvaTotal.toFixed(2)),
      comprasAfipCantidad: comprasAfipFil.length,
      comprasAfipTotalArs: Number(comprasAfipTotalArs.toFixed(2)),
      creditoAfipIva105: Number(creditoAfipIva105.toFixed(2)),
      creditoAfipIva21: Number(creditoAfipIva21.toFixed(2)),
      creditoAfipIva27: Number(creditoAfipIva27.toFixed(2)),
      creditoAfipIvaOtros: Number(creditoAfipIvaOtros.toFixed(2)),
      creditoAfipIvaTotal: Number(creditoAfipIvaTotal.toFixed(2)),
      comprasAppCantidad: comprasAppFil.length,
      creditoAppIva105: Number(creditoAppIva105.toFixed(2)),
      creditoAppIva21: Number(creditoAppIva21.toFixed(2)),
      creditoAppIva27: Number(creditoAppIva27.toFixed(2)),
      creditoAppIvaTotal: Number(creditoAppIvaTotal.toFixed(2)),
      fuenteCreditoUsada,
      saldoNetoIva,
      estadoPosicion,
      diferenciaCreditoAfipVsApp: Number((creditoAfipIvaTotal - creditoAppIvaTotal).toFixed(2)),
    };
  },

  /**
   * Cruza los comprobantes de AFIP Compras contra los comprobantes cargados en Landa360
   */
  conciliarComprasContraApp(
    periodo: string,
    afipCompras: ComprobanteAfipImportado[],
    comprobantesApp: ComprobanteFinanciero[]
  ): ResultadoConciliacionCompra[] {
    const afipFil = afipCompras.filter((c) => !periodo || periodo === 'TODOS' || c.periodo === periodo);
    const appMap = new Map<string, ComprobanteFinanciero>();

    for (const comp of comprobantesApp) {
      const k = claveConciliacionComprobante(comp.proveedorCuit, comp.puntoVenta, comp.numeroComprobante);
      appMap.set(k, comp);
    }

    return afipFil.map((afip) => {
      const k = claveConciliacionComprobante(afip.cuitContraparte, afip.puntoVenta, afip.numeroComprobante);
      const match = appMap.get(k);

      if (!match) {
        return {
          afip,
          estado: 'faltante_en_app',
          diferenciaIvaArs: afip.ivaTotal,
          diferenciaTotalArs: afip.importeTotal,
        };
      }

      const mult = match.moneda === 'ARS' ? 1 : match.tcOperacionInmutable || 1;
      const appIvaArs = ((match.iva21 || 0) + (match.iva105 || 0) + (match.iva27 || 0)) * mult;
      const appTotalArs = match.montoArsInmutable || match.totalOriginal * mult;
      const difIva = Number((afip.ivaTotal - appIvaArs).toFixed(2));
      const difTotal = Number((afip.importeTotal - appTotalArs).toFixed(2));
      const hayDiferencia = Math.abs(difIva) > 10 || Math.abs(difTotal) > 50;

      return {
        afip,
        comprobanteApp: match,
        estado: hayDiferencia ? 'diferencia_monto' : 'conciliado',
        diferenciaIvaArs: difIva,
        diferenciaTotalArs: difTotal,
      };
    });
  },
};
