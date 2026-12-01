// ==============================================================================
// LANDA360: MÓDULO 6 - HUB CLIMA, LLUVIAS 12M, MAQUINARIA & NÓMINA ART (FN-6.1 A FN-6.8)
// Bloque A: Pluviometría Offline, Eventos Adversos y Pronóstico Open-Meteo
// Bloque B: Parque de Maquinaria Propia, Horómetros Monótonos y Service Preventivo
// Bloque C: Nómina de Personal y Prestadores con Alerta de ART Vencida
// ==============================================================================

import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { climaMaquinariaService } from '../../services/climaMaquinariaService';
import { PluviometroLluviasView } from './PluviometroLluviasView';
import { EventosAdversosView } from './EventosAdversosView';
import { PronosticoCoordenadasView } from './PronosticoCoordenadasView';
import { ParqueMaquinariaView } from './ParqueMaquinariaView';
import { NominaPrestadoresView } from './NominaPrestadoresView';
import { ResumenM6Dashboard } from '../../types/climaMaquinaria';
import {
  CloudRain,
  CloudLightning,
  Sun,
  Wrench,
  Users,
  WifiOff,
} from 'lucide-react';

interface Props {
  canViewFinancials?: boolean;
}

type TabM6 = 'pluviometro' | 'eventos' | 'pronostico' | 'maquinaria' | 'nomina';

