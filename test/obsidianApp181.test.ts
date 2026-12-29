import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDocument } from '../src/shared/exportHtml';
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions, sanitizeExportOptions } from '../src/shared/exportOptions';

/** Two faults that only showed in Obsidian itself: found on 1.15.1, 2026-12-29. */

const opts = (over: Partial<ExportOptions> = {}): ExportOptions => sanitizeExportOptions({ ...DEFAULT_EXPORT_OPTIONS, ...over });

describe('images in the page margins', () => {
	const LOGO = { url: 'data:image/png;base64,QUJD', ratio: 3 };
	const loader = (html: string): string => /html::before \{[^}]*\}/.exec(html)?.[0] ?? '';

	it('are loaded with the page, or the PDF is made without them', () => {
		const html = buildDocument('<p>x</p>', 'T', opts({ headerImage: 'logo.png' }), '', '', { headerImage: LOGO });
		const url = /@top-right \{ content: (url\("[^"]*"\))/.exec(html)![1]!;
		expect(loader(html)).toContain(url);
	});

	it('also when the logo is only on the first page', () => {
		expect(loader(buildDocument('', 'T', opts({ headerImage: 'logo.png', headerImagePages: 'first' }), '', '', { headerImage: LOGO }))).toContain('data:image/svg+xml');
	});

	it('include the watermark', () => {
		expect(loader(buildDocument('', 'T', opts({ watermarkText: 'DRAFT' })))).toContain('data:image/svg+xml');
	});

	it('add nothing to a page without them', () => {
		expect(buildDocument('', 'T', opts())).not.toContain('html::before');
	});
});

describe("Obsidian's own names", () => {
	// Modal.open() writes these on the window. A field of ours called `selection` was overwritten,
	// and every export from the window failed. Read from Obsidian 1.15.1.
	const MODAL_FIELDS = 'app bgEl bgOpacity containerEl contentEl dimBackground hasInitialInputFocus headerEl isAnimated isOpen modalEl scope selection shouldAnimateOpen shouldRestoreSelection titleEl win animateClose animateOpen canAnimate canDismiss close doc getRootEl onClickOutside onEscapeKey onHistoryBack onWindowClose open setBackgroundOpacity setCloseCallback setContent setDimBackground setTitle'.split(' ');

	it('are not used for fields and methods of our windows', () => {
		const windows = readdirSync('src/ui').map((f) => ({ f, code: readFileSync(`src/ui/${f}`, 'utf8') })).filter(({ code }) => /extends Modal\b/.test(code));
		expect(windows.length).toBeGreaterThan(5);
		const clashes = windows.flatMap(({ f, code }) =>
			Array.from(code.matchAll(/\b(?:private|protected|public)\s+(?:(?:readonly|async|get|set|static)\s+)*(\w+)/g), (m) => m[1]!)
				.filter((name) => MODAL_FIELDS.includes(name))
				.map((name) => `${f}: ${name}`),
		);
		expect(clashes).toEqual([]);
	});
});
