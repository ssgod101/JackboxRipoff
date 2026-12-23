const joinForm = document.getElementById("join-form");
const waitingEl = document.getElementById("waiting");
const gameEl = document.getElementById("game");
const gameStateEl = document.getElementById("game-state");
const errorEl = document.getElementById("error");
let joined = false;
let pendingName = null;
let answeredForQuestion = -1;

const ws = createWs("player", (message) => {
  if (message.type === "lobby-state") {
    if (!joined && pendingName) {
      const confirmed = message.players.some(
        (player) => player.name.toLowerCase() === pendingName.toLowerCase(),
      );
      if (confirmed) {
        joined = true;
        pendingName = null;
        joinForm.classList.add("hidden");
        waitingEl.classList.remove("hidden");
      }
    }
    if (!joined) return;
    document.getElementById("roster").textContent =
      "Players: " + message.players.map((player) => player.name).join(", ");
  } else if (message.type === "game-started") {
    answeredForQuestion = -1;
    joinForm.classList.add("hidden");
    waitingEl.classList.add("hidden");
    gameEl.classList.remove("hidden");
  } else if (message.type === "game-state") {
    renderGameState(message.state);
  } else if (message.type === "game-ended") {
    answeredForQuestion = -1;
    gameEl.classList.add("hidden");
    waitingEl.classList.remove("hidden");
  } else if (message.type === "error") {
    pendingName = null;
    errorEl.textContent = message.message;
  }
});

joinForm.addEventListener("submit", (event) => {
  event.preventDefault();
  errorEl.textContent = "";
  pendingName = document.getElementById("name").value.trim();
  ws.send({
    type: "join",
    roomCode: document.getElementById("room-code").value.trim(),
    name: pendingName,
  });
});

function renderGameState(state) {
  gameStateEl.innerHTML = "";

  if (state.phase === "question") {
    if (answeredForQuestion !== state.questionIndex) answeredForQuestion = -1;
    const heading = document.createElement("h2");
    heading.textContent = `Question ${state.questionIndex + 1} of ${state.totalQuestions}`;
    const question = document.createElement("p");
    question.textContent = state.question;
    const grid = document.createElement("div");
    grid.className = "choice-grid";
    state.choices.forEach((choice, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = choice;
      button.disabled = answeredForQuestion === state.questionIndex;
      if (answeredForQuestion === state.questionIndex) button.className = "locked";
      button.addEventListener("click", () => {
        answeredForQuestion = state.questionIndex;
        ws.send({ type: "game-action", action: { type: "answer", choiceIndex: index } });
      });
      grid.append(button);
    });
    gameStateEl.append(heading, question, grid);
    return;
  }

  if (state.phase === "reveal") {
    const heading = document.createElement("h2");
    heading.textContent = state.question;
    const answer = document.createElement("p");
    answer.textContent = `Correct: ${state.choices[state.correctIndex]}`;
    const scores = document.createElement("p");
    scores.textContent = "Scores: " + state.scores.map((entry) => `${entry.name} ${entry.score}`).join(" · ");
    gameStateEl.append(heading, answer, scores);
    return;
  }

  if (state.phase === "results") {
    const heading = document.createElement("h2");
    heading.textContent = "Final scores";
    const list = document.createElement("ol");
    for (const entry of state.scores) {
      const item = document.createElement("li");
      item.textContent = `${entry.name} — ${entry.score}`;
      list.append(item);
    }
    gameStateEl.append(heading, list);
  }
}
