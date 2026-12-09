// ==============================================================================
// LANDA360: MÓDULO 4 - HUB STOCK DE GRANOS, INSUMOS & GALPÓN (FN-4.1 A FN-4.7)
// Bloque A: Acopio de Granos (Silos, Pizarra BCR, Mermas SAGyP)
// Bloque B: Galpón de Insumos (Existencias, PPP, Alertas M2, Auditoría Física)
// ==============================================================================

import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { ModuleHeaderNav } from '../../components/ModuleHeaderNav';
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
  requestedTab?: string;
  requestedTabSeq?: number;
}

type TabM4 = 'silos' | 'pizarra' | 'movimientos' | 'galpon' | 'alertas' | 'auditoria';

export const ModuloStockHub: React.FC<Props> = ({
  canViewFinancials = true,
  requestedTab,
  requestedTabSeq,
}) => {
  const { tenant } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [activeTab, setActiveTab] = useState<TabM4>('silos');

  useEffect(() => {
    if (
      requestedTab &&
      ['silos', 'pizarra', 'movimientos', 'galpon', 'alertas', 'auditoria'].includes(requestedTab)
    ) {
      setActiveTab(requestedTab as TabM4);
    }
  }, [requestedTab, requestedTabSeq]);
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
      {/* HEADER Y NAVEGACIÓN UNIFICADA M4 */}
      <ModuleHeaderNav<TabM4>
        icon={Warehouse}
        title="Stock de Granos & Galpón"
        subtitle="Trazabilidad de silos y silobolsas, valuación a Pizarra BCR, mermas SAGyP, galpón PPP, alertas y auditoría."
        activeTab={activeTab}
        onTabChange={setActiveTab}
        groups={[
          {
            id: 'granos',
            label: 'Granos',
            tabs: [
              { id: 'silos', label: 'Silos & Bolsas', icon: Warehouse },
              { id: 'pizarra', label: 'Pizarra BCR', icon: DollarSign },
              { id: 'movimientos', label: 'Movimientos', icon: Truck },
            ],
          },
          {
            id: 'galpon',
            label: 'Galpón',
            tabs: [
              { id: 'galpon', label: 'Galpón & PPP', icon: Package },
              {
                id: 'alertas',
                label: 'Alertas',
                icon: AlertTriangle,
                badge: badgeAlertas > 0 ? badgeAlertas : undefined,
              },
              { id: 'auditoria', label: 'Auditoría', icon: ClipboardCheck },
            ],
          },
        ]}
      >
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
      </ModuleHeaderNav>
    </div>
  );
};
