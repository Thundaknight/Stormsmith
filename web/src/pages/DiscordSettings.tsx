import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { api } from '../api';
import type { DiscordConfigView, DiscordRolePerm } from '../types';

const ROLE_PERM_COLUMNS: Array<{ key: keyof DiscordRolePerm; label: string }> = [
  { key: 'can_use_commands', label: 'Slash commands' },
  { key: 'can_start', label: 'Start' },
  { key: 'can_stop', label: 'Stop' },
  { key: 'can_restart', label: 'Restart / pause' },
  { key: 'can_rcon', label: 'RCON' },
  { key: 'can_broadcast', label: 'Broadcast' },
  { key: 'can_create_wow_accounts', label: 'Create WoW accounts' },
  { key: 'can_manage_wow_bots', label: 'Manage AI bots' },
];

interface IdName {
  id: string;
  name: string;
}

function parseIds(json: string): string[] {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

/**
 * A channel list edited as: [dropdown] [Add] [Remove], with each added channel shown as a chip.
 * Clicking a chip switches that channel off (it stays in the list, greyed out) and back on; Remove takes the
 * dropdown's channel out of the list entirely. Without bot-provided options it falls back to a channel-ID box.
 */
function ChannelListPicker({ label, hint, options, selected, disabled, onChange }: {
  label: string;
  hint?: string;
  options: IdName[];
  selected: string[];
  disabled: string[];
  onChange: (selected: string[], disabled: string[]) => void;
}) {
  const [pick, setPick] = useState('');
  const [typed, setTyped] = useState('');
  const hasOptions = options.length > 0;
  const choice = hasOptions ? pick : typed.trim();
  const nameOf = (id: string) => options.find((o) => o.id === id)?.name;
  const inList = !!choice && selected.includes(choice);

  const add = () => {
    if (!choice || inList) return;
    onChange([...selected, choice], disabled);
    setPick('');
    setTyped('');
  };
  const remove = () => {
    if (!inList) return;
    onChange(selected.filter((x) => x !== choice), disabled.filter((x) => x !== choice));
    setPick('');
    setTyped('');
  };
  const toggleOff = (id: string) =>
    onChange(selected, disabled.includes(id) ? disabled.filter((x) => x !== id) : [...disabled, id]);

  return (
    <div className="picker">
      <div className="picker-label">{label}</div>
      {hint && <div className="hint">{hint}</div>}
      <div className="channel-add-row">
        {hasOptions ? (
          <select value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">— pick a channel —</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>#{o.name}{selected.includes(o.id) ? '  ✓ added' : ''}</option>
            ))}
          </select>
        ) : (
          <input className="mono" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Channel ID (connect the bot to pick by name)" />
        )}
        <button type="button" className="btn" onClick={add} disabled={!choice || inList}>Add</button>
        <button type="button" className="btn btn-danger-outline" onClick={remove} disabled={!inList}>Remove</button>
      </div>
      {selected.length === 0 ? (
        <div className="muted">No channels added.</div>
      ) : (
        <>
          <div className="chip-list">
            {selected.map((id) => {
              const off = disabled.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  className={`chip ${off ? 'chip-off' : 'chip-on'}`}
                  onClick={() => toggleOff(id)}
                  title={off ? 'Switched off — click to turn back on' : 'Click to switch off temporarily'}
                >
                  <span aria-hidden="true">{off ? '○' : '●'}</span> {nameOf(id) ? `#${nameOf(id)}` : id}
                  {off && <span className="chip-tag">off</span>}
                </button>
              );
            })}
          </div>
          {selected.every((id) => disabled.includes(id)) && (
            <div className="hint hint-warn">Every channel here is switched off, so this blocks the commands everywhere. Switch one on, or remove them all to allow any channel.</div>
          )}
        </>
      )}
    </div>
  );
}

