/**
 * How long the export waits for a rendered note to finish. Other plugins
 * (Dataview, Tasks and the like) fill in their blocks after Obsidian's
 * renderer returns, and Mermaid draws late too. The export waits until the
 * note has stopped changing for a moment, up to a limit.
 */

/** The note counts as finished once nothing in it has changed for this long. */
export const QUIET_MS = 250;
/** The longest the export waits for the note to finish, from the start of the render. */
export const RENDER_WAIT_MS = 5000;
/** How often the wait looks again. */
export const RENDER_POLL_MS = 50;

export type WaitState = 'wait' | 'done' | 'timeout';

/** Whether to keep waiting, given when the note last changed and the deadline. */
export function waitState(lastChange: number, now: number, deadline: number, quietMs = QUIET_MS): WaitState {
	if (now - lastChange >= quietMs) return 'done';
	return now >= deadline ? 'timeout' : 'wait';
}
