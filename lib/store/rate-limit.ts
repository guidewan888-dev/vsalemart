import { createHash } from "node:crypto";

// Fixed-window counter held in the server process. On serverless hosting each
// instance counts separately, so this slows a burst from one client rather than
// enforcing a global quota; platform firewall rules remain the outer defence.
const windows = new Map<string, { count: number; resetAt: number }>();
const MAX_KEYS = 20000;

export function clientKey(headers: Headers) {
  const token = headers.get("authorization");
  if (token) return "u:" + createHash("sha256").update(token).digest("base64url").slice(0, 22);
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return "ip:" + (forwarded || headers.get("x-real-ip") || "unknown");
}

/** Returns seconds to wait when the caller is over the limit, otherwise 0. */
export function overLimit(key: string, limit: number, windowMs = 60000, now = Date.now()) {
  const entry = windows.get(key);
  if (!entry || entry.resetAt <= now) {
    if (windows.size >= MAX_KEYS)
      for (const [k, v] of windows) if (v.resetAt <= now) windows.delete(k);
    if (windows.size >= MAX_KEYS) windows.clear();
    windows.set(key, { count: 1, resetAt: now + windowMs });
    return 0;
  }
  entry.count += 1;
  return entry.count > limit ? Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) : 0;
}
