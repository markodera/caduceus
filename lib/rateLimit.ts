// Lightweight per-visitor fixed-window rate limiter matching the hardening pattern in AI Connect's Next.js example.

interface Bucket {
  count: number;
  resetAt: number;
}

export interface RateLimitDecision {
  ok: boolean;
  retryAfterSeconds: number;
}

export function createRateLimit({ limit, windowMs }: { limit: number; windowMs: number }) {
  const buckets = new Map<string, Bucket>();

  return function check(key: string, now = Date.now()): RateLimitDecision {
    const current = buckets.get(key);
    if (!current || now >= current.resetAt) {
      // Keep the map bounded in long-lived dev or single-node processes.
      if (buckets.size > 2000) {
        for (const [entryKey, entry] of buckets) {
          if (now >= entry.resetAt) {
            buckets.delete(entryKey);
          }
        }
      }
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return { ok: true, retryAfterSeconds: 0 };
    }
    if (current.count >= limit) {
      return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)) };
    }
    current.count += 1;
    return { ok: true, retryAfterSeconds: 0 };
  };
}

export function visitorAddress(headers: Headers): string {
  return headers.get('x-real-ip')?.trim()
    || headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || 'local';
}

export function tooManyRequests(retryAfterSeconds: number): Response {
  return Response.json(
    { error: 'Too many requests. Wait a moment and try again.' },
    { status: 429, headers: { 'Retry-After': String(retryAfterSeconds) } },
  );
}
