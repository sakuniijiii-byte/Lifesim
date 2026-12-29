import { index, integer, jsonb, pgTable, primaryKey, serial, text, timestamp } from "drizzle-orm/pg-core";

/** One autosave per browser (identified by an anonymous random id). */
export const saves = pgTable("saves", {
  playerId: text("player_id").primaryKey(),
  state: jsonb("state").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/** Every completed playthrough. */
export const playthroughs = pgTable(
  "playthroughs",
  {
    id: serial("id").primaryKey(),
    playerId: text("player_id").notNull(),
    ending: text("ending").notNull(),
    day: integer("day").notNull(),
    money: integer("money").notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("playthroughs_player_idx").on(t.playerId)],
);

/** Which endings each player has discovered (unique per player). */
export const discoveries = pgTable(
  "discoveries",
  {
    playerId: text("player_id").notNull(),
    ending: text("ending").notNull(),
    foundAt: timestamp("found_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.ending] })],
);
