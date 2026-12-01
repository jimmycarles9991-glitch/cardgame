# Discord Memory Match

A multiplayer card memory game you can play on Android (or any browser) with a friend on a different Wi-Fi network.

It uses:
- **Web app + Socket.IO** for real-time gameplay.
- **Discord bot** for `/memory create` to create a room and post a join link.
- **Discord webhook** for game event notifications (room created / game finished).

This fits a "no port forwarding / no personal server" setup if you deploy it to a **free cloud host**.

## How it works

- The hosted Node.js server serves the web game and handles multiplayer rooms.
- Players open the URL, create/join a room, and play in real time.
- A Discord bot (optional) can create rooms from Discord with `/memory create`.
- A Discord webhook (optional) posts notifications to a channel.

## Project structure

```text
discord-memory-game/
  public/          # Frontend (HTML/CSS/JS)
  server/          # Express + Socket.IO + game logic + Discord integration
  .env.example
  package.json
  render.yaml
```

## Local run

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create env file:

   ```bash
   cp .env.example .env
   ```

3. Start:

   ```bash
   npm start
   ```

4. Open `http://localhost:3000`.

The game works locally without Discord configured. Discord bot/webhook are optional.

## Deploy to a free cloud host (Render)

This is the easiest way to play across different Wi-Fi without port forwarding.

1. Push this folder to a GitHub repo.
2. In [Render](https://render.com/), create a new **Web Service** from the repo.
3. Render can detect `render.yaml`, or set manually:
   - **Build command:** `npm install`
   - **Start command:** `npm start`
4. Add environment variables:
   - `PUBLIC_URL` = your Render URL, e.g. `https://your-app.onrender.com`
   - `DISCORD_TOKEN` = your bot token (optional)
   - `DISCORD_CLIENT_ID` = your Discord application/client ID (optional)
   - `DISCORD_GUILD_ID` = optional, for instant slash-command registration in one server
   - `DISCORD_WEBHOOK_URL` = optional webhook URL
5. Deploy. Open the Render URL on your phone/desktop and share the room link.

> Free tiers may sleep when idle; the first request can take a bit to wake up.

## Discord bot setup (optional)

1. Go to [Discord Developer Portal](https://discord.com/developers/applications).
2. Create an application, then add a **Bot**.
3. Copy the bot token into `DISCORD_TOKEN`.
4. Copy the application ID into `DISCORD_CLIENT_ID`.
5. Invite the bot to your server with the `applications.commands` scope (and basic bot scope):
   - OAuth2 URL Generator: scopes `bot`, `applications.commands`
   - No special permissions are required for the slash command itself.
6. Set env vars and restart the app. The bot registers `/memory create`.
   - With `DISCORD_GUILD_ID`, commands appear quickly in that guild.
   - Without it, global registration can take up to an hour.

### Using the bot

In Discord, run:

```text
/memory create
```

The bot replies with a room code and join link (if `PUBLIC_URL` is set).

## Discord webhook setup (optional)

1. In your Discord channel: **Edit Channel > Integrations > Webhooks**.
2. Create/copy a webhook URL.
3. Set `DISCORD_WEBHOOK_URL` in your environment.

The server posts webhook notifications when a game finishes (and also when rooms are created via the bot command).

## How to play

1. Open the app URL.
2. Enter your name.
3. **Create room** or **Join room** with a code.
4. Share the room code/link with your friend.
5. Take turns flipping two cards:
   - Match: you score a pair and go again.
   - No match: cards flip back and turn passes.
6. Most pairs wins.

## Notes / limitations

- Rooms are stored in memory; restarting the server clears active rooms.
- The game is designed for 2 players per room.
- Discord is used for invites/notifications, not as the real-time game transport. Real-time play runs through the web app + Socket.IO on the hosted server.
- For a truly "no hosted server" setup, Discord-only relay would be possible but slow and awkward; this project intentionally uses the more playable hosted model you selected.
