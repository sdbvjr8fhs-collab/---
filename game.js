"use strict";

const CARD_TYPES = [
  { id: "sun", icon: "☀", label: "小太陽" },
  { id: "coffee", icon: "☕", label: "咖啡杯" },
  { id: "flower", icon: "✿", label: "小花" },
  { id: "leaf", icon: "❋", label: "葉子" },
  { id: "mail", icon: "✉", label: "信件" },
  { id: "heart", icon: "♥", label: "愛心" },
  { id: "sparkle", icon: "✦", label: "星光" },
  { id: "cookie", icon: "●", label: "點心" },
];

const GAME_DURATION = 60;
const STARTING_HINTS = 3;
const BEST_SCORE_KEY_PREFIX = "desk-reset-best-score";

const elements = {
  startScreen: document.querySelector("#start-screen"),
  playScreen: document.querySelector("#play-screen"),
  startButton: document.querySelector("#start-button"),
  rulesButton: document.querySelector("#rules-button"),
  miniRules: document.querySelector("#mini-rules"),
  soundButton: document.querySelector("#sound-button"),
  homeBrand: document.querySelector("#home-brand"),
  board: document.querySelector("#game-board"),
  timeValue: document.querySelector("#time-value"),
  scoreValue: document.querySelector("#score-value"),
  progressBar: document.querySelector("#progress-bar"),
  progressValue: document.querySelector("#progress-value"),
  gameInstruction: document.querySelector("#game-instruction"),
  hintButton: document.querySelector("#hint-button"),
  hintCount: document.querySelector("#hint-count"),
  restartButton: document.querySelector("#restart-button"),
  pauseButton: document.querySelector("#pause-button"),
  modalBackdrop: document.querySelector("#modal-backdrop"),
  modalIcon: document.querySelector("#modal-icon"),
  modalEyebrow: document.querySelector("#modal-eyebrow"),
  modalTitle: document.querySelector("#modal-title"),
  modalCopy: document.querySelector("#modal-copy"),
  resultGrid: document.querySelector("#result-grid"),
  finalScore: document.querySelector("#final-score"),
  timeBonus: document.querySelector("#time-bonus"),
  bestScore: document.querySelector("#best-score"),
  nextButton: document.querySelector("#next-button"),
  homeButton: document.querySelector("#home-button"),
};

const game = {
  cards: [],
  flippedCards: [],
  matchedPairs: 0,
  score: 0,
  hints: STARTING_HINTS,
  timeLeft: GAME_DURATION,
  timerId: null,
  deadline: 0,
  locked: false,
  paused: false,
  ended: false,
  soundOn: false,
  runId: 0,
};

let audioContext = null;

function vibrate(pattern) {
  if (typeof navigator.vibrate === "function") navigator.vibrate(pattern);
}

function setInstruction(message, tone = "neutral") {
  elements.gameInstruction.textContent = message;
  elements.gameInstruction.dataset.tone = tone;
  elements.gameInstruction.classList.remove("is-updated");
  void elements.gameInstruction.offsetWidth;
  elements.gameInstruction.classList.add("is-updated");
}

function shuffle(items) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]];
  }
  return shuffled;
}

function formatTime(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function getTodayBestScoreKey() {
  const today = new Date();
  const date = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, "0"), String(today.getDate()).padStart(2, "0")].join("-");
  return `${BEST_SCORE_KEY_PREFIX}-${date}`;
}

function getBestScore() {
  try {
    return Number(localStorage.getItem(getTodayBestScoreKey()) || 0);
  } catch {
    return 0;
  }
}

function saveBestScore(score) {
  const best = Math.max(getBestScore(), score);
  try {
    localStorage.setItem(getTodayBestScoreKey(), String(best));
  } catch {
    // 遊戲在限制儲存空間的環境中仍可正常進行。
  }
  return best;
}

function getRemainingSeconds() {
  return Math.max(0, Math.ceil((game.deadline - Date.now()) / 1000));
}

