// ==============================================================================
// LANDA360: MÓDULO 4 - HUB STOCK DE GRANOS, INSUMOS & GALPÓN (FN-4.1 A FN-4.7)
// Bloque A: Acopio de Granos (Silos, Pizarra BCR, Mermas SAGyP)
// Bloque B: Galpón de Insumos (Existencias, PPP, Alertas M2, Auditoría Física)
// ==============================================================================

import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { stockService } from '../../services/stockService';
import { SilosAcopioView } from './SilosAcopioView';
import { ValuacionPizarraView } from './ValuacionPizarraView';
import { MovimientosCerealView } from './MovimientosCerealView';
import { GalponInsumosView } from './GalponInsumosView';
import { AlertasReposicionView } from './AlertasReposicionView';
import { AuditoriaGalponView } from './AuditoriaGalponView';
import {
  Warehouse,
  DollarSign,
  Truck,
  Package,
  AlertTriangle,
  ClipboardCheck,
} from 'lucide-react';

interface Props {
  canViewFinancials?: boolean;
}

type TabM4 = 'silos' | 'pizarra' | 'movimientos' | 'galpon' | 'alertas' | 'auditoria';

export const ModuloStockHub: React.FC<Props> = ({ canViewFinancials = true }) => {
  const { tenant } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [activeTab, setActiveTab] = useState<TabM4>('silos');
  const [selectedSiloForMov, setSelectedSiloForMov] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [badgeAlertas, setBadgeAlertas] = useState(0);

  useEffect(() => {
    stockService
      .obtenerInsumosConCompromiso(tenantId)
      .then((list) => {
        setBadgeAlertas(list.filter((i) => i.nivelAlerta !== 'ok').length);
      })
      .catch(() => {});
  }, [tenantId, refreshKey]);

  const handleDataChange = () => setRefreshKey((prev) => prev + 1);

  const irAMovimientosDeSilo = (siloId: string) => {
    setSelectedSiloForMov(siloId);
    setActiveTab('movimientos');
  };

  return (
    <div className="space-y-6">
      {/* HEADER PRINCIPAL M4 */}
      <div className="bg-[#FFFFFF] p-6 rounded-3xl border border-[#DDDCD1] shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-[#DDDCD1]">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#83A653]/15 text-[#38845A]">
                MÓDULO 4
              </span>
              <span className="text-xs text-[#74796D]">•</span>
              <span className="text-xs font-semibold text-[#536747]">7 Funcionalidades Activas (FN-4.1 a FN-4.7)</span>
            </div>
            <h1 className="text-2xl font-black text-[#24382C] tracking-tight">
              Stock de Granos, Silobolsas & Galpón de Insumos
            </h1>
            <p className="text-xs text-[#74796D] mt-1 max-w-2xl">
              Trazabilidad física de silos y silobolsas, valuación dinámica a Pizarra Rosario (BCR), mermas reglamentarias SAGyP, control de galpón por Costo Promedio Ponderado (PPP), alertas cruzadas con M2 y auditoría firmada.
            </p>
          </div>
        </div>

        {/* BARRA DE NAVEGACIÓN AGRUPADA POR BLOQUES */}
        <div className="flex flex-wrap items-center gap-1.5 pt-4 text-xs font-bold">
          {/* BLOQUE A: GRANOS */}
          <span className="text-[10px] uppercase text-[#74796D] font-mono px-2 py-1 bg-[#E9E5D9] rounded-md mr-1">
            Bloque A: Granos
          </span>
          <button
            onClick={() => setActiveTab('silos')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl transition-all ${
              activeTab === 'silos'
                ? 'bg-[#83A653] text-white shadow-sm'
                : 'text-[#343B2D] hover:bg-[#F7F7F2]'
            }`}
          >
            <Warehouse className="w-3.5 h-3.5" />
            FN-4.1 Silos & Bolsas
          </button>

          <button
            onClick={() => setActiveTab('pizarra')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl transition-all ${
              activeTab === 'pizarra'
                ? 'bg-[#83A653] text-white shadow-sm'
                : 'text-[#343B2D] hover:bg-[#F7F7F2]'
            }`}
          >
            <DollarSign className="w-3.5 h-3.5" />
            FN-4.2 Pizarra BCR
          </button>

          <button
            onClick={() => setActiveTab('movimientos')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl transition-all ${
              activeTab === 'movimientos'
                ? 'bg-[#83A653] text-white shadow-sm'
                : 'text-[#343B2D] hover:bg-[#F7F7F2]'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            FN-4.3 Movimientos & SAGyP
          </button>

          {/* BLOQUE B: GALPÓN */}
          <span className="text-[10px] uppercase text-[#74796D] font-mono px-2 py-1 bg-[#E9E5D9] rounded-md mx-1">
            Bloque B: Galpón
          </span>
          <button
            onClick={() => setActiveTab('galpon')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl transition-all ${
              activeTab === 'galpon'
                ? 'bg-[#83A653] text-white shadow-sm'
                : 'text-[#343B2D] hover:bg-[#F7F7F2]'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            FN-4.4 & 4.5 Galpón / PPP
          </button>

          <button
            onClick={() => setActiveTab('alertas')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl transition-all ${
              activeTab === 'alertas'
                ? 'bg-[#83A653] text-white shadow-sm'
                : 'text-[#343B2D] hover:bg-[#F7F7F2]'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            FN-4.6 Alertas & Reposición
            {badgeAlertas > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-[#C65B50] text-white font-mono">
                {badgeAlertas}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('auditoria')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl transition-all ${
              activeTab === 'auditoria'
                ? 'bg-[#83A653] text-white shadow-sm'
                : 'text-[#343B2D] hover:bg-[#F7F7F2]'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            FN-4.7 Auditoría Física
          </button>
        </div>
      </div>

      {/* CONTENIDO DE LA PESTAÑA ACTIVA */}
      {activeTab === 'silos' && (
        <SilosAcopioView
          key={`silos-${refreshKey}`}
          onNavigateMovimientos={irAMovimientosDeSilo}
          onDataChange={handleDataChange}
        />
      )}
      {activeTab === 'pizarra' && (
        <ValuacionPizarraView
          key={`pizarra-${refreshKey}`}
          canViewFinancials={canViewFinancials}
        />
      )}
      {activeTab === 'movimientos' && (
        <MovimientosCerealView
          key={`mov-${refreshKey}`}
          preselectedSiloId={selectedSiloForMov}
          onDataChange={handleDataChange}
        />
      )}
      {activeTab === 'galpon' && (
        <GalponInsumosView
          key={`galpon-${refreshKey}`}
          canViewFinancials={canViewFinancials}
          onDataChange={handleDataChange}
        />
      )}
      {activeTab === 'alertas' && (
        <AlertasReposicionView
          key={`alertas-${refreshKey}`}
          canViewFinancials={canViewFinancials}
          onDataChange={handleDataChange}
        />
      )}
      {activeTab === 'auditoria' && (
        <AuditoriaGalponView
          key={`auditoria-${refreshKey}`}
          canViewFinancials={canViewFinancials}
          onDataChange={handleDataChange}
        />
      )}
    </div>
  );
};
