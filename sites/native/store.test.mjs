import assert from "node:assert/strict";
import test from "node:test";
import { createTestDb } from "./testing/d1.mjs";
import { withDatabase, read, transaction } from "./store.mjs";
import { hashPassword, login, authenticate, logout } from "./auth-lib.mjs";

test("D1 atomically updates inventory and rolls back a conflict or failed insert", async () => {
  const { db, close } = await createTestDb();
  try {
    await withDatabase(db, async () => {
      await transaction((s) => s.put("stock", { id: "A", left: 1 }));
      const outcomes = await Promise.allSettled(
        [1, 2].map(() =>
          transaction(async (s) => {
            const item = await s.get("stock", "A");
            if (item.left < 1) throw Error("Insufficient stock");
            await s.put("stock", { ...item, left: item.left - 1 });
            await s.audit("worker", "take", "A");
          }),
        ),
      );
      assert.equal(outcomes.filter((x) => x.status === "fulfilled").length, 1);
      assert.match(
        outcomes.find((x) => x.status === "rejected").reason.message,
        /Insufficient stock/,
      );
      assert.equal((await read((s) => s.all("audits"))).length, 1);
      await assert.rejects(
        transaction(async (s) => {
          await s.put("stock", { id: "A", left: 20 });
          await s.client.query("INSERT INTO users(id,username) VALUES($1,$2)", [
            "U",
            "U",
          ]);
        }),
      );
      assert.equal((await read((s) => s.get("stock", "A"))).left, 0);
      await assert.rejects(
        transaction((s) => s.client.query("DELETE FROM users")),
        /Unsupported SQL/,
      );
    });
  } finally {
    await close();
  }
});

test("D1 preserves a 7 MiB record across chunks and keeps transactional reads and overlays", async () => {
  const { db, close } = await createTestDb();
  try {
    await withDatabase(db, async () => {
      const content =
        "x".repeat(128 * 1024 - 21) + "🪴" + "y".repeat(7 * 1024 * 1024);
      await transaction((s) => s.put("tradeFiles", { id: "big", content }));
      assert.equal(
        (await read((s) => s.get("tradeFiles", "big"))).content,
        content,
      );
      await transaction(async (s) => {
        await s.put("tradeFiles", { id: "big", content: "v2" });
        assert.equal((await s.all("tradeFiles"))[0].content, "v2");
      });
      assert.equal(
        (await read((s) => s.get("tradeFiles", "big"))).content,
        "v2",
      );
      assert.equal(
        (await db.prepare("SELECT count(*) AS n FROM record_chunks").first()).n,
        1,
      );
    });
  } finally {
    await close();
  }
});

test("D1 users, team selects, PBKDF2 login, session revocation and privilege changes", async () => {
  const { db, close } = await createTestDb();
  try {
    await withDatabase(db, async () => {
      const password = await hashPassword("fiction-only-761");
      await transaction(async (s) => {
        await s.client.query(
          "INSERT INTO users(id,username,name,role,customer,password) VALUES($1,$1,$2,$3,$4,$5)",
          ["U", "Fixture", "sales", null, password],
        );
        const result = await s.client.query(
          "SELECT id,name FROM users WHERE id = ANY($1::text[])",
          [["U"]],
        );
        assert.deepEqual(result.rows, [{ id: "U", name: "Fixture" }]);
        await s.client.query(
          "UPDATE users SET team=$2 WHERE id=$1 AND role IN ('manager','sales') RETURNING id,team",
          ["U", "q"],
        );
        const team = await s.client.query(
          "SELECT 1 FROM users WHERE (id=$1 OR username=$1) AND team=$2",
          ["U", "q"],
        );
        assert.equal(team.rowCount, 1);
      });
      await assert.rejects(login("U", "wrong"), (e) => e.status === 401);
      const { token, user } = await login("U", "fiction-only-761");
      assert.equal((await authenticate(token)).csrf, user.csrf);
      assert.equal(user.team, "q");
      await logout(token);
      await assert.rejects(authenticate(token), (e) => e.status === 401);
      const second = await login("U", "fiction-only-761");
      await transaction(async (s) => {
        const changed = await s.client.query(
          "UPDATE users SET active=$1 WHERE id=$2 RETURNING id,active",
          [false, "U"],
        );
        assert.deepEqual(changed.rows, [{ id: "U", active: false }]);
        await s.client.query("DELETE FROM sessions WHERE user_id=$1", ["U"]);
      });
      await assert.rejects(authenticate(second.token), (e) => e.status === 401);
    });
  } finally {
    await close();
  }
});
