import jwt from 'jsonwebtoken';
import { config, discordEnvConfigured } from './config';
import type { DiscordConfig } from './types';

/**
 * Discord OAuth2 (Authorization Code grant) for signing into the Stormsmith
 * web app itself — separate from the bot's own token, which authenticates
 * the bot user for the status embed and slash commands.
 *
 * The `state` param doubles as CSRF protection and an intent carrier: it's a
 * short-lived JWT (signed with the same secret as session tokens) so the
 * callback can distinguish a fresh login/signup from a "link Discord to my
 * existing account" request without needing a server-side session store.
 */

/** `redirectUri` is the exact URI sent to Discord at authorize time; the token exchange must repeat it verbatim. */
export type OAuthState =
  | { purpose: 'login'; redirectUri?: string }
  | { purpose: 'link'; userId: number; redirectUri?: string };

/** Saved redirect URIs (one per line in the single DB column, so a legacy single value still works). */
export function parseRedirectUris(cfg: Pick<DiscordConfig, 'oauth_redirect_uri'>): string[] {
  const out: string[] = [];
  for (const line of (cfg.oauth_redirect_uri || '').split(/[\r\n]+/)) {
    const u = line.trim();
    if (u && !out.includes(u)) out.push(u);
  }
  return out;
}

/** Validates a user-supplied list; returns the cleaned list or an error message. */
export function validateRedirectUris(input: unknown): { uris: string[] } | { error: string } {
  if (!Array.isArray(input)) return { error: 'Redirect URIs must be a list' };
  const uris: string[] = [];
  for (const raw of input) {
    const u = String(raw).trim();
    if (!u) continue;
    let parsed: URL;
    try {
      parsed = new URL(u);
    } catch {
      return { error: `Not a valid URL: ${u.slice(0, 100)}` };
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return { error: `Redirect URIs must be http(s): ${u.slice(0, 100)}` };
    if (parsed.hash) return { error: `Redirect URIs cannot contain a #fragment: ${u.slice(0, 100)}` };
    if (!uris.includes(u)) uris.push(u);
  }
  if (uris.length > 10) return { error: 'At most 10 redirect URIs are allowed' };
  return { uris };
}

/**
 * Chooses which saved redirect URI to use: the one on the same origin the user is currently visiting, so a
 * LAN address and a public domain can both be registered. Only ever returns a saved value (the request's
 * Host header just selects among them), and falls back to the first when none matches.
 */
export function pickRedirectUri(cfg: DiscordConfig, requestOrigin: string): string {
  const uris = parseRedirectUris(cfg);
  const origin = requestOrigin.toLowerCase();
  const match = uris.find((u) => {
    try {
      return new URL(u).origin === origin;
    } catch {
      return false;
    }
  });
  return match ?? uris[0] ?? '';
}

export function signOAuthState(payload: OAuthState): string {
  return jwt.sign(payload, config.jwtSecret, { expiresIn: '10m' });
}

export function verifyOAuthState(state: string): OAuthState | null {
  try {
    return jwt.verify(state, config.jwtSecret) as OAuthState;
  } catch {
    return null;
  }
}

/**
 * Discord web sign-in is on exactly when DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET are set in the
 * environment and a redirect URI has been saved in settings. The database no longer holds credentials.
 */
export function isDiscordOAuthEnabled(cfg: DiscordConfig): boolean {
  return discordEnvConfigured() && parseRedirectUris(cfg).length > 0;
}

export function buildAuthorizeUrl(redirectUri: string, state: string): string {
  const params = new URLSearchParams({
    client_id: config.discordClientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'identify',
    state,
    prompt: 'consent',
  });
  return `https://discord.com/oauth2/authorize?${params.toString()}`;
}

export async function exchangeCodeForToken(redirectUri: string, code: string): Promise<string> {
  const res = await fetch('https://discord.com/api/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.discordClientId,
      client_secret: config.discordClientSecret,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Discord token exchange failed (HTTP ${res.status})`);
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) throw new Error('Discord did not return an access token');
  return data.access_token;
}

export interface DiscordIdentity {
  id: string;
  username: string;
  global_name: string | null;
}

export async function fetchDiscordIdentity(accessToken: string): Promise<DiscordIdentity> {
  const res = await fetch('https://discord.com/api/users/@me', {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Failed to fetch Discord identity (HTTP ${res.status})`);
  return res.json();
}
