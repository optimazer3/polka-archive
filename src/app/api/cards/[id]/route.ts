import { z } from "zod";
import { initialize, pool, validId } from "@/lib/db";
import { unlink } from "node:fs/promises";
import { join } from "node:path";
import { dataDir } from "@/lib/storage.mjs";

export async function POST(request: Request, { params }: { params: Promise<{id:string}> }) {
  const { id } = await params;
  if (!validId(id) || request.headers.get("x-shelf-request") !== "1") return new Response(null, { status: 400 });
  await initialize();
  const result = await pool.query("UPDATE cards SET status='pending', processing_error=NULL, processing_started=NULL WHERE id=$1 AND status IN ('failed','ready') RETURNING id", [id]);
  return Response.json({ queued: !!result.rowCount });
}

export async function DELETE(request: Request, { params }: { params: Promise<{id:string}> }) {
  const { id } = await params;
  if (!validId(id) || request.headers.get("x-shelf-request") !== "1") return new Response(null, { status: 400 });
  await initialize();
  const result = await pool.query("DELETE FROM cards WHERE id=$1 RETURNING image_type,cover_type", [id]);
  if (result.rows[0]?.image_type) await unlink(join(dataDir,"images",id)).catch(() => {});
  if (result.rows[0]?.cover_type) await unlink(join(dataDir,"covers",id)).catch(() => {});
  return new Response(null, { status: 204 });
}

export async function PUT(request: Request, {params}: {params: Promise<{id:string}>}) {
  const {id} = await params;
  if (!validId(id) || request.headers.get("x-shelf-request") !== "1") return new Response(null,{status:400});
  const body = z.object({shelf_ids:z.array(z.string().refine(validId)).max(100)}).safeParse(await request.json().catch(() => null));
  if (!body.success) return new Response(null,{status:400});
  await initialize();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const exists = await client.query("SELECT id FROM cards WHERE id=$1 FOR UPDATE",[id]);
    if (!exists.rowCount) { await client.query("ROLLBACK"); return new Response(null,{status:404}); }
    await client.query("DELETE FROM card_shelves WHERE card_id=$1",[id]);
    const shelfIds = [...new Set(body.data.shelf_ids)];
    if (shelfIds.length) await client.query("INSERT INTO card_shelves(card_id,shelf_id) SELECT $1,unnest($2::uuid[])",[id,shelfIds]);
    await client.query("COMMIT");
    return Response.json({shelf_ids:shelfIds});
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}