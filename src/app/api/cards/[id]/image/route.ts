import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { initialize, pool, validId } from "@/lib/db";
import { dataDir } from "@/lib/storage.mjs";

export async function GET(_request: Request, { params }: { params: Promise<{id:string}> }) {
  const {id} = await params;
  if (!validId(id)) return new Response(null,{status:404});
  await initialize();
  const result = await pool.query("SELECT image_type,cover_type FROM cards WHERE id=$1",[id]);
  const row = result.rows[0];
  const mime = row?.image_type || row?.cover_type;
  if (!mime) return new Response(null,{status:404});
  const data = await readFile(join(dataDir,row.image_type ? "images" : "covers",id)).catch(() => null);
  if (!data) return new Response(null,{status:404});
  return new Response(new Uint8Array(data),{headers:{"Content-Type":mime,"X-Content-Type-Options":"nosniff","Cache-Control":"private, max-age=300"}});
}