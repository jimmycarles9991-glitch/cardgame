const MEMORY_EMOJIS = ["🐶", "🐱", "🐭", "🐹", "🦊", "🐻", "🐼", "🐸"];
export const SUPPORTED_GAMES = ["memory", "tictactoe", "connect4", "rps", "jenga"];

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function makeRoomId() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let id = "";
  for (let i = 0; i < 5; i++) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}

function cleanName(name, fallback) {
  return String(name || "").slice(0, 24).trim() || fallback;
}

function safeDataImage(value) {
  if (typeof value !== "string") return null;
  if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,/.test(value)) return null;
  if (value.length > 280_000) return null;
  return value;
}

// ── Memory ───────────────────────────────────────────────────
function makeMemoryState(customImages = []) {
  const faces = customImages.length >= 2 ? customImages.slice(0, 8) : MEMORY_EMOJIS;
  const pairs = faces.flatMap((face, pairId) => [
    { id: pairId * 2, pairId, face, matched: false },
    { id: pairId * 2 + 1, pairId, face, matched: false },
  ]);
  const cards = shuffle(pairs).map((c, index) => ({ ...c, index }));
  return { cards, picks: [], lock: false, custom: customImages.length >= 2 };
}

function memoryPublicState(state) {
  return {
    cards: state.cards.map(c => ({
      index: c.index, matched: c.matched,
      face: c.matched || state.picks.includes(c.index) ? c.face : null,
    })),
    picks: [...state.picks],
    lock: state.lock,
  };
}

function memoryAction(room, playerIndex, action) {
  const state = room.state;
  if (action.type !== "flip") return { error: "Unknown action." };
  if (state.lock) return { error: "Board is locked." };
  const cardIndex = Number(action.index);
  const card = state.cards[cardIndex];
  if (!card) return { error: "Invalid card." };
  if (card.matched) return { error: "Card already matched." };
  if (state.picks.includes(cardIndex)) return { error: "Card already picked." };
  state.picks.push(cardIndex);
  if (state.picks.length === 1) return { room, action: "first" };
  const [aIdx, bIdx] = state.picks;
  const a = state.cards[aIdx], b = state.cards[bIdx];
  if (a.pairId === b.pairId) {
    a.matched = b.matched = true;
    room.players[playerIndex].score += 1;
    state.picks = [];
    if (state.cards.every(c => c.matched)) {
      room.status = "finished";
      room.winner = computeWinnerByScore(room);
      return { room, action: "match", gameOver: true };
    }
    return { room, action: "match", gameOver: false };
  }
  state.lock = true;
  return { room, action: "mismatch" };
}

function memoryResolve(room) {
  const state = room.state;
  if (!state.lock) return null;
  state.picks = []; state.lock = false;
  room.turn = room.turn === 0 ? 1 : 0;
  return room;
}

// ── Tic Tac Toe ──────────────────────────────────────────────
function makeTttState() {
  return { board: Array(9).fill(null), marks: ["X", "O"], line: null };
}
const TTT_LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
function tttAction(room, playerIndex, action) {
  if (action.type !== "place") return { error: "Unknown action." };
  const idx = Number(action.index);
  if (idx < 0 || idx > 8 || !Number.isInteger(idx)) return { error: "Invalid cell." };
  const s = room.state;
  if (s.board[idx]) return { error: "Cell taken." };
  s.board[idx] = s.marks[playerIndex];
  const line = TTT_LINES.find(([a,b,c]) => s.board[a] && s.board[a] === s.board[b] && s.board[a] === s.board[c]);
  if (line) {
    s.line = line; room.status = "finished";
    room.players[playerIndex].score += 1;
    room.winner = { type: "win", player: room.players[playerIndex] };
    return { room, gameOver: true };
  }
  if (s.board.every(Boolean)) {
    room.status = "finished";
    room.winner = { type: "tie", players: [...room.players] };
    return { room, gameOver: true };
  }
  room.turn = room.turn === 0 ? 1 : 0;
  return { room };
}
function tttPublicState(state) {
  return { board: [...state.board], marks: [...state.marks], line: state.line ? [...state.line] : null };
}

