import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";

interface UserSession {
  messages: ChatCompletionMessageParam[];
  mode: "detailed" | "concise";
  lastActive: number;
  lastBotMessageId?: number;
  lastUserMessageId?: number;
}

const sessions = new Map<number, UserSession>();
export const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

/** Pure expiry check, exported for tests: a session is stale when its last activity is older than the TTL. */
export function isSessionExpired(lastActive: number, now: number = Date.now()): boolean {
  return now - lastActive > SESSION_TTL_MS;
}

export function getSessionCount(): number {
  return sessions.size;
}

export function getSession(userId: number): UserSession {
  const existing = sessions.get(userId);
  if (existing) {
    existing.lastActive = Date.now();
    return existing;
  }
  const session: UserSession = {
    messages: [],
    mode: "detailed",
    lastActive: Date.now(),
  };
  sessions.set(userId, session);
  return session;
}

export function clearSession(userId: number): void {
  sessions.delete(userId);
}

/**
 * Remove every active session (all users). Used by the admin-only /clearall
 * command. Returns the number of sessions removed. In-memory only: sessions
 * are per-process, so a restart clears them too.
 */
export function clearAllSessions(): number {
  const count = sessions.size;
  sessions.clear();
  return count;
}

export function setMode(userId: number, mode: "detailed" | "concise"): void {
  const session = getSession(userId);
  session.mode = mode;
}

export function setLastBotMessage(userId: number, messageId: number): void {
  const session = getSession(userId);
  session.lastBotMessageId = messageId;
}

export function getLastBotMessageId(userId: number): number | undefined {
  return sessions.get(userId)?.lastBotMessageId;
}

export function addMessage(
  userId: number,
  role: "user" | "assistant",
  content: string,
): void {
  const session = getSession(userId);
  session.messages.push({ role, content });
  // Keep last 40 messages to avoid token overflow
  if (session.messages.length > 40) {
    session.messages = session.messages.slice(-40);
  }
}

// Cleanup stale sessions every 30 minutes
setInterval(() => {
  const now = Date.now();
  for (const [userId, session] of sessions.entries()) {
    if (isSessionExpired(session.lastActive, now)) {
      sessions.delete(userId);
    }
  }
}, 30 * 60 * 1000);
