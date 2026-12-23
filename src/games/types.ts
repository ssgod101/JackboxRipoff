export interface PlayerInfo {
  id: string;
  name: string;
  online: boolean;
}

export interface GameContext {
  players(): PlayerInfo[];
  broadcastState(state: unknown): void;
  sendToPlayer(playerId: string, message: unknown): void;
}

export interface GameInstance {
  getState(): unknown;
  handleAction(player: PlayerInfo, action: unknown): void;
  advance(): boolean;
}

export interface GameDefinition {
  id: string;
  title: string;
  description: string;
  minPlayers: number;
  maxPlayers: number;
  create(ctx: GameContext): GameInstance;
}
