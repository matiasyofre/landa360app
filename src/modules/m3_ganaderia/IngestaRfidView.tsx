// ==============================================================================
// LANDA360: FN-3.4 INGESTA INTELIGENTE & PARSER OFICIAL DE BASTÓN TRU-TEST
// & FN-3.5 DETECCIÓN AUTOMÁTICA DE INCONSISTENCIAS GANADERAS
// Compatible con archivos oficiales Tru-Test (Sesion4.csv y COLOC_VQ.csv)
// ==============================================================================

import React, { useState } from 'react';
import { ganaderiaService } from '../../services/ganaderiaService';
import { parsearPlanillaRodeoCriaXlsx } from '../../services/ganaderiaXlsxService';
import {
  InconsistenciaGanadera,
  Rodeo,
  PotreroGanadero,
  Animal,
  LecturaRFID,
  LecturaRodeoCriaXlsx,
} from '../../types/ganaderia';
import { Cpu, UploadCloud, AlertTriangle, CheckCircle2, ShieldAlert, Check, Database, Scale, Heart, FileSpreadsheet, Edit2, Trash2, X } from 'lucide-react';

interface Props {
  onLecturaConsolidada?: () => void;
}

export const IngestaRfidView: React.FC<Props> = ({ onLecturaConsolidada }) => {
  const [rodeos] = useState<Rodeo[]>(ganaderiaService.getRodeos());
  const [potreros] = useState<PotreroGanadero[]>(ganaderiaService.getPotreros());

  const [rodeoSeleccionado, setRodeoSeleccionado] = useState(rodeos[0]?.id || '');
  const [potreroSeleccionado, setPotreroSeleccionado] = useState(potreros[0]?.id || '');
  const [csvText, setCsvText] = useState('');
  const [nombreArchivo, setNombreArchivo] = useState('');

  const [resultadoParser, setResultadoParser] = useState<{
    lecturas: LecturaRFID[];
    inconsistencias: InconsistenciaGanadera[];
  } | null>(null);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<Partial<LecturaRFID>>({});

  const handleIniciarEdicionLectura = (idx: number, lec: LecturaRFID) => {
    setEditingIdx(idx);
    setEditDraft({
      eid: lec.eid,
      vid: lec.vid,
      peso: lec.peso,
      condicion: lec.condicion,
      tacto: lec.tacto,
      nota: lec.nota || lec.advertencia || '',
    });
  };

  const handleGuardarEdicionLectura = (idx: number) => {
    if (!resultadoParser) return;
    const actualizadas = resultadoParser.lecturas.map((item, i) =>
      i === idx
        ? {
            ...item,
            eid: editDraft.eid ?? item.eid,
            vid: editDraft.vid ?? item.vid,
            peso: editDraft.peso !== undefined && String(editDraft.peso) !== '' ? Number(editDraft.peso) : undefined,
            condicion: editDraft.condicion !== undefined && String(editDraft.condicion) !== '' ? Number(editDraft.condicion) : undefined,
            tacto: editDraft.tacto || undefined,
            nota: editDraft.nota || undefined,
          }
        : item
    );
    setResultadoParser({ ...resultadoParser, lecturas: actualizadas });
    setEditingIdx(null);
    setEditDraft({});
  };

  const handleEliminarLectura = (idx: number) => {
    if (!resultadoParser) return;
    setResultadoParser({
      ...resultadoParser,
      lecturas: resultadoParser.lecturas.filter((_, i) => i !== idx),
    });
    if (editingIdx === idx) {
      setEditingIdx(null);
      setEditDraft({});
    }
  };

  // Estado específico para planillas Excel (.xlsx) de Rodeo de Cría / IATF / Bastón
  const [xlsxBuffer, setXlsxBuffer] = useState<ArrayBuffer | null>(null);
  const [resultadoXlsx, setResultadoXlsx] = useState<{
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
  } | null>(null);
  const [crearTernerosAlPie, setCrearTernerosAlPie] = useState<boolean>(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [resumenConsolidadoXlsx, setResumenConsolidadoXlsx] = useState<string | null>(null);

  const [consolidadoExitoso, setConsolidadoExitoso] = useState(false);

  // Cargar archivo real de referencia: Sesión 4 (Pesadas en columna NOTA)
  const cargarMuestraSesion4 = () => {
    const raw = `EID,VID,Date,Time,NOTA
032 010012369503,9503,2026-08-14,02:11:13,290
032 010012369438,9438,2026-08-14,02:14:38,260
032 010012369302,9302,2026-08-14,02:15:31,250
032 010012369446,9446,2026-08-14,02:16:10,215
032 010012369341,9341,2026-08-14,02:16:40,180
032 010012369443,9443,2026-08-14,02:18:16,240
032 010012369456,9456,2026-08-14,02:18:57,235
032 010012369334,9334,2026-08-14,02:19:20,230
032 010012369483,9483,2026-08-14,02:19:42,270
032 010012369486,9486,2026-08-14,02:20:10,235
032 010012369467,9467,2026-08-14,02:24:06,290
032 010012369453,9453,2026-08-14,02:25:28,195
032 010012369468,9468,2026-08-14,02:26:12,210
032 010012369450,9450,2026-08-14,02:26:38,300
032 010012369434,9434,2026-08-14,02:27:27,2 10
032 010012369487,9487,2026-08-14,02:28:01,245
032 010012369451,9451,2026-08-14,02:28:55,285
032 010012369506,9506,2026-08-14,02:29:34,180
032 010012369470,9470,2026-08-14,02:31:12,245
032 010012369319,9319,2026-08-14,02:31:56,255
032 010012369332,9332,2026-08-14,02:32:28,390`;
    setCsvText(raw);
    setNombreArchivo('Tru-Test_2026-08-14_Sesion4.csv');
    setConsolidadoExitoso(false);
    setResultadoXlsx(null);
    setXlsxBuffer(null);
    setErrorCarga(null);
    const parsed = ganaderiaService.parsearLecturaBastones(raw);
    setResultadoParser(parsed);
  };

  // Cargar archivo real de referencia: Colocación y Tacto VQ (Condición, Tacto)
  const cargarMuestraColocVq = () => {
    const raw = `EID,VID,Date,Time,ADVERTENCIA,CONDICIÓN,TACTO,NOTA
032 010012369546,9546,2026-01-10,03:18:46,,6,PRENADA,
032 010013277285,7285,2026-01-10,03:21:48,,6,,
032 010013275754,5754,2026-01-10,03:23:53,,6,CICLICA,
032 010013277241,7241,2026-01-10,03:25:34,,6,CICLICA,
032 010013277235,7235,2026-01-10,03:27:12,,6,CICLICA,
032 010013277215,7215,2026-01-10,03:28:07,,7,CICLICA,
032 010013277174,7174,2026-01-10,03:29:32,,7,PRENADA,
032 010013277212,7212,2026-01-10,03:30:17,,7,PRENADA,
032 010013277262,7262,2026-01-10,03:31:17,,7,CICLICA,
032 010012369397,9397,2026-01-10,03:36:04,,5,NO APTA,
032 010012369332,9332,2026-01-10,03:36:36,,6,CICLICA,
032 010012369355,9355,2026-01-10,03:37:06,,6,CICLICA,
032 010012369311,9311,2026-01-10,03:37:44,,6,CICLICA,
032 010012369309,9309,2026-01-10,03:38:22,,6,CICLICA,
032 010012369357,9357,2026-01-10,03:39:12,,6,NO APTA,
032 010012369327,9327,2026-01-10,03:39:34,,6,CICLICA,
032 010012369302,9302,2026-01-10,03:40:07,,6,CICLICA,
032 010012369313,9313,2026-01-10,03:40:45,,6,CICLICA,
032 010012369344,9344,2026-01-10,03:41:41,,6,NO CICLICA,
032 010012369303,9303,2026-01-10,03:41:57,,6,CICLICA,
032 010012369334,9334,2026-01-10,03:42:26,,5,CICLICA,
032 010012369356,9356,2026-01-10,03:42:59,,7,CICLICA,
032 010012369348,9348,2026-01-10,03:43:39,,6,CICLICA,
032 010012369368,9368,2026-01-10,03:44:15,,6,CICLICA,
032 010012369458,9458,2026-01-10,03:44:52,,7,CICLICA,
032 010012369338,9338,2026-01-10,03:45:34,,6,NO APTA,`;
    setCsvText(raw);
    setNombreArchivo('Tru-Test_2026-10-01_COLOC_VQ.csv');
    setConsolidadoExitoso(false);
    setResultadoXlsx(null);
    setXlsxBuffer(null);
    setErrorCarga(null);
    const parsed = ganaderiaService.parsearLecturaBastones(raw);
    setResultadoParser(parsed);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setNombreArchivo(file.name);
    setConsolidadoExitoso(false);
    setErrorCarga(null);
    setResumenConsolidadoXlsx(null);

    if (file.name.toLowerCase().endsWith('.xlsx')) {
      try {
        const buffer = await file.arrayBuffer();
        setXlsxBuffer(buffer);
        setCsvText('');
        setResultadoParser(null);
        const parsed = await parsearPlanillaRodeoCriaXlsx(buffer);
        setResultadoXlsx(parsed);
      } catch (err: any) {
        setResultadoXlsx(null);
        setErrorCarga(err?.message || 'No se pudo leer el archivo Excel (.xlsx) de rodeo.');
      }
      return;
    }

    setXlsxBuffer(null);
    setResultadoXlsx(null);
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      setCsvText(content);
      const parsed = ganaderiaService.parsearLecturaBastones(content);
      setResultadoParser(parsed);
    };
    reader.readAsText(file);
  };

  const handleCambiarHojaXlsx = async (sheetName: string) => {
    if (!xlsxBuffer) return;
    setErrorCarga(null);
    setConsolidadoExitoso(false);
    setResumenConsolidadoXlsx(null);
    try {
      const parsed = await parsearPlanillaRodeoCriaXlsx(xlsxBuffer, sheetName);
      setResultadoXlsx(parsed);
    } catch (err: any) {
      setErrorCarga(err?.message || `No se pudo leer la hoja "${sheetName}".`);
    }
  };

  const handleConsolidarXlsxEnStock = () => {
    if (!resultadoXlsx || resultadoXlsx.lecturas.length === 0) return;

    const categorias = ganaderiaService.getCategorias();
    const catVaca =
      categorias.find((c) => c.nombre.toLowerCase().includes('vaca')) || categorias[0];
    const catTernero =
      categorias.find((c) => c.nombre.toLowerCase().includes('ternero')) ||
      categorias.find((c) => c.factor_ev < 0.7) ||
      categorias[0];
    const catTernera =
      categorias.find((c) => c.nombre.toLowerCase().includes('ternera')) || catTernero;
    const rodObj = rodeos.find((r) => r.id === rodeoSeleccionado);
    const potObj = potreros.find((p) => p.id === potreroSeleccionado);

    let madresProcesadas = 0;
    let ternerosCreados = 0;

    resultadoXlsx.lecturas.forEach((l) => {
      const animalesActuales = ganaderiaService.getAnimales();
      const eidKey = l.eid.replace(/\s+/g, '');
      const madreExist = animalesActuales.find(
        (a) =>
          (eidKey && a.caravana_rfid?.replace(/\s+/g, '') === eidKey) ||
          (l.vid && a.caravana_visual === l.vid)
      );

      const tactoFinal =
        l.tacto ||
        (l.ecoDiagnostico === 'P'
          ? 'PREÑADA (Eco)'
          : l.ecoDiagnostico === 'V'
          ? 'VACÍA (Eco)'
          : madreExist?.tacto);

      if (madreExist) {
        ganaderiaService.saveAnimal({
          ...madreExist,
          rp: l.rp ?? madreExist.rp,
          raza: l.raza || madreExist.raza,
          rodeo_id: rodeoSeleccionado || madreExist.rodeo_id,
          rodeo_nombre: rodObj?.nombre || madreExist.rodeo_nombre,
          potrero_id: potreroSeleccionado || madreExist.potrero_id,
          potrero_nombre: potObj?.nombre || madreExist.potrero_nombre,
          iatf_estado: l.iatfEstado ?? madreExist.iatf_estado,
          toro_iatf: l.toroIatf ?? madreExist.toro_iatf,
          eco_diagnostico: l.ecoDiagnostico ?? madreExist.eco_diagnostico,
          tacto: tactoFinal,
          padre_repaso: l.padreRepaso ?? madreExist.padre_repaso,
          iatf_campana_actual: l.iatfCampanaActual ?? madreExist.iatf_campana_actual,
          notas: l.nota ?? madreExist.notas,
        });
      } else {
        ganaderiaService.saveAnimal({
          id: `animal_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          tenant_id: 'default',
          caravana_rfid: l.eid || undefined,
          caravana_visual: l.vid,
          rp: l.rp,
          categoria_id: catVaca?.id || '',
          categoria_nombre: catVaca?.nombre || 'Vaca de Cría',
          factor_ev: catVaca?.factor_ev || 1.0,
          rodeo_id: rodeoSeleccionado || undefined,
          rodeo_nombre: rodObj?.nombre,
          potrero_id: potreroSeleccionado || undefined,
          potrero_nombre: potObj?.nombre,
          raza: l.raza,
          sexo: 'Hembra',
          peso_actual_kg: catVaca?.peso_referencia_kg || 420,
          tacto: tactoFinal,
          iatf_estado: l.iatfEstado,
          toro_iatf: l.toroIatf,
          eco_diagnostico: l.ecoDiagnostico,
          padre_repaso: l.padreRepaso,
          iatf_campana_actual: l.iatfCampanaActual,
          fecha_ultima_pesada: l.fechaLectura,
          gdp_historica_kg_dia: 0,
          estado: 'Activo',
          origen: 'Propio (Nacido)',
          notas: l.nota,
        });
      }
      madresProcesadas++;

      // Generar Ternero al pie vinculado a su madre (sin pisar peso/sexo de la vaca)
      if (crearTernerosAlPie && (l.criaCaravana || l.criaFechaNacimiento)) {
        const caravanaCria = l.criaCaravana || `CRIA-${l.vid}`;
        const actualesPostMadre = ganaderiaService.getAnimales();
        const yaExisteCria = actualesPostMadre.some(
          (a) =>
            a.caravana_visual === caravanaCria &&
            a.madre_caravana === (l.vid || l.eid)
        );
        if (!yaExisteCria) {
          const esHembra = l.criaSexo === 'Hembra';
          const catCria = esHembra ? catTernera : catTernero;
          ganaderiaService.saveAnimal({
            id: `cria_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            tenant_id: 'default',
            caravana_visual: caravanaCria,
            categoria_id: catCria?.id || '',
            categoria_nombre: esHembra ? 'Ternera' : 'Ternero',
            factor_ev: catCria?.factor_ev || 0.5,
            rodeo_id: rodeoSeleccionado || undefined,
            rodeo_nombre: rodObj?.nombre,
            potrero_id: potreroSeleccionado || undefined,
            potrero_nombre: potObj?.nombre,
            raza: l.raza,
            sexo: l.criaSexo || 'Indefinido',
            fecha_nacimiento: l.criaFechaNacimiento,
            peso_actual_kg: l.criaPesoNacerKg || 30,
            fecha_ultima_pesada: l.criaFechaNacimiento || l.fechaLectura,
            gdp_historica_kg_dia: 0,
            estado: 'Activo',
            origen: 'Propio (Nacido)',
            madre_caravana: l.vid || l.eid,
            padre_caravana: l.toroIatf || l.padreRepaso || undefined,
            notas: `Cría al pie importada de ${nombreArchivo} (Madre RP: ${l.rp || l.vid})`,
          });
          ternerosCreados++;
        }
      }
    });

    setConsolidadoExitoso(true);
    setResumenConsolidadoXlsx(
      `${madresProcesadas} madres actualizadas/creadas` +
        (ternerosCreados > 0 ? ` + ${ternerosCreados} terneros vinculados` : '')
    );
    onLecturaConsolidada?.();
  };

  const handleProcesar = () => {
    if (!csvText.trim()) return;
    const res = ganaderiaService.parsearLecturaBastones(csvText);
    setResultadoParser(res);
    setConsolidadoExitoso(false);
  };

  const handleConsolidarEnStock = () => {
    if (!resultadoParser || resultadoParser.lecturas.length === 0) return;

    const categorias = ganaderiaService.getCategorias();
    const catDefault = categorias[0]?.id || '';

    resultadoParser.lecturas.forEach(l => {
      const animalesActuales = ganaderiaService.getAnimales();
      const eidKey = l.eid.replace(/\s+/g, '');
      const exist = animalesActuales.find(a =>
        (eidKey && a.caravana_rfid?.replace(/\s+/g, '') === eidKey) ||
        (l.vid && a.caravana_visual === l.vid)
      );

      if (exist) {
        // Primero actualizar metadatos operativos y ubicación del animal existente
        const actualizado: Animal = {
          ...exist,
          condicion_corporal: l.condicion ?? exist.condicion_corporal,
          tacto: l.tacto ?? exist.tacto,
          advertencia: l.advertencia ?? exist.advertencia,
          notas: l.nota ?? exist.notas,
          rodeo_id: rodeoSeleccionado || exist.rodeo_id,
          potrero_id: potreroSeleccionado || exist.potrero_id
        };
        ganaderiaService.saveAnimal(actualizado);

        // Luego registrar la pesada para que actualice peso_actual_kg, fecha y GDP sin ser sobrescrito
        if (l.peso && l.peso > 0) {
          ganaderiaService.registrarPesada({
            animal_id: actualizado.id,
            fecha: l.fecha,
            hora: l.hora,
            peso_kg: l.peso,
            condicion_corporal: l.condicion,
            tacto: l.tacto,
            origen_pesada: 'Bastón RFID Tru-Test'
          });
        }
      } else {
        // Dar de alta nuevo animal registrado por la manga (guardando peso detectado directamente)
        const pesoInicial = l.peso && l.peso > 0 ? l.peso : 0;
        const nuevo: Animal = {
          id: `animal_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
          tenant_id: 'default',
          caravana_rfid: l.eid,
          caravana_visual: l.vid,
          categoria_id: catDefault,
          rodeo_id: rodeoSeleccionado,
          potrero_id: potreroSeleccionado,
          raza: 'Hereford',
          sexo: 'Hembra',
          peso_actual_kg: pesoInicial,
          condicion_corporal: l.condicion,
          tacto: l.tacto,
          advertencia: l.advertencia,
          fecha_ultima_pesada: pesoInicial > 0 ? l.fecha : undefined,
          hora_ultima_pesada: l.hora,
          gdp_historica_kg_dia: 0,
          estado: 'Activo',
          origen: 'Propio (Nacido)',
          notas: l.nota
        };
        ganaderiaService.saveAnimal(nuevo);

        if (pesoInicial > 0) {
          ganaderiaService.registrarPesada({
            animal_id: nuevo.id,
            fecha: l.fecha,
            hora: l.hora,
            peso_kg: pesoInicial,
            condicion_corporal: l.condicion,
            tacto: l.tacto,
            origen_pesada: 'Bastón RFID Tru-Test'
          });
        }
      }
    });

    setConsolidadoExitoso(true);
    onLecturaConsolidada?.();
  };

  return (
    <div className="space-y-6">
      {/* HEADER DE INGESTA */}
      <div className="bg-[#FFFFFF] p-5 rounded-2xl border border-[#DDDCD1] shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Cpu className="w-5 h-5 text-[#83A653]" />
            <h3 className="text-lg font-bold text-[#24382C]">Ingesta de Archivo Oficial Tru-Test</h3>
          </div>
          <p className="text-xs text-[#74796D] mt-0.5">
            Parser de alta fidelidad para sesiones de balanza y bastón Tru-Test (columnas: EID, VID, Date, Time, Condición, Tacto, NOTA).
          </p>
        </div>

        {/* BOTONES DE ARCHIVO DE REFERENCIA REAL */}
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          <button
            onClick={cargarMuestraSesion4}
            className="text-xs font-bold text-[#24382C] hover:text-white hover:bg-[#536747] px-3 py-1.5 bg-[#F7F7F2] border border-[#DDDCD1] rounded-xl transition-colors flex items-center gap-1.5 shadow-sm"
            title="Cargar archivo real de pesadas Sesion4.csv"
          >
            <Scale className="w-3.5 h-3.5 text-[#83A653]" />
            Cargar Sesión 4 (Pesadas)
          </button>
          <button
            onClick={cargarMuestraColocVq}
            className="text-xs font-bold text-[#24382C] hover:text-white hover:bg-[#536747] px-3 py-1.5 bg-[#F7F7F2] border border-[#DDDCD1] rounded-xl transition-colors flex items-center gap-1.5 shadow-sm"
            title="Cargar archivo real de tacto y condición COLOC_VQ.csv"
          >
            <Heart className="w-3.5 h-3.5 text-[#C65B50]" />
            Cargar Tacto / Colocación VQ
          </button>
        </div>
      </div>

      {/* ZONA DE CARGA Y PARSEO */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* PANEL IZQUIERDO: CONFIGURACIÓN DE MANGA & SUBIDA */}
        <div className="bg-[#FFFFFF] rounded-2xl border border-[#DDDCD1] p-5 shadow-sm space-y-4">
          <h4 className="font-bold text-sm text-[#24382C] pb-2 border-b border-[#DDDCD1]">
            1. Destino de los Animales Leídos
          </h4>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold text-[#343B2D] mb-1">Rodeo Asignado</label>
              <select
                value={rodeoSeleccionado}
                onChange={e => setRodeoSeleccionado(e.target.value)}
                className="w-full px-3 py-2 border border-[#DDDCD1] rounded-lg focus:outline-none focus:border-[#83A653]"
              >
                {rodeos.map(r => (
                  <option key={r.id} value={r.id}>{r.nombre}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-[#343B2D] mb-1">Lote Post-Manga</label>
              <select
                value={potreroSeleccionado}
                onChange={e => setPotreroSeleccionado(e.target.value)}
                className="w-full px-3 py-2 border border-[#DDDCD1] rounded-lg focus:outline-none focus:border-[#83A653]"
              >
                {potreros.map(p => (
                  <option key={p.id} value={p.id}>{p.nombre}</option>
                ))}
              </select>
            </div>

            {/* Zona Dropfile */}
            <div className="mt-4 pt-4 border-t border-[#DDDCD1]">
              <label className="block font-semibold text-[#343B2D] mb-2">
                Subir Archivo Tru-Test (.csv) o Planilla Rodeo Cría / IATF (.xlsx)
              </label>
              <div className="border-2 border-dashed border-[#DDDCD1] hover:border-[#83A653] rounded-xl p-4 text-center cursor-pointer bg-[#F7F7F2]/50 transition-colors relative">
                <input
                  type="file"
                  accept=".csv,.txt,.tsv,.xlsx"
                  onChange={handleFileUpload}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
                <UploadCloud className="w-8 h-8 text-[#83A653] mx-auto mb-2" />
                <span className="text-xs font-bold text-[#24382C] block">
                  {nombreArchivo || 'Arrastre su archivo .csv o .xlsx aquí'}
                </span>
                <span className="text-[10px] text-[#74796D] block mt-1">
                  Soporta sesiones Tru-Test (.csv) y planillas de Cría/IATF/Bastón (.xlsx)
                </span>
              </div>
            </div>

            {resultadoXlsx && resultadoXlsx.hojasDisponibles.length > 1 && (
              <div>
                <label className="block font-semibold text-[#343B2D] mb-1">Hoja del Excel (.xlsx)</label>
                <select
                  value={resultadoXlsx.hojaSeleccionada}
                  onChange={(e) => handleCambiarHojaXlsx(e.target.value)}
                  className="w-full px-3 py-2 border border-[#DDDCD1] rounded-lg focus:outline-none focus:border-[#83A653] font-mono"
                >
                  {resultadoXlsx.hojasDisponibles.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {resultadoXlsx && (
              <label className="flex items-start gap-2 p-2.5 rounded-xl bg-[#F7F7F2] border border-[#DDDCD1] cursor-pointer">
                <input
                  type="checkbox"
                  checked={crearTernerosAlPie}
                  onChange={(e) => setCrearTernerosAlPie(e.target.checked)}
                  className="mt-0.5 accent-[#83A653]"
                />
                <span className="text-[11px] text-[#24382C] leading-snug">
                  <strong>Generar terneros al pie vinculados a su madre</strong> (usa columnas FN, PESO, SEXO y N° CARAVAN sin pisar el peso de la vaca).
                </span>
              </label>
            )}

            {errorCarga && (
              <div className="p-2.5 rounded-xl bg-[#C65B50]/10 border border-[#C65B50]/40 text-[#C65B50] text-[11px] font-semibold">
                {errorCarga}
              </div>
            )}

            <button
              onClick={handleProcesar}
              disabled={!csvText.trim()}
              className="w-full py-2.5 bg-[#83A653] hover:bg-[#536747] disabled:bg-gray-300 text-white font-bold rounded-xl text-xs transition-colors shadow-sm flex items-center justify-center gap-1.5 mt-2"
            >
              <Cpu className="w-4 h-4" />
              Re-analizar Archivo
            </button>
          </div>
        </div>

        {/* PANEL CENTRAL Y DERECHO: RESULTADOS & AUDITORÍA PREVENTIVA */}
        <div className="lg:col-span-2 space-y-4">
          {resultadoXlsx ? (
            <div className="space-y-4">
              {/* RESUMEN REPRODUCTIVO DEL EXCEL */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div className="bg-white p-3 rounded-xl border border-[#DDDCD1] text-center">
                  <span className="text-[10px] uppercase font-bold text-[#74796D] block">Madres</span>
                  <span className="text-lg font-black font-mono text-[#24382C]">{resultadoXlsx.resumen.totalMadres}</span>
                </div>
                <div className="bg-white p-3 rounded-xl border border-[#DDDCD1] text-center">
                  <span className="text-[10px] uppercase font-bold text-[#74796D] block">Con IATF</span>
                  <span className="text-lg font-black font-mono text-[#52849A]">{resultadoXlsx.resumen.conIatf}</span>
                </div>
                <div className="bg-white p-3 rounded-xl border border-[#DDDCD1] text-center">
                  <span className="text-[10px] uppercase font-bold text-[#74796D] block">Preñadas (Eco P)</span>
                  <span className="text-lg font-black font-mono text-[#38845A]">{resultadoXlsx.resumen.prenadasEco}</span>
                </div>
                <div className="bg-white p-3 rounded-xl border border-[#DDDCD1] text-center">
                  <span className="text-[10px] uppercase font-bold text-[#74796D] block">Vacías (Eco V)</span>
                  <span className="text-lg font-black font-mono text-[#C65B50]">{resultadoXlsx.resumen.vaciasEco}</span>
                </div>
                <div className="bg-white p-3 rounded-xl border border-[#DDDCD1] text-center">
                  <span className="text-[10px] uppercase font-bold text-[#74796D] block">Terneros al pie</span>
                  <span className="text-lg font-black font-mono text-[#83A653]">{resultadoXlsx.resumen.conTerneroAlPie}</span>
                </div>
              </div>

              {/* ALERTA DE INCONSISTENCIAS XLSX (FN-3.5) */}
              {resultadoXlsx.inconsistencias.length > 0 ? (
                <div className="bg-[#C65B50]/10 border border-[#C65B50]/30 rounded-2xl p-4">
                  <div className="flex items-center gap-2 mb-2 text-[#C65B50]">
                    <ShieldAlert className="w-5 h-5 font-bold" />
                    <h4 className="font-bold text-sm">
                      FN-3.5: Auditoría de Planilla Excel ({resultadoXlsx.inconsistencias.length} alertas detectadas)
                    </h4>
                  </div>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {resultadoXlsx.inconsistencias.map((inc, i) => (
                      <div key={i} className="bg-white p-2 rounded-xl border border-[#C65B50]/30 flex items-start gap-2 text-xs">
                        <AlertTriangle className="w-4 h-4 text-[#C65B50] flex-shrink-0 mt-0.5" />
                        <div>
                          <span className="font-bold font-mono text-[#24382C] mr-2">[{inc.caravana}]</span>
                          <span className="text-[#343B2D]">{inc.descripcion}</span>
                          {inc.fila && <span className="text-[10px] text-[#74796D] ml-2">(Fila {inc.fila})</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="bg-[#38845A]/10 border border-[#38845A]/30 rounded-2xl p-4 flex items-center gap-3">
                  <CheckCircle2 className="w-5 h-5 text-[#38845A]" />
                  <div>
                    <h4 className="font-bold text-xs text-[#38845A]">Planilla de Cría Verificada</h4>
                    <p className="text-[11px] text-[#343B2D]">
                      Se leyeron {resultadoXlsx.lecturas.length} vacas madres sin inconsistencias críticas.
                    </p>
                  </div>
                </div>
              )}

              {/* TABLA DE VISTA PREVIA XLSX */}
              <div className="bg-[#FFFFFF] rounded-2xl border border-[#DDDCD1] p-4 shadow-sm">
                <div className="flex flex-wrap justify-between items-center gap-2 mb-3">
                  <div>
                    <h4 className="font-bold text-xs text-[#24382C] uppercase tracking-wider flex items-center gap-1.5">
                      <FileSpreadsheet className="w-4 h-4 text-[#83A653]" />
                      Planilla Rodeo Cría / IATF — Hoja "{resultadoXlsx.hojaSeleccionada}" ({resultadoXlsx.lecturas.length} madres)
                    </h4>
                    <span className="text-[11px] text-[#74796D]">{nombreArchivo}</span>
                  </div>

                  {!consolidadoExitoso ? (
                    <button
                      onClick={handleConsolidarXlsxEnStock}
                      className="px-4 py-2 bg-[#24382C] hover:bg-[#38845A] text-white text-xs font-bold rounded-xl transition-all shadow-sm flex items-center gap-1.5"
                    >
                      <Database className="w-3.5 h-3.5" />
                      Consolidar Madres{crearTernerosAlPie ? ' y Terneros' : ''} en Stock
                    </button>
                  ) : (
                    <span className="px-3 py-1.5 bg-[#38845A]/15 text-[#38845A] font-bold text-xs rounded-xl flex items-center gap-1.5">
                      <Check className="w-4 h-4" />
                      {resumenConsolidadoXlsx || 'Consolidado'}
                    </span>
                  )}
                </div>

                <div className="overflow-x-auto max-h-80">
                  <table className="w-full text-left text-xs text-[#343B2D]">
                    <thead className="bg-[#F7F7F2] text-[#74796D] uppercase text-[10px] tracking-wider sticky top-0 border-b border-[#DDDCD1]">
                      <tr>
                        <th className="py-2 px-2.5">Vaca (VID / RP)</th>
                        <th className="py-2 px-2.5">Raza</th>
                        <th className="py-2 px-2.5">IATF / Toro</th>
                        <th className="py-2 px-2.5 text-center">Eco</th>
                        <th className="py-2 px-2.5">IATF Actual</th>
                        <th className="py-2 px-2.5">Ternero al Pie (Carav / FN / Peso)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DDDCD1]">
                      {resultadoXlsx.lecturas.slice(0, 80).map((lec, idx) => (
                        <tr key={idx} className="hover:bg-[#F7F7F2]/60">
                          <td className="py-2 px-2.5">
                            <span className="px-1.5 py-0.5 bg-[#E9E5D9] rounded font-mono font-bold text-[#24382C] text-[11px]">
                              {lec.vid}
                            </span>
                            {lec.rp && (
                              <span className="ml-1.5 text-[10px] font-mono text-[#536747] font-bold">
                                RP {lec.rp}
                              </span>
                            )}
                            <span className="block text-[9px] font-mono text-[#74796D]">{lec.eid}</span>
                          </td>
                          <td className="py-2 px-2.5 text-[11px] font-semibold">{lec.raza}</td>
                          <td className="py-2 px-2.5 text-[11px]">
                            {lec.toroIatf ? (
                              <span className="font-bold text-[#24382C]">{lec.toroIatf}</span>
                            ) : (
                              <span className="text-gray-400">—</span>
                            )}
                            {lec.iatfEstado && (
                              <span className="block text-[10px] text-[#74796D]">IATF: {lec.iatfEstado}</span>
                            )}
                          </td>
                          <td className="py-2 px-2.5 text-center">
                            {lec.ecoDiagnostico ? (
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  lec.ecoDiagnostico === 'P'
                                    ? 'bg-[#38845A]/15 text-[#38845A]'
                                    : 'bg-[#C65B50]/15 text-[#C65B50]'
                                }`}
                              >
                                {lec.ecoDiagnostico === 'P' ? 'Preñada' : lec.ecoDiagnostico === 'V' ? 'Vacía' : lec.ecoDiagnostico}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-2 px-2.5 text-[11px] font-bold text-[#52849A]">
                            {lec.iatfCampanaActual || '—'}
                          </td>
                          <td className="py-2 px-2.5 text-[11px] font-mono">
                            {lec.criaCaravana || lec.criaFechaNacimiento ? (
                              <span>
                                <strong>#{lec.criaCaravana || 's/n'}</strong> ({lec.criaSexo === 'Hembra' ? 'H' : lec.criaSexo === 'Macho' ? 'M' : '?'})
                                {lec.criaPesoNacerKg ? ` • ${lec.criaPesoNacerKg} kg` : ''}
                                {lec.criaFechaNacimiento ? ` • ${lec.criaFechaNacimiento}` : ''}
                              </span>
                            ) : (
                              <span className="text-gray-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {resultadoXlsx.lecturas.length > 80 && (
                    <p className="text-[10px] text-[#74796D] text-center py-2">
                      Mostrando las primeras 80 de {resultadoXlsx.lecturas.length} madres (todas se consolidarán al confirmar).
                    </p>
                  )}
                </div>
              </div>
            </div>
          ) : resultadoParser ? (
            <div className="space-y-4">
              {/* ALERTA DE INCONSISTENCIAS (FN-3.5) */}
              {resultadoParser.inconsistencias.length > 0 ? (
                <div className="bg-[#C65B50]/10 border border-[#C65B50]/30 rounded-2xl p-4">
                  <div className="flex items-center gap-2 mb-2 text-[#C65B50]">
                    <ShieldAlert className="w-5 h-5 font-bold" />
                    <h4 className="font-bold text-sm">
                      Auditoría de Inconsistencias ({resultadoParser.inconsistencias.length} detectadas)
                    </h4>
                  </div>
                  <div className="space-y-2 max-h-40 overflow-y-auto">
                    {resultadoParser.inconsistencias.map((inc, i) => (
                      <div key={i} className="bg-white p-2.5 rounded-xl border border-[#C65B50]/30 flex items-start gap-2 text-xs">
                        <AlertTriangle className="w-4 h-4 text-[#C65B50] flex-shrink-0 mt-0.5" />
                        <div>
                          <span className="font-bold font-mono text-[#24382C] mr-2">[{inc.caravana}]</span>
                          <span className="text-[#343B2D]">{inc.descripcion}</span>
                          {inc.fila && <span className="text-[10px] text-[#74796D] ml-2">(Fila {inc.fila})</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="bg-[#38845A]/10 border border-[#38845A]/30 rounded-2xl p-4 flex items-center gap-3">
                  <CheckCircle2 className="w-5 h-5 text-[#38845A]" />
                  <div>
                    <h4 className="font-bold text-xs text-[#38845A]">Lectura Verificada: Archivo Válido</h4>
                    <p className="text-[11px] text-[#343B2D]">
                      Se reconocieron correctamente {resultadoParser.lecturas.length} registros sin inconsistencias críticas.
                    </p>
                  </div>
                </div>
              )}

              {/* TABLA DE LECTURAS DETECTADAS */}
              <div className="bg-[#FFFFFF] rounded-2xl border border-[#DDDCD1] p-4 shadow-sm">
                <div className="flex justify-between items-center mb-3">
                  <div>
                    <h4 className="font-bold text-xs text-[#24382C] uppercase tracking-wider">
                      Registros Parseados ({resultadoParser.lecturas.length} animales)
                    </h4>
                    <span className="text-[11px] text-[#74796D]">{nombreArchivo}</span>
                  </div>

                  {!consolidadoExitoso ? (
                    <button
                      onClick={handleConsolidarEnStock}
                      className="px-4 py-2 bg-[#24382C] hover:bg-[#343B2D] text-white text-xs font-bold rounded-xl transition-all shadow-sm flex items-center gap-1.5"
                    >
                      <Database className="w-3.5 h-3.5" />
                      Consolidar en Stock e Historial
                    </button>
                  ) : (
                    <span className="px-3 py-1.5 bg-[#38845A]/15 text-[#38845A] font-bold text-xs rounded-xl flex items-center gap-1.5">
                      <Check className="w-4 h-4" />
                      {resultadoParser.lecturas.length} Animales Consolidados
                    </span>
                  )}
                </div>

                <div className="overflow-x-auto max-h-80">
                  <table className="w-full text-left text-xs text-[#343B2D]">
                    <thead className="bg-[#F7F7F2] text-[#74796D] uppercase text-[10px] tracking-wider sticky top-0 border-b border-[#DDDCD1]">
                      <tr>
                        <th className="py-2.5 px-3">EID (RFID)</th>
                        <th className="py-2.5 px-3">VID (Caravana)</th>
                        <th className="py-2.5 px-3">Fecha y Hora</th>
                        <th className="py-2.5 px-3 text-right">Peso (kg)</th>
                        <th className="py-2.5 px-3 text-center">Condición</th>
                        <th className="py-2.5 px-3">Tacto</th>
                        <th className="py-2.5 px-3">Notas</th>
                        {!consolidadoExitoso && <th className="py-2.5 px-3 text-center">Acciones</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DDDCD1]">
                      {resultadoParser.lecturas.map((lec, idx) => {
                        const isEditing = editingIdx === idx;
                        return (
                        <tr key={idx} className="hover:bg-[#F7F7F2]/60">
                          <td className="py-2 px-3 font-mono text-[#536747] font-semibold">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editDraft.eid || ''}
                                onChange={(e) => setEditDraft({ ...editDraft, eid: e.target.value })}
                                className="w-36 px-1.5 py-1 text-[11px] font-mono border border-[#83A653] rounded bg-white"
                              />
                            ) : (
                              lec.eid
                            )}
                          </td>
                          <td className="py-2 px-3 font-bold text-[#24382C]">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editDraft.vid || ''}
                                onChange={(e) => setEditDraft({ ...editDraft, vid: e.target.value })}
                                className="w-20 px-1.5 py-1 text-[11px] font-mono border border-[#83A653] rounded bg-white"
                              />
                            ) : (
                              <span className="px-2 py-0.5 bg-[#E9E5D9] rounded font-mono text-xs">
                                {lec.vid}
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-[#74796D] font-mono text-[11px]">
                            {lec.fecha} {lec.hora ? `• ${lec.hora}` : ''}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold">
                            {isEditing ? (
                              <input
                                type="number"
                                step="0.5"
                                value={editDraft.peso ?? ''}
                                onChange={(e) => setEditDraft({ ...editDraft, peso: e.target.value ? Number(e.target.value) : undefined })}
                                className="w-20 px-1.5 py-1 text-[11px] font-mono text-right border border-[#83A653] rounded bg-white"
                              />
                            ) : lec.peso ? (
                              <span className="text-[#24382C] font-extrabold">{lec.peso} kg</span>
                            ) : (
                              <span className="text-gray-400 italic">-</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-center font-mono">
                            {isEditing ? (
                              <input
                                type="number"
                                step="0.5"
                                value={editDraft.condicion ?? ''}
                                onChange={(e) => setEditDraft({ ...editDraft, condicion: e.target.value ? Number(e.target.value) : undefined })}
                                className="w-16 px-1.5 py-1 text-[11px] font-mono text-center border border-[#83A653] rounded bg-white"
                              />
                            ) : lec.condicion ? (
                              <span className="px-2 py-0.5 bg-[#B6A77D]/20 text-[#343B2D] rounded-full font-bold">
                                {lec.condicion}
                              </span>
                            ) : '-'}
                          </td>
                          <td className="py-2 px-3">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editDraft.tacto || ''}
                                onChange={(e) => setEditDraft({ ...editDraft, tacto: e.target.value })}
                                placeholder="PRENADA / VACIA"
                                className="w-24 px-1.5 py-1 text-[11px] border border-[#83A653] rounded bg-white"
                              />
                            ) : lec.tacto ? (
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${lec.tacto === 'PRENADA' ? 'bg-[#38845A]/15 text-[#38845A]' :
                                  lec.tacto === 'CICLICA' ? 'bg-[#52849A]/15 text-[#52849A]' :
                                    'bg-[#C65B50]/15 text-[#C65B50]'
                                }`}>
                                {lec.tacto}
                              </span>
                            ) : '-'}
                          </td>
                          <td className="py-2 px-3 text-[#74796D] text-[11px]">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editDraft.nota || ''}
                                onChange={(e) => setEditDraft({ ...editDraft, nota: e.target.value })}
                                className="w-28 px-1.5 py-1 text-[11px] border border-[#83A653] rounded bg-white"
                              />
                            ) : (
                              lec.nota || lec.advertencia || '-'
                            )}
                          </td>
                          {!consolidadoExitoso && (
                            <td className="py-2 px-3 text-center">
                              {isEditing ? (
                                <div className="flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleGuardarEdicionLectura(idx)}
                                    title="Guardar cambio"
                                    className="p-1 rounded bg-[#83A653] text-white hover:bg-[#536747]"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => { setEditingIdx(null); setEditDraft({}); }}
                                    title="Cancelar"
                                    className="p-1 rounded bg-[#E9E5D9] text-[#343B2D] hover:bg-[#DDDCD1]"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleIniciarEdicionLectura(idx, lec)}
                                    title="Editar registro antes de consolidar"
                                    className="p-1 rounded text-[#74796D] hover:text-[#24382C] hover:bg-[#E9E5D9]"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleEliminarLectura(idx)}
                                    title="Eliminar registro antes de consolidar"
                                    className="p-1 rounded text-[#74796D] hover:text-[#C65B50] hover:bg-[#C65B50]/10"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-[#FFFFFF] rounded-2xl border border-dashed border-[#DDDCD1] p-12 text-center text-[#74796D]">
              <Cpu className="w-12 h-12 text-[#B6A77D] mx-auto mb-3" />
              <h4 className="font-bold text-sm text-[#24382C] mb-1">Sin archivo cargado</h4>
              <p className="text-xs max-w-sm mx-auto mb-4">
                Haga clic arriba en <b>"Cargar Sesión 4 (Pesadas)"</b> o <b>"Cargar Tacto / Colocación VQ"</b> para ver la ingesta oficial, o arrastre su archivo .csv de balanza o bastón.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