function updateStats() {
  const progress = Math.round((game.matchedPairs / CARD_TYPES.length) * 100);
  elements.timeValue.textContent = formatTime(game.timeLeft);
  elements.scoreValue.textContent = String(game.score).padStart(3, "0");
  elements.progressValue.textContent = `${progress}%`;
  elements.progressBar.style.width = `${progress}%`;
  elements.hintCount.textContent = `× ${game.hints}`;
  elements.hintButton.disabled = game.hints === 0 || game.locked || game.paused || game.ended;
  elements.pauseButton.disabled = game.ended;
  elements.board.setAttribute("aria-busy", String(game.locked));
  elements.board.querySelectorAll(".memory-card").forEach((card) => {
    card.disabled = game.ended || game.paused || game.locked || card.classList.contains("is-matched");
  });
}

function createCard(card) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "memory-card";
  button.dataset.id = card.id;
  button.dataset.theme = card.id;
  button.setAttribute("aria-pressed", "false");
  button.setAttribute("aria-label", "未翻開的便條紙");
  button.innerHTML = `
    <span class="card-inner">
      <span class="card-face card-front" aria-hidden="true"></span>
      <span class="card-face card-back"><span class="card-symbol" aria-hidden="true">${card.icon}</span></span>
    </span>`;
  let handledByPointer = false;
  button.addEventListener("pointerup", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    handledByPointer = true;
    handleCardClick(button);
  });
  button.addEventListener("click", (event) => {
    if (handledByPointer && event.detail !== 0) {
      handledByPointer = false;
      return;
    }
    handledByPointer = false;
    handleCardClick(button);
  });
  return button;
}

function renderBoard() {
  elements.board.replaceChildren(...game.cards.map(createCard));
}

function resetGame() {
  clearInterval(game.timerId);
  game.runId += 1;
  game.cards = shuffle([...CARD_TYPES, ...CARD_TYPES]);
  game.flippedCards = [];
  game.matchedPairs = 0;
  game.score = 0;
  game.hints = STARTING_HINTS;
  game.timeLeft = GAME_DURATION;
  game.deadline = Date.now() + GAME_DURATION * 1000;
  game.locked = false;
  game.paused = false;
  game.ended = false;
  elements.pauseButton.innerHTML = '<span aria-hidden="true">Ⅱ</span> 暫停';
  setInstruction("輕點任兩張便條紙；相同圖案即可配對。", "neutral");
  renderBoard();
  updateStats();
  startTimer();
}

function startTimer() {
  clearInterval(game.timerId);
  game.timerId = window.setInterval(() => {
    if (game.paused || game.ended) return;
    game.timeLeft = getRemainingSeconds();
    updateStats();
    if (game.timeLeft === 0) finishGame(false);
  }, 250);
}

function handleCardClick(cardElement) {
  if (game.locked || game.paused || game.ended || cardElement.classList.contains("is-flipped") || cardElement.classList.contains("is-matched")) return;

  cardElement.classList.add("is-flipped");
  cardElement.setAttribute("aria-pressed", "true");
  cardElement.setAttribute("aria-label", `${getCardLabel(cardElement.dataset.id)}便條紙`);
  game.flippedCards.push(cardElement);
  playTone(440, 0.05);
  vibrate(8);

  if (game.flippedCards.length === 1) {
    setInstruction("已翻開 1 張，現在再選一張相同圖案的便條紙。", "selecting");
  }

  if (game.flippedCards.length === 2) checkForMatch();
}

function getCardLabel(id) {
  return CARD_TYPES.find((card) => card.id === id)?.label ?? "便條紙";
}

