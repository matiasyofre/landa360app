# Supabase Edge Function: `sync-mag-canuelas` (FN-5.7)

Consulta en vivo las cotizaciones de hacienda en pie desde el **Mercado Agroganadero de Cañuelas** (`mercadoagroganadero.com.ar`) y las convierte a `USD/kg` usando `DolarAPI`.

## Despliegue en Supabase Dashboard

1. Ir a **Edge Functions → Deploy a new function → Via Editor**.
2. Nombre exacto: **`sync-mag-canuelas`**.
3. Pegar `index.ts`, tocar **Deploy function** y desactivar **`Verify JWT with legacy secret`** en Settings.
