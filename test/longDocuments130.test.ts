import { describe, expect, it } from 'vitest';
import { assembleBody, type RenderedPart } from '../src/shared/documentParts';
import { buildCss } from '../src/shared/exportHtml';
import { prepareMarkdown } from '../src/shared/exportMarkdown';
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions, RENDER_OPTIONS, sanitizeExportOptions } from '../src/shared/exportOptions';
import { headingNumbers, linkHeading, linkNotes, markCaptions, numberCaptions, prepareFootnotes, withHeadingNumbers } from '../src/shared/longDocuments';
import { NOTE_PROPS, optionsForNote } from '../src/shared/noteExportOptions';

const opts = (over: Partial<ExportOptions> = {}): ExportOptions => ({ ...DEFAULT_EXPORT_OPTIONS, ...over });
const h = (level: number, id: string, text = id) => ({ level, id, text });

describe('heading numbers', () => {
	it('numbers headings by level, nesting a skipped level one step', () => {
		expect(headingNumbers([h(1, 'a'), h(2, 'b'), h(2, 'c'), h(3, 'd'), h(1, 'e'), h(3, 'f')])).toEqual({ a: '1', b: '1.1', c: '1.2', d: '1.2.1', e: '2', f: '2.1' });
	});

	it('leaves a single title heading at the top without a number', () => {
		expect(headingNumbers([h(1, 'title'), h(2, 'a'), h(3, 'b'), h(2, 'c')])).toEqual({ a: '1', b: '1.1', c: '2' });
		expect(headingNumbers([h(1, 'only')])).toEqual({ only: '1' });
	});

	it('does not give two headings the same number when a level comes back shallower', () => {
		expect(Object.values(headingNumbers([h(1, 'a'), h(3, 'b'), h(2, 'c'), h(1, 'd')]))).toEqual(['1', '1.1', '1.2', '2']);
	});

	it('puts the number inside the heading, so it is in the bookmark too', () => {
		const html = withHeadingNumbers('<h2 data-x="1" id="h-a">A</h2><h3 id="h-b">B</h3><h4>C</h4>', { 'h-a': '1', 'h-b': '1.1' });
		expect(html).toBe('<h2 data-x="1" id="h-a"><span class="lumin-heading-number">1</span> A</h2><h3 id="h-b"><span class="lumin-heading-number">1.1</span> B</h3><h4>C</h4>');
	});

	it('numbers the contents entries the same way, and only when the option is on', () => {
		const part: RenderedPart = { html: '<h1 id="h-a">A</h1><h2 id="h-b">B</h2><h1 id="h-c">C</h1>', css: '', headings: [h(1, 'h-a', 'A'), h(2, 'h-b', 'B'), h(1, 'h-c', 'C')] };
		const on = assembleBody([part], opts({ toc: true, tocPageNumbers: false, headingNumbers: true }), null).html;
		expect(on).toContain('<a href="#h-b">1.1 B</a>');
		expect(on).toContain('<h2 id="h-b"><span class="lumin-heading-number">1.1</span> B</h2>');
		const off = assembleBody([part], opts({ toc: true, tocPageNumbers: false }), null).html;
		expect(off).not.toContain('lumin-heading-number');
		expect(off).toContain('<a href="#h-b">B</a>');
	});
});

describe('captions', () => {
	it('turns Figure: and Table: lines into caption blocks, with a label when its kind matches', () => {
		const md = markCaptions('![[chart.png]]\nFigure: Sales by region {#fig:sales}\n\n| a |\n|---|\n| 1 |\nTable: Prices & <b>tax</b>\nTable: Wrong {#fig:x}');
		expect(md).toContain('\n\n<div class="lumin-caption lumin-caption-figure lumin-ref-fig-sales">Sales by region</div>\n\n');
		expect(md).toContain('<div class="lumin-caption lumin-caption-table">Prices &amp; &lt;b&gt;tax&lt;/b&gt;</div>');
		expect(md).toContain('<div class="lumin-caption lumin-caption-table">Wrong</div>');
	});

	it('leaves code, inline code, addresses and empty captions alone', () => {
		const md = '```\nFigure: in code\n@fig:a\n```\n`@fig:a` mail@fig:a.com\nFigure:   ';
		expect(markCaptions(md)).toBe(md);
	});

	it('marks references in text', () => {
		expect(markCaptions('See @fig:sales, and (@tbl:q1).')).toBe('See <span class="lumin-xref lumin-ref-fig-sales">@fig:sales</span>, and (<span class="lumin-xref lumin-ref-tbl-q1">@tbl:q1</span>).');
	});

	it('numbers captions across notes and links references within a note', () => {
		const one = markCaptions('As @fig:a shows.\nFigure: A {#fig:a}\nTable: T {#tbl:t}\nSee @tbl:t and @fig:missing.');
		const two = markCaptions('Figure: B {#fig:a}\nAgain @fig:a.');
		const [a, b] = numberCaptions([one, two]);
		expect(a).toContain('<div class="lumin-caption lumin-caption-figure lumin-ref-fig-a" id="lumin-1-fig-a"><span class="lumin-caption-number">Figure 1.</span> A</div>');
		expect(a).toContain('<span class="lumin-caption-number">Table 1.</span> T');
		expect(a).toContain('As <a class="lumin-xref" href="#lumin-1-fig-a">Figure 1</a> shows.');
		expect(a).toContain('See <a class="lumin-xref" href="#lumin-1-tbl-t">Table 1</a> and <span class="lumin-xref lumin-xref-missing">@fig:missing</span>.');
		expect(b).toContain('id="lumin-2-fig-a"><span class="lumin-caption-number">Figure 2.</span> B');
		expect(b).toContain('Again <a class="lumin-xref" href="#lumin-2-fig-a">Figure 2</a>.');
	});

	it('finds captions after the renderer adds attributes', () => {
		const [out] = numberCaptions(['<div xmlns="http://www.w3.org/1999/xhtml" class="lumin-caption lumin-caption-table">T</div>']);
		expect(out).toContain('<span class="lumin-caption-number">Table 1.</span> T');
	});

	it('is applied to the Markdown only with the option on, and renders the note again when it changes', () => {
		expect(prepareMarkdown('Figure: A', 'N', opts())).not.toContain('lumin-caption');
		expect(prepareMarkdown('Figure: A', 'N', opts({ captions: true }))).toContain('lumin-caption-figure');
		expect(RENDER_OPTIONS).toContain('captions');
	});
});

