// ==============================================================================
// LANDA360 — SUPABASE EDGE FUNCTION: ocr-factura-ia (FN-5.8)
// Extracción estructurada de facturas argentinas (AFIP / ARCA) por foto o PDF
// usando Gemini 2.5 Flash Vision + cruce con datos del QR oficial RG 5003.
// Requiere secret: GEMINI_API_KEY en Supabase Dashboard -> Edge Functions -> Secrets
// ==============================================================================

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const PROMPT_FACTURA_ARCA = `Eres un contador público argentino especialista en comprobantes fiscales de AFIP/ARCA e insumos agropecuarios.
Analiza la imagen o PDF de esta factura/remito y devuelve ÚNICAMENTE un objeto JSON válido con la siguiente estructura exacta (sin markdown, sin texto adicional):

{
  "tipoComprobante": "Factura A" | "Factura B" | "Factura C" | "Nota de Crédito" | "Nota de Débito" | "Liquidación Granos" | "Remito / Recibo",
  "puntoVenta": "0001",
  "numeroComprobante": "00001234",
  "fechaEmision": "YYYY-MM-DD",
  "fechaVencimiento": "YYYY-MM-DD",
  "proveedorRazonSocial": "Razón social exacta del emisor",
  "proveedorCuit": "XX-XXXXXXXX-X",
  "caeNumero": "14 dígitos numéricos del CAE o vacío si no figura",
  "moneda": "ARS" | "USD",
  "netoGravado": 0,
  "iva21": 0,
  "iva105": 0,
  "percepcionesOtros": 0,
  "totalOriginal": 0,
  "confianzaPct": 95,
  "renglones": [
    {
      "descripcion": "Nombre del insumo, gasoil, semilla o servicio",
      "cantidad": 1,
      "unidad": "lt" | "kg" | "bolsas" | "unidad" | "ha",
      "precioUnitario": 0,
      "alicuotaIva": 21 | 10.5 | 0,
      "subtotal": 0
    }
  ]
}

Reglas estrictas:
1. Todos los importes deben ser números decimales con punto (ej: 125430.50), nunca strings.
2. En agroquímicos, fertilizantes y granos presta especial atención a la discriminación entre IVA 21% e IVA 10.5% (granos/fertilizantes/hacienda).
3. Suma percepciones de IIBB, IVA, impuestos internos y conceptos no gravados en "percepcionesOtros" para que netoGravado + iva21 + iva105 + percepcionesOtros coincida con totalOriginal.
4. Si la factura está en dólares (U$S / USD / DOL), coloca moneda: "USD". De lo contrario "ARS".
5. Si no figura fechaVencimiento, suma 30 días a fechaEmision.`;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const startedAt = Date.now();

  try {
    const apiKey = Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) {
      return new Response(
        JSON.stringify({
          ok: false,
          code: 'MISSING_GEMINI_KEY',
          error:
            'Falta configurar GEMINI_API_KEY en Supabase Dashboard -> Edge Functions -> Secrets.',
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const body = await req.json();
    const { imageBase64, mimeType, qrData } = body as {
      imageBase64?: string;
      mimeType?: string;
      qrData?: Record<string, unknown>;
    };

    if (!imageBase64 || !mimeType) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Se requiere imageBase64 y mimeType (image/jpeg, image/png o application/pdf).' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Limpiar prefijo data URL si viniera incluido
    const cleanBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;

    const promptFinal = qrData
      ? `${PROMPT_FACTURA_ARCA}\n\nDatos oficiales ya decodificados del QR ARCA (prioriza estos valores fiscales exactos para CUIT, número, fecha, total y CAE, y complétalos con los renglones e impuestos de la imagen):\n${JSON.stringify(qrData)}`
      : PROMPT_FACTURA_ARCA;

    const modelosCandidatos = [
      'gemini-3.0-flash',
      'gemini-3-flash-preview',
      'gemini-2.5-flash',
      'gemini-2.5-flash-lite',
    ];

    let geminiRes: Response | null = null;
    let modeloUsado = modelosCandidatos[0];
    let ultimoError = '';

    for (const modelo of modelosCandidatos) {
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(geminiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: promptFinal },
                {
                  inlineData: {
                    mimeType,
                    data: cleanBase64,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (res.ok) {
        geminiRes = res;
        modeloUsado = modelo;
        break;
      }

      ultimoError = `(${res.status}) ${(await res.text()).slice(0, 260)}`;
      // Si es 404 (modelo no disponible para esta key), probar el siguiente modelo
      if (res.status !== 404) {
        break;
      }
    }

    if (!geminiRes) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: `Error en Gemini Vision API: ${ultimoError}`,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const geminiJson = await geminiRes.json();
    const rawText = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleanedJson = rawText.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
    const parsed = JSON.parse(cleanedJson);

    const tiempoMs = Date.now() - startedAt;

    return new Response(
      JSON.stringify({
        ok: true,
        tiempoMs,
        modelo: modeloUsado,
        data: parsed,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        ok: false,
        tiempoMs: Date.now() - startedAt,
        error: err instanceof Error ? err.message : 'Error procesando factura con AI Vision',
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
