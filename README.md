# Discord Game Arcade

A multiplayer browser game hub you can play on Android (or any browser) with a friend on a different Wi-Fi network.

**Games:** Memory Match, Tic Tac Toe, Connect 4, Rock Paper Scissors.  
**Extras:** Temp custom image upload for Memory rounds, Discord bot room creation, Discord webhook notifications.

## How it works

- **Web app + Socket.IO** for real-time multiplayer rooms.
- **Discord bot** (`/game create`) to create a room and post a join link.
- **Discord webhook** for game-finish notifications.
- Deploy to a **free cloud host** (Render) so you don't need port forwarding.

## Local run

```bash
npm install
cp .env.example .env
npm start
# open http://localhost:3000
```

Works locally without Discord configured.

## Deploy to Render (free URL)

1. Push this repo to GitHub.
2. In [Render](https://render.com), **New + > Web Service** and select the repo.
3. Settings:
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free
4. Env vars:
   - `PUBLIC_URL=https://<your-service>.onrender.com`
   - Optional: `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `DISCORD_GUILD_ID`, `DISCORD_WEBHOOK_URL`
5. Deploy and share the URL.

`render.yaml` is included for blueprint deploys.

## Discord bot (optional)

1. Create an app/bot in [Discord Developer Portal](https://discord.com/developers/applications).
2. Set `DISCORD_TOKEN` and `DISCORD_CLIENT_ID`.
3. Invite bot with scopes `bot applications.commands`.
4. Use `/game create type:<game>` in Discord.

`DISCORD_GUILD_ID` makes command registration instant for that guild; global registration can take up to an hour.

## Discord webhook (optional)

Set `DISCORD_WEBHOOK_URL` to a channel webhook URL. The server posts game-finish notifications.

## Custom Memory images

When creating a Memory Match room, you can upload 2-8 images. They are resized in the browser, sent as temp data for that room, and kept only in server memory for the room lifetime (cleared on cleanup/restart). No persistent storage.

## Notes

- Rooms are in-memory; server restart clears active rooms. Rooms auto-expire after 6 hours.
- 2 players per room.
- Free Render instances sleep when idle; first load may take ~30-60s.
