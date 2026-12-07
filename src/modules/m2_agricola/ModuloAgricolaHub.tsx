import React, { useState } from 'react';
import { ModuleHeaderNav } from '../../components/ModuleHeaderNav';
import { LotesCatastroView } from './LotesCatastroView';
import { OrdenesTrabajoManager } from './OrdenesTrabajoManager';
import { MonitoreoPlagasView } from './MonitoreoPlagasView';
import { MargenBrutoTablero } from './MargenBrutoTablero';
import { CultivosParamManager } from './CultivosParamManager';
import {
  Map,
  Tractor,
  Bug,
  TrendingUp,
  Sprout,
} from 'lucide-react';

type TabM2 = 'catastro' | 'ots' | 'plagas' | 'margen' | 'cultivos';

export const ModuloAgricolaHub: React.FC = () => {
  const [subTab, setSubTab] = useState<TabM2>('catastro');

  return (
    <div className="space-y-6">
      <ModuleHeaderNav<TabM2>
        icon={Tractor}
        title="Gestión Agrícola & Lotes"
        subtitle="Catastro satelital WGS84 con importación KML, órdenes de trabajo, monitoreo de plagas y margen bruto por lote."
        activeTab={subTab}
        onTabChange={setSubTab}
        groups={[
          {
            id: 'catastro_labores',
            tabs: [
              { id: 'catastro', label: 'Catastro & KML', icon: Map },
              { id: 'ots', label: 'Labores & OTs', icon: Tractor },
            ],
          },
          {
            id: 'seguimiento',
            tabs: [
              { id: 'plagas', label: 'Sanidad & Plagas', icon: Bug },
              { id: 'margen', label: 'Margen Bruto', icon: TrendingUp },
            ],
          },
          {
            id: 'catalogo',
            tabs: [
              { id: 'cultivos', label: 'Cultivos & Campañas', icon: Sprout },
            ],
          },
        ]}
      />

      {subTab === 'catastro' && <LotesCatastroView />}
      {subTab === 'ots' && <OrdenesTrabajoManager />}
      {subTab === 'plagas' && <MonitoreoPlagasView />}
      {subTab === 'margen' && <MargenBrutoTablero />}
      {subTab === 'cultivos' && <CultivosParamManager />}
    </div>
  );
};
