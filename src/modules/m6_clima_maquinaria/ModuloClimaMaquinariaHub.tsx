// ==============================================================================
// LANDA360: MÓDULO 6 - HUB CLIMA, LLUVIAS 12M, MAQUINARIA & NÓMINA ART (FN-6.1 A FN-6.8)
// Bloque A: Pluviometría Offline, Eventos Adversos y Pronóstico Open-Meteo
// Bloque B: Parque de Maquinaria Propia, Horómetros Monótonos y Service Preventivo
// Bloque C: Nómina de Personal y Prestadores con Alerta de ART Vencida
// ==============================================================================

import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { ModuleHeaderNav } from '../../components/ModuleHeaderNav';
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
  requestedTab?: string;
  requestedTabSeq?: number;
}

type TabM6 = 'pluviometro' | 'eventos' | 'pronostico' | 'maquinaria' | 'nomina';

export const ModuloClimaMaquinariaHub: React.FC<Props> = ({
  canViewFinancials = true,
  requestedTab,
  requestedTabSeq,
}) => {
  const { tenant } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [activeTab, setActiveTab] = useState<TabM6>('pluviometro');

  useEffect(() => {
    if (
      requestedTab &&
      ['pluviometro', 'eventos', 'pronostico', 'maquinaria', 'nomina'].includes(requestedTab)
    ) {
      setActiveTab(requestedTab as TabM6);
    }
  }, [requestedTab, requestedTabSeq]);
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
      {/* HEADER Y NAVEGACIÓN UNIFICADA M6 */}
      <ModuleHeaderNav<TabM6>
        icon={CloudRain}
        title="Clima, Maquinaria & Nómina"
        subtitle="Pluviómetro offline 12M, eventos adversos, pronóstico Open-Meteo, mantenimiento por horómetro y control ART."
        rightSlot={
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
        }
        activeTab={activeTab}
        onTabChange={setActiveTab}
        groups={[
          {
            id: 'clima',
            label: 'Clima',
            tabs: [
              { id: 'pluviometro', label: 'Lluvias 12M', icon: CloudRain },
              { id: 'eventos', label: 'Eventos Adversos', icon: CloudLightning },
              { id: 'pronostico', label: 'Pronóstico 7d', icon: Sun },
            ],
          },
          {
            id: 'flota',
            label: 'Flota',
            tabs: [
              {
                id: 'maquinaria',
                label: 'Maquinaria & Service',
                icon: Wrench,
                badge: alertasServiceTotal > 0 ? alertasServiceTotal : undefined,
              },
            ],
          },
          {
            id: 'rrhh',
            label: 'RRHH',
            tabs: [
              {
                id: 'nomina',
                label: 'Nómina & ART',
                icon: Users,
                badge: resumen.prestadoresArtVencida > 0 ? resumen.prestadoresArtVencida : undefined,
              },
            ],
          },
        ]}
      >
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
      </ModuleHeaderNav>
    </div>
  );
};
