// ==============================================================================
// LANDA360: SERVICIO UNIFICADO DE AUDITORÍA (LOCAL + SUPABASE)
// Consolida en la Bitácora de Auditoría todas las operaciones de M1, M2 y M3
// (movimientos de potreros, ediciones/bajas de hacienda, tratamientos, etc.)
// ==============================================================================

import { supabase } from '../config/supabase';
import { isValidUUID } from './tenantRbacService';

export interface AuditRecord {
  id: number | string;
  tenant_id: string;
  user_id?: string;
  tabla_afectada: string;
  registro_id?: string;
  accion: string;
  valores_anteriores?: Record<string, unknown>;
  valores_nuevos?: Record<string, unknown>;
  ip_origen?: string;
  created_at: string;
}

const LOCAL_AUDIT_PREFIX = 'landa360_audit_local_';

function getActiveTenantId(): string {
  try {
    const raw = localStorage.getItem('landa360_active_tenant');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.id) return String(parsed.id);
    }
  } catch {
    // ignore
  }
  return 'default';
}

function getActiveUserId(): string | undefined {
  try {
    const raw = localStorage.getItem('landa360_active_user');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.id) return String(parsed.id);
    }
  } catch {
    // ignore
  }
  return undefined;
}

export const auditService = {
  getLocalLogs(tenantId: string): AuditRecord[] {
    try {
      const key = `${LOCAL_AUDIT_PREFIX}${tenantId}`;
      const raw = localStorage.getItem(key);
      const parsed: AuditRecord[] = raw ? JSON.parse(raw) : [];
      // También incluir registros guardados bajo 'default' si el tenant actual es otro
      if (tenantId !== 'default') {
        const rawDef = localStorage.getItem(`${LOCAL_AUDIT_PREFIX}default`);
        const parsedDef: AuditRecord[] = rawDef ? JSON.parse(rawDef) : [];
        return [...parsed, ...parsedDef];
      }
      return parsed;
    } catch {
      return [];
    }
  },

  registrarEvento(params: {
    tenantId?: string;
    tablaAfectada: string;
    registroId?: string;
    accion: string;
    valoresAnteriores?: Record<string, unknown>;
    valoresNuevos?: Record<string, unknown>;
  }): void {
    const tenantId = params.tenantId || getActiveTenantId();
    const userId = getActiveUserId();
    const now = new Date().toISOString();

    const record: AuditRecord = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      tenant_id: tenantId,
      user_id: userId,
      tabla_afectada: params.tablaAfectada,
      registro_id: params.registroId,
      accion: params.accion,
      valores_anteriores: params.valoresAnteriores,
      valores_nuevos: params.valoresNuevos,
      created_at: now,
    };

    try {
      const key = `${LOCAL_AUDIT_PREFIX}${tenantId}`;
      const existingRaw = localStorage.getItem(key);
      const existing: AuditRecord[] = existingRaw ? JSON.parse(existingRaw) : [];
      const next = [record, ...existing].slice(0, 300);
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }

    // Best-effort sync hacia Supabase audit_log (no bloqueante)
    if (isValidUUID(tenantId)) {
      supabase
        .from('audit_log')
        .insert({
          tenant_id: tenantId,
          tabla_afectada: params.tablaAfectada,
          registro_id: params.registroId && isValidUUID(params.registroId) ? params.registroId : null,
          accion: params.accion,
          valores_anteriores: params.valoresAnteriores || null,
          valores_nuevos: params.valoresNuevos || null,
        })
        .then(({ error }) => {
          if (error) {
            console.warn('Registro en audit_log Supabase omitido (guardado localmente):', error.message);
          }
        });
    }
  },
};