describe('footnotes', () => {
	const rendered =
		'<p>Text<sup data-footnote-id="fnref-1-abc" class="footnote-ref"><a href="#fn-1-abc" class="footnote-link">[1]</a></sup></p>' +
		'<section class="footnotes"><ol><li data-footnote-id="fn-1-abc" id="fn-1-abc"><p>Note <a href="#fnref-1-abc" class="footnote-backref footnote-link">↩︎</a></p></li></ol></section>';

	it('gives every footnote and reference an id, so the links work in the PDF', () => {
		const out = prepareFootnotes(rendered);
		expect(out).toContain('<sup data-footnote-id="fnref-1-abc" class="footnote-ref" id="fnref-1-abc">');
		expect(out).toContain('<li data-footnote-id="fn-1-abc" id="fn-1-abc">');
		expect(out).toContain('href="#fn-1-abc"');
	});

	it('keeps the footnotes of different notes apart', () => {
		const out = prepareFootnotes(rendered, 'n2-');
		expect(out).toContain('id="n2-fnref-1-abc"');
		expect(out).toContain('id="n2-fn-1-abc"');
		expect(out).toContain('href="#n2-fn-1-abc"');
		expect(out).toContain('href="#n2-fnref-1-abc"');
		expect(out.match(/\sid="/g)?.length).toBe(2);
	});

	it('leaves a note without footnotes as it is', () => {
		const html = '<p><a href="#fn">x</a></p>';
		expect(prepareFootnotes(html, 'n1-')).toBe(html);
	});

	it('is styled in the printed page', () => {
		expect(buildCss(opts())).toContain('.footnotes { font-size: 0.85em;');
	});
});

describe('links between notes', () => {
	const link = (target: string, heading = '', text = 'link') => `<a data-href="x" href="x" class="internal-link" data-lumin-target="${target}" data-lumin-heading="${heading}">${text}</a>`;

	it('jumps to a heading in the PDF, or to the start of a note in a combined PDF', () => {
		const [a, b] = linkNotes([
			{ path: 'A.md', html: `<p>${link('A.md', 'Goals &amp; plans')} ${link('B.md')}</p>`, headings: [{ text: 'Goals & plans', id: 'h-goals' }] },
			{ path: 'B.md', html: '<p>B</p>', headings: [] },
		]);
		expect(a).toBe('<p><a class="internal-link" href="#h-goals">link</a> <a class="internal-link" href="#lumin-note-2">link</a></p>');
		expect(b).toBe('<div id="lumin-note-2" class="lumin-anchor"><a class="lumin-anchor-link" href="#lumin-note-2"></a></div><p>B</p>');
	});

	it('prints a link to a place outside the PDF as plain text, and leaves web links alone', () => {
		const [a] = linkNotes([{ path: 'A.md', html: `<p>${link('C.md')} ${link('A.md', 'Nope')} ${link('')} <a href="https://example.com">web</a></p>`, headings: [] }]);
		expect(a).toBe('<p><span class="internal-link">link</span> <span class="internal-link">link</span> <span class="internal-link">link</span> <a href="https://example.com">web</a></p>');
	});

	it('takes the last heading of a nested link and ignores block links', () => {
		expect(linkHeading('#Goals#Budget')).toBe('Budget');
		expect(linkHeading('#^abc123')).toBe('');
		expect(linkHeading('')).toBe('');
	});

	it('is applied when the notes are put together', () => {
		const part: RenderedPart = { path: 'A.md', html: `<h1 id="h-a">A</h1><p>${link('A.md', 'A')}</p>`, css: '', headings: [h(1, 'h-a', 'A')] };
		expect(assembleBody([part], opts(), null).html).toContain('<a class="internal-link" href="#h-a">link</a>');
	});
});

describe('options', () => {
	it('are off by default, read from stored data and from the note', () => {
		expect(DEFAULT_EXPORT_OPTIONS.headingNumbers).toBe(false);
		expect(DEFAULT_EXPORT_OPTIONS.captions).toBe(false);
		expect(sanitizeExportOptions({ headingNumbers: true, captions: 'yes' })).toMatchObject({ headingNumbers: true, captions: false });
		const r = optionsForNote({ [NOTE_PROPS.headingNumbers]: 'yes', [NOTE_PROPS.captions]: true }, opts());
		expect(r.options).toMatchObject({ headingNumbers: true, captions: true });
		expect(r.used).toEqual(['pdf_heading_numbers', 'pdf_captions']);
	});
});