export default function DiscordSettings() {
  const [cfg, setCfg] = useState<DiscordConfigView | null>(null);
  const [roles, setRoles] = useState<IdName[]>([]);
  const [channels, setChannels] = useState<IdName[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  // form state
  const [enabled, setEnabled] = useState(false);
  const [botToken, setBotToken] = useState('');
  const [guildId, setGuildId] = useState('');
  const [statusChannelId, setStatusChannelId] = useState('');
  const [rolePerms, setRolePerms] = useState<DiscordRolePerm[]>([]);
  const [addRoleId, setAddRoleId] = useState('');
  const [commandChannels, setCommandChannels] = useState<string[]>([]);
  const [wowBotChannels, setWowBotChannels] = useState<string[]>([]);
  const [commandChannelsOff, setCommandChannelsOff] = useState<string[]>([]);
  const [wowBotChannelsOff, setWowBotChannelsOff] = useState<string[]>([]);
  const [allow, setAllow] = useState({ start: true, stop: true, restart: true, rcon: false, broadcast: true });
  const [rconAllowlist, setRconAllowlist] = useState('');
  const [oauthRedirectUris, setOauthRedirectUris] = useState(''); // one per line
  const [oauthRestrictToGuild, setOauthRestrictToGuild] = useState(true);
  const [notifyChannelId, setNotifyChannelId] = useState('');
  const [notifyLoginRoleId, setNotifyLoginRoleId] = useState('');
  const [notify, setNotify] = useState({ failedLogins: true, newPlayers: true, newServers: true });
  const [testBusy, setTestBusy] = useState(false);

  const applyConfig = useCallback((c: DiscordConfigView) => {
    setCfg(c);
    setEnabled(!!c.enabled);
    setBotToken(c.bot_token);
    setGuildId(c.guild_id);
    setStatusChannelId(c.status_channel_id);
    setCommandChannels(parseIds(c.command_channel_ids));
    setWowBotChannels(parseIds(c.wow_bot_channel_ids));
    setCommandChannelsOff(parseIds(c.command_channel_disabled_ids));
    setWowBotChannelsOff(parseIds(c.wow_bot_channel_disabled_ids));
    setAllow({
      start: !!c.allow_start,
      stop: !!c.allow_stop,
      restart: !!c.allow_restart,
      rcon: !!c.allow_rcon,
      broadcast: !!c.allow_broadcast,
    });
    setRconAllowlist(parseIds(c.rcon_command_allowlist).join('\n'));
    setOauthRedirectUris(c.oauth_redirect_uris.join('\n'));
    setOauthRestrictToGuild(!!c.oauth_restrict_to_guild);
    setNotifyChannelId(c.notify_channel_id);
    setNotifyLoginRoleId(c.notify_login_role_id);
    setNotify({ failedLogins: !!c.notify_failed_logins, newPlayers: !!c.notify_new_players, newServers: !!c.notify_new_servers });
  }, []);

  const loadMeta = useCallback(() => {
    api.discordMeta().then((r) => {
      setRoles(r.roles);
      setChannels(r.channels);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    api.getDiscordConfig().then((r) => {
      applyConfig(r.config);
      if (r.config.bot_running) loadMeta();
    }).catch((err) => setError(err.message));
    api.getDiscordRoles().then((r) => setRolePerms(r.roles)).catch(() => {});
  }, [applyConfig, loadMeta]);

  const addRole = () => {
    if (!addRoleId || rolePerms.some((r) => r.role_id === addRoleId)) return;
    const meta = roles.find((r) => r.id === addRoleId);
    setRolePerms([
      ...rolePerms,
      {
        role_id: addRoleId,
        role_name: meta?.name || '',
        can_use_commands: true,
        can_start: false,
        can_stop: false,
        can_restart: false,
        can_rcon: false,
        can_broadcast: false,
        can_create_wow_accounts: false,
        can_manage_wow_bots: false,
      },
    ]);
    setAddRoleId('');
  };

  const toggleRolePerm = (roleId: string, key: keyof DiscordRolePerm) => {
    setRolePerms(rolePerms.map((r) => (r.role_id === roleId ? { ...r, [key]: !r[key] } : r)));
  };

  const removeRole = (roleId: string) => {
    setRolePerms(rolePerms.filter((r) => r.role_id !== roleId));
  };

  const roleDisplayName = (r: DiscordRolePerm) =>
    roles.find((m) => m.id === r.role_id)?.name || r.role_name || r.role_id;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api.setDiscordRoles(rolePerms);
      const r = await api.updateDiscordConfig({
        enabled,
        bot_token: botToken,
        guild_id: guildId,
        status_channel_id: statusChannelId,
        command_channel_ids: commandChannels,
        wow_bot_channel_ids: wowBotChannels,
        command_channel_disabled_ids: commandChannelsOff,
        wow_bot_channel_disabled_ids: wowBotChannelsOff,
        allow_start: allow.start,
        allow_stop: allow.stop,
        allow_restart: allow.restart,
        allow_rcon: allow.rcon,
        allow_broadcast: allow.broadcast,
        rcon_command_allowlist: rconAllowlist.split('\n').map((s) => s.trim()).filter(Boolean),
        oauth_redirect_uris: oauthRedirectUris.split('\n').map((s) => s.trim()).filter(Boolean),
        oauth_restrict_to_guild: oauthRestrictToGuild,
        notify_channel_id: notifyChannelId,
        notify_login_role_id: notifyLoginRoleId,
        notify_failed_logins: notify.failedLogins,
        notify_new_players: notify.newPlayers,
        notify_new_servers: notify.newServers,
      });
      applyConfig(r.config);
      setNotice(r.config.bot_running ? '✅ Saved — bot is connected.' : 'Saved.');
      if (r.config.bot_running) loadMeta();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!cfg) return <div className="muted">Loading…</div>;

  return (
    <div>
      <div className="page-head">
        <h1>Discord Bot</h1>
        <span className={`status-badge ${cfg.bot_running ? 'status-running' : 'status-exited'}`}>
          <span className="status-dot" />
          {cfg.bot_running ? 'Connected' : 'Disconnected'}
        </span>
      </div>
      {cfg.bot_error && <div className="alert alert-error">Bot error: {cfg.bot_error}</div>}
      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-ok">{notice}</div>}

      <form onSubmit={save}>
        <div className="card">
          <h2>Connection</h2>
          <label className="checkbox-label">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            Enable Discord bot
          </label>
          <div className="form-grid">
            <label>
              Bot token
              <input type="password" value={botToken} onChange={(e) => setBotToken(e.target.value)}
                placeholder={cfg.bot_token_set ? 'Saved — enter a new token to replace' : 'From the Discord Developer Portal'} />
            </label>
            <label>
              Guild (server) ID
              <input value={guildId} onChange={(e) => setGuildId(e.target.value)} placeholder="Right-click your Discord server → Copy ID" />
            </label>
          </div>
          <p className="hint">
            Create an application at discord.com/developers, add a bot, and invite it to your server with the
            <span className="mono"> applications.commands</span> scope and permission to send messages.
          </p>
        </div>

        <div className="card">
          <h2>Status message</h2>
          <div className="picker">
            <div className="picker-label">Status channel</div>
            <div className="hint">
              Default channel for the auto-updating status embed (with control buttons). Each game server can
              pick a different channel — or opt out of Discord entirely — in its own Settings tab, so you can run
              multiple status channels.
            </div>
            {channels.length > 0 ? (
              <select value={statusChannelId} onChange={(e) => setStatusChannelId(e.target.value)}>
                <option value="">— none —</option>
                {channels.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}
              </select>
            ) : (
              <input value={statusChannelId} onChange={(e) => setStatusChannelId(e.target.value)} placeholder="Channel ID" className="mono" />
            )}
          </div>
        </div>

        <div className="card">
          <h2>Role permissions</h2>
          <p className="hint">
            Each Discord role gets its own set of allowed features. Discord server administrators can always do
            everything. Members with none of these roles cannot use the bot.
          </p>
          <div className="mods-toolbar">
            {roles.length > 0 ? (
              <select value={addRoleId} onChange={(e) => setAddRoleId(e.target.value)}>
                <option value="">— pick a role to add —</option>
                {roles
                  .filter((r) => !rolePerms.some((p) => p.role_id === r.id))
                  .map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            ) : (
              <input
                value={addRoleId}
                onChange={(e) => setAddRoleId(e.target.value)}
                placeholder="Role ID (connect the bot to pick by name)"
                className="mono"
              />
            )}
            <button type="button" className="btn" onClick={addRole} disabled={!addRoleId}>+ Add role</button>
          </div>
          {rolePerms.length === 0 && <p className="muted">No roles configured yet.</p>}
          {rolePerms.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Role</th>
                    {ROLE_PERM_COLUMNS.map((c) => <th key={String(c.key)}>{c.label}</th>)}
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {rolePerms.map((r) => (
                    <tr key={r.role_id}>
                      <td><span className="chip chip-on">{roleDisplayName(r)}</span></td>
                      {ROLE_PERM_COLUMNS.map((c) => (
                        <td key={String(c.key)}>
                          <input
                            type="checkbox"
                            checked={!!r[c.key]}
                            onChange={() => toggleRolePerm(r.role_id, c.key)}
                          />
                        </td>
                      ))}
                      <td className="table-actions">
                        <button type="button" className="btn btn-small btn-danger-outline" onClick={() => removeRole(r.role_id)}>
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <h2>Command channels</h2>
          <ChannelListPicker
            label="Channels where commands are allowed"
            hint="Leave the list empty to allow slash commands in every channel. Click an added channel to switch it off temporarily."
            options={channels} selected={commandChannels} disabled={commandChannelsOff}
            onChange={(sel, off) => { setCommandChannels(sel); setCommandChannelsOff(off); }}
          />
        </div>

        <div className="card">
          <h2>AI bot command channels</h2>
          <ChannelListPicker
            label="Channels where /wowlevel is allowed"
            hint="If set, these channels are the only place these three commands work, regardless of the command channels above — e.g. a bot-admin channel that isn't in the general list. Leave empty to use the command channels restriction above instead."
            options={channels} selected={wowBotChannels} disabled={wowBotChannelsOff}
            onChange={(sel, off) => { setWowBotChannels(sel); setWowBotChannelsOff(off); }}
          />
        </div>

        <div className="card">
          <h2>Notifications</h2>
          <p className="hint">
            The bot posts these to one channel. It needs permission to view and send messages (and embed links) there.
            Save first, then use <em>Send test message</em> to check.
          </p>
          <label>
            Notification channel
            {channels.length > 0 ? (
              <select value={notifyChannelId} onChange={(e) => setNotifyChannelId(e.target.value)}>
                <option value="">— off —</option>
                {channels.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}
              </select>
            ) : (
              <input value={notifyChannelId} onChange={(e) => setNotifyChannelId(e.target.value)} placeholder="Channel ID" className="mono" />
            )}
          </label>
          <label className="checkbox-label">
            <input type="checkbox" checked={notify.failedLogins} onChange={(e) => setNotify({ ...notify, failedLogins: e.target.checked })} />
            Failed logins — wrong passwords, lockouts, rejected Discord sign-ins and new sign-ups awaiting approval
          </label>
          <label>
            Role to tag on failed logins
            {roles.length > 0 ? (
              <select value={notifyLoginRoleId} onChange={(e) => setNotifyLoginRoleId(e.target.value)}>
                <option value="">— don't tag anyone —</option>
                {roles.map((r) => <option key={r.id} value={r.id}>@{r.name}</option>)}
              </select>
            ) : (
              <input value={notifyLoginRoleId} onChange={(e) => setNotifyLoginRoleId(e.target.value)} placeholder="Role ID (connect the bot to pick by name)" className="mono" />
            )}
            <span className="hint">
              Repeated failures from the same source are folded into one updating message, so the role is pinged once
              per 10 minutes per source (and once per lockout). The role must be mentionable, or the bot needs the
              “Mention Everyone” permission. New sign-ups never ping.
            </span>
          </label>
          <label className="checkbox-label">
            <input type="checkbox" checked={notify.newPlayers} onChange={(e) => setNotify({ ...notify, newPlayers: e.target.checked })} />
            New players — a player name seen on a game server for the first time (games where Stormsmith can read the player list)
          </label>
          <label className="checkbox-label">
            <input type="checkbox" checked={notify.newServers} onChange={(e) => setNotify({ ...notify, newServers: e.target.checked })} />
            New servers added to Stormsmith
          </label>
          <button
            type="button"
            className="btn"
            disabled={testBusy || !cfg.notify_channel_id}
            onClick={async () => {
              setTestBusy(true);
              setError('');
              try {
                await api.testDiscordNotification();
                setNotice('✅ Test message sent.');
              } catch (err: any) {
                setError(err.message);
              } finally {
                setTestBusy(false);
              }
            }}
          >
            {testBusy ? 'Sending…' : 'Send test message'}
          </button>
        </div>

        <div className="card">
          <h2>Web Login (Discord OAuth)</h2>
          <p className="hint">
            Lets people sign into the Stormsmith web app with their Discord account instead of a manually-created
            login. New sign-ups land on the Users page as pending until you approve them. The only account you
            create manually is the initial admin.
          </p>
          {cfg.oauth_env_configured ? (
            <p className="hint">
              ✅ Credentials are set in the container environment
              {cfg.oauth_client_id && <> (Client ID <code>{cfg.oauth_client_id}</code>)</>}.{' '}
              {cfg.oauth_enabled
                ? 'Discord sign-in is enabled.'
                : 'Save at least one Redirect URI below to turn Discord sign-in on.'}
            </p>
          ) : (
            <p className="hint">
              Discord sign-in is off. Set <code>DISCORD_CLIENT_ID</code> and <code>DISCORD_CLIENT_SECRET</code> (from the
              application's OAuth2 page) in the container environment and restart — they're no longer stored in or
              editable from this page, so a compromised admin session can't swap them. Sign-in turns on automatically
              once they and a Redirect URI are set.
            </p>
          )}
          <div className="form-grid">
            <label className="span-2">
              Redirect URIs (one per line)
              <textarea
                className="mono"
                rows={3}
                value={oauthRedirectUris}
                onChange={(e) => setOauthRedirectUris(e.target.value)}
                placeholder={'http://192.168.10.35:8080/api/auth/discord/callback\nhttps://stormsmith.example.com/api/auth/discord/callback'}
              />
              <span className="hint">
                Add one for each address you reach Stormsmith from — e.g. a LAN address and a public domain. Sign-in
                uses the entry whose address matches the page you're on (the first one if none match), and every
                entry must also be registered on the application's OAuth2 page in the Discord Developer Portal.
                Behind a reverse proxy, set <code>TRUST_PROXY</code> so https addresses match.{' '}
                <button
                  type="button"
                  className="btn btn-small"
                  disabled={oauthRedirectUris.split('\n').some((l) => l.trim() === `${window.location.origin}/api/auth/discord/callback`)}
                  onClick={() => {
                    const uri = `${window.location.origin}/api/auth/discord/callback`;
                    setOauthRedirectUris((v) => (v.trim() ? `${v.trim()}\n${uri}` : uri));
                  }}
                >
                  Add {window.location.origin}
                </button>
              </span>
            </label>
          </div>
          <label className="checkbox-label">
            <input type="checkbox" checked={oauthRestrictToGuild} onChange={(e) => setOauthRestrictToGuild(e.target.checked)} />
            Only allow sign-in from members of the guild configured above
          </label>
          <p className="hint">
            Applies once a guild is selected. With no guild selected, any Discord user can sign in (they still land
            as pending until you approve them) — handy for first-time setup.
          </p>
        </div>

        <div className="card">
          <h2>Allowed commands</h2>
          <div className="checkbox-row">
            {([
              ['start', 'Start'], ['stop', 'Stop'], ['restart', 'Restart / pause'],
              ['broadcast', 'In-game broadcast'], ['rcon', 'Raw RCON'],
            ] as const).map(([key, label]) => (
              <label key={key} className="checkbox-label">
                <input
                  type="checkbox"
                  checked={allow[key]}
                  onChange={(e) => setAllow({ ...allow, [key]: e.target.checked })}
                />
                {label}
              </label>
            ))}
          </div>
          <label>
            RCON command allowlist (one prefix per line; empty = allow everything)
            <textarea
              rows={4}
              value={rconAllowlist}
              onChange={(e) => setRconAllowlist(e.target.value)}
              placeholder={'ShowPlayers\nlist\ninfo'}
              className="mono"
            />
          </label>
        </div>

        <div className="btn-row">
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </div>
  );
}
