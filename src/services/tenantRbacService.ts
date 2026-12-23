import { supabase } from '../config/supabase';
import { Rol } from '../types/rbac';

export const isValidUUID = (id?: string | null): boolean => {
  if (!id || typeof id !== 'string') return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
};

export interface TenantInput {
  cuit: string;
  razonSocial: string;
  nombreFantasia: string;
  localidad?: string;
  hectareasTotales?: number;
  perfilProductivo?: 'agricola' | 'ganadero' | 'mixto';
}

export interface TenantRecord extends TenantInput {
  id: string;
  activo: boolean;
  createdAt: string;
}

export const tenantService = {
  /**
   * FN-1.1 & FN-1.6: Registra un nuevo establecimiento / tenant en Supabase
   */
  async crearTenant(input: TenantInput): Promise<{ data: TenantRecord | null; error: Error | null }> {
    try {
      const { data, error } = await supabase
        .from('tenants')
        .insert({
          cuit: input.cuit.trim(),
          razon_social: input.razonSocial.trim(),
          nombre_fantasia: input.nombreFantasia.trim(),
          plan: 'escenario_a',
          activo: true
        })
        .select()
        .single();

      if (error) throw error;

      const tenant: TenantRecord = {
        id: data.id,
        cuit: data.cuit,
        razonSocial: data.razon_social,
        nombreFantasia: data.nombre_fantasia,
        activo: data.activo,
        createdAt: data.created_at,
        hectareasTotales: input.hectareasTotales,
        perfilProductivo: input.perfilProductivo
      };

      // Registrar en audit_log inmutable (no bloqueante si el trigger de BD ya lo registra)
      try {
        await supabase.from('audit_log').insert({
          tenant_id: tenant.id,
          tabla_afectada: 'tenants',
          registro_id: tenant.id,
          accion: 'INSERT',
          valores_nuevos: tenant
        });
      } catch (auditErr) {
        console.warn('Registro manual en audit_log omitido:', auditErr);
      }

      return { data: tenant, error: null };
    } catch (err: unknown) {
      console.error('Error al crear tenant:', err);
      return { data: null, error: err as Error };
    }
  },

  /**
   * Obtiene los datos del establecimiento actual
   */
  async obtenerTenant(tenantId: string): Promise<TenantRecord | null> {
    if (!isValidUUID(tenantId)) return null;
    try {
      const { data, error } = await supabase
        .from('tenants')
        .select('*')
        .eq('id', tenantId)
        .single();

      if (error || !data) return null;

      return {
        id: data.id,
        cuit: data.cuit,
        razonSocial: data.razon_social,
        nombreFantasia: data.nombre_fantasia,
        activo: data.activo,
        createdAt: data.created_at
      };
    } catch {
      return null;
    }
  }
};

