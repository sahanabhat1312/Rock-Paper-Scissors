const EMOJI = { rock: "🪨", paper: "📄", scissors: "✂️" };
const NAME = { rock: "Rock", paper: "Paper", scissors: "Scissors" };
const MESSAGES = {
  win: "🎉 You win this round!",
  lose: "😈 Computer wins this round!",
  draw: "🤝 It's a draw!",
};
const RESULT_LABEL = { win: "Win", lose: "Loss", draw: "Draw" };

const $ = (id) => document.getElementById(id);
const choiceButtons = document.querySelectorAll(".choice");
let state = null;
let busy = false;
let muted = false;
let audioCtx = null;

try { muted = localStorage.getItem("rps-muted") === "1"; } catch (e) {}

/* ---------- Sound (generated with the Web Audio API, no files needed) ---------- */
function tones(freqs, step = 0.12, type = "sine") {
  if (muted) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = audioCtx.currentTime;
    freqs.forEach((f, i) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = type;
      o.frequency.value = f;
      o.connect(g);
      g.connect(audioCtx.destination);
      const s = t0 + i * step;
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(0.15, s + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, s + step);
      o.start(s);
      o.stop(s + step + 0.02);
    });
  } catch (e) { /* audio is optional */ }
}
const sounds = {
  click: () => tones([440], 0.08),
  win: () => tones([523, 659, 784, 1047], 0.12),
  lose: () => tones([392, 330, 262], 0.16, "sawtooth"),
  draw: () => tones([440, 440], 0.12, "triangle"),
  final: () => tones([523, 659, 784, 659, 784, 1047], 0.13),
};

function renderMute() {
  const b = $("mute-btn");
  b.textContent = muted ? "🔇 Sound off" : "🔊 Sound on";
  b.setAttribute("aria-pressed", String(muted));
}

/* ---------- API helper ---------- */
async function api(url, body) {
  const res = await fetch(url, body === undefined ? {} : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

/* ---------- Rendering ---------- */
function setScore(id, value) {
  const el = $(id);
  if (el.textContent !== String(value)) {
    el.textContent = value;
    el.classList.add("bump");
    setTimeout(() => el.classList.remove("bump"), 250);
  }
}

function render(s) {
  state = s;
  setScore("score-player", s.player);
  setScore("score-computer", s.computer);
  setScore("score-draws", s.draws);

  $("mode-free").classList.toggle("active", s.mode === "free");
  $("mode-best5").classList.toggle("active", s.mode === "best5");
  $("round-info").textContent = s.mode === "best5"
    ? `Best of 5 · Round ${Math.min(s.rounds + 1, s.match_rounds)} of ${s.match_rounds}`
    : `Free play · Rounds played: ${s.rounds}`;
  if (s.mode === "best5" && s.match_over) $("round-info").textContent = "Best of 5 · Match complete";

  const list = $("history-list");
  list.innerHTML = "";
  [...s.history].reverse().forEach((h) => {
    const li = document.createElement("li");
    li.className = h.result;
    li.innerHTML = `<span>Round ${h.round}: ${EMOJI[h.player]} vs ${EMOJI[h.computer]}</span>` +
                   `<span class="res">${RESULT_LABEL[h.result]}</span>`;
    list.appendChild(li);
  });
  $("history-empty").hidden = s.history.length > 0;
  setChoicesDisabled(busy || s.match_over);
}

function setChoicesDisabled(flag) {
  choiceButtons.forEach((b) => (b.disabled = flag));
}

function showMessage(text, cls = "") {
  const m = $("message");
  m.textContent = text;
  m.className = "message " + cls;
}

function resetHands() {
  ["player-hand", "computer-hand"].forEach((id) => {
    const h = $(id);
    h.className = "hand";
    h.textContent = "❔";
  });
}

function showModal(s) {
  const map = {
    player: ["🏆", "You win the match!", `Final score: You ${s.player} – Computer ${s.computer} (${s.draws} draws).`],
    computer: ["🤖", "Computer wins the match", `Final score: You ${s.player} – Computer ${s.computer} (${s.draws} draws).`],
    draw: ["🤝", "The match is a tie!", `Final score: You ${s.player} – Computer ${s.computer} (${s.draws} draws).`],
  };
  const [emoji, title, text] = map[s.match_winner];
  $("modal-emoji").textContent = emoji;
  $("modal-title").textContent = title;
  $("modal-text").textContent = text;
  $("modal").hidden = false;
  $("again-btn").focus();
}

/* ---------- Game flow ---------- */
async function play(choice) {
  if (busy || (state && state.match_over)) return;
  busy = true;
  setChoicesDisabled(true);
  sounds.click();

  const btn = document.querySelector(`.choice[data-choice="${choice}"]`);
  btn.classList.add("picked");
  const ph = $("player-hand");
  const ch = $("computer-hand");
  ph.className = "hand shake";
  ch.className = "hand shake";
  ph.textContent = "✊";
  ch.textContent = "✊";
  showMessage("Rock… paper… scissors…");

  try {
    const [data] = await Promise.all([
      api("/api/play", { choice }),
      new Promise((r) => setTimeout(r, 650)),
    ]);
    ph.textContent = EMOJI[data.player_choice];
    ch.textContent = EMOJI[data.computer_choice];
    ph.className = "hand reveal";
    ch.className = "hand reveal";
    showMessage(
      `${MESSAGES[data.result]}  (${NAME[data.player_choice]} vs ${NAME[data.computer_choice]})`,
      data.result
    );
    sounds[data.result]();
    busy = false;
    render(data);
    if (data.match_over) {
      setTimeout(() => { sounds.final(); showModal(data); }, 900);
    }
  } catch (err) {
    busy = false;
    resetHands();
    showMessage(err.message, "lose");
    if (state) render(state);
  } finally {
    btn.classList.remove("picked");
  }
}

async function resetGame(mode) {
  try {
    const data = await api("/api/reset", { mode: mode || (state ? state.mode : "free") });
    $("modal").hidden = true;
    busy = false;
    resetHands();
    showMessage("Pick a move to start the round.");
    render(data);
  } catch (err) {
    showMessage(err.message, "lose");
  }
}

/* ---------- Events ---------- */
choiceButtons.forEach((b) => b.addEventListener("click", () => play(b.dataset.choice)));
$("reset-btn").addEventListener("click", () => resetGame());
$("again-btn").addEventListener("click", () => resetGame());
document.querySelectorAll("[data-mode]").forEach((b) =>
  b.addEventListener("click", () => {
    if (state && b.dataset.mode !== state.mode) resetGame(b.dataset.mode);
  })
);
$("mute-btn").addEventListener("click", () => {
  muted = !muted;
  try { localStorage.setItem("rps-muted", muted ? "1" : "0"); } catch (e) {}
  renderMute();
  sounds.click();
});

/* ---------- Init ---------- */
renderMute();
api("/api/state")
  .then((s) => {
    render(s);
    if (s.match_over) showModal(s);
  })
  .catch(() => showMessage("Could not reach the server. Is Flask running?", "lose"));
  /* ---------- History popup (phones and tablets) ---------- */
$("history-btn").addEventListener("click", () => $("history-panel").classList.add("open"));
$("history-close").addEventListener("click", () => $("history-panel").classList.remove("open"));