import Database from 'better-sqlite3';
import { config } from './config';
import type {
  ActivityKind, ActivitySource, ApiToken, CustomField, DiscordCommandLogEntry, DiscordConfig, DiscordRolePerm, GameServer,
  InviteLink, ModLink, PlayerSeen, ServerActivityEntry, ServerPermission, UnifiConfig, UnifiRuleMapping, User,
  WowAccountLink,
} from './types';

export const db = new Database(config.dbFile);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDb(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'user',
      status TEXT NOT NULL DEFAULT 'active',
      discord_id TEXT NOT NULL DEFAULT '',
      discord_username TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS servers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      game TEXT NOT NULL DEFAULT 'custom',
      container_name TEXT NOT NULL UNIQUE,
      rcon_host TEXT NOT NULL DEFAULT '',
      rcon_port INTEGER NOT NULL DEFAULT 0,
      rcon_username TEXT NOT NULL DEFAULT '',
      rcon_password TEXT NOT NULL DEFAULT '',
      broadcast_template TEXT NOT NULL DEFAULT 'say {message}',
      config_path TEXT NOT NULL DEFAULT '',
      game_port INTEGER NOT NULL DEFAULT 0,
      restart_enabled INTEGER NOT NULL DEFAULT 0,
      restart_time TEXT NOT NULL DEFAULT '04:00',
      restart_mode TEXT NOT NULL DEFAULT 'daily',
      restart_interval_hours INTEGER NOT NULL DEFAULT 6,
      discord_show INTEGER NOT NULL DEFAULT 1,
      discord_channel_id TEXT NOT NULL DEFAULT '',
      db_host TEXT NOT NULL DEFAULT '',
      db_port INTEGER NOT NULL DEFAULT 3306,
      db_user TEXT NOT NULL DEFAULT '',
      db_password TEXT NOT NULL DEFAULT '',
      db_characters_db TEXT NOT NULL DEFAULT 'acore_characters',
      db_auth_db TEXT NOT NULL DEFAULT 'acore_auth',
      bot_account_prefix TEXT NOT NULL DEFAULT 'rndbot',
      address_mode TEXT NOT NULL DEFAULT 'auto',
      custom_address TEXT NOT NULL DEFAULT '',
      valheim_save_dir TEXT NOT NULL DEFAULT '',
      valheim_plugins_dir TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS server_custom_fields (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      server_id INTEGER NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
      type TEXT NOT NULL DEFAULT 'message',
      title TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS discord_role_perms (
      role_id TEXT PRIMARY KEY,
      role_name TEXT NOT NULL DEFAULT '',
      can_use_commands INTEGER NOT NULL DEFAULT 1,
      can_start INTEGER NOT NULL DEFAULT 0,
      can_stop INTEGER NOT NULL DEFAULT 0,
      can_restart INTEGER NOT NULL DEFAULT 0,
      can_rcon INTEGER NOT NULL DEFAULT 0,
      can_broadcast INTEGER NOT NULL DEFAULT 0,
      can_create_wow_accounts INTEGER NOT NULL DEFAULT 0,
      can_manage_wow_bots INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS discord_status_messages (
      server_id INTEGER PRIMARY KEY,
      channel_id TEXT NOT NULL,
      message_id TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS server_permissions (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      server_id INTEGER NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
      can_view INTEGER NOT NULL DEFAULT 1,
      can_control INTEGER NOT NULL DEFAULT 0,
      can_rcon INTEGER NOT NULL DEFAULT 0,
      can_configure INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, server_id)
    );

    CREATE TABLE IF NOT EXISTS discord_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      enabled INTEGER NOT NULL DEFAULT 0,
      bot_token TEXT NOT NULL DEFAULT '',
      guild_id TEXT NOT NULL DEFAULT '',
      status_channel_id TEXT NOT NULL DEFAULT '',
      status_message_id TEXT NOT NULL DEFAULT '',
      control_role_ids TEXT NOT NULL DEFAULT '[]',
      rcon_role_ids TEXT NOT NULL DEFAULT '[]',
      command_channel_ids TEXT NOT NULL DEFAULT '[]',
      wow_bot_channel_ids TEXT NOT NULL DEFAULT '[]',
      allow_start INTEGER NOT NULL DEFAULT 1,
      allow_stop INTEGER NOT NULL DEFAULT 1,
      allow_restart INTEGER NOT NULL DEFAULT 1,
      allow_rcon INTEGER NOT NULL DEFAULT 0,
      allow_broadcast INTEGER NOT NULL DEFAULT 1,
      rcon_command_allowlist TEXT NOT NULL DEFAULT '[]',
      oauth_enabled INTEGER NOT NULL DEFAULT 0,
      oauth_client_id TEXT NOT NULL DEFAULT '',
      oauth_client_secret TEXT NOT NULL DEFAULT '',
      oauth_redirect_uri TEXT NOT NULL DEFAULT '',
      oauth_restrict_to_guild INTEGER NOT NULL DEFAULT 1,
      notify_channel_id TEXT NOT NULL DEFAULT '',
      notify_failed_logins INTEGER NOT NULL DEFAULT 1,
      notify_new_players INTEGER NOT NULL DEFAULT 1,
      notify_new_servers INTEGER NOT NULL DEFAULT 1,
      notify_login_role_id TEXT NOT NULL DEFAULT '',
      command_channel_disabled_ids TEXT NOT NULL DEFAULT '[]',
      wow_bot_channel_disabled_ids TEXT NOT NULL DEFAULT '[]'
    );

    INSERT OR IGNORE INTO discord_config (id) VALUES (1);

    CREATE TABLE IF NOT EXISTS discord_command_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      command TEXT NOT NULL,
      server_id INTEGER REFERENCES servers(id) ON DELETE SET NULL,
      discord_user_id TEXT NOT NULL,
      discord_username TEXT NOT NULL DEFAULT '',
      character_name TEXT NOT NULL DEFAULT '',
      result TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS wow_password_resets (
      token TEXT PRIMARY KEY,
      server_id INTEGER NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
      purpose TEXT NOT NULL DEFAULT 'reset',
      username TEXT NOT NULL DEFAULT '',
      gm_level INTEGER NOT NULL DEFAULT 0,
      created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS invite_links (
      token TEXT PRIMARY KEY,
      role TEXT NOT NULL DEFAULT 'user',
      permissions TEXT NOT NULL DEFAULT '[]',
      created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS server_activity_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      server_id INTEGER REFERENCES servers(id) ON DELETE SET NULL,
      kind TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'web',
      actor TEXT NOT NULL DEFAULT '',
      detail TEXT NOT NULL DEFAULT '',
      target TEXT NOT NULL DEFAULT '',
      result TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_activity_server ON server_activity_log(server_id, id DESC);

    CREATE TABLE IF NOT EXISTS server_player_seen (
      server_id INTEGER NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
      player_name TEXT NOT NULL,
      first_seen TEXT NOT NULL DEFAULT (datetime('now')),
      last_seen TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (server_id, player_name)
    );

    CREATE TABLE IF NOT EXISTS unifi_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      enabled INTEGER NOT NULL DEFAULT 0,
      host TEXT NOT NULL DEFAULT '',
      port INTEGER NOT NULL DEFAULT 443,
      site TEXT NOT NULL DEFAULT 'default',
      username TEXT NOT NULL DEFAULT '',
      password TEXT NOT NULL DEFAULT '',
      verify_tls INTEGER NOT NULL DEFAULT 0,
      grace_seconds INTEGER NOT NULL DEFAULT 90
    );

    INSERT OR IGNORE INTO unifi_config (id) VALUES (1);

    CREATE TABLE IF NOT EXISTS server_unifi_rules (
      server_id INTEGER NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
      rule_id TEXT NOT NULL,
      rule_name TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (server_id, rule_id)
    );

    CREATE TABLE IF NOT EXISTS server_mod_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      server_id INTEGER NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      namespace TEXT NOT NULL DEFAULT '',
      package_name TEXT NOT NULL DEFAULT '',
      installed_version TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (server_id, file_name)
    );

    CREATE TABLE IF NOT EXISTS api_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      token_hint TEXT NOT NULL DEFAULT '',
      all_servers INTEGER NOT NULL DEFAULT 0,
      last_used_at INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS api_token_servers (
      token_id INTEGER NOT NULL REFERENCES api_tokens(id) ON DELETE CASCADE,
      server_id INTEGER NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
      PRIMARY KEY (token_id, server_id)
    );
  `);

  // Migrations for databases created before these columns existed
  const addColumnTo = (table: string, name: string, ddl: string) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  };

  const serverCols = db.prepare('PRAGMA table_info(servers)').all() as Array<{ name: string }>;
  const addColumn = (name: string, ddl: string) => {
    if (!serverCols.some((c) => c.name === name)) db.exec(`ALTER TABLE servers ADD COLUMN ${ddl}`);
  };
  addColumn('config_path', "config_path TEXT NOT NULL DEFAULT ''");
  addColumn('game_port', 'game_port INTEGER NOT NULL DEFAULT 0');
  addColumn('restart_enabled', 'restart_enabled INTEGER NOT NULL DEFAULT 0');
  addColumn('restart_time', "restart_time TEXT NOT NULL DEFAULT '04:00'");
  addColumn('restart_mode', "restart_mode TEXT NOT NULL DEFAULT 'daily'");
  addColumn('restart_interval_hours', 'restart_interval_hours INTEGER NOT NULL DEFAULT 6');

  addColumn('discord_show', 'discord_show INTEGER NOT NULL DEFAULT 1');
  addColumn('discord_channel_id', "discord_channel_id TEXT NOT NULL DEFAULT ''");
  addColumn('rcon_username', "rcon_username TEXT NOT NULL DEFAULT ''");
  addColumn('db_host', "db_host TEXT NOT NULL DEFAULT ''");
  addColumn('db_port', 'db_port INTEGER NOT NULL DEFAULT 3306');
  addColumn('db_user', "db_user TEXT NOT NULL DEFAULT ''");
  addColumn('db_password', "db_password TEXT NOT NULL DEFAULT ''");
  addColumn('db_characters_db', "db_characters_db TEXT NOT NULL DEFAULT 'acore_characters'");
  addColumn('db_auth_db', "db_auth_db TEXT NOT NULL DEFAULT 'acore_auth'");
  addColumn('bot_account_prefix', "bot_account_prefix TEXT NOT NULL DEFAULT 'rndbot'");
  addColumn('address_mode', "address_mode TEXT NOT NULL DEFAULT 'auto'");
  addColumn('custom_address', "custom_address TEXT NOT NULL DEFAULT ''");
  addColumn('valheim_save_dir', "valheim_save_dir TEXT NOT NULL DEFAULT ''");
  addColumn('valheim_plugins_dir', "valheim_plugins_dir TEXT NOT NULL DEFAULT ''");

  addColumnTo('users', 'status', "status TEXT NOT NULL DEFAULT 'active'");
  addColumnTo('users', 'discord_id', "discord_id TEXT NOT NULL DEFAULT ''");
  addColumnTo('users', 'discord_username', "discord_username TEXT NOT NULL DEFAULT ''");
  addColumnTo('discord_config', 'oauth_enabled', 'oauth_enabled INTEGER NOT NULL DEFAULT 0');
  addColumnTo('discord_config', 'oauth_client_id', "oauth_client_id TEXT NOT NULL DEFAULT ''");
  addColumnTo('discord_config', 'oauth_client_secret', "oauth_client_secret TEXT NOT NULL DEFAULT ''");
  addColumnTo('discord_config', 'oauth_redirect_uri', "oauth_redirect_uri TEXT NOT NULL DEFAULT ''");
  addColumnTo('discord_config', 'oauth_restrict_to_guild', 'oauth_restrict_to_guild INTEGER NOT NULL DEFAULT 1');
  addColumnTo('discord_config', 'notify_channel_id', "notify_channel_id TEXT NOT NULL DEFAULT ''");
  addColumnTo('discord_config', 'notify_failed_logins', 'notify_failed_logins INTEGER NOT NULL DEFAULT 1');
  addColumnTo('discord_config', 'notify_new_players', 'notify_new_players INTEGER NOT NULL DEFAULT 1');
  addColumnTo('discord_config', 'notify_new_servers', 'notify_new_servers INTEGER NOT NULL DEFAULT 1');
  addColumnTo('discord_config', 'notify_login_role_id', "notify_login_role_id TEXT NOT NULL DEFAULT ''");
  addColumnTo('discord_config', 'command_channel_disabled_ids', "command_channel_disabled_ids TEXT NOT NULL DEFAULT '[]'");
  addColumnTo('discord_config', 'wow_bot_channel_disabled_ids', "wow_bot_channel_disabled_ids TEXT NOT NULL DEFAULT '[]'");
  addColumnTo('discord_config', 'wow_bot_channel_ids', "wow_bot_channel_ids TEXT NOT NULL DEFAULT '[]'");
  addColumnTo('server_permissions', 'can_configure', 'can_configure INTEGER NOT NULL DEFAULT 0');
  addColumnTo('discord_role_perms', 'can_create_wow_accounts', 'can_create_wow_accounts INTEGER NOT NULL DEFAULT 0');
  addColumnTo('discord_role_perms', 'can_manage_wow_bots', 'can_manage_wow_bots INTEGER NOT NULL DEFAULT 0');
  addColumnTo('wow_password_resets', 'purpose', "purpose TEXT NOT NULL DEFAULT 'reset'");
  addColumnTo('wow_password_resets', 'gm_level', 'gm_level INTEGER NOT NULL DEFAULT 0');

  // Broadcasts now use the NBSP trick instead of underscores (spaces render properly in-game)
  db.prepare(
    "UPDATE servers SET broadcast_template = 'Broadcast {message_nbsp}' WHERE broadcast_template = 'Broadcast {message_underscored}'"
  ).run();

  // One-time migration of the old control/rcon role lists into per-role permissions
  const dcCols = db.prepare('PRAGMA table_info(discord_config)').all() as Array<{ name: string }>;
  if (!dcCols.some((c) => c.name === 'roles_migrated')) {
    db.exec('ALTER TABLE discord_config ADD COLUMN roles_migrated INTEGER NOT NULL DEFAULT 0');
  }
  const cfg = db.prepare('SELECT * FROM discord_config WHERE id = 1').get() as any;
  if (cfg && !cfg.roles_migrated) {
    const parse = (json: string): string[] => {
      try {
        const v = JSON.parse(json);
        return Array.isArray(v) ? v.map(String) : [];
      } catch {
        return [];
      }
    };
    const control = new Set(parse(cfg.control_role_ids || '[]'));
    const rcon = new Set(parse(cfg.rcon_role_ids || '[]'));
    const ins = db.prepare(
      `INSERT OR REPLACE INTO discord_role_perms
       (role_id, role_name, can_use_commands, can_start, can_stop, can_restart, can_rcon, can_broadcast)
       VALUES (?, '', 1, ?, ?, ?, ?, ?)`
    );
    for (const id of new Set([...control, ...rcon])) {
      const c = control.has(id) ? 1 : 0;
      const r = rcon.has(id) ? 1 : 0;
      ins.run(id, c, c, c, r, r);
    }
    db.prepare('UPDATE discord_config SET roles_migrated = 1 WHERE id = 1').run();
  }

  // discord_status_messages moved from one row per channel to one row per server
  // (each server now gets its own message so buttons sit directly under it). The
  // old rows are just a message-ID cache, safe to discard and let the bot re-post.
  const statusMsgCols = db.prepare('PRAGMA table_info(discord_status_messages)').all() as Array<{ name: string }>;
  if (statusMsgCols.length > 0 && !statusMsgCols.some((c) => c.name === 'server_id')) {
    db.exec('DROP TABLE discord_status_messages');
    db.exec(`
      CREATE TABLE discord_status_messages (
        server_id INTEGER PRIMARY KEY,
        channel_id TEXT NOT NULL,
        message_id TEXT NOT NULL
      )
    `);
  }
}

// ---- Users ----

export function countUsers(): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
}

export function getUserByUsername(username: string): User | undefined {
  return db.prepare('SELECT * FROM users WHERE username = ?').get(username) as User | undefined;
}

export function getUserById(id: number): User | undefined {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as User | undefined;
}

export function getUserByDiscordId(discordId: string): User | undefined {
  if (!discordId) return undefined;
  return db.prepare('SELECT * FROM users WHERE discord_id = ?').get(discordId) as User | undefined;
}

export function listUsers(): User[] {
  return db.prepare('SELECT * FROM users ORDER BY username').all() as User[];
}

export function createUser(username: string, passwordHash: string, role: string): User {
  const info = db
    .prepare('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)')
    .run(username, passwordHash, role);
  return getUserById(Number(info.lastInsertRowid))!;
}

/** Signs up a new pending user from a verified Discord identity. Disambiguates username collisions. */
export function createOAuthUser(discordId: string, discordUsername: string): User {
  const base = discordUsername.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 28) || 'discord-user';
  let username = base;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const info = db
        .prepare(
          `INSERT INTO users (username, password_hash, role, status, discord_id, discord_username)
           VALUES (?, '', 'user', 'pending', ?, ?)`
        )
        .run(username, discordId, discordUsername);
      return getUserById(Number(info.lastInsertRowid))!;
    } catch (err: any) {
      if (!String(err?.message).includes('UNIQUE')) throw err;
      username = `${base}-${discordId.slice(-4)}${attempt > 0 ? attempt : ''}`;
    }
  }
  throw new Error('Could not allocate a unique username for this Discord account');
}

export function approveUser(id: number): void {
  db.prepare("UPDATE users SET status = 'active' WHERE id = ?").run(id);
}

export function linkDiscordAccount(userId: number, discordId: string, discordUsername: string): void {
  db.prepare('UPDATE users SET discord_id = ?, discord_username = ? WHERE id = ?').run(
    discordId, discordUsername, userId
  );
}

export function unlinkDiscordAccount(userId: number): void {
  db.prepare("UPDATE users SET discord_id = '', discord_username = '' WHERE id = ?").run(userId);
}

export function updateUser(id: number, fields: { password_hash?: string; role?: string }): void {
  if (fields.password_hash !== undefined) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(fields.password_hash, id);
  }
  if (fields.role !== undefined) {
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(fields.role, id);
  }
}

export function deleteUser(id: number): void {
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
}

// ---- Servers ----

export function listServers(): GameServer[] {
  return db.prepare('SELECT * FROM servers ORDER BY name').all() as GameServer[];
}

export function getServerById(id: number): GameServer | undefined {
  return db.prepare('SELECT * FROM servers WHERE id = ?').get(id) as GameServer | undefined;
}

const SERVER_FIELDS = [
  'name', 'game', 'container_name', 'rcon_host', 'rcon_port', 'rcon_username', 'rcon_password',
  'broadcast_template', 'config_path', 'game_port', 'restart_enabled', 'restart_time', 'restart_mode',
  'restart_interval_hours', 'discord_show', 'discord_channel_id', 'db_host', 'db_port', 'db_user',
  'db_password', 'db_characters_db', 'db_auth_db', 'bot_account_prefix', 'address_mode', 'custom_address',
  'valheim_save_dir', 'valheim_plugins_dir',
] as const;

export function createServer(s: Omit<GameServer, 'id' | 'created_at'>): GameServer {
  const columns = SERVER_FIELDS.join(', ');
  const placeholders = SERVER_FIELDS.map((f) => `@${f}`).join(', ');
  const info = db.prepare(`INSERT INTO servers (${columns}) VALUES (${placeholders})`).run(s);
  return getServerById(Number(info.lastInsertRowid))!;
}

export function updateServer(id: number, s: Omit<GameServer, 'id' | 'created_at'>): void {
  const sets = SERVER_FIELDS.map((f) => `${f} = @${f}`).join(', ');
  db.prepare(`UPDATE servers SET ${sets} WHERE id = @id`).run({ ...s, id });
}

export function deleteServer(id: number): void {
  db.prepare('DELETE FROM servers WHERE id = ?').run(id);
}

// ---- Custom embed fields ----

export function listCustomFields(serverId: number): CustomField[] {
  return db.prepare('SELECT * FROM server_custom_fields WHERE server_id = ? ORDER BY id').all(serverId) as CustomField[];
}

export function setCustomFields(
  serverId: number,
  fields: Array<{ type: string; title: string; content: string }>
): void {
  const del = db.prepare('DELETE FROM server_custom_fields WHERE server_id = ?');
  const ins = db.prepare(
    'INSERT INTO server_custom_fields (server_id, type, title, content) VALUES (?, ?, ?, ?)'
  );
  db.transaction(() => {
    del.run(serverId);
    for (const f of fields) {
      const content = (f.content || '').trim();
      if (!content) continue;
      ins.run(serverId, f.type === 'link' ? 'link' : 'message', (f.title || '').trim(), content);
    }
  })();
}

// ---- Permissions ----

export function getPermission(userId: number, serverId: number): ServerPermission | undefined {
  return db
    .prepare('SELECT * FROM server_permissions WHERE user_id = ? AND server_id = ?')
    .get(userId, serverId) as ServerPermission | undefined;
}

export function listPermissionsForUser(userId: number): ServerPermission[] {
  return db.prepare('SELECT * FROM server_permissions WHERE user_id = ?').all(userId) as ServerPermission[];
}

export function setPermissionsForUser(
  userId: number,
  perms: Array<{
    server_id: number; can_view: boolean; can_control: boolean; can_rcon: boolean; can_configure: boolean;
  }>
): void {
  const del = db.prepare('DELETE FROM server_permissions WHERE user_id = ?');
  const ins = db.prepare(
    `INSERT INTO server_permissions (user_id, server_id, can_view, can_control, can_rcon, can_configure)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  db.transaction(() => {
    del.run(userId);
    for (const p of perms) {
      if (!p.can_view && !p.can_control && !p.can_rcon && !p.can_configure) continue;
      ins.run(
        userId, p.server_id, p.can_view ? 1 : 0, p.can_control ? 1 : 0, p.can_rcon ? 1 : 0, p.can_configure ? 1 : 0
      );
    }
  })();
}

// ---- Discord role permissions ----

export function listDiscordRolePerms(): DiscordRolePerm[] {
  return db.prepare('SELECT * FROM discord_role_perms ORDER BY role_name, role_id').all() as DiscordRolePerm[];
}

export function setDiscordRolePerms(rows: Array<Omit<DiscordRolePerm, never>>): void {
  const del = db.prepare('DELETE FROM discord_role_perms');
  const ins = db.prepare(
    `INSERT INTO discord_role_perms
     (role_id, role_name, can_use_commands, can_start, can_stop, can_restart, can_rcon, can_broadcast,
      can_create_wow_accounts, can_manage_wow_bots)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  db.transaction(() => {
    del.run();
    for (const r of rows) {
      ins.run(
        r.role_id, r.role_name, r.can_use_commands ? 1 : 0, r.can_start ? 1 : 0, r.can_stop ? 1 : 0,
        r.can_restart ? 1 : 0, r.can_rcon ? 1 : 0, r.can_broadcast ? 1 : 0, r.can_create_wow_accounts ? 1 : 0,
        r.can_manage_wow_bots ? 1 : 0
      );
    }
  })();
}

// ---- Discord status messages (one message per server, so buttons sit under their own embed) ----

export function listStatusMessages(): Array<{ server_id: number; channel_id: string; message_id: string }> {
  return db.prepare('SELECT * FROM discord_status_messages').all() as Array<{
    server_id: number; channel_id: string; message_id: string;
  }>;
}

export function getStatusMessage(serverId: number): { channel_id: string; message_id: string } | undefined {
  return db.prepare('SELECT channel_id, message_id FROM discord_status_messages WHERE server_id = ?').get(serverId) as
    | { channel_id: string; message_id: string }
    | undefined;
}

export function setStatusMessage(serverId: number, channelId: string, messageId: string): void {
  db.prepare(
    'INSERT OR REPLACE INTO discord_status_messages (server_id, channel_id, message_id) VALUES (?, ?, ?)'
  ).run(serverId, channelId, messageId);
}

export function deleteStatusMessage(serverId: number): void {
  db.prepare('DELETE FROM discord_status_messages WHERE server_id = ?').run(serverId);
}

// ---- Discord config ----

export function getDiscordConfig(): DiscordConfig {
  return db.prepare('SELECT * FROM discord_config WHERE id = 1').get() as DiscordConfig;
}

export function updateDiscordConfig(fields: Partial<DiscordConfig>): void {
  const allowed: Array<keyof DiscordConfig> = [
    'enabled', 'bot_token', 'guild_id', 'status_channel_id', 'status_message_id',
    'control_role_ids', 'rcon_role_ids', 'command_channel_ids', 'wow_bot_channel_ids',
    'command_channel_disabled_ids', 'wow_bot_channel_disabled_ids',
    'allow_start', 'allow_stop', 'allow_restart', 'allow_rcon', 'allow_broadcast',
    'rcon_command_allowlist',
    // oauth_enabled / oauth_client_id / oauth_client_secret are intentionally absent: Discord sign-in
    // credentials come from the environment now (see discordOAuth.ts) and can't be written via the API.
    'oauth_redirect_uri', 'oauth_restrict_to_guild',
    'notify_channel_id', 'notify_failed_logins', 'notify_new_players', 'notify_new_servers', 'notify_login_role_id',
  ];
  const keys = allowed.filter((k) => fields[k] !== undefined);
  if (keys.length === 0) return;
  const sets = keys.map((k) => `${k} = ?`).join(', ');
  db.prepare(`UPDATE discord_config SET ${sets} WHERE id = 1`).run(...keys.map((k) => fields[k]));
}

/** True if a pre-env-migration install still has OAuth credentials stored in the database. */
export function hasStoredOAuthCredentials(): boolean {
  const c = getDiscordConfig();
  return !!(c.oauth_client_id || c.oauth_client_secret);
}

/** Blanks legacy OAuth credentials in the database once they've been supplied via the environment. */
export function scrubStoredOAuthCredentials(): void {
  db.prepare("UPDATE discord_config SET oauth_client_id = '', oauth_client_secret = '', oauth_enabled = 0 WHERE id = 1").run();
}

// ---- Discord command log (audit trail for sensitive bot commands) ----

const COMMAND_LOG_MAX_ROWS = 2000;

export function logDiscordCommand(entry: {
  command: string; server_id: number | null; discord_user_id: string; discord_username: string;
  character_name: string; result: string; detail: string;
}): void {
  db.prepare(
    `INSERT INTO discord_command_log
     (command, server_id, discord_user_id, discord_username, character_name, result, detail)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    entry.command, entry.server_id, entry.discord_user_id, entry.discord_username,
    entry.character_name, entry.result, entry.detail
  );
  // Bound growth on a long-running server — this is an audit trail, not permanent history.
  db.prepare(
    `DELETE FROM discord_command_log WHERE id NOT IN (
       SELECT id FROM discord_command_log ORDER BY id DESC LIMIT ?
     )`
  ).run(COMMAND_LOG_MAX_ROWS);
}

export function listDiscordCommandLog(limit = 200): DiscordCommandLogEntry[] {
  return db
    .prepare('SELECT * FROM discord_command_log ORDER BY id DESC LIMIT ?')
    .all(limit) as DiscordCommandLogEntry[];
}

// ---- Server activity log (commands, broadcasts, container actions, config edits, player events) ----

const ACTIVITY_LOG_MAX_ROWS = 5000;

export function logServerActivity(entry: {
  server_id: number | null;
  kind: ActivityKind;
  source?: ActivitySource;
  actor?: string;
  detail?: string;
  target?: string;
  result?: string;
}): void {
  db.prepare(
    `INSERT INTO server_activity_log (server_id, kind, source, actor, detail, target, result)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    entry.server_id, entry.kind, entry.source || 'web', entry.actor || '',
    entry.detail || '', entry.target || '', entry.result || ''
  );
  db.prepare(
    `DELETE FROM server_activity_log WHERE id NOT IN (
       SELECT id FROM server_activity_log ORDER BY id DESC LIMIT ?
     )`
  ).run(ACTIVITY_LOG_MAX_ROWS);
}

export function listServerActivity(opts: {
  serverId?: number;
  kinds?: ActivityKind[];
  before?: number;
  limit?: number;
} = {}): ServerActivityEntry[] {
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.serverId !== undefined) {
    where.push('server_id = ?');
    params.push(opts.serverId);
  }
  if (opts.kinds && opts.kinds.length) {
    where.push(`kind IN (${opts.kinds.map(() => '?').join(', ')})`);
    params.push(...opts.kinds);
  }
  if (opts.before) {
    where.push('id < ?');
    params.push(opts.before);
  }
  const limit = Math.min(Math.max(opts.limit ?? 200, 1), 1000);
  params.push(limit);
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  return db
    .prepare(`SELECT * FROM server_activity_log ${clause} ORDER BY id DESC LIMIT ?`)
    .all(...params) as ServerActivityEntry[];
}

// ---- Player roster (who has connected, and when they were last seen) ----

/** Records that these names are connected right now: inserts new ones, bumps last_seen for all. */
export function touchPlayersSeen(serverId: number, names: string[]): void {
  if (names.length === 0) return;
  const stmt = db.prepare(
    `INSERT INTO server_player_seen (server_id, player_name, first_seen, last_seen)
     VALUES (?, ?, datetime('now'), datetime('now'))
     ON CONFLICT(server_id, player_name) DO UPDATE SET last_seen = datetime('now')`
  );
  const tx = db.transaction((list: string[]) => {
    for (const name of list) stmt.run(serverId, name);
  });
  tx(names);
}

export function listPlayersSeen(serverId: number): PlayerSeen[] {
  return db
    .prepare('SELECT * FROM server_player_seen WHERE server_id = ? ORDER BY last_seen DESC')
    .all(serverId) as PlayerSeen[];
}

// ---- WoW (AzerothCore) account links — creating a new account or resetting a password,
// both via a one-time public link instead of an admin typing it for the player ----

export function sweepExpiredWowAccountLinks(): void {
  db.prepare('DELETE FROM wow_password_resets WHERE expires_at < ?').run(Date.now());
}

export function createWowAccountLink(r: {
  token: string; server_id: number; purpose: string; username: string; gm_level: number;
  created_by: number; expires_at: number;
}): void {
  sweepExpiredWowAccountLinks();
  db.prepare(
    `INSERT INTO wow_password_resets (token, server_id, purpose, username, gm_level, created_by, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(r.token, r.server_id, r.purpose, r.username, r.gm_level, r.created_by, r.expires_at);
}

/** All non-expired links for a server (both purposes), for the "generated links" list. */
export function listWowAccountLinks(serverId: number): WowAccountLink[] {
  sweepExpiredWowAccountLinks();
  return db
    .prepare('SELECT * FROM wow_password_resets WHERE server_id = ? ORDER BY created_at DESC')
    .all(serverId) as WowAccountLink[];
}

export function getWowAccountLink(token: string): WowAccountLink | undefined {
  return db
    .prepare('SELECT * FROM wow_password_resets WHERE token = ? AND expires_at > ?')
    .get(token, Date.now()) as WowAccountLink | undefined;
}

export function deleteWowAccountLink(token: string): void {
  db.prepare('DELETE FROM wow_password_resets WHERE token = ?').run(token);
}

// ---- Invite links (sign up without Discord) ----

export function sweepExpiredInviteLinks(): void {
  db.prepare('DELETE FROM invite_links WHERE expires_at < ?').run(Date.now());
}

export function createInviteLink(r: {
  token: string; role: string; permissions: string; created_by: number; expires_at: number;
}): void {
  sweepExpiredInviteLinks();
  db.prepare(
    `INSERT INTO invite_links (token, role, permissions, created_by, expires_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(r.token, r.role, r.permissions, r.created_by, r.expires_at);
}

export function listInviteLinks(): InviteLink[] {
  sweepExpiredInviteLinks();
  return db.prepare('SELECT * FROM invite_links ORDER BY created_at DESC').all() as InviteLink[];
}

export function getInviteLink(token: string): InviteLink | undefined {
  return db
    .prepare('SELECT * FROM invite_links WHERE token = ? AND expires_at > ?')
    .get(token, Date.now()) as InviteLink | undefined;
}

export function deleteInviteLink(token: string): void {
  db.prepare('DELETE FROM invite_links WHERE token = ?').run(token);
}

// ---- UniFi integration (port-forward rules follow container state) ----

export function getUnifiConfig(): UnifiConfig {
  return db.prepare('SELECT * FROM unifi_config WHERE id = 1').get() as UnifiConfig;
}

export function updateUnifiConfig(fields: Partial<UnifiConfig>): void {
  const allowed: Array<keyof UnifiConfig> = [
    'enabled', 'host', 'port', 'site', 'username', 'password', 'verify_tls', 'grace_seconds',
  ];
  const keys = allowed.filter((k) => fields[k] !== undefined);
  if (keys.length === 0) return;
  const sets = keys.map((k) => `${k} = ?`).join(', ');
  db.prepare(`UPDATE unifi_config SET ${sets} WHERE id = 1`).run(...keys.map((k) => fields[k]));
}

export function listUnifiRules(serverId: number): UnifiRuleMapping[] {
  return db
    .prepare('SELECT * FROM server_unifi_rules WHERE server_id = ? ORDER BY rule_name, rule_id')
    .all(serverId) as UnifiRuleMapping[];
}

/** Every server-to-rule mapping, for the reconciler (one query instead of one per server). */
export function listAllUnifiRules(): UnifiRuleMapping[] {
  return db.prepare('SELECT * FROM server_unifi_rules').all() as UnifiRuleMapping[];
}

/**
 * Replaces a server's mapped rules. `rule_name` is stored alongside the id so a rule that is
 * deleted and recreated in UniFi (and so gets a new _id) can still be matched by name.
 */
export function setUnifiRules(serverId: number, rules: Array<{ rule_id: string; rule_name: string }>): void {
  const del = db.prepare('DELETE FROM server_unifi_rules WHERE server_id = ?');
  const ins = db.prepare(
    'INSERT OR REPLACE INTO server_unifi_rules (server_id, rule_id, rule_name) VALUES (?, ?, ?)'
  );
  db.transaction(() => {
    del.run(serverId);
    for (const r of rules) {
      const id = (r.rule_id || '').trim();
      if (!id) continue;
      ins.run(serverId, id, (r.rule_name || '').trim());
    }
  })();
}

/** Keeps stored rule names fresh so name-based recovery stays useful. */
export function renameUnifiRule(ruleId: string, ruleName: string): void {
  db.prepare('UPDATE server_unifi_rules SET rule_name = ? WHERE rule_id = ? AND rule_name != ?')
    .run(ruleName, ruleId, ruleName);
}

/** Repoints a mapping after a rule was recreated in UniFi under a new _id but the same name. */
export function remapUnifiRuleId(oldRuleId: string, newRuleId: string): void {
  db.prepare('UPDATE OR REPLACE server_unifi_rules SET rule_id = ? WHERE rule_id = ?').run(newRuleId, oldRuleId);
}

export function listModLinks(serverId: number): ModLink[] {
  return db
    .prepare('SELECT * FROM server_mod_links WHERE server_id = ? ORDER BY file_name')
    .all(serverId) as ModLink[];
}

export function getModLink(serverId: number, fileName: string): ModLink | undefined {
  return db
    .prepare('SELECT * FROM server_mod_links WHERE server_id = ? AND file_name = ?')
    .get(serverId, fileName) as ModLink | undefined;
}

export function upsertModLink(link: {
  server_id: number; file_name: string; namespace: string; package_name: string; installed_version: string;
}): void {
  db.prepare(`
    INSERT INTO server_mod_links (server_id, file_name, namespace, package_name, installed_version)
    VALUES (@server_id, @file_name, @namespace, @package_name, @installed_version)
    ON CONFLICT (server_id, file_name) DO UPDATE SET
      namespace = excluded.namespace,
      package_name = excluded.package_name,
      installed_version = excluded.installed_version
  `).run(link);
}

export function deleteModLink(serverId: number, fileName: string): void {
  db.prepare('DELETE FROM server_mod_links WHERE server_id = ? AND file_name = ?').run(serverId, fileName);
}

// ---- API tokens (read-only access for other programs) ----

export function listApiTokens(): ApiToken[] {
  return db.prepare('SELECT * FROM api_tokens ORDER BY name, id').all() as ApiToken[];
}

export function getApiToken(id: number): ApiToken | undefined {
  return db.prepare('SELECT * FROM api_tokens WHERE id = ?').get(id) as ApiToken | undefined;
}

export function findApiTokenByHash(hash: string): ApiToken | undefined {
  return db.prepare('SELECT * FROM api_tokens WHERE token_hash = ?').get(hash) as ApiToken | undefined;
}

export function listApiTokenServers(tokenId: number): number[] {
  return db.prepare('SELECT server_id FROM api_token_servers WHERE token_id = ?').pluck().all(tokenId) as number[];
}

interface ApiTokenFields {
  name: string;
  allServers: boolean;
  /** Kept even while allServers is on, so switching back restores the earlier choice. */
  serverIds: number[];
}

function setApiTokenServers(tokenId: number, serverIds: number[]): void {
  db.prepare('DELETE FROM api_token_servers WHERE token_id = ?').run(tokenId);
  const ins = db.prepare('INSERT INTO api_token_servers (token_id, server_id) VALUES (?, ?)');
  for (const id of serverIds) ins.run(tokenId, id);
}

export function createApiToken(t: ApiTokenFields & { hash: string; hint: string }): ApiToken {
  return db.transaction(() => {
    const info = db
      .prepare('INSERT INTO api_tokens (name, token_hash, token_hint, all_servers) VALUES (?, ?, ?, ?)')
      .run(t.name, t.hash, t.hint, t.allServers ? 1 : 0);
    const id = Number(info.lastInsertRowid);
    setApiTokenServers(id, t.serverIds);
    return getApiToken(id)!;
  })();
}

export function updateApiToken(id: number, t: ApiTokenFields): void {
  db.transaction(() => {
    db.prepare('UPDATE api_tokens SET name = ?, all_servers = ? WHERE id = ?').run(t.name, t.allServers ? 1 : 0, id);
    setApiTokenServers(id, t.serverIds);
  })();
}

export function replaceApiTokenSecret(id: number, hash: string, hint: string): void {
  db.prepare('UPDATE api_tokens SET token_hash = ?, token_hint = ?, last_used_at = NULL WHERE id = ?').run(hash, hint, id);
}

/** Written at most once a minute per token, so a client that polls doesn't cause a write per request. */
export function touchApiToken(id: number): void {
  const now = Date.now();
  db.prepare('UPDATE api_tokens SET last_used_at = ? WHERE id = ? AND COALESCE(last_used_at, 0) < ?').run(now, id, now - 60_000);
}

export function deleteApiToken(id: number): void {
  db.prepare('DELETE FROM api_tokens WHERE id = ?').run(id);
}
