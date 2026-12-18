import { Pool } from "pg";
import { migrate } from "./storage.mjs";

export const pool = new Pool({ connectionString: process.env.DATABASE_URL });
let initialization: Promise<void> | undefined;
export function initialize() {
  initialization ??= migrate(pool).catch((error: unknown) => {
    initialization = undefined;
    throw error;
  });
  return initialization;
}

export const cardFields = "id, title, original, category, description, tags, image_type, image_name, cover_type, status, processing_error, search_note, created_at";
export const validId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);