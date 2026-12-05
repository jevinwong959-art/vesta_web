import { AsyncLocalStorage } from "node:async_hooks";

const bindings = new AsyncLocalStorage();
export const withDatabase = (binding, fn) => bindings.run(binding, fn);
export const uid = (prefix) => prefix + "-" + crypto.randomUUID().slice(0, 12);
const userColumns = [
  "id",
  "username",
  "name",
  "role",
  "customer",
  "password",
  "email",
  "team",
  "active",
];
const sessionColumns = ["token", "user_id", "csrf", "expires"];

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = this.statusCode = status;
  }
  getStatus() {
    return this.status;
  }
}

function stmt(db, sql, values = []) {
  const prepared = db.prepare(sql);
  return values.length ? prepared.bind(...values) : prepared;
}
const flag = (value) =>
  typeof value === "boolean" ? Number(value) : (value ?? null);
function translate(sql, args) {
  const values = [];
  const sqlite = sql
    .replace(
      /=\s*ANY\s*\(\s*(\$\d+)::text\[\]\s*\)/gi,
      " IN (SELECT value FROM json_each($1))",
    )
    .replace(/\$(\d+)/g, (_, n) => {
      if (n < 1 || n > args.length) throw Error("SQL parameter missing");
      const arg = args[n - 1];
      values.push(Array.isArray(arg) ? JSON.stringify(arg) : flag(arg));
      return "?";
    });
  return [sqlite, values];
}
function fields(row) {
  if ("active" in row) row.active = !!row.active;
  return row;
}
function parseValue(token, args) {
  if (/^\$\d+$/.test(token)) {
    const n = Number(token.slice(1)) - 1;
    if (n < 0 || n >= args.length) throw Error("SQL parameter missing");
    return flag(args[n]);
  }
  if (/^'[^']*'$/.test(token)) return token.slice(1, -1);
  if (/^null$/i.test(token)) return null;
  if (/^true$/i.test(token)) return 1;
  if (/^false$/i.test(token)) return 0;
  if (/^\d+$/.test(token)) return Number(token);
  throw Error("Unsupported INSERT expression");
}

// Each chunk stays below 0.5 MiB of UTF-8. Avoid splitting surrogate pairs.
function splitJson(text) {
  const chunks = [];
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + 128 * 1024, text.length);
    if (
      text.charCodeAt(end - 1) >= 0xd800 &&
      text.charCodeAt(end - 1) <= 0xdbff
    )
      end--;
    chunks.push(text.slice(start, end));
    start = end;
  }
  return chunks;
}

