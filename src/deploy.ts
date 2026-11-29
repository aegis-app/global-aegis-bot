// ==========================================
// 🚀 Global command registration
// ==========================================
// 📌 Run once (npm run deploy) after creating the Discord
// application, and again whenever command definitions change.

import { REST, Routes } from "discord.js";
import { buildCommandsJson } from "./commands.js";
import { loadConfig } from "./config.js";

async function main(): Promise<void> {
  const config = loadConfig();
  const rest = new REST({ version: "10" }).setToken(config.discordToken);
  // The application id is resolved from the token via /applications/@me.
  const app = (await rest.get(Routes.currentApplication())) as { id: string };
  await rest.put(Routes.applicationCommands(app.id), { body: buildCommandsJson() });
  console.log(`Registered ${buildCommandsJson().length} global commands for application ${app.id}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
