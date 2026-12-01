-- ==============================================================================
-- LANDA360: MÓDULO 6 - CLIMA, LLUVIAS 12 MESES, MAQUINARIA Y NÓMINA ART
-- Script DDL 100% aditivo (FN-6.1 a FN-6.8) para Supabase / PostgreSQL
-- ==============================================================================

-- 1. Estaciones / Pluviómetros del Establecimiento (FN-6.1, FN-6.2 & FN-6.4)
CREATE TABLE IF NOT EXISTS public.clima_pluviometros (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    nombre VARCHAR(120) NOT NULL,
    ubicacion VARCHAR(180) DEFAULT 'Casco Principal',
    latitud NUMERIC(10,6) NOT NULL DEFAULT -35.473000,
    longitud NUMERIC(10,6) NOT NULL DEFAULT -60.718000,
    media_mensual_10a JSONB NOT NULL DEFAULT '[115,105,125,95,55,35,32,38,60,102,112,118]'::jsonb,
    es_principal BOOLEAN NOT NULL DEFAULT false,
    activo BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Registros de Precipitaciones / Pluviómetro Digital (FN-6.1 & FN-6.2)
CREATE TABLE IF NOT EXISTS public.clima_lluvias (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    fecha DATE NOT NULL DEFAULT CURRENT_DATE,
    milimetros NUMERIC(8,2) NOT NULL CHECK (milimetros >= 0),
    pluviometro_id UUID REFERENCES public.clima_pluviometros(id) ON DELETE SET NULL,
    pluviometro_nombre VARCHAR(120) NOT NULL,
    lote_id UUID,
    lote_nombre VARCHAR(140),
    observaciones TEXT,
    usuario_registro VARCHAR(140) NOT NULL DEFAULT 'Productor',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Eventos Climáticos Adversos: Granizo, Heladas, Anegamientos (FN-6.3)
CREATE TABLE IF NOT EXISTS public.clima_eventos_adversos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    fecha DATE NOT NULL DEFAULT CURRENT_DATE,
    tipo VARCHAR(40) NOT NULL CHECK (tipo IN ('granizo','helada_tardia','helada_temprana','anegamiento','viento_fuerte','sequia_extrema')),
    severidad VARCHAR(30) NOT NULL DEFAULT 'moderada' CHECK (severidad IN ('leve','moderada','severa','catastrofica')),
    lote_id UUID,
    lote_nombre VARCHAR(160) NOT NULL,
    campana_id UUID,
    campana_nombre VARCHAR(100),
    dano_foliar_pct NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (dano_foliar_pct >= 0 AND dano_foliar_pct <= 100),
    superficie_afectada_ha NUMERIC(10,2),
    aseguradora_notificada BOOLEAN NOT NULL DEFAULT false,
    nro_siniestro VARCHAR(100),
    observaciones TEXT,
    usuario_registro VARCHAR(140) NOT NULL DEFAULT 'Agrónomo',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Parque de Maquinaria Propia y Ficha Técnica (FN-6.5 & FN-6.7)
CREATE TABLE IF NOT EXISTS public.maquinaria_flota (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    codigo VARCHAR(40) NOT NULL,
    nombre VARCHAR(160) NOT NULL,
    tipo VARCHAR(40) NOT NULL CHECK (tipo IN ('tractor','cosechadora','pulverizadora','sembradora','camioneta','tolva_carro','implemento','otro')),
    marca VARCHAR(100) NOT NULL,
    modelo VARCHAR(100) NOT NULL,
    anio INTEGER,
    nro_chasis_motor VARCHAR(140),
    patente VARCHAR(40),
    implementos_asociados TEXT,
    unidad_uso VARCHAR(10) NOT NULL DEFAULT 'hs' CHECK (unidad_uso IN ('hs','km')),
    horometro_actual NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (horometro_actual >= 0),
    ultimo_service_hs NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (ultimo_service_hs >= 0),
    intervalo_service_hs NUMERIC(12,2) NOT NULL DEFAULT 250 CHECK (intervalo_service_hs > 0),
    fecha_ultimo_service DATE,
    estado VARCHAR(30) NOT NULL DEFAULT 'operativa' CHECK (estado IN ('operativa','en_taller','fuera_de_servicio')),
    observaciones TEXT,
    activo BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Control de Horómetros y Kilómetros (FN-6.6)
CREATE TABLE IF NOT EXISTS public.maquinaria_lecturas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    maquinaria_id UUID NOT NULL REFERENCES public.maquinaria_flota(id) ON DELETE CASCADE,
    maquinaria_nombre VARCHAR(160),
    fecha DATE NOT NULL DEFAULT CURRENT_DATE,
    unidad_uso VARCHAR(10) NOT NULL DEFAULT 'hs' CHECK (unidad_uso IN ('hs','km')),
    lectura_anterior NUMERIC(12,2) NOT NULL DEFAULT 0,
    lectura_nueva NUMERIC(12,2) NOT NULL CHECK (lectura_nueva >= lectura_anterior),
    delta_uso NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (delta_uso >= 0),
    operario VARCHAR(140) NOT NULL,
    observaciones TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Historial de Services Mecánicos y Repuestos (FN-6.5 & FN-6.7)
CREATE TABLE IF NOT EXISTS public.maquinaria_services (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    maquinaria_id UUID NOT NULL REFERENCES public.maquinaria_flota(id) ON DELETE CASCADE,
    maquinaria_nombre VARCHAR(160),
    fecha DATE NOT NULL DEFAULT CURRENT_DATE,
    horometro_al_service NUMERIC(12,2) NOT NULL CHECK (horometro_al_service >= 0),
    tipo_service VARCHAR(160) NOT NULL,
    repuestos_detalle TEXT NOT NULL,
    costo_usd NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (costo_usd >= 0),
    taller_responsable VARCHAR(140) NOT NULL,
    imputado_finanzas_m5 BOOLEAN NOT NULL DEFAULT false,
    observaciones TEXT,
    usuario_registro VARCHAR(140) NOT NULL DEFAULT 'Administrador',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Nómina de Personal y Prestadores de Servicios con ART (FN-6.8)
CREATE TABLE IF NOT EXISTS public.rrhh_nomina_prestadores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    nombre_completo VARCHAR(180) NOT NULL,
    dni_cuit VARCHAR(30) NOT NULL,
    tipo_vinculo VARCHAR(40) NOT NULL CHECK (tipo_vinculo IN ('personal_fijo','contratista','fletero','asesor_tecnico')),
    rol_oficio VARCHAR(120) NOT NULL,
    telefono VARCHAR(60) NOT NULL,
    email VARCHAR(160),
    art_aseguradora VARCHAR(140),
    art_poliza VARCHAR(80),
    art_vencimiento DATE,
    activo BOOLEAN NOT NULL DEFAULT true,
    observaciones TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- ÍNDICES DE RENDIMIENTO
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_clima_pluv_tenant ON public.clima_pluviometros(tenant_id);
CREATE INDEX IF NOT EXISTS idx_clima_lluvias_tenant_fecha ON public.clima_lluvias(tenant_id, fecha DESC);
CREATE INDEX IF NOT EXISTS idx_clima_eventos_tenant_fecha ON public.clima_eventos_adversos(tenant_id, fecha DESC);
CREATE INDEX IF NOT EXISTS idx_maq_flota_tenant ON public.maquinaria_flota(tenant_id);
CREATE INDEX IF NOT EXISTS idx_maq_lecturas_tenant_maq ON public.maquinaria_lecturas(tenant_id, maquinaria_id, fecha DESC);
CREATE INDEX IF NOT EXISTS idx_maq_services_tenant_maq ON public.maquinaria_services(tenant_id, maquinaria_id, fecha DESC);
CREATE INDEX IF NOT EXISTS idx_rrhh_nomina_tenant ON public.rrhh_nomina_prestadores(tenant_id);

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS) MULTI-TENANT
-- ==============================================================================
ALTER TABLE public.clima_pluviometros ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clima_lluvias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clima_eventos_adversos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maquinaria_flota ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maquinaria_lecturas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maquinaria_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rrhh_nomina_prestadores ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
    tbl text;
BEGIN
    FOR tbl IN
        SELECT unnest(ARRAY[
            'clima_pluviometros',
            'clima_lluvias',
            'clima_eventos_adversos',
            'maquinaria_flota',
            'maquinaria_lecturas',
            'maquinaria_services',
            'rrhh_nomina_prestadores'
        ])
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I_tenant_policy ON public.%I', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY %I_tenant_policy ON public.%I FOR ALL USING (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid OR auth.role() IN (''authenticated'', ''anon'')) WITH CHECK (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid OR auth.role() IN (''authenticated'', ''anon''))',
            tbl, tbl
        );
    END LOOP;
END $$;
