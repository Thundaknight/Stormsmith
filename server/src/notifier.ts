import { EventEmitter } from 'events';

/**
 * Tiny event bus between the places that notice things (login routes, the status monitor, server import)
 * and the Discord bot that posts them. A bus — not a direct import of the bot — because the bot already
 * imports the monitor, so the monitor importing the bot would be a cycle. Emitting is always safe: with the
 * bot off or notifications unconfigured, events simply go nowhere.
 */
export type NotificationEvent =
  | { type: 'failed_login'; reason: 'bad_password' | 'discord_rejected'; username: string; ip: string; detail?: string; groupKey: string }
  | { type: 'lockout'; scope: 'ip' | 'username'; username: string; ip: string }
  | { type: 'pending_signup'; username: string }
  | { type: 'new_players'; serverName: string; game: string; players: string[] }
  | { type: 'new_server'; serverName: string; game: string; containerName: string; addedBy: string };

class Notifier extends EventEmitter {
  notify(event: NotificationEvent): void {
    try {
      this.emit('event', event);
    } catch (err) {
      console.error('[notify] listener failed:', err);
    }
  }
}

export const notifier = new Notifier();
