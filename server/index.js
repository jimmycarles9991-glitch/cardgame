import "dotenv/config";
import express from "express";
import http from "http";
import { Server } from "socket.io";
import path from "path";
import { fileURLToPath } from "url";
import { GameManager } from "./game.js";
import { initDiscord, notifyGameEnd } from "./discord.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_URL = (process.env.PUBLIC_URL || "").replace(/\/$/, "");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const games = new GameManager();

app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "public")));

app.get("/health", (_req, res) => res.json({ ok: true }));

app.get("/api/config", (_req, res) => {
  res.json({ publicUrl: PUBLIC_URL, hasDiscord: !!process.env.DISCORD_TOKEN });
});

// Fallback for direct room links
app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "..", "public", "index.html"));
});

function emitRoom(room) {
  io.to(room.id).emit("room_state", games.publicRoom(room));
}

io.on("connection", (socket) => {
  let currentRoomId = null;
  let currentPlayerId = null;

  socket.on("create_room", ({ name, playerId } = {}, cb = () => {}) => {
    try {
      if (!name || !playerId) return cb({ error: "Name and playerId required." });
      const room = games.createRoom(name, playerId);
      currentRoomId = room.id;
      currentPlayerId = playerId;
      socket.join(room.id);
      const payload = { room: games.publicRoom(room), playerIndex: 0 };
      cb(payload);
      emitRoom(room);
    } catch (err) {
      console.error("create_room error", err);
      cb({ error: "Failed to create room." });
    }
  });

  socket.on("join_room", ({ roomId, name, playerId } = {}, cb = () => {}) => {
    try {
      if (!roomId || !name || !playerId) return cb({ error: "Room code, name, and playerId required." });
      const result = games.joinRoom(roomId, name, playerId);
      if (result.error) return cb({ error: result.error });
      currentRoomId = result.room.id;
      currentPlayerId = playerId;
      socket.join(result.room.id);
      cb({ room: games.publicRoom(result.room), playerIndex: result.playerIndex, rejoined: result.rejoined });
      emitRoom(result.room);
    } catch (err) {
      console.error("join_room error", err);
      cb({ error: "Failed to join room." });
    }
  });

  socket.on("flip", ({ roomId, cardIndex } = {}, cb = () => {}) => {
    try {
      const rid = roomId || currentRoomId;
      if (!rid || currentPlayerId == null) return cb?.({ error: "Not in a room." });
      const result = games.flip(rid, currentPlayerId, Number(cardIndex));
      if (result.error) return cb?.({ error: result.error });

      emitRoom(result.room);
      cb?.({ ok: true, action: result.action });

      if (result.action === "mismatch") {
        setTimeout(() => {
          const updated = games.resolveMismatch(rid);
          if (updated) emitRoom(updated);
        }, 950);
      }

      if (result.gameOver) {
        notifyGameEnd(result.room).catch((err) => console.error("[discord] notify failed", err?.message || err));
      }
    } catch (err) {
      console.error("flip error", err);
      cb?.({ error: "Failed to flip card." });
    }
  });

  socket.on("disconnect", () => {
    if (currentRoomId && currentPlayerId) {
      const room = games.setConnected(currentRoomId, currentPlayerId, false);
      if (room) emitRoom(room);
    }
  });
});

server.listen(PORT, async () => {
  console.log(`[server] listening on http://localhost:${PORT}`);
  if (PUBLIC_URL) console.log(`[server] public url: ${PUBLIC_URL}`);
  try {
    await initDiscord(games, { publicUrl: PUBLIC_URL });
  } catch (err) {
    console.error("[discord] init failed", err?.message || err);
  }
});
