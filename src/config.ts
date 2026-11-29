// ==========================================
// ⚙️ Configuration (environment variables)
// ==========================================
// 📌 Secrets come from the environment only (.env locally, the
// server environment in production). Nothing is hardcoded.

export interface Config {
  discordToken: string;
  a2sBaseUrl: string;
  a2sToken: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const discordToken = env.DISCORD_TOKEN?.trim();
  const a2sBaseUrl = env.A2S_BASE_URL?.trim();
  const a2sToken = env.A2S_TOKEN?.trim();
  const missing: string[] = [];
  if (!discordToken) missing.push("DISCORD_TOKEN");
  if (!a2sBaseUrl) missing.push("A2S_BASE_URL");
  if (!a2sToken) missing.push("A2S_TOKEN");
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  }
  return { discordToken: discordToken!, a2sBaseUrl: a2sBaseUrl!, a2sToken: a2sToken! };
}
