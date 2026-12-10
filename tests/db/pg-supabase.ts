/**
 * A tiny stand-in for the supabase-js client that runs the specific query shapes used by
 * the reminder job directly against Postgres as the service role. Lets us run the real
 * job end-to-end against the real schema without a full Supabase stack.
 */
import type { Client } from "pg";

type Filter = { sql: string; values: unknown[] };

class Query implements PromiseLike<{ data: unknown; error: { message: string } | null }> {
  private filters: Filter[] = [];
  private columns = "*";
  private embed: { alias: string; table: string; cols: string } | null = null;
  private patch: Record<string, unknown> | null = null;

  constructor(private db: Client, private table: string) {}

  select(cols: string) {
    const m = cols.match(/^\*,\s*(\w+):(\w+)\(([^)]*)\)$/);
    if (m) {
      this.embed = { alias: m[1], table: m[2], cols: m[3] };
      this.columns = "*";
    } else this.columns = cols;
    return this;
  }
  update(values: Record<string, unknown>) {
    this.patch = values;
    return this;
  }
  private add(op: string, col: string, v: unknown) {
    this.filters.push({ sql: `${col} ${op} $`, values: [v] });
    return this;
  }
  eq(c: string, v: unknown) {
    return this.add("=", c, v);
  }
  neq(c: string, v: unknown) {
    return this.add("<>", c, v);
  }
  lte(c: string, v: unknown) {
    return this.add("<=", c, v);
  }
  in(c: string, v: unknown[]) {
    return this.add("= any(", c, v).closeParen();
  }
  private closeParen() {
    const f = this.filters[this.filters.length - 1];
    f.sql += ")";
    return this;
  }
  not(c: string, op: string, v: unknown) {
    if (op === "is" && v === null) this.filters.push({ sql: `${c} is not null`, values: [] });
    else throw new Error("unsupported not()");
    return this;
  }

  private async run() {
    const values: unknown[] = [];
    const where = this.filters
      .map((f) => {
        let s = f.sql;
        for (const v of f.values) {
          values.push(v);
          s = s.replace(/\$(?!\d)/, `$${values.length}`);
        }
        return s;
      })
      .join(" and ");
    const w = where ? ` where ${where}` : "";
    if (this.patch) {
      const keys = Object.keys(this.patch);
      const set = keys.map((k, i) => `${k} = $${values.length + i + 1}`).join(", ");
      await this.db.query(`update public.${this.table} set ${set}${w}`, [...values, ...keys.map((k) => this.patch![k])]);
      return null;
    }
    const { rows } = await this.db.query(`select ${this.columns} from public.${this.table}${w}`, values);
    if (this.embed) {
      const fk = `${this.embed.table.replace(/s$/, "")}_id`;
      for (const r of rows) {
        const e = await this.db.query(`select ${this.embed.cols} from public.${this.embed.table} where id = $1`, [r[fk]]);
        r[this.embed.alias] = e.rows[0] ?? null;
      }
    }
    // mimic PostgREST: numerics come back as numbers, dates as YYYY-MM-DD strings
    return rows.map((r) => {
      for (const k of Object.keys(r)) {
        if (r[k] instanceof Date) r[k] = k.endsWith("_at") ? r[k].toISOString() : r[k].toISOString().slice(0, 10);
      }
      return r;
    });
  }

  then<A = { data: unknown; error: { message: string } | null }, B = never>(
    ok?: ((v: { data: unknown; error: { message: string } | null }) => A | PromiseLike<A>) | null,
    fail?: ((e: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return this.run()
      .then((data) => ({ data, error: null }))
      .catch((e: Error) => ({ data: null, error: { message: e.message } }))
      .then(ok, fail);
  }
}

export function pgSupabase(db: Client) {
  return {
    from: (table: string) => new Query(db, table),
    rpc: async (fn: string, args: Record<string, unknown> = {}) => {
      const keys = Object.keys(args);
      try {
        const { rows } = await db.query(
          `select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`,
          keys.map((k) => args[k]),
        );
        return { data: rows[0]?.r ?? null, error: null };
      } catch (e) {
        return { data: null, error: { message: (e as Error).message } };
      }
    },
  };
}
