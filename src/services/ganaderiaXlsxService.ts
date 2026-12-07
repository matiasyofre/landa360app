// ==============================================================================
// LANDA360: PARSER XLSX PARA PLANILLAS DE RODEO DE CRÍA / IATF & EXPORT BASTÓN
// Soporta planillas reales tipo "Rodeo de Cría Aitonak con IATF 2026.xlsx" y
// "Rodeo de Cría Aitonak para bastón 30-9-26.xlsx" (hojas múltiples, madres + crías)
// ==============================================================================

import JSZip from 'jszip';
import {
  Animal,
  InconsistenciaGanadera,
  LecturaRodeoCriaXlsx,
  SexoAnimal,
} from '../types/ganaderia';

function normalizeHeader(h: string): string {
  return h
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function colLettersToIndex(colRef: string): number {
  const letters = colRef.replace(/[0-9]/g, '').toUpperCase();
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

function parseExcelDate(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'number' && raw > 20000 && raw < 90000) {
    const utcMs = Math.round((raw - 25569) * 86400 * 1000);
    return new Date(utcMs).toISOString().split('T')[0];
  }
  const s = String(raw).trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (dmy) {
    const [, dd, mm, yy] = dmy;
    const yyyy = yy.length === 2 ? `20${yy}` : yy;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  return '';
}

function normalizarRaza(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return 'Angus Negro';
  const up = s.toUpperCase();
  if (up === 'ANGUS') return 'Angus Negro';
  if (up === 'HEREFORD') return 'Hereford';
  if (up === 'CARETA') return 'Careta';
  if (up === 'BRANGUS') return 'Brangus';
  if (up === 'BRAFORD') return 'Braford';
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

function parseSexoCria(raw: unknown): { sexo?: SexoAnimal; invalido: boolean; texto: string } {
  const s = String(raw ?? '').trim();
  if (!s) return { sexo: undefined, invalido: false, texto: '' };
  const up = s.toUpperCase();
  if (up === 'H' || up === 'HEMBRA' || up === 'F') return { sexo: 'Hembra', invalido: false, texto: s };
  if (up === 'M' || up === 'MACHO') return { sexo: 'Macho', invalido: false, texto: s };
  return { sexo: 'Indefinido', invalido: true, texto: s };
}

interface SheetInfo {
  name: string;
  path: string;
}

async function getWorkbookSheets(zip: JSZip): Promise<SheetInfo[]> {
  const parser = new DOMParser();
  const wbFile = zip.file('xl/workbook.xml');
  const relsFile = zip.file('xl/_rels/workbook.xml.rels');

  if (!wbFile) {
    const fallback = Object.keys(zip.files)
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
      .sort();
    return fallback.map((p, i) => ({ name: `Hoja${i + 1}`, path: p }));
  }

  const relMap = new Map<string, string>();
  if (relsFile) {
    const relsXml = await relsFile.async('string');
    const relsDoc = parser.parseFromString(relsXml, 'application/xml');
    const relNodes = relsDoc.getElementsByTagName('Relationship');
    for (let i = 0; i < relNodes.length; i++) {
      const id = relNodes[i].getAttribute('Id') || '';
      const target = relNodes[i].getAttribute('Target') || '';
      if (id && target) {
        const cleanTarget = target.startsWith('/')
          ? target.slice(1)
          : target.startsWith('xl/')
          ? target
          : `xl/${target}`;
        relMap.set(id, cleanTarget);
      }
    }
  }

  const wbXml = await wbFile.async('string');
  const wbDoc = parser.parseFromString(wbXml, 'application/xml');
  const sheetNodes = wbDoc.getElementsByTagName('sheet');
  const sheets: SheetInfo[] = [];

  for (let i = 0; i < sheetNodes.length; i++) {
    const node = sheetNodes[i];
    const name = node.getAttribute('name') || `Hoja${i + 1}`;
    const rId =
      node.getAttribute('r:id') ||
      node.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ||
      '';
    const path = relMap.get(rId) || `xl/worksheets/sheet${i + 1}.xml`;
    if (zip.file(path)) {
      sheets.push({ name, path });
    }
  }

  return sheets;
}

async function readSharedStrings(zip: JSZip): Promise<string[]> {
  const ssFile = zip.file('xl/sharedStrings.xml');
  if (!ssFile) return [];
  const parser = new DOMParser();
  const xml = await ssFile.async('string');
  const doc = parser.parseFromString(xml, 'application/xml');
  const siNodes = doc.getElementsByTagName('si');
  const out: string[] = [];
  for (let i = 0; i < siNodes.length; i++) {
    const tNodes = siNodes[i].getElementsByTagName('t');
    let text = '';
    for (let j = 0; j < tNodes.length; j++) {
      text += tNodes[j].textContent || '';
    }
    out.push(text);
  }
  return out;
}

async function readSheetMatrix(zip: JSZip, sheetPath: string, sharedStrings: string[]): Promise<(string | number | null)[][]> {
  const file = zip.file(sheetPath);
  if (!file) return [];
  const parser = new DOMParser();
  const xml = await file.async('string');
  const doc = parser.parseFromString(xml, 'application/xml');
  const rowNodes = doc.getElementsByTagName('row');

  const matrix: (string | number | null)[][] = [];
  for (let i = 0; i < rowNodes.length; i++) {
    const rowNum = parseInt(rowNodes[i].getAttribute('r') || String(i + 1), 10);
    const cells = rowNodes[i].getElementsByTagName('c');
    const rowArr: (string | number | null)[] = [];
    for (let j = 0; j < cells.length; j++) {
      const c = cells[j];
      const ref = c.getAttribute('r') || '';
      const colIdx = ref ? colLettersToIndex(ref) : j;
      const t = c.getAttribute('t');
      const vNode = c.getElementsByTagName('v')[0];
      const isNode = c.getElementsByTagName('is')[0];

      let val: string | number | null = null;
      if (t === 's' && vNode) {
        val = sharedStrings[parseInt(vNode.textContent || '0', 10)] ?? '';
      } else if (t === 'inlineStr' && isNode) {
        val = isNode.textContent || '';
      } else if (t === 'str' && vNode) {
        val = vNode.textContent || '';
      } else if (vNode && vNode.textContent !== null) {
        const num = Number(vNode.textContent);
        val = Number.isFinite(num) ? num : vNode.textContent;
      }
      rowArr[colIdx] = val;
    }
    matrix[rowNum - 1] = rowArr;
  }
  return matrix;
}

export async function listarHojasXlsx(buffer: ArrayBuffer): Promise<string[]> {
  const zip = await JSZip.loadAsync(buffer);
  const sheets = await getWorkbookSheets(zip);
  return sheets.map((s) => s.name);
}

/**
 * Parsea un Excel de Rodeo de Cría / IATF / Bastón y detecta inconsistencias reales (FN-3.5)
 */
export async function parsearPlanillaRodeoCriaXlsx(
  buffer: ArrayBuffer,
  sheetName?: string
): Promise<{
  hojasDisponibles: string[];
  hojaSeleccionada: string;
  lecturas: LecturaRodeoCriaXlsx[];
  inconsistencias: InconsistenciaGanadera[];
  resumen: {
    totalMadres: number;
    conIatf: number;
    prenadasEco: number;
    vaciasEco: number;
    conTerneroAlPie: number;
  };
}> {
  const zip = await JSZip.loadAsync(buffer);
  const sheets = await getWorkbookSheets(zip);
  if (sheets.length === 0) {
    throw new Error('No se encontraron hojas de cálculo en el archivo XLSX.');
  }

  const sharedStrings = await readSharedStrings(zip);
  // Por defecto elegir Hoja2 si existe y tiene encabezados EID/VID (suele ser la versión actualizada con IATF 2026)
  let targetSheet = sheets.find((s) => s.name === sheetName);
  if (!targetSheet) {
    targetSheet = sheets.find((s) => s.name.toLowerCase() === 'hoja2') || sheets[0];
  }

  const matrix = await readSheetMatrix(zip, targetSheet.path, sharedStrings);

  // Buscar fila de encabezados (contiene EID y VID)
  const headerRowIdx = matrix.findIndex((row) => {
    if (!row) return false;
    const norm = row.map((c) => normalizeHeader(String(c ?? '')));
    return norm.some((h) => h === 'eid') && norm.some((h) => h === 'vid');
  });

  if (headerRowIdx < 0) {
    throw new Error(`La hoja "${targetSheet.name}" no contiene encabezados EID / VID de rodeo ganadero.`);
  }

  const headers = matrix[headerRowIdx].map((c) => normalizeHeader(String(c ?? '')));
  const findCol = (...patterns: string[]): number => {
    for (const pat of patterns) {
      const idx = headers.findIndex((h) => h === pat || h.includes(pat));
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const iEid = findCol('eid');
  const iVid = findCol('vid');
  const iDate = findCol('date', 'fecha');
  const iRaza = findCol('raza');
  const iRp = findCol('rp');
  const iNota = findCol('nota', 'obs');
  const iIatfPrev = findCol('iatf 2025', 'iatf');
  const iIatfAct = headers.findIndex((h, idx) => idx !== iIatfPrev && h.includes('iatf'));
  const iToro = findCol('toro');
  const iEco = findCol('eco');
  const iTacto = findCol('tacto');
  const iFn = findCol('fn', 'fecha nac');
  const iPeso = findCol('peso');
  const iSexo = findCol('sexo');
  const iCaravanaCria = findCol('caravan', 'ternero');
  const iPadreRepaso = findCol('padre repaso', 'repaso');

  const lecturas: LecturaRodeoCriaXlsx[] = [];
  const inconsistencias: InconsistenciaGanadera[] = [];
  const eidsVistos = new Map<string, number>();
  const caravanasCriaVistas = new Map<string, string>();

  let conIatf = 0;
  let prenadasEco = 0;
  let vaciasEco = 0;
  let conTerneroAlPie = 0;

  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const row = matrix[r];
    if (!row || row.every((c) => c === null || c === undefined || String(c).trim() === '')) continue;

    const filaExcel = r + 1;
    const eid = iEid >= 0 ? String(row[iEid] ?? '').trim() : '';
    const vid = iVid >= 0 ? String(row[iVid] ?? '').trim() : '';
    const rp = iRp >= 0 ? String(row[iRp] ?? '').trim() : '';
    const nota = iNota >= 0 ? String(row[iNota] ?? '').trim() : '';

    // Inconsistencia 1: Fila sin EID ni VID pero con datos (ej. RP 1571)
    if (!eid && !vid) {
      inconsistencias.push({
        tipo: 'SIN_CATEGORIA',
        gravedad: 'MEDIA',
        caravana: rp || `Fila ${filaExcel}`,
        descripcion: `Fila sin EID ni VID (RP: ${rp || '—'}, Nota: "${nota || '—'}"). Se omite del alta hasta identificar caravana.`,
        fila: filaExcel,
      });
      continue;
    }

    const eidNorm = eid.replace(/\s+/g, '');
    if (eidNorm) {
      if (eidsVistos.has(eidNorm)) {
        inconsistencias.push({
          tipo: 'DUPLICADO',
          gravedad: 'MEDIA',
          caravana: vid || eid,
          descripcion: `EID ${eid} duplicado (ya leído en fila ${eidsVistos.get(eidNorm)}).`,
          fila: filaExcel,
        });
      } else {
        eidsVistos.set(eidNorm, filaExcel);
      }
    }

    const fechaLectura = parseExcelDate(iDate >= 0 ? row[iDate] : '') || new Date().toISOString().split('T')[0];
    const raza = normalizarRaza(iRaza >= 0 ? row[iRaza] : '');
    const iatfEstado = iIatfPrev >= 0 ? String(row[iIatfPrev] ?? '').trim() : '';
    const toroIatf = iToro >= 0 ? String(row[iToro] ?? '').trim() : '';
    const ecoRaw = iEco >= 0 ? String(row[iEco] ?? '').trim().toUpperCase() : '';
    const tacto = iTacto >= 0 ? String(row[iTacto] ?? '').trim() : '';
    const padreRepaso = iPadreRepaso >= 0 ? String(row[iPadreRepaso] ?? '').trim() : '';
    const iatfCampanaActual = iIatfAct >= 0 ? String(row[iIatfAct] ?? '').trim() : '';

    const criaFn = parseExcelDate(iFn >= 0 ? row[iFn] : '');
    const criaPesoRaw = iPeso >= 0 ? Number(row[iPeso]) : NaN;
    const criaPesoNacerKg = Number.isFinite(criaPesoRaw) && criaPesoRaw > 0 ? criaPesoRaw : undefined;
    const sexoParsed = parseSexoCria(iSexo >= 0 ? row[iSexo] : '');
    const criaCaravana = iCaravanaCria >= 0 ? String(row[iCaravanaCria] ?? '').trim() : '';

    if (sexoParsed.invalido) {
      inconsistencias.push({
        tipo: 'SEXO_CATEGORIA',
        gravedad: 'BAJA',
        caravana: vid || eid,
        descripcion: `Vaca ${vid || rp}: valor atípico en columna SEXO de cría ("${sexoParsed.texto}"). Revisar.`,
        fila: filaExcel,
      });
    }

    if (criaCaravana) {
      if (caravanasCriaVistas.has(criaCaravana)) {
        inconsistencias.push({
          tipo: 'DUPLICADO',
          gravedad: 'ALTA',
          caravana: `Cría #${criaCaravana}`,
          descripcion: `Caravana de ternero "${criaCaravana}" repetida (también asignada a Vaca ${caravanasCriaVistas.get(criaCaravana)}).`,
          fila: filaExcel,
        });
      } else {
        caravanasCriaVistas.set(criaCaravana, vid || eid);
      }
    }

    if (iatfEstado || iatfCampanaActual || toroIatf) conIatf++;
    if (ecoRaw === 'P' || iatfEstado.toUpperCase().includes('PREÑ')) prenadasEco++;
    if (ecoRaw === 'V') vaciasEco++;
    if (criaCaravana || criaFn) conTerneroAlPie++;

    lecturas.push({
      filaExcel,
      eid,
      vid: vid || eid.slice(-4),
      fechaLectura,
      raza,
      rp: rp || undefined,
      nota: nota || undefined,
      iatfEstado: iatfEstado || undefined,
      toroIatf: toroIatf || undefined,
      ecoDiagnostico: ecoRaw || undefined,
      tacto: tacto || undefined,
      padreRepaso: padreRepaso || undefined,
      iatfCampanaActual: iatfCampanaActual || undefined,
      criaFechaNacimiento: criaFn || undefined,
      criaPesoNacerKg,
      criaSexo: sexoParsed.sexo,
      criaSexoRaw: sexoParsed.texto || undefined,
      criaCaravana: criaCaravana || undefined,
    });
  }

  return {
    hojasDisponibles: sheets.map((s) => s.name),
    hojaSeleccionada: targetSheet.name,
    lecturas,
    inconsistencias,
    resumen: {
      totalMadres: lecturas.length,
      conIatf,
      prenadasEco,
      vaciasEco,
      conTerneroAlPie,
    },
  };
}

/**
 * Exporta el rodeo filtrado en formato CSV listo para cargar al bastón RFID Tru-Test
 */
export function exportarRodeoParaBastonCsv(animales: Animal[], nombreEtiqueta = 'rodeo_landa360'): void {
  const headers = [
    'EID',
    'VID',
    'Date',
    'RAZA',
    'RP',
    'CATEGORIA',
    'SEXO',
    'PESO_KG',
    'IATF',
    'Toro',
    'ECO',
    'TACTO',
    'PADRE_REPASO',
    'IATF_ACTUAL',
    'MADRE',
    'NOTA',
  ];

  const escapeCsv = (v: unknown) => {
    const s = String(v ?? '').replace(/"/g, '""');
    return /[",\n;]/.test(s) ? `"${s}"` : s;
  };

  const rows = animales.map((a) =>
    [
      a.caravana_rfid || '',
      a.caravana_visual || '',
      a.fecha_ultima_pesada || new Date().toISOString().split('T')[0],
      a.raza || '',
      a.rp || '',
      a.categoria_nombre || '',
      a.sexo === 'Hembra' ? 'H' : a.sexo === 'Macho' ? 'M' : '',
      a.peso_actual_kg || '',
      a.iatf_estado || '',
      a.toro_iatf || '',
      a.eco_diagnostico || '',
      a.tacto || '',
      a.padre_repaso || '',
      a.iatf_campana_actual || '',
      a.madre_caravana || '',
      a.notas || '',
    ]
      .map(escapeCsv)
      .join(',')
  );

  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const cleanName = nombreEtiqueta.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const fecha = new Date().toISOString().split('T')[0];
  a.href = url;
  a.download = `${cleanName}_para_baston_${fecha}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
