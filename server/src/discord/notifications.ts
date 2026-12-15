import { EmbedBuilder } from 'discord.js';
import type { Client, Message } from 'discord.js';
import type { NotificationEvent } from '../notifier';
import type { DiscordConfig } from '../types';

/** Failed logins from one source are folded into one message for this long; lockouts post once per window. */
const GROUP_WINDOW_MS = 10 * 60_000;
const LOCKOUT_WINDOW_MS = 15 * 60_000;
/** Edits to a grouped message are batched so a brute-force run doesn't hit Discord's edit rate limit. */
const EDIT_DEBOUNCE_MS = 15_000;
const MAX_GROUPS = 500;
const MAX_PLAYERS_LISTED = 15;

interface Group {
  firstAt: number;
  windowMs: number;
  count: number;
  usernames: Set<string>;
  message: Message | null;
  build: (g: Group) => EmbedBuilder;
  editTimer: NodeJS.Timeout | null;
  /** Lockouts and other one-shot posts never get edited. */
  editable: boolean;
}

/** Attacker-controlled text (usernames) goes in inline code with nothing that could break out or ping. */
function safe(text: string, max = 64): string {
  const t = text.replace(/[`\r\n\u0000-\u001f]/g, ' ').trim().slice(0, max);
  return '`' + (t || '(empty)') + '`';
}

export class NotificationPoster {
  private groups = new Map<string, Group>();
  private lastErrorLogAt = 0;

  constructor(private readonly getClient: () => Client | null, private readonly getCfg: () => DiscordConfig | null) {}

  handle(event: NotificationEvent): void {
    this.process(event).catch((err) => this.logError(err));
  }

  /** Posts a test embed; returns an error message for the UI, or '' on success. */
  async sendTest(): Promise<string> {
    const cfg = this.getCfg();
    if (!cfg?.notify_channel_id) return 'Select a notification channel and save first.';
    try {
      const channel = await this.channel(cfg);
      if (!channel) return 'The bot is not connected, or it cannot see that channel.';
      await channel.send({
        embeds: [new EmbedBuilder().setColor(0x3b82f6).setTitle('🔔 Stormsmith notifications').setDescription('Test message — notifications will appear in this channel.')],
        allowedMentions: { parse: [] },
      });
      return '';
    } catch (err: any) {
      return `Could not post to the channel: ${err?.message || err}`;
    }
  }

  private async channel(cfg: DiscordConfig) {
    const client = this.getClient();
    if (!client?.isReady() || !cfg.notify_channel_id) return null;
    const ch = await client.channels.fetch(cfg.notify_channel_id).catch(() => null);
    return ch && ch.isTextBased() && 'send' in ch ? ch : null;
  }

  private enabled(cfg: DiscordConfig, event: NotificationEvent): boolean {
    switch (event.type) {
      case 'failed_login':
      case 'lockout':
      case 'pending_signup':
        return !!cfg.notify_failed_logins;
      case 'new_players':
        return !!cfg.notify_new_players;
      case 'new_server':
        return !!cfg.notify_new_servers;
    }
  }

  private async process(event: NotificationEvent): Promise<void> {
    const cfg = this.getCfg();
    if (!cfg || !cfg.notify_channel_id || !this.enabled(cfg, event)) return;
    const channel = await this.channel(cfg);
    if (!channel) return;

    // Only attempts and lockouts ping the role; a pending sign-up is informational.
    const pingRole = (event.type === 'failed_login' || event.type === 'lockout') && cfg.notify_login_role_id
      ? cfg.notify_login_role_id
      : '';
    const send = (embed: EmbedBuilder) =>
      channel.send({
        content: pingRole ? `<@&${pingRole}>` : undefined,
        embeds: [embed],
        allowedMentions: pingRole ? { roles: [pingRole] } : { parse: [] },
      });

    switch (event.type) {
      case 'failed_login': {
        const kind = event.reason;
        const build = (g: Group) => {
          const e = new EmbedBuilder()
            .setColor(0xef4444)
            .setTitle(kind === 'bad_password' ? '🔐 Failed login' : '🚫 Discord sign-in rejected')
            .addFields(
              { name: kind === 'bad_password' ? 'Username tried' : 'Discord user', value: [...g.usernames].map((u) => safe(u)).join(', ').slice(0, 1000) || '—' },
              { name: kind === 'bad_password' ? 'Source IP' : 'Reason', value: kind === 'bad_password' ? safe(event.ip) : (event.detail || 'Not allowed to sign in') },
              { name: 'Attempts', value: g.count > 1 ? `${g.count} in the last ${Math.round(GROUP_WINDOW_MS / 60_000)} min` : '1', inline: true },
            )
            .setTimestamp(g.firstAt);
          return e;
        };
        await this.postGrouped(`${kind}:${event.groupKey}`, event.username, GROUP_WINDOW_MS, true, build, send);
        return;
      }
      case 'lockout': {
        const build = (g: Group) =>
          new EmbedBuilder()
            .setColor(0xb91c1c)
            .setTitle('⛔ Login lockout triggered')
            .setDescription(
              event.scope === 'ip'
                ? `Too many failed sign-ins from ${safe(event.ip)}. Further attempts from it are blocked for a while.`
                : `Too many failed sign-ins for username ${safe(event.username)}. That username is temporarily locked.`
            )
            .setTimestamp(g.firstAt);
        await this.postGrouped(`lockout:${event.scope}:${event.scope === 'ip' ? event.ip : event.username.toLowerCase()}`, event.username, LOCKOUT_WINDOW_MS, false, build, send);
        return;
      }
      case 'pending_signup': {
        await send(
          new EmbedBuilder()
            .setColor(0xf59e0b)
            .setTitle('🆕 New Discord sign-up awaiting approval')
            .setDescription(`${safe(event.username)} signed in with Discord. Approve them on the Users page.`)
            .setTimestamp()
        );
        return;
      }
      case 'new_players': {
        const shown = event.players.slice(0, MAX_PLAYERS_LISTED).map((p) => safe(p, 40)).join(', ');
        const more = event.players.length > MAX_PLAYERS_LISTED ? ` …and ${event.players.length - MAX_PLAYERS_LISTED} more` : '';
        await send(
          new EmbedBuilder()
            .setColor(0x22c55e)
            .setTitle(`🎮 New player${event.players.length > 1 ? 's' : ''} on ${event.serverName}`)
            .setDescription(shown + more)
            .setFooter({ text: `First time seen on this server · ${event.game}` })
            .setTimestamp()
        );
        return;
      }
      case 'new_server': {
        await send(
          new EmbedBuilder()
            .setColor(0x06b6d4)
            .setTitle('➕ Server added to Stormsmith')
            .addFields(
              { name: 'Name', value: safe(event.serverName, 100), inline: true },
              { name: 'Game', value: safe(event.game, 40), inline: true },
              { name: 'Container', value: safe(event.containerName, 100), inline: true },
              { name: 'Added by', value: safe(event.addedBy, 64), inline: true },
            )
            .setTimestamp()
        );
        return;
      }
    }
  }

  /**
   * First event for a key posts immediately (and pings); later ones inside the window only bump a counter and
   * schedule one debounced edit of that message, so a flood becomes a single, updating message.
   */
  private async postGrouped(
    key: string,
    username: string,
    windowMs: number,
    editable: boolean,
    build: (g: Group) => EmbedBuilder,
    send: (embed: EmbedBuilder) => Promise<Message>
  ): Promise<void> {
    this.sweep();
    const existing = this.groups.get(key);
    if (existing && Date.now() - existing.firstAt < existing.windowMs) {
      existing.count++;
      if (existing.usernames.size < 5) existing.usernames.add(username);
      this.scheduleEdit(existing);
      return;
    }
    if (existing?.editTimer) clearTimeout(existing.editTimer);
    const group: Group = {
      firstAt: Date.now(), windowMs, count: 1, usernames: new Set([username]), message: null, build, editTimer: null, editable,
    };
    this.groups.set(key, group);
    group.message = await send(build(group)).catch((err) => {
      this.groups.delete(key); // let the next attempt try again rather than silently swallowing the window
      throw err;
    });
    // Attempts that arrived while the first message was still being sent only bumped the counter.
    if (group.count > 1) this.scheduleEdit(group);
  }

  /** One debounced edit per group, and only once the original message exists. */
  private scheduleEdit(group: Group): void {
    if (!group.editable || !group.message || group.editTimer) return;
    group.editTimer = setTimeout(() => {
      group.editTimer = null;
      group.message?.edit({ embeds: [group.build(group)] }).catch((err) => this.logError(err));
    }, EDIT_DEBOUNCE_MS);
    group.editTimer.unref();
  }

  private sweep(): void {
    const now = Date.now();
    for (const [k, g] of this.groups) if (now - g.firstAt >= g.windowMs && !g.editTimer) this.groups.delete(k);
    while (this.groups.size > MAX_GROUPS) {
      const oldest = this.groups.keys().next().value;
      if (oldest === undefined) break;
      this.groups.delete(oldest);
    }
  }

  private logError(err: unknown): void {
    if (Date.now() - this.lastErrorLogAt < 5 * 60_000) return;
    this.lastErrorLogAt = Date.now();
    console.warn('[discord] notification failed (check the bot can view/send in the notification channel):', (err as any)?.message || err);
  }
}