// ── Connect 4 ────────────────────────────────────────────────
function makeC4State() {
  return { cols: 7, rows: 6, board: Array(42).fill(null), marks: ["R", "Y"], last: null, line: null };
}
function c4Index(row, col) { return row * 7 + col; }
function c4CheckWin(board, row, col, mark) {
  const dirs = [[1,0],[0,1],[1,1],[1,-1]];
  for (const [dr, dc] of dirs) {
    const cells = [[row,col]];
    for (const sign of [1,-1]) {
      let r = row + dr * sign, c = col + dc * sign;
      while (r>=0 && r<6 && c>=0 && c<7 && board[c4Index(r,c)] === mark) {
        cells.push([r,c]); r += dr*sign; c += dc*sign;
      }
    }
    if (cells.length >= 4) return cells.map(([r,c]) => c4Index(r,c));
  }
  return null;
}
function c4Action(room, playerIndex, action) {
  if (action.type !== "drop") return { error: "Unknown action." };
  const col = Number(action.col);
  if (!Number.isInteger(col) || col < 0 || col > 6) return { error: "Invalid column." };
  const s = room.state;
  let row = -1;
  for (let r = 5; r >= 0; r--) if (!s.board[c4Index(r, col)]) { row = r; break; }
  if (row === -1) return { error: "Column is full." };
  const mark = s.marks[playerIndex];
  const idx = c4Index(row, col);
  s.board[idx] = mark; s.last = idx;
  const line = c4CheckWin(s.board, row, col, mark);
  if (line) {
    s.line = line; room.status = "finished";
    room.players[playerIndex].score += 1;
    room.winner = { type: "win", player: room.players[playerIndex] };
    return { room, gameOver: true };
  }
  if (s.board.every(Boolean)) {
    room.status = "finished";
    room.winner = { type: "tie", players: [...room.players] };
    return { room, gameOver: true };
  }
  room.turn = room.turn === 0 ? 1 : 0;
  return { room };
}
function c4PublicState(state) {
  return { cols: 7, rows: 6, board: [...state.board], marks: [...state.marks], last: state.last, line: state.line ? [...state.line] : null };
}

// ── Rock Paper Scissors ───────────────────────────────────────
function makeRpsState() {
  return { target: 3, round: 1, picks: [null, null], history: [], lastResult: null };
}
const RPS_BEATS = { rock: "scissors", paper: "rock", scissors: "paper" };
function rpsAction(room, playerIndex, action) {
  if (action.type !== "pick") return { error: "Unknown action." };
  const choice = String(action.choice || "").toLowerCase();
  if (!RPS_BEATS[choice]) return { error: "Invalid choice." };
  const s = room.state;
  if (s.picks[playerIndex]) return { error: "Already picked this round." };
  s.picks[playerIndex] = choice;
  if (!s.picks[0] || !s.picks[1]) return { room, action: "waiting" };
  const [p0, p1] = s.picks;
  let roundWinner = null;
  if (p0 !== p1) {
    roundWinner = RPS_BEATS[p0] === p1 ? 0 : 1;
    room.players[roundWinner].score += 1;
  }
  const result = { round: s.round, picks: [p0, p1], winner: roundWinner };
  s.history.push(result); s.lastResult = result;
  s.picks = [null, null]; s.round += 1;
  const winScore = room.players.find(p => p.score >= s.target);
  if (winScore) {
    room.status = "finished";
    room.winner = { type: "win", player: winScore };
    return { room, action: "reveal", gameOver: true };
  }
  room.turn = (s.round - 1) % 2;
  return { room, action: "reveal", gameOver: false };
}
function rpsPublicState(state, playerIndex) {
  return {
    target: state.target, round: state.round,
    myPick: playerIndex != null ? state.picks[playerIndex] : null,
    opponentPicked: playerIndex != null ? !!state.picks[playerIndex === 0 ? 1 : 0] : false,
    lastResult: state.lastResult,
    history: state.history.slice(-10),
  };
}