export const rbacService = {
  /**
   * Obtiene el conjunto de IDs válidos en public.funciones para evitar 409 FK al insertar rol_funciones
   */
  async obtenerFuncionesValidasEnBD(): Promise<Set<string> | null> {
    try {
      const { data, error } = await supabase.from('funciones').select('id');
      if (error || !data || data.length === 0) return null;
      return new Set(data.map((row: { id: string }) => row.id));
    } catch {
      return null;
    }
  },

  /**
   * Obtiene los roles del tenant con sus funciones asignadas
   */
  async obtenerRoles(tenantId: string): Promise<Rol[]> {
    if (!isValidUUID(tenantId)) return [];
    try {
      const { data: rolesData, error: rolesError } = await supabase
        .from('roles')
        .select('id, tenant_id, nombre, descripcion, es_sistema')
        .eq('tenant_id', tenantId);

      if (rolesError || !rolesData) {
        if (rolesError) {
          console.warn('Roles en Supabase no disponibles, usando roles locales:', rolesError.message);
        }
        return [];
      }

      const { data: rfData } = await supabase
        .from('rol_funciones')
        .select('rol_id, funcion_id')
        .eq('tenant_id', tenantId);

      const funcionesMap: Record<string, string[]> = {};
      (rfData || []).forEach((rf) => {
        if (!funcionesMap[rf.rol_id]) funcionesMap[rf.rol_id] = [];
        funcionesMap[rf.rol_id].push(rf.funcion_id);
      });

      return rolesData.map((r) => ({
        id: r.id,
        tenantId: r.tenant_id,
        nombre: r.nombre,
        descripcion: r.descripcion,
        esSistema: r.es_sistema,
        funcionesIds: funcionesMap[r.id] || []
      }));
    } catch (err) {
      console.warn('Error al obtener roles de Supabase:', err);
      return [];
    }
  },

  /**
   * FN-1.2: Siembra los roles nativos del sistema con UUIDs reales para un tenant nuevo
   */
  async sembrarRolesIniciales(
    tenantId: string,
    plantillas: Array<{ nombre: string; descripcion?: string; esSistema?: boolean; funcionesIds: string[] }>
  ): Promise<Rol[]> {
    if (!isValidUUID(tenantId)) return [];
    try {
      const existentes = await this.obtenerRoles(tenantId);
      if (existentes.length > 0) return existentes;

      const validFuncs = await this.obtenerFuncionesValidasEnBD();
      const creados: Rol[] = [];
      for (const p of plantillas) {
        const rolUuid =
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `00000000-0000-4000-8000-${String(Date.now() + creados.length).slice(-12).padStart(12, '0')}`;

        const { data: rol, error: rolError } = await supabase
          .from('roles')
          .insert({
            id: rolUuid,
            tenant_id: tenantId,
            nombre: p.nombre.trim(),
            descripcion: (p.descripcion || '').trim(),
            es_sistema: p.esSistema ?? true
          })
          .select()
          .single();

        if (rolError || !rol) {
          console.warn('No se pudo sembrar rol inicial en Supabase:', p.nombre, rolError?.message);
          continue;
        }

        const funcsToInsert = validFuncs
          ? p.funcionesIds.filter((fId) => validFuncs.has(fId))
          : p.funcionesIds;

        if (funcsToInsert.length > 0) {
          const rows = funcsToInsert.map((fId) => ({
            rol_id: rol.id,
            funcion_id: fId,
            tenant_id: tenantId
          }));
          const { error: rfError } = await supabase.from('rol_funciones').insert(rows);
          if (rfError) {
            console.warn('No se pudieron sembrar funciones del rol:', p.nombre, rfError.message);
          }
        }

        creados.push({
          id: rol.id,
          tenantId: rol.tenant_id,
          nombre: rol.nombre,
          descripcion: rol.descripcion,
          esSistema: rol.es_sistema,
          funcionesIds: funcsToInsert.length > 0 ? funcsToInsert : p.funcionesIds
        });
      }

      return creados;
    } catch (err) {
      console.warn('Error al sembrar roles iniciales:', err);
      return [];
    }
  },

  /**
   * FN-1.2: Crea un nuevo rol personalizado para el tenant
   */
  async crearRol(tenantId: string, nombre: string, descripcion: string, funcionesIds: string[]): Promise<Rol | null> {
    if (!isValidUUID(tenantId)) return null;
    try {
      const nuevoRolId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `00000000-0000-4000-8000-${String(Date.now()).slice(-12).padStart(12, '0')}`;

      const { data: rol, error: rolError } = await supabase
        .from('roles')
        .insert({
          id: nuevoRolId,
          tenant_id: tenantId,
          nombre: nombre.trim(),
          descripcion: descripcion.trim(),
          es_sistema: false
        })
        .select()
        .single();

      if (rolError || !rol) throw rolError;

      // Asignar funciones (filtrando contra public.funciones para evitar 409 FK)
      const validFuncs = await this.obtenerFuncionesValidasEnBD();
      const funcsToInsert = validFuncs
        ? funcionesIds.filter((fId) => validFuncs.has(fId))
        : funcionesIds;

      if (funcsToInsert.length > 0) {
        const rows = funcsToInsert.map((fId) => ({
          rol_id: rol.id,
          funcion_id: fId,
          tenant_id: tenantId
        }));
        const { error: rfError } = await supabase.from('rol_funciones').insert(rows);
        if (rfError) console.warn('No se pudieron guardar funciones del rol:', rfError.message);
      }

      return {
        id: rol.id,
        tenantId: rol.tenant_id,
        nombre: rol.nombre,
        descripcion: rol.descripcion,
        esSistema: false,
        funcionesIds: funcsToInsert
      };
    } catch (err) {
      console.error('Error al crear rol:', err);
      return null;
    }
  },

  /**
   * FN-1.2: Actualiza las funciones asignadas a un rol
   */
  async actualizarFuncionesDeRol(tenantId: string, rolId: string, nuevasFuncionesIds: string[]): Promise<boolean> {
    // Roles predeterminados locales (ej. rol_capataz, rol_dueno) no son UUID en Supabase:
    // se persisten localmente en AuthContext sin disparar 400 contra PostgreSQL.
    if (!isValidUUID(tenantId) || !isValidUUID(rolId)) return true;
    try {
      // 1. Eliminar asignaciones previas
      await supabase
        .from('rol_funciones')
        .delete()
        .eq('rol_id', rolId)
        .eq('tenant_id', tenantId);

      // 2. Insertar nuevas (filtrando contra public.funciones para evitar 409 FK)
      const validFuncs = await this.obtenerFuncionesValidasEnBD();
      const funcsToInsert = validFuncs
        ? nuevasFuncionesIds.filter((fId) => validFuncs.has(fId))
        : nuevasFuncionesIds;

      if (funcsToInsert.length > 0) {
        const rows = funcsToInsert.map((fId) => ({
          rol_id: rolId,
          funcion_id: fId,
          tenant_id: tenantId
        }));
        const { error } = await supabase.from('rol_funciones').insert(rows);
        if (error) throw error;
      }

      // 3. Auditoría inmutable
      await supabase.from('audit_log').insert({
        tenant_id: tenantId,
        tabla_afectada: 'rol_funciones',
        registro_id: rolId,
        accion: 'UPDATE',
        valores_nuevos: { funciones: nuevasFuncionesIds }
      });

      return true;
    } catch (err) {
      console.error('Error al actualizar funciones de rol:', err);
      return false;
    }
  }
};
