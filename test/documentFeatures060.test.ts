import { describe, expect, it } from 'vitest';
import { CODE_LINE_CLASS, lineColumns, prepareCodeBlocks, splitCodeLines } from '../src/shared/codeBlocks';
import { BODY_ANCHOR_HTML, assembleBody, frontOf, tocHtml } from '../src/shared/documentParts';
import { FRONT_PAGE, buildDocument, languageTag, marginContent, mathCss, mathFontPath, pageCss } from '../src/shared/exportHtml';
import { prepareMarkdown, shiftHeadings } from '../src/shared/exportMarkdown';
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions, sanitizeExportOptions } from '../src/shared/exportOptions';
import { NOTE_PROPS, optionsForNote } from '../src/shared/noteExportOptions';
import { needsSecondPass, numberingFrom, sameHeadingPages, skipsPages, uncountedPages, usesTotal } from '../src/shared/pageNumbering';
import { documentDetails, documentLanguage, pdfText, withDocumentDetails } from '../src/shared/pdfInfo';

const opts = (over: Partial<ExportOptions> = {}): ExportOptions => ({ ...DEFAULT_EXPORT_OPTIONS, ...over });
const headings = [
	{ level: 1, text: 'One', id: 'h-one' },
	{ level: 2, text: 'Two', id: 'h-two' },
];
const part = { html: '<h1 id="h-one">One</h1><h2 id="h-two">Two</h2>', css: '', headings };

describe('page numbers that start after the title page or contents (11.2)', () => {
	it('starts after the title page by default, and can start on the first page or after the contents', () => {
		expect(DEFAULT_EXPORT_OPTIONS.pageNumbersFrom).toBe('after-title-page');
		expect(pageCss(opts({ pageNumbersFrom: 'first-page' }))).not.toContain('counter-reset');
		expect(pageCss(opts())).toContain('@page lumin-cover { margin: 0; counter-reset: page 0;');
		expect(pageCss(opts())).not.toContain(FRONT_PAGE);
		expect(sanitizeExportOptions({ pageNumbersFrom: 'nope' }).pageNumbersFrom).toBe('after-title-page');
	});

	it('prints the contents on pages that reset the count and show the header and footer but no page number', () => {
		const o = opts({ pageNumbersFrom: 'after-contents', footerText: 'Plan', pageNumberAlign: 'left', headerText: 'H' });
		const front = pageCss(o).split('\n').find((l) => l.startsWith(`@page ${FRONT_PAGE}`));
		expect(front).toBe(`@page ${FRONT_PAGE} { counter-reset: page 0; @bottom-left { content: "Plan"; font-family: -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif; font-size: 8px; color: #57606a; } }`);
		const alone = pageCss(opts({ pageNumbersFrom: 'after-contents' })).split('\n').find((l) => l.startsWith(`@page ${FRONT_PAGE}`));
		expect(alone).toBe(`@page ${FRONT_PAGE} { counter-reset: page 0; @bottom-right { content: none; } }`);
		expect(buildDocument('', 'T', o)).toContain(`.lumin-toc { break-after: page; page: ${FRONT_PAGE}; }`);
	});

	it('prints the total found by the first print when pages are left out', () => {
		expect(marginContent('{{current}} / {{total}}', { total: 7 })).toBe('counter(page) " / " "7"');
		expect(marginContent('{{total}}')).toBe('counter(pages)');
	});

	it('knows when a second print is needed', () => {
		const both = { cover: true, contents: true };
		expect(usesTotal(opts())).toBe(true);
		expect(usesTotal(opts({ pageNumbers: false }))).toBe(false);
		expect(usesTotal(opts({ pageNumbers: false, footerText: '{{total}} pages' }))).toBe(true);
		expect(skipsPages(opts(), { cover: false, contents: true })).toBe(false);
		expect(skipsPages(opts({ pageNumbersFrom: 'after-contents' }), { cover: false, contents: true })).toBe(true);
		expect(skipsPages(opts({ pageNumbersFrom: 'first-page' }), both)).toBe(false);
		expect(needsSecondPass(opts({ tocPageNumbers: false }), { cover: false, contents: true })).toBe(false);
		expect(needsSecondPass(opts(), { cover: false, contents: true })).toBe(true);
		expect(needsSecondPass(opts({ tocPageNumbers: false }), { cover: true, contents: false })).toBe(true);
		expect(needsSecondPass(opts({ tocPageNumbers: false, pageNumberFormat: 'Page {{current}}' }), { cover: true, contents: false })).toBe(false);
	});

	it('counts from the right page', () => {
		const printed = { pages: 9, headings: { 'h-one': 4, 'h-two': 6 }, bodyStart: 4 };
		const both = { cover: true, contents: true };
		expect(uncountedPages(opts({ pageNumbersFrom: 'first-page' }), both, printed)).toBe(0);
		expect(uncountedPages(opts(), both, printed)).toBe(1);
		expect(uncountedPages(opts({ pageNumbersFrom: 'after-contents' }), both, printed)).toBe(3);
		expect(uncountedPages(opts({ pageNumbersFrom: 'after-contents' }), { cover: false, contents: false }, printed)).toBe(0);
		expect(numberingFrom(opts({ pageNumbersFrom: 'after-contents' }), both, printed)).toEqual({ total: 6, headings: { 'h-one': 1, 'h-two': 3 } });
		expect(numberingFrom(opts(), both, printed)).toEqual({ total: 8, headings: { 'h-one': 3, 'h-two': 5 } });
		expect(sameHeadingPages(printed, { ...printed, headings: { ...printed.headings } })).toBe(true);
		expect(sameHeadingPages(printed, { ...printed, headings: { 'h-one': 4, 'h-two': 7 } })).toBe(false);
	});
});

