import { z } from "zod";
import { model, polzaUrl, readSettings, saveSettings } from "@/lib/storage.mjs";

export async function GET() {
  const settings = await readSettings();
  return Response.json({ configured: !!settings.key, search: settings.search, model }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (request.headers.get("x-shelf-request") !== "1" || !request.headers.get("content-type")?.startsWith("application/json")) return new Response(null, { status: 400 });
  const parsed = z.object({ key: z.string().trim().max(500), search: z.boolean() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Некорректные настройки" }, { status: 400 });
  const previous = await readSettings();
  const key = parsed.data.key || previous.key;
  if (!key) return Response.json({ error: "Введите API-ключ" }, { status: 400 });
  if (parsed.data.key) {
    try {
      const result = await fetch(polzaUrl + "/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages: [{ role: "user", content: "Ответь OK" }], max_tokens: 32 }),
        signal: AbortSignal.timeout(45000), cache: "no-store",
      });
      if (!result.ok) return Response.json({ error: "Polza AI отклонил запрос (" + result.status + ")" }, { status: 400 });
      await result.body?.cancel();
    } catch { return Response.json({ error: "Не удалось подключиться к Polza AI" }, { status: 502 }); }
  }
  await saveSettings({ key, search: parsed.data.search });
  return Response.json({ configured: true, search: parsed.data.search, model });
}