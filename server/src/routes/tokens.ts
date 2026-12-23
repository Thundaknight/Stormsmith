import { Router } from 'express';
import { generateApiToken } from '../apiTokens';
import { requireAdmin, requireAuth } from '../auth';
import {
  createApiToken, deleteApiToken, getApiToken, getServerById, listApiTokens, listApiTokenServers, replaceApiTokenSecret,
  updateApiToken,
} from '../db';
import type { ApiToken } from '../types';

/** Admin management of the tokens that `routes/v1.ts` accepts. */
const router = Router();
router.use(requireAuth, requireAdmin);

function view(t: ApiToken) {
  return {
    id: t.id,
    name: t.name,
    hint: t.token_hint,
    allServers: !!t.all_servers,
    serverIds: listApiTokenServers(t.id),
    createdAt: t.created_at,
    lastUsedAt: t.last_used_at ? new Date(t.last_used_at).toISOString() : null,
  };
}

/** Validates the editable part of a token; returns an error message instead when something is off. */
function readBody(body: any): { name: string; allServers: boolean; serverIds: number[] } | string {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 60) return 'Give the token a name of 1 to 60 characters';
  if (typeof body.allServers !== 'boolean') return 'allServers must be true or false';
  if (!Array.isArray(body.serverIds)) return 'serverIds must be an array';
  const serverIds = [...new Set<number>(body.serverIds.map(Number))];
  if (serverIds.some((id) => !Number.isInteger(id) || !getServerById(id))) return 'serverIds contains an unknown server';
  return { name, allServers: body.allServers, serverIds };
}

router.get('/', (_req, res) => {
  res.json({ tokens: listApiTokens().map(view) });
});

router.post('/', (req, res) => {
  const fields = readBody(req.body);
  if (typeof fields === 'string') {
    res.status(400).json({ error: fields });
    return;
  }
  const { secret, hash, hint } = generateApiToken();
  const token = createApiToken({ ...fields, hash, hint });
  res.json({ token: view(token), secret });
});

router.use('/:id', (req, res, next) => {
  if (!getApiToken(Number(req.params.id))) {
    res.status(404).json({ error: 'Token not found' });
    return;
  }
  next();
});

/** Renames a token or changes its servers. The secret stays the same, so clients keep working. */
router.put('/:id', (req, res) => {
  const fields = readBody(req.body);
  if (typeof fields === 'string') {
    res.status(400).json({ error: fields });
    return;
  }
  const id = Number(req.params.id);
  updateApiToken(id, fields);
  res.json({ token: view(getApiToken(id)!) });
});

/** Swaps the secret and keeps the name and servers; the old secret stops working at once. */
router.post('/:id/regenerate', (req, res) => {
  const id = Number(req.params.id);
  const { secret, hash, hint } = generateApiToken();
  replaceApiTokenSecret(id, hash, hint);
  res.json({ token: view(getApiToken(id)!), secret });
});

router.delete('/:id', (req, res) => {
  deleteApiToken(Number(req.params.id));
  res.json({ ok: true });
});

export default router;
