// ==========================================
// 🚀 Global Aegis — entry point
// ==========================================
// 📌 Wiring only: config → subscription store → A.A.S intake →
// dedupe → stale guard → subscription filter → Discord delivery,
// plus slash command handling and the presence loop.

import { Client, EmbedBuilder, Events, GatewayIntentBits } from "discord.js";
import { A2sClient, DedupeTracker } from "./a2s.js";
import { canManageChannels, HELP_TEXT } from "./commands.js";
import { loadConfig } from "./config.js";
import { registerCommands } from "./deploy.js";
import { buildAlertEmbed, buildTestEvent, FOOTER_TEXT, magnitudeLabel } from "./embeds.js";
import { QuakeGuard, QuakeJournal } from "./guard.js";
import { logError, logInfo } from "./log.js";
import { startPresence } from "./presence.js";
import { classifyRegion, REGION_NAMES, type RegionId } from "./regions.js";
import { SubscriptionStore, type Subscription } from "./store.js";
import { asForeignQuake, quakeOriginMs, type QuakeEvent } from "./types.js";

const STORE_PATH = process.env.SUBSCRIPTIONS_PATH ?? "data/subscriptions.json";

async function main(): Promise<void> {
  const config = loadConfig();

  const store = new SubscriptionStore(STORE_PATH);
  store.load();
  logInfo("main", `loaded ${store.count} subscription(s)`);

  const dedupe = new DedupeTracker();
  const guard = new QuakeGuard();
  const journal = new QuakeJournal();
  let foreignEventsSeen = 0;

  const client = new Client({ intents: [GatewayIntentBits.Guilds] });

  // 📣 Deliver one alert embed to one subscribed channel.
  async function deliver(sub: Subscription, event: QuakeEvent): Promise<void> {
    try {
      const channel = await client.channels.fetch(sub.channelId);
      if (channel && channel.isTextBased() && "send" in channel) {
        await channel.send({ embeds: [buildAlertEmbed(event)] });
      }
    } catch (err) {
      logError("notify", `failed to post to channel ${sub.channelId}: ${(err as Error).message}`);
    }
  }

  // 🌊 The intake pipeline for one raw A.A.S payload.
  function handleEvent(raw: unknown): void {
    const quake = asForeignQuake(raw);
    if (!quake) return;
    if (!dedupe.isNew(quake)) return;
    dedupe.mark(quake);
    foreignEventsSeen++;
    journal.record(quake);
    if (guard.apply(quake) !== "notify") return;
    for (const sub of store.matching(quake)) {
      void deliver(sub, quake);
    }
  }

  // 🌱 Baseline recording for startup seeding (never notifies).
  function recordBaseline(raw: unknown): void {
    const quake = asForeignQuake(raw);
    if (!quake) return;
    dedupe.mark(quake);
    guard.recordBaseline(quake);
    journal.record(quake);
  }

  const a2s = new A2sClient({
    baseUrl: config.a2sBaseUrl,
    token: config.a2sToken,
    onEvent: handleEvent,
    // 📥 The first connection's pre-ready replay is baselined
    // exactly like the REST seed, so events the seed's 200-event
    // window missed still never alert on startup (B-2).
    onReplay: recordBaseline,
    onConnectionChange: (connected) => logInfo("a2s", connected ? "connected" : "disconnected"),
  });

  // ------------------------------------------
  // ⌨️ Slash commands
  // ------------------------------------------
  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isChatInputCommand()) return;
    try {
      // 🔐 Runtime half of the permission double gate (B-4): the
      // definition-side Manage Channels gate is re-checked here.
      if (
        (interaction.commandName === "subscribe" || interaction.commandName === "unsubscribe" || interaction.commandName === "test") &&
        !canManageChannels(interaction.memberPermissions)
      ) {
        await interaction.reply({ content: "You need the Manage Channels permission to use this command.", ephemeral: true });
        return;
      }
      switch (interaction.commandName) {
        case "subscribe": {
          if (!interaction.guildId || !interaction.channelId) {
            await interaction.reply({ content: "This command can only be used in a server channel.", ephemeral: true });
            return;
          }
          const minMagnitude = interaction.options.getNumber("min_magnitude") ?? undefined;
          const region = (interaction.options.getString("region") ?? undefined) as RegionId | "all" | undefined;
          const sub = store.upsert({ guildId: interaction.guildId, channelId: interaction.channelId, minMagnitude, region });
          await interaction.reply({
            content: `Subscribed this channel to worldwide earthquake alerts (min magnitude M${sub.minMagnitude.toFixed(1)}, region: ${sub.region === "all" ? "All regions" : REGION_NAMES[sub.region]}).`,
            ephemeral: true,
          });
          break;
        }
        case "unsubscribe": {
          const removed = store.remove(interaction.channelId);
          await interaction.reply({
            content: removed ? "Removed this channel's subscription." : "This channel has no subscription.",
            ephemeral: true,
          });
          break;
        }
        case "subscriptions": {
          if (!interaction.guildId) {
            await interaction.reply({ content: "This command can only be used in a server.", ephemeral: true });
            return;
          }
          const subs = store.forGuild(interaction.guildId);
          if (subs.length === 0) {
            await interaction.reply({ content: "No subscriptions in this server yet.", ephemeral: true });
            return;
          }
          const lines = subs.map(
            (s) => `<#${s.channelId}> — M${s.minMagnitude.toFixed(1)}+, ${s.region === "all" ? "All regions" : REGION_NAMES[s.region]}`,
          );
          await interaction.reply({ content: `**Subscriptions in this server**\n${lines.join("\n")}`, ephemeral: true });
          break;
        }
        case "latest": {
          const events = journal.latest(10);
          if (events.length === 0) {
            await interaction.reply({ content: "No worldwide earthquakes seen yet.", ephemeral: true });
            return;
          }
          const lines = events.map((e) => {
            const originMs = quakeOriginMs(e);
            const when = originMs !== null ? `<t:${Math.floor(originMs / 1000)}:R>` : (e.originTime ?? e.time);
            const region = REGION_NAMES[classifyRegion(e.lat, e.lon)];
            return `**${magnitudeLabel(e.magnitude)}** — ${e.hypocenter} (${region}, ${when})`;
          });
          const embed = new EmbedBuilder()
            .setTitle("Latest worldwide earthquakes")
            .setDescription(lines.join("\n"))
            .setFooter({ text: FOOTER_TEXT });
          await interaction.reply({ embeds: [embed], ephemeral: true });
          break;
        }
        case "status": {
          const embed = new EmbedBuilder()
            .setTitle("Global Aegis status")
            .addFields(
              { name: "A.A.S connection", value: a2s.connected ? "Connected" : "Reconnecting", inline: true },
              { name: "Events received", value: String(a2s.eventsReceived), inline: true },
              { name: "Foreign quakes seen", value: String(foreignEventsSeen), inline: true },
              { name: "Subscriptions", value: String(store.count), inline: true },
            )
            .setFooter({ text: FOOTER_TEXT });
          await interaction.reply({ embeds: [embed], ephemeral: true });
          break;
        }
        case "test": {
          const channel = interaction.channel;
          if (channel && channel.isTextBased() && "send" in channel) {
            await channel.send({ embeds: [buildAlertEmbed(buildTestEvent())] });
            await interaction.reply({ content: "Posted a test alert to this channel.", ephemeral: true });
          } else {
            await interaction.reply({ content: "Could not post to this channel.", ephemeral: true });
          }
          break;
        }
        case "help": {
          await interaction.reply({ content: HELP_TEXT, ephemeral: true });
          break;
        }
      }
    } catch (err) {
      logError("commands", `command ${interaction.commandName} failed: ${(err as Error).message}`);
      if (interaction.isRepliable() && !interaction.replied) {
        await interaction.reply({ content: "Something went wrong handling that command.", ephemeral: true }).catch(() => {});
      }
    }
  });

  // 🛑 Graceful shutdown, mirroring A.E.G.I.S: stop the intake,
  // disconnect from Discord, and exit 0 so a supervisor restart
  // begins from a clean state.
  const shutdown = () => {
    logInfo("main", "shutting down");
    a2s.stop();
    void client.destroy();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  // 🚀 Startup sequence, in the common Aegis Bot log order:
  // subscriptions loaded (above) → logged in → commands
  // registered → baseline seeded → A.A.S connected.
  await client.login(config.discordToken);
  logInfo("main", `logged in as ${client.user?.tag ?? "unknown"}`);
  startPresence(client, () => a2s.connected);

  // 📣 Register the global commands on every startup so a fresh
  // deploy never silently has zero commands. A failure is logged
  // only — alert delivery must keep flowing without commands.
  try {
    const count = await registerCommands(config.discordToken);
    logInfo("main", `registered ${count} global commands`);
  } catch (err) {
    logError("main", `failed to register global commands: ${(err as Error).message}`);
  }

  // 🌱 Seed from the retained events first so a restart does not
  // re-alert history, then join the live stream.
  try {
    await a2s.seedFromRest(recordBaseline);
    logInfo("a2s", "seeded from retained events");
  } catch (err) {
    logError("a2s", `seeding failed (continuing to stream): ${(err as Error).message}`);
  }
  void a2s.run();
}

main().catch((err) => {
  logError("main", err instanceof Error ? (err.stack ?? err.message) : String(err));
  process.exit(1);
});
