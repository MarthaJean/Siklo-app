export type RateLimitCheck = (key: string) => {
  allowed: boolean;
  retryAfterSeconds: number;
};

const MAX_TRACKED_KEYS = 5_000;

/**
 * Sliding-window limiter held in memory. On serverless hosting each warm
 * instance counts separately, so this is a brake on bursts and runaway clients,
 * not a hard quota. The provider's own account limits remain the ceiling.
 */
export const createRateLimiter = (options: {
  limit: number;
  windowMs: number;
  now?: () => number;
}): RateLimitCheck => {
  const now = options.now ?? Date.now;
  const hits = new Map<string, number[]>();

  return (key) => {
    const current = now();
    const recent = (hits.get(key) ?? []).filter((at) => current - at < options.windowMs);

    if (recent.length >= options.limit) {
      hits.set(key, recent);
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((recent[0] + options.windowMs - current) / 1000)),
      };
    }

    recent.push(current);
    hits.delete(key);
    hits.set(key, recent);
    if (hits.size > MAX_TRACKED_KEYS) {
      const oldest = hits.keys().next().value;
      if (oldest !== undefined) hits.delete(oldest);
    }
    return { allowed: true, retryAfterSeconds: 0 };
  };
};
