import { initialize, pool, validId } from "@/lib/db";
import { unlink } from "node:fs/promises";
import { join } from "node:path";
import { dataDir } from "@/lib/storage.mjs";

export async function POST(request: Request, { params }: { params: Promise<{id: string}> }) {
  const { id } = await params;
  if (!validId(id) || request.headers.get("x-shelf-request") !== "1") return new Response(null, { status: 400 });
  await initialize();
  const result = await pool.query("UPDATE cards SET status='pending', processing_error=NULL, processing_started=NULL WHERE id=$1 AND status IN ('failed','ready') RETURNING id", [id]);
  return Response.json({ queued: !!result.rowCount });
}

export async function DELETE(request: Request, { params }: { params: Promise<{id: string}> }) {
  const { id } = await params;
  if (!validId(id) || request.headers.get("x-shelf-request") !== "1") return new Response(null, { status: 400 });
  await initialize();
  const result = await pool.query("DELETE FROM cards WHERE id=$1 RETURNING image_type", [id]);
  if (result.rows[0]?.image_type) await unlink(join(dataDir, "images", id)).catch(() => {});
  return new Response(null, { status: 204 });
}