// ==============================================================================
// LANDA360: SERVICIO MULTI-CAMPO DENTRO DEL MISMO CUIT / EMPRESA (TENANT)
// Permite gestionar múltiples campos/establecimientos bajo un mismo CUIT,
// cada uno con sus propios Lotes agrícolas (M2) y Potreros ganaderos (M3),
// compartiendo usuarios, roles, stock y administración.
// ==============================================================================

import { auditService } from './auditService';

export interface CampoEstablecimiento {
  id: string;
  tenantId: string;
  nombre: string;
  localidad?: string;
  superficieHa?: number;
  notas?: string;
  activo: boolean;
}

const STORAGE_PREFIX = 'landa360_campos_';

function getActiveTenantInfo(): { id: string; nombre: string; localidad?: string; hectareas?: number } {
  try {
    const raw = localStorage.getItem('landa360_active_tenant');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.id) {
        return {
          id: String(parsed.id),
          nombre: String(parsed.nombreFantasia || 'Campo Principal'),
          localidad: parsed.localidad,
          hectareas: parsed.hectareasTotales ? Number(parsed.hectareasTotales) : undefined,
        };
      }
    }
  } catch {
    // ignore
  }
  return { id: 'default', nombre: 'Campo Principal' };
}

export const camposService = {
  getCampos(tenantIdOverride?: string): CampoEstablecimiento[] {
    const info = getActiveTenantInfo();
    const tid = tenantIdOverride || info.id;
    const key = `${STORAGE_PREFIX}${tid}`;
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }

    // Inicializar con el establecimiento principal del tenant para compatibilidad retroactiva
    const inicial: CampoEstablecimiento[] = [
      {
        id: `campo_principal_${tid.slice(0, 8)}`,
        tenantId: tid,
        nombre: info.nombre,
        localidad: info.localidad || '',
        superficieHa: info.hectareas || 0,
        notas: 'Establecimiento principal',
        activo: true,
      },
    ];
    try {
      localStorage.setItem(key, JSON.stringify(inicial));
    } catch {}
    return inicial;
  },

  saveCampo(campo: CampoEstablecimiento, tenantIdOverride?: string): CampoEstablecimiento[] {
    const info = getActiveTenantInfo();
    const tid = tenantIdOverride || campo.tenantId || info.id;
    const key = `${STORAGE_PREFIX}${tid}`;
    const list = this.getCampos(tid);
    const idx = list.findIndex((c) => c.id === campo.id);
    const esEdicion = idx >= 0;
    const item: CampoEstablecimiento = { ...campo, tenantId: tid, activo: campo.activo ?? true };
    const updated = esEdicion ? list.map((c) => (c.id === item.id ? item : c)) : [...list, item];
    localStorage.setItem(key, JSON.stringify(updated));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('landa360:campos-updated'));
    }

    auditService.registrarEvento({
      tenantId: tid,
      tablaAfectada: 'campos',
      registroId: item.id,
      accion: esEdicion ? 'UPDATE' : 'INSERT',
      valoresNuevos: { nombre: item.nombre, localidad: item.localidad, superficieHa: item.superficieHa },
    });

    return updated;
  },

  deleteCampo(id: string, tenantIdOverride?: string): CampoEstablecimiento[] {
    const info = getActiveTenantInfo();
    const tid = tenantIdOverride || info.id;
    const key = `${STORAGE_PREFIX}${tid}`;
    const list = this.getCampos(tid);
    const eliminado = list.find((c) => c.id === id);
    const updated = list.filter((c) => c.id !== id);
    localStorage.setItem(key, JSON.stringify(updated));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('landa360:campos-updated'));
    }

    if (eliminado) {
      auditService.registrarEvento({
        tenantId: tid,
        tablaAfectada: 'campos',
        registroId: id,
        accion: 'DELETE',
        valoresAnteriores: { nombre: eliminado.nombre },
      });
    }
    return updated;
  },
};
