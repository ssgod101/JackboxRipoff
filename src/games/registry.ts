import { exampleQuiz } from "./example-quiz/index.ts";
import type { GameDefinition } from "./types.ts";

export const GAMES: Record<string, GameDefinition> = {
  [exampleQuiz.id]: exampleQuiz,
};
