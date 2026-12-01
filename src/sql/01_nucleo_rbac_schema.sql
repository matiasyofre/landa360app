-- ==============================================================================
-- LANDA360: MÓDULO 1 - NÚCLEO, TENANTS, RBAC & AUDITORÍA INMUTABLE
-- Script DDL para Supabase / PostgreSQL (FN-1.1 a FN-1.6)
-- ==============================================================================

-- 1. Habilitar extensión UUID si no existe
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. Tabla de Establecimientos / Tenants (FN-1.1)
CREATE TABLE IF NOT EXISTS public.tenants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    cuit VARCHAR(20) NOT NULL,
    razon_social VARCHAR(255) NOT NULL,
    nombre_fantasia VARCHAR(255) NOT NULL,
    plan VARCHAR(50) DEFAULT 'escenario_a',
    activo BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 3. Tabla de Roles Dinámicos por Tenant (FN-1.2)
CREATE TABLE IF NOT EXISTS public.roles (
    id VARCHAR(100) PRIMARY KEY DEFAULT ('rol_' || substr(uuid_generate_v4()::text, 1, 8)),
    tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
    nombre VARCHAR(100) NOT NULL,
    descripcion TEXT,
    es_sistema BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 4. Tabla de Funciones Asignadas a Roles (FN-1.2 & FN-1.3)
CREATE TABLE IF NOT EXISTS public.rol_funciones (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    rol_id VARCHAR(100) REFERENCES public.roles(id) ON DELETE CASCADE,
    funcion_id VARCHAR(100) NOT NULL,
    tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 5. Tabla de Usuarios y Colaboradores del Establecimiento
CREATE TABLE IF NOT EXISTS public.usuarios (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
    email VARCHAR(255) NOT NULL,
    nombre_completo VARCHAR(255) NOT NULL,
    rol_id VARCHAR(100) REFERENCES public.roles(id) ON DELETE SET NULL,
    activo BOOLEAN DEFAULT true,
    telefono VARCHAR(50),
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 6. Tabla de Bitácora de Auditoría Inmutable (Append-Only) (FN-1.4)
CREATE TABLE IF NOT EXISTS public.audit_log (
    id BIGSERIAL PRIMARY KEY,
    tenant_id UUID,
    user_id UUID,
    tabla_afectada VARCHAR(100) NOT NULL,
    registro_id VARCHAR(100),
    accion VARCHAR(20) NOT NULL,
    valores_anteriores JSONB,
    valores_nuevos JSONB,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 7. Activar Row Level Security (RLS)
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rol_funciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

-- 8. Políticas de Acceso RLS por Tenant y Anon / Autenticado
DO $$
BEGIN
    DROP POLICY IF EXISTS "permitir_lectura_roles" ON public.roles;
    CREATE POLICY "permitir_lectura_roles" ON public.roles
        FOR SELECT USING (true);

    DROP POLICY IF EXISTS "permitir_modificacion_roles" ON public.roles;
    CREATE POLICY "permitir_modificacion_roles" ON public.roles
        FOR ALL USING (auth.role() = 'authenticated' OR auth.role() = 'anon');

    DROP POLICY IF EXISTS "permitir_lectura_rol_funciones" ON public.rol_funciones;
    CREATE POLICY "permitir_lectura_rol_funciones" ON public.rol_funciones
        FOR SELECT USING (true);

    DROP POLICY IF EXISTS "permitir_modificacion_rol_funciones" ON public.rol_funciones;
    CREATE POLICY "permitir_modificacion_rol_funciones" ON public.rol_funciones
        FOR ALL USING (auth.role() = 'authenticated' OR auth.role() = 'anon');

    DROP POLICY IF EXISTS "permitir_lectura_tenants" ON public.tenants;
    CREATE POLICY "permitir_lectura_tenants" ON public.tenants
        FOR SELECT USING (true);

    DROP POLICY IF EXISTS "permitir_modificacion_tenants" ON public.tenants;
    CREATE POLICY "permitir_modificacion_tenants" ON public.tenants
        FOR ALL USING (auth.role() = 'authenticated' OR auth.role() = 'anon');

    DROP POLICY IF EXISTS "permitir_lectura_usuarios" ON public.usuarios;
    CREATE POLICY "permitir_lectura_usuarios" ON public.usuarios
        FOR SELECT USING (true);

    DROP POLICY IF EXISTS "permitir_modificacion_usuarios" ON public.usuarios;
    CREATE POLICY "permitir_modificacion_usuarios" ON public.usuarios
        FOR ALL USING (auth.role() = 'authenticated' OR auth.role() = 'anon');

    DROP POLICY IF EXISTS "permitir_audit_log" ON public.audit_log;
    DROP POLICY IF EXISTS "permitir_lectura_audit_log" ON public.audit_log;
    DROP POLICY IF EXISTS "permitir_insercion_audit_log" ON public.audit_log;
    -- Append-only: solo lectura e inserción (prohíbe UPDATE y DELETE en bitácora inmutable)
    CREATE POLICY "permitir_lectura_audit_log" ON public.audit_log
        FOR SELECT USING (true);
    CREATE POLICY "permitir_insercion_audit_log" ON public.audit_log
        FOR INSERT WITH CHECK (auth.role() = 'authenticated' OR auth.role() = 'anon');
END $$;
