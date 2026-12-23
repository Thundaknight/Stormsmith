import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { config, discordEnvConfigured, isPasswordLoginEnabled } from './config';
import {
  getDiscordConfig, hasStoredOAuthCredentials, initDb, scrubStoredOAuthCredentials, sweepExpiredInviteLinks,
  sweepExpiredWowAccountLinks,
} from './db';
import { isDiscordOAuthEnabled } from './discordOAuth';
import { limitByIp, warnIfProxyUntrusted } from './rateLimit';
import { securityHeaders } from './securityHeaders';
import { monitor } from './monitor';
import { initPublicIp } from './publicIp';
import { startScheduler } from './scheduler';
import { initWs } from './ws';
import { discordBot } from './discord/bot';
import { unifiSync } from './unifi/sync';
import authRoutes from './routes/auth';
import serverRoutes from './routes/servers';
import userRoutes from './routes/users';
import discordRoutes from './routes/discord';
import unifiRoutes from './routes/unifi';
import tokenRoutes from './routes/tokens';
import v1Routes from './routes/v1';
import wowAccountRoutes from './routes/wowAccount';
import inviteRoutes from './routes/invite';

initDb();
logAuthConfig();

/** Startup summary of how people can sign in, plus migration/lockout warnings. */
function logAuthConfig(): void {
  if (discordEnvConfigured()) {
    if (hasStoredOAuthCredentials()) {
      scrubStoredOAuthCredentials();
      console.log('[auth] Removed legacy Discord OAuth credentials from the database (now read from the environment).');
    }
  } else if (hasStoredOAuthCredentials()) {
    console.warn(
      '[auth] Discord OAuth credentials are still stored in the database but are no longer used. Set DISCORD_CLIENT_ID and ' +
        'DISCORD_CLIENT_SECRET in the container environment to re-enable Discord web sign-in (they will then be cleared from the database).'
    );
  }
  const discordOn = isDiscordOAuthEnabled(getDiscordConfig());
  const passwordOn = isPasswordLoginEnabled();
  console.log(`[auth] Discord web sign-in: ${discordOn ? 'enabled' : 'disabled'}${discordEnvConfigured() && !discordOn ? ' (set the Redirect URI in Discord Bot settings)' : ''}`);
  console.log(
    `[auth] Password sign-in: ${passwordOn ? 'enabled' : 'disabled'}` +
      (config.allowPasswordLoginEnv === undefined ? ' (default; set ALLOW_PASSWORD_LOGIN=true/false to override)' : ' (ALLOW_PASSWORD_LOGIN)')
  );
  if (!passwordOn && !discordOn) {
    console.warn('[auth] No sign-in method is currently available. Existing sessions keep working until their token expires; set the Discord Redirect URI or ALLOW_PASSWORD_LOGIN=true.');
  }
}

const app = express();
app.disable('x-powered-by');
if (config.trustProxy !== false) app.set('trust proxy', config.trustProxy);
app.use(warnIfProxyUntrusted);
app.use(securityHeaders);
app.use(express.json());

app.use('/api/auth', authRoutes);
app.use('/api/servers', serverRoutes);
app.use('/api/users', userRoutes);
app.use('/api/discord', discordRoutes);
app.use('/api/unifi', unifiRoutes);
app.use('/api/tokens', tokenRoutes);
app.use('/api/v1', v1Routes);
// Public, token-authenticated routes: throttle per IP so tokens/invites can't be guessed or hammered.
const publicLimiter = limitByIp(60, 15 * 60_000);
app.use('/api/wow-account', publicLimiter, wowAccountRoutes);
app.use('/api/invite', publicLimiter, inviteRoutes);

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// Serve the built web UI in production
const webDist = path.resolve(__dirname, '../../web/dist');
if (fs.existsSync(webDist)) {
  app.use(express.static(webDist));
  app.get('*', (_req, res) => res.sendFile(path.join(webDist, 'index.html')));
}

const httpServer = http.createServer(app);
initWs(httpServer);
monitor.start();
initPublicIp();
startScheduler();
unifiSync.start();
discordBot.start().catch((err) => console.error('[discord] startup error:', err));
setInterval(() => {
  sweepExpiredWowAccountLinks();
  sweepExpiredInviteLinks();
}, 60 * 60_000).unref();

httpServer.listen(config.port, () => {
  console.log(`Stormsmith listening on port ${config.port}`);
  console.log(`Data directory: ${config.dataDir}`);
  console.log(`Docker: ${config.dockerHost || config.dockerSocket}`);
});

process.on('SIGTERM', async () => {
  monitor.stop();
  unifiSync.stop();
  await discordBot.stop();
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000);
});
