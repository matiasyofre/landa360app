// ==============================================================================
// LANDA360: MÓDULO 5 - HUB FINANZAS BIMONETARIAS, TESORERÍA & OCR (FN-5.1 A FN-5.8)
// Protegido estrictamente por FN-1.3 (Privacidad de Precios y Finanzas)
// ==============================================================================

import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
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
}

type TabM5 =
  | 'tesoreria'
  | 'comprobantes'
  | 'cheques'
  | 'vencimientos'
  | 'cashflow'
  | 'monitor'
  | 'ocr';

export const ModuloFinanzasHub: React.FC<Props> = ({ canViewFinancials = true }) => {
  const { tenant } = useAuth();
  const tenantId = tenant?.id || 'default';

  const [activeTab, setActiveTab] = useState<TabM5>('tesoreria');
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
      {/* HEADER PRINCIPAL M5 + FRANJA TICKER EN VIVO (FN-5.7) */}
      <div className="bg-[#FFFFFF] p-6 rounded-3xl border border-[#DDDCD1] shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-[#DDDCD1]">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#83A653]/15 text-[#38845A]">
                MÓDULO 5
              </span>
              <span className="text-xs text-[#74796D]">•</span>
              <span className="text-xs font-semibold text-[#536747]">8 Funcionalidades Activas (FN-5.1 a FN-5.8)</span>
            </div>
            <h1 className="text-2xl font-black text-[#24382C] tracking-tight">
              Finanzas Bimonetarias, Tesorería & OCR Inteligente
            </h1>
            <p className="text-xs text-[#74796D] mt-1 max-w-2xl">
              Consolidación de bancos y cajas ARS/USD, fijación inmutable de tipo de cambio, cartera de e-Cheqs, calendario de vencimientos, Cash Flow proyectado y escaneo de facturas con AI Vision + QR ARCA.
            </p>
          </div>

          {/* Franja Ticker Rápido (FN-5.7) */}
          <button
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
        </div>

        {/* NAVEGACIÓN AGRUPADA */}
        <div className="flex flex-wrap items-center gap-1.5 pt-4 text-xs font-bold">
          <span className="text-[10px] uppercase text-[#74796D] font-mono px-2 py-1 bg-[#E9E5D9] rounded-md mr-1">
            Tesorería
          </span>
          <button
            onClick={() => setActiveTab('tesoreria')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl transition-all ${
              activeTab === 'tesoreria' ? 'bg-[#83A653] text-white shadow-sm' : 'text-[#343B2D] hover:bg-[#F7F7F2]'
            }`}
          >
            <Landmark className="w-3.5 h-3.5" />
            FN-5.1 & 5.3 Tesorería
          </button>
          <button
            onClick={() => setActiveTab('cheques')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl transition-all ${
              activeTab === 'cheques' ? 'bg-[#83A653] text-white shadow-sm' : 'text-[#343B2D] hover:bg-[#F7F7F2]'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            FN-5.4 Cheques
          </button>
          <button
            onClick={() => setActiveTab('cashflow')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl transition-all ${
              activeTab === 'cashflow' ? 'bg-[#83A653] text-white shadow-sm' : 'text-[#343B2D] hover:bg-[#F7F7F2]'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            FN-5.6 Cash Flow
          </button>

          <span className="text-[10px] uppercase text-[#74796D] font-mono px-2 py-1 bg-[#E9E5D9] rounded-md mx-1">
            Compras & OCR
          </span>
          <button
            onClick={() => setActiveTab('comprobantes')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl transition-all ${
              activeTab === 'comprobantes' ? 'bg-[#83A653] text-white shadow-sm' : 'text-[#343B2D] hover:bg-[#F7F7F2]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            FN-5.2 Comprobantes
          </button>
          <button
            onClick={() => setActiveTab('vencimientos')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl transition-all ${
              activeTab === 'vencimientos' ? 'bg-[#83A653] text-white shadow-sm' : 'text-[#343B2D] hover:bg-[#F7F7F2]'
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5" />
            FN-5.5 Vencimientos
            {badgeVencUrgentes > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-orange-500 text-white font-mono">
                {badgeVencUrgentes}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('ocr')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl transition-all ${
              activeTab === 'ocr'
                ? 'bg-[#24382C] text-white shadow-sm ring-2 ring-[#83A653]/60'
                : 'bg-[#83A653]/15 text-[#24382C] hover:bg-[#83A653]/25'
            }`}
          >
            <Camera className="w-3.5 h-3.5 text-[#83A653]" />
            FN-5.8 OCR Facturas IA
          </button>
          <button
            onClick={() => setActiveTab('monitor')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl transition-all ${
              activeTab === 'monitor' ? 'bg-[#83A653] text-white shadow-sm' : 'text-[#343B2D] hover:bg-[#F7F7F2]'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            FN-5.7 Mercados
          </button>
        </div>
      </div>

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
    </div>
  );
};
