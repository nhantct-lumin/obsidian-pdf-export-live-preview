import { describe, expect, it } from 'vitest';
import { type PageBox, pagesToDraw, scrollAnchor, scrollTopFor } from '../src/shared/previewScroll';

/** `count` pages of `height` px with a `gap` between them, starting at `pad`. */
const pages = (count: number, height = 600, gap = 16, pad = 12): PageBox[] =>
	Array.from({ length: count }, (_, i) => ({ top: pad + i * (height + gap), height }));

describe('preview scroll anchor', () => {
	it('finds the page at the top of the view and how far into it', () => {
		const p = pages(5);
		expect(scrollAnchor(p, 0)).toEqual({ index: 0, fraction: 0 });
		expect(scrollAnchor(p, 12 + 300)).toEqual({ index: 0, fraction: 0.5 });
		expect(scrollAnchor(p, 12 + 616 * 2 + 150)).toEqual({ index: 2, fraction: 0.25 });
	});

	it('counts the gap after a page as the start of the next one', () => {
		expect(scrollAnchor(pages(3), 12 + 605)).toEqual({ index: 1, fraction: 0 });
	});

	it('handles an empty preview and a view past the last page', () => {
		expect(scrollAnchor([], 500)).toEqual({ index: 0, fraction: 0 });
		expect(scrollAnchor(pages(2), 99999)).toEqual({ index: 1, fraction: 1 });
	});

	it('returns to the same place after the pages are rebuilt at another size', () => {
		const anchor = scrollAnchor(pages(5), 12 + 616 * 3 + 300);
		const bigger = pages(5, 800);
		expect(scrollTopFor(bigger, anchor)).toBe(12 + 816 * 3 + 400);
	});

	it('goes to the end of the last page when the document got shorter', () => {
		const anchor = { index: 7, fraction: 0.3 };
		expect(scrollTopFor(pages(3), anchor)).toBe(12 + 616 * 2 + 600);
		expect(scrollTopFor([], anchor)).toBe(0);
	});
});

describe('pages to draw', () => {
	it('draws the pages in view first, then one either side', () => {
		const p = pages(10);
		// View from the middle of page 3 to the middle of page 4 (0-based 3 and 4).
		expect(pagesToDraw(p, 12 + 616 * 3 + 300, 616)).toEqual([3, 4, 5, 2]);
	});

	it('stays inside the document at either end', () => {
		const p = pages(3);
		expect(pagesToDraw(p, 0, 500)).toEqual([0, 1]);
		expect(pagesToDraw(p, 12 + 616 * 2, 500)).toEqual([2, 1]);
	});

	it('draws the first page when nothing is in view yet', () => {
		expect(pagesToDraw(pages(4), 0, 0)).toEqual([0]);
		expect(pagesToDraw([], 0, 500)).toEqual([]);
	});
});
