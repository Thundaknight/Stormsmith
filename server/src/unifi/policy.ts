import type { ContainerState } from '../types';

/**
 * The decision half of the UniFi reconciler, kept free of I/O so it can be reasoned
 * about (and exercised) on its own. `sync.ts` supplies the observed container states
 * and applies whatever this returns.
 */

export function isRunning(state: ContainerState | undefined): boolean {
  return state === 'running';
}

/**
 * Records when each server was first observed not running, and forgets servers that no
 * longer exist. Mutates `offSince` in place — it is the caller's long-lived memory.
 *
 * The clock starts at first *observation*, never retroactively, which is what makes a
 * cold start safe: when Stormsmith itself restarts with a server already stopped, it
 * waits a full grace window before touching anything instead of acting on a single
 * unverified reading.
 */
export function trackOffSince(
  offSince: Map<number, number>,
  stateById: Map<number, ContainerState>,
  now: number
): void {
  for (const [serverId, state] of stateById) {
    if (isRunning(state)) offSince.delete(serverId);
    else if (!offSince.has(serverId)) offSince.set(serverId, now);
  }
  for (const id of [...offSince.keys()]) {
    if (!stateById.has(id)) offSince.delete(id);
  }
}

/**
 * What a rule's `enabled` flag should be, given every server mapped to it.
 *
 * - `true`  — enable now. Any mapped server running is enough, and there is no delay:
 *             a port must be open the moment the server can accept players.
 * - `false` — disable now. Every mapped server has been down for at least the grace window.
 * - `null`  — leave it alone: still inside the grace window, or no mapped server's state
 *             is known yet.
 *
 * The asymmetry is the whole trick. Because only the disable direction waits, a container
 * restart — back to 'running' in seconds — never reaches the point of being written, so
 * restarts never close a port without needing to be special-cased anywhere.
 */
export function desiredRuleState(
  serverIds: number[],
  stateById: Map<number, ContainerState>,
  offSince: Map<number, number>,
  graceMs: number,
  now: number
): boolean | null {
  const known = serverIds.filter((id) => stateById.has(id));
  if (known.length === 0) return null;
  // A rule shared by several servers stays open while any one of them is up.
  if (known.some((id) => isRunning(stateById.get(id)))) return true;
  const newestOff = Math.max(...known.map((id) => offSince.get(id) ?? now));
  return now - newestOff >= graceMs ? false : null;
}

export type PortState = 'open' | 'closed' | 'no_rule' | 'unknown';

interface RuleView {
  _id: string;
  name: string;
  enabled: boolean;
  dst_port?: string;
}

/** Whether a UniFi port field ("7777", "2456-2458" or "7777,8888") covers a port. */
export function coversPort(dstPort: string | undefined, port: number): boolean {
  return String(dstPort ?? '')
    .split(',')
    .some((part) => {
      const [lo, hi = lo] = part.split('-').map((p) => parseInt(p, 10));
      return lo <= port && port <= hi;
    });
}

/**
 * Whether a server's port is open on UniFi, going by the console's own rules.
 *
 * Mapped rules decide when there are any, and all of them have to be on. A server without a
 * mapping falls back to whichever rule covers its game port.
 */
export function portState(
  rules: RuleView[],
  mapped: Array<{ rule_id: string; rule_name: string }>,
  gamePort: number
): PortState {
  if (mapped.length > 0) {
    const found = mapped.map(
      (m) => rules.find((r) => r._id === m.rule_id)
        ?? rules.find((r) => !!m.rule_name && r.name?.toLowerCase() === m.rule_name.toLowerCase())
    );
    if (found.every((r) => !r)) return 'no_rule';
    return found.every((r) => r?.enabled) ? 'open' : 'closed';
  }
  if (!gamePort) return 'unknown';
  const covering = rules.filter((r) => coversPort(r.dst_port, gamePort));
  if (covering.length === 0) return 'no_rule';
  return covering.some((r) => r.enabled) ? 'open' : 'closed';
}
