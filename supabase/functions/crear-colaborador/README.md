# Edge Function `crear-colaborador` (Landa360)

Crea cuentas de colaboradores en **Supabase Auth** ya confirmadas (`email_confirm: true`) usando `SUPABASE_SERVICE_ROLE_KEY` y las vincula automáticamente en `public.usuarios` con el rol y establecimiento (`tenant_id`) elegidos, sin requerir confirmación manual de email.

## Despliegue en Supabase

### Opción 1 — CLI de Supabase
```bash
supabase functions deploy crear-colaborador --no-verify-jwt
```
*(La función valida internamente el JWT del usuario autenticado con `supabaseAdmin.auth.getUser(token)` y verifica que pertenezca al `tenantId`.)*

### Opción 2 — Supabase Dashboard (sin CLI)
1. Ir a **Edge Functions → Deploy a new function → Via Editor**.
2. Nombre exacto: `crear-colaborador`.
3. Pegar el contenido de `supabase/functions/crear-colaborador/index.ts`.
4. En **Details**, desactivar **Verify JWT with legacy secret** (la validación JWT se realiza dentro de la función).
5. Hacer clic en **Deploy**.

> `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` ya están inyectados automáticamente por Supabase en el entorno de la Edge Function; no requiere configurar secrets adicionales.
