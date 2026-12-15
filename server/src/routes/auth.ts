import { Router } from 'express';
import { hashPassword, requireAuth, signToken, verifyPassword, verifyPasswordDummy, verifyToken } from '../auth';
import { config, isPasswordLoginEnabled } from '../config';
import {
  countUsers, createOAuthUser, createUser, getDiscordConfig, getUserByDiscordId, getUserById, getUserByUsername,
  linkDiscordAccount, unlinkDiscordAccount,
} from '../db';
import { discordBot } from '../discord/bot';
import {
  buildAuthorizeUrl, exchangeCodeForToken, fetchDiscordIdentity, isDiscordOAuthEnabled, parseRedirectUris,
  pickRedirectUri, signOAuthState, verifyOAuthState,
} from '../discordOAuth';
import { notifier } from '../notifier';
import { clientIp, RateLimiter, retryText } from '../rateLimit';
import { asyncRoute } from './helpers';

const router = Router();

/** Origin the browser used to reach Stormsmith (honours TRUST_PROXY for X-Forwarded-Proto). */
function requestOrigin(req: { protocol: string; get(name: string): string | undefined }): string {
  return `${req.protocol}://${req.get('host') || ''}`;
}

// Failed-login throttles: per source IP and per submitted username (so a distributed guess at one account is slowed too).
const WINDOW_MS = 15 * 60_000;
const loginIpFailures = new RateLimiter(10, WINDOW_MS);
const loginUserFailures = new RateLimiter(8, WINDOW_MS);
// Each OAuth callback triggers outbound Discord requests, so cap those per IP as well.
const oauthCallbacks = new RateLimiter(30, 10 * 60_000);

/** Whether first-run setup (creating the initial admin) is needed. */
router.get('/status', (_req, res) => {
  const cfg = getDiscordConfig();
  res.json({
    needsSetup: countUsers() === 0,
    discordOAuthEnabled: isDiscordOAuthEnabled(cfg),
    passwordLoginEnabled: isPasswordLoginEnabled(),
    version: config.version,
  });
});

/**
 * First-run only: create the initial admin account. This remains the only manually-created account.
 * Deliberately NOT gated by ALLOW_PASSWORD_LOGIN — a fresh install has no other way to create its first admin.
 */
router.post('/setup', (req, res) => {
  if (countUsers() > 0) {
    res.status(403).json({ error: 'Setup has already been completed' });
    return;
  }
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || password.length < 8) {
    res.status(400).json({ error: 'Username and a password of at least 8 characters are required' });
    return;
  }
  const user = createUser(username.trim(), hashPassword(password), 'admin');
  res.json({ token: signToken(user), user: { id: user.id, username: user.username, role: user.role } });
});

router.post('/login', asyncRoute(async (req, res) => {
  // Server-side kill switch: checked before touching the DB or bcrypt, so the UI hiding the form is cosmetic only.
  if (!isPasswordLoginEnabled()) {
    res.status(403).json({ error: 'Password sign-in is disabled on this server. Use Discord sign-in.' });
    return;
  }
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string' || !username) {
    res.status(400).json({ error: 'Username and password are required' });
    return;
  }

  const ipKey = clientIp(req);
  const userKey = username.trim().toLowerCase();
  const ipWait = loginIpFailures.blockedFor(ipKey);
  const userWait = loginUserFailures.blockedFor(userKey);
  const wait = Math.max(ipWait, userWait);
  if (wait > 0) {
    // The poster posts a lockout once per window per source, however many blocked attempts follow.
    notifier.notify({ type: 'lockout', scope: ipWait >= userWait ? 'ip' : 'username', username, ip: ipKey });
    res.set('Retry-After', String(wait));
    res.status(429).json({ error: `Too many failed sign-in attempts. Try again in ${retryText(wait)}.` });
    return;
  }

  const user = getUserByUsername(username);
  const ok = user && user.password_hash
    ? await verifyPassword(password, user.password_hash)
    : (await verifyPasswordDummy(password), false);
  if (!user || !ok) {
    loginIpFailures.record(ipKey);
    loginUserFailures.record(userKey);
    notifier.notify({ type: 'failed_login', reason: 'bad_password', username, ip: ipKey, groupKey: ipKey });
    res.status(401).json({ error: 'Invalid username or password' });
    return;
  }
  loginUserFailures.clear(userKey);
  if (user.status !== 'active') {
    res.status(403).json({ error: 'Your account is pending administrator approval' });
    return;
  }
  res.json({ token: signToken(user), user: { id: user.id, username: user.username, role: user.role } });
}));

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

/** Fuller profile info for the Account page (Discord link status, whether a password is set). */
router.get('/account', requireAuth, (req, res) => {
  const user = getUserById(req.user!.userId)!;
  res.json({
    account: {
      username: user.username,
      role: user.role,
      discord_username: user.discord_username,
      has_password: !!user.password_hash,
      password_login_enabled: isPasswordLoginEnabled(),
    },
  });
});

// ---- Discord OAuth (web login) — separate from the bot's own token ----

