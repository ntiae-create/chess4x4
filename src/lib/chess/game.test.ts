import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseMove } from "./ai.ts";
import {
  CPU_ID,
  createLobby,
  createLocalGame,
  currentActor,
  legalMoves,
  reduce,
  upcoming,
} from "./game.ts";

const NOW = 1_700_000_000_000;

test("4x4 rotation alternates teams and seats", () => {
  let state = createLobby("host-aaaaaa", "Ana", NOW);
  for (const [id, name, team, slot] of [
    ["bruno-aaaa", "Bruno", "w", 1],
    ["caio-aaaaa", "Caio", "w", 2],
    ["duda-aaaaa", "Duda", "w", 3],
    ["eva-aaaaaa", "Eva", "b", 0],
    ["fabio-aaaa", "Fábio", "b", 1],
    ["gabi-aaaaa", "Gabi", "b", 2],
    ["hugo-aaaaa", "Hugo", "b", 3],
  ] as const) {
    const sat = reduce(state, id, { type: "sit", team, slot, name }, NOW);
    assert.equal(sat.ok, true);
    state = sat.state;
  }
  const started = reduce(state, "host-aaaaaa", { type: "start", time: "off" }, NOW);
  assert.equal(started.ok, true);
  state = started.state;
  const moves = [
    ["e2", "e4", "Ana"],
    ["e7", "e5", "Eva"],
    ["g1", "f3", "Bruno"],
    ["b8", "c6", "Fábio"],
    ["f1", "c4", "Caio"],
    ["g8", "f6", "Gabi"],
    ["d2", "d4", "Duda"],
    ["e5", "d4", "Hugo"],
  ] as const;
  for (const [from, to, name] of moves) {
    assert.equal(currentActor(state)?.name, name);
    const played = reduce(state, currentActor(state)!.playerId, { type: "move", from, to }, NOW + 1000);
    assert.equal(played.ok, true, played.ok ? "" : played.error);
    state = played.state;
  }
  assert.deepEqual(
    state.history.map((item) => item.name),
    moves.map((item) => item[2]),
  );
  assert.equal(currentActor(state)?.name, "Ana");
  const early = reduce(state, "bruno-aaaa", { type: "move", from: "b1", to: "c3" }, NOW);
  assert.equal(early.ok, false);
  assert.equal(early.state.fen, state.fen);
});

test("sparse seats skip empty chairs and a lone opponent moves every time", () => {
  let state = createLobby("host-aaaaaa", "Ana", NOW);
  state = reduce(state, "host-aaaaaa", { type: "leave-seat" }, NOW).state;
  state = reduce(state, "ana-aaaaaa", { type: "sit", team: "w", slot: 0, name: "Ana" }, NOW).state;
  state = reduce(state, "caio-aaaaa", { type: "sit", team: "w", slot: 2, name: "Caio" }, NOW).state;
  state = reduce(state, "eva-aaaaaa", { type: "sit", team: "b", slot: 1, name: "Eva" }, NOW).state;
  state = reduce(state, "host-aaaaaa", { type: "start", time: "off" }, NOW).state;
  assert.deepEqual(
    upcoming(state, 6).map((item) => item.name),
    ["Ana", "Eva", "Caio", "Eva", "Ana", "Eva"],
  );
});

test("checkmate and stalemate", () => {
  let mate = createLocalGame({ white: ["Ana"], black: ["Eva"], time: "off", now: NOW });
  mate = { ...mate, fen: "k7/8/1K6/8/8/8/1Q6/8 w - - 0 1", history: [] };
  const won = reduce(mate, "local-w-0", { type: "move", from: "b2", to: "h8" }, NOW);
  assert.equal(won.ok, true);
  assert.equal(won.state.status, "over");
  assert.deepEqual(won.state.result, { winner: "w", reason: "Xeque-mate" });

  let draw = createLocalGame({ white: ["Ana"], black: ["Eva"], time: "off", now: NOW });
  draw = { ...draw, fen: "7k/8/6K1/8/8/8/5Q2/8 w - - 0 1", history: [] };
  const stale = reduce(draw, "local-w-0", { type: "move", from: "f2", to: "f7" }, NOW);
  assert.equal(stale.ok, true);
  assert.equal(stale.state.result?.winner, "draw");
  assert.equal(stale.state.result?.reason, "Afogamento");
});

test("clock consumes time, adds increment, and flags", () => {
  const state = createLocalGame({ white: ["Ana"], black: ["Eva"], time: "15+10", now: NOW });
  const played = reduce(state, "local-w-0", { type: "move", from: "e2", to: "e4" }, NOW + 4_000);
  assert.equal(played.ok, true);
  assert.equal(played.state.whiteMs, 15 * 60_000 - 4_000 + 10_000);
  assert.equal(played.state.turnStartedAt, NOW + 4_000);

  const flagged = reduce(
    { ...createLocalGame({ white: ["Ana"], black: ["Eva"], time: "5+0", now: NOW }), turnStartedAt: NOW, whiteMs: 1_000 },
    "local-w-0",
    { type: "move", from: "e2", to: "e4" },
    NOW + 5_000,
  );
  assert.equal(flagged.ok, false);
  assert.equal(flagged.state.result?.reason, "Tempo esgotado");
  assert.equal(flagged.state.result?.winner, "b");
});

test("cpu answers and illegal moves are refused", () => {
  const state = createLocalGame({ white: ["Ana"], black: "cpu", time: "off", now: NOW });
  const white = reduce(state, "local-w-0", { type: "move", from: "e2", to: "e4" }, NOW);
  assert.equal(white.ok, true);
  assert.equal(currentActor(white.state)?.playerId, CPU_ID);
  const steal = reduce(white.state, "local-w-0", { type: "move", from: "e7", to: "e5" }, NOW);
  assert.equal(steal.ok, false);
  const choice = chooseMove(white.state.fen, 1);
  assert.ok(choice);
  assert.ok(legalMoves(white.state.fen).some((move) => move.from === choice.from && move.to === choice.to));
  const black = reduce(
    white.state,
    CPU_ID,
    { type: "move", from: choice.from, to: choice.to, promotion: choice.promotion },
    NOW,
  );
  assert.equal(black.ok, true);
  assert.equal(currentActor(black.state)?.name, "Ana");
});

test("only the host starts, and a teammate can cover a silent seat", () => {
  let state = createLobby("host-aaaaaa", "Ana", NOW);
  state = reduce(state, "eva-aaaaaa", { type: "sit", team: "b", slot: 0, name: "Eva" }, NOW).state;
  const denied = reduce(state, "eva-aaaaaa", { type: "start", time: "10+0" }, NOW);
  assert.equal(denied.ok, false);
  state = reduce(state, "bruno-aaaa", { type: "sit", team: "w", slot: 1, name: "Bruno" }, NOW).state;
  state = reduce(state, "host-aaaaaa", { type: "start", time: "off" }, NOW).state;
  state = {
    ...state,
    white: state.white.map((seat, index) => (seat && index === 0 ? { ...seat, lastSeen: NOW - 60_000 } : seat)),
  };
  const covered = reduce(state, "bruno-aaaa", { type: "move", from: "e2", to: "e4" }, NOW);
  assert.equal(covered.ok, true);
  assert.match(covered.state.history[0]!.name, /Bruno/);
  assert.equal(currentActor(covered.state)?.name, "Eva");
});
