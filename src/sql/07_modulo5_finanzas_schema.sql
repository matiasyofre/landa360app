-- ==============================================================================
-- LANDA360: MÓDULO 5 - FINANZAS BIMONETARIAS, TESORERÍA & OCR (FN-5.1 A FN-5.8)
-- Esquema 100% ADITIVO (retrocompatible con base compartida dev/stage)
-- Con aislamiento multi-tenant RLS y fijación inmutable de tipo de cambio.
-- ==============================================================================

-- 1. FN-5.1: Cuentas Bancarias, Cajas y Billeteras (Bimonetario ARS / USD)
CREATE TABLE IF NOT EXISTS finanzas_cuentas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    nombre VARCHAR(120) NOT NULL,               -- Ej: Banco Galicia CC ARS, Caja Efectivo Casco, Comitente MEP
    tipo VARCHAR(30) NOT NULL CHECK (tipo IN ('banco_cc', 'banco_ca', 'caja_efectivo', 'cuenta_comitente', 'billetera')),
    entidad VARCHAR(100),                       -- Banco Galicia, BBVA, BNA, Balanz, Casco
    moneda VARCHAR(5) NOT NULL CHECK (moneda IN ('ARS', 'USD')),
    cbu_alias VARCHAR(120),
    saldo_actual NUMERIC(16,2) NOT NULL DEFAULT 0.00,
    saldo_extracto_conciliado NUMERIC(16,2) DEFAULT 0.00,
    fecha_ultima_conciliacion DATE,
    activo BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. FN-5.2, FN-5.3 & FN-5.8: Comprobantes de Compras, Gastos y OCR ARCA
CREATE TABLE IF NOT EXISTS finanzas_comprobantes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    tipo_comprobante VARCHAR(30) NOT NULL CHECK (tipo_comprobante IN ('Factura A', 'Factura B', 'Factura C', 'Nota de Crédito', 'Nota de Débito', 'Liquidación Granos', 'Remito / Recibo')),
    punto_venta VARCHAR(10) NOT NULL DEFAULT '0001',
    numero_comprobante VARCHAR(20) NOT NULL,
    fecha_emision DATE NOT NULL,
    fecha_vencimiento DATE NOT NULL,
    proveedor_razon_social VARCHAR(180) NOT NULL,
    proveedor_cuit VARCHAR(20) NOT NULL,
    cae_numero VARCHAR(20),
    cae_valido BOOLEAN DEFAULT false,
    qr_arca_raw TEXT,

    -- Moneda e Inmutabilidad Cambiaria (FN-5.3)
    moneda VARCHAR(5) NOT NULL CHECK (moneda IN ('ARS', 'USD')),
    tc_operacion_inmutable NUMERIC(12,4) NOT NULL CHECK (tc_operacion_inmutable > 0), -- Fijado al día de operación
    neto_gravado NUMERIC(16,2) NOT NULL DEFAULT 0.00,
    iva_21 NUMERIC(16,2) NOT NULL DEFAULT 0.00,
    iva_105 NUMERIC(16,2) NOT NULL DEFAULT 0.00,
    percepciones_otros NUMERIC(16,2) NOT NULL DEFAULT 0.00,
    total_original NUMERIC(16,2) NOT NULL DEFAULT 0.00,
    monto_usd_inmutable NUMERIC(16,2) NOT NULL DEFAULT 0.00, -- Blindado contra devaluación
    monto_ars_inmutable NUMERIC(16,2) NOT NULL DEFAULT 0.00,

    -- Imputación cruzada M2 / M3 / M4 / Estructura
    centro_costo_tipo VARCHAR(30) NOT NULL DEFAULT 'estructura' CHECK (centro_costo_tipo IN ('lote_agricola', 'rodeo_ganadero', 'galpon_insumos', 'maquinaria', 'estructura')),
    centro_costo_id VARCHAR(80),
    centro_costo_nombre VARCHAR(150),
    rubro VARCHAR(60) DEFAULT 'Insumos y Agroquímicos',

    -- Estado de Pago (FN-5.5)
    estado_pago VARCHAR(25) NOT NULL DEFAULT 'pendiente' CHECK (estado_pago IN ('pendiente', 'pagado_parcial', 'pagado', 'anulado')),
    monto_pagado NUMERIC(16,2) NOT NULL DEFAULT 0.00,
    fecha_pago DATE,
    orden_pago_nro VARCHAR(40),

    -- OCR & Adjunto Storage (FN-5.8)
    origen_carga VARCHAR(25) NOT NULL DEFAULT 'manual' CHECK (origen_carga IN ('manual', 'ocr_ia_vision', 'qr_arca')),
    archivo_storage_path TEXT,
    archivo_nombre VARCHAR(180),
    renglones_json JSONB DEFAULT '[]'::jsonb,
    ingresado_galpon_m4 BOOLEAN DEFAULT false,
    usuario_registro VARCHAR(150),
    observaciones TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. FN-5.4: Cartera de Cheques Físicos y e-Cheqs Diferidos