export const ModuloClimaMaquinariaHub: React.FC<Props> = ({ canViewFinancials = true }) => {
  const { tenant } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [activeTab, setActiveTab] = useState<TabM6>('pluviometro');
  const [refreshKey, setRefreshKey] = useState(0);
  const [resumen, setResumen] = useState<ResumenM6Dashboard>({
    lluviaUltimos30DiasMm: 0,
    lluviaAcumulada12mMm: 0,
    pendientesSyncOffline: 0,
    maquinasTotal: 0,
    maquinasServiceVencido: 0,
    maquinasServiceProximo: 0,
    prestadoresArtVencida: 0,
    prestadoresArtPorVencer: 0,
  });

  useEffect(() => {
    climaMaquinariaService
      .obtenerResumenM6(tenantId)
      .then(setResumen)
      .catch(() => {});
  }, [tenantId, refreshKey]);

  const handleDataChange = () => setRefreshKey((prev) => prev + 1);
  const alertasServiceTotal = resumen.maquinasServiceVencido + resumen.maquinasServiceProximo;

  return (
    <div className="space-y-6">
      {/* HEADER PRINCIPAL M6 */}
      <div className="bg-[#FFFFFF] p-6 rounded-3xl border border-[#DDDCD1] shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-[#DDDCD1]">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#83A653]/15 text-[#38845A]">
                MÓDULO 6
              </span>
              <span className="text-xs text-[#74796D]">•</span>
              <span className="text-xs font-semibold text-[#536747]">
                8 Funcionalidades Activas (FN-6.1 a FN-6.8)
              </span>
            </div>
            <h1 className="text-2xl font-black text-[#24382C] tracking-tight">
              Clima, Pluviometría 12M, Maquinaria & Nómina Rural
            </h1>
            <p className="text-xs text-[#74796D] mt-1 max-w-2xl">
              Pluviómetro digital offline con comparativa vs media 10 años, siniestros climáticos, pronóstico Open-Meteo por coordenadas del campo, mantenimiento preventivo por horómetro y control legal de ART.
            </p>
          </div>

          {/* Resumen Rápido M6 */}
          <div className="flex flex-wrap items-center gap-3 bg-[#F7F7F2] px-4 py-2.5 rounded-2xl border border-[#DDDCD1] text-xs font-mono">
            <div>
              <span className="text-[9px] uppercase text-[#74796D] block">Lluvia 30d</span>
              <strong className="text-[#38845A]">{resumen.lluviaUltimos30DiasMm} mm</strong>
            </div>
            <div className="border-l border-[#DDDCD1] pl-3">
              <span className="text-[9px] uppercase text-[#74796D] block">Flota</span>
              <strong className="text-[#24382C]">{resumen.maquinasTotal} eq.</strong>
            </div>
            {resumen.pendientesSyncOffline > 0 && (
              <div className="border-l border-[#DDDCD1] pl-3 flex items-center gap-1 text-[#9A6F1F]">
                <WifiOff className="w-3.5 h-3.5" />
                <strong>{resumen.pendientesSyncOffline} offline</strong>
              </div>
            )}
          </div>
        </div>

        {/* BARRA DE NAVEGACIÓN AGRUPADA POR BLOQUES */}
        <div className="flex flex-wrap items-center gap-1.5 pt-4 text-xs font-bold">
          <span className="text-[10px] uppercase text-[#74796D] font-mono px-2 py-1 bg-[#E9E5D9] rounded-md mr-1">
            Bloque A: Clima
          </span>
          <button
            onClick={() => setActiveTab('pluviometro')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl transition-all ${
              activeTab === 'pluviometro'
                ? 'bg-[#83A653] text-white shadow-sm'
                : 'text-[#343B2D] hover:bg-[#F7F7F2]'
            }`}
          >
            <CloudRain className="w-3.5 h-3.5" />
            FN-6.1 & 6.2 Lluvias 12M
          </button>

          <button
            onClick={() => setActiveTab('eventos')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl transition-all ${
              activeTab === 'eventos'
                ? 'bg-[#83A653] text-white shadow-sm'
                : 'text-[#343B2D] hover:bg-[#F7F7F2]'
            }`}
          >
            <CloudLightning className="w-3.5 h-3.5" />
            FN-6.3 Granizo / Heladas
          </button>

          <button
            onClick={() => setActiveTab('pronostico')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl transition-all ${
              activeTab === 'pronostico'
                ? 'bg-[#83A653] text-white shadow-sm'
                : 'text-[#343B2D] hover:bg-[#F7F7F2]'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            FN-6.4 Pronóstico 7d
          </button>

          <span className="text-[10px] uppercase text-[#74796D] font-mono px-2 py-1 bg-[#E9E5D9] rounded-md mx-1">
            Bloque B: Flota
          </span>
          <button
            onClick={() => setActiveTab('maquinaria')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl transition-all ${
              activeTab === 'maquinaria'
                ? 'bg-[#83A653] text-white shadow-sm'
                : 'text-[#343B2D] hover:bg-[#F7F7F2]'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            FN-6.5 a 6.7 Maquinaria & Service
            {alertasServiceTotal > 0 && (
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] text-white font-mono ${
                  resumen.maquinasServiceVencido > 0 ? 'bg-[#C65B50]' : 'bg-[#D9A441]'
                }`}
              >
                {alertasServiceTotal}
              </span>
            )}
          </button>

          <span className="text-[10px] uppercase text-[#74796D] font-mono px-2 py-1 bg-[#E9E5D9] rounded-md mx-1">
            Bloque C: RRHH
          </span>
          <button
            onClick={() => setActiveTab('nomina')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl transition-all ${
              activeTab === 'nomina'
                ? 'bg-[#83A653] text-white shadow-sm'
                : 'text-[#343B2D] hover:bg-[#F7F7F2]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            FN-6.8 Nómina & ART
            {resumen.prestadoresArtVencida > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-[#C65B50] text-white font-mono">
                {resumen.prestadoresArtVencida}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* CONTENIDO DE PESTAÑA ACTIVA */}
      {activeTab === 'pluviometro' && (
        <PluviometroLluviasView key={`pluv-${refreshKey}`} onDataChange={handleDataChange} />
      )}
      {activeTab === 'eventos' && (
        <EventosAdversosView key={`ev-${refreshKey}`} onDataChange={handleDataChange} />
      )}
      {activeTab === 'pronostico' && <PronosticoCoordenadasView key={`pron-${refreshKey}`} />}
      {activeTab === 'maquinaria' && (
        <ParqueMaquinariaView
          key={`maq-${refreshKey}`}
          canViewFinancials={canViewFinancials}
          onDataChange={handleDataChange}
        />
      )}
      {activeTab === 'nomina' && (
        <NominaPrestadoresView key={`nom-${refreshKey}`} onDataChange={handleDataChange} />
      )}
    </div>
  );
};
