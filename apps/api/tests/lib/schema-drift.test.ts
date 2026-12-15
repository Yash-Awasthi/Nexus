// SPDX-License-Identifier: Apache-2.0
/**
 * The Drizzle schema and the hand-written migrations describe one database twice. When they disagree,
 * queries typed by one meet a table shaped by the other, and drizzle-kit would "fix" the database to match.
 */
import { afterAll, beforeAll, expect, it } from "vite-plus/test";

const DB = "pglite://:memory:schema-drift";
process.env.DATABASE_URL = DB;

const { migrateEmbedded } = await import("../../src/lib/migrate-embedded.ts");
const { closePgPools, getPgPool } = await import("../../src/lib/pg-pool.ts");
const schema = await import("@nexus/db/schema");
const { getTableConfig, PgTable } = await import("drizzle-orm/pg-core");

const pool = () => getPgPool(DB)!;
type Row = Record<string, string>;
let columns: Row[] = [];
let indexes: Row[] = [];

beforeAll(async () => {
  await migrateEmbedded(pool());
  columns = (
    await pool().query<Row>(
      `SELECT table_name, column_name, is_nullable FROM information_schema.columns WHERE table_schema = 'public'`,
    )
  ).rows;
  indexes = (
    await pool().query<Row>(
      `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public'`,
    )
  ).rows;
}, 120_000);
afterAll(() => closePgPools());

const tables = Object.values(schema)
  .filter((v): v is InstanceType<typeof PgTable> => v instanceof PgTable)
  .map((t) => getTableConfig(t));

it("finds the schema's tables", () => {
  expect(tables.length).toBeGreaterThan(20);
});

it("every schema table and column exists after the migrations, with the same nullability", () => {
  const drift: string[] = [];
  for (const t of tables) {
    const live = columns.filter((c) => c.table_name === t.name);
    if (live.length === 0) drift.push(`table ${t.name} is missing`);
    for (const c of live.length ? t.columns : []) {
      const col = live.find((l) => l.column_name === c.name);
      if (!col) drift.push(`column ${t.name}.${c.name} is missing`);
      else if ((col.is_nullable === "NO") !== c.notNull)
        drift.push(`${t.name}.${c.name}: schema notNull=${c.notNull}, database ${col.is_nullable}`);
    }
  }
  expect(drift).toEqual([]);
});

it("every schema index exists, unique and partial exactly as declared", () => {
  const drift: string[] = [];
  for (const t of tables) {
    for (const { config } of t.indexes) {
      const def = indexes.find((x) => x.indexname === config.name)?.indexdef;
      if (!def) drift.push(`index ${config.name} is missing`);
      else if (/UNIQUE/.test(def) !== !!config.unique) drift.push(`${config.name} unique: ${def}`);
      else if (/ WHERE /.test(def) !== !!config.where) drift.push(`${config.name} partial: ${def}`);
    }
  }
  expect(drift).toEqual([]);
});