CREATE TABLE IF NOT EXISTS finanzas_cheques (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    tipo_cartera VARCHAR(20) NOT NULL CHECK (tipo_cartera IN ('propio_emitido', 'tercero_recibido')),
    formato VARCHAR(15) NOT NULL DEFAULT 'echeq' CHECK (formato IN ('fisico', 'echeq')),
    numero_cheque VARCHAR(50) NOT NULL,
    banco_librador VARCHAR(120) NOT NULL,
    librador_beneficiario VARCHAR(180) NOT NULL,
    cuit_relacionado VARCHAR(20),
    moneda VARCHAR(5) NOT NULL DEFAULT 'ARS' CHECK (moneda IN ('ARS', 'USD')),
    importe NUMERIC(16,2) NOT NULL CHECK (importe > 0),
    tc_inmutable NUMERIC(12,4) NOT NULL DEFAULT 1596.00,
    importe_usd_inmutable NUMERIC(16,2) NOT NULL DEFAULT 0.00,
    fecha_emision DATE NOT NULL,
    fecha_vencimiento DATE NOT NULL,
    cuenta_id UUID REFERENCES finanzas_cuentas(id) ON DELETE SET NULL,
    comprobante_id UUID REFERENCES finanzas_comprobantes(id) ON DELETE SET NULL,
    estado VARCHAR(25) NOT NULL DEFAULT 'en_cartera' CHECK (estado IN ('en_cartera', 'emitido_pendiente', 'depositado', 'debitado', 'cobrado', 'endosado', 'rechazado')),
    observaciones TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. FN-5.1 & FN-5.6: Movimientos de Tesorería y Cobranzas Proyectadas (Cash Flow)
CREATE TABLE IF NOT EXISTS finanzas_movimientos_caja (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    cuenta_id UUID REFERENCES finanzas_cuentas(id) ON DELETE CASCADE,
    tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('ingreso', 'egreso', 'transferencia')),
    fecha DATE NOT NULL DEFAULT CURRENT_DATE,
    concepto VARCHAR(200) NOT NULL,
    moneda VARCHAR(5) NOT NULL CHECK (moneda IN ('ARS', 'USD')),
    monto NUMERIC(16,2) NOT NULL CHECK (monto > 0),
    tc_operacion_inmutable NUMERIC(12,4) NOT NULL,
    monto_usd_inmutable NUMERIC(16,2) NOT NULL,
    comprobante_id UUID REFERENCES finanzas_comprobantes(id) ON DELETE SET NULL,
    cheque_id UUID REFERENCES finanzas_cheques(id) ON DELETE SET NULL,
    orden_pago_nro VARCHAR(40),
    conciliado BOOLEAN DEFAULT false,
    usuario_registro VARCHAR(150),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. FN-5.6: Cobranzas Futuras Pactadas (Ventas de Granos / Hacienda para Cash Flow)
CREATE TABLE IF NOT EXISTS finanzas_cobranzas_proyectadas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    fecha_cobro_estimada DATE NOT NULL,
    cliente_comprador VARCHAR(180) NOT NULL,
    concepto VARCHAR(200) NOT NULL,
    origen VARCHAR(30) DEFAULT 'venta_granos' CHECK (origen IN ('venta_granos', 'venta_hacienda', 'alquiler', 'otro')),
    moneda VARCHAR(5) NOT NULL CHECK (moneda IN ('ARS', 'USD')),
    monto NUMERIC(16,2) NOT NULL CHECK (monto > 0),
    tc_estimado NUMERIC(12,4) NOT NULL,
    monto_usd_estimado NUMERIC(16,2) NOT NULL,
    estado VARCHAR(20) NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'cobrada', 'anulada')),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. FN-5.7: Cotizaciones de Hacienda MAG Cañuelas
CREATE TABLE IF NOT EXISTS finanzas_cotizaciones_hacienda (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    categoria VARCHAR(80) NOT NULL,             -- Novillito, Novillo, Vaquillona, Vaca, Índice Arrendamiento
    precio_ars_kg NUMERIC(12,2) NOT NULL DEFAULT 0,
    precio_usd_kg NUMERIC(10,3) NOT NULL DEFAULT 0,
    variacion_pct NUMERIC(6,2) DEFAULT 0,
    fuente VARCHAR(120) DEFAULT 'MAG Cañuelas',
    fecha_cotizacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, categoria)
);

-- Índices de rendimiento
CREATE INDEX IF NOT EXISTS idx_finanzas_cuentas_tenant ON finanzas_cuentas(tenant_id);
CREATE INDEX IF NOT EXISTS idx_finanzas_comp_tenant_venc ON finanzas_comprobantes(tenant_id, fecha_vencimiento);
CREATE INDEX IF NOT EXISTS idx_finanzas_cheques_tenant_venc ON finanzas_cheques(tenant_id, fecha_vencimiento);
CREATE INDEX IF NOT EXISTS idx_finanzas_mov_tenant ON finanzas_movimientos_caja(tenant_id, cuenta_id);
CREATE INDEX IF NOT EXISTS idx_finanzas_cobr_tenant ON finanzas_cobranzas_proyectadas(tenant_id, fecha_cobro_estimada);

-- RLS multi-tenant en todas las tablas M5
ALTER TABLE finanzas_cuentas ENABLE ROW LEVEL SECURITY;
ALTER TABLE finanzas_comprobantes ENABLE ROW LEVEL SECURITY;
ALTER TABLE finanzas_cheques ENABLE ROW LEVEL SECURITY;
ALTER TABLE finanzas_movimientos_caja ENABLE ROW LEVEL SECURITY;
ALTER TABLE finanzas_cobranzas_proyectadas ENABLE ROW LEVEL SECURITY;
ALTER TABLE finanzas_cotizaciones_hacienda ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
    tbl text;
BEGIN
    FOR tbl IN
        SELECT tablename FROM pg_tables
        WHERE schemaname = 'public'
        AND tablename LIKE 'finanzas_%'
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I_tenant_policy ON %I', tbl, tbl);
        EXECUTE format('CREATE POLICY %I_tenant_policy ON %I FOR ALL USING (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid)', tbl, tbl);
    END LOOP;
END $$;

-- Nota para Supabase Storage (FN-5.8):
-- Crear bucket privado 'facturas-compras' desde Dashboard -> Storage -> New Bucket (Private)
-- o ejecutando: INSERT INTO storage.buckets (id, name, public) VALUES ('facturas-compras', 'facturas-compras', false) ON CONFLICT DO NOTHING;
