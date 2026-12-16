-- ==============================================================================
-- PATCH QA STAGE (2026-12-15): FIX TRIGGER AUDITORÍA EN rol_funciones (HALLAZGO-04)
-- Ejecutar en Supabase Dashboard > SQL Editor (idempotente)
-- ==============================================================================

-- 1. Asegurar que audit_log.registro_id acepte texto/UUID sin error 42804
ALTER TABLE public.audit_log
    ALTER COLUMN registro_id TYPE VARCHAR(100) USING registro_id::TEXT;

-- 2. Reemplazar fn_audit_trigger() sin acceder a NEW.id / OLD.id directamente
--    (evita 400 code 42703: record "new" has no field "id" en public.rol_funciones)
CREATE OR REPLACE FUNCTION public.fn_audit_trigger()
RETURNS TRIGGER AS $$
DECLARE
    v_tenant_id UUID;
    v_record_id VARCHAR(100);
    v_old_values JSONB := NULL;
    v_new_values JSONB := NULL;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_old_values := to_jsonb(OLD);
        v_record_id := COALESCE(v_old_values->>'id', v_old_values->>'rol_id');
        v_tenant_id := CASE
            WHEN TG_TABLE_NAME = 'tenants' THEN (v_old_values->>'id')::UUID
            ELSE (v_old_values->>'tenant_id')::UUID
        END;
    ELSIF TG_OP = 'UPDATE' THEN
        v_old_values := to_jsonb(OLD);
        v_new_values := to_jsonb(NEW);
        v_record_id := COALESCE(v_new_values->>'id', v_new_values->>'rol_id');
        v_tenant_id := CASE
            WHEN TG_TABLE_NAME = 'tenants' THEN (v_new_values->>'id')::UUID
            ELSE (v_new_values->>'tenant_id')::UUID
        END;
    ELSIF TG_OP = 'INSERT' THEN
        v_new_values := to_jsonb(NEW);
        v_record_id := COALESCE(v_new_values->>'id', v_new_values->>'rol_id');
        v_tenant_id := CASE
            WHEN TG_TABLE_NAME = 'tenants' THEN (v_new_values->>'id')::UUID
            ELSE (v_new_values->>'tenant_id')::UUID
        END;
    END IF;

    INSERT INTO public.audit_log (
        tenant_id,
        user_id,
        tabla_afectada,
        registro_id,
        accion,
        valores_anteriores,
        valores_nuevos,
        created_at
    ) VALUES (
        v_tenant_id,
        auth.uid(),
        TG_TABLE_NAME,
        v_record_id,
        TG_OP,
        v_old_values,
        v_new_values,
        NOW()
    );

    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