describe('page numbers in the contents (11.1)', () => {
	it('keeps empty places for the numbers on the first print and fills them in on the second', () => {
		expect(tocHtml(headings, 3)).not.toContain('lumin-toc-page');
		const first = tocHtml(headings, 3, {});
		expect(first).toContain('<a href="#h-one"><span class="lumin-toc-text">One</span><span class="lumin-toc-leader"></span><span class="lumin-toc-page"></span></a>');
		expect(tocHtml(headings, 3, { 'h-one': 1, 'h-two': 12 })).toContain('<span class="lumin-toc-text">Two</span><span class="lumin-toc-leader"></span><span class="lumin-toc-page">12</span>');
	});

	it('marks where the notes start, only when asked', () => {
		const o = opts({ toc: true, titlePage: true });
		const cover = { title: 'Plan' };
		expect(assembleBody([part], o, cover).html).not.toContain(BODY_ANCHOR_HTML);
		const marked = assembleBody([part], o, cover, { anchor: true, numbering: { total: 2, headings: { 'h-one': 1 } } }).html;
		expect(marked).toContain(`</nav>${BODY_ANCHOR_HTML}<h1 id="h-one">`);
		expect(marked).toContain('<span class="lumin-toc-page">1</span>');
		expect(assembleBody([part], opts({ toc: true, tocPageNumbers: false }), null, { anchor: true }).html).not.toContain('lumin-toc-page');
		expect(frontOf([part], o, cover)).toEqual({ cover: true, contents: true });
		expect(frontOf([{ ...part, headings: [] }], o, null)).toEqual({ cover: false, contents: false });
	});
});

describe('math fonts (11.3)', () => {
	const face = (url: string): string => `@font-face { font-family: MJX-TEX-N; src: url("${url}") format("woff2"); }`;

	it('finds the MathJax font a rule loads, and nothing else', () => {
		expect(mathFontPath(face('app://obsidian.md/lib/mathjax/tex-font/chtml/woff2/mjx-tex-n.woff2'))).toBe('lib/mathjax/tex-font/chtml/woff2/mjx-tex-n.woff2');
		expect(mathFontPath(face('/lib/mathjax/tex-font/chtml/woff2/mjx-tex-n.woff2'))).toBe('lib/mathjax/tex-font/chtml/woff2/mjx-tex-n.woff2');
		expect(mathFontPath(face('file:///C:/Obsidian/lib/mathjax/x/a.woff2'))).toBe('lib/mathjax/x/a.woff2');
		expect(mathFontPath(face('app://obsidian.md/lib/mathjax/../../secret.woff2'))).toBeNull();
		expect(mathFontPath(face('https://example.com/font.woff2'))).toBeNull();
		expect(mathFontPath(face('app://obsidian.md/lib/mathjax/a.ttf'))).toBeNull();
		expect(mathFontPath('mjx-c { padding: 0 }')).toBeNull();
	});

	it('inlines the fonts it was given and drops the fallback; without them keeps the fallback', () => {
		const rules = [face('app://obsidian.md/lib/mathjax/f/mjx-tex-n.woff2'), face('app://obsidian.md/lib/mathjax/f/mjx-tex-i.woff2'), 'mjx-container { display: inline-block; }'];
		const inlined = mathCss(rules, new Map([['lib/mathjax/f/mjx-tex-n.woff2', 'QUJD']]));
		expect(inlined).toContain('@font-face { font-family: MJX-TEX-N; src: url("data:font/woff2;base64,QUJD") format("woff2"); }');
		expect(inlined).not.toContain('mjx-tex-i');
		expect(inlined).not.toContain('app://');
		expect(inlined).not.toContain("'Times New Roman'");
		const fallback = mathCss(rules);
		expect(fallback).not.toContain('@font-face');
		expect(fallback).toContain("'Times New Roman'");
		expect(mathCss([rules[0]!], new Map([['lib/mathjax/f/mjx-tex-n.woff2', 'QUJD']]))).toBe('');
	});
});

