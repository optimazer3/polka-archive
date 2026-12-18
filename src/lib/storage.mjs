import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";

export const dataDir = process.env.SHELF_DATA_DIR || join(process.cwd(), ".shelf-data");
export const model = process.env.POLZA_MODEL || "qwen/qwen4-35b-a3b";
export const polzaUrl = "https://polza.ai/api/v1";

export async function readSettings() {
  try {
    return JSON.parse(await readFile(join(dataDir, "settings.json"), "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return { key: "", search: true };
  }
}

export async function saveSettings(settings) {
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const temp = join(dataDir, randomUUID() + ".tmp");
  await writeFile(temp, JSON.stringify(settings), { mode: 0o600, flag: "wx" });
  await rename(temp, join(dataDir, "settings.json"));
}

export async function migrate(pool) {
  const schema = await readFile(join(process.cwd(), "db", "schema.sql"), "utf8");
  const connection = await pool.connect();
  try {
    await connection.query(schema);
  } catch (error) {
    await connection.query("ROLLBACK");
    throw error;
  } finally {
    connection.release();
  }
}