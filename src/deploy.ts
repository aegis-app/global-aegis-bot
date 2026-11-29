// ==========================================
// 🚀 Global command registration
// ==========================================
// 📌 Registration runs on every startup from the ClientReady
// handler (see src/index.ts) so a fresh deploy can never come up
// with zero commands. This module is also runnable standalone
// (npm run deploy) to register without starting the bot.

import { pathToFileURL } from "node:url";
import { REST, Routes } from "discord.js";
import { buildCommandsJson } from "./commands.js";
import { loadConfig } from "./config.js";

// 📣 PUT the full command set to Discord and return how many
// commands were registered. The application id is resolved from
// the token via /applications/@me.
export async function registerCommands(token: string): Promise<number> {
  const rest = new REST({ version: "10" }).setToken(token);
  const app = (await rest.get(Routes.currentApplication())) as { id: string };
  const body = buildCommandsJson();
  await rest.put(Routes.applicationCommands(app.id), { body });
  return body.length;
}

async function main(): Promise<void> {
  const config = loadConfig();
  const count = await registerCommands(config.discordToken);
  console.log(`Registered ${count} global commands.`);
}

// 🏃 Standalone entry point only — importing this module (as
// src/index.ts does) must not register anything by itself.
const isDirectRun = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
