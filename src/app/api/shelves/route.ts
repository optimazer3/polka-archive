import { z } from "zod";
import { initialize, pool } from "@/lib/db";

export async function GET() {
  await initialize();
  const result = await pool.query("SELECT shelves.id, shelves.name, count(card_shelves.card_id)::int AS count FROM shelves LEFT JOIN card_shelves ON shelf_id=shelves.id GROUP BY shelves.id ORDER BY shelves.created_at");
  return Response.json(result.rows, { headers: { "Cache-Control":"no-store" } });
}

export async function POST(request: Request) {
  if (request.headers.get("x-shelf-request") !== "1") return new Response(null, { status: 400 });
  const parsed = z.object({ name: z.string().trim().min(1).max(80) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error:"Введите название полки" }, { status:400 });
  await initialize();
  const result = await pool.query("INSERT INTO shelves(name) VALUES($1) ON CONFLICT(name) DO NOTHING RETURNING id,name", [parsed.data.name]);
  if (!result.rowCount) return Response.json({ error:"Полка с таким названием уже есть" }, { status:409 });
  return Response.json({ ...result.rows[0], count:0 }, { status:201 });
}