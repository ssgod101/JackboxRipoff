export type Role = "display" | "player";

export interface PlayerSummary {
  id: string;
  name: string;
  online: boolean;
}

export interface GameSummary {
  id: string;
  title: string;
  description: string;
  minPlayers: number;
  maxPlayers: number;
}

export type ServerMessage =
  | { type: "hello"; role: Role }
  | {
      type: "lobby-state";
      roomCode: string;
      phase: "lobby" | "playing";
      players: PlayerSummary[];
      games: GameSummary[];
    }
  | { type: "game-started"; gameId: string }
  | { type: "game-state"; gameId: string; state: unknown }
  | { type: "game-ended"; gameId: string }
  | { type: "error"; code: string; message: string };

export type ClientMessage =
  | { type: "join"; roomCode: string; name: string }
  | { type: "host-action"; action: "start-game" | "advance" | "end-game"; gameId?: string }
  | { type: "game-action"; action: unknown };

export class HubError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
