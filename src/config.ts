// ==========================================
// ⚙️ Configuration (environment variables)
// ==========================================
// 📌 All environment reading lives here (Aegis Bot common
// spec). Secrets come from the environment only (.env locally,
// the server environment in production) and are never hardcoded
// or logged. Required: DISCORD_TOKEN, A2S_TOKEN. Optional:
// A2S_BASE_URL (default http://localhost:8730) and
// SUBSCRIPTIONS_FILE (default data/subscriptions.json);
// SUBSCRIPTIONS_PATH is still honoured as a deprecated alias.

export interface Config {
  discordToken: string;
  a2sBaseUrl: string;
  a2sToken: string;
  subscriptionsFile: string;
}

export const DEFAULT_A2S_BASE_URL = "http://localhost:8730";
export const DEFAULT_SUBSCRIPTIONS_FILE = "data/subscriptions.json";

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const discordToken = env.DISCORD_TOKEN?.trim();
  const a2sToken = env.A2S_TOKEN?.trim();
  const missing: string[] = [];
  if (!discordToken) missing.push("DISCORD_TOKEN");
  if (!a2sToken) missing.push("A2S_TOKEN");
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  }
  // 🌐 Optional, with the hub's local default; trailing slashes
  // are stripped so path joins stay exact.
  const a2sBaseUrl = (env.A2S_BASE_URL?.trim() || DEFAULT_A2S_BASE_URL).replace(/\/+$/, "");
  // 🗄️ SUBSCRIPTIONS_FILE is the canonical name (B-5). The old
  // SUBSCRIPTIONS_PATH is read only when the new name is unset,
  // so existing deployments keep working during the migration.
  const subscriptionsFile =
    env.SUBSCRIPTIONS_FILE?.trim() || env.SUBSCRIPTIONS_PATH?.trim() || DEFAULT_SUBSCRIPTIONS_FILE;
  return { discordToken: discordToken!, a2sBaseUrl, a2sToken: a2sToken!, subscriptionsFile };
}
