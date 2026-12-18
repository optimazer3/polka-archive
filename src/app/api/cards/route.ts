import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { cardFields, initialize, pool, validId } from "@/lib/db";
import { dataDir } from "@/lib/storage.mjs";

const maxImageBytes = 10 * 1024 * 1024;
const input = z.string().trim().max(20000);

function imageType(bytes: Buffer) {
  if (bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return "image/png";
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

export async function GET() {
  await initialize();
  const result = await pool.query(`SELECT ${cardFields}, ARRAY(SELECT shelf_id FROM card_shelves WHERE card_id=cards.id) AS shelf_ids FROM cards ORDER BY created_at DESC`);
  return Response.json(result.rows, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length")) > maxImageBytes + 100000) return Response.json({ error: "Слишком большой файл" }, { status: 413 });
  const type = request.headers.get("content-type") || "";
  let original: unknown;
  let file: File | null = null;
  let shelfId: string | null = null;
  if (type.startsWith("application/json")) {
    original = (await request.json().catch(() => null))?.original;
  } else if (type.startsWith("multipart/form-data") && request.headers.get("x-shelf-request") === "1") {
    const form = await request.formData().catch(() => null);
    original = form?.get("original") || "";
    const shelf = form?.get("shelfId");
    if (typeof shelf === "string" && validId(shelf)) shelfId = shelf;
    const uploaded = form?.get("image");
    if (uploaded instanceof File && uploaded.size > 0) file = uploaded;
  } else {
    return Response.json({ error: "Неподдерживаемый запрос" }, { status: 415 });
  }
  const parsed = input.safeParse(original);
  if (!parsed.success || (!parsed.data && !file)) return Response.json({ error: "Добавь текст или изображение" }, { status: 400 });
  const id = randomUUID();
  let mime: string | null = null;
  let path: string | null = null;
  if (file) {
    if (file.size > maxImageBytes) return Response.json({ error: "Максимальный размер изображения — 10 МБ" }, { status: 413 });
    const data = Buffer.from(await file.arrayBuffer());
    mime = imageType(data);
    if (!mime) return Response.json({ error: "Поддерживаются JPG, PNG и WebP" }, { status: 415 });
    await mkdir(join(dataDir, "images"), { recursive: true, mode: 0o700 });
    path = join(dataDir, "images", id);
    await writeFile(path, data, { mode: 0o600, flag: "wx" });
  }
  const title = parsed.data.split("\n")[0].slice(0, 100) || file?.name.slice(0, 100) || "Изображение";
  try {
    await initialize();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query(`INSERT INTO cards (id, title, original, image_type, image_name) VALUES ($1, $2, $3, $4, $5) RETURNING ${cardFields}`, [id, title, parsed.data, mime, file?.name.slice(0, 255) || null]);
      if (shelfId) await client.query("INSERT INTO card_shelves(card_id,shelf_id) VALUES($1,$2)", [id,shelfId]);
      await client.query("COMMIT");
      return Response.json({ ...result.rows[0], shelf_ids: shelfId ? [shelfId] : [] }, { status: 201 });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  } catch (error) {
    if (path) await unlink(path).catch(() => {});
    throw error;
  }
}