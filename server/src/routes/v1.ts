import { Router } from 'express';
import type { Request, Response } from 'express';
import { requireApiToken } from '../apiTokens';
import { config } from '../config';
import { getServerById, listApiTokenServers, listServers } from '../db';
import { monitor } from '../monitor';
import { getNextScheduledRestart } from '../scheduler';
import type { GameServer } from '../types';
import { unifiSync } from '../unifi/sync';

/**
 * Read-only API for other programs (dashboards and the like), authenticated by API token.
 * Every field is listed by hand: nothing secret, no player names and no public address may leak
 * in through a new column. Documented in the README; treat changes here as breaking.
 */
const router = Router();
router.use(requireApiToken);

function apiServer(s: GameServer) {
  const status = monitor.get(s.id);
  return {
    id: s.id,
    name: s.name,
    game: s.game,
    container: s.container_name,
    state: status?.state ?? 'not_found',
    online: status?.state === 'running',
    startedAt: status?.startedAt ?? null,
    port: s.game_port || null,
    portState: unifiSync.portStateFor(s),
    playerCount: status?.playerCount ?? null,
    cpuPercent: status?.cpuPercent ?? null,
    memUsageBytes: status?.memUsageBytes ?? null,
    memLimitBytes: status?.memLimitBytes ?? null,
    nextRestartAt: isoOrNull(getNextScheduledRestart(s.id)),
  };
}

function isoOrNull(ms: number | null | undefined): string | null {
  return ms ? new Date(ms).toISOString() : null;
}

/** True when live status can be trusted; otherwise answers 503, so a client never mistakes "can't tell" for "stopped". */
function statusReady(res: Response): boolean {
  if (monitor.getLastError()) {
    res.status(503).json({ error: 'Stormsmith cannot reach Docker' });
    return false;
  }
  if (monitor.getAll().length === 0 && listServers().length > 0) {
    res.status(503).json({ error: 'Stormsmith is still starting' });
    return false;
  }
  return true;
}

function allowed(req: Request): (serverId: number) => boolean {
  const token = req.apiToken!;
  if (token.all_servers) return () => true;
  const ids = new Set(listApiTokenServers(token.id));
  return (id) => ids.has(id);
}

router.get('/servers', (req, res) => {
  if (!statusReady(res)) return;
  const may = allowed(req);
  res.json({ version: config.version, servers: listServers().filter((s) => may(s.id)).map(apiServer) });
});

router.get('/servers/:id', (req, res) => {
  const server = getServerById(Number(req.params.id));
  // The same answer for "not yours" and "doesn't exist", so a token can't probe for other servers.
  if (!server || !allowed(req)(server.id)) {
    res.status(404).json({ error: 'Server not found' });
    return;
  }
  if (!statusReady(res)) return;
  res.json({ server: apiServer(server) });
});

export default router;
