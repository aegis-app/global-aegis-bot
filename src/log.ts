// ==========================================
// 📝 Central logger
// ==========================================
// 📌 Aegis Bot common spec: every log line has the form
// "[<ISO time>] [<component>] <message>", so logs from several
// bots can be lined up by time and told apart by component.
// Message language is the product language (English here).
// Tokens and other secrets are never passed to the logger.

export function formatLogLine(component: string, message: string, now: Date = new Date()): string {
  return `[${now.toISOString()}] [${component}] ${message}`;
}

export function logInfo(component: string, message: string): void {
  console.log(formatLogLine(component, message));
}

export function logError(component: string, message: string): void {
  console.error(formatLogLine(component, message));
}
