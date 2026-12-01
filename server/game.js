const EMOJIS = ["🐶", "🐱", "🐭", "🐹", "🦊", "🐻", "🐼", "🐸"];

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function makeDeck() {
  const pairs = EMOJIS.flatMap((emoji, pairId) => [
    { id: pairId * 2, pairId, emoji, matched: false },
    { id: pairId * 2 + 1, pairId, emoji, matched: false },
  ]);
  return shuffle(pairs).map((c, index) => ({ ...c, index }));
}

function makeRoomId() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let id = "";
  for (let i = 0; i < 5; i++) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}

export class GameManager {
  constructor() {
    /** @type {Map<string, any>} */
    this.rooms = new Map();
  }

  createRoom(hostName, hostPlayerId) {
    let id = makeRoomId();
    while (this.rooms.has(id)) id = makeRoomId();
    const room = {
      id,
      status: "waiting", // waiting | playing | finished
      players: [],
      cards: makeDeck(),
      turn: 0,
      picks: [],
      lock: false,
      winner: null,
      createdAt: Date.now(),
    };
    if (hostName && hostPlayerId) {
      room.players.push({
        playerId: hostPlayerId,
        name: String(hostName).slice(0, 24) || "Player 1",
        score: 0,
        connected: true,
      });
    }
    this.rooms.set(id, room);
    return room;
  }

  getRoom(roomId) {
    return this.rooms.get(String(roomId).toUpperCase()) || null;
  }

  joinRoom(roomId, name, playerId) {
    const room = this.getRoom(roomId);
    if (!room) return { error: "Room not found." };

    const existing = room.players.find((p) => p.playerId === playerId);
    if (existing) {
      existing.connected = true;
      existing.name = String(name).slice(0, 24) || existing.name;
      return { room, playerIndex: room.players.indexOf(existing), rejoined: true };
    }

    if (room.players.length >= 2) return { error: "Room is full." };
    if (room.status === "finished") return { error: "Game already finished." };
    if (room.status === "playing") return { error: "Game already started." };

    const playerIndex = room.players.length;
    room.players.push({
      playerId,
      name: String(name).slice(0, 24) || `Player ${playerIndex + 1}`,
      score: 0,
      connected: true,
    });
    if (room.players.length === 2) room.status = "playing";
    return { room, playerIndex, rejoined: false };
  }

  setConnected(roomId, playerId, connected) {
    const room = this.getRoom(roomId);
    if (!room) return null;
    const player = room.players.find((p) => p.playerId === playerId);
    if (player) player.connected = connected;
    return room;
  }

  /**
   * Flip a card. Returns an action result describing what happened.
   * @returns {{error?: string, room?: any, action?: string, picks?: number[], match?: boolean, winner?: any}}
   */
  flip(roomId, playerId, cardIndex) {
    const room = this.getRoom(roomId);
    if (!room) return { error: "Room not found." };
    if (room.status !== "playing") return { error: "Game is not active." };
    if (room.lock) return { error: "Board is locked." };

    const playerIndex = room.players.findIndex((p) => p.playerId === playerId);
    if (playerIndex === -1) return { error: "You are not in this room." };
    if (playerIndex !== room.turn) return { error: "Not your turn." };

    const card = room.cards[cardIndex];
    if (!card) return { error: "Invalid card." };
    if (card.matched) return { error: "Card already matched." };
    if (room.picks.includes(cardIndex)) return { error: "Card already picked." };

    room.picks.push(cardIndex);

    if (room.picks.length === 1) {
      return { room, action: "first", picks: [...room.picks] };
    }

    // second pick
    const [aIdx, bIdx] = room.picks;
    const a = room.cards[aIdx];
    const b = room.cards[bIdx];
    const match = a.pairId === b.pairId;

    if (match) {
      a.matched = true;
      b.matched = true;
      room.players[playerIndex].score += 1;
      room.picks = [];
      const allMatched = room.cards.every((c) => c.matched);
      if (allMatched) {
        room.status = "finished";
        room.winner = this.computeWinner(room);
        return { room, action: "match", picks: [aIdx, bIdx], match: true, gameOver: true };
      }
      return { room, action: "match", picks: [aIdx, bIdx], match: true, gameOver: false };
    }

    // mismatch: lock board, caller schedules resolution
    room.lock = true;
    return { room, action: "mismatch", picks: [aIdx, bIdx], match: false };
  }

  resolveMismatch(roomId) {
    const room = this.getRoom(roomId);
    if (!room || !room.lock) return null;
    room.picks = [];
    room.lock = false;
    room.turn = room.turn === 0 ? 1 : 0;
    return room;
  }

  computeWinner(room) {
    const [p1, p2] = room.players;
    if (!p2) return { type: "none", players: [p1] };
    if (p1.score > p2.score) return { type: "win", player: p1 };
    if (p2.score > p1.score) return { type: "win", player: p2 };
    return { type: "tie", players: [p1, p2] };
  }

  publicRoom(room) {
    return {
      id: room.id,
      status: room.status,
      players: room.players.map((p) => ({
        name: p.name,
        score: p.score,
        connected: p.connected,
      })),
      cards: room.cards.map((c) => ({
        index: c.index,
        matched: c.matched,
        // emoji only revealed when matched or currently picked
        emoji: c.matched || room.picks.includes(c.index) ? c.emoji : null,
      })),
      turn: room.turn,
      picks: [...room.picks],
      lock: room.lock,
      winner: room.winner ? this.publicWinner(room.winner) : null,
    };
  }

  publicWinner(winner) {
    if (!winner) return null;
    if (winner.type === "win") return { type: "win", name: winner.player.name, score: winner.player.score };
    if (winner.type === "tie") return { type: "tie", names: winner.players.map((p) => p.name), score: winner.players[0].score };
    return { type: "none" };
  }

  removeRoom(roomId) {
    this.rooms.delete(String(roomId).toUpperCase());
  }
}