function checkForMatch() {
  const [firstCard, secondCard] = game.flippedCards;
  const matched = firstCard.dataset.id === secondCard.dataset.id;
  const activeRun = game.runId;
  game.locked = true;
  updateStats();

  if (matched) {
    window.setTimeout(() => {
      if (activeRun !== game.runId) return;
      firstCard.classList.replace("is-flipped", "is-matched");
      secondCard.classList.replace("is-flipped", "is-matched");
      firstCard.setAttribute("aria-pressed", "false");
      secondCard.setAttribute("aria-pressed", "false");
      firstCard.setAttribute("aria-label", `${getCardLabel(firstCard.dataset.id)}便條紙，已整理`);
      secondCard.setAttribute("aria-label", `${getCardLabel(secondCard.dataset.id)}便條紙，已整理`);
      game.matchedPairs += 1;
      game.score += 30 + Math.min(game.timeLeft, 20);
      game.flippedCards = [];
      game.locked = false;
      setInstruction("配對成功！桌面更整齊了。", "success");
      playTone(659, 0.11);
      vibrate([18, 35, 24]);
      updateStats();
      if (game.matchedPairs === CARD_TYPES.length) finishGame(true);
    }, 320);
    return;
  }

  firstCard.classList.add("is-wrong");
  secondCard.classList.add("is-wrong");
  setInstruction("這兩張不一樣，記住圖案後再試一次！", "warning");
  vibrate(35);

  window.setTimeout(() => {
    if (activeRun !== game.runId) return;
    firstCard.classList.remove("is-flipped", "is-wrong");
    secondCard.classList.remove("is-flipped", "is-wrong");
    firstCard.setAttribute("aria-pressed", "false");
    secondCard.setAttribute("aria-pressed", "false");
    firstCard.setAttribute("aria-label", "未翻開的便條紙");
    secondCard.setAttribute("aria-label", "未翻開的便條紙");
    game.flippedCards = [];
    game.locked = false;
    setInstruction("差一點，再試試其他便條吧。", "neutral");
    playTone(220, 0.06);
    updateStats();
  }, 800);
}

function useHint() {
  if (!game.hints || game.locked || game.paused || game.ended) return;
  const unmatched = [...elements.board.querySelectorAll(".memory-card:not(.is-matched)")];
  const groups = unmatched.reduce((result, card) => {
    const key = card.dataset.id;
    if (!result[key]) result[key] = [];
    result[key].push(card);
    return result;
  }, {});
  const matchingPair = Object.values(groups).find((cards) => cards.length === 2 && !cards.some((card) => card.classList.contains("is-flipped")));
  if (!matchingPair) return;

  const activeRun = game.runId;
  game.hints -= 1;
  game.locked = true;
  matchingPair.forEach((card) => card.classList.add("is-hinted", "is-flipped"));
  setInstruction("小提示：這一對便條紙偷偷亮了一下。", "selecting");
  playTone(580, 0.08);
  vibrate(15);
  updateStats();

  window.setTimeout(() => {
    if (activeRun !== game.runId) return;
    matchingPair.forEach((card) => {
      card.classList.remove("is-hinted", "is-flipped");
      card.setAttribute("aria-label", "未翻開的便條紙");
    });
    game.locked = false;
    updateStats();
  }, 1350);
}

function togglePause() {
  if (game.locked || game.ended) return;
  if (!game.paused) game.timeLeft = getRemainingSeconds();
  game.paused = !game.paused;
  if (!game.paused) game.deadline = Date.now() + game.timeLeft * 1000;
  elements.pauseButton.innerHTML = game.paused
    ? '<span aria-hidden="true">▶</span> 繼續'
    : '<span aria-hidden="true">Ⅱ</span> 暫停';
  setInstruction(game.paused ? "已暫停：先深呼吸一下，準備好再繼續。" : "回來囉，繼續整理桌面吧。", "neutral");
  updateStats();
}