/** Starts a fresh Discord sign-in/sign-up. */
router.get('/discord/login', (req, res) => {
  const cfg = getDiscordConfig();
  if (!isDiscordOAuthEnabled(cfg)) {
    res.status(400).send('Discord sign-in is not configured.');
    return;
  }
  const redirectUri = pickRedirectUri(cfg, requestOrigin(req));
  res.redirect(buildAuthorizeUrl(redirectUri, signOAuthState({ purpose: 'login', redirectUri })));
});

/**
 * Starts linking Discord to the currently logged-in account. Browser
 * top-level navigations can't carry an Authorization header, so the caller
 * passes their token as a query param here; it's verified once to identify
 * the user, then that identity travels through the signed `state` instead —
 * the callback itself needs no Authorization header at all.
 */
router.get('/discord/link', (req, res) => {
  const payload = verifyToken(String(req.query.token || ''));
  if (!payload) {
    res.status(401).send('Your session has expired. Please sign in again and retry linking Discord.');
    return;
  }
  const cfg = getDiscordConfig();
  if (!isDiscordOAuthEnabled(cfg)) {
    res.status(400).send('Discord sign-in is not configured.');
    return;
  }
  const redirectUri = pickRedirectUri(cfg, requestOrigin(req));
  res.redirect(buildAuthorizeUrl(redirectUri, signOAuthState({ purpose: 'link', userId: payload.userId, redirectUri })));
});

router.get('/discord/callback', asyncRoute(async (req, res) => {
  const ipKey = clientIp(req);
  const wait = oauthCallbacks.blockedFor(ipKey);
  if (wait > 0) {
    res.redirect('/?discordError=' + encodeURIComponent(`Too many sign-in attempts. Try again in ${retryText(wait)}.`));
    return;
  }
  oauthCallbacks.record(ipKey);

  const cfg = getDiscordConfig();
  if (!isDiscordOAuthEnabled(cfg)) {
    res.redirect('/?discordError=' + encodeURIComponent('Discord sign-in is not configured.'));
    return;
  }
  const code = String(req.query.code || '');
  const state = code ? verifyOAuthState(String(req.query.state || '')) : null;
  if (!state) {
    res.redirect('/?discordError=' + encodeURIComponent('Your Discord sign-in request expired. Please try again.'));
    return;
  }

  let identity;
  try {
    // Must repeat the redirect URI used at authorize time. It's signed in `state`, but re-check it's still saved.
    const saved = parseRedirectUris(cfg);
    const redirectUri = state.redirectUri && saved.includes(state.redirectUri) ? state.redirectUri : state.redirectUri ? '' : saved[0];
    if (!redirectUri) throw new Error('The redirect URI used for this sign-in is no longer configured');
    const accessToken = await exchangeCodeForToken(redirectUri, code);
    identity = await fetchDiscordIdentity(accessToken);
  } catch (err: any) {
    res.redirect('/?discordError=' + encodeURIComponent(`Discord sign-in failed: ${err?.message || err}`));
    return;
  }

  if (cfg.oauth_restrict_to_guild && cfg.guild_id) {
    const isMember = await discordBot.isGuildMember(identity.id);
    if (!isMember) {
      notifier.notify({
        type: 'failed_login', reason: 'discord_rejected', username: `${identity.global_name || identity.username} (${identity.id})`,
        ip: ipKey, detail: 'Not a member of the configured guild', groupKey: identity.id,
      });
      res.redirect('/?discordError=' + encodeURIComponent('You must be a member of the Discord server to sign in here.'));
      return;
    }
  }

  const displayName = identity.global_name || identity.username;

  if (state.purpose === 'link') {
    const user = getUserById(state.userId);
    if (!user) {
      res.redirect('/?discordError=' + encodeURIComponent('Account not found.'));
      return;
    }
    const existing = getUserByDiscordId(identity.id);
    if (existing && existing.id !== user.id) {
      res.redirect('/?discordError=' + encodeURIComponent('That Discord account is already linked to a different user.'));
      return;
    }
    linkDiscordAccount(user.id, identity.id, displayName);
    res.redirect('/account?discordLinked=1');
    return;
  }

  // purpose === 'login'
  let user = getUserByDiscordId(identity.id);
  if (!user) {
    user = createOAuthUser(identity.id, displayName);
    notifier.notify({ type: 'pending_signup', username: displayName });
  }
  if (user.status !== 'active') {
    res.redirect('/?discordPending=1');
    return;
  }
  // Fragment, not query string: it is never sent to the server, so the token stays out of proxy/access logs.
  res.redirect('/#discordToken=' + encodeURIComponent(signToken(user)));
}));

/** Removes the Discord link from the current account (blocked if that would leave no way to sign in). */
router.post('/discord/unlink', requireAuth, (req, res) => {
  const user = getUserById(req.user!.userId)!;
  if (!user.password_hash || !isPasswordLoginEnabled()) {
    res.status(400).json({
      error: !user.password_hash
        ? 'Set a password before unlinking Discord, or you would be locked out.'
        : 'Password sign-in is disabled on this server, so unlinking Discord would lock you out.',
    });
    return;
  }
  unlinkDiscordAccount(user.id);
  res.json({ ok: true });
});

export default router;
