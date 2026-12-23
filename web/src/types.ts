export type Role = 'admin' | 'user';
export type UserStatus = 'active' | 'pending';

export interface User {
  id: number;
  username: string;
  role: Role;
  // Present on the admin Users list; the minimal auth-response shape omits these.
  status?: UserStatus;
  discord_username?: string;
  has_password?: boolean;
  created_at?: string;
}

export interface Account {
  username: string;
  role: Role;
  discord_username: string;
  has_password: boolean;
  password_login_enabled: boolean;
}

export type ContainerState =
  | 'running' | 'paused' | 'exited' | 'restarting'
  | 'created' | 'dead' | 'removing' | 'not_found';

export interface GameServer {
  id: number;
  name: string;
  game: string;
  container_name: string;
  broadcast_template: string;
  config_path: string;
  game_port: number;
  restart_enabled: boolean;
  restart_time: string;
  restart_mode: 'daily' | 'interval';
  restart_interval_hours: number;
  discord_show: boolean;
  discord_channel_id: string;
  rcon_configured: boolean;
  db_configured: boolean;
  address: string | null;
  address_mode: 'auto' | 'custom' | 'hidden';
  custom_address: string;
  custom_fields: CustomField[];
  state: ContainerState;
  statusText: string;
  cpuPercent?: number | null;
  memUsageBytes?: number | null;
  memLimitBytes?: number | null;
  playerCount?: number | null;
  players?: string[] | null;
  startedAt?: string | null;
  nextRestartAt?: string | null;
  can_control: boolean;
  can_rcon: boolean;
  can_configure: boolean;
  rcon_host?: string;
  rcon_port?: number;
  rcon_username?: string;
  rcon_password?: string;
  db_host?: string;
  db_port?: number;
  db_user?: string;
  db_password?: string;
  db_characters_db?: string;
  db_auth_db?: string;
  bot_account_prefix?: string;
  valheim_save_dir?: string;
  valheim_plugins_dir?: string;
  unifi_rule_ids?: string[];
  unifi_warning?: string;
  created_at?: string;
}

export interface UnifiConfigView {
  enabled: number;
  host: string;
  port: number;
  site: string;
  username: string;
  password: string;
  verify_tls: number;
  grace_seconds: number;
  password_set: boolean;
  connected: boolean;
  last_error: string;
  last_sync: string | null;
}

export interface ServerActivityEntry {
  id: number;
  serverId: number | null;
  serverName: string | null;
  kind: 'command' | 'broadcast' | 'action' | 'config' | 'player';
  source: 'web' | 'discord' | 'monitor' | 'scheduler';
  actor: string;
  detail: string;
  target: string;
  result: string;
  createdAt: string;
}

export interface RosterPlayer {
  name: string;
  online: boolean;
  lastSeen: string | null;
  firstSeen: string | null;
}

export interface ApiTokenFields {
  name: string;
  allServers: boolean;
  serverIds: number[];
}

