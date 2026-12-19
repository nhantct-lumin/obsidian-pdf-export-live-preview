import { describe, expect, it } from 'vitest';
import { assembleBody, type RenderedPart } from '../src/shared/documentParts';
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions } from '../src/shared/exportOptions';
import { PAGE_BREAK_HTML, applyPageBreaks, shiftHeadings } from '../src/shared/exportMarkdown';
import { headingNumbers, linkNotes, markCaptions, numberCaptions, placeCaptions, prepareFootnotes, splitLinkHref } from '../src/shared/longDocuments';
import { mapOutsideFences } from '../src/shared/markdownLines';

const opts = (over: Partial<ExportOptions> = {}): ExportOptions => ({ ...DEFAULT_EXPORT_OPTIONS, ...over });
const caption = (md: string): string => numberCaptions([markCaptions(md)]).htmls[0]!.trim();

describe('the title from the file name', () => {
	it('is never numbered, even when the note has its own top-level headings', () => {
		const hs = [
			{ level: 1, id: 'file-title' },
			{ level: 1, id: 'intro' },
			{ level: 2, id: 'a' },
		];
		expect(headingNumbers(hs, true)).toEqual({ intro: '1', a: '1.1' });
		expect(headingNumbers(hs)).toEqual({ 'file-title': '1', intro: '2', a: '2.1' });
	});

	it('is left out of the numbering of a single note with the option on, not of a combined PDF', () => {
		const part = (title: string): RenderedPart => ({
			html: `<h1 id="t-${title}">${title}</h1><h1 id="i-${title}">Intro</h1>`,
			css: '',
			headings: [
				{ level: 1, text: title, id: `t-${title}` },
				{ level: 1, text: 'Intro', id: `i-${title}` },
			],
		});
		const one = assembleBody([part('Plan')], opts({ headingNumbers: true, titleFromFileName: true }), null).html;
		expect(one).toContain('<h1 id="t-Plan">Plan</h1>');
		expect(one).toContain('<h1 id="i-Plan"><span class="lumin-heading-number">1</span> Intro</h1>');
		const two = assembleBody([part('A'), part('B')], opts({ headingNumbers: true, titleFromFileName: true }), null).html;
		expect(two).toContain('<h1 id="t-A"><span class="lumin-heading-number">1</span> A</h1>');
	});
});

describe('captions tied to what they describe', () => {
	const img = '<p><span class="internal-embed image-embed is-loaded" src="chart.png"><img src="data:image/png;base64,AA" alt="chart.png"></span></p>';

	it('puts an image and the caption under it in a figure', () => {
		const html = placeCaptions(`${img}${caption('Figure: Sales {#fig:s}')}`);
		expect(html).toBe(
			`<figure class="lumin-figure">${img}<figcaption class="lumin-caption lumin-caption-figure lumin-ref-fig-s" id="lumin-1-fig-s"><span class="lumin-caption-number">Figure 1.</span> Sales</figcaption></figure>`,
		);
	});

	it('also takes a caption above the image, and the blocks Obsidian may put each one in', () => {
		const html = placeCaptions(`<div class="el-div">${caption('Figure: Sales')}</div><div class="el-p">${img}</div><p>After</p>`);
		expect(html).toMatch(/^<figure class="lumin-figure"><figcaption class="lumin-caption lumin-caption-figure">.*<\/figcaption><div class="el-p"><p>.*<\/p><\/div><\/figure><p>After<\/p>$/);
	});

	it('makes a table caption the table\'s own caption, above or below it', () => {
		const table = '<table><thead><tr><th>a</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table>';
		const above = placeCaptions(`${caption('Table: Prices')}\n${table}`);
		expect(above).toBe(`\n<table><caption class="lumin-caption lumin-caption-table"><span class="lumin-caption-number">Table 1.</span> Prices</caption><thead>${table.slice(table.indexOf('<thead>') + 7)}`);
		const below = placeCaptions(`<div class="el-table">${table}</div><div class="el-div">${caption('Table: Prices')}</div>`);
		expect(below).toContain('<table><caption class="lumin-caption-below lumin-caption lumin-caption-table">');
		expect(below).not.toContain('<div class="lumin-caption');
		expect(below.endsWith('</table></div>')).toBe(true);
	});

	it('leaves a caption next to text, or a paragraph with text and an image, as it is', () => {
		const text = `<p>Words</p>${caption('Figure: Alone')}`;
		expect(placeCaptions(text)).toBe(text);
		const mixed = `<p>See <img src="x.png"> here</p>${caption('Figure: Mixed')}`;
		expect(placeCaptions(mixed)).toBe(mixed);
		const notTable = `${caption('Table: Nothing')}<p>x</p>`;
		expect(placeCaptions(notTable)).toBe(notTable);
	});

	it('places every caption on the page, and is used by the assembled body', () => {
		const part: RenderedPart = { html: `${img}${markCaptions('Figure: One')}${img}${markCaptions('Figure: Two')}`, css: '', headings: [] };
		const body = assembleBody([part], opts({ captions: true }), null);
		expect(body.html.match(/<figure class="lumin-figure">/g)?.length).toBe(2);
		expect(body.captionProblems).toEqual({ missing: [], duplicate: [] });
		expect(assembleBody([part], opts(), null).captionProblems).toBeUndefined();
	});
});

