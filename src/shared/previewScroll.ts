/**
 * Scroll and paging maths for the export preview, kept apart from the DOM so
 * it can be tested. A page box is its top offset and height inside the
 * scrolling preview, in pixels.
 */

export interface PageBox {
	top: number;
	height: number;
}

/** Where the reader is: the page at the top of the view, and how far into it (0–1). */
export interface ScrollAnchor {
	index: number;
	fraction: number;
}

/** The page at the top of the view, and how far down it the view starts. */
export function scrollAnchor(pages: readonly PageBox[], scrollTop: number): ScrollAnchor {
	if (pages.length === 0) return { index: 0, fraction: 0 };
	for (let i = 0; i < pages.length; i++) {
		const p = pages[i]!;
		if (scrollTop < p.top + p.height) {
			const fraction = p.height > 0 ? (scrollTop - p.top) / p.height : 0;
			return { index: i, fraction: Math.min(1, Math.max(0, fraction)) };
		}
	}
	return { index: pages.length - 1, fraction: 1 };
}

/**
 * The scrollTop that puts the same anchor back at the top after the pages
 * were rebuilt. A page that no longer exists falls back to the last one.
 */
export function scrollTopFor(pages: readonly PageBox[], anchor: ScrollAnchor): number {
	if (pages.length === 0) return 0;
	const p = pages[Math.min(anchor.index, pages.length - 1)]!;
	const fraction = anchor.index >= pages.length ? 1 : anchor.fraction;
	return Math.max(0, Math.round(p.top + fraction * p.height));
}

/**
 * Indexes of the pages that overlap the view, plus `extra` pages either side,
 * in the order they should be drawn: visible pages first, top to bottom.
 */
export function pagesToDraw(pages: readonly PageBox[], viewTop: number, viewHeight: number, extra = 1): number[] {
	const visible: number[] = [];
	for (let i = 0; i < pages.length; i++) {
		const p = pages[i]!;
		if (p.top < viewTop + viewHeight && p.top + p.height > viewTop) visible.push(i);
	}
	if (visible.length === 0) return pages.length ? [0] : [];
	const first = visible[0]!;
	const last = visible[visible.length - 1]!;
	const around: number[] = [];
	for (let d = 1; d <= extra; d++) {
		if (last + d < pages.length) around.push(last + d);
		if (first - d >= 0) around.push(first - d);
	}
	return [...visible, ...around];
}
