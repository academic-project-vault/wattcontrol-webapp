import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const { Pool } = pg;

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let val = trimmed.slice(eqIndex + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvLocal();

const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!connectionString) {
  console.error("Missing DATABASE_URL or DIRECT_URL");
  process.exit(1);
}

const pool = new Pool({
  connectionString,
  ssl: { rejectUnauthorized: false },
});

async function main() {
  const client = await pool.connect();
  try {
    const schemaSql = fs.readFileSync(path.resolve(process.cwd(), "database/schema.sql"), "utf8");
    const seedSql = fs.readFileSync(path.resolve(process.cwd(), "database/seed.sql"), "utf8");

    console.log("Running schema.sql...");
    await client.query(schemaSql);
    console.log("Schema applied successfully.");

    console.log("Running seed.sql...");
    await client.query(seedSql);
    console.log("Seed applied successfully.");

    const roomsCount = await client.query("SELECT COUNT(*)::int AS count FROM rooms");
    const billsCount = await client.query("SELECT COUNT(*)::int AS count FROM monthly_bills");
    const usersCount = await client.query("SELECT COUNT(*)::int AS count FROM users");
    const settingsCount = await client.query("SELECT COUNT(*)::int AS count FROM app_settings");
    console.log({
      users: usersCount.rows[0].count,
      app_settings: settingsCount.rows[0].count,
      rooms: roomsCount.rows[0].count,
      monthly_bills: billsCount.rows[0].count,
    });
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Migration/Seed failed:", err);
  process.exit(1);
});
