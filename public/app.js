(() => {
  const socket = io();
  const $ = (id) => document.getElementById(id);
  const lobby = $("lobby"), game = $("game");
  const nameInput = $("nameInput"), roomInput = $("roomInput"), gameTypeInput = $("gameTypeInput");
  const createBtn = $("createBtn"), joinBtn = $("joinBtn");
  const lobbyError = $("lobbyError"), gameError = $("gameError");
  const boardEl = $("board"), turnInfo = $("turnInfo"), roomBadge = $("roomBadge");
  const shareInfo = $("shareInfo"), copyLinkBtn = $("copyLinkBtn"), leaveBtn = $("leaveBtn");
  const overlay = $("overlay"), overlayTitle = $("overlayTitle"), overlayBody = $("overlayBody"), overlayClose = $("overlayClose");
  const memoryOptions = $("memoryOptions"), imageInput = $("imageInput"), imagePreview = $("imagePreview"), clearImagesBtn = $("clearImagesBtn");

  const STORAGE_KEY = "arcade-v1";
  const GAME_LABELS = { memory: "Memory Match", tictactoe: "Tic Tac Toe", connect4: "Connect 4", rps: "Rock Paper Scissors" };
  const SCORE_LABELS = { memory: "pairs", tictactoe: "wins", connect4: "wins", rps: "pts" };

  const state = { playerId: null, name: "", roomId: null, playerIndex: null, room: null, pending: false, customImages: [] };

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
  const uid = () => crypto.randomUUID ? crypto.randomUUID() : "p_" + Math.random().toString(36).slice(2) + Date.now().toString(36);

  function load() {
    try {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (!data) return;
      if (data.playerId) state.playerId = data.playerId;
      if (data.name) state.name = data.name;
      if (data.roomId) state.roomId = data.roomId;
      if (typeof data.playerIndex === "number") state.playerIndex = data.playerIndex;
    } catch {}
  }
  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ playerId: state.playerId, name: state.name, roomId: state.roomId, playerIndex: state.playerIndex }));
  }
  function ensureIdentity() { if (!state.playerId) state.playerId = uid(); const n = nameInput.value.trim(); if (n) state.name = n; save(); }
  function setLobbyError(msg = "") { lobbyError.textContent = msg; }
  function setGameError(msg = "") { gameError.textContent = msg; }
  function roomLink(id) { return `${window.location.origin}/?room=${encodeURIComponent(id)}`; }
  function currentPlayer() { return state.room && state.playerIndex != null ? state.room.players[state.playerIndex] : null; }

  function showLobby() {
    lobby.classList.remove("hidden"); game.classList.add("hidden"); roomBadge.classList.add("hidden"); overlay.classList.add("hidden");
    state.room = null; state.roomId = null; state.playerIndex = null; save();
  }
  function showGame() { lobby.classList.add("hidden"); game.classList.remove("hidden"); }

  function isMyTurn() {
    const r = state.room;
    if (!r || r.status !== "playing") return false;
    if (r.gameType === "rps") return !r.state.myPick;
    if (r.gameType === "memory") return r.turn === state.playerIndex && !r.state.lock;
    return r.turn === state.playerIndex;
  }

  // ---------- image upload ----------
  async function fileToDataUrl(file) {
    const data = await new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
      img.src = url;
    });
    const max = 256;
    let { width: w, height: h } = data;
    if (w > h && w > max) { h = Math.round(h * max / w); w = max; }
    else if (h > max) { w = Math.round(w * max / h); h = max; }
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(data, 0, 0, w, h);
    let out = canvas.toDataURL("image/jpeg", 0.72);
    if (out.length > 180000) out = canvas.toDataURL("image/jpeg", 0.5);
    return out;
  }

  function renderImagePreview() {
    imagePreview.innerHTML = state.customImages.map((src, i) => `<img src="${src}" alt="Custom image ${i+1}">`).join("");
  }

  imageInput.addEventListener("change", async () => {
    const files = Array.from(imageInput.files || []).slice(0, 8);
    if (!files.length) return;
    setLobbyError("");
    try {
      const imgs = [];
      for (const f of files.slice(0, 8)) {
        if (!f.type.startsWith("image/")) continue;
        imgs.push(await fileToDataUrl(f));
      }
      state.customImages = imgs.slice(0, 8);
      renderImagePreview();
      if (state.customImages.length === 1) setLobbyError("Add at least 2 images for custom pairs, or clear to use emojis.");
    } catch {
      setLobbyError("Failed to process images.");
    }
  });
  clearImagesBtn.addEventListener("click", () => { state.customImages = []; imageInput.value = ""; renderImagePreview(); setLobbyError(""); });
  gameTypeInput.addEventListener("change", () => { memoryOptions.classList.toggle("hidden", gameTypeInput.value !== "memory"); });
  memoryOptions.classList.toggle("hidden", gameTypeInput.value !== "memory");

  // ---------- rendering ----------
  function render() {
    const r = state.room; if (!r) return;
    showGame();
    roomBadge.textContent = `${GAME_LABELS[r.gameType] || r.gameType} · ${r.id}`;
    roomBadge.classList.remove("hidden");

    const p0 = r.players[0], p1 = r.players[1];
    $("p0Name").textContent = p0 ? p0.name : "Player 1";
    $("p1Name").textContent = p1 ? p1.name : "Waiting...";
    $("p0Score").textContent = p0 ? p0.score : 0;
    $("p1Score").textContent = p1 ? p1.score : 0;
    const sl = SCORE_LABELS[r.gameType] || "pts";
    $("p0ScoreLabel").textContent = sl; $("p1ScoreLabel").textContent = sl;
    if (r.gameType === "rps") {
      const myIdx = state.playerIndex;
      const myNeedsPick = r.status === "playing" && !r.state.myPick;
      const oppNeedsPick = r.status === "playing" && !r.state.opponentPicked;
      $("player0").classList.toggle("active", myIdx === 0 ? myNeedsPick : oppNeedsPick);
      $("player1").classList.toggle("active", myIdx === 1 ? myNeedsPick : oppNeedsPick);
    } else {
      $("player0").classList.toggle("active", r.status === "playing" && r.turn === 0);
      $("player1").classList.toggle("active", r.status === "playing" && r.turn === 1);
    }
    $("player0").classList.toggle("me", state.playerIndex === 0);
    $("player1").classList.toggle("me", state.playerIndex === 1);

    renderTurnInfo(r);
    shareInfo.innerHTML = `Room <strong>${esc(r.id)}</strong> · <span style="opacity:.8">${esc(roomLink(r.id))}</span>`;

    if (r.gameType === "memory") renderMemory(r);
    else if (r.gameType === "tictactoe") renderTTT(r);
    else if (r.gameType === "connect4") renderC4(r);
    else if (r.gameType === "rps") renderRPS(r);

    if (r.status === "finished" && r.winner) showOverlay(r);
  }

  function renderTurnInfo(r) {
    turnInfo.classList.remove("your-turn");
    if (r.status === "waiting") { turnInfo.textContent = "Waiting for another player to join..."; return; }
    if (r.status === "finished") { turnInfo.textContent = "Game over!"; return; }
    if (r.gameType === "rps") {
      if (r.state.myPick) { turnInfo.textContent = "Waiting for opponent's pick..."; }
      else { turnInfo.textContent = "Pick your move!"; turnInfo.classList.add("your-turn"); }
      return;
    }
    if (isMyTurn()) { turnInfo.textContent = "Your turn"; turnInfo.classList.add("your-turn"); }
    else { const n = r.players[r.turn]?.name || "Opponent"; turnInfo.textContent = r.state?.lock ? "Checking..." : `${n}'s turn`; }
  }

  function renderMemory(r) {
    const myTurn = isMyTurn();
    boardEl.innerHTML = `<div class="memory-grid">${r.state.cards.map((card) => {
      const face = card.face;
      const flipped = !!face;
      const faceHtml = face ? (String(face).startsWith("data:image") ? `<img src="${face}" alt="card">` : esc(face)) : "";
      const disabled = !myTurn || card.matched || flipped || r.state.lock;
      return `<button class="card ${card.matched ? "matched" : ""} ${flipped ? "flipped" : ""}" data-i="${card.index}" ${disabled ? "disabled" : ""}>
        <div class="card-inner"><div class="card-back"></div><div class="card-face">${faceHtml}</div></div></button>`;
    }).join("")}</div>`;
    boardEl.querySelectorAll(".card:not(:disabled)").forEach((btn) => btn.addEventListener("click", () => sendAction({ type: "flip", index: Number(btn.dataset.i) })));
  }

  function renderTTT(r) {
    const myTurn = isMyTurn();
    const line = r.state.line || [];
    boardEl.innerHTML = `<div class="ttt-grid">${r.state.board.map((v, i) => {
      const cls = v === "X" ? "x" : v === "O" ? "o" : "";
      const win = line.includes(i) ? "win" : "";
      return `<button class="cell ${cls} ${win}" data-i="${i}" ${(!myTurn || v || r.status !== "playing") ? "disabled" : ""}>${v ? esc(v) : ""}</button>`;
    }).join("")}</div>`;
    boardEl.querySelectorAll(".cell:not(:disabled)").forEach((btn) => btn.addEventListener("click", () => sendAction({ type: "place", index: Number(btn.dataset.i) })));
  }

  function renderC4(r) {
    const myTurn = isMyTurn();
    const line = r.state.line || [];
    const colBtns = Array.from({length:7}, (_, c) => `<button class="btn small c4-colbtn" data-c="${c}" ${(!myTurn || r.status !== "playing") ? "disabled" : ""}>↓</button>`).join("");
    const cells = [];
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 7; col++) {
        const i = row * 7 + col;
        const v = r.state.board[i];
        cells.push(`<button class="c4-cell ${line.includes(i) ? "win" : ""}" data-c="${col}" ${(!myTurn || r.status !== "playing") ? "disabled" : ""}><div class="c4-disc ${v || ""}"></div></button>`);
      }
    }
    boardEl.innerHTML = `<div class="c4-wrap"><div class="c4-cols">${colBtns}</div><div class="c4-grid">${cells.join("")}</div></div>`;
    boardEl.querySelectorAll("[data-c]:not(:disabled)").forEach((el) => el.addEventListener("click", () => sendAction({ type: "drop", col: Number(el.dataset.c) })));
  }

  function renderRPS(r) {
    const s = r.state;
    const myPick = s.myPick;
    const done = r.status === "finished";
    const choices = [
      { id: "rock", icon: "🪨", label: "Rock" },
      { id: "paper", icon: "📄", label: "Paper" },
      { id: "scissors", icon: "✂️", label: "Scissors" },
    ];
    let resultHtml = "";
    if (s.lastResult) {
      const lr = s.lastResult;
      const myIdx = state.playerIndex;
      const oppIdx = myIdx === 0 ? 1 : 0;
      const myC = lr.picks[myIdx], oppC = lr.picks[oppIdx];
      const win = lr.winner === myIdx ? "You won the round!" : lr.winner === oppIdx ? "Opponent won the round." : "Round tie.";
      resultHtml = `<div class="rps-result">Round ${lr.round}: you played <strong>${esc(myC)}</strong>, opponent played <strong>${esc(oppC)}</strong>. ${esc(win)}</div>`;
    }
    boardEl.innerHTML = `<div class="rps-wrap">
      <div class="muted small" style="margin:0 0 8px">First to ${s.target} wins · Round ${s.round}</div>
      <div class="rps-choices">${choices.map((c) => `<button class="rps-choice ${myPick===c.id?"selected":""}" data-choice="${c.id}" ${(myPick||done)?"disabled":""}><span class="icon">${c.icon}</span>${c.label}</button>`).join("")}</div>
      <div class="rps-status">${myPick ? "You picked. Waiting for opponent..." : (done ? "Game finished." : "Choose rock, paper, or scissors.")}</div>
      ${resultHtml}
    </div>`;
    boardEl.querySelectorAll(".rps-choice:not(:disabled)").forEach((btn) => btn.addEventListener("click", () => sendAction({ type: "pick", choice: btn.dataset.choice })));
  }

  function showOverlay(r) {
    const w = r.winner; if (!w) return;
    const me = currentPlayer();
    if (w.type === "win") {
      overlayTitle.textContent = w.name === me?.name ? "You win!" : `${w.name} wins!`;
      overlayBody.textContent = r.gameType === "memory" ? `${w.name} found ${w.score} pairs.` : `${w.name} won the game.`;
    } else if (w.type === "tie") {
      overlayTitle.textContent = "It's a tie!";
      overlayBody.textContent = (w.names || []).join(" and ") + " tied.";
    } else {
      overlayTitle.textContent = "Game over"; overlayBody.textContent = "";
    }
    overlay.classList.remove("hidden");
  }

  // ---------- actions ----------
  function sendAction(action) {
    if (!state.room || state.pending) return;
    setGameError("");
    state.pending = true;
    socket.emit("action", { roomId: state.room.id, action }, (res) => {
      state.pending = false;
      if (res?.error) setGameError(res.error);
    });
  }

  function createRoom() {
    ensureIdentity();
    const name = nameInput.value.trim();
    if (!name) return setLobbyError("Enter your name.");
    const gameType = gameTypeInput.value || "memory";
    const config = {};
    if (gameType === "memory" && state.customImages.length >= 2) config.customImages = state.customImages.slice(0, 8);
    setLobbyError(""); createBtn.disabled = true;
    socket.emit("create_room", { name, playerId: state.playerId, gameType, config }, (res) => {
      createBtn.disabled = false;
      if (res?.error) return setLobbyError(res.error);
      state.roomId = res.room.id; state.playerIndex = res.room.yourPlayerIndex ?? res.playerIndex;
      state.room = res.room; state.name = name; save(); setGameError(""); render();
      history.replaceState(null, "", `/?room=${encodeURIComponent(res.room.id)}`);
    });
  }

  function joinRoom(roomId, quiet = false) {
    ensureIdentity();
    const name = nameInput.value.trim() || state.name;
    if (!name) { if (!quiet) setLobbyError("Enter your name."); return; }
    if (!roomId) { if (!quiet) setLobbyError("Enter a room code."); return; }
    if (!quiet) setLobbyError("");
    joinBtn.disabled = true;
    socket.emit("join_room", { roomId: roomId.trim().toUpperCase(), name, playerId: state.playerId }, (res) => {
      joinBtn.disabled = false;
      if (res?.error) { if (!quiet) setLobbyError(res.error); if (quiet) { state.roomId = null; state.playerIndex = null; save(); } return; }
      state.roomId = res.room.id; state.playerIndex = res.room.yourPlayerIndex ?? res.playerIndex;
      state.room = res.room; state.name = name; nameInput.value = name; save(); setGameError(""); render();
      history.replaceState(null, "", `/?room=${encodeURIComponent(res.room.id)}`);
    });
  }

  function leaveRoom() {
    state.roomId = null; state.playerIndex = null; state.room = null; save();
    history.replaceState(null, "", "/"); showLobby();
  }

  createBtn.addEventListener("click", createRoom);
  joinBtn.addEventListener("click", () => joinRoom(roomInput.value));
  leaveBtn.addEventListener("click", leaveRoom);
  overlayClose.addEventListener("click", () => { overlay.classList.add("hidden"); leaveRoom(); });
  copyLinkBtn.addEventListener("click", async () => {
    if (!state.room) return;
    const link = roomLink(state.room.id);
    try { await navigator.clipboard.writeText(link); copyLinkBtn.textContent = "Copied!"; setTimeout(() => (copyLinkBtn.textContent = "Copy invite link"), 1400); }
    catch { shareInfo.innerHTML = `Copy: <strong>${esc(link)}</strong>`; }
  });
  nameInput.addEventListener("input", () => { state.name = nameInput.value.trim(); save(); });

  socket.on("room_state", (room) => {
    if (!room) return;
    if (state.roomId && room.id !== state.roomId) return;
    if (typeof room.yourPlayerIndex === "number") state.playerIndex = room.yourPlayerIndex;
    state.room = room; state.roomId = room.id; save(); render();
  });

  load();
  if (state.name) nameInput.value = state.name;
  const params = new URLSearchParams(window.location.search);
  const roomParam = (params.get("room") || "").trim().toUpperCase();
  if (roomParam) roomInput.value = roomParam;

  let hasConnectedOnce = false;
  socket.on("connect", () => {
    const wasReconnect = hasConnectedOnce; hasConnectedOnce = true;
    const targetRoom = roomParam || state.roomId;
    if (targetRoom && state.name && state.playerId) joinRoom(targetRoom, true);
    else if (wasReconnect && state.roomId && state.name && state.playerId) joinRoom(state.roomId, true);
  });
})();