/**
 * The markup Obsidian makes for footnotes and internal links, as written in its
 * own renderer (Obsidian 1.11): references are `sup.footnote-ref` with a
 * `data-footnote-id`, notes are `li` with one, back links are
 * `a.footnote-backref`, and a post-processor adds the section's id to each.
 */
describe('Obsidian markup', () => {
	const doc = 'abc123';
	const note =
		`<p>Text<sup class="footnote-ref" data-footnote-id="fnref-1-${doc}" id="fnref-1-${doc}"><a class="footnote-link" href="#fn-1-${doc}" data-footref="1">[1]</a></sup></p>` +
		`<section class="footnotes"><hr><ol><li data-footnote-id="fn-1-${doc}" id="fn-1-${doc}"><p>The note<a class="footnote-backref footnote-link" href="#fnref-1-${doc}">↩︎</a></p></li></ol></section>`;

	it('footnotes link both ways, apart per note, and the way back has words', () => {
		const html = prepareFootnotes(note, 'n2-');
		expect(html).toContain(`<sup class="footnote-ref" data-footnote-id="fnref-1-${doc}" id="n2-fnref-1-${doc}">`);
		expect(html).toContain(`href="#n2-fn-1-${doc}"`);
		expect(html).toContain(`<li data-footnote-id="fn-1-${doc}" id="n2-fn-1-${doc}">`);
		expect(html).toContain(`<a class="footnote-backref footnote-link" href="#n2-fnref-1-${doc}" aria-label="Back to the text">↩︎</a>`);
	});

	it('internal links carry data-href, which the renderer reads for the target', () => {
		expect(splitLinkHref('Plan#Goals#Budget')).toEqual({ link: 'Plan', heading: 'Budget' });
		expect(splitLinkHref('#Budget')).toEqual({ link: '', heading: 'Budget' });
		expect(splitLinkHref('Plan#^abc')).toEqual({ link: 'Plan', heading: '' });
		expect(splitLinkHref(' Plan ')).toEqual({ link: 'Plan', heading: '' });
		const html = '<p><a data-href="Plan#Budget" href="Plan#Budget" class="internal-link" target="_blank" rel="noopener nofollow" data-lumin-target="Plan.md" data-lumin-heading="Budget">Plan</a></p>';
		const [out] = linkNotes([{ html, path: 'Plan.md', headings: [{ text: 'Budget', id: 'h-budget' }] }]);
		expect(out).toBe('<p><a class="internal-link" href="#h-budget">Plan</a></p>');
	});
});

describe('changes outside fenced code', () => {
	it('keeps code as it is and can put several lines in place of one', () => {
		const md = 'a\n```\na\n```\n~~~~\n```\na\n~~~~\na';
		expect(mapOutsideFences(md, (l) => (l === 'a' ? ['b', 'c'] : l))).toBe('b\nc\n```\na\n```\n~~~~\n```\na\n~~~~\nb\nc');
	});

	it('still serves page breaks and heading shifts', () => {
		expect(shiftHeadings('# A\n```\n# code\n```\n###### F')).toBe('## A\n```\n# code\n```\n###### F');
		expect(applyPageBreaks('```\n///\n```\n# A\ntext\n# B', true)).toContain(PAGE_BREAK_HTML);
		expect(applyPageBreaks('```\n///\n```', true)).toBe('```\n///\n```');
	});
});
