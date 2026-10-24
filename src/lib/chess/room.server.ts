import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  type Action,
  type GameState,
  type PublicState,
  applyClock,
  createLobby,
  normalizeState,
  reduce,
  toPublic,
} from "@/lib/chess/game";

const codeSchema = z.string().regex(/^[A-HJ-NP-Z2-9]{5}$/);
const playerSchema = z.string().regex(/^[A-Za-z0-9_-]{8,40}$/);
const nameSchema = z.string().max(24);

const actionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("sit"),
    team: z.enum(["w", "b"]),
    slot: z.number().int().min(0).max(3),
    name: nameSchema,
  }),
  z.object({ type: z.literal("leave-seat") }),
  z.object({ type: z.literal("rename"), name: nameSchema }),
  z.object({ type: z.literal("start"), time: z.enum(["off", "5+0", "10+0", "15+10"]) }),
  z.object({
    type: z.literal("move"),
    from: z.string().regex(/^[a-h][1-8]$/),
    to: z.string().regex(/^[a-h][1-8]$/),
    promotion: z.enum(["q", "r", "b", "n"]).optional(),
  }),
  z.object({ type: z.literal("resign") }),
  z.object({ type: z.literal("draw"), reply: z.enum(["offer", "accept", "decline"]) }),
  z.object({ type: z.literal("rematch") }),
]);

const createSchema = z.object({ playerId: playerSchema, name: nameSchema });
const readSchema = z.object({ code: codeSchema, playerId: playerSchema });
const actSchema = readSchema.extend({ action: actionSchema });

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new Error("Dados inválidos");
  return parsed.data;
}

const ALPH = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function makeCode(): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => ALPH[byte % ALPH.length]).join("");
}

function isUnique(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = "code" in err ? String((err as { code: unknown }).code) : "";
  const message = "message" in err ? String((err as { message: unknown }).message) : "";
  return code === "23505" || /unique|duplicate/i.test(message);
}

async function sqlClient() {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

async function readRoom(code: string): Promise<GameState | null> {
  const sql = await sqlClient();
  const rows = await sql.query<{ state: unknown }>(`select state from rooms where code = $1`, [code]);
  if (!rows[0]) return null;
  return normalizeState(rows[0].state);
}

async function cas(code: string, seq: number, state: GameState): Promise<boolean> {
  const sql = await sqlClient();
  const rows = await sql.query<{ code: string }>(
    `update rooms set state = $3::jsonb, updated_at = now()
     where code = $1 and (state->>'seq')::int = $2
     returning code`,
    [code, seq, JSON.stringify(state)],
  );
  return rows.length > 0;
}

async function touchSeen(code: string, playerId: string, now: number) {
  const state = await readRoom(code);
  if (!state) return;
  for (const team of ["white", "black"] as const) {
    const slot = state[team].findIndex((seat) => seat?.playerId === playerId);
    if (slot < 0) continue;
    const sql = await sqlClient();
    const path = `{${team},${slot},lastSeen}`;
    await sql.query(
      `update rooms
       set state = jsonb_set(state, $2::text[], to_jsonb($3::bigint), false), updated_at = now()
       where code = $1`,
      [code, path, String(now)],
    );
    return;
  }
}

async function maybePrune() {
  if (Math.random() > 0.02) return;
  const sql = await sqlClient();
  await sql.query(`delete from rooms where updated_at < now() - interval '36 hours'`);
}

async function commit(code: string, playerId: string, action: Action): Promise<{ ok: boolean; error: string | null; view: PublicState }> {
  let last = "A mesa está movimentada, tente de novo";
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const current = await readRoom(code);
    if (!current) throw new Error("Mesa não encontrada");
    const result = reduce(current, playerId, action, Date.now());
    if (result.state === current) {
      return { ok: result.ok, error: result.ok ? null : result.error, view: toPublic(result.state, playerId, Date.now()) };
    }
    const wrote = await cas(code, current.seq, result.state);
    if (!wrote) {
      last = result.ok ? last : result.error;
      continue;
    }
    return { ok: result.ok, error: result.ok ? null : result.error, view: toPublic(result.state, playerId, Date.now()) };
  }
  const fallback = await readRoom(code);
  if (!fallback) throw new Error("Mesa não encontrada");
  return { ok: false, error: last, view: toPublic(fallback, playerId, Date.now()) };
}

export const createRoom = createServerFn({ method: "POST" })
  .validator((input: unknown) => parse(createSchema, input))
  .handler(async ({ data }) => {
    await maybePrune();
    const state = createLobby(data.playerId, data.name, Date.now());
    const sql = await sqlClient();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = makeCode();
      try {
        await sql.query(`insert into rooms (code, state) values ($1, $2::jsonb)`, [code, JSON.stringify(state)]);
        return { code };
      } catch (err) {
        if (!isUnique(err) || attempt === 4) throw err;
      }
    }
    throw new Error("Não deu para criar a mesa");
  });

export const fetchRoom = createServerFn({ method: "POST" })
  .validator((input: unknown) => parse(readSchema, input))
  .handler(async ({ data }) => {
    await maybePrune();
    await touchSeen(data.code, data.playerId, Date.now());
    let state = await readRoom(data.code);
    if (!state) throw new Error("Mesa não encontrada");
    const timed = applyClock(state, Date.now());
    if (timed !== state) {
      const wrote = await cas(data.code, state.seq, timed);
      state = wrote ? timed : ((await readRoom(data.code)) ?? timed);
    }
    return toPublic(state, data.playerId, Date.now());
  });

export const actRoom = createServerFn({ method: "POST" })
  .validator((input: unknown) => parse(actSchema, input))
  .handler(async ({ data }) => commit(data.code, data.playerId, data.action));
