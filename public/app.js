(() => {
  const socket = io();
  const $ = (id) => document.getElementById(id);

  // ── screens ──────────────────────────────────────────────
  const lobbyScreen = $("lobby");
  const roomScreen  = $("room");

  // lobby
  const nameInput   = $("nameInput");
  const roomInput   = $("roomInput");
  const createBtn   = $("createBtn");
  const joinBtn     = $("joinBtn");
  const lobbyError  = $("lobbyError");

  // room header
  const roomCodeDisplay = $("roomCodeDisplay");
  const bigCode         = $("bigCode");
  const copyCodeBtn     = $("copyCodeBtn");
  const copyLinkBtn     = $("copyLinkBtn");
  const leaveBtn        = $("leaveBtn");
  const pChip0 = $("pChip0"), pChip1 = $("pChip1");
  const pName0 = $("pName0"), pName1 = $("pName1");
  const pScore0 = $("pScore0"), pScore1 = $("pScore1");

  // panels
  const waitingPanel  = $("waitingPanel");
  const votePanel     = $("votePanel");
  const votePanelTitle = $("votePanelTitle");
  const votePanelSub  = $("votePanelSub");
  const gameGrid      = $("gameGrid");
  const voteStatus    = $("voteStatus");
  const confirmVoteBtn = $("confirmVoteBtn");
  const memoryOpts    = $("memoryOpts");
  const imageInput    = $("imageInput");
  const imagePreview  = $("imagePreview");
  const clearImagesBtn = $("clearImagesBtn");
  const gamePanel     = $("gamePanel");
  const turnBanner    = $("turnBanner");
  const boardEl       = $("board");
  const gameError     = $("gameError");
  const gameOverPanel = $("gameOverPanel");
  const goEmoji       = $("goEmoji");
  const goTitle       = $("goTitle");
  const goBody        = $("goBody");
  const goScores      = $("goScores");
  const playAgainBtn  = $("playAgainBtn");

  // ── state ────────────────────────────────────────────────
  const STORAGE_KEY = "arcade-v2";
  const GAMES = [
    { id: "memory",   name: "Memory",    icon: "🃏" },
    { id: "tictactoe",name: "Tic-Tac-Toe", icon: "⭕" },
    { id: "connect4", name: "Connect 4", icon: "🔴" },
    { id: "rps",      name: "Rock Paper Scissors", icon: "✂️" },
    { id: "jenga",    name: "Jenga", icon: "🧱" },
  ];

  const st = {
    playerId: null,
    name: "",
    roomId: null,
    playerIndex: null,
    room: null,
    pending: false,
    myVote: null,
    customImages: [],
  };

  // ── persist ───────────────────────────────────────────────
  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (!d) return;
      if (d.playerId) st.playerId = d.playerId;
      if (d.name)     st.name     = d.name;
      if (d.roomId)   st.roomId   = d.roomId;
      if (typeof d.playerIndex === "number") st.playerIndex = d.playerIndex;
    } catch {}
  }
  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        playerId: st.playerId, name: st.name,
        roomId: st.roomId, playerIndex: st.playerIndex,
      }));
    } catch {}
  }
  function ensureId() {
    if (!st.playerId) st.playerId = typeof crypto.randomUUID === "function"
      ? crypto.randomUUID() : "p_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
    const n = nameInput.value.trim();
    if (n) st.name = n;
    save();
  }

  // ── errors ────────────────────────────────────────────────
  const setLobbyErr = (m = "") => lobbyError.textContent = m;
  const setGameErr  = (m = "") => gameError.textContent  = m;

  // ── images ────────────────────────────────────────────────
  async function fileToDataUrl(file) {
    const img = await new Promise((res, rej) => {
      const o = URL.createObjectURL(file);
      const i = new Image();
      i.onload = () => { URL.revokeObjectURL(o); res(i); };
      i.onerror = e => { URL.revokeObjectURL(o); rej(e); };
      i.src = o;
    });
    const max = 256;
    let { width: w, height: h } = img;
    if (w > h && w > max) { h = Math.round(h * max / w); w = max; }
    else if (h > max)     { w = Math.round(w * max / h); h = max; }
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    c.getContext("2d").drawImage(img, 0, 0, w, h);
    let out = c.toDataURL("image/jpeg", 0.72);
    if (out.length > 180000) out = c.toDataURL("image/jpeg", 0.5);
    return out;
  }
  function renderImagePreview() {
    imagePreview.innerHTML = st.customImages
      .map((s, i) => `<img src="${s}" alt="img${i+1}">`)
      .join("");
  }
  imageInput.addEventListener("change", async () => {
    const files = Array.from(imageInput.files || []).slice(0, 8);
    if (!files.length) return;
    setLobbyErr("");
    try {
      const imgs = [];
      for (const f of files) if (f.type.startsWith("image/")) imgs.push(await fileToDataUrl(f));
      st.customImages = imgs.slice(0, 8);
      renderImagePreview();
      if (st.customImages.length === 1) setLobbyErr("Add at least 2 images, or clear to use emojis.");
    } catch { setLobbyErr("Failed to process images."); }
  });
  clearImagesBtn.addEventListener("click", () => {
    st.customImages = []; imageInput.value = ""; renderImagePreview();
  });

  // ── room link ─────────────────────────────────────────────
  function roomLink(id) { return `${location.origin}/?room=${encodeURIComponent(id)}`; }
  async function copyLink() {
    if (!st.roomId) return;
    try {
      await navigator.clipboard.writeText(roomLink(st.roomId));
      copyCodeBtn.title = "Copied!";
      setTimeout(() => copyCodeBtn.title = "Copy invite link", 1400);
    } catch {}
  }

  // ── panels ────────────────────────────────────────────────
  function hideAllPanels() {
    waitingPanel.classList.add("hidden");
    votePanel.classList.add("hidden");
    gamePanel.classList.add("hidden");
    gameOverPanel.classList.add("hidden");
  }
  function showPanel(el) {
    hideAllPanels();
    el.classList.remove("hidden");
  }

  // ── show screens ─────────────────────────────────────────
  function showLobby() {
    lobbyScreen.classList.remove("hidden");
    roomScreen.classList.add("hidden");
    setLobbyErr("");
  }
  function showRoom() {
    lobbyScreen.classList.add("hidden");
    roomScreen.classList.remove("hidden");
  }

  // ── header update ─────────────────────────────────────────
  function updateHeader(r) {
    const id = r?.id || st.roomId || "—";
    roomCodeDisplay.textContent = id;
    bigCode.textContent = id;

    const p0 = r?.players?.[0], p1 = r?.players?.[1];
    pName0.textContent  = p0 ? p0.name : "—";
    pName1.textContent  = p1 ? p1.name : "Waiting…";
    pScore0.textContent = p0 ? p0.score : 0;
    pScore1.textContent = p1 ? p1.score : 0;

    pChip0.classList.toggle("active", r?.status === "playing" && r?.turn === 0);
    pChip1.classList.toggle("active", r?.status === "playing" && r?.turn === 1);
    pChip0.classList.toggle("me", st.playerIndex === 0);
    pChip1.classList.toggle("me", st.playerIndex === 1);
  }

  // ── render room state ─────────────────────────────────────
  // When a game ends, the server flips status to "finished" in the very same
  // update that carries the winning move (the mark that completed the line,
  // the pair that got matched, the final RPS reveal, etc). If we jump straight
  // to the game-over panel we never actually show that last move happening —
  // it looks like the board "ate" it. So: on a fresh win, render the final
  // board first (with the winning line / mark / reveal visible) and only
  // then swap to the game-over panel a beat later.
  function render(prevStatus, prevRoomId) {
    const r = st.room;
    showRoom();
    updateHeader(r);
    if (!r) { showPanel(waitingPanel); return; }

    if (r.status === "waiting") { showPanel(waitingPanel); return; }

    if (r.status === "voting") { clearTimeout(st.finishTimer); renderVotePanel(r); return; }

    if (r.status === "finished") {
      const freshFinish = prevStatus === "playing" && prevRoomId === r.id;
      if (freshFinish) {
        renderGame(r); // show the final move for a moment before the overlay
        clearTimeout(st.finishTimer);
        st.finishTimer = setTimeout(() => {
          if (st.room && st.room.id === r.id && st.room.status === "finished") renderGameOver(st.room);
        }, 1400);
      } else {
        clearTimeout(st.finishTimer);
        renderGameOver(r);
      }
      return;
    }

    if (r.status === "playing") { clearTimeout(st.finishTimer); renderGame(r); return; }
  }

  // ── vote panel ────────────────────────────────────────────
  function renderVotePanel(r) {
    showPanel(votePanel);
    const isFirst = !r.lastGame;
    votePanelTitle.textContent = isFirst ? "Pick a game" : "Vote for next game";
    votePanelSub.textContent   = "Both players vote — highest votes wins.";

    const votes = r.votes || {};  // { gameId: [playerIndex, ...] }
    const myVote = st.myVote;

    gameGrid.innerHTML = GAMES.map(g => {
      const voters = votes[g.id] || [];
      const iVoted = voters.includes(st.playerIndex);
      const oppVoted = voters.includes(st.playerIndex === 0 ? 1 : 0);
      let dotHtml = "";
      if (voters.length) dotHtml = `<span class="game-tile-votes">${voters.length}✓</span>`;
      return `<button class="game-tile ${iVoted ? "voted" : ""} ${oppVoted && !iVoted ? "voted-opp" : ""}" data-game="${g.id}">
        ${dotHtml}
        <span class="game-tile-icon">${g.icon}</span>
        <span class="game-tile-name">${g.name}</span>
      </button>`;
    }).join("");

    gameGrid.querySelectorAll(".game-tile").forEach(btn => {
      btn.addEventListener("click", () => castVote(btn.dataset.game));
    });

    // memory opts if memory voted
    const memVoted = (votes["memory"] || []).includes(st.playerIndex);
    memoryOpts.classList.toggle("hidden", !memVoted);

    // show confirm button for host (playerIndex 0) once both voted
    const totalVotes = Object.values(votes).flat().length;
    if (totalVotes >= 2 && st.playerIndex === 0) {
      confirmVoteBtn.style.display = "";
    } else {
      confirmVoteBtn.style.display = "none";
    }

    // status text
    const myVoteEntry = Object.entries(votes).find(([,ps]) => ps.includes(st.playerIndex));
    const oppVoteEntry = Object.entries(votes).find(([,ps]) => ps.includes(st.playerIndex === 0 ? 1 : 0));
    const p1 = r.players[st.playerIndex];
    const p2 = r.players[st.playerIndex === 0 ? 1 : 0];
    let statusMsg = "";
    if (myVoteEntry && oppVoteEntry) {
      statusMsg = "Both voted!";
    } else if (myVoteEntry) {
      statusMsg = `Waiting for ${p2?.name || "opponent"}…`;
    } else if (oppVoteEntry) {
      const voted = GAMES.find(g => g.id === oppVoteEntry[0]);
      statusMsg = `${p2?.name || "Opponent"} voted for ${voted?.name || oppVoteEntry[0]}`;
    }
    voteStatus.textContent = statusMsg;
  }

  function castVote(gameId) {
    if (!st.room || st.room.status !== "voting") return;
    st.myVote = gameId;
    socket.emit("vote_game", { roomId: st.room.id, gameId }, (res) => {
      if (res?.error) console.warn(res.error);
    });
  }

  confirmVoteBtn.addEventListener("click", () => {
    if (!st.room) return;
    socket.emit("start_voted_game", { roomId: st.room.id }, (res) => {
      if (res?.error) console.warn(res.error);
    });
  });

  // ── game render ───────────────────────────────────────────
  function isMyTurn() {
    const r = st.room;
    if (!r || r.status !== "playing") return false;
    if (r.gameType === "rps") return !r.state.myPick;
    if (r.gameType === "memory") return r.turn === st.playerIndex && !r.state.lock;
    if (r.gameType === "jenga") return r.turn === st.playerIndex && !r.state.lock;
    return r.turn === st.playerIndex;
  }

  function winnerBannerText(r) {
    const w = r.winner;
    if (!w) return "Game over";
    if (w.type === "win") {
      const me = r.players?.[st.playerIndex];
      return w.name === me?.name ? "🏆 You win!" : `😔 ${w.name} wins!`;
    }
    if (w.type === "tie") return "🤝 It's a tie!";
    return "Game over";
  }

  function renderGame(r) {
    showPanel(gamePanel);
    setGameErr("");

    // turn banner
    if (r.status === "finished") {
      turnBanner.textContent = winnerBannerText(r);
      turnBanner.className = "turn-banner finished";
    } else if (r.status !== "playing") {
      turnBanner.textContent = "";
      turnBanner.className = "turn-banner";
    } else if (r.gameType === "rps") {
      if (r.state.myPick) {
        turnBanner.textContent = "Waiting for opponent's pick…";
        turnBanner.className = "turn-banner";
      } else {
        turnBanner.textContent = "Pick your move!";
        turnBanner.className = "turn-banner your-turn";
      }
    } else if (isMyTurn()) {
      turnBanner.textContent = "Your turn";
      turnBanner.className = "turn-banner your-turn";
    } else {
      const n = r.players[r.turn]?.name || "Opponent";
      let lockMsg = "Checking…";
      if (r.gameType === "jenga") lockMsg = "Tower resetting…";
      turnBanner.textContent = r.state?.lock ? lockMsg : `${n}'s turn`;
      turnBanner.className = "turn-banner";
    }

    if (r.gameType === "memory")   renderMemory(r);
    else if (r.gameType === "tictactoe") renderTTT(r);
    else if (r.gameType === "connect4")  renderC4(r);
    else if (r.gameType === "rps")       renderRPS(r);
    else if (r.gameType === "jenga")     renderJenga(r);
  }

  function sendAction(action) {
    if (!st.room || st.pending) return;
    setGameErr("");
    st.pending = true;
    socket.emit("action", { roomId: st.room.id, action }, res => {
      st.pending = false;
      if (res?.error) setGameErr(res.error);
    });
  }

  // memory
  function renderMemory(r) {
    const myTurn = isMyTurn();
    boardEl.innerHTML = `<div class="memory-grid">${r.state.cards.map(card => {
      const face    = card.face;
      const flipped = !!face;
      const faceHtml = face
        ? (String(face).startsWith("data:image") ? `<img src="${face}" alt="">` : face)
        : "";
      const disabled = !myTurn || card.matched || flipped || r.state.lock;
      return `<button class="card-btn ${card.matched ? "matched" : ""} ${flipped ? "flipped" : ""}"
        data-i="${card.index}" ${disabled ? "disabled" : ""}>
        <div class="card-inner">
          <div class="card-back"></div>
          <div class="card-face">${faceHtml}</div>
        </div>
      </button>`;
    }).join("")}</div>`;
    boardEl.querySelectorAll(".card-btn:not(:disabled)").forEach(btn =>
      btn.addEventListener("click", () => sendAction({ type: "flip", index: +btn.dataset.i }))
    );
  }

  // tictactoe
  function renderTTT(r) {
    const myTurn = isMyTurn();
    const line = r.state.line || [];
    boardEl.innerHTML = `<div class="ttt-grid">${r.state.board.map((v, i) => {
      const cls  = v === "X" ? "x" : v === "O" ? "o" : "";
      const win  = line.includes(i) ? "win" : "";
      const disabled = !myTurn || v || r.status !== "playing";
      return `<button class="ttt-cell ${cls} ${win} ${v ? "taken" : ""}"
        data-i="${i}" ${disabled ? "disabled" : ""}>${v || ""}</button>`;
    }).join("")}</div>`;
    boardEl.querySelectorAll(".ttt-cell:not(:disabled)").forEach(btn =>
      btn.addEventListener("click", () => sendAction({ type: "place", index: +btn.dataset.i }))
    );
  }

  // connect 4
  function renderC4(r) {
    const myTurn = isMyTurn();
    const line   = r.state.line || [];
    const colBtns = Array.from({ length: 7 }, (_, c) =>
      `<button class="c4-col-btn" data-c="${c}" ${!myTurn || r.status !== "playing" ? "disabled" : ""}>↓</button>`
    ).join("");
    const cells = Array.from({ length: 42 }, (_, i) => {
      const v = r.state.board[i];
      const mark = v === "R" ? "r" : v === "Y" ? "y" : "";
      return `<div class="c4-cell ${mark} ${line.includes(i) ? "win" : ""}"></div>`;
    }).join("");
    boardEl.innerHTML = `<div class="c4-wrap">
      <div class="c4-cols">${colBtns}</div>
      <div class="c4-grid">${cells}</div>
    </div>`;
    boardEl.querySelectorAll(".c4-col-btn:not(:disabled)").forEach(btn =>
      btn.addEventListener("click", () => sendAction({ type: "drop", col: +btn.dataset.c }))
    );
  }

  // rps
  function renderRPS(r) {
    const s = r.state;
    const choices = [
      { id: "rock",     icon: "🪨", label: "Rock" },
      { id: "paper",    icon: "📄", label: "Paper" },
      { id: "scissors", icon: "✂️", label: "Scissors" },
    ];
    const done = r.status === "finished";

    // round pips
    const myIdx  = st.playerIndex;
    const oppIdx = myIdx === 0 ? 1 : 0;
    const pipHtml = (s.history || []).slice(-10).map(h => {
      const myW = h.winner === myIdx ? "w" : h.winner === oppIdx ? "l" : "";
      const icon = choices.find(c => c.id === h.picks[myIdx])?.icon || "?";
      return `<div class="rps-pip ${myW}" title="Round ${h.round}">${icon}</div>`;
    }).join("");

    let resultHtml = "";
    if (s.lastResult) {
      const lr  = s.lastResult;
      const myC = lr.picks[myIdx], oppC = lr.picks[oppIdx];
      const win = lr.winner === myIdx ? "You won the round! 🎉"
                : lr.winner === oppIdx ? "Opponent won the round."
                : "Tied round.";
      resultHtml = `<div class="rps-result">Round ${lr.round}: <strong>${myC}</strong> vs <strong>${oppC}</strong> — ${win}</div>`;
    }

    boardEl.innerHTML = `<div class="rps-wrap">
      <div class="muted small">First to ${s.target} · Round ${s.round}</div>
      <div class="rps-choices">${choices.map(c =>
        `<button class="rps-btn ${s.myPick === c.id ? "selected" : ""}" data-choice="${c.id}" ${(s.myPick || done) ? "disabled" : ""}>
          <span class="rps-icon">${c.icon}</span>${c.label}</button>`
      ).join("")}</div>
      <div class="rps-status">${s.myPick ? "Waiting for opponent…" : done ? "" : "Pick your move"}</div>
      ${resultHtml}
      <div class="rps-history">${pipHtml}</div>
    </div>`;
    boardEl.querySelectorAll(".rps-btn:not(:disabled)").forEach(btn =>
      btn.addEventListener("click", () => sendAction({ type: "pick", choice: btn.dataset.choice }))
    );
  }

  // jenga
  function renderJenga(r) {
    const s = r.state;
    const myTurn = isMyTurn();
    const disablePulls = !myTurn || r.status !== "playing" || s.lock;

    const totalRows = 18; // ~3 blocks per row for 54 blocks
    const filledRows = Math.max(0, Math.ceil(s.blocksLeft / 3));
    const rowsHtml = Array.from({ length: totalRows }, (_, i) => {
      const filled = i >= (totalRows - filledRows);
      return `<div class="jenga-row ${filled ? "filled" : "gone"}"><span></span><span></span><span></span></div>`;
    }).join("");

    const lp = s.lastPull;
    let flashHtml = "";
    if (lp) {
      const who = r.players?.[lp.player]?.name || "Someone";
      flashHtml = lp.collapsed
        ? `<div class="jenga-flash collapse">💥 ${who}'s pull brought it down!</div>`
        : `<div class="jenga-flash safe">${who} pulled ${lp.risky ? "a risky double" : "safely"} — it held (${Math.round(lp.chance * 100)}% risk).</div>`;
    }

    const safePct = Math.round((s.safeChance ?? 0) * 100);
    const riskyPct = Math.round((s.riskyChance ?? 0) * 100);

    boardEl.innerHTML = `<div class="jenga-wrap">
      <div class="muted small">Round ${s.round} · First to ${s.target} tower-falls wins</div>
      <div class="jenga-tower ${lp?.collapsed ? "shake" : ""}">${rowsHtml}</div>
      <div class="jenga-count">${s.blocksLeft} / ${s.totalBlocks} blocks left</div>
      ${flashHtml}
      <div class="jenga-actions">
        <button class="btn jenga-pull" data-risky="false" ${disablePulls ? "disabled" : ""}>
          Pull safe <span class="risk-chip ${safePct >= 50 ? "high" : ""}">${safePct}% risk</span>
        </button>
        <button class="btn jenga-pull risky" data-risky="true" ${disablePulls ? "disabled" : ""}>
          Pull risky (2 blocks) <span class="risk-chip ${riskyPct >= 50 ? "high" : ""}">${riskyPct}% risk</span>
        </button>
      </div>
    </div>`;
    boardEl.querySelectorAll(".jenga-pull:not(:disabled)").forEach(btn =>
      btn.addEventListener("click", () => sendAction({ type: "pull", risky: btn.dataset.risky === "true" }))
    );
  }

  // ── game over ─────────────────────────────────────────────
  function renderGameOver(r) {
    showPanel(gameOverPanel);
    const w   = r.winner;
    const me  = r.players?.[st.playerIndex];
    if (w?.type === "win") {
      const iWon = w.name === me?.name;
      goEmoji.textContent = iWon ? "🏆" : "😔";
      goTitle.textContent = iWon ? "You win!" : `${w.name} wins!`;
      goBody.textContent  = "";
    } else if (w?.type === "tie") {
      goEmoji.textContent = "🤝";
      goTitle.textContent = "It's a tie!";
      goBody.textContent  = (w.names || []).join(" and ") + " are tied.";
    } else {
      goEmoji.textContent = "🎮";
      goTitle.textContent = "Game over";
      goBody.textContent  = "";
    }
    goScores.innerHTML = (r.players || []).map(p =>
      `<div class="go-score-item"><strong>${p.score}</strong>${p.name}</div>`
    ).join("");
  }

  playAgainBtn.addEventListener("click", () => {
    if (!st.room) return;
    st.myVote = null;
    socket.emit("start_voting", { roomId: st.room.id }, res => {
      if (res?.error) console.warn(res.error);
    });
  });

  // ── lobby actions ─────────────────────────────────────────
  function createRoom() {
    ensureId();
    const name = nameInput.value.trim();
    if (!name) return setLobbyErr("Enter your name.");
    setLobbyErr(""); createBtn.disabled = true;
    socket.emit("create_room", { name, playerId: st.playerId }, res => {
      createBtn.disabled = false;
      if (res?.error) return setLobbyErr(res.error);
      st.roomId = res.room.id;
      st.playerIndex = res.room.yourPlayerIndex ?? 0;
      st.room = res.room;
      st.name = name;
      st.myVote = null;
      save(); render();
      history.replaceState(null, "", `/?room=${encodeURIComponent(res.room.id)}`);
    });
  }

  function joinRoom(roomId, quiet = false) {
    ensureId();
    const name = nameInput.value.trim() || st.name;
    if (!name)   { if (!quiet) setLobbyErr("Enter your name."); return; }
    if (!roomId) { if (!quiet) setLobbyErr("Enter a room code."); return; }
    if (!quiet)  setLobbyErr("");
    joinBtn.disabled = true;
    socket.emit("join_room", { roomId: roomId.trim().toUpperCase(), name, playerId: st.playerId }, res => {
      joinBtn.disabled = false;
      if (res?.error) {
        if (!quiet) setLobbyErr(res.error);
        else { st.roomId = null; st.playerIndex = null; save(); }
        return;
      }
      st.roomId = res.room.id;
      st.playerIndex = res.room.yourPlayerIndex ?? res.playerIndex;
      st.room = res.room;
      st.name = name;
      st.myVote = null;
      nameInput.value = name;
      save(); render();
      history.replaceState(null, "", `/?room=${encodeURIComponent(res.room.id)}`);
    });
  }

  function leaveRoom() {
    clearTimeout(st.finishTimer);
    st.roomId = null; st.playerIndex = null; st.room = null; st.myVote = null;
    save(); history.replaceState(null, "", "/"); showLobby();
  }

  createBtn.addEventListener("click", createRoom);
  joinBtn.addEventListener("click", () => joinRoom(roomInput.value));
  leaveBtn.addEventListener("click", leaveRoom);
  copyCodeBtn.addEventListener("click", copyLink);
  copyLinkBtn.addEventListener("click", copyLink);
  nameInput.addEventListener("input", () => { st.name = nameInput.value.trim(); save(); });

  // ── socket events ─────────────────────────────────────────
  socket.on("room_state", room => {
    if (!room) return;
    if (st.roomId && room.id !== st.roomId) return;
    if (typeof room.yourPlayerIndex === "number") st.playerIndex = room.yourPlayerIndex;
    // keep myVote in sync after a new voting round
    if (room.status === "voting" && room.votes) {
      const myVotes = Object.entries(room.votes).find(([, ps]) => ps.includes(st.playerIndex));
      st.myVote = myVotes?.[0] || null;
    }
    const prevStatus = st.room?.status;
    const prevRoomId = st.room?.id;
    st.room = room; st.roomId = room.id; save();
    render(prevStatus, prevRoomId);
  });

  // ── boot ──────────────────────────────────────────────────
  load();
  if (st.name) nameInput.value = st.name;
  const params     = new URLSearchParams(location.search);
  const roomParam  = (params.get("room") || "").trim().toUpperCase();
  if (roomParam) roomInput.value = roomParam;

  let connectedOnce = false;
  socket.on("connect", () => {
    const wasReconnect = connectedOnce; connectedOnce = true;
    const target = roomParam || st.roomId;
    if (target && st.name && st.playerId) joinRoom(target, true);
    else if (wasReconnect && st.roomId && st.name && st.playerId) joinRoom(st.roomId, true);
  });
})();
