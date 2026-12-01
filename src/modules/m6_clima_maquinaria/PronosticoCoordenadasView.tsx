// ==============================================================================
// LANDA360: FN-6.4 - PRONÓSTICO METEOROLÓGICO POR COORDENADAS EXACTAS (OPEN-METEO)
// Localizado sobre el establecimiento (centroide KML M2, GPS o lat/lon manual)
// ==============================================================================

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { climaMaquinariaService } from '../../services/climaMaquinariaService';
import { PronosticoEstablecimiento, PluviometroEstacion } from '../../types/climaMaquinaria';
import {
  Sun,
  CloudRain,
  Wind,
  Thermometer,
  Droplets,
  MapPin,
  RefreshCw,
  Crosshair,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

export const PronosticoCoordenadasView: React.FC = () => {
  const { tenant } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [estacionPrincipal, setEstacionPrincipal] = useState<PluviometroEstacion | null>(null);
  const [latInput, setLatInput] = useState<string>('-35.47300');
  const [lonInput, setLonInput] = useState<string>('-60.71800');
  const [fuenteCoords, setFuenteCoords] = useState<string>('Coordenadas del campo');
  const [pronostico, setPronostico] = useState<PronosticoEstablecimiento | null>(null);
  const [cargando, setCargando] = useState<boolean>(true);
  const [gpsLoading, setGpsLoading] = useState<boolean>(false);
  const [msg, setMsg] = useState<string | null>(null);

  const consultarClima = useCallback(
    async (lat: number, lon: number, fuente: string, forzar = false) => {
      setCargando(true);
      const res = await climaMaquinariaService.obtenerPronosticoOpenMeteo(
        tenantId,
        lat,
        lon,
        fuente,
        forzar
      );
      setPronostico(res);
      setCargando(false);
    },
    [tenantId]
  );

  useEffect(() => {
    (async () => {
      const [pluvs, kmlCoords] = await Promise.all([
        climaMaquinariaService.obtenerPluviometros(tenantId),
        climaMaquinariaService.detectarCoordenadasDesdeLotesM2(tenantId),
      ]);
      const principal = pluvs[0] || null;
      setEstacionPrincipal(principal);

      const lat = principal?.latitud ?? kmlCoords.latitud;
      const lon = principal?.longitud ?? kmlCoords.longitud;
      const fuente = kmlCoords.fuente.includes('Centroide')
        ? kmlCoords.fuente
        : principal?.nombre || kmlCoords.fuente;

      setLatInput(lat.toFixed(5));
      setLonInput(lon.toFixed(5));
      setFuenteCoords(fuente);
      await consultarClima(lat, lon, fuente, false);
    })();
  }, [tenantId, consultarClima]);

  const handleAplicarCoordenadas = async (e: React.FormEvent) => {
    e.preventDefault();
    const lat = parseFloat(latInput);
    const lon = parseFloat(lonInput);
    if (isNaN(lat) || isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      setMsg('Ingresá coordenadas válidas (Latitud -90..90, Longitud -180..180).');
      return;
    }

    if (estacionPrincipal) {
      await climaMaquinariaService.guardarPluviometro(
        tenantId,
        {
          nombre: estacionPrincipal.nombre,
          ubicacion: estacionPrincipal.ubicacion,
          latitud: lat,
          longitud: lon,
          mediaMensual10a: estacionPrincipal.mediaMensual10a,
          esPrincipal: true,
        },
        estacionPrincipal.id
      );
    }
    const fuente = 'Coordenadas personalizadas del casco';
    setFuenteCoords(fuente);
    setMsg(`Ubicación guardada (${lat.toFixed(5)}, ${lon.toFixed(5)}). Pronóstico actualizado.`);
    await consultarClima(lat, lon, fuente, true);
  };

  const handleDetectarKml = async () => {
    const kml = await climaMaquinariaService.detectarCoordenadasDesdeLotesM2(tenantId);
    setLatInput(kml.latitud.toFixed(5));
    setLonInput(kml.longitud.toFixed(5));
    setFuenteCoords(kml.fuente);
    setMsg(`Coordenadas tomadas de: ${kml.fuente}.`);
    await consultarClima(kml.latitud, kml.longitud, kml.fuente, true);
  };

  const handleUsarGps = () => {
    if (!navigator.geolocation) {
      setMsg('Tu navegador no soporta geolocalización GPS.');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lon = Number(pos.coords.longitude.toFixed(5));
        setLatInput(lat.toFixed(5));
        setLonInput(lon.toFixed(5));
        setFuenteCoords('GPS del dispositivo en campo');
        setGpsLoading(false);
        setMsg(`Ubicación GPS detectada: ${lat}, ${lon}.`);
        await consultarClima(lat, lon, 'GPS del dispositivo en campo', true);
      },
      () => {
        setGpsLoading(false);
        setMsg('No se pudo obtener el permiso de ubicación GPS del navegador.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const ventanaBadge = (v: 'optima' | 'precaucion' | 'no_aplicar') => {
    if (v === 'optima')
      return { label: 'Pulverización Óptima', cls: 'bg-[#38845A]/15 text-[#38845A] border-[#38845A]/30' };
    if (v === 'precaucion')
      return { label: 'Precaución Viento/Lluvia', cls: 'bg-[#D9A441]/20 text-[#9A6F1F] border-[#D9A441]/40' };
    return { label: 'No Aplicar', cls: 'bg-[#C65B50]/15 text-[#C65B50] border-[#C65B50]/30' };
  };

  const formatDia = (iso: string) => {
    const d = new Date(`${iso}T12:00:00`);
    return d.toLocaleDateString('es-AR', { weekday: 'short', day: '2-digit', month: 'short' });
  };

  return (
    <div className="space-y-6">
      {/* Configuración de Coordenadas Exactas del Campo */}
      <form
        onSubmit={handleAplicarCoordenadas}
        className="bg-white p-5 rounded-3xl border border-[#DDDCD1] shadow-sm space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <MapPin className="w-5 h-5 text-[#38845A]" />
              <h3 className="text-sm font-black text-[#24382C]">
                Pronóstico Meteorológico Localizado a 7 Días (FN-6.4 • Open-Meteo)
              </h3>
            </div>
            <p className="text-xs text-[#74796D] mt-0.5">
              Origen activo: <strong>{fuenteCoords}</strong> — consulta satelital puntual sobre el campo, no sobre la ciudad cabecera.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={handleDetectarKml}
              className="px-3 py-1.5 rounded-xl bg-[#F7F7F2] hover:bg-[#E9E5D9] border border-[#DDDCD1] font-bold text-[#24382C]"
            >
              Centroide KML (M2)
            </button>
            <button
              type="button"
              onClick={handleUsarGps}
              disabled={gpsLoading}
              className="px-3 py-1.5 rounded-xl bg-[#F7F7F2] hover:bg-[#E9E5D9] border border-[#DDDCD1] font-bold text-[#24382C] flex items-center gap-1"
            >
              <Crosshair className={`w-3.5 h-3.5 text-[#83A653] ${gpsLoading ? 'animate-spin' : ''}`} />
              Mi GPS
            </button>
            <button
              type="button"
              onClick={() => consultarClima(parseFloat(latInput), parseFloat(lonInput), fuenteCoords, true)}
              disabled={cargando}
              className="px-3 py-1.5 rounded-xl bg-[#24382C] hover:bg-[#38845A] text-white font-bold flex items-center gap-1"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${cargando ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end text-xs">
          <div className="sm:col-span-4">
            <label className="block font-bold text-[#24382C] mb-1">Latitud (WGS84)</label>
            <input
              type="number"
              step="0.00001"
              value={latInput}
              onChange={(e) => setLatInput(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
            />
          </div>
          <div className="sm:col-span-4">
            <label className="block font-bold text-[#24382C] mb-1">Longitud (WGS84)</label>
            <input
              type="number"
              step="0.00001"
              value={lonInput}
              onChange={(e) => setLonInput(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#DDDCD1] bg-[#F7F7F2] font-mono"
            />
          </div>
          <div className="sm:col-span-4">
            <button
              type="submit"
              className="w-full py-2 rounded-xl bg-[#83A653] hover:bg-[#38845A] text-white font-bold shadow-xs"
            >
              Fijar Coordenadas y Consultar
            </button>
          </div>
        </div>

        {msg && (
          <div className="p-2.5 rounded-xl bg-[#38845A]/10 border border-[#38845A]/25 text-xs text-[#24382C] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#38845A] shrink-0" />
            <span>{msg}</span>
          </div>
        )}
      </form>

      {/* Condiciones Actuales */}
      {pronostico && pronostico.temperaturaActualC != null && (
        <div className="bg-[#24382C] text-white p-5 rounded-3xl shadow-md flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#83A653]/25 flex items-center justify-center">
              <Sun className="w-7 h-7 text-[#83A653]" />
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase text-[#E9E5D9]/80 block">
                Condición Actual en {pronostico.latitud.toFixed(4)}, {pronostico.longitud.toFixed(4)}
              </span>
              <div className="text-3xl font-black font-mono">{pronostico.temperaturaActualC}°C</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs font-mono">
            <div className="flex items-center gap-2">
              <Droplets className="w-4 h-4 text-[#83A653]" />
              <div>
                <span className="text-[10px] text-[#E9E5D9]/70 block">Humedad Relativa</span>
                <strong>{pronostico.humedadActualPct ?? '—'}%</strong>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Wind className="w-4 h-4 text-[#83A653]" />
              <div>
                <span className="text-[10px] text-[#E9E5D9]/70 block">Viento Superficie</span>
                <strong>{pronostico.vientoActualKmh ?? '—'} km/h</strong>
              </div>
            </div>
            <div>
              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-white/10 border border-white/15">
                {pronostico.enVivo ? 'Open-Meteo en Vivo' : 'Caché Offline'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Tira Extendida de 7 Días */}
      {cargando ? (
        <div className="bg-white p-12 rounded-3xl border border-[#DDDCD1] text-center text-xs text-[#74796D]">
          Consultando pronóstico satelital Open-Meteo para las coordenadas del campo...
        </div>
      ) : !pronostico || pronostico.dias.length === 0 ? (
        <div className="bg-white p-10 rounded-3xl border border-[#DDDCD1] text-center space-y-2 text-xs text-[#74796D]">
          <AlertTriangle className="w-7 h-7 text-[#D9A441] mx-auto" />
          <p className="font-bold text-[#24382C]">Sin conexión para descargar el pronóstico de 7 días</p>
          <p>Al recuperar señal presioná "Actualizar" para cachear los próximos 7 días en el dispositivo.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
          {pronostico.dias.map((d, idx) => {
            const vb = ventanaBadge(d.ventanaPulverizacion);
            return (
              <div
                key={d.fecha}
                className={`bg-white p-4 rounded-2xl border shadow-sm flex flex-col justify-between gap-3 ${
                  idx === 0 ? 'border-[#83A653] ring-1 ring-[#83A653]/40' : 'border-[#DDDCD1]'
                }`}
              >
                <div>
                  <span className="text-[11px] font-black uppercase text-[#24382C] block capitalize">
                    {idx === 0 ? 'Hoy' : formatDia(d.fecha)}
                  </span>
                  <span className="text-[10px] font-mono text-[#74796D]">{d.fecha}</span>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#24382C]">
                    {d.lluviaMm > 0 || d.probLluviaPct >= 50 ? (
                      <CloudRain className="w-4 h-4 text-[#52849A] shrink-0" />
                    ) : (
                      <Sun className="w-4 h-4 text-[#D9A441] shrink-0" />
                    )}
                    <span className="leading-tight">{d.descripcion}</span>
                  </div>
                </div>

                <div className="space-y-1.5 text-[11px] font-mono border-t border-[#E9E5D9] pt-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[#74796D] flex items-center gap-1">
                      <Thermometer className="w-3 h-3" /> Mín/Máx
                    </span>
                    <strong className="text-[#24382C]">
                      {d.tempMinC}° / {d.tempMaxC}°
                    </strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#74796D] flex items-center gap-1">
                      <Droplets className="w-3 h-3" /> Lluvia
                    </span>
                    <strong className={d.lluviaMm > 0 ? 'text-[#52849A]' : 'text-[#74796D]'}>
                      {d.lluviaMm} mm ({d.probLluviaPct}%)
                    </strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#74796D] flex items-center gap-1">
                      <Wind className="w-3 h-3" /> Viento
                    </span>
                    <strong className="text-[#24382C]">{d.vientoMaxKmh} km/h</strong>
                  </div>
                </div>

                <div className={`text-[10px] font-bold text-center px-2 py-1 rounded-lg border ${vb.cls}`}>
                  {vb.label}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