export class Store {
  constructor(database, writable = false) {
    this.database = database;
    this.writable = writable;
    this.client = { query: this.query.bind(this) };
    this.pendingRecords = new Map();
    this.recordCache = new Map();
    this.kindCache = new Map();
    this.users = new Map();
    this.sessions = new Map();
    this.sqlWrites = [];
  }
  async recordIndex() {
    return (
      await this.database
        .prepare("SELECT kind,id,created_at FROM records ORDER BY kind,id")
        .all()
    ).results;
  }
  async restoreRecord(kind, data, createdAt) {
    await this.put(kind, data);
    this.pendingRecords.get(kind).get(data.id).createdAt = createdAt;
  }
  async recordRows(kind, id) {
    const items = new Map();
    let next = null;
    // Bound each D1 result to at most twelve chunks, including for large files.
    do {
      const clauses = ["r.kind=?"];
      const args = [kind];
      if (id !== undefined) {
        clauses.push("r.id=?");
        args.push(id);
      }
      if (next) {
        clauses.push("(r.created_at,r.id,coalesce(c.part,-1)) > (?,?,?)");
        args.push(next.created_at, next.id, next.part);
      }
      const { results } = await stmt(
        this.database,
        "SELECT r.id,r.created_at,r.parts,c.part,c.payload " +
          "FROM records r LEFT JOIN record_chunks c ON c.kind=r.kind AND c.id=r.id " +
          "WHERE " +
          clauses.join(" AND ") +
          " ORDER BY r.created_at,r.id,c.part LIMIT 12",
        args,
      ).all();
      for (const row of results) {
        if (!items.has(row.id))
          items.set(row.id, {
            createdAt: row.created_at,
            parts: row.parts,
            chunks: [],
          });
        const item = items.get(row.id);
        if (row.part !== item.chunks.length || typeof row.payload !== "string")
          throw Error("Invalid stored record sequence");
        item.chunks.push(row.payload);
      }
      next = results.length === 12 ? results[11] : null;
    } while (next);
    for (const [key, item] of items) {
      if (item.chunks.length !== item.parts)
        throw Error("Incomplete stored record");
      const data = JSON.parse(item.chunks.join(""));
      if (data.id !== key) throw Error("Invalid stored record identity");
      items.set(key, { createdAt: item.createdAt, data });
    }
    return items;
  }
  async all(kind) {
    if (!this.kindCache.has(kind))
      this.kindCache.set(kind, await this.recordRows(kind));
    const combined = new Map(this.kindCache.get(kind));
    for (const [id, item] of this.pendingRecords.get(kind) || []) {
      combined.set(id, {
        createdAt: combined.get(id)?.createdAt ?? item.createdAt,
        data: item.data,
      });
    }
    return [...combined]
      .sort(([a, x], [b, y]) =>
        x.createdAt < y.createdAt
          ? -1
          : x.createdAt > y.createdAt
            ? 1
            : a < b
              ? -1
              : a > b
                ? 1
                : 0,
      )
      .map(([, item]) => structuredClone(item.data));
  }
  async get(kind, id) {
    if (id == null) return undefined;
    const pending = this.pendingRecords.get(kind)?.get(id);
    if (pending) return structuredClone(pending.data);
    const all = this.kindCache.get(kind);
    if (all) return structuredClone(all.get(id)?.data);
    const key = JSON.stringify([kind, id]);
    if (!this.recordCache.has(key))
      this.recordCache.set(key, (await this.recordRows(kind, id)).get(id));
    return structuredClone(this.recordCache.get(key)?.data);
  }
  async put(kind, data) {
    if (!this.writable) throw Error("Write attempted outside transaction");
    if (
      typeof kind !== "string" ||
      !kind ||
      typeof data?.id !== "string" ||
      !data.id
    )
      throw Error("Invalid record identity");
    if (!this.pendingRecords.has(kind))
      this.pendingRecords.set(kind, new Map());
    const changes = this.pendingRecords.get(kind);
    changes.set(data.id, {
      createdAt: changes.get(data.id)?.createdAt ?? new Date().toISOString(),
      data: structuredClone(data),
    });
    return data;
  }
  audit(actor, action, entity) {
    return this.put("audits", {
      id: uid("AUD"),
      actor,
      action,
      entity,
      at: new Date().toISOString(),
    });
  }
  async select(sql, args) {
    if (/\b(?:records|record_chunks)\b/i.test(sql))
      throw Error("Use Store methods to read chunked records");
    let [query, params] = translate(sql, args);
    const definitions = [],
      overlayParams = [];
    for (const [table, key, changes, columns] of [
      ["users", "id", this.users, userColumns],
      ["sessions", "token", this.sessions, sessionColumns],
    ]) {
      if (!changes.size || !new RegExp("\\b" + table + "\\b", "i").test(query))
        continue;
      const projection = columns
        .map((c) => "json_extract(value,'$." + c + "')")
        .join(",");
      definitions.push(
        table +
          "(" +
          columns +
          ") AS (SELECT " +
          columns +
          " FROM main." +
          table +
          " WHERE " +
          key +
          " NOT IN (SELECT value FROM json_each(?)) " +
          "UNION ALL SELECT " +
          projection +
          " FROM json_each(?))",
      );
      overlayParams.push(
        JSON.stringify([...changes.keys()]),
        JSON.stringify([...changes.values()].filter(Boolean)),
      );
    }
    if (definitions.length) {
      query = "WITH " + definitions.join(",") + " " + query;
      params = [...overlayParams, ...params];
    }
    const rows = (await stmt(this.database, query, params).all()).results.map(
      fields,
    );
    return { rows, rowCount: rows.length };
  }
  async query(source, args = []) {
    const sql = source.trim().replace(/;$/, "");
    if (sql.includes(";")) throw Error("One SQL statement required");
    if (/^SELECT\b/i.test(sql)) return this.select(sql, args);
    if (!this.writable) throw Error("Write attempted outside transaction");
    const insert =
      /^INSERT INTO (users|sessions)\s*\(([^()]+)\)\s*VALUES\s*\(([^()]+)\)$/i.exec(
        sql,
      );
    if (insert) {
      const table = insert[1].toLowerCase(),
        keys = insert[2].split(",").map((k) => k.trim()),
        tokens = insert[3].split(",").map((s) => s.trim());
      const valid = table === "users" ? userColumns : sessionColumns;
      if (
        keys.length !== tokens.length ||
        !keys.every((k) => valid.includes(k))
      )
        throw Error("Unsupported INSERT columns");
      const row =
        table === "users"
          ? { customer: null, email: null, team: "default", active: 1 }
          : {};
      keys.forEach((k, i) => (row[k] = parseValue(tokens[i], args)));
      const key = table === "users" ? row.id : row.token;
      if (typeof key !== "string" || !key) throw Error("Row identity required");
      (table === "users" ? this.users : this.sessions).set(key, row);
      const [query, params] = translate(sql, args);
      this.sqlWrites.push(stmt(this.database, query, params));
      return { rows: [], rowCount: 1 };
    }
    const update =
      /^UPDATE users SET (team|active|password)\s*=\s*(\$\d+) WHERE (id\s*=\s*\$\d+\b.*?)(?: RETURNING ([a-z, ]+))?$/i.exec(
        sql,
      );
    if (update) {
      const [, column, token, where, ret] = update;
      const rows = (
        await this.select("SELECT * FROM users WHERE " + where, args)
      ).rows;
      for (const row of rows) {
        row[column] = parseValue(token, args);
        this.users.set(row.id, { ...row, active: flag(row.active) });
      }
      if (rows.length) {
        const [query, params] = translate(
          "UPDATE users SET " + column + "=" + token + " WHERE " + where,
          args,
        );
        this.sqlWrites.push(stmt(this.database, query, params));
      }
      return {
        rowCount: rows.length,
        rows: ret
          ? rows.map((row) =>
              fields(
                Object.fromEntries(
                  ret.split(",").map((k) => [k.trim(), row[k.trim()]]),
                ),
              ),
            )
          : [],
      };
    }
    const del =
      /^DELETE FROM sessions WHERE (token|user_id)\s*=\s*\$(\d+)$/i.exec(sql);
    if (del) {
      const { rows } = await this.select(
        "SELECT token FROM sessions WHERE " + del[1] + "=$" + del[2],
        args,
      );
      for (const row of rows) this.sessions.set(row.token, null);
      if (rows.length) {
        const [query, params] = translate(sql, args);
        this.sqlWrites.push(stmt(this.database, query, params));
      }
      return { rows: [], rowCount: rows.length };
    }
    throw Error("Unsupported SQL operation in Sites storage");
  }
  changes() {
    const statements = [...this.sqlWrites];
    const headers = [],
      chunks = [];
    for (const [kind, records] of this.pendingRecords)
      for (const [id, item] of records) {
        const parts = splitJson(JSON.stringify(item.data));
        headers.push([kind, id, item.createdAt, parts.length]);
        parts.forEach((part, i) => chunks.push([kind, id, i, part]));
      }
    // Bind only one JSON parameter per statement. Most records are small:
    // a CSV import or restore then costs a few D1 queries rather than three per row.
    function appendGroups(db, sql, rows) {
      let entries = [],
        bytes = 0;
      const flush = () => {
        if (entries.length)
          statements.push(stmt(db, sql, ["[" + entries.join(",") + "]"]));
        entries = [];
        bytes = 0;
      };
      for (const row of rows) {
        const json = JSON.stringify(row),
          size = Buffer.byteLength(json) + 1;
        if (bytes + size > 256 * 1024) flush();
        entries.push(json);
        bytes += size;
      }
      flush();
    }
    const cols = (n) =>
      Array.from(
        { length: n },
        (_, i) => "json_extract(value,'$[" + i + "]')",
      ).join(",");
    appendGroups(
      this.database,
      "INSERT INTO records(kind,id,created_at,parts) SELECT " +
        cols(4) +
        " FROM json_each(?) WHERE 1 ON CONFLICT(kind,id) DO UPDATE SET parts=excluded.parts",
      headers,
    );
    appendGroups(
      this.database,
      "DELETE FROM record_chunks WHERE (kind,id) IN (SELECT " +
        cols(2) +
        " FROM json_each(?))",
      headers.map(([kind, id]) => [kind, id]),
    );
    appendGroups(
      this.database,
      "INSERT INTO record_chunks(kind,id,part,payload) SELECT " +
        cols(4) +
        " FROM json_each(?)",
      chunks,
    );
    return statements;
  }
}

