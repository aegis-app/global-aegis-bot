// ==========================================
// 📌 Presence
// ==========================================
// 📌 The presence IS the A.A.S connection status display, in the
// same style as A.E.G.I.S: "A.A.S Global | {ping}ms | Connected".
// Because the presence carries connection state, this bot is
// exempt from the fleet presence cycle (see DESIGN.md).

import { ActivityType, type Client } from "discord.js";

export function presenceText(pingMs: number, a2sConnected: boolean): string {
  return `A.A.S Global | ${pingMs}ms | ${a2sConnected ? "Connected" : "Reconnecting"}`;
}

export function startPresence(client: Client, isConnected: () => boolean, intervalMs = 60000): NodeJS.Timeout {
  const update = () => {
    if (!client.user) return;
    client.user.setActivity(presenceText(Math.max(0, Math.round(client.ws.ping)), isConnected()), {
      type: ActivityType.Watching,
    });
  };
  update();
  const timer = setInterval(update, intervalMs);
  timer.unref();
  return timer;
}
