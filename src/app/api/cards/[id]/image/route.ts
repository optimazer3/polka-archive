import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { initialize, pool, validId } from "@/lib/db";
import { dataDir } from "@/lib/storage.mjs";

export async function GET(_request: Request, { params }: { params: Promise<{id: string}> }) {
  const { id } = await params;
  if (!validId(id)) return new Response(null, { status: 404 });
  await initialize();
  const result = await pool.query("SELECT image_type FROM cards WHERE id=$1", [id]);
  const mime = result.rows[0]?.image_type;
  if (!mime) return new Response(null, { status: 404 });
  const data = await readFile(join(dataDir, "images", id)).catch(() => null);
  if (!data) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(data), { headers: { "Content-Type": mime, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600" } });
}