// ==========================================
// ⌨️ Slash command definitions
// ==========================================
// 📌 Global commands, English. /subscribe, /unsubscribe and /test
// change server state (or post into the channel), so they carry
// the Manage Channels default member permission AND are re-checked
// at runtime in the handler — the definition-side gate alone does
// not cover stale registrations or other entry paths (Aegis Bot
// common spec, B-4). The read-only commands are open to everyone.

// 🔐 Runtime half of the double gate: does this member hold
// Manage Channels in the current channel context?
export function canManageChannels(
  memberPermissions: Readonly<{ has: (permission: bigint) => boolean }> | null | undefined,
): boolean {
  return memberPermissions?.has(PermissionFlagsBits.ManageChannels) ?? false;
}

import { PermissionFlagsBits, SlashCommandBuilder, SlashCommandOptionsOnlyBuilder } from "discord.js";
import { REGION_IDS, REGION_NAMES } from "./regions.js";

export function buildCommands(): (SlashCommandBuilder | SlashCommandOptionsOnlyBuilder)[] {
  const regionChoices = [
    { name: "All regions", value: "all" },
    ...REGION_IDS.filter((id) => id !== "other").map((id) => ({ name: REGION_NAMES[id], value: id })),
    { name: "Other", value: "other" },
  ];

  const subscribe = new SlashCommandBuilder()
    .setName("subscribe")
    .setDescription("Subscribe this channel to worldwide earthquake alerts")
    .addNumberOption((opt) =>
      opt
        .setName("min_magnitude")
        .setDescription("Minimum magnitude to notify (default 5.0)")
        .setMinValue(0)
        .setMaxValue(10)
        .setRequired(false),
    )
    .addStringOption((opt) =>
      opt
        .setName("region")
        .setDescription("Only notify quakes in this region (default: all regions)")
        .addChoices(...regionChoices)
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels);

  const unsubscribe = new SlashCommandBuilder()
    .setName("unsubscribe")
    .setDescription("Remove this channel's earthquake alert subscription")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels);

  const subscriptions = new SlashCommandBuilder()
    .setName("subscriptions")
    .setDescription("List this server's earthquake alert subscriptions");

  const latest = new SlashCommandBuilder()
    .setName("latest")
    .setDescription("Show the most recent worldwide earthquakes seen by Global Aegis");

  const status = new SlashCommandBuilder()
    .setName("status")
    .setDescription("Show the A.A.S connection state and bot counters");

  const test = new SlashCommandBuilder()
    .setName("test")
    .setDescription("Post a labelled test alert to this channel")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels);

  const help = new SlashCommandBuilder().setName("help").setDescription("Show how to use Global Aegis");

  return [subscribe, unsubscribe, subscriptions, latest, status, test, help];
}

export function buildCommandsJson(): unknown[] {
  return buildCommands().map((c) => c.toJSON());
}
