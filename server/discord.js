import {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  Events,
} from "discord.js";

let client = null;
let webhookUrl = null;
let publicUrl = null;
let gameManager = null;

export async function initDiscord(manager, opts = {}) {
  gameManager = manager;
  webhookUrl = opts.webhookUrl || process.env.DISCORD_WEBHOOK_URL || "";
  publicUrl = (opts.publicUrl || process.env.PUBLIC_URL || "").replace(/\/$/, "");

  const token = opts.token || process.env.DISCORD_TOKEN;
  const clientId = opts.clientId || process.env.DISCORD_CLIENT_ID;
  const guildId = opts.guildId || process.env.DISCORD_GUILD_ID;

  if (!token) {
    console.log("[discord] DISCORD_TOKEN not set; bot disabled. Webhook:", webhookUrl ? "enabled" : "disabled");
    return null;
  }

  client = new Client({ intents: [GatewayIntentBits.Guilds] });

  client.once(Events.ClientReady, (c) => {
    console.log(`[discord] Logged in as ${c.user.tag}`);
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isChatInputCommand()) return;
    if (interaction.commandName !== "memory") return;

    const sub = interaction.options.getSubcommand();
    if (sub !== "create") {
      await interaction.reply({ content: "Unknown subcommand.", ephemeral: true });
      return;
    }

    try {
      const room = gameManager.createRoom();
      const link = publicUrl ? `${publicUrl}/?room=${room.id}` : `Room code: ${room.id}`;
      const content = publicUrl
        ? `🃏 **Memory Match room created!**\nRoom: \`${room.id}\`\nJoin: ${link}`
        : `🃏 **Memory Match room created!**\nRoom code: \`${room.id}\`\nSet PUBLIC_URL on the server to include a join link.`;

      await interaction.reply({ content });

      if (webhookUrl) {
        await sendWebhook({
          content: `New game room \`${room.id}\` created by ${interaction.user.username}. ${publicUrl ? `Join: ${publicUrl}/?room=${room.id}` : ""}`,
        }).catch(() => {});
      }
    } catch (err) {
      console.error("[discord] command error", err);
      const msg = "Failed to create room.";
      if (interaction.replied || interaction.deferred) await interaction.followUp({ content: msg, ephemeral: true });
      else await interaction.reply({ content: msg, ephemeral: true });
    }
  });

  await registerCommands(token, clientId, guildId);
  await client.login(token);
  return client;
}

async function registerCommands(token, clientId, guildId) {
  if (!clientId) {
    console.warn("[discord] DISCORD_CLIENT_ID not set; slash commands not registered.");
    return;
  }
  const command = new SlashCommandBuilder()
    .setName("memory")
    .setDescription("Memory Match game")
    .addSubcommand((sub) =>
      sub.setName("create").setDescription("Create a new memory game room and get a join link")
    )
    .toJSON();

  const rest = new REST({ version: "10" }).setToken(token);
  try {
    if (guildId) {
      await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: [command] });
      console.log(`[discord] Registered guild commands for ${guildId}`);
    } else {
      await rest.put(Routes.applicationCommands(clientId), { body: [command] });
      console.log("[discord] Registered global commands (may take up to an hour to appear)");
    }
  } catch (err) {
    console.error("[discord] Failed to register commands:", err?.message || err);
  }
}

export async function sendWebhook(payload) {
  const url = webhookUrl || process.env.DISCORD_WEBHOOK_URL;
  if (!url) return;
  const body = typeof payload === "string" ? { content: payload } : payload;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Webhook failed: ${res.status} ${text}`);
  }
}

export async function notifyGameEnd(room) {
  const winner = room.winner;
  let result = "Game over!";
  if (winner?.type === "win") {
    const p = winner.player || winner;
    result = `🏆 **${p.name}** wins with ${p.score} pairs!`;
  } else if (winner?.type === "tie") {
    const players = winner.players || [];
    const names = winner.names || players.map((p) => p.name);
    const score = winner.score ?? players[0]?.score ?? 0;
    result = `🤝 Tie! ${names.join(" & ")} (${score} pairs each)`;
  }

  const scoreline = room.players.map((p) => `${p.name}: ${p.score}`).join(" vs ");
  const content = `🃏 Memory Match room \`${room.id}\` finished. ${scoreline}. ${result}`;
  await sendWebhook({ content }).catch((err) => console.error("[discord] webhook error", err?.message || err));
}
