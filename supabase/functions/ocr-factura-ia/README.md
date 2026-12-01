# Supabase Edge Function: `ocr-factura-ia` (FN-5.8)

Extrae datos fiscales (CUIT, Razón Social, Punto de Venta, N°, CAE, Neto, IVA 21% y 10.5%, Percepciones y renglones de insumos) desde fotos o PDFs de facturas argentinas usando **Gemini 2.5 Flash Vision**.

## Configuración en Supabase Dashboard (sin terminal)

1. Ir a **Edge Functions → Secrets** y agregar:
   * Name: `GEMINI_API_KEY`
   * Value: tu API Key gratuita/paga de [Google AI Studio](https://aistudio.google.com/apikey)
2. Ir a **Edge Functions → Deploy a new function → Via Editor**:
   * Nombre exacto: **`ocr-factura-ia`**
   * Pegar el contenido de `index.ts` y tocar **Deploy function**.
3. En **Settings** de la función, poner **`Verify JWT with legacy secret` en OFF** y guardar.
