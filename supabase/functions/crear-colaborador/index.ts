// ==============================================================================
// LANDA360 — SUPABASE EDGE FUNCTION: crear-colaborador
// Crea cuentas de colaboradores ya confirmadas (email_confirm: true) usando
// service_role y las vincula en public.usuarios sin depender de confirmación
// manual en Supabase Dashboard ni violar usuarios_id_fkey.
// ==============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function generarPasswordTemporal(): string {
  const randomNum = Math.floor(1000 + Math.random() * 9000);
  return `Landa${randomNum}!`;
}

function validarPassword(pass: string): string | null {
  if (pass.length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
  if (!/[A-Z]/.test(pass)) return 'La contraseña debe incluir al menos una letra mayúscula.';
  if (!/[0-9]/.test(pass)) return 'La contraseña debe incluir al menos un número.';
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Método no permitido. Usar POST.' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse(
        { ok: false, error: 'Faltan variables SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el servidor.' },
        500
      );
    }

    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return jsonResponse({ ok: false, error: 'Sesión requerida para crear colaboradores.' }, 401);
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // 1. Verificar identidad del usuario solicitante
    const { data: callerData, error: callerErr } = await supabaseAdmin.auth.getUser(token);
    if (callerErr || !callerData?.user) {
      return jsonResponse({ ok: false, error: 'Token de sesión inválido o expirado.' }, 401);
    }
    const caller = callerData.user;

    // 2. Parsear y validar payload
    const payload = await req.json();
    const tenantId = String(payload.tenantId || '').trim();
    const email = String(payload.email || '').trim().toLowerCase();
    const nombreCompleto = String(payload.nombreCompleto || '').trim();
    const telefono = payload.telefono ? String(payload.telefono).trim() : null;
    const rolId = String(payload.rolId || '').trim();
    const passwordInput = payload.password ? String(payload.password).trim() : '';

    if (!UUID_REGEX.test(tenantId)) {
      return jsonResponse({ ok: false, error: 'tenantId inválido (debe ser UUID).' }, 400);
    }
    if (!email || !email.includes('@')) {
      return jsonResponse({ ok: false, error: 'Correo electrónico inválido.' }, 400);
    }
    if (!nombreCompleto) {
      return jsonResponse({ ok: false, error: 'El nombre completo es obligatorio.' }, 400);
    }
    if (!UUID_REGEX.test(rolId)) {
      return jsonResponse({ ok: false, error: 'rolId inválido (debe ser UUID de un rol del establecimiento).' }, 400);
    }

    if (passwordInput) {
      const passErr = validarPassword(passwordInput);
      if (passErr) {
        return jsonResponse({ ok: false, error: passErr }, 400);
      }
    }

    // 3. Verificar que el solicitante pertenece al establecimiento y tiene rol administrador (seguridad multi-tenant + RBAC)
    const metaTenantId = caller.user_metadata?.tenant_id;
    const { data: membership } = await supabaseAdmin
      .from('usuarios')
      .select('id, rol_id')
      .eq('tenant_id', tenantId)
      .eq('id', caller.id)
      .maybeSingle();

    const perteneceAlTenant = metaTenantId === tenantId || Boolean(membership);

    if (!perteneceAlTenant) {
      return jsonResponse(
        { ok: false, error: 'No tenés permisos para dar de alta colaboradores en este establecimiento.' },
        403
      );
    }

    // Si el solicitante tiene un rol asignado en public.usuarios, validar que sea Dueño/Administrador o tenga fn_1_2_usuarios
    if (membership?.rol_id) {
      const { data: callerRol } = await supabaseAdmin
        .from('roles')
        .select('nombre')
        .eq('id', membership.rol_id)
        .maybeSingle();
      const nombreRol = (callerRol?.nombre || '').toLowerCase();
      const esAdminPorNombre = nombreRol.includes('dueño') || nombreRol.includes('administrador');

      if (!esAdminPorNombre) {
        const { data: perm } = await supabaseAdmin
          .from('rol_funciones')
          .select('funcion_id')
          .eq('rol_id', membership.rol_id)
          .eq('funcion_id', 'fn_1_2_usuarios')
          .maybeSingle();

        if (!perm) {
          return jsonResponse(
            { ok: false, error: 'Solo un Administrador puede dar de alta colaboradores en el establecimiento.' },
            403
          );
        }
      }
    }

    // 4. Obtener snapshot del tenant (para user_metadata) y verificar rol perteneciente al tenant
    const [{ data: tenantRow }, { data: rolRow }] = await Promise.all([
      supabaseAdmin.from('tenants').select('*').eq('id', tenantId).maybeSingle(),
      supabaseAdmin
        .from('roles')
        .select('id, nombre')
        .eq('id', rolId)
        .eq('tenant_id', tenantId)
        .maybeSingle(),
    ]);

    if (!tenantRow) {
      return jsonResponse({ ok: false, error: 'El establecimiento indicado no existe en la base de datos.' }, 404);
    }
    if (!rolRow) {
      return jsonResponse({ ok: false, error: 'El rol seleccionado no pertenece a este establecimiento.' }, 400);
    }

    const passwordFinal = passwordInput || generarPasswordTemporal();
    const tenantSnapshot = {
      id: tenantRow.id,
      cuit: tenantRow.cuit,
      razonSocial: tenantRow.razon_social,
      nombreFantasia: tenantRow.nombre_fantasia,
      activo: tenantRow.activo,
      createdAt: tenantRow.created_at,
    };

    // 5. Crear usuario en Supabase Auth con email_confirm: true (activo al instante, sin OK manual)
    let authUserId: string | null = null;
    let usuarioExistente = false;

    const { data: createdAuth, error: createAuthErr } = await supabaseAdmin.auth.admin.createUser({
      email,
      password: passwordFinal,
      email_confirm: true,
      user_metadata: {
        nombre_completo: nombreCompleto,
        tenant_id: tenantId,
        tenant_snapshot: tenantSnapshot,
      },
    });

    if (createAuthErr) {
      const msgLower = (createAuthErr.message || '').toLowerCase();
      if (msgLower.includes('already') || msgLower.includes('exists') || msgLower.includes('registered')) {
        // Buscar usuario existente en Auth para vincularlo al establecimiento
        const { data: listed } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
        const existing = listed?.users?.find((u) => (u.email || '').toLowerCase() === email);
        if (!existing) {
          return jsonResponse(
            { ok: false, error: 'El correo ya existe en Auth pero no se pudo recuperar su cuenta.' },
            409
          );
        }
        authUserId = existing.id;
        usuarioExistente = true;

        // Asegurar confirmación de correo y metadata de tenant si no la tenía
        await supabaseAdmin.auth.admin.updateUserById(existing.id, {
          email_confirm: true,
          user_metadata: {
            ...existing.user_metadata,
            nombre_completo: existing.user_metadata?.nombre_completo || nombreCompleto,
            tenant_id: existing.user_metadata?.tenant_id || tenantId,
            tenant_snapshot: existing.user_metadata?.tenant_snapshot || tenantSnapshot,
          },
        });
      } else {
        return jsonResponse({ ok: false, error: createAuthErr.message || 'Error al crear cuenta en Auth.' }, 400);
      }
    } else if (createdAuth?.user) {
      authUserId = createdAuth.user.id;
    }

    if (!authUserId) {
      return jsonResponse({ ok: false, error: 'No se pudo obtener el ID de usuario en Auth.' }, 500);
    }

    // 6. Vincular en public.usuarios (cumple FK usuarios_id_fkey contra auth.users)
    const { data: usuarioRow, error: upsertErr } = await supabaseAdmin
      .from('usuarios')
      .upsert(
        {
          id: authUserId,
          tenant_id: tenantId,
          rol_id: rolId,
          email,
          nombre_completo: nombreCompleto,
          telefono,
          activo: true,
        },
        { onConflict: 'id' }
      )
      .select('id, email, nombre_completo, rol_id, telefono, activo, created_at')
      .single();

    if (upsertErr) {
      return jsonResponse(
        { ok: false, error: `Cuenta creada en Auth, pero falló vínculo en usuarios: ${upsertErr.message}` },
        500
      );
    }

    // 7. Auditoría inmutable (no bloqueante)
    try {
      await supabaseAdmin.from('audit_log').insert({
        tenant_id: tenantId,
        user_id: caller.id,
        tabla_afectada: 'usuarios',
        registro_id: authUserId,
        accion: 'ALTA_COLABORADOR',
        valores_nuevos: {
          email,
          nombreCompleto,
          rol: rolRow.nombre,
          emailConfirmadoAutomatico: true,
        },
      });
    } catch {
      // No bloquear respuesta si el trigger ya registró el INSERT
    }

    return jsonResponse(
      {
        ok: true,
        usuarioExistente,
        passwordTemporal: usuarioExistente ? null : passwordFinal,
        colaborador: {
          id: usuarioRow.id,
          email: usuarioRow.email,
          nombreCompleto: usuarioRow.nombre_completo,
          rolId: usuarioRow.rol_id,
          rolNombre: rolRow.nombre,
          telefono: usuarioRow.telefono || '',
          estado: usuarioRow.activo ? 'activo' : 'invitado',
          createdAt: usuarioRow.created_at || new Date().toISOString(),
        },
      },
      201
    );
  } catch (err: unknown) {
    const error = err as Error;
    return jsonResponse({ ok: false, error: error.message || 'Error interno en crear-colaborador.' }, 500);
  }
});
