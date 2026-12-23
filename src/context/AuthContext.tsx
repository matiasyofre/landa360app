import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { supabase } from '../config/supabase';
import { Rol, CATALOGO_FUNCIONES } from '../types/rbac';
import { TenantRecord, rbacService, tenantService, isValidUUID } from '../services/tenantRbacService';

export interface UserSession {
  id: string;
  email: string;
  nombreCompleto: string;
}

interface AuthContextType {
  user: UserSession | null;
  tenant: TenantRecord | null;
  roles: Rol[];
  rolActivo: Rol | null;
  funcionesActivas: string[];
  esAdmin: boolean;
  puedeVerPrecios: boolean;
  isLoading: boolean;
  isTenantLoading: boolean;
  setUser: (user: UserSession | null) => void;
  setTenant: (tenant: TenantRecord) => void;
  cambiarRolActivo: (rolId: string) => void;
  recargarRoles: () => Promise<void>;
  crearNuevoRol: (nombre: string, descripcion: string, funcionesIds: string[]) => Promise<Rol | null>;
  actualizarFuncionesRol: (rolId: string, funcionesIds: string[]) => Promise<boolean>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Roles por defecto del sistema (Escenario A)
export const ROLES_PREDETERMINADOS = (tenantId: string): Rol[] => [
  {
    id: 'rol_dueno',
    tenantId,
    nombre: 'Dueño / Administrador',
    descripcion: 'Acceso irrestricto operativo, económico y de auditoría',
    esSistema: true,
    funcionesIds: CATALOGO_FUNCIONES.map((f) => f.id)
  },
  {
    id: 'rol_agronomo',
    tenantId,
    nombre: 'Ingeniero Agrónomo',
    descripcion: 'Gestión de lotes, recetas agronómicas, prescripciones y órdenes de labor',
    esSistema: true,
    funcionesIds: [
      'fn_1_4_auditoria',
      'fn_2_1_catastro_lotes',
      'fn_2_2_importador_kml',
      'fn_2_3_receta_labor',
      'fn_2_4_emision_ot',
      'fn_2_5_cierre_labor',
      'fn_4_1_silos_bolsas',
      'fn_4_3_movimientos_cereal',
      'fn_4_4_galpon_insumos',
      'fn_4_6_alertas_reposicion',
      'fn_6_1_pluviometro',
      'fn_7_1_dashboard_ejecutivo'
    ]
  },
  {
    id: 'rol_capataz',
    tenantId,
    nombre: 'Capataz / Operario',
    descripcion: 'Registro físico a campo: cierre de labores, pesadas de manga, sanidad y lluvias. Costos y finanzas 100% ocultos',
    esSistema: true,
    funcionesIds: [
      'fn_2_4_emision_ot',
      'fn_2_5_cierre_labor',
      'fn_3_1_inventario_hacienda',
      'fn_3_2_potreros_ev',
      'fn_3_3_pesadas_rfid',
      'fn_3_5_alertas_sanitarias',
      'fn_4_1_silos_bolsas',
      'fn_4_3_movimientos_cereal',
      'fn_4_4_galpon_insumos',
      'fn_6_1_pluviometro',
      'fn_6_2_maquinaria_service'
    ]
  },
  {
    id: 'rol_contador',
    tenantId,
    nombre: 'Contador / Administración',
    descripcion: 'Finanzas bimonetarias, tesorería, auditoría, respaldo, margen bruto y valuación PPP de stock',
    esSistema: true,
    funcionesIds: [
      'fn_1_3_privacidad_precios',
      'fn_1_4_auditoria',
      'fn_1_5_exportacion',
      'fn_2_8_margen_bruto',
      'fn_4_2_valuacion_pizarra',
      'fn_4_5_ppp_insumos',
      'fn_4_7_auditoria_galpon',
      'fn_5_1_caja_bimonetaria',
      'fn_5_2_comprobantes_gastos',
      'fn_5_3_tc_inmutable',
      'fn_5_4_cheques_cartera',
      'fn_5_5_calendario_vencimientos',
      'fn_5_6_cashflow_proyectado',
      'fn_5_7_monitor_cotizaciones',
      'fn_5_8_ocr_facturas',
      'fn_7_2_resultado_operativo'
    ]
  }
];

export function AuthProvider({ children }: { children: ReactNode }) {
  // Inicializa en null para forzar la pantalla de Login siempre si no hay sesión real de Supabase
  const [user, setUser] = useState<UserSession | null>(null);

  const [tenant, setTenantState] = useState<TenantRecord | null>(() => {
    const saved = localStorage.getItem('landa360_active_tenant') || localStorage.getItem('campo360_active_tenant');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.id && !isValidUUID(parsed.id)) {
          // Migrar IDs locales legacy (ej. tenant_17...) a un UUID compatible con PostgreSQL
          parsed.id = (typeof crypto !== 'undefined' && crypto.randomUUID)
            ? crypto.randomUUID()
            : '00000000-0000-4000-8000-000000000001';
          localStorage.setItem('landa360_active_tenant', JSON.stringify(parsed));
        }
        return parsed;
      } catch { return null; }
    }
    return null;
  });

  const [roles, setRoles] = useState<Rol[]>([]);
  const [rolActivoId, setRolActivoId] = useState<string>('rol_dueno');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isTenantLoading, setIsTenantLoading] = useState<boolean>(false);

  // Escuchar sesión en vivo de Supabase Auth
  useEffect(() => {
    async function initAuth() {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          const authUser: UserSession = {
            id: session.user.id,
            email: session.user.email || '',
            nombreCompleto: session.user.user_metadata?.nombre_completo || session.user.email?.split('@')[0] || 'Usuario'
          };
          setUser(authUser);
        } else {
          // Si no hay sesión real activa en Supabase, forzar null y limpiar almacenamiento previo
          setUser(null);
          localStorage.removeItem('landa360_active_user');
        }
      } catch (err) {
        console.warn('Error al verificar sesión de Supabase:', err);
        setUser(null);
      } finally {
        setIsLoading(false);
      }
    }

    initAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        const authUser: UserSession = {
          id: session.user.id,
          email: session.user.email || '',
          nombreCompleto: session.user.user_metadata?.nombre_completo || session.user.email?.split('@')[0] || 'Usuario'
        };
        setUser(authUser);
        localStorage.setItem('landa360_active_user', JSON.stringify(authUser));
      } else if (!localStorage.getItem('landa360_active_user')) {
        setUser(null);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // Persistir usuario activo y recuperar automáticamente el establecimiento ya registrado (sin reabrir Onboarding)
  useEffect(() => {
    if (!user) {
      localStorage.removeItem('landa360_active_user');
      setIsTenantLoading(false);
      return;
    }

    localStorage.setItem('landa360_active_user', JSON.stringify(user));

    // Si ya hay un tenant cargado en memoria, no hace falta buscarlo
    if (tenant) {
      setIsTenantLoading(false);
      return;
    }

    let cancelled = false;

    const aplicarTenantSincrono = (resolved: TenantRecord) => {
      // Escribir SINCRÓNICAMENTE en localStorage ANTES de actualizar el estado React,
      // para que ganaderiaService / agricolaService lean el tenantId real en el primer render post-login.
      try {
        localStorage.setItem('landa360_active_tenant', JSON.stringify(resolved));
      } catch {}
      setTenantState(resolved);
    };

    async function recuperarTenantExistente() {
      if (!user) return;
      setIsTenantLoading(true);
      const emailKey = user.email.trim().toLowerCase();

      try {
        // 1. Verificar metadata del usuario autenticado en Supabase Auth (funciona en cualquier navegador/dispositivo)
        const { data: authData } = await supabase.auth.getUser();
        const meta = authData?.user?.user_metadata;
        if (meta?.tenant_id && isValidUUID(meta.tenant_id)) {
          const fromDb = await tenantService.obtenerTenant(meta.tenant_id);
          const snap = meta.tenant_snapshot as TenantRecord | undefined;
          const resolved = fromDb
            ? {
                ...fromDb,
                localidad: fromDb.localidad || snap?.localidad,
                hectareasTotales: fromDb.hectareasTotales ?? snap?.hectareasTotales,
                perfilProductivo: fromDb.perfilProductivo || snap?.perfilProductivo,
              }
            : snap || null;
          if (!cancelled && resolved) {
            aplicarTenantSincrono(resolved);
            setIsTenantLoading(false);
            return;
          }
        } else if (meta?.tenant_snapshot && !cancelled) {
          aplicarTenantSincrono(meta.tenant_snapshot as TenantRecord);
          setIsTenantLoading(false);
          return;
        }

        // 2. Buscar vinculación en tabla `usuarios` de Supabase por email
        if (emailKey) {
          const { data: usuarioRow } = await supabase
            .from('usuarios')
            .select('tenant_id')
            .ilike('email', emailKey)
            .limit(1)
            .maybeSingle();

          if (usuarioRow?.tenant_id && isValidUUID(usuarioRow.tenant_id)) {
            const fromDb = await tenantService.obtenerTenant(usuarioRow.tenant_id);
            if (!cancelled && fromDb) {
              aplicarTenantSincrono(fromDb);
              supabase.auth.updateUser({ data: { tenant_id: fromDb.id, tenant_snapshot: fromDb } }).catch(() => {});
              setIsTenantLoading(false);
              return;
            }
          }
        }

        // 3. Fallback caché persistente local por usuario/email (sobrevive al logout)
        const cachedRaw =
          localStorage.getItem(`landa360_tenant_user_${user.id}`) ||
          (emailKey ? localStorage.getItem(`landa360_tenant_email_${emailKey}`) : null);
        if (cachedRaw) {
          try {
            const parsed = JSON.parse(cachedRaw) as TenantRecord;
            if (!cancelled && parsed?.id) {
              aplicarTenantSincrono(parsed);
              supabase.auth.updateUser({ data: { tenant_id: parsed.id, tenant_snapshot: parsed } }).catch(() => {});
              setIsTenantLoading(false);
              return;
            }
          } catch {}
        }

        // Seguridad Multi-Tenant (FN-1.1): si el usuario autenticado no tiene tenant vinculado en
        // user_metadata, public.usuarios ni caché propia, NO cargar tenants globales de terceros;
        // dejar tenant en null para iniciar el Asistente "Armá tu campo" (Onboarding).
      } catch (err) {
        console.warn('Error al recuperar establecimiento del usuario:', err);
        // Intentar caché local por usuario en modo offline
        const cachedRaw =
          localStorage.getItem(`landa360_tenant_user_${user.id}`) ||
          (emailKey ? localStorage.getItem(`landa360_tenant_email_${emailKey}`) : null);
        if (cachedRaw && !cancelled) {
          try {
            const parsed = JSON.parse(cachedRaw) as TenantRecord;
            if (parsed?.id) aplicarTenantSincrono(parsed);
          } catch {}
        }
      } finally {
        if (!cancelled) setIsTenantLoading(false);
      }
    }

    recuperarTenantExistente();
    return () => {
      cancelled = true;
    };
  }, [user]);

  // Inicializar o sincronizar roles del tenant
  const recargarRoles = async () => {
    if (!tenant) return;
    const localKey = `landa360_roles_${tenant.id}`;
    try {
      if (isValidUUID(tenant.id)) {
        const dbRoles = await rbacService.obtenerRoles(tenant.id);
        if (dbRoles && dbRoles.length > 0) {
          // Auto-reparar roles nativos que quedaron con 0 funciones en BD por seeds previos con FK incompletas
          const plantillas = ROLES_PREDETERMINADOS(tenant.id);
          const rolesNormalizados: Rol[] = [];
          for (const r of dbRoles) {
            const esDuenoSistema =
              r.esSistema &&
              (r.nombre.toLowerCase().includes('dueño') || r.nombre.toLowerCase().includes('administrador'));
            const match = r.esSistema
              ? plantillas.find((p) => p.nombre.toLowerCase() === r.nombre.toLowerCase())
              : undefined;
            const necesitaReparacion =
              Boolean(match) &&
              (r.funcionesIds.length === 0 || (esDuenoSistema && r.funcionesIds.length < (match?.funcionesIds.length || 0)));

            if (necesitaReparacion && match) {
              const okPersist = await rbacService.actualizarFuncionesDeRol(
                tenant.id,
                r.id,
                match.funcionesIds
              );
              if (okPersist) {
                const reloaded = await rbacService.obtenerRoles(tenant.id);
                const updated = reloaded.find((item) => item.id === r.id);
                rolesNormalizados.push(
                  updated && updated.funcionesIds.length > 0
                    ? updated
                    : { ...r, funcionesIds: match.funcionesIds }
                );
                continue;
              }
              rolesNormalizados.push({ ...r, funcionesIds: match.funcionesIds });
              continue;
            }
            rolesNormalizados.push(r);
          }

          setRoles(rolesNormalizados);
          localStorage.setItem(localKey, JSON.stringify(rolesNormalizados));
          return;
        }
        // Si el tenant aún no tiene roles en BD, sembrar los 4 roles nativos con UUID reales
        const seeded = await rbacService.sembrarRolesIniciales(tenant.id, ROLES_PREDETERMINADOS(tenant.id));
        if (seeded.length > 0) {
          setRoles(seeded);
          localStorage.setItem(localKey, JSON.stringify(seeded));
          return;
        }
      }
      const savedLocal = localStorage.getItem(localKey);
      if (savedLocal) {
        const parsed = JSON.parse(savedLocal);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setRoles(parsed);
          return;
        }
      }
      setRoles(ROLES_PREDETERMINADOS(tenant.id));
    } catch {
      const savedLocal = localStorage.getItem(localKey);
      if (savedLocal) {
        try {
          const parsed = JSON.parse(savedLocal);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setRoles(parsed);
            return;
          }
        } catch {}
      }
      setRoles(ROLES_PREDETERMINADOS(tenant.id));
    }
  };

  useEffect(() => {
    if (tenant) {
      localStorage.setItem('landa360_active_tenant', JSON.stringify(tenant));
      recargarRoles();
    }
  }, [tenant]);

  // Resolver automáticamente el rol del usuario autenticado desde la tabla `usuarios` en Supabase
  useEffect(() => {
    if (!user || !tenant || roles.length === 0) return;
    let cancelled = false;

    async function resolverRolUsuario() {
      if (!tenant || !user) return;
      if (isValidUUID(tenant.id)) {
        try {
          const { data } = await supabase
            .from('usuarios')
            .select('rol_id')
            .eq('tenant_id', tenant.id)
            .ilike('email', user.email)
            .maybeSingle();

          if (!cancelled && data?.rol_id && roles.some((r) => r.id === data.rol_id)) {
            setRolActivoId(data.rol_id);
            return;
          }
        } catch (err) {
          console.warn('No se pudo resolver rol desde usuarios en Supabase:', err);
        }
      }
      // Fallback: si no está en `usuarios` (ej. dueño creador del campo), asignar Dueño / Administrador
      if (!cancelled) {
        const dueno = roles.find(
          (r) =>
            r.id === 'rol_dueno' ||
            r.nombre.toLowerCase().includes('dueño') ||
            r.nombre.toLowerCase().includes('administrador')
        );
        if (dueno) setRolActivoId(dueno.id);
      }
    }

    resolverRolUsuario();
    return () => {
      cancelled = true;
    };
  }, [user, tenant, roles]);

  const setTenant = (nuevoTenant: TenantRecord) => {
    setTenantState(nuevoTenant);
    localStorage.setItem('landa360_active_tenant', JSON.stringify(nuevoTenant));
    if (user) {
      localStorage.setItem(`landa360_tenant_user_${user.id}`, JSON.stringify(nuevoTenant));
      if (user.email) {
        localStorage.setItem(`landa360_tenant_email_${user.email.trim().toLowerCase()}`, JSON.stringify(nuevoTenant));
      }
      // Persistir también en metadata de Supabase Auth para no reabrir Onboarding en ningún dispositivo
      supabase.auth
        .updateUser({
          data: {
            tenant_id: nuevoTenant.id,
            tenant_snapshot: nuevoTenant,
          },
        })
        .catch(() => {});
    }
  };

  const rolActivo = roles.find((r) => r.id === rolActivoId) || roles[0] || null;
  const funcionesActivas = rolActivo ? rolActivo.funcionesIds : [];
  const esAdmin = Boolean(
    rolActivo?.id === 'rol_dueno' ||
    rolActivo?.nombre?.toLowerCase().includes('dueño') ||
    rolActivo?.nombre?.toLowerCase().includes('administrador')
  );

  // FN-1.3: Matriz de Privacidad Estricta (respeta simulación y toggle en vivo de fn_1_3_privacidad_precios)
  const puedeVerPrecios = Boolean(
    funcionesActivas.includes('fn_1_3_privacidad_precios')
  );

  const cambiarRolActivo = (rolId: string) => {
    setRolActivoId(rolId);
  };

  const crearNuevoRol = async (nombre: string, descripcion: string, funcionesIds: string[]): Promise<Rol | null> => {
    if (!tenant) return null;
    
    const dbRol = await rbacService.crearRol(tenant.id, nombre, descripcion, funcionesIds);
    
    const nuevoRol: Rol = dbRol || {
      id: `rol_${Date.now()}`,
      tenantId: tenant.id,
      nombre,
      descripcion,
      esSistema: false,
      funcionesIds
    };

    setRoles((prev) => {
      const next = [...prev, nuevoRol];
      localStorage.setItem(`landa360_roles_${tenant.id}`, JSON.stringify(next));
      return next;
    });
    return nuevoRol;
  };

  const actualizarFuncionesRol = async (rolId: string, funcionesIds: string[]): Promise<boolean> => {
    if (!tenant) return false;

    setRoles((prev) => {
      const next = prev.map((r) => (r.id === rolId ? { ...r, funcionesIds } : r));
      localStorage.setItem(`landa360_roles_${tenant.id}`, JSON.stringify(next));
      return next;
    });

    return await rbacService.actualizarFuncionesDeRol(tenant.id, rolId, funcionesIds);
  };

  const logout = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setTenantState(null);
    setRolActivoId('rol_dueno');
    localStorage.removeItem('landa360_active_user');
    localStorage.removeItem('landa360_active_tenant');
    sessionStorage.removeItem('landa360_session_locked');
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        tenant,
        roles,
        rolActivo,
        funcionesActivas,
        esAdmin,
        puedeVerPrecios,
        isLoading,
        isTenantLoading,
        setUser,
        setTenant,
        cambiarRolActivo,
        recargarRoles,
        crearNuevoRol,
        actualizarFuncionesRol,
        logout
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth debe ser usado dentro de un AuthProvider');
  return context;
}
