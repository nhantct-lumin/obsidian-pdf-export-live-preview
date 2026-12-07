import { tabStep } from '../shared/accessibility';

/**
 * Keyboard for elements that act like buttons but aren't <button>s (13.2):
 * Enter and Space run `fn`, as they would on a button.
 */
export function onActivate(el: HTMLElement, fn: () => void): void {
	el.addEventListener('keydown', (e) => {
		if (e.target !== el || e.isComposing) return;
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			fn();
		}
	});
}

/**
 * A row of tabs that the arrow keys, Home and End move through, with only the
 * selected one in the Tab order (13.2). `pick` gets the index of the tab to
 * select; `focus` is called afterwards, so a list built again can put the focus
 * back on the new tab.
 */
export function rovingTabs(buttons: readonly HTMLElement[], selected: number, pick: (index: number) => void, focus?: () => void): void {
	buttons.forEach((b, i) => {
		b.tabIndex = i === selected ? 0 : -1;
		b.addEventListener('keydown', (e) => {
			const next = tabStep(e.key, i, buttons.length);
			if (next === null) return;
			e.preventDefault();
			pick(next);
			if (focus) focus();
			else buttons[next]?.focus();
		});
	});
}

/** Moves the focus to `el` once the window has finished opening. */
export function focusSoon(el: HTMLElement | null | undefined): void {
	if (!el) return;
	window.setTimeout(() => el.focus(), 0);
}
