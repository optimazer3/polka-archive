import { z } from "zod";
import { initialize, pool, validId } from "@/lib/db";

export async function PATCH(request: Request, {params}: {params: Promise<{id:string}>}) {
  const { id } = await params;
  if (!validId(id) || request.headers.get("x-shelf-request") !== "1") return new Response(null,{status:400});
  const parsed = z.object({name:z.string().trim().min(1).max(80)}).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({error:"Введите название полки"}, {status:400});
  await initialize();
  try {
    const result = await pool.query("UPDATE shelves SET name=$2 WHERE id=$1 RETURNING id,name", [id,parsed.data.name]);
    if (!result.rowCount) return new Response(null,{status:404});
    return Response.json(result.rows[0]);
  } catch (error) {
    if ((error as {code?:string}).code === "23505") return Response.json({error:"Полка с таким названием уже есть"},{status:409});
    throw error;
  }
}
export async function DELETE(request: Request, {params}: {params: Promise<{id:string}>}) {
  const {id} = await params;
  if (!validId(id) || request.headers.get("x-shelf-request") !== "1") return new Response(null,{status:400});
  await initialize();
  await pool.query("DELETE FROM shelves WHERE id=$1",[id]);
  return new Response(null,{status:204});
}