// ── Jenga (push-your-luck tower) ───────────────────────────────
function makeJengaState() {
  return {
    totalBlocks: 54,
    minBlocks: 6,
    blocksLeft: 54,
    pulls: 0,
    round: 1,
    target: 3,
    lock: false,     // true while the collapsed tower is on screen, resetting
    lastPull: null,  // { player, risky, collapsed, chance }
    history: [],      // [{ round, loserIndex }]
  };
}

// chance grows as more blocks come out, and spikes hard near the structural floor
function jengaCollapseChance(pulls, risky, blocksLeft, minBlocks) {
  const aboveFloor = Math.max(0, blocksLeft - minBlocks);
  const scarcity = aboveFloor <= 6 ? (6 - aboveFloor) * 0.08 : 0;
  const base = Math.min(0.8, 0.05 + pulls * 0.035 + scarcity);
  const chance = risky ? Math.min(0.92, base * 1.75) : base;
  return Math.round(chance * 100) / 100;
}

function jengaAction(room, playerIndex, action) {
  if (action.type !== "pull") return { error: "Unknown action." };
  const s = room.state;
  if (s.lock) return { error: "The tower is resetting." };
  const risky = !!action.risky;
  const cost = risky ? 2 : 1;
  if (cost > s.blocksLeft) return { error: risky ? "Not enough blocks left for a risky pull." : "No blocks left to pull." };

  const chance = jengaCollapseChance(s.pulls, risky, s.blocksLeft, s.minBlocks);
  const remainingAfter = s.blocksLeft - cost;
  const collapsed = remainingAfter <= 0 || Math.random() < chance;

  s.pulls += 1;
  s.blocksLeft = Math.max(0, remainingAfter);
  s.lastPull = { player: playerIndex, risky, collapsed, chance };

  if (collapsed) {
    const winnerIndex = playerIndex === 0 ? 1 : 0;
    room.players[winnerIndex].score += 1;
    s.history.push({ round: s.round, loserIndex: playerIndex });

    if (room.players[winnerIndex].score >= s.target) {
      room.status = "finished";
      room.winner = { type: "win", player: room.players[winnerIndex] };
      return { room, gameOver: true };
    }
    // pause on the collapsed tower so it's visible before the next round starts
    s.lock = true;
    return { room, action: "collapse" };
  }

  room.turn = room.turn === 0 ? 1 : 0;
  return { room, action: "pull" };
}

function jengaResolveCollapse(room) {
  const s = room.state;
  if (!s.lock) return null;
  s.round += 1;
  s.blocksLeft = s.totalBlocks;
  s.pulls = 0;
  s.lastPull = null;
  s.lock = false;
  room.turn = room.turn === 0 ? 1 : 0;
  return room;
}

function jengaPublicState(state) {
  return {
    totalBlocks: state.totalBlocks,
    minBlocks: state.minBlocks,
    blocksLeft: state.blocksLeft,
    pulls: state.pulls,
    round: state.round,
    target: state.target,
    lock: state.lock,
    lastPull: state.lastPull,
    history: state.history.slice(-10),
    safeChance: jengaCollapseChance(state.pulls, false, state.blocksLeft, state.minBlocks),
    riskyChance: jengaCollapseChance(state.pulls, true, state.blocksLeft, state.minBlocks),
  };
}

// ── Shared ────────────────────────────────────────────────────
function computeWinnerByScore(room) {
  const [p1, p2] = room.players;
  if (!p2) return { type: "none", players: [p1] };
  if (p1.score > p2.score) return { type: "win",  player: p1 };
  if (p2.score > p1.score) return { type: "win",  player: p2 };
  return { type: "tie", players: [p1, p2] };
}

