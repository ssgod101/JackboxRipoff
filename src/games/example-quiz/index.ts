import type { GameContext, GameDefinition, GameInstance, PlayerInfo } from "../types.ts";

interface Question {
  question: string;
  choices: [string, string, string, string];
  correctIndex: number;
}

const QUESTIONS: Question[] = [
  {
    question: "Which planet is known as the Red Planet?",
    choices: ["Mars", "Venus", "Jupiter", "Saturn"],
    correctIndex: 0,
  },
  {
    question: "What is the largest ocean on Earth?",
    choices: ["Atlantic", "Pacific", "Indian", "Arctic"],
    correctIndex: 1,
  },
  {
    question: "How many sides does a hexagon have?",
    choices: ["5", "6", "8", "4"],
    correctIndex: 1,
  },
  {
    question: "Which gas do plants absorb from the atmosphere?",
    choices: ["Oxygen", "Carbon dioxide", "Nitrogen", "Hydrogen"],
    correctIndex: 1,
  },
  {
    question: "What is 15 × 4?",
    choices: ["54", "65", "60", "50"],
    correctIndex: 2,
  },
];

const POINTS_PER_CORRECT = 100;

type QuizPhase = "question" | "reveal" | "results";

function createQuiz(ctx: GameContext): GameInstance {
  let phase: QuizPhase = "question";
  let questionIndex = 0;
  let answers = new Map<string, number>();
  const scores = new Map<string, number>();

  const currentQuestion = (): Question => QUESTIONS[questionIndex];

  const sortedScores = (): { id: string; name: string; score: number }[] =>
    ctx
      .players()
      .map((player) => ({ id: player.id, name: player.name, score: scores.get(player.id) ?? 0 }))
      .sort((a, b) => b.score - a.score);

  const getState = (): unknown => {
    const question = currentQuestion();
    if (phase === "question") {
      return {
        phase,
        questionIndex,
        totalQuestions: QUESTIONS.length,
        question: question.question,
        choices: question.choices,
        answeredCount: answers.size,
      };
    }
    if (phase === "reveal") {
      const names = new Map(ctx.players().map((player) => [player.id, player.name]));
      return {
        phase,
        questionIndex,
        totalQuestions: QUESTIONS.length,
        question: question.question,
        choices: question.choices,
        correctIndex: question.correctIndex,
        answers: [...answers.entries()].map(([playerId, choiceIndex]) => ({
          playerId,
          name: names.get(playerId) ?? "Unknown",
          choiceIndex,
          correct: choiceIndex === question.correctIndex,
        })),
        scores: sortedScores(),
      };
    }
    return {
      phase,
      totalQuestions: QUESTIONS.length,
      scores: sortedScores(),
    };
  };

  return {
    getState,

    handleAction(player: PlayerInfo, action: unknown): void {
      if (phase !== "question") return;
      if (typeof action !== "object" || action === null) return;
      const { type, choiceIndex } = action as { type?: unknown; choiceIndex?: unknown };
      if (type !== "answer") return;
      if (typeof choiceIndex !== "number" || !Number.isInteger(choiceIndex)) return;
      if (choiceIndex < 0 || choiceIndex >= currentQuestion().choices.length) return;
      if (answers.has(player.id)) return;
      answers.set(player.id, choiceIndex);
      ctx.broadcastState(getState());
    },

    advance(): boolean {
      if (phase === "question") {
        for (const [playerId, choiceIndex] of answers) {
          if (choiceIndex === currentQuestion().correctIndex) {
            scores.set(playerId, (scores.get(playerId) ?? 0) + POINTS_PER_CORRECT);
          }
        }
        phase = "reveal";
        ctx.broadcastState(getState());
        return false;
      }
      if (phase === "reveal") {
        answers = new Map();
        if (questionIndex >= QUESTIONS.length - 1) {
          phase = "results";
        } else {
          questionIndex += 1;
          phase = "question";
        }
        ctx.broadcastState(getState());
        return false;
      }
      return true;
    },
  };
}

export const exampleQuiz: GameDefinition = {
  id: "example-quiz",
  title: "Example Quiz",
  description: "Five quick questions. Answer on your phone, reveal on the big screen.",
  minPlayers: 1,
  maxPlayers: 12,
  create: createQuiz,
};
