const lobbyEl = document.getElementById("lobby");
const gameEl = document.getElementById("game");
const gameStateEl = document.getElementById("game-state");
const advanceBtn = document.getElementById("advance-btn");
const endBtn = document.getElementById("end-btn");
const errorEl = document.getElementById("error");
let ws;
let lastState = null;
let lastGameId = null;

async function loadInfo() {
  const info = await (await fetch("/api/info")).json();
  document.getElementById("room-code").textContent = info.roomCode;
  document.getElementById("player-count").textContent = info.playerCount;
  renderGames(info.games);
  const qr = await (await fetch("/api/qr")).json();
  document.getElementById("join-url").textContent = qr.url;
  document.getElementById("qr").src = qr.qr;
}

function renderGames(games) {
  const list = document.getElementById("game-list");
  list.replaceChildren();
  for (const game of games) {
    const card = document.createElement("article");
    card.className = "game-card";
    const title = document.createElement("h3");
    title.textContent = game.title;
    const description = document.createElement("p");
    description.textContent = `${game.description} (${game.minPlayers}–${game.maxPlayers} players)`;
    const start = document.createElement("button");
    start.type = "button";
    start.textContent = "Start";
    start.addEventListener("click", () => {
      ws.send({ type: "host-action", action: "start-game", gameId: game.id });
    });
    card.append(title, description, start);
    list.append(card);
  }
}

function renderLobby(message) {
  document.getElementById("room-code").textContent = message.roomCode;
  const list = document.getElementById("player-list");
  list.replaceChildren();
  for (const player of message.players) {
    const item = document.createElement("li");
    item.textContent = player.name;
    if (!player.online) item.className = "offline";
    list.append(item);
  }
  document.getElementById("player-count").textContent =
    message.players.filter((player) => player.online).length;
  renderGames(message.games);
}

function renderGameState(message) {
  lastState = message.state;
  lastGameId = message.gameId;
  lobbyEl.classList.add("hidden");
  gameEl.classList.remove("hidden");
  const state = message.state;

  if (state.phase === "question") {
    gameStateEl.innerHTML = "";
    const heading = document.createElement("h2");
    heading.textContent = `Question ${state.questionIndex + 1} of ${state.totalQuestions}`;
    const question = document.createElement("p");
    question.textContent = state.question;
    const list = document.createElement("ol");
    for (const choice of state.choices) {
      const item = document.createElement("li");
      item.textContent = choice;
      list.append(item);
    }
    const progress = document.createElement("p");
    progress.textContent = `${state.answeredCount} answer(s) in`;
    gameStateEl.append(heading, question, list, progress);
    advanceBtn.textContent = "Reveal answers";
  } else if (state.phase === "reveal") {
    gameStateEl.innerHTML = "";
    const heading = document.createElement("h2");
    heading.textContent = state.question;
    const answer = document.createElement("p");
    answer.textContent = `Correct: ${state.choices[state.correctIndex]}`;
    const list = document.createElement("ol");
    for (const entry of state.answers) {
      const item = document.createElement("li");
      item.textContent = `${entry.name}: ${state.choices[entry.choiceIndex]}${entry.correct ? " ✓" : ""}`;
      list.append(item);
    }
    const scores = document.createElement("p");
    scores.textContent = "Scores: " + state.scores.map((entry) => `${entry.name} ${entry.score}`).join(" · ");
    gameStateEl.append(heading, answer, list, scores);
    advanceBtn.textContent =
      state.questionIndex >= state.totalQuestions - 1 ? "Show results" : "Next question";
  } else if (state.phase === "results") {
    gameStateEl.innerHTML = "";
    const heading = document.createElement("h2");
    heading.textContent = "Final scores";
    const list = document.createElement("ol");
    for (const entry of state.scores) {
      const item = document.createElement("li");
      item.textContent = `${entry.name} — ${entry.score}`;
      list.append(item);
    }
    gameStateEl.append(heading, list);
    advanceBtn.textContent = "Finish game";
  }
}

advanceBtn.addEventListener("click", () => ws.send({ type: "host-action", action: "advance" }));
endBtn.addEventListener("click", () => ws.send({ type: "host-action", action: "end-game" }));

ws = createWs("display", (message) => {
  if (message.type === "lobby-state") {
    renderLobby(message);
  } else if (message.type === "game-started") {
    lastGameId = message.gameId;
    lobbyEl.classList.add("hidden");
    gameEl.classList.remove("hidden");
  } else if (message.type === "game-state") {
    renderGameState(message);
  } else if (message.type === "game-ended") {
    lastState = null;
    lastGameId = null;
    gameEl.classList.add("hidden");
    lobbyEl.classList.remove("hidden");
    loadInfo().catch(() => {});
  } else if (message.type === "error") {
    errorEl.textContent = message.message;
  }
});

loadInfo().catch(() => {});
