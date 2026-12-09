// ==============================================================================
// LANDA360: MÓDULO 5 - HUB FINANZAS BIMONETARIAS, TESORERÍA & OCR (FN-5.1 A FN-5.8)
// Protegido estrictamente por FN-1.3 (Privacidad de Precios y Finanzas)
// ==============================================================================

import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { ModuleHeaderNav } from '../../components/ModuleHeaderNav';
import { finanzasService, calcularDiasHabilesHasta } from '../../services/finanzasService';
import { stockService } from '../../services/stockService';
import { TesoreriaBimonetariaView } from './TesoreriaBimonetariaView';
import { ComprobantesGastosView } from './ComprobantesGastosView';
import { CarteraChequesView } from './CarteraChequesView';
import { VencimientosPagosView } from './VencimientosPagosView';
import { CashFlowProyectadoView } from './CashFlowProyectadoView';
import { MonitorCotizacionesView } from './MonitorCotizacionesView';
import { OcrFacturasView } from './OcrFacturasView';
import {
  Landmark,
  FileText,
  CreditCard,
  CalendarClock,
  TrendingUp,
  Activity,
  Camera,
  Lock,
} from 'lucide-react';

interface Props {
  canViewFinancials?: boolean;
  requestedTab?: string;
  requestedTabSeq?: number;
}

type TabM5 =
  | 'tesoreria'
  | 'comprobantes'
  | 'cheques'
  | 'vencimientos'
  | 'cashflow'
  | 'monitor'
  | 'ocr';