async function revision(database) {
  const row = await database
    .prepare("SELECT value FROM revision WHERE id=1")
    .first();
  return row?.value ?? 0;
}
async function snapshot(writable, callback) {
  const binding = bindings.getStore();
  if (!binding) throw Error("D1 binding DB is required");
  for (let attempt = 0; attempt < 6; attempt++) {
    const database = binding.withSession
      ? binding.withSession("first-primary")
      : binding;
    const start = await revision(database);
    const store = new Store(database, writable);
    let value;
    try {
      value = await callback(store);
    } catch (error) {
      if ((await revision(database)) !== start) continue;
      throw error;
    }
    const changes = store.changes();
    if (!changes.length) {
      if ((await revision(database)) !== start) continue;
    } else {
      // A CHECK failure aborts the whole D1 batch before business writes.
      const guard = stmt(
        database,
        "INSERT INTO revision(id,value) VALUES(1,1) ON CONFLICT(id) DO UPDATE SET value=CASE WHEN value=? THEN value+1 ELSE -1 END",
        [start],
      );
      try {
        await database.batch([guard, ...changes]);
      } catch (error) {
        const reason =
          String(error?.message) + " " + String(error?.cause?.message);
        if (/CHECK constraint failed: vesta_revision_match/i.test(reason))
          continue;
        // Transport errors may have occurred after commit. Retrying could repeat a business action.
        throw error;
      }
    }
    return value;
  }
  throw new HttpError(
    409,
    "数据已更新，请重试 / Concurrent change, please retry",
  );
}
export const read = (callback) => snapshot(false, callback);
export const transaction = (callback) => snapshot(true, callback);
export const pool = {
  query(sql, args = []) {
    return (/^\s*SELECT\b/i.test(sql) ? read : transaction)((db) =>
      db.client.query(sql, args),
    );
  },
};
