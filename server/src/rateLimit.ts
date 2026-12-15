import type { NextFunction, Request, Response } from 'express';
import { config } from './config';

interface Bucket {
  count: number;
  resetAt: number;
}

const MAX_KEYS = 10_000;

/** Small in-memory fixed-window counter. Resets on restart, which is fine for brute-force throttling. */
export class RateLimiter {
  private buckets = new Map<string, Bucket>();

  constructor(private readonly max: number, private readonly windowMs: number) {
    setInterval(() => this.sweep(), 5 * 60_000).unref();
  }

  private live(key: string): Bucket | undefined {
    const b = this.buckets.get(key);
    if (b && b.resetAt <= Date.now()) {
      this.buckets.delete(key);
      return undefined;
    }
    return b;
  }

  /** Seconds until the key may try again, or 0 if it isn't blocked. */
  blockedFor(key: string): number {
    const b = this.live(key);
    return b && b.count >= this.max ? Math.ceil((b.resetAt - Date.now()) / 1000) : 0;
  }

  record(key: string): void {
    const b = this.live(key);
    if (b) {
      b.count++;
      return;
    }
    if (this.buckets.size >= MAX_KEYS) {
      // Evict the oldest entry (Map keeps insertion order) so a flood of unique keys can't grow memory unbounded.
      const oldest = this.buckets.keys().next().value;
      if (oldest !== undefined) this.buckets.delete(oldest);
    }
    this.buckets.set(key, { count: 1, resetAt: Date.now() + this.windowMs });
  }

  clear(key: string): void {
    this.buckets.delete(key);
  }

  private sweep(): void {
    const now = Date.now();
    for (const [k, b] of this.buckets) if (b.resetAt <= now) this.buckets.delete(k);
  }
}

export function retryText(seconds: number): string {
  const mins = Math.max(1, Math.ceil(seconds / 60));
  return `${mins} minute${mins === 1 ? '' : 's'}`;
}

export function clientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

/** Counts every request from an IP (for token-guessable public routes) and answers 429 once over the limit. */
export function limitByIp(max: number, windowMs: number) {
  const limiter = new RateLimiter(max, windowMs);
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = clientIp(req);
    const wait = limiter.blockedFor(key);
    if (wait > 0) {
      res.set('Retry-After', String(wait));
      res.status(429).json({ error: `Too many requests. Try again in ${retryText(wait)}.` });
      return;
    }
    limiter.record(key);
    next();
  };
}

let warnedProxy = false;
/**
 * Behind a reverse proxy without TRUST_PROXY, every client shares the proxy's IP, so per-IP limits
 * would throttle everyone together. Log once when a forwarded header shows up in that situation.
 */
export function warnIfProxyUntrusted(req: Request, _res: Response, next: NextFunction): void {
  if (!warnedProxy && !config.trustProxy && req.headers['x-forwarded-for']) {
    warnedProxy = true;
    console.warn(
      '[security] Requests carry X-Forwarded-For but TRUST_PROXY is not set — all clients appear to share the proxy IP, ' +
        'so per-IP rate limits are shared. Set TRUST_PROXY=1 if Stormsmith sits behind exactly one reverse proxy.'
    );
  }
  next();
}
