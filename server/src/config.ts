import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const dataDir = process.env.DATA_DIR || path.join(process.cwd(), 'data');
fs.mkdirSync(dataDir, { recursive: true });

// JWT secret: use env var if set, otherwise generate once and persist alongside the DB
function loadJwtSecret(): string {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const secretFile = path.join(dataDir, '.jwt-secret');
  if (fs.existsSync(secretFile)) return fs.readFileSync(secretFile, 'utf8').trim();
  const secret = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretFile, secret, { mode: 0o600 });
  return secret;
}

// Migrate data from installs of the pre-rename "server-manager" image
function resolveDbFile(): string {
  const dbFile = path.join(dataDir, 'stormsmith.db');
  const legacy = path.join(dataDir, 'server-manager.db');
  if (!fs.existsSync(dbFile) && fs.existsSync(legacy)) {
    for (const suffix of ['', '-wal', '-shm']) {
      if (fs.existsSync(legacy + suffix)) fs.renameSync(legacy + suffix, dbFile + suffix);
    }
  }
  return dbFile;
}

// Read directly from package.json (copied into the image alongside dist/) so the version
// shown in the UI always matches what's actually running, not a value baked in at build time.
function loadVersion(): string {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../package.json'), 'utf8'));
    return pkg.version || 'unknown';
  } catch {
    return 'unknown';
  }
}

/** Parses an env boolean; returns undefined when unset/blank so callers can apply a derived default. */
function envFlag(name: string): boolean | undefined {
  const v = (process.env[name] || '').trim().toLowerCase();
  if (!v) return undefined;
  return ['1', 'true', 'yes', 'on'].includes(v);
}

/**
 * Express `trust proxy` setting. Unset/false = use the socket address (correct when exposed directly).
 * A number = hops to trust (TRUST_PROXY=1 behind a single Nginx Proxy Manager / Cloudflare Tunnel).
 * Anything else is passed to Express as-is (e.g. "loopback, 172.18.0.0/16"). Plain "true" is rejected:
 * it would trust any X-Forwarded-For header, which lets a client spoof its IP past the rate limiter.
 */
function parseTrustProxy(): number | string | false {
  const v = (process.env.TRUST_PROXY || '').trim();
  if (!v || v.toLowerCase() === 'false') return false;
  if (/^\d+$/.test(v)) return parseInt(v, 10);
  if (v.toLowerCase() === 'true') {
    console.warn('[config] TRUST_PROXY=true is unsafe (trusts any X-Forwarded-For) and was ignored; use a hop count like 1 or a proxy IP/CIDR.');
    return false;
  }
  return v;
}

export const config = {
  port: parseInt(process.env.PORT || '8080', 10),
  dataDir,
  dbFile: resolveDbFile(),
  jwtSecret: loadJwtSecret(),
  tokenTtl: process.env.TOKEN_TTL || '7d',
  // Docker connection: DOCKER_HOST=tcp://ip:2375 for remote, otherwise the local socket
  dockerHost: process.env.DOCKER_HOST || '',
  dockerSocket: process.env.DOCKER_SOCK || '/var/run/docker.sock',
  pollIntervalMs: parseInt(process.env.POLL_INTERVAL_MS || '5000', 10),
  version: loadVersion(),
  // Discord web sign-in credentials live in the environment only, so a compromised admin session
  // can't swap in an attacker-controlled OAuth app. The redirect URI stays in the settings UI.
  discordClientId: (process.env.DISCORD_CLIENT_ID || '').trim(),
  discordClientSecret: (process.env.DISCORD_CLIENT_SECRET || '').trim(),
  // Explicit ALLOW_PASSWORD_LOGIN wins; unset = derived (see isPasswordLoginEnabled).
  allowPasswordLoginEnv: envFlag('ALLOW_PASSWORD_LOGIN'),
  trustProxy: parseTrustProxy(),
};

/** True when both Discord OAuth credentials were supplied through the environment. */
export function discordEnvConfigured(): boolean {
  return !!(config.discordClientId && config.discordClientSecret);
}

/**
 * Whether username+password sign-in (and anything that creates/changes a password) is allowed.
 * - ALLOW_PASSWORD_LOGIN set: its value is used as-is.
 * - Unset: disabled when Discord credentials are in the environment (Discord is the way in),
 *   enabled otherwise so an install without Discord isn't locked out. Derived from env only —
 *   nothing editable through the web UI can flip it.
 * First-run /setup is exempt from this check by design.
 */
export function isPasswordLoginEnabled(): boolean {
  if (config.allowPasswordLoginEnv !== undefined) return config.allowPasswordLoginEnv;
  return !discordEnvConfigured();
}
