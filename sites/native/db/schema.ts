import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

export const revision = sqliteTable(
  "revision",
  {
    id: integer("id").primaryKey(),
    value: integer("value").notNull(),
  },
  (t) => [check("vesta_revision_match", sql`${t.value} >= 0`)],
);

export const records = sqliteTable(
  "records",
  {
    kind: text("kind").notNull(),
    id: text("id").notNull(),
    createdAt: text("created_at").notNull(),
    parts: integer("parts").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.kind, t.id] }),
    index("record_order").on(t.kind, t.createdAt, t.id),
  ],
);

export const chunks = sqliteTable(
  "record_chunks",
  {
    kind: text("kind").notNull(),
    id: text("id").notNull(),
    part: integer("part").notNull(),
    payload: text("payload").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.kind, t.id, t.part] }),
    foreignKey({
      columns: [t.kind, t.id],
      foreignColumns: [records.kind, records.id],
    }).onDelete("cascade"),
  ],
);

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  username: text("username").unique().notNull(),
  name: text("name").notNull(),
  role: text("role").notNull(),
  customer: text("customer"),
  password: text("password").notNull(),
  email: text("email"),
  team: text("team").notNull().default("default"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
});

export const sessions = sqliteTable(
  "sessions",
  {
    token: text("token").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    csrf: text("csrf").notNull(),
    expires: integer("expires").notNull(),
  },
  (t) => [
    index("sessions_user").on(t.userId),
    index("sessions_expiry").on(t.expires),
  ],
);
