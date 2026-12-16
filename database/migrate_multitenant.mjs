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
    await client.query("BEGIN");

    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        full_name VARCHAR(120) NOT NULL,
        email VARCHAR(150) UNIQUE NOT NULL,
        password_hash TEXT NOT NULL DEFAULT '',
        role VARCHAR(30) NOT NULL DEFAULT 'admin',
        whatsapp_number VARCHAR(30) DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      ALTER TABLE users ALTER COLUMN password_hash SET DEFAULT '';
    `);

    const demoUserRes = await client.query(`
      INSERT INTO users (full_name, email, password_hash, role, whatsapp_number)
      VALUES (
        'Ibu Kos (Demo)',
        'admin@wattroom.id',
        'wattroom_salt_v1:8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918',
        'admin',
        '081200000000'
      )
      ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name
      RETURNING id;
    `);
    const demoUserId = demoUserRes.rows[0].id;

    // 1. Migrate rooms
    await client.query(`ALTER TABLE rooms ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE CASCADE`);
    await client.query(`UPDATE rooms SET user_id = $1 WHERE user_id IS NULL`, [demoUserId]);
    await client.query(`
      ALTER TABLE rooms ALTER COLUMN user_id SET NOT NULL;
      ALTER TABLE rooms DROP CONSTRAINT IF EXISTS rooms_room_number_key;
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'rooms_user_id_room_number_key'
        ) THEN
          ALTER TABLE rooms ADD CONSTRAINT rooms_user_id_room_number_key UNIQUE (user_id, room_number);
        END IF;
      END $$;
      CREATE INDEX IF NOT EXISTS idx_rooms_user_id ON rooms (user_id, id ASC);
    `);

    // 2. Migrate monthly_bills
    await client.query(`ALTER TABLE monthly_bills ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE CASCADE`);
    await client.query(`UPDATE monthly_bills mb SET user_id = r.user_id FROM rooms r WHERE mb.room_id = r.id AND mb.user_id IS NULL`);
    await client.query(`UPDATE monthly_bills SET user_id = $1 WHERE user_id IS NULL`, [demoUserId]);
    await client.query(`
      ALTER TABLE monthly_bills ALTER COLUMN user_id SET NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_monthly_bills_user_period ON monthly_bills (user_id, period_year DESC, period_month DESC, recorded_at DESC);
    `);

    // 3. Migrate app_settings
    await client.query(`ALTER TABLE app_settings ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE CASCADE`);
    await client.query(`UPDATE app_settings SET user_id = $1 WHERE user_id IS NULL`, [demoUserId]);
    await client.query(`
      ALTER TABLE app_settings ALTER COLUMN user_id SET NOT NULL;
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'app_settings_user_id_key'
        ) THEN
          ALTER TABLE app_settings ADD CONSTRAINT app_settings_user_id_key UNIQUE (user_id);
        END IF;
      END $$;
    `);

    const schemaSql = fs.readFileSync(path.resolve(process.cwd(), "database/schema.sql"), "utf8");
    const seedSql = fs.readFileSync(path.resolve(process.cwd(), "database/seed.sql"), "utf8");
    await client.query(schemaSql);
    await client.query(seedSql);

    await client.query("COMMIT");
    console.log("Multi-tenant migration applied successfully.");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Multi-tenant migration failed:", err);
  process.exit(1);
});
