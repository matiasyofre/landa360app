-- ==============================================================================
-- LANDA360: MÓDULO 4 - STOCK DE GRANOS, INSUMOS & GALPÓN (FN-4.1 A FN-4.7)
-- Esquema 100% ADITIVO (retrocompatible con base compartida dev/stage)
-- Con aislamiento multi-tenant RLS y trazabilidad auditable.
-- ==============================================================================

-- 1. FN-4.1: Gestión de Silos Fijos y Silobolsas
CREATE TABLE IF NOT EXISTS stock_silos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    codigo VARCHAR(60) NOT NULL,               -- Ej: SB-2026-01, SILO-CHAPA-02
    nombre VARCHAR(120) NOT NULL,
    tipo VARCHAR(30) NOT NULL DEFAULT 'silobolsa' CHECK (tipo IN ('silobolsa', 'silo_chapa', 'celda', 'tolva_acopio')),
    cultivo VARCHAR(60) NOT NULL,              -- Soja, Maíz, Trigo, Girasol, Sorgo, Cebada
    campana VARCHAR(30) DEFAULT '2025/2026',
    ubicacion VARCHAR(150),                    -- Lote o casco donde se encuentra
    capacidad_tn NUMERIC(10,2) NOT NULL CHECK (capacidad_tn > 0),
    toneladas_actuales NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (toneladas_actuales >= 0),
    humedad_pct NUMERIC(5,2) NOT NULL DEFAULT 13.50,
    temperatura_c NUMERIC(5,2) NOT NULL DEFAULT 20.00,
    estado_conservacion VARCHAR(30) NOT NULL DEFAULT 'optimo' CHECK (estado_conservacion IN ('optimo', 'alerta_humedad', 'alerta_temperatura', 'critico', 'vacio')),
    fecha_embolsado DATE NOT NULL DEFAULT CURRENT_DATE,
    calidad_grado VARCHAR(30) DEFAULT 'Grado 2',
    observaciones TEXT,
    activo BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. FN-4.2: Cotizaciones Pizarra Bolsa de Comercio de Rosario (BCR)
CREATE TABLE IF NOT EXISTS stock_pizarra_precios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    cultivo VARCHAR(60) NOT NULL,
    precio_usd_tn NUMERIC(10,2) NOT NULL CHECK (precio_usd_tn >= 0),
    precio_ars_tn NUMERIC(14,2) DEFAULT 0,
    variacion_diaria_pct NUMERIC(6,2) DEFAULT 0,
    fuente VARCHAR(100) DEFAULT 'Pizarra BCR Rosario',
    fecha_cotizacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (tenant_id, cultivo)
);

-- 3. FN-4.3: Registro de Movimientos de Cereal (Cosecha, Venta, Mermas SAGyP)
CREATE TABLE IF NOT EXISTS stock_movimientos_granos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    silo_id UUID REFERENCES stock_silos(id) ON DELETE CASCADE,
    tipo_movimiento VARCHAR(30) NOT NULL CHECK (tipo_movimiento IN ('ingreso_cosecha', 'egreso_venta', 'extraccion_parcial', 'consumo_ganadero', 'traslado_interno', 'ajuste_merma')),
    fecha DATE NOT NULL DEFAULT CURRENT_DATE,
    cultivo VARCHAR(60) NOT NULL,
    carta_porte VARCHAR(80),
    patente_camion VARCHAR(30),
    chofer VARCHAR(120),
    origen_destino VARCHAR(150),
    peso_bruto_kg NUMERIC(12,2) NOT NULL CHECK (peso_bruto_kg >= 0),
    tara_kg NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (tara_kg >= 0),
    peso_neto_fisico_kg NUMERIC(12,2) NOT NULL CHECK (peso_neto_fisico_kg >= 0),
    humedad_pct NUMERIC(5,2) NOT NULL DEFAULT 13.50,
    humedad_base_sagyp_pct NUMERIC(5,2) NOT NULL DEFAULT 13.50,
    zaranda_pct NUMERIC(5,2) NOT NULL DEFAULT 0.00,
    merma_secado_pct NUMERIC(6,3) NOT NULL DEFAULT 0.000,
    merma_manipuleo_pct NUMERIC(6,3) NOT NULL DEFAULT 0.000,
    merma_total_pct NUMERIC(6,3) NOT NULL DEFAULT 0.000,
    merma_total_kg NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    toneladas_netas_comerciales NUMERIC(10,3) NOT NULL CHECK (toneladas_netas_comerciales >= 0),
    precio_pizarra_usd_tn NUMERIC(10,2),
    usuario_registro VARCHAR(150),
    observaciones TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. FN-4.4 & FN-4.5: Galpón de Insumos, Almacén de Fitosanitarios y Costo PPP
CREATE TABLE IF NOT EXISTS stock_insumos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    codigo VARCHAR(50) NOT NULL,
    nombre VARCHAR(150) NOT NULL,
    familia VARCHAR(40) NOT NULL CHECK (familia IN ('Herbicida', 'Insecticida', 'Fungicida', 'Fertilizante', 'Semilla', 'Combustible', 'Coadyuvante', 'Veterinario', 'Otro')),
    principio_activo VARCHAR(150),
    unidad VARCHAR(20) NOT NULL CHECK (unidad IN ('lt', 'kg', 'bolsas', 'dosis', 'unidad')),
    deposito VARCHAR(100) DEFAULT 'Galpón Principal Casco',
    lote_fabricacion VARCHAR(80),
    fecha_vencimiento DATE,
    stock_actual NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (stock_actual >= 0),
    stock_minimo NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (stock_minimo >= 0),
    ppp_usd NUMERIC(12,4) NOT NULL DEFAULT 0 CHECK (ppp_usd >= 0), -- Costo Promedio Ponderado USD
    ultimo_precio_compra_usd NUMERIC(12,4) DEFAULT 0,
    proveedor_habitual VARCHAR(150),
    activo BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. FN-4.4 & FN-4.5: Movimientos de Insumos (Ingresos con recálculo PPP y Egresos por OT)
