import { describe, expect, it } from 'vitest';
import {
	COVER_CLASS,
	MAX_BATCH_NOTES,
	type RenderedPart,
	TOC_CLASS,
	assembleBody,
	headingId,
	orientationRuns,
	sortForExport,
	titlePageHtml,
	titlePageInfo,
	tocHtml,
} from '../src/shared/documentParts';
import { buildCss, pageCss } from '../src/shared/exportHtml';
import { PAGE_BREAK_HTML, applyPageBreaks, orientationMarker } from '../src/shared/exportMarkdown';
import { DEFAULT_EXPORT_OPTIONS, EXPORT_STYLES, type ExportOptions, PAPER_MM, paperOf, sanitizeExportOptions } from '../src/shared/exportOptions';
import { optionsForNote } from '../src/shared/noteExportOptions';

const opts = (over: Partial<ExportOptions> = {}): ExportOptions => ({ ...DEFAULT_EXPORT_OPTIONS, ...over });
const h = (level: number, text: string, id = `h-${text.toLowerCase()}`) => ({ level, text, id });

describe('heading ids (7.1)', () => {
	it('makes readable, unique ids', () => {
		const used = new Set<string>();
		expect(headingId('Getting started', used)).toBe('h-getting-started');
		expect(headingId('Getting started', used)).toBe('h-getting-started-2');
		expect(headingId('  Q&A: what? ', used)).toBe('h-q-a-what');
		expect(headingId('Tiếng Việt có dấu', used)).toBe('h-tieng-viet-co-dau');
		expect(headingId('日本語', used)).toBe('h-日本語');
		expect(headingId('!!!', used)).toBe('h-section');
		expect(headingId('One', used, 'n2-')).toBe('h-n2-one');
	});
});

describe('table of contents (7.1)', () => {
	it('is empty without headings', () => {
		expect(tocHtml([], 3)).toBe('');
		expect(tocHtml([h(4, 'Deep')], 3)).toBe('');
	});

	it('nests by level and links to the ids', () => {
		const html = tocHtml([h(1, 'A'), h(2, 'A1'), h(2, 'A2'), h(3, 'A2x'), h(1, 'B')], 3);
		expect(html).toBe(
			`<nav class="${TOC_CLASS}"><div class="${TOC_CLASS}-title" role="heading" aria-level="1">Contents</div>` +
				'<ol><li dir="auto"><a href="#h-a">A</a><ol><li dir="auto"><a href="#h-a1">A1</a></li><li dir="auto"><a href="#h-a2">A2</a><ol><li dir="auto"><a href="#h-a2x">A2x</a></li></ol></li></ol></li><li dir="auto"><a href="#h-b">B</a></li></ol></nav>',
		);
	});

	it('leaves out levels below the depth', () => {
		const html = tocHtml([h(1, 'A'), h(2, 'A1'), h(3, 'A1x')], 2);
		expect(html).toContain('A1</a>');
		expect(html).not.toContain('A1x');
	});

	it('copes with skipped levels and a document that starts deeper', () => {
		const html = tocHtml([h(2, 'Intro'), h(1, 'Top'), h(3, 'Deep'), h(2, 'Mid')], 3);
		const opens = html.split('<ol>').length - 1;
		const closes = html.split('</ol>').length - 1;
		expect(opens).toBe(closes);
		expect(html.split('<li dir="auto">').length).toBe(html.split('</li>').length);
		expect(html).toContain('<a href="#h-deep">Deep</a></li></ol></li><li dir="auto"><a href="#h-mid">Mid</a>');
	});

	it('escapes heading text', () => {
		expect(tocHtml([h(1, '<b>&', 'h-x')], 3)).toContain('<a href="#h-x">&lt;b&gt;&amp;</a>');
	});
});

describe('title page (7.2)', () => {
	it('reads title, subtitle, author and date from properties', () => {
		expect(titlePageInfo({ title: 'Plan', subtitle: 'Draft 2', author: ['Ann', 'Bo'], date: '2026-12-05' }, 'file')).toEqual({
			title: 'Plan',
			subtitle: 'Draft 2',
			author: 'Ann, Bo',
			date: '2026-12-05',
		});
		expect(titlePageInfo({ authors: 'Team' }, 'My note')).toEqual({ title: 'My note', author: 'Team' });
		expect(titlePageInfo(undefined, '')).toEqual({ title: 'Untitled' });
		expect(titlePageInfo({ title: 42, subtitle: { a: 1 } }, 'x')).toEqual({ title: '42' });
	});

	it('prints only the lines it has, escaped', () => {
		const html = titlePageHtml({ title: 'A <b>', date: '2026' });
		expect(html).toBe(`<section class="${COVER_CLASS}"><div class="${COVER_CLASS}-title" dir="auto">A &lt;b&gt;</div><div class="${COVER_CLASS}-date" dir="auto">2026</div></section>`);
	});

	it('sits on its own page, with no margins and no header or footer', () => {
		const css = pageCss(opts({ headerText: 'H' }));
		expect(css).toContain('@page lumin-cover { margin: 0; counter-reset: page 0; @top-left { content: none; }');
		expect(css).toContain('@bottom-right { content: none; }');
		const full = buildCss(opts({ pageSize: 'Letter', landscape: true }));
		expect(full).toContain(`.${COVER_CLASS} { page: lumin-cover; box-sizing: border-box; height: ${PAPER_MM.Letter.width - 1}mm;`);
	});
});

