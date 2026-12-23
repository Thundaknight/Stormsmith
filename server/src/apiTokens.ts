import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { findApiTokenByHash, touchApiToken } from './db';
import { clientIp, RateLimiter, retryText } from './rateLimit';
import type { ApiToken } from './types';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      apiToken?: ApiToken;
    }
  }
}

const PREFIX = 'ssk_';

/** The secret is returned once, to be shown to the admin; only its hash is ever stored. */
export function generateApiToken(): { secret: string; hash: string; hint: string } {
  const secret = PREFIX + crypto.randomBytes(32).toString('base64url');
  return { secret, hash: hashApiToken(secret), hint: `${secret.slice(0, 8)}…` };
}

// Unsalted SHA-256 is enough here: unlike a password, the input is 256 random bits.
export function hashApiToken(secret: string): string {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

// Only wrong tokens are counted and refused. A right one always works, so a client that polled with an old
// token isn't still locked out once it has the new one.
const failures = new RateLimiter(20, 15 * 60_000);

/** Requires an API token (created on the API Tokens page). Sign-in tokens don't work here, and API tokens don't work anywhere else. */
export function requireApiToken(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  const secret = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const token = secret.startsWith(PREFIX) ? findApiTokenByHash(hashApiToken(secret)) : undefined;
  if (!token) {
    const ip = clientIp(req);
    const wait = failures.blockedFor(ip);
    if (wait > 0) {
      res.set('Retry-After', String(wait));
      res.status(429).json({ error: `Too many failed attempts. Try again in ${retryText(wait)}.` });
      return;
    }
    failures.record(ip);
    res.status(401).json({ error: 'Missing or invalid API token' });
    return;
  }
  touchApiToken(token.id);
  req.apiToken = token;
  next();
}