export const ModuloFinanzasHub: React.FC<Props> = ({
  canViewFinancials = true,
  requestedTab,
  requestedTabSeq,
}) => {
  const { tenant } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [activeTab, setActiveTab] = useState<TabM5>('tesoreria');

  useEffect(() => {
    if (
      requestedTab &&
      ['tesoreria', 'comprobantes', 'cheques', 'vencimientos', 'cashflow', 'monitor', 'ocr'].includes(requestedTab)
    ) {
      setActiveTab(requestedTab as TabM5);
    }
  }, [requestedTab, requestedTabSeq]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [badgeVencUrgentes, setBadgeVencUrgentes] = useState(0);
  const [ticker, setTicker] = useState({ bna: 1596, mep: 1668, sojaUsd: 360.28 });

  useEffect(() => {
    if (!canViewFinancials) return;
    Promise.all([
      finanzasService.obtenerComprobantes(tenantId),
      finanzasService.obtenerCheques(tenantId),
      stockService.obtenerTipoCambioEnVivo(tenantId),
      stockService.obtenerPizarra(tenantId),
    ])
      .then(([comps, chs, tc, piz]) => {
        const factUrg = comps.filter(
          (c) => (c.estadoPago === 'pendiente' || c.estadoPago === 'pagado_parcial') && calcularDiasHabilesHasta(c.fechaVencimiento) <= 4
        ).length;
        const chUrg = chs.filter(
          (c) => c.tipoCartera === 'propio_emitido' && c.estado === 'emitido_pendiente' && calcularDiasHabilesHasta(c.fechaVencimiento) <= 4
        ).length;
        setBadgeVencUrgentes(factUrg + chUrg);
        const soja = piz.find((p) => p.cultivo === 'Soja');
        setTicker({
          bna: tc.bnaDivisaComprador || tc.oficialBna || 1596,
          mep: tc.mepBolsa || 1668,
          sojaUsd: soja?.precioUsdTn || 360.28,
        });
      })
      .catch(() => {});
  }, [tenantId, refreshKey, canViewFinancials]);

  if (!canViewFinancials) {
    return (
      <div className="bg-white p-12 rounded-3xl border border-[#DDDCD1] text-center space-y-4 shadow-sm">
        <div className="w-14 h-14 rounded-2xl bg-[#C65B50]/10 text-[#C65B50] flex items-center justify-center mx-auto">
          <Lock className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-black text-[#24382C]">Módulo Financiero Protegido (FN-1.3)</h2>
        <p className="text-xs sm:text-sm text-[#74796D] max-w-lg mx-auto">
          Por la Matriz de Privacidad Estricta de Landa360, los saldos bancarios, cartera de cheques, facturas de proveedores y proyecciones de Cash Flow están completamente ocultos para roles operativos de campo.
        </p>
      </div>
    );
  }

  const handleDataChange = () => setRefreshKey((prev) => prev + 1);

  return (
    <div className="space-y-6">
      {/* HEADER Y NAVEGACIÓN UNIFICADA M5 */}
      <ModuleHeaderNav<TabM5>
        icon={Landmark}
        title="Finanzas, IVA & OCR"
        subtitle="Tesorería bimonetaria ARS/USD, conciliación de IVA AFIP, cheques, vencimientos, Cash Flow y escaneo OCR."
        rightSlot={
          <button
            type="button"
            onClick={() => setActiveTab('monitor')}
            className="flex flex-wrap items-center gap-3 bg-[#F7F7F2] hover:bg-[#E9E5D9] px-4 py-2.5 rounded-2xl border border-[#DDDCD1] text-xs font-mono transition-colors text-left"
          >
            <div>
              <span className="text-[9px] uppercase text-[#74796D] block">BNA Divisas</span>
              <strong className="text-[#24382C]">${ticker.bna.toLocaleString('es-AR')}</strong>
            </div>
            <div className="border-l border-[#DDDCD1] pl-3">
              <span className="text-[9px] uppercase text-[#74796D] block">Dólar MEP</span>
              <strong className="text-[#24382C]">${ticker.mep.toLocaleString('es-AR')}</strong>
            </div>
            <div className="border-l border-[#DDDCD1] pl-3">
              <span className="text-[9px] uppercase text-[#74796D] block">Soja BCR</span>
              <strong className="text-[#38845A]">USD {ticker.sojaUsd.toFixed(1)}</strong>
            </div>
          </button>
        }
        activeTab={activeTab}
        onTabChange={setActiveTab}
        groups={[
          {
            id: 'tesoreria',
            label: 'Tesorería',
            tabs: [
              { id: 'tesoreria', label: 'Tesorería', icon: Landmark },
              { id: 'cheques', label: 'Cheques', icon: CreditCard },
              { id: 'cashflow', label: 'Cash Flow', icon: TrendingUp },
            ],
          },
          {
            id: 'compras_iva',
            label: 'Compras & IVA',
            tabs: [
              { id: 'comprobantes', label: 'Comprobantes & IVA', icon: FileText },
              {
                id: 'vencimientos',
                label: 'Vencimientos',
                icon: CalendarClock,
                badge: badgeVencUrgentes > 0 ? badgeVencUrgentes : undefined,
              },
              { id: 'ocr', label: 'OCR Facturas', icon: Camera, highlight: true },
            ],
          },
          {
            id: 'mercados',
            label: 'Mercados',
            tabs: [
              { id: 'monitor', label: 'Cotizaciones', icon: Activity },
            ],
          },
        ]}
      >
        {/* CONTENIDO DE PESTAÑA ACTIVA */}
        {activeTab === 'tesoreria' && <TesoreriaBimonetariaView key={`tes-${refreshKey}`} onDataChange={handleDataChange} />}
        {activeTab === 'comprobantes' && (
          <ComprobantesGastosView
            key={`comp-${refreshKey}`}
            onGoToOcr={() => setActiveTab('ocr')}
            onDataChange={handleDataChange}
          />
        )}
        {activeTab === 'cheques' && <CarteraChequesView key={`ch-${refreshKey}`} onDataChange={handleDataChange} />}
        {activeTab === 'vencimientos' && <VencimientosPagosView key={`venc-${refreshKey}`} onDataChange={handleDataChange} />}
        {activeTab === 'cashflow' && <CashFlowProyectadoView key={`cf-${refreshKey}`} onDataChange={handleDataChange} />}
        {activeTab === 'monitor' && <MonitorCotizacionesView key={`mon-${refreshKey}`} />}
        {activeTab === 'ocr' && <OcrFacturasView key={`ocr-${refreshKey}`} onSaved={handleDataChange} />}
      </ModuleHeaderNav>
    </div>
  );
};
