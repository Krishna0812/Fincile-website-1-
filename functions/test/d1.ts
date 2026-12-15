// Test helper: a D1-shaped wrapper around in-memory SQLite, loaded with the real schema.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

type Bound = { sql: string; args: unknown[] };

export function d1(db: DatabaseSync) {
  const stmt = (sql: string, args: unknown[] = []): Bound & Record<string, unknown> => ({
    sql, args,
    bind: (...a: unknown[]) => stmt(sql, a),
    first: async <T,>() => (db.prepare(sql).get(...(args as never[])) ?? null) as T | null,
    all: async <T,>() => ({ results: db.prepare(sql).all(...(args as never[])) as T[] }),
    run: async () => { db.prepare(sql).run(...(args as never[])); return { success: true }; },
  });
  return {
    prepare: (sql: string) => stmt(sql),
    // Real D1 batches are one transaction: all or nothing.
    batch: async (list: Bound[]) => {
      db.exec("BEGIN");
      try {
        const out = list.map((s) => ({ results: db.prepare(s.sql).all(...(s.args as never[])) }));
        db.exec("COMMIT");
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}

/** Fresh database with the schema and one user, Pat (u1), owner of org_u1. */
export function freshDb() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("db/schema.sql", "utf8"));
  db.prepare("INSERT INTO users (id, email, name, password_hash, created_at) VALUES ('u1', 'pat@example.com', 'Pat', 'x', '2026-12-01')").run();
  db.prepare("INSERT INTO organizations (id, name, owner_user_id, created_at) VALUES ('org_u1', 'Pat', 'u1', '2026-12-01')").run();
  db.prepare("INSERT INTO memberships (org_id, user_id, role, created_at) VALUES ('org_u1', 'u1', 'owner', '2026-12-01')").run();
  return db;
}
