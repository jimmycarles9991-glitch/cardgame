import "dotenv/config";
import express from "express";
import http from "http";
import { Server } from "socket.io";
import path from "path";
import { fileURLToPath } from "url";
import { GameManager, SUPPORTED_GAMES } from "./game.js";
import { initDiscord, notifyGameEnd } from "./discord.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);

const PORT       = Number(process.env.PORT) || 3000;
const PUBLIC_URL = (process.env.PUBLIC_URL || "").replace(/\/$/, "");

const app    = express();
const server = http.createServer(app);
const io     = new Server(server, { maxHttpBufferSize: 3e6 });
const games  = new GameManager();

app.use(express.json({ limit: "3mb" }));
app.use(express.static(path.join(__dirname, "..", "public")));

app.get("/health",     (_req, res) => res.json({ ok: true }));
app.get("/api/config", (_req, res) => res.json({ publicUrl: PUBLIC_URL, hasDiscord: !!process.env.DISCORD_TOKEN, games: SUPPORTED_GAMES }));
app.get("*",           (_req, res) => res.sendFile(path.join(__dirname, "..", "public", "index.html")));

async function emitRoom(room) {
  const sockets = await io.in(room.id).fetchSockets();
  for (const s of sockets) {
    const pi = typeof s.data.playerIndex === "number" ? s.data.playerIndex : null;
    s.emit("room_state", { ...games.publicRoom(room, pi), yourPlayerIndex: pi });
  }
}

function bindSocket(socket, roomId, playerId, playerIndex) {
  socket.data.roomId      = roomId;
  socket.data.playerId    = playerId;
  socket.data.playerIndex = playerIndex;
  socket.join(roomId);
}

io.on("connection", (socket) => {
  // ── create room ──────────────────────────────────────────
  socket.on("create_room", ({ name, playerId } = {}, cb = () => {}) => {
    try {
      if (!name || !playerId) return cb({ error: "Name and playerId required." });
      const room = games.createRoom(name, playerId);
      bindSocket(socket, room.id, playerId, 0);
      cb({ room: { ...games.publicRoom(room, 0), yourPlayerIndex: 0 }, playerIndex: 0 });
      emitRoom(room);
    } catch (err) {
      console.error("create_room error", err);
      cb({ error: "Failed to create room." });
    }
  });

  // ── join room ────────────────────────────────────────────
  socket.on("join_room", ({ roomId, name, playerId } = {}, cb = () => {}) => {
    try {
      if (!roomId || !name || !playerId) return cb({ error: "Room code, name, and playerId required." });
      const result = games.joinRoom(roomId, name, playerId);
      if (result.error) return cb({ error: result.error });
      bindSocket(socket, result.room.id, playerId, result.playerIndex);
      cb({ room: { ...games.publicRoom(result.room, result.playerIndex), yourPlayerIndex: result.playerIndex }, playerIndex: result.playerIndex, rejoined: result.rejoined });
      emitRoom(result.room);
    } catch (err) {
      console.error("join_room error", err);
      cb({ error: "Failed to join room." });
    }
  });

  // ── vote for a game ──────────────────────────────────────
  socket.on("vote_game", ({ roomId, gameId } = {}, cb = () => {}) => {
    try {
      const rid = roomId || socket.data.roomId;
      const pid = socket.data.playerId;
      if (!rid || !pid) return cb?.({ error: "Not in a room." });
      const result = games.castVote(rid, pid, gameId);
      if (result.error) return cb?.({ error: result.error });
      emitRoom(result.room);
      cb?.({ ok: true });
    } catch (err) {
      console.error("vote_game error", err);
      cb?.({ error: "Vote failed." });
    }
  });

  // ── host starts the voted game ───────────────────────────
  socket.on("start_voted_game", ({ roomId, config = {} } = {}, cb = () => {}) => {
    try {
      const rid = roomId || socket.data.roomId;
      const pid = socket.data.playerId;
      if (!rid || !pid) return cb?.({ error: "Not in a room." });
      const result = games.startVotedGame(rid, pid, config);
      if (result.error) return cb?.({ error: result.error });
      emitRoom(result.room);
      cb?.({ ok: true });
    } catch (err) {
      console.error("start_voted_game error", err);
      cb?.({ error: "Could not start game." });
    }
  });

  // ── move finished room back to voting ────────────────────
  socket.on("start_voting", ({ roomId } = {}, cb = () => {}) => {
    try {
      const rid = roomId || socket.data.roomId;
      const pid = socket.data.playerId;
      if (!rid || !pid) return cb?.({ error: "Not in a room." });
      const result = games.startVoting(rid, pid);
      if (result.error) return cb?.({ error: result.error });
      emitRoom(result.room);
      cb?.({ ok: true });
    } catch (err) {
      console.error("start_voting error", err);
      cb?.({ error: "Could not start voting." });
    }
  });

  // ── game action ──────────────────────────────────────────
  function handleActionEvent(roomId, action, cb) {
    try {
      const rid = roomId || socket.data.roomId;
      const pid = socket.data.playerId;
      if (!rid || !pid) return cb?.({ error: "Not in a room." });
      const result = games.handleAction(rid, pid, action);
      if (result.error) return cb?.({ error: result.error });
      emitRoom(result.room);
      cb?.({ ok: true, action: result.action });
      if (result.action === "mismatch") {
        setTimeout(() => {
          const updated = games.resolveMismatch(rid);
          if (updated) emitRoom(updated);
        }, 950);
      }
      if (result.action === "collapse") {
        setTimeout(() => {
          const updated = games.resolveJengaCollapse(rid);
          if (updated) emitRoom(updated);
        }, 1600);
      }
      if (result.gameOver) {
        notifyGameEnd(result.room).catch(err => console.error("[discord] notify failed", err?.message || err));
      }
    } catch (err) {
      console.error("action error", err);
      cb?.({ error: "Action failed." });
    }
  }

  socket.on("action", ({ roomId, action } = {}, cb = () => {}) => handleActionEvent(roomId, action, cb));
  // backward compat
  socket.on("flip", ({ roomId, cardIndex } = {}, cb = () => {}) =>
    handleActionEvent(roomId, { type: "flip", index: Number(cardIndex) }, cb)
  );

  // ── disconnect ───────────────────────────────────────────
  socket.on("disconnect", () => {
    const { roomId, playerId } = socket.data || {};
    if (roomId && playerId) {
      const room = games.setConnected(roomId, playerId, false);
      if (room) emitRoom(room);
    }
  });
});

server.listen(PORT, async () => {
  console.log(`[server] listening on http://localhost:${PORT}`);
  if (PUBLIC_URL) console.log(`[server] public url: ${PUBLIC_URL}`);
  try { await initDiscord(games, { publicUrl: PUBLIC_URL }); }
  catch (err) { console.error("[discord] init failed", err?.message || err); }
});
