// Edge Function "erkennen": wertet ein Foto mit der Claude API aus.
// Benötigt das Secret ANTHROPIC_API_KEY (Supabase → Edge Functions → Secrets).
// Optional: ANTHROPIC_MODEL (Standard: claude-haiku-5-5).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const KATEGORIEN = ["Fliesen & Naturstein", "Parkett & Laminat", "Vinyl & Teppich", "Farben & Lacke", "Tapeten", "Holz & Platten", "Dämmung & Trockenbau", "Sanitär", "Elektro & Licht", "Fenster & Türen", "Sonstiges"];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Nur POST" }, 405);

  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return json({ error: "KI ist noch nicht eingerichtet. Bitte Daten von Hand eintragen." }, 503);

  let image = "", mediaType = "image/jpeg";
  try {
    const body = await req.json();
    image = String(body.image || "");
    if (body.mediaType === "image/webp") mediaType = "image/webp";
  } catch { return json({ error: "Ungültige Anfrage" }, 400); }
  if (!image || image.length > 2_800_000) return json({ error: "Bild fehlt oder ist zu groß" }, 400);

  const prompt = `Du siehst ein Foto von Baumaterial (z. B. Fliese, Farbe, Bodenbelag, Verpackung oder Etikett).
Gib NUR ein JSON-Objekt zurück, ohne weiteren Text, mit diesen Feldern:
{"title": kurzer deutscher Titel (max 80 Zeichen),
 "category": eine aus ${JSON.stringify(KATEGORIEN)},
 "manufacturer": Hersteller oder "",
 "series": Serie/Produktname oder "",
 "color": Farbe/Farbton oder "",
 "dimensions": Maße/Format oder "",
 "confidence": "hoch" | "mittel" | "niedrig"}
Rate nichts, was nicht sichtbar oder lesbar ist; lass solche Felder leer.`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: Deno.env.get("ANTHROPIC_MODEL") || "claude-haiku-5-5",
      max_tokens: 400,
      messages: [{ role: "user", content: [
        { type: "image", source: { type: "base64", media_type: mediaType, data: image } },
        { type: "text", text: prompt },
      ] }],
    }),
  });
  if (!res.ok) {
    console.error("Anthropic", res.status, await res.text());
    return json({ error: "Die KI ist gerade nicht erreichbar. Bitte Daten von Hand eintragen." }, 502);
  }
  const data = await res.json();
  const text = (data.content || []).map((c: { text?: string }) => c.text || "").join("");
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return json({ error: "Nichts erkannt" }, 422);
  try {
    const r = JSON.parse(match[0]);
    const s = (v: unknown, n: number) => String(v ?? "").slice(0, n);
    return json({
      title: s(r.title, 120),
      category: KATEGORIEN.includes(r.category) ? r.category : "Sonstiges",
      manufacturer: s(r.manufacturer, 80),
      series: s(r.series, 80),
      color: s(r.color, 80),
      dimensions: s(r.dimensions, 80),
      confidence: ["hoch","mittel","niedrig"].includes(r.confidence) ? r.confidence : "niedrig",
    });
  } catch { return json({ error: "Nichts erkannt" }, 422); }
});
