import { randomUUID } from "node:crypto";
import { HubError, type ClientMessage, type GameSummary, type Role, type ServerMessage } from "./protocol.ts";
import type { GameDefinition, GameInstance, PlayerInfo } from "./games/types.ts";

export interface HubSocket {
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export interface Player {
  id: string;
  name: string;
  online: boolean;
  socket: HubSocket | null;
}

export const MAX_PLAYERS = 12;
const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateRoomCode(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => ROOM_CODE_ALPHABET[byte % ROOM_CODE_ALPHABET.length]).join("");
}

export class Hub {
  readonly roomCode: string;
  phase: "lobby" | "playing" = "lobby";
  readonly players = new Map<string, Player>();
  display: HubSocket | null = null;
  activeGame: GameInstance | null = null;
  activeGameId: string | null = null;

  private readonly socketRoles = new Map<HubSocket, Role>();

  constructor(private readonly games: Record<string, GameDefinition>) {
    this.roomCode = generateRoomCode();
  }

  apiInfo() {
    return {
      roomCode: this.roomCode,
      phase: this.phase,
      playerCount: [...this.players.values()].filter((player) => player.online).length,
      games: Object.values(this.games).map(toGameSummary),
    };
  }

  attachDisplay(socket: HubSocket): void {
    const previous = this.display;
    this.display = socket;
    this.socketRoles.set(socket, "display");
    this.send(socket, { type: "hello", role: "display" });
    if (previous && previous !== socket) {
      previous.close(4001, "replaced by a new display");
    }
    this.broadcastLobby();
  }

  attachPlayer(socket: HubSocket): void {
    this.socketRoles.set(socket, "player");
    this.send(socket, { type: "hello", role: "player" });
  }

  handleClose(socket: HubSocket): void {
    this.socketRoles.delete(socket);
    if (this.display === socket) {
      this.display = null;
    }
    for (const player of this.players.values()) {
      if (player.socket === socket) {
        player.socket = null;
        player.online = false;
      }
    }
    this.broadcastLobby();
  }

  handleMessage(socket: HubSocket, raw: string): void {
    let message: ClientMessage;
    try {
      message = JSON.parse(raw) as ClientMessage;
    } catch {
      this.sendError(socket, "BAD_JSON", "Message was not valid JSON.");
      return;
    }
    try {
      switch (message.type) {
        case "join":
          this.joinPlayer(socket, message);
          break;
        case "host-action":
          this.handleHostAction(socket, message);
          break;
        case "game-action":
          this.handleGameAction(socket, message);
          break;
        default:
          throw new HubError("UNKNOWN_MESSAGE", `Unknown message type: ${String((message as { type?: unknown }).type)}`);
      }
    } catch (error) {
      if (error instanceof HubError) {
        this.sendError(socket, error.code, error.message);
      } else {
        this.sendError(socket, "INTERNAL_ERROR", "Something went wrong on the server.");
      }
    }
  }

  joinPlayer(socket: HubSocket, { roomCode, name }: { roomCode: string; name: string }): Player {
    if (this.socketRoles.get(socket) !== "player") {
      throw new HubError("FORBIDDEN", "Only player clients can join.");
    }
    if (roomCode.trim().toUpperCase() !== this.roomCode) {
      throw new HubError("BAD_ROOM_CODE", "That room code does not match.");
    }
    const trimmedName = name.trim();
    if (!trimmedName || trimmedName.length > 20) {
      throw new HubError("BAD_NAME", "Pick a name between 1 and 20 characters.");
    }
    const lowered = trimmedName.toLowerCase();
    if ([...this.players.values()].some((player) => player.name.toLowerCase() === lowered)) {
      throw new HubError("DUPLICATE_NAME", "That name is already taken.");
    }
    if (this.players.size >= MAX_PLAYERS) {
      throw new HubError("LOBBY_FULL", "The lobby is full.");
    }
    const player: Player = { id: randomUUID(), name: trimmedName, online: true, socket };
    this.players.set(player.id, player);
    this.broadcastLobby();
    return player;
  }

