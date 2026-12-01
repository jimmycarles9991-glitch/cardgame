(() => {
  const socket = io();

  const $ = (id) => document.getElementById(id);
  const lobby = $("lobby");
  const game = $("game");
  const nameInput = $("nameInput");
  const roomInput = $("roomInput");
  const createBtn = $("createBtn");
  const joinBtn = $("joinBtn");
  const lobbyError = $("lobbyError");
  const gameError = $("gameError");
  const boardEl = $("board");
  const turnInfo = $("turnInfo");
  const roomBadge = $("roomBadge");
  const shareInfo = $("shareInfo");
  const copyLinkBtn = $("copyLinkBtn");
  const leaveBtn = $("leaveBtn");
  const overlay = $("overlay");
  const overlayTitle = $("overlayTitle");
  const overlayBody = $("overlayBody");
  const overlayClose = $("overlayClose");

  const STORAGE_KEY = "memory-match-v1";
  const state = {
    playerId: null,
    name: "",
    roomId: null,
    playerIndex: null,
    room: null,
    pending: false,
  };

  function uid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return "p_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (data.playerId) state.playerId = data.playerId;
      if (data.name) state.name = data.name;
      if (data.roomId) state.roomId = data.roomId;
      if (typeof data.playerIndex === "number") state.playerIndex = data.playerIndex;
    } catch {}
  }

  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      playerId: state.playerId,
      name: state.name,
      roomId: state.roomId,
      playerIndex: state.playerIndex,
    }));
  }

  function ensureIdentity() {
    if (!state.playerId) state.playerId = uid();
    const name = nameInput.value.trim();
    if (name) state.name = name;
    save();
  }

  function setLobbyError(msg = "") { lobbyError.textContent = msg; }
  function setGameError(msg = "") { gameError.textContent = msg; }

  function showLobby() {
    lobby.classList.remove("hidden");
    game.classList.add("hidden");
    roomBadge.classList.add("hidden");
    overlay.classList.add("hidden");
    state.room = null;
    state.roomId = null;
    state.playerIndex = null;
    save();
  }

  function showGame() {
    lobby.classList.add("hidden");
    game.classList.remove("hidden");
  }

  function roomLink(roomId) {
    return `${window.location.origin}/?room=${encodeURIComponent(roomId)}`;
  }

  function currentPlayer() {
    if (!state.room || state.playerIndex == null) return null;
    return state.room.players[state.playerIndex] || null;
  }

  function isMyTurn() {
    const r = state.room;
    return !!r && r.status === "playing" && r.turn === state.playerIndex && !r.lock;
  }

  function render() {
    const r = state.room;
    if (!r) return;
    showGame();
    roomBadge.textContent = `Room ${r.id}`;
    roomBadge.classList.remove("hidden");

    const p0 = r.players[0];
    const p1 = r.players[1];
    $("p0Name").textContent = p0 ? p0.name : "Player 1";
    $("p1Name").textContent = p1 ? p1.name : "Waiting...";
    $("p0Score").textContent = p0 ? p0.score : 0;
    $("p1Score").textContent = p1 ? p1.score : 0;

    $("player0").classList.toggle("active", r.status === "playing" && r.turn === 0);
    $("player1").classList.toggle("active", r.status === "playing" && r.turn === 1);
    $("player0").classList.toggle("me", state.playerIndex === 0);
    $("player1").classList.toggle("me", state.playerIndex === 1);

    if (r.status === "waiting") {
      turnInfo.textContent = "Waiting for another player to join...";
      turnInfo.classList.remove("your-turn");
    } else if (r.status === "finished") {
      turnInfo.textContent = "Game over!";
      turnInfo.classList.remove("your-turn");
    } else if (isMyTurn()) {
      turnInfo.textContent = "Your turn - pick two cards";
      turnInfo.classList.add("your-turn");
    } else {
      const turnName = r.players[r.turn]?.name || "Opponent";
      turnInfo.textContent = r.lock ? "Checking..." : `${turnName}'s turn`;
      turnInfo.classList.remove("your-turn");
    }

    const link = roomLink(r.id);
    shareInfo.innerHTML = `Room <strong>${r.id}</strong> · <span style="opacity:.8">${link}</span>`;

    renderBoard(r);

    if (r.status === "finished" && r.winner) {
      showOverlay(r);
    }
  }

  function renderBoard(r) {
    const myTurn = isMyTurn();
    boardEl.innerHTML = "";
    r.cards.forEach((card) => {
      const btn = document.createElement("button");
      btn.className = "card" + (card.matched ? " matched" : "") + (card.emoji ? " flipped" : "");
      btn.type = "button";
      btn.disabled = !myTurn || card.matched || !!card.emoji || r.lock;
      btn.setAttribute("aria-label", card.emoji ? `Card ${card.emoji}` : `Hidden card ${card.index + 1}`);
      btn.innerHTML = `
        <div class="card-inner">
          <div class="card-back"></div>
          <div class="card-face">${card.emoji || ""}</div>
        </div>
      `;
      btn.addEventListener("click", () => onFlip(card.index));
      boardEl.appendChild(btn);
    });
  }

  function showOverlay(r) {
    const w = r.winner;
    if (!w) return;
    if (w.type === "win") {
      overlayTitle.textContent = w.name === currentPlayer()?.name ? "You win!" : `${w.name} wins!`;
      overlayBody.textContent = `${w.name} found ${w.score} pairs.`;
    } else if (w.type === "tie") {
      overlayTitle.textContent = "It's a tie!";
      overlayBody.textContent = `${w.names.join(" and ")} both found ${w.score} pairs.`;
    } else {
      overlayTitle.textContent = "Game over";
      overlayBody.textContent = "";
    }
    overlay.classList.remove("hidden");
  }

  function onFlip(cardIndex) {
    if (!state.room || !isMyTurn() || state.pending) return;
    setGameError("");
    state.pending = true;
    socket.emit("flip", { roomId: state.room.id, cardIndex }, (res) => {
      state.pending = false;
      if (res?.error) setGameError(res.error);
    });
  }

  function createRoom() {
    ensureIdentity();
    const name = nameInput.value.trim();
    if (!name) return setLobbyError("Enter your name.");
    setLobbyError("");
    createBtn.disabled = true;
    socket.emit("create_room", { name, playerId: state.playerId }, (res) => {
      createBtn.disabled = false;
      if (res?.error) return setLobbyError(res.error);
      state.roomId = res.room.id;
      state.playerIndex = res.playerIndex;
      state.room = res.room;
      state.name = name;
      save();
      setGameError("");
      render();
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
      if (res?.error) {
        if (!quiet) setLobbyError(res.error);
        // If auto-rejoin fails, clear stale room
        if (quiet) { state.roomId = null; state.playerIndex = null; save(); }
        return;
      }
      state.roomId = res.room.id;
      state.playerIndex = res.playerIndex;
      state.room = res.room;
      state.name = name;
      nameInput.value = name;
      save();
      setGameError("");
      render();
      history.replaceState(null, "", `/?room=${encodeURIComponent(res.room.id)}`);
    });
  }

  function leaveRoom() {
    state.roomId = null;
    state.playerIndex = null;
    state.room = null;
    save();
    history.replaceState(null, "", "/");
    showLobby();
  }

  // events
  createBtn.addEventListener("click", createRoom);
  joinBtn.addEventListener("click", () => joinRoom(roomInput.value));
  leaveBtn.addEventListener("click", leaveRoom);
  overlayClose.addEventListener("click", () => { overlay.classList.add("hidden"); leaveRoom(); });
  copyLinkBtn.addEventListener("click", async () => {
    if (!state.room) return;
    const link = roomLink(state.room.id);
    try {
      await navigator.clipboard.writeText(link);
      copyLinkBtn.textContent = "Copied!";
      setTimeout(() => (copyLinkBtn.textContent = "Copy invite link"), 1400);
    } catch {
      shareInfo.innerHTML = `Copy: <strong>${link}</strong>`;
    }
  });
  nameInput.addEventListener("input", () => { state.name = nameInput.value.trim(); save(); });

  socket.on("room_state", (room) => {
    if (!room) return;
    // Only accept updates for the room we're in, or if we don't have one yet
    if (state.roomId && room.id !== state.roomId) return;
    state.room = room;
    state.roomId = room.id;
    save();
    render();
  });

  // init
  load();
  if (state.name) nameInput.value = state.name;

  const params = new URLSearchParams(window.location.search);
  const roomParam = (params.get("room") || "").trim().toUpperCase();
  if (roomParam) {
    roomInput.value = roomParam;
  }

  let hasConnectedOnce = false;
  socket.on("connect", () => {
    const wasReconnect = hasConnectedOnce;
    hasConnectedOnce = true;
    const targetRoom = roomParam || state.roomId;
    if (targetRoom && state.name && state.playerId) {
      // Auto-join on first load and rejoin on reconnect
      joinRoom(targetRoom, true);
    } else if (wasReconnect && state.roomId && state.name && state.playerId) {
      joinRoom(state.roomId, true);
    }
  });
})();
