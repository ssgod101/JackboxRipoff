import { describe, expect, test } from "bun:test";
import { GAMES } from "../src/games/registry.ts";
import { Hub, type HubSocket } from "../src/hub.ts";

class FakeSocket implements HubSocket {
  readonly sent: Record<string, unknown>[] = [];
  closed = false;

  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }

  close(): void {
    this.closed = true;
  }

  messages(type: string): Record<string, unknown>[] {
    return this.sent.filter((message) => message.type === type);
  }

  last(type: string): Record<string, unknown> {
    const found = this.messages(type);
    return found[found.length - 1];
  }
}

function setup() {
  const hub = new Hub(GAMES);
  const display = new FakeSocket();
  hub.attachDisplay(display);
  return { hub, display };
}

function join(hub: Hub, name: string, code: string = hub.roomCode) {
  const player = new FakeSocket();
  hub.attachPlayer(player);
  hub.handleMessage(player, JSON.stringify({ type: "join", roomCode: code, name }));
  return player;
}

describe("room code", () => {
  test("is 4 unambiguous characters", () => {
    const hub = new Hub(GAMES);
    expect(hub.roomCode).toHaveLength(4);
    expect(hub.roomCode).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
  });
});

describe("join", () => {
  test("rejects a wrong room code", () => {
    const { hub } = setup();
    const wrong = hub.roomCode === "AAAA" ? "BBBB" : "AAAA";
    const player = join(hub, "Sam", wrong);
    expect(player.last("error").code).toBe("BAD_ROOM_CODE");
    expect(hub.players.size).toBe(0);
  });

  test("rejects a duplicate name case-insensitively", () => {
    const { hub } = setup();
    join(hub, "Sam");
    const duplicate = join(hub, "sam");
    expect(duplicate.last("error").code).toBe("DUPLICATE_NAME");
    expect(hub.players.size).toBe(1);
  });

  test("adds a player and broadcasts the lobby", () => {
    const { hub, display } = setup();
    join(hub, "Sam");
    expect(hub.players.size).toBe(1);
    expect(display.last("lobby-state").players).toHaveLength(1);
    expect((display.last("lobby-state").players as { name: string }[])[0].name).toBe("Sam");
  });
});

describe("startGame", () => {
  test("rejects host actions from players", () => {
    const { hub } = setup();
    const player = join(hub, "Sam");
    hub.handleMessage(player, JSON.stringify({ type: "host-action", action: "start-game", gameId: "example-quiz" }));
    expect(player.last("error").code).toBe("FORBIDDEN");
  });

  test("rejects starting with no players", () => {
    const { hub, display } = setup();
    hub.handleMessage(display, JSON.stringify({ type: "host-action", action: "start-game", gameId: "example-quiz" }));
    expect(display.last("error").code).toBe("NOT_ENOUGH_PLAYERS");
  });

  test("rejects an unknown game", () => {
    const { hub, display } = setup();
    join(hub, "Sam");
    hub.handleMessage(display, JSON.stringify({ type: "host-action", action: "start-game", gameId: "nope" }));
    expect(display.last("error").code).toBe("UNKNOWN_GAME");
  });

  test("starts the game and broadcasts game-state", () => {
    const { hub, display } = setup();
    join(hub, "Sam");
    hub.handleMessage(display, JSON.stringify({ type: "host-action", action: "start-game", gameId: "example-quiz" }));
    expect(hub.phase).toBe("playing");
    expect(display.last("game-started").gameId).toBe("example-quiz");
    expect(display.last("game-state").state).toMatchObject({ phase: "question", questionIndex: 0 });
  });
});

describe("game flow through the hub", () => {
  test("answer, reveal, and end return to the lobby", () => {
    const { hub, display } = setup();
    const player = join(hub, "Sam");
    hub.handleMessage(display, JSON.stringify({ type: "host-action", action: "start-game", gameId: "example-quiz" }));
    hub.handleMessage(player, JSON.stringify({ type: "game-action", action: { type: "answer", choiceIndex: 0 } }));
    hub.handleMessage(display, JSON.stringify({ type: "host-action", action: "advance" }));
    expect(display.last("game-state").state).toMatchObject({ phase: "reveal", correctIndex: 0 });
    hub.handleMessage(display, JSON.stringify({ type: "host-action", action: "end-game" }));
    expect(hub.phase).toBe("lobby");
    expect(hub.activeGameId).toBeNull();
    expect(display.last("game-ended").gameId).toBe("example-quiz");
  });
});