function makeState(gameType, config = {}) {
  if (gameType === "memory") {
    const imgs = Array.isArray(config.customImages) ? config.customImages.map(safeDataImage).filter(Boolean).slice(0, 8) : [];
    return makeMemoryState(imgs);
  }
  if (gameType === "tictactoe") return makeTttState();
  if (gameType === "connect4")  return makeC4State();
  if (gameType === "rps")       return makeRpsState();
  if (gameType === "jenga")     return makeJengaState();
  throw new Error("Unknown game type");
}

// ── GameManager ───────────────────────────────────────────────
export class GameManager {
  constructor() { this.rooms = new Map(); }

  createRoom(hostName, hostPlayerId) {
    let id = makeRoomId();
    while (this.rooms.has(id)) id = makeRoomId();
    const room = {
      id,
      gameType: null,
      status: "waiting",   // waiting | voting | playing | finished
      players: [],
      turn: 0,
      winner: null,
      votes: {},           // { gameId: [playerIndex, ...] }
      lastGame: null,
      config: {},
      createdAt: Date.now(),
      state: null,
    };
    if (hostName && hostPlayerId) {
      room.players.push({ playerId: hostPlayerId, name: cleanName(hostName, "Player 1"), score: 0, connected: true });
    }
    this.rooms.set(id, room);
    this.scheduleCleanup(id);
    return room;
  }

  scheduleCleanup(id) {
    setTimeout(() => {
      const r = this.rooms.get(id);
      if (r) this.rooms.delete(id);
    }, 6 * 60 * 60 * 1000).unref?.();
  }

  getRoom(roomId) {
    return this.rooms.get(String(roomId || "").toUpperCase()) || null;
  }

  joinRoom(roomId, name, playerId) {
    const room = this.getRoom(roomId);
    if (!room) return { error: "Room not found." };
    const existing = room.players.find(p => p.playerId === playerId);
    if (existing) {
      existing.connected = true;
      existing.name = cleanName(name, existing.name);
      return { room, playerIndex: room.players.indexOf(existing), rejoined: true };
    }
    if (room.players.length >= 2) return { error: "Room is full." };
    const playerIndex = room.players.length;
    room.players.push({ playerId, name: cleanName(name, `Player ${playerIndex + 1}`), score: 0, connected: true });
    // second player joins → start voting
    if (room.players.length === 2 && room.status === "waiting") {
      room.status = "voting";
      room.votes  = {};
    }
    return { room, playerIndex, rejoined: false };
  }

  setConnected(roomId, playerId, connected) {
    const room = this.getRoom(roomId);
    if (!room) return null;
    const player = room.players.find(p => p.playerId === playerId);
    if (player) player.connected = connected;
    return room;
  }

  // cast or change vote for a game
  castVote(roomId, playerId, gameId) {
    const room = this.getRoom(roomId);
    if (!room) return { error: "Room not found." };
    if (room.status !== "voting") return { error: "Not in voting phase." };
    if (!SUPPORTED_GAMES.includes(gameId)) return { error: "Invalid game." };
    const playerIndex = room.players.findIndex(p => p.playerId === playerId);
    if (playerIndex === -1) return { error: "Not in room." };
    // remove old vote
    for (const id of SUPPORTED_GAMES) {
      room.votes[id] = (room.votes[id] || []).filter(i => i !== playerIndex);
      if (room.votes[id].length === 0) delete room.votes[id];
    }
    // add new vote
    if (!room.votes[gameId]) room.votes[gameId] = [];
    room.votes[gameId].push(playerIndex);
    // auto-start if both players voted for the same game
    const agreed = SUPPORTED_GAMES.find(id => (room.votes[id] || []).length >= 2);
    if (agreed) {
      room.gameType = agreed;
      room.config   = {};
      room.status   = "playing";
      room.turn     = 0;
      room.winner   = null;
      room.votes    = {};
      room.state    = makeState(agreed, {});
      return { room, autoStarted: agreed };
    }
    return { room };
  }