describe('watermark shows through blocks (11.4)', () => {
	it('gives code blocks, tables and callouts see-through backgrounds', () => {
		const css = buildDocument('', 'T', opts());
		expect(css).toContain('pre { background: rgba(31, 35, 40, 0.04);');
		expect(css).toContain('th { background: rgba(31, 35, 40, 0.05); }');
		expect(css).not.toMatch(/background: #f[0-9a-f]{5};/);
	});
});

describe('combined PDFs (11.5)', () => {
	it('moves each note\'s headings down a level, outside code, and keeps the note name on top', () => {
		expect(shiftHeadings('# A\n## B\n###### F\n```\n# code\n```\n#tag\n   # C')).toBe('## A\n### B\n###### F\n```\n# code\n```\n#tag\n   ## C');
		expect(prepareMarkdown('# Inside', 'Note', opts({ titleFromFileName: true }), { shiftHeadings: true })).toBe('# Note\n\n## Inside');
		expect(prepareMarkdown('# Inside', 'Note', opts())).toBe('# Inside');
	});
});

describe('PDF details (11.6)', () => {
	it('reads author, subject, keywords and language from the properties', () => {
		expect(documentDetails({ authors: ['Ann', 'Bo'], description: ' A  plan ', tags: ['#work', 'q1'] })).toEqual({ author: 'Ann, Bo', subject: 'A plan', keywords: 'work, q1' });
		expect(documentDetails({ author: 'Ann', subject: 'S', keywords: 'a, b' })).toEqual({ author: 'Ann', subject: 'S', keywords: 'a, b' });
		expect(documentDetails(null)).toEqual({});
		expect(documentLanguage({ lang: 'vi' })).toBe('vi');
		expect(languageTag('pt_BR')).toBe('pt-BR');
		expect(languageTag('Vietnamese language')).toBeNull();
		expect(buildDocument('', 'T', opts(), '', '', { lang: 'vi' })).toContain('<html lang="vi"><head>');
		expect(buildDocument('', 'T', opts(), '', '', { lang: '"><script>' })).toContain('<html><head>');
	});

	it('writes text in any language as UTF-16', () => {
		expect(pdfText('Kế')).toBe('<FEFF004B1EBF>');
	});

	/** A small PDF laid out the way Chromium writes its end: one cross-reference table and a trailer. */
	function samplePdf(): Uint8Array {
		const objs = ['1 0 obj\n<</Title <FEFF0054> /Creator (Chromium) /Producer (Skia/PDF m156)>>\nendobj\n', '2 0 obj\n<</Type /Catalog /Pages 3 0 R>>\nendobj\n', '3 0 obj\n<</Type /Pages /Kids [] /Count 0>>\nendobj\n'];
		let s = '%PDF-1.4\n';
		const offsets: number[] = [];
		for (const o of objs) {
			offsets.push(s.length);
			s += o;
		}
		const xref = s.length;
		s += `xref\n0 4\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size 4\n/Root 2 0 R\n/Info 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
		return new TextEncoder().encode(s);
	}

	it('adds the details as an update at the end, keeping what Chromium wrote', () => {
		const before = samplePdf();
		const after = withDocumentDetails(before, { author: 'Ann', keywords: 'a, b' });
		expect(Array.from(after.subarray(0, before.length))).toEqual(Array.from(before));
		const text = new TextDecoder('latin1').decode(after);
		const tail = text.slice(before.length);
		expect(tail).toContain('4 0 obj\n<</Title <FEFF0054> /Creator (Chromium) /Producer (Skia/PDF m156) /Author <FEFF0041006E006E> /Keywords <FEFF0061002C00200062>>>\nendobj\n');
		const objAt = Number(/xref\n4 1\n(\d{10}) 00000 n \n/.exec(tail)![1]);
		expect(text.slice(objAt, objAt + 7)).toBe('4 0 obj');
		const xrefAt = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(tail)![1]);
		expect(text.slice(xrefAt, xrefAt + 4)).toBe('xref');
		expect(tail).toContain(`trailer\n<</Size 5 /Root 2 0 R /Info 4 0 R /Prev ${/startxref\n(\d+)/.exec(new TextDecoder('latin1').decode(before))![1]}>>`);
	});

	it('leaves the PDF alone when there is nothing to add or it can\'t read its end', () => {
		const pdf = samplePdf();
		expect(withDocumentDetails(pdf, {})).toBe(pdf);
		const odd = new TextEncoder().encode('%PDF-1.7\nno trailer here');
		expect(withDocumentDetails(odd, { author: 'A' })).toBe(odd);
	});
});

describe('code blocks (11.7)', () => {
	it('splits code into lines, closing and reopening tokens that run over a line break', () => {
		expect(splitCodeLines('<span class="token comment">/* a\nb */</span>\nx = 1;\n')).toEqual(['<span class="token comment">/* a</span>\n', '<span class="token comment">b */</span>\n', 'x = 1;\n']);
		expect(splitCodeLines('a\n\nb')).toEqual(['a\n', '\n', 'b']);
		expect(splitCodeLines('')).toEqual(['']);
	});

	it('counts characters as printed: entities as one, tabs to the next stop', () => {
		expect(lineColumns('x &lt; <span class="t">y</span>')).toBe(5);
		expect(lineColumns('\tab')).toBe(6);
		expect(lineColumns('ab\tc')).toBe(5);
	});

	it('marks every line and notes the longest line and the digits of the line count on the block', () => {
		const html = '<p>a</p><pre class="language-js" style="color: red"><code class="language-js">const a = 1;\nlonger line here;\n</code></pre>';
		const out = prepareCodeBlocks(html);
		expect(out).toBe(
			`<p>a</p><pre class="language-js" style="color: red; --lumin-cols: 17; --lumin-digits: 1;"><code class="language-js"><span class="${CODE_LINE_CLASS}">const a = 1;\n</span><span class="${CODE_LINE_CLASS}">longer line here;\n</span></code></pre>`,
		);
		expect(prepareCodeBlocks('<pre><code>' + 'x\n'.repeat(12) + '</code></pre>')).toContain('<pre style="--lumin-cols: 1; --lumin-digits: 2;">');
		expect(prepareCodeBlocks('<p><code>inline</code></p>')).toBe('<p><code>inline</code></p>');
	});

	it('wraps by default; shrinks and numbers lines when asked', () => {
		const plain = buildDocument('', 'T', opts());
		expect(plain).not.toContain('container-type');
		expect(plain).not.toContain('counter(lumin-line)');
		expect(buildDocument('', 'T', opts({ codeWrap: 'shrink' }))).toContain('pre > code { font-size: max(5px, min(0.88em, calc(100cqw / (var(--lumin-cols, 1) * 0.61)))); }');
		const numbered = buildDocument('', 'T', opts({ codeWrap: 'shrink', codeLineNumbers: true }));
		expect(numbered).toContain('(var(--lumin-cols, 1) + var(--lumin-digits, 1) + 2)');
		expect(numbered).toContain(`.${CODE_LINE_CLASS}::before { counter-increment: lumin-line; content: counter(lumin-line);`);
	});
});

describe('note properties for the new options', () => {
	it('reads them, and ignores values that make no sense', () => {
		const fm = {
			[NOTE_PROPS.pageNumbersFrom]: 'contents',
			[NOTE_PROPS.tocPageNumbers]: 'no',
			[NOTE_PROPS.watermarkColor]: '#ff0000',
			[NOTE_PROPS.watermarkOpacity]: 20,
			[NOTE_PROPS.watermarkAngle]: '0',
			[NOTE_PROPS.watermarkImage]: '[[logo.png|Logo]]',
			[NOTE_PROPS.code]: 'Shrink',
			[NOTE_PROPS.codeLineNumbers]: true,
		};
		const r = optionsForNote(fm, DEFAULT_EXPORT_OPTIONS);
		expect(r.options).toMatchObject({
			pageNumbersFrom: 'after-contents',
			tocPageNumbers: false,
			watermarkColor: '#ff0000',
			watermarkOpacity: 20,
			watermarkAngle: 0,
			watermarkImage: 'logo.png',
			codeWrap: 'shrink',
			codeLineNumbers: true,
		});
		expect(r.used).toHaveLength(8);
		expect(optionsForNote({ [NOTE_PROPS.pageNumbersFrom]: 'later', [NOTE_PROPS.code]: 'fold' }, DEFAULT_EXPORT_OPTIONS).used).toEqual([]);
		expect(optionsForNote({ [NOTE_PROPS.pageNumbersFrom]: 'first-page' }, DEFAULT_EXPORT_OPTIONS).options.pageNumbersFrom).toBe('first-page');
	});
});
