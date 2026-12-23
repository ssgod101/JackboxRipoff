import { describe, expect, test } from "bun:test";
import { exampleQuiz } from "../src/games/example-quiz/index.ts";
import type { GameContext, PlayerInfo } from "../src/games/types.ts";

const PLAYERS: PlayerInfo[] = [
  { id: "p1", name: "Sam", online: true },
  { id: "p2", name: "Alex", online: true },
];

function setup() {
  let lastState: unknown;
  const ctx: GameContext = {
    players: () => PLAYERS,
    broadcastState: (state) => {
      lastState = state;
    },
    sendToPlayer: () => {},
  };
  const instance = exampleQuiz.create(ctx);
  return { instance, get lastState() { return lastState; } };
}

describe("example quiz", () => {
  test("hides the correct answer during the question phase", () => {
    const { instance } = setup();
    const state = instance.getState() as Record<string, unknown>;
    expect(state.phase).toBe("question");
    expect("correctIndex" in state).toBe(false);
    expect("answers" in state).toBe(false);
  });

  test("scores a correct answer on reveal", () => {
    const { instance } = setup();
    instance.handleAction(PLAYERS[0], { type: "answer", choiceIndex: 0 });
    instance.handleAction(PLAYERS[1], { type: "answer", choiceIndex: 1 });
    instance.advance();
    const state = instance.getState() as { phase: string; scores: { id: string; name: string; score: number }[] };
    expect(state.phase).toBe("reveal");
    expect(state.scores).toEqual([
      { id: "p1", name: "Sam", score: 100 },
      { id: "p2", name: "Alex", score: 0 },
    ]);
  });

  test("ignores duplicate answers", () => {
    const { instance } = setup();
    instance.handleAction(PLAYERS[0], { type: "answer", choiceIndex: 0 });
    instance.handleAction(PLAYERS[0], { type: "answer", choiceIndex: 1 });
    instance.advance();
    const state = instance.getState() as { answers: { playerId: string; name: string; choiceIndex: number; correct: boolean }[] };
    expect(state.answers).toEqual([{ playerId: "p1", name: "Sam", choiceIndex: 0, correct: true }]);
  });

  test("ignores out-of-range and non-answer actions", () => {
    const { instance } = setup();
    instance.handleAction(PLAYERS[0], { type: "answer", choiceIndex: 99 });
    instance.handleAction(PLAYERS[0], { type: "something-else" });
    instance.handleAction(PLAYERS[0], "answer");
    instance.advance();
    const state = instance.getState() as { answers: unknown[] };
    expect(state.answers).toHaveLength(0);
  });

  test("walks question -> reveal -> next question -> results, then finishes", () => {
    const { instance } = setup();
    expect(instance.advance()).toBe(false); // reveal Q1
    expect(instance.getState()).toMatchObject({ phase: "reveal", questionIndex: 0 });
    expect(instance.advance()).toBe(false); // question Q2
    expect(instance.getState()).toMatchObject({ phase: "question", questionIndex: 1 });

    // Play through the remaining 4 questions: reveal, then next/results.
    for (let i = 0; i < 4; i++) {
      expect(instance.advance()).toBe(false); // reveal
      expect(instance.advance()).toBe(false); // next question or results
    }
    expect(instance.getState()).toMatchObject({ phase: "results" });
    expect(instance.advance()).toBe(true);
  });
});