  // host triggers start after both voted
  startVotedGame(roomId, playerId, config = {}) {
    const room = this.getRoom(roomId);
    if (!room) return { error: "Room not found." };
    // already auto-started
    if (room.status === "playing") return { room };
    if (room.status !== "voting") return { error: "Not in voting phase." };
    if (room.players[0]?.playerId !== playerId) return { error: "Only the host can start." };

    // tally votes
    let best = null, bestCount = 0;
    for (const [id, voters] of Object.entries(room.votes)) {
      if (voters.length > bestCount || (voters.length === bestCount && !best)) {
        best = id; bestCount = voters.length;
      }
    }
    if (!best) return { error: "No votes yet." };

    // start the game
    const imgs = Array.isArray(config.customImages) ? config.customImages.map(safeDataImage).filter(Boolean).slice(0, 8) : [];
    room.gameType = best;
    room.config   = best === "memory" ? { customImages: imgs } : {};
    room.status   = "playing";
    room.turn     = 0;
    room.winner   = null;
    room.votes    = {};
    room.state    = makeState(best, room.config);
    return { room };
  }

  // move finished room back to voting
  startVoting(roomId, playerId) {
    const room = this.getRoom(roomId);
    if (!room) return { error: "Room not found." };
    if (room.status !== "finished") return { error: "Game not finished." };
    // any player can call this
    if (!room.players.find(p => p.playerId === playerId)) return { error: "Not in room." };
    room.lastGame = room.gameType;
    room.gameType = null;
    room.status   = "voting";
    room.votes    = {};
    room.winner   = null;
    room.state    = null;
    return { room };
  }

  handleAction(roomId, playerId, action) {
    const room = this.getRoom(roomId);
    if (!room) return { error: "Room not found." };
    if (room.status !== "playing") return { error: "Game is not active." };
    const playerIndex = room.players.findIndex(p => p.playerId === playerId);
    if (playerIndex === -1) return { error: "You are not in this room." };
    if (room.gameType === "rps") return rpsAction(room, playerIndex, action);
    if (playerIndex !== room.turn) return { error: "Not your turn." };
    if (room.gameType === "memory")    return memoryAction(room, playerIndex, action);
    if (room.gameType === "tictactoe") return tttAction(room, playerIndex, action);
    if (room.gameType === "connect4")  return c4Action(room, playerIndex, action);
    if (room.gameType === "jenga")     return jengaAction(room, playerIndex, action);
    return { error: "Unknown game type." };
  }

  resolveMismatch(roomId) {
    const room = this.getRoom(roomId);
    if (!room || room.gameType !== "memory") return null;
    return memoryResolve(room);
  }

  resolveJengaCollapse(roomId) {
    const room = this.getRoom(roomId);
    if (!room || room.gameType !== "jenga") return null;
    return jengaResolveCollapse(room);
  }

  publicRoom(room, playerIndex = null) {
    const base = {
      id: room.id, gameType: room.gameType, status: room.status,
      players: room.players.map(p => ({ name: p.name, score: p.score, connected: p.connected })),
      turn: room.turn,
      winner: room.winner ? this.publicWinner(room.winner) : null,
      votes: room.votes || {},
      lastGame: room.lastGame,
      createdAt: room.createdAt,
    };
    if (room.state) {
      if (room.gameType === "memory")    base.state = memoryPublicState(room.state);
      else if (room.gameType === "tictactoe") base.state = tttPublicState(room.state);
      else if (room.gameType === "connect4")  base.state = c4PublicState(room.state);
      else if (room.gameType === "rps")  base.state = rpsPublicState(room.state, playerIndex);
      else if (room.gameType === "jenga") base.state = jengaPublicState(room.state);
    }
    return base;
  }

  publicWinner(winner) {
    if (!winner) return null;
    if (winner.type === "win")  return { type: "win", name: winner.player.name, score: winner.player.score };
    if (winner.type === "tie")  return { type: "tie", names: winner.players.map(p => p.name), score: winner.players[0]?.score ?? 0 };
    return { type: "none" };
  }

  removeRoom(roomId) {
    this.rooms.delete(String(roomId).toUpperCase());
  }
}
