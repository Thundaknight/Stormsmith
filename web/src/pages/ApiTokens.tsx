import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { api } from '../api';
import CopyButton from '../components/CopyButton';
import type { ApiTokenFields, ApiTokenView, GameServer } from '../types';

const BLANK: ApiTokenFields = { name: '', allServers: false, serverIds: [] };

/** Name and server choice, shared by "create" and "edit". */
function TokenForm({ initial, servers, submitLabel, busy, onSubmit, onCancel }: {
  initial: ApiTokenFields;
  servers: GameServer[];
  submitLabel: string;
  busy: boolean;
  onSubmit: (fields: ApiTokenFields) => void;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [allServers, setAllServers] = useState(initial.allServers);
  const [serverIds, setServerIds] = useState(initial.serverIds);

  const toggle = (id: number) =>
    setServerIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit({ name, allServers, serverIds });
  };

  return (
    <form onSubmit={submit}>
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Wall display" maxLength={60} required />
      </label>
      <label className="checkbox-label">
        <input type="checkbox" checked={allServers} onChange={(e) => setAllServers(e.target.checked)} />
        All servers, including ones imported later
      </label>
      {!allServers && (
        <div className="picker">
          <span className="picker-label">Servers this token can see</span>
          {servers.length === 0 ? (
            <span className="muted">No servers imported yet.</span>
          ) : (
            <div className="chip-list">
              {servers.map((s) => {
                const on = serverIds.includes(s.id);
                return (
                  <button key={s.id} type="button" className={`chip ${on ? 'chip-on' : ''}`} aria-pressed={on}
                    onClick={() => toggle(s.id)}>
                    {on ? '✓ ' : ''}{s.name}
                  </button>
                );
              })}
            </div>
          )}
          {serverIds.length === 0 && servers.length > 0 && (
            <span className="hint">With none picked, the token works but sees no servers.</span>
          )}
        </div>
      )}
      <div className="btn-row">
        <button className="btn btn-primary" type="submit" disabled={busy || !name.trim()}>{submitLabel}</button>
        {onCancel && <button className="btn btn-ghost" type="button" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

export default function ApiTokens() {
  const [tokens, setTokens] = useState<ApiTokenView[] | null>(null);
  const [servers, setServers] = useState<GameServer[]>([]);
  const [editing, setEditing] = useState<number | null>(null);
  const [fresh, setFresh] = useState<{ name: string; secret: string } | null>(null);
  const [formKey, setFormKey] = useState(0); // bumped to clear the create form
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api.listApiTokens().then((r) => setTokens(r.tokens)), []);

  useEffect(() => {
    // Both before the first render: a form that opens without the server list can't show what is picked.
    Promise.all([load(), api.listServers().then((r) => setServers(r.servers))]).catch((err) => setError(err.message));
  }, [load]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const create = (fields: ApiTokenFields) => run(async () => {
    const r = await api.createApiToken(fields);
    setFresh({ name: r.token.name, secret: r.secret });
    setFormKey((k) => k + 1);
  });

  const save = (id: number, fields: ApiTokenFields) => run(async () => {
    const r = await api.updateApiToken(id, fields);
    setEditing(null);
    setNotice(`Saved "${r.token.name}". Its secret is unchanged.`);
  });

  const regenerate = (t: ApiTokenView) => {
    if (!window.confirm(`Replace the secret of "${t.name}"? Anything using the current one stops working straight away.`)) return;
    run(async () => {
      const r = await api.regenerateApiToken(t.id);
      setFresh({ name: r.token.name, secret: r.secret });
    });
  };

  const remove = (t: ApiTokenView) => {
    if (!window.confirm(`Delete "${t.name}"? Anything using it stops working straight away.`)) return;
    run(async () => {
      await api.deleteApiToken(t.id);
      if (editing === t.id) setEditing(null);
      if (fresh?.name === t.name) setFresh(null);
    });
  };

  const serverNames = (t: ApiTokenView) =>
    servers.filter((s) => t.serverIds.includes(s.id)).map((s) => s.name).join(', ');

  if (!tokens) return error ? <div className="alert alert-error">{error}</div> : <div className="muted">Loading…</div>;

  return (
    <div>
      <div className="page-head"><h1>API Tokens</h1></div>
      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-ok">{notice}</div>}
      {fresh && (
        <div className="alert alert-ok">
          <strong>Token for "{fresh.name}"</strong> — copy it now, it won't be shown again.
          <div className="ip-banner">
            <span className="mono" style={{ wordBreak: 'break-all' }}>{fresh.secret}</span>
            <CopyButton text={fresh.secret} title="Copy token" />
            <button className="btn btn-ghost btn-small" onClick={() => setFresh(null)}>Done</button>
          </div>
        </div>
      )}

      <div className="card">
        <h2>Tokens</h2>
        <p className="hint">
          Let another program, such as a wall display, read server status without a Stormsmith sign-in. A token can only
          look: it can't start, stop, or change anything, and it never sees passwords or player names.
        </p>
        {tokens.length === 0 ? <div className="muted">No tokens yet.</div> : (
          <table className="table">
            <thead>
              <tr><th>Name</th><th>Token</th><th>Servers</th><th>Last used</th><th /></tr>
            </thead>
            <tbody>
              {tokens.map((t) => (editing === t.id ? (
                <tr key={t.id}>
                  <td colSpan={5}>
                    <TokenForm initial={t} servers={servers} submitLabel="Save" busy={busy}
                      onSubmit={(f) => save(t.id, f)} onCancel={() => setEditing(null)} />
                  </td>
                </tr>
              ) : (
                <tr key={t.id}>
                  <td>{t.name}</td>
                  <td className="mono">{t.hint}</td>
                  <td>{t.allServers ? 'All servers' : serverNames(t) || <span className="muted">None</span>}</td>
                  <td>{t.lastUsedAt ? new Date(t.lastUsedAt).toLocaleString() : <span className="muted">Never</span>}</td>
                  <td>
                    <div className="table-actions">
                      <button className="btn btn-small" disabled={busy} onClick={() => setEditing(t.id)}>Edit</button>
                      <button className="btn btn-small" disabled={busy} onClick={() => regenerate(t)}>New secret</button>
                      <button className="btn btn-small btn-danger-outline" disabled={busy} onClick={() => remove(t)}>Delete</button>
                    </div>
                  </td>
                </tr>
              )))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h2>Create a token</h2>
        <TokenForm key={formKey} initial={BLANK} servers={servers} submitLabel="Create token" busy={busy} onSubmit={create} />
      </div>
    </div>
  );
}