function finishGame(completed) {
  if (game.ended) return;
  clearInterval(game.timerId);
  game.runId += 1;
  game.ended = true;
  game.locked = true;
  game.paused = false;
  const bonus = completed ? game.timeLeft * 3 : 0;
  const finalScore = game.score + bonus;
  const best = saveBestScore(finalScore);

  elements.modalIcon.textContent = completed ? "✦" : "☕";
  elements.modalEyebrow.textContent = completed ? "DESK RESET COMPLETE" : "TIME FOR A BREATH";
  elements.modalTitle.textContent = completed ? "桌面看起來舒服多了！" : "先休息一下也很好。";
  elements.modalCopy.textContent = completed
    ? "你替自己收拾出了一點安靜的空間。"
    : "沒有完成也沒關係，留一點時間給自己吧。";
  elements.resultGrid.hidden = !completed;
  elements.finalScore.textContent = String(finalScore).padStart(3, "0");
  elements.timeBonus.textContent = `+ ${String(bonus).padStart(3, "0")}`;
  elements.bestScore.textContent = `今日最佳：${best}`;
  elements.modalBackdrop.hidden = false;
  updateStats();
  window.requestAnimationFrame(() => elements.nextButton.focus());
  if (completed) playTone(784, 0.18);
}

function startPlaying() {
  elements.startScreen.hidden = true;
  elements.playScreen.hidden = false;
  resetGame();
  elements.gameInstruction.focus({ preventScroll: true });
}

function goHome() {
  clearInterval(game.timerId);
  game.runId += 1;
  game.ended = true;
  game.locked = true;
  game.paused = false;
  elements.modalBackdrop.hidden = true;
  elements.playScreen.hidden = true;
  elements.startScreen.hidden = false;
  elements.startButton.focus();
}

function playTone(frequency, duration) {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!game.soundOn || !AudioContextClass) return;
  if (!audioContext || audioContext.state === "closed") audioContext = new AudioContextClass();
  if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
  const context = audioContext;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = "sine";
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.045, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + duration);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + duration);
  oscillator.addEventListener("ended", () => {
    oscillator.disconnect();
    gain.disconnect();
  }, { once: true });
}

elements.startButton.addEventListener("click", startPlaying);
elements.homeBrand.addEventListener("click", () => {
  if (!elements.startScreen.hidden) return;
  goHome();
});
elements.rulesButton.addEventListener("click", () => {
  elements.miniRules.hidden = !elements.miniRules.hidden;
  elements.rulesButton.setAttribute("aria-expanded", String(!elements.miniRules.hidden));
  elements.rulesButton.textContent = elements.miniRules.hidden ? "查看玩法" : "收起玩法";
});
elements.restartButton.addEventListener("click", resetGame);
elements.hintButton.addEventListener("click", useHint);
elements.pauseButton.addEventListener("click", togglePause);
elements.nextButton.addEventListener("click", () => {
  elements.modalBackdrop.hidden = true;
  resetGame();
});
elements.homeButton.addEventListener("click", goHome);
elements.soundButton.addEventListener("click", () => {
  game.soundOn = !game.soundOn;
  elements.soundButton.setAttribute("aria-pressed", String(game.soundOn));
  elements.soundButton.setAttribute("aria-label", game.soundOn ? "關閉音效" : "開啟音效");
  playTone(523, 0.08);
});
elements.modalBackdrop.addEventListener("click", (event) => {
  if (event.target === elements.modalBackdrop) goHome();
});
document.addEventListener("keydown", (event) => {
  if (elements.modalBackdrop.hidden) return;
  if (event.key === "Escape") {
    goHome();
    return;
  }
  if (event.key !== "Tab") return;

  const modalButtons = [elements.nextButton, elements.homeButton];
  const currentIndex = modalButtons.indexOf(document.activeElement);
  const nextIndex = event.shiftKey
    ? (currentIndex <= 0 ? modalButtons.length - 1 : currentIndex - 1)
    : (currentIndex === modalButtons.length - 1 ? 0 : currentIndex + 1);
  event.preventDefault();
  modalButtons[nextIndex].focus();
});