import { Pool } from "pg";
import { z } from "zod";
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const input = z.object({ original: z.string().trim().min(1).max(20000) });
async function initialize() {
  await pool.query(`CREATE TABLE IF NOT EXISTS cards (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title text NOT NULL,
    original text NOT NULL,
    category text NOT NULL DEFAULT 'Находка',
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
}
export async function GET() {
  await initialize();
  const result = await pool.query("SELECT * FROM cards ORDER BY created_at DESC");
  return Response.json(result.rows, { headers: { "Cache-Control": "no-store" } });
}
export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return Response.json({ error: "JSON required" }, { status: 415 });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Некорректный объект" }, { status: 400 });
  const { original } = parsed.data;
  const title = original.split("\n")[0].slice(0, 100);
  await initialize();
  const result = await pool.query("INSERT INTO cards (title, original) VALUES ($1, $2) RETURNING *", [title, original]);
  return Response.json(result.rows[0], { status: 201 });
}