export interface ApiTokenView extends ApiTokenFields {
  id: number;
  hint: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface UnifiRule {
  id: string;
  name: string;
  enabled: boolean;
  dstPort: string;
  fwd: string;
  fwdPort: string;
  proto: string;
  serverIds: number[];
}

export interface ServerStatusUpdate {
  serverId: number;
  name: string;
  game: string;
  containerName: string;
  state: ContainerState;
  statusText: string;
  cpuPercent: number | null;
  memUsageBytes: number | null;
  memLimitBytes: number | null;
  playerCount: number | null;
  players: string[] | null;
  gamePort: number;
  startedAt: string | null;
}

export interface ContainerSummary {
  id: string;
  name: string;
  image: string;
  state: ContainerState;
  statusText: string;
  imported: boolean;
}

export interface DiscordRolePerm {
  role_id: string;
  role_name: string;
  can_use_commands: boolean | number;
  can_start: boolean | number;
  can_stop: boolean | number;
  can_restart: boolean | number;
  can_rcon: boolean | number;
  can_broadcast: boolean | number;
  can_create_wow_accounts: boolean | number;
  can_manage_wow_bots: boolean | number;
}

export interface CustomField {
  id?: number;
  type: 'message' | 'link';
  title: string;
  content: string;
}

export interface WowAccount {
  username: string;
  online: boolean;
  lastLogin: string | null;
}

export interface WowCharacter {
  name: string;
  level: number;
  race: string;
  class: string;
  online: boolean;
}

export type WowAccountLinkPurpose = 'create' | 'reset';

export interface WowAccountLink {
  token: string;
  purpose: WowAccountLinkPurpose;
  username: string;
  gmLevel: number;
  expiresAt: string;
  createdAt: string;
}

export interface DiscordLogEntry {
  id: number;
  command: string;
  serverId: number | null;
  serverName: string | null;
  discordUserId: string;
  discordUsername: string;
  characterName: string;
  result: string;
  detail: string;
  createdAt: string;
}

export interface InviteLink {
  token: string;
  role: Role;
  expiresAt: string;
  createdAt: string;
}

export interface ModThunderstoreLink {
  namespace: string;
  packageName: string;
  version: string;
}

export interface ModEntry {
  name: string;
  size: number;
  isDir: boolean;
  /** Best-effort matching BepInEx .cfg filename, if one was detected (Valheim only). */
  configFile?: string | null;
  /** Thunderstore package this mod is linked to, if any (Valheim only). */
  thunderstoreLink?: ModThunderstoreLink | null;
}

export interface BepInExSetting {
  id: string;
  section: string;
  key: string;
  value: string;
  description?: string;
  type?: string;
  acceptableValues?: string[];
  range?: { min: number; max: number };
}

export interface BepInExSection {
  name: string;
  settings: BepInExSetting[];
}

export interface Permission {
  server_id: number;
  can_view: boolean;
  can_control: boolean;
  can_rcon: boolean;
  can_configure: boolean;
}

export interface DiscordConfigView {
  enabled: number;
  bot_token: string;
  bot_token_set: boolean;
  bot_running: boolean;
  bot_error: string;
  guild_id: string;
  status_channel_id: string;
  control_role_ids: string;
  rcon_role_ids: string;
  command_channel_ids: string;
  wow_bot_channel_ids: string;
  command_channel_disabled_ids: string;
  wow_bot_channel_disabled_ids: string;
  allow_start: number;
  allow_stop: number;
  allow_restart: number;
  allow_rcon: number;
  allow_broadcast: number;
  rcon_command_allowlist: string;
  /** Derived server-side: env credentials present and a redirect URI saved. Not editable from the UI. */
  oauth_enabled: boolean;
  /** Read-only, from DISCORD_CLIENT_ID. */
  oauth_client_id: string;
  oauth_env_configured: boolean;
  oauth_redirect_uris: string[];
  oauth_restrict_to_guild: number;
  notify_channel_id: string;
  notify_failed_logins: number;
  notify_new_players: number;
  notify_new_servers: number;
  notify_login_role_id: string;
}

export type ServerAction = 'start' | 'stop' | 'restart' | 'pause' | 'unpause';

export interface GamePreset {
  label: string;
  rconPort: number;
  gamePort: number;
  broadcast: string;
  /** Whether this game has any remote console at all (RCON, SOAP, etc.) — controls whether RCON/console UI shows. */
  supportsConsole: boolean;
}

export const GAME_PRESETS: Record<string, GamePreset> = {
  palworld: { label: 'Palworld', rconPort: 25575, gamePort: 8211, broadcast: 'Broadcast {message_nbsp}', supportsConsole: true },
  minecraft: { label: 'Minecraft', rconPort: 25575, gamePort: 25565, broadcast: 'say {message}', supportsConsole: true },
  satisfactory: { label: 'Satisfactory', rconPort: 0, gamePort: 7777, broadcast: '', supportsConsole: false },
  // supportsConsole stays false: Valheim only gets a console when a BepInEx RCON mod
  // (ValheimRcon) is detected on the server, handled per-server in the UI. The broadcast
  // template is ValheimRcon's `say` so scheduled-restart warnings work once RCON is set up.
  valheim: { label: 'Valheim', rconPort: 2458, gamePort: 2456, broadcast: 'say {message}', supportsConsole: false },
  rust: { label: 'Rust', rconPort: 28016, gamePort: 28015, broadcast: 'say {message}', supportsConsole: true },
  ark: { label: 'ARK: Survival', rconPort: 27020, gamePort: 7777, broadcast: 'ServerChat {message}', supportsConsole: true },
  '7dtd': { label: '7 Days to Die', rconPort: 8081, gamePort: 26900, broadcast: 'say "{message}"', supportsConsole: true },
  azerothcore: { label: 'AzerothCore (WoW)', rconPort: 7878, gamePort: 8085, broadcast: '.announce {message}', supportsConsole: true },
  custom: { label: 'Other / Custom', rconPort: 0, gamePort: 0, broadcast: 'say {message}', supportsConsole: true },
};

export function gameSupportsConsole(game: string): boolean {
  return GAME_PRESETS[game]?.supportsConsole ?? true;
}