CREATE TABLE IF NOT EXISTS stock_movimientos_insumos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    insumo_id UUID REFERENCES stock_insumos(id) ON DELETE CASCADE,
    tipo VARCHAR(30) NOT NULL CHECK (tipo IN ('ingreso_compra', 'egreso_ot', 'ajuste_positivo', 'ajuste_negativo', 'devolucion')),
    fecha DATE NOT NULL DEFAULT CURRENT_DATE,
    cantidad NUMERIC(12,3) NOT NULL CHECK (cantidad > 0),
    unidad VARCHAR(20) NOT NULL,
    precio_unitario_usd NUMERIC(12,4) DEFAULT 0,
    ppp_anterior_usd NUMERIC(12,4) DEFAULT 0,
    ppp_nuevo_usd NUMERIC(12,4) DEFAULT 0,
    stock_anterior NUMERIC(12,3) DEFAULT 0,
    stock_posterior NUMERIC(12,3) DEFAULT 0,
    referencia_documento VARCHAR(120),         -- N° Remito, Factura o N° de Orden de Trabajo M2
    ot_id UUID,                                -- Vínculo opcional con ordenes_trabajo (M2)
    proveedor VARCHAR(150),
    usuario_responsable VARCHAR(150) NOT NULL,
    observaciones TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. FN-4.6: Pedidos de Reposición generados desde Alertas de Stock Crítico
CREATE TABLE IF NOT EXISTS stock_pedidos_reposicion (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    numero_pedido VARCHAR(40) NOT NULL,
    insumo_id UUID REFERENCES stock_insumos(id) ON DELETE SET NULL,
    insumo_nombre VARCHAR(150) NOT NULL,
    unidad VARCHAR(20) NOT NULL,
    stock_al_momento NUMERIC(12,3) NOT NULL,
    stock_comprometido_ot NUMERIC(12,3) DEFAULT 0,
    cantidad_solicitada NUMERIC(12,3) NOT NULL CHECK (cantidad_solicitada > 0),
    costo_estimado_usd NUMERIC(12,2) DEFAULT 0,
    prioridad VARCHAR(20) NOT NULL DEFAULT 'alta' CHECK (prioridad IN ('critica', 'alta', 'normal')),
    proveedor_sugerido VARCHAR(150),
    estado VARCHAR(20) NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador', 'enviado', 'recibido', 'cancelado')),
    solicitado_por VARCHAR(150) NOT NULL,
    fecha_solicitud TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    observaciones TEXT
);

-- 7. FN-4.7: Ajustes de Inventario y Auditoría Física de Galpón
CREATE TABLE IF NOT EXISTS stock_ajustes_auditoria (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    insumo_id UUID REFERENCES stock_insumos(id) ON DELETE CASCADE,
    insumo_nombre VARCHAR(150) NOT NULL,
    unidad VARCHAR(20) NOT NULL,
    stock_teorico NUMERIC(12,3) NOT NULL,
    stock_fisico_contado NUMERIC(12,3) NOT NULL,
    diferencia NUMERIC(12,3) NOT NULL,
    impacto_usd NUMERIC(12,2) DEFAULT 0,
    motivo VARCHAR(40) NOT NULL CHECK (motivo IN ('rotura_envase', 'merma_evaporacion', 'derrame', 'error_carga', 'sobrante_conteo', 'vencimiento', 'otro')),
    justificacion TEXT NOT NULL,               -- Obligatoria: no se permiten ajustes sin motivo
    usuario_firmante VARCHAR(150) NOT NULL,    -- Obligatorio: no se permiten ajustes anónimos
    rol_firmante VARCHAR(80) NOT NULL,
    fecha_auditoria TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índices de rendimiento
CREATE INDEX IF NOT EXISTS idx_stock_silos_tenant ON stock_silos(tenant_id);
CREATE INDEX IF NOT EXISTS idx_stock_mov_granos_tenant_silo ON stock_movimientos_granos(tenant_id, silo_id);
CREATE INDEX IF NOT EXISTS idx_stock_insumos_tenant ON stock_insumos(tenant_id);
CREATE INDEX IF NOT EXISTS idx_stock_mov_insumos_tenant ON stock_movimientos_insumos(tenant_id, insumo_id);
CREATE INDEX IF NOT EXISTS idx_stock_pedidos_tenant ON stock_pedidos_reposicion(tenant_id);
CREATE INDEX IF NOT EXISTS idx_stock_ajustes_tenant ON stock_ajustes_auditoria(tenant_id);

-- RLS: Habilitación multi-tenant en todas las tablas M4
ALTER TABLE stock_silos ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_pizarra_precios ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movimientos_granos ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_insumos ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movimientos_insumos ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_pedidos_reposicion ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_ajustes_auditoria ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
    tbl text;
BEGIN
    FOR tbl IN
        SELECT tablename FROM pg_tables
        WHERE schemaname = 'public'
        AND tablename LIKE 'stock_%'
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I_tenant_policy ON %I', tbl, tbl);
        EXECUTE format('CREATE POLICY %I_tenant_policy ON %I FOR ALL USING (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid)', tbl, tbl);
    END LOOP;
END $$;
