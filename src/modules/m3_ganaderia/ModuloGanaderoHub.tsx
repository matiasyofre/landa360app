// ==============================================================================
// LANDA360: MÓDULO 3 - HUB GANADERÍA & RFID (FN-3.1 A FN-3.9)
// Navegación centralizada por bloques operativos y configuración paramétrica
// ==============================================================================

import React, { useState, useEffect } from 'react';
import { ModuleHeaderNav } from '../../components/ModuleHeaderNav';
import { InventarioRodeosView } from './InventarioRodeosView';
import { PotrerosCargaView } from './PotrerosCargaView';
import { IngestaRfidView } from './IngestaRfidView';
import { FichaAnimalView } from './FichaAnimalView';
import { PesadasGdpView } from './PesadasGdpView';
import { PlanSanitarioView } from './PlanSanitarioView';
import { CostosGanaderosView } from './CostosGanaderosView';
import { Animal } from '../../types/ganaderia';
import {
  Beef,
  Users,
  Compass,
  Cpu,
  Award,
  Scale,
  HeartPulse,
  DollarSign,
} from 'lucide-react';

interface Props {
  canViewFinancials?: boolean;
  requestedTab?: string;
  requestedTabSeq?: number;
}

export const ModuloGanaderoHub: React.FC<Props> = ({
  canViewFinancials = true,
  requestedTab,
  requestedTabSeq,
}) => {
  const [activeTab, setActiveTab] = useState<
    'inventario' | 'potreros' | 'rfid' | 'ficha' | 'pesadas' | 'sanidad' | 'costos'
  >('inventario');

  useEffect(() => {
    if (
      requestedTab &&
      ['inventario', 'potreros', 'rfid', 'ficha', 'pesadas', 'sanidad', 'costos'].includes(requestedTab)
    ) {
      setActiveTab(requestedTab as typeof activeTab);
    }
  }, [requestedTab, requestedTabSeq]);

  const [animalSeleccionadoFicha, setAnimalSeleccionadoFicha] = useState<Animal | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const triggerRefresh = () => setRefreshKey(prev => prev + 1);

  const irAFicha = (animal: Animal) => {
    setAnimalSeleccionadoFicha(animal);
    setActiveTab('ficha');
  };

  return (
    <div className="space-y-6">
      {/* HEADER Y NAVEGACIÓN UNIFICADA M3 */}
      <ModuleHeaderNav
        icon={Beef}
        title="Ganadería & Trazabilidad RFID"
        subtitle="Control de rodeos y cría IATF, mapa táctico de potreros (EV/ha), bastón electrónico, pesadas GDP, sanidad y costos."
        activeTab={activeTab}
        onTabChange={setActiveTab}
        groups={[
          {
            id: 'pastoreo',
            label: 'Pastoreo',
            tabs: [
              { id: 'inventario', label: 'Inventario', icon: Users },
              { id: 'potreros', label: 'Potreros', icon: Compass },
            ],
          },
          {
            id: 'manga',
            label: 'Manga RFID',
            tabs: [
              { id: 'rfid', label: 'Bastón RFID', icon: Cpu },
              { id: 'pesadas', label: 'Pesadas GDP', icon: Scale },
              { id: 'ficha', label: 'Ficha Animal', icon: Award },
            ],
          },
          {
            id: 'produccion',
            label: 'Producción',
            tabs: [
              { id: 'sanidad', label: 'Sanidad', icon: HeartPulse },
              { id: 'costos', label: 'Costos $/kg', icon: DollarSign },
            ],
          },
        ]}
      >
        {/* RENDERIZADO CONDICIONAL DE LA VISTA SELECCIONADA */}
        <div className="transition-all duration-200">
          {activeTab === 'inventario' && (
            <InventarioRodeosView key={refreshKey} onSelectAnimal={irAFicha} onRefresh={triggerRefresh} />
          )}

          {activeTab === 'potreros' && (
            <PotrerosCargaView key={refreshKey} onDataChanged={triggerRefresh} />
          )}

          {activeTab === 'rfid' && (
            <IngestaRfidView onLecturaConsolidada={triggerRefresh} />
          )}

          {activeTab === 'ficha' && (
            <FichaAnimalView
              animalInicial={animalSeleccionadoFicha}
              onVolver={() => setActiveTab('inventario')}
            />
          )}

          {activeTab === 'pesadas' && (
            <PesadasGdpView />
          )}

          {activeTab === 'sanidad' && (
            <PlanSanitarioView />
          )}

          {activeTab === 'costos' && (
            <CostosGanaderosView canViewFinancials={canViewFinancials} />
          )}
        </div>
      </ModuleHeaderNav>
    </div>
  );
};