describe('orientation (7.3)', () => {
	it('turns /// landscape and /// portrait into markers, not inside code', () => {
		const md = ['a', '/// landscape', 'b', '```', '/// portrait', '```', '///   Portrait', 'c'].join('\n');
		const out = applyPageBreaks(md, false);
		expect(out.split(orientationMarker('landscape')).length - 1).toBe(1);
		expect(out.split(orientationMarker('portrait')).length - 1).toBe(1);
		expect(out).toContain('```\n/// portrait\n```');
		expect(out).not.toContain(PAGE_BREAK_HTML);
	});

	it('splits blocks into runs between markers', () => {
		expect(orientationRuns([null, 'landscape', null, null, 'portrait', null])).toEqual([
			{ orientation: 'landscape', from: 2, to: 4 },
			{ orientation: 'portrait', from: 5, to: 6 },
		]);
		expect(orientationRuns([null, null])).toEqual([]);
		expect(orientationRuns(['landscape'])).toEqual([]);
		expect(orientationRuns(['landscape', 'portrait', null])).toEqual([{ orientation: 'portrait', from: 2, to: 3 }]);
	});

	it('has a named page for each orientation, keeping the paper size', () => {
		const css = pageCss(opts({ pageSize: 'A5' }));
		expect(css).toContain('@page lumin-landscape { size: A5 landscape; }');
		expect(css).toContain('@page lumin-portrait { size: A5 portrait; }');
		expect(buildCss(opts())).toContain('.lumin-landscape { page: lumin-landscape; }');
	});
});

describe('assembling the PDF body', () => {
	const part = (html: string, css = '', headings = [h(1, 'A')]): RenderedPart => ({ html, css, headings });

	it('is just the note by default', () => {
		expect(assembleBody([part('<p>x</p>', 'm')], opts(), { title: 'T' })).toEqual({ html: '<p>x</p>', css: 'm' });
	});

	it('puts the title page, then the contents, then the note', () => {
		const body = assembleBody([part('<h1 id="h-a">A</h1>')], opts({ titlePage: true, toc: true }), { title: 'T' });
		expect(body.html.indexOf(COVER_CLASS)).toBeLessThan(body.html.indexOf(TOC_CLASS));
		expect(body.html.indexOf(TOC_CLASS)).toBeLessThan(body.html.indexOf('<h1'));
		expect(assembleBody([part('x', '', [])], opts({ toc: true }), null).html).toBe('x');
		expect(assembleBody([part('x')], opts({ titlePage: true }), null).html).toBe('x');
	});

	it('joins several notes with page breaks and keeps their CSS once', () => {
		const body = assembleBody([part('a', 'm'), part('b', 'm'), part('c', 'n')], opts(), null);
		expect(body.html).toBe(`a${PAGE_BREAK_HTML}b${PAGE_BREAK_HTML}c`);
		expect(body.css).toBe('m\nn');
	});
});

describe('several notes (7.4)', () => {
	it('sorts like the file explorer: by path, numbers in order, case ignored', () => {
		const files = ['b/Note 10.md', 'b/note 2.md', 'a.md', 'B/Note 1.md'].map((path) => ({ path }));
		expect(sortForExport(files).map((f) => f.path)).toEqual(['a.md', 'B/Note 1.md', 'b/note 2.md', 'b/Note 10.md']);
		expect(MAX_BATCH_NOTES).toBe(200);
	});
});

describe('new options round-trip', () => {
	it('title page, contents and depth', () => {
		expect(DEFAULT_EXPORT_OPTIONS).toMatchObject({ titlePage: false, toc: false, tocDepth: 3 });
		const o = sanitizeExportOptions({ titlePage: true, toc: true, tocDepth: 5 });
		expect(sanitizeExportOptions(JSON.parse(JSON.stringify(o)))).toEqual(o);
		expect(sanitizeExportOptions({ tocDepth: 9 }).tocDepth).toBe(6);
		expect(sanitizeExportOptions({ tocDepth: 0 }).tocDepth).toBe(1);
		expect(sanitizeExportOptions({ tocDepth: 2.4 }).tocDepth).toBe(2);
		expect(sanitizeExportOptions({ titlePage: 'yes', toc: 1 })).toMatchObject({ titlePage: false, toc: false });
	});

	it('can be set in a note\'s properties', () => {
		const r = optionsForNote({ pdf_title_page: true, pdf_toc: 'yes', pdf_toc_depth: 2, pdf_style: 'report' }, opts());
		expect(r.options).toMatchObject({ titlePage: true, toc: true, tocDepth: 2, style: 'report' });
		expect(r.used).toEqual(['pdf_style', 'pdf_title_page', 'pdf_toc', 'pdf_toc_depth']);
	});

	it('paper sizes turn for landscape', () => {
		expect(paperOf({ pageSize: 'A4', landscape: false })).toEqual({ width: 210, height: 297 });
		expect(paperOf({ pageSize: 'A4', landscape: true })).toEqual({ width: 297, height: 210 });
	});
});

describe('more styles (7.5)', () => {
	it('adds report and large print', () => {
		expect(EXPORT_STYLES).toEqual(['clean', 'formal', 'compact', 'report', 'large']);
		expect(sanitizeExportOptions({ style: 'large' }).style).toBe('large');
		expect(buildCss(opts({ style: 'large', fontSize: 12 }))).toContain('font-size: 16.2px;');
		expect(buildCss(opts({ style: 'report' }))).toMatch(/h1, h2 \{ color: #1d4e89; border-bottom:/);
		expect(buildCss(opts({ style: 'clean' }))).not.toContain('h1, h2 { color');
	});
});
