# Supabase Edge Function: `sync-pizarra-bcr`

Sincroniza en vivo los precios de pizarra directamente desde **Cámara Arbitral de Cereales (BCR Rosario)** (`https://www.cac.bcr.com.ar/es/precios-de-pizarra`) y las cotizaciones de dólar (**Oficial BNA** y **MEP**) desde `dolarapi.com`, sin problemas de CORS en el navegador.

## 1. Despliegue en Supabase

Desde la raíz del proyecto (requiere [Supabase CLI](https://supabase.com/docs/guides/cli)):

```bash
supabase login
supabase link --project-ref <TU_PROJECT_REF>
supabase functions deploy sync-pizarra-bcr --no-verify-jwt
```

> Las variables `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` las inyecta Supabase automáticamente en el entorno de Edge Functions.

## 2. Invocación desde el Frontend (ya integrada en `stockService.ts`)

`stockService.sincronizarCierreDiarioBCR(tenantId)` invoca automáticamente esta función como prioridad 1:

```ts
const { data } = await supabase.functions.invoke('sync-pizarra-bcr', {
  body: { tenant_id: tenantId },
});
```

## 3. Opcional: Actualización Automática Diaria (Cron 18:30 hs ART)

En el SQL Editor de Supabase (con las extensiones `pg_cron` y `pg_net` habilitadas):

```sql
SELECT cron.schedule(
  'sync-pizarra-bcr-diario',
  '30 21 * * 1-5', -- 21:30 UTC = 18:30 ART, lunes a viernes tras cierre de rueda
  $$
  SELECT net.http_post(
    url := 'https://<TU_PROJECT_REF>.supabase.co/functions/v1/sync-pizarra-bcr',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{"sync_all_tenants": true}'::jsonb
  );
  $$
);
```