  startGame(socket: HubSocket, gameId: string): void {
    this.requireDisplay(socket);
    if (this.phase !== "lobby") {
      throw new HubError("GAME_ALREADY_RUNNING", "A game is already running.");
    }
    const definition = this.games[gameId];
    if (!definition) {
      throw new HubError("UNKNOWN_GAME", `No game with id "${gameId}".`);
    }
    const onlineCount = [...this.players.values()].filter((player) => player.online).length;
    if (onlineCount < definition.minPlayers) {
      throw new HubError(
        "NOT_ENOUGH_PLAYERS",
        `Need at least ${definition.minPlayers} online player(s), have ${onlineCount}.`,
      );
    }
    const instance = definition.create(this.makeContext());
    this.activeGame = instance;
    this.activeGameId = definition.id;
    this.phase = "playing";
    this.broadcast({ type: "game-started", gameId: definition.id });
    this.broadcastGameState(instance.getState());
  }

  advanceGame(socket: HubSocket): void {
    this.requireDisplay(socket);
    if (!this.activeGame || !this.activeGameId) {
      throw new HubError("NO_ACTIVE_GAME", "No game is running.");
    }
    if (this.activeGame.advance()) {
      this.finishGame();
    }
  }

  endGame(socket: HubSocket): void {
    this.requireDisplay(socket);
    if (!this.activeGame || !this.activeGameId) {
      throw new HubError("NO_ACTIVE_GAME", "No game is running.");
    }
    this.finishGame();
  }

  broadcastLobby(): void {
    this.broadcast({
      type: "lobby-state",
      roomCode: this.roomCode,
      phase: this.phase,
      players: [...this.players.values()].map(({ id, name, online }) => ({ id, name, online })),
      games: Object.values(this.games).map(toGameSummary),
    });
  }

  broadcastGameState(state: unknown): void {
    if (!this.activeGameId) return;
    this.broadcast({ type: "game-state", gameId: this.activeGameId, state });
  }

  private finishGame(): void {
    const gameId = this.activeGameId;
    this.activeGame = null;
    this.activeGameId = null;
    this.phase = "lobby";
    for (const [id, player] of this.players) {
      if (!player.online) this.players.delete(id);
    }
    if (gameId) {
      this.broadcast({ type: "game-ended", gameId });
    }
    this.broadcastLobby();
  }

  private handleHostAction(socket: HubSocket, message: Extract<ClientMessage, { type: "host-action" }>): void {
    this.requireDisplay(socket);
    switch (message.action) {
      case "start-game":
        if (!message.gameId) throw new HubError("BAD_REQUEST", "start-game requires a gameId.");
        this.startGame(socket, message.gameId);
        break;
      case "advance":
        this.advanceGame(socket);
        break;
      case "end-game":
        this.endGame(socket);
        break;
    }
  }

  private handleGameAction(socket: HubSocket, message: Extract<ClientMessage, { type: "game-action" }>): void {
    if (this.socketRoles.get(socket) !== "player") {
      throw new HubError("FORBIDDEN", "Only players can send game actions.");
    }
    const player = [...this.players.values()].find((candidate) => candidate.socket === socket);
    if (!player) {
      throw new HubError("NOT_JOINED", "Join the lobby before playing.");
    }
    if (!this.activeGame) {
      throw new HubError("NO_ACTIVE_GAME", "No game is running.");
    }
    this.activeGame.handleAction(toPlayerInfo(player), message.action);
  }

  private requireDisplay(socket: HubSocket): void {
    if (this.socketRoles.get(socket) !== "display" || this.display !== socket) {
      throw new HubError("FORBIDDEN", "Only the display can control the game.");
    }
  }

  private makeContext() {
    return {
      players: (): PlayerInfo[] => [...this.players.values()].map(toPlayerInfo),
      broadcastState: (state: unknown): void => this.broadcastGameState(state),
      sendToPlayer: (playerId: string, message: unknown): void => {
        const player = this.players.get(playerId);
        if (player?.socket) this.send(player.socket, message as ServerMessage);
      },
    };
  }

  private broadcast(message: ServerMessage): void {
    if (this.display) this.send(this.display, message);
    for (const player of this.players.values()) {
      if (player.online && player.socket) this.send(player.socket, message);
    }
  }

  private send(socket: HubSocket, message: ServerMessage): void {
    try {
      socket.send(JSON.stringify(message));
    } catch {
      // Socket may have closed between the close event and this send; drop the message.
    }
  }

  private sendError(socket: HubSocket, code: string, message: string): void {
    this.send(socket, { type: "error", code, message });
  }
}

function toPlayerInfo(player: Player): PlayerInfo {
  return { id: player.id, name: player.name, online: player.online };
}

function toGameSummary(definition: GameDefinition): GameSummary {
  return {
    id: definition.id,
    title: definition.title,
    description: definition.description,
    minPlayers: definition.minPlayers,
    maxPlayers: definition.maxPlayers,
  };
}
