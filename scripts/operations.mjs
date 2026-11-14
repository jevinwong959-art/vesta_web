import "dotenv/config";
import { migrate, pool, transaction, uid } from "../dist/server/db.js";
import { hashPassword } from "../dist/server/auth.js";
import { defaultRules, seed } from "../dist/server/seed.js";
import { restore, backup } from "../dist/server/backup.js";
import { z } from "zod";
import { startDatabase } from "./database.mjs";
const action = process.argv[2];
let cluster;
try {
  if (
    ["init", "demo", "restore"].includes(action) &&
    !process.env.DATABASE_URL &&
    action !== "demo"
  )
    throw Error("Set DATABASE_URL");
  if (["init", "demo", "restore"].includes(action))
    cluster = await startDatabase();
  if (action === "restore") console.log(await restore(process.argv[3]));
  else if (action === "backup") console.log(await backup());
  else if (action === "demo") {
    if (
      process.env.NODE_ENV === "production" ||
      process.env.VESTA_MODE === "operations"
    )
      throw Error("Demo initialization disabled in operations mode");
    await migrate();
    await seed();
  } else if (action === "init") {
    if (!process.env.DATABASE_URL || !process.env.UPLOAD_DIR)
      throw Error("Set operating DATABASE_URL and UPLOAD_DIR");
    const v = z
      .object({
        VESTA_ADMIN_USERNAME: z.string().regex(/^[a-z][a-z0-9_-]{2,39}$/),
        VESTA_ADMIN_PASSWORD: z.string().min(12),
        VESTA_ADMIN_EMAIL: z.email(),
      })
      .parse(process.env);
    await migrate();
    await transaction(async (db) => {
      if (
        (
          await db.client.query(
            "SELECT 1 FROM users UNION ALL SELECT 1 FROM records LIMIT 1",
          )
        ).rowCount
      )
        throw Error("Only an empty database may be initialized");
      const id = uid("U");
      await db.client.query(
        "INSERT INTO users(id,username,name,role,email,password) VALUES($1,$2,$2,'owner',$3,$4)",
        [
          id,
          v.VESTA_ADMIN_USERNAME,
          v.VESTA_ADMIN_EMAIL,
          hashPassword(v.VESTA_ADMIN_PASSWORD),
        ],
      );
      await db.put("settings", defaultRules);
      await db.put("settings", { id: "installation", mode: "operations" });
      await db.audit(id, "initialize-workspace", id);
    });
    console.log("Workspace initialized");
  } else throw Error("Use init, demo, backup or restore FILE");
} finally {
  await pool.end();
  await cluster?.stop();
}
