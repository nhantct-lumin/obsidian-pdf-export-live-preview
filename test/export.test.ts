import { describe, expect, it } from 'vitest';
import { CALLOUT_COLORS, EMBED_HEADING_CLASS, calloutIconIds, EXPORT_CSP, MATH_FONT_FALLBACK, buildDocument, buildCss, isRedundantEmbedTitle, mathCss, safeStyleText, escapeHtml, marginContent, pageCss, printOptions } from '../src/shared/exportHtml';
import { PAGE_BREAK_HTML, applyPageBreaks, prepareMarkdown, splitFrontmatter } from '../src/shared/exportMarkdown';
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions, effectiveMargins, sanitizeExportOptions } from '../src/shared/exportOptions';
import { sanitizeSettings } from '../src/settings';

const opts = (over: Partial<ExportOptions> = {}): ExportOptions => ({ ...DEFAULT_EXPORT_OPTIONS, ...over });
const breaks = (s: string): number => s.split(PAGE_BREAK_HTML).length - 1;

describe('prepareMarkdown', () => {
	it('turns /// on its own line into a page break, but not inside code blocks', () => {
		const md = ['Page one', '///', 'Page two', '```', '///', '```', '~~~~', '///', '~~~~', '  ///  ', 'end'].join('\n');
		const out = applyPageBreaks(md, false);
		expect(breaks(out)).toBe(2);
		expect(out).toContain('```\n///\n```');
		expect(out).toContain('~~~~\n///\n~~~~');
	});

	it('keeps lines that only start with ///', () => {
		expect(breaks(applyPageBreaks('/// landscape notes\n////\n// ///', false))).toBe(0);
	});

	it('adds a break before every H1 except the first', () => {
		const out = applyPageBreaks('# One\ntext\n# Two\n## Sub\n# Three\n```\n# not a heading\n```', true);
		expect(breaks(out)).toBe(2);
		expect(out.indexOf(PAGE_BREAK_HTML)).toBeGreaterThan(out.indexOf('text'));
	});

	it('does not break before a first H1 that follows only blank lines', () => {
		expect(breaks(applyPageBreaks('\n\n# One\ntext', true))).toBe(0);
	});

	it('removes frontmatter or shows it as YAML', () => {
		const md = '---\ntitle: NDA\nparty: Acme\n---\n# Body';
		expect(splitFrontmatter(md)).toEqual({ frontmatter: 'title: NDA\nparty: Acme', body: '# Body' });
		expect(prepareMarkdown(md, 'NDA', opts())).toBe('# Body');
		expect(prepareMarkdown(md, 'NDA', opts({ hideFrontmatter: false, propertiesStyle: 'yaml' }))).toContain('```yaml\ntitle: NDA\nparty: Acme\n```');
		const table = prepareMarkdown(md, 'NDA', opts({ hideFrontmatter: false }), { properties: { title: 'NDA', party: 'Acme' } });
		expect(table).toBe('<table class="lumin-properties"><tbody><tr><th scope="row">title</th><td>NDA</td></tr><tr><th scope="row">party</th><td>Acme</td></tr></tbody></table>\n\n# Body');
		// Without parsed properties (a selection), nothing is printed for them.
		expect(prepareMarkdown(md, 'NDA', opts({ hideFrontmatter: false }))).toBe('# Body');
	});

	it('leaves a body that only contains --- separators alone', () => {
		expect(splitFrontmatter('Intro\n---\nMore').frontmatter).toBeNull();
	});

	it('adds the file name as a title when asked', () => {
		expect(prepareMarkdown('Text', 'Service agreement', opts({ titleFromFileName: true }))).toBe('# Service agreement\n\nText');
	});
});

describe('HTML page', () => {
	it('blocks every network load with a CSP and escapes the title', () => {
		const html = buildDocument('<p>x</p>', '<NDA> & "co"', opts());
		expect(html).toContain(`content="${EXPORT_CSP}"`);
		expect(EXPORT_CSP).toMatch(/default-src 'none'/);
		expect(EXPORT_CSP).not.toMatch(/https?:/);
		expect(html).toContain('<title>&lt;NDA&gt; &amp; &quot;co&quot;</title>');
	});

	it('sets the paper size and style in CSS', () => {
		const html = buildDocument('', 't', opts({ pageSize: 'Letter', landscape: true, style: 'formal', fontSize: 14 }));
		expect(html).toContain('@page { size: Letter landscape; margin: ');
		expect(html).toContain('font-size: 14px');
		expect(html).toContain('Georgia');
	});
});

describe('print options', () => {
	it('lets the page CSS set size and margins, and never uses Chromium\'s header templates', () => {
		const o = opts({ headerText: 'H', margins: { top: 25.4, right: 12.7, bottom: 25.4, left: 12.7 } });
		const p = printOptions(o);
		expect(p.margins).toEqual({ top: 1, right: 0.5, bottom: 1, left: 0.5 });
		expect(p).toMatchObject({ pageSize: 'A4', displayHeaderFooter: false, preferCSSPageSize: true, printBackground: true });
		expect(pageCss(o)).toContain('@page { size: A4 portrait; margin: 25.4mm 12.7mm 25.4mm 12.7mm;');
	});

	it('builds page numbers from the format, as CSS that cannot break out of the style', () => {
		expect(marginContent('<b>{{title}}</b> {{current}}/{{total}}', { title: 'T' })).toBe('"\\3C b>" "T" "\\3C /b> " counter(page) "/" counter(pages)');
		const css = pageCss(opts({ headerText: 'Confidential "draft"', footerText: 'Acme' }));
		expect(css).toContain('@top-left { content: "Confidential \\"draft\\"";');
		expect(css).toContain('@bottom-left { content: "Acme";');
		expect(css).toContain('@bottom-right { content: "Page " counter(page) " of " counter(pages);');
		expect(css).not.toContain('<');
	});

	it('makes room in the margin for a header or footer', () => {
		const m = effectiveMargins(opts({ headerText: 'H', pageNumbers: true, margins: { top: 5, right: 5, bottom: 5, left: 5 } }));
		expect(m.top).toBe(12);
		expect(m.bottom).toBe(12);
		expect(effectiveMargins(opts({ pageNumbers: false, margins: { top: 5, right: 5, bottom: 5, left: 5 } })).top).toBe(5);
	});

	it('always asks for a tagged PDF; bookmarks follow the option (Chromium builds them from the tags)', () => {
		expect(printOptions(opts({ outline: true }))).toMatchObject({ generateDocumentOutline: true, generateTaggedPDF: true });
		expect(printOptions(opts({ outline: false }))).toMatchObject({ generateDocumentOutline: false, generateTaggedPDF: true });
	});

	it('styles embedded headings like headings and stops page-top headings being tagged twice', () => {
		const css = buildDocument('', 't', opts());
		expect(css).toMatch(new RegExp(`h1, h2, h3, h4, h5, h6, \\.${EMBED_HEADING_CLASS} \\{[^}]*overflow: clip;`));
		for (const level of [1, 2, 3, 4, 5, 6]) expect(css).toContain(`.${EMBED_HEADING_CLASS}-${level}`);
	});

	it('keeps table column alignment', () => {
		const css = buildDocument('', 't', opts());
		expect(css).toContain('td[align=center] { text-align: center; }');
		expect(css).toContain('td[align=right] { text-align: right; }');
	});

	it('colours code tokens', () => {
		const css = buildDocument('', 't', opts());
		for (const t of ['comment', 'keyword', 'string', 'number', 'function']) expect(css).toMatch(new RegExp(`\\.token\\.${t}[^{]*\\{ color: #`));
	});

	it('gives each callout type and alias its colour, shows the icon and prints folded content', () => {
		const css = buildDocument('', 't', opts());
		expect(css).toContain(`.callout[data-callout="warning"] { --lumin-callout: ${CALLOUT_COLORS.warning}; }`);
		expect(css).toContain(`.callout[data-callout="caution"] { --lumin-callout: ${CALLOUT_COLORS.warning}; }`);
		expect(css).toContain(`.callout { --lumin-callout: ${CALLOUT_COLORS.note};`);
		expect(css).toContain('.callout-content { display: block !important;');
		expect(css).not.toMatch(/\.callout-icon[^{]*\{ display: none/);
		expect(css).toMatch(/\.callout-icon svg \{[^}]*stroke: currentColor;/);
		expect(css).toContain('background: color-mix(in srgb, rgb(var(--lumin-callout)) 8%, transparent);');
	});

	it('picks the default icon for a callout type, its aliases and custom types', () => {
		expect(calloutIconIds('note')).toEqual(['lucide-pencil']);
		expect(calloutIconIds('Warning')[0]).toBe('lucide-triangle-alert');
		expect(calloutIconIds('caution')).toEqual(calloutIconIds('warning'));
		expect(calloutIconIds('warning').at(-1)).toBe('lucide-pencil');
		expect(calloutIconIds('my-custom-type')).toEqual(['lucide-pencil']);
		expect(calloutIconIds(null)).toEqual(['lucide-pencil']);
	});

	it('escapes HTML', () => {
		expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
	});
});

describe('export options', () => {
	it('drops invalid values and keeps valid ones', () => {
		const o = sanitizeExportOptions({ pageSize: 'B5', style: 'fancy', fontSize: 99, margins: { top: -3, left: '15' }, pageNumbers: false, headerText: 7 });
		expect(o.pageSize).toBe('A4');
		expect(o.style).toBe('clean');
		expect(o.fontSize).toBe(18);
		expect(o.margins).toEqual({ top: 0, right: 18, bottom: 20, left: 15 });
		expect(o.pageNumbers).toBe(false);
		expect(o.headerText).toBe('');
	});

	it('is part of the plugin settings', () => {
		expect(sanitizeSettings({}).exportOptions).toEqual(DEFAULT_EXPORT_OPTIONS);
		expect(sanitizeSettings({ exportOptions: { pageSize: 'Legal' } }).exportOptions.pageSize).toBe('Legal');
	});

	it('asks to upload after export until "Don\'t show this again" turns it off', () => {
		expect(sanitizeSettings({}).askUploadAfterExport).toBe(true);
		expect(sanitizeSettings({ askUploadAfterExport: false }).askUploadAfterExport).toBe(false);
		expect(sanitizeSettings({ askUploadAfterExport: 'no' }).askUploadAfterExport).toBe(true);
	});
});

describe('math styles', () => {
	it('keeps MathJax layout rules, drops @font-face and adds the font fallback', () => {
		const css = mathCss(['mjx-frac { display: inline-block; }', "@font-face { font-family: MJXTEX; src: url('app://x.woff'); }", ' @FONT-FACE { font-family: MJXZERO; }']);
		expect(css).toContain('mjx-frac { display: inline-block; }');
		expect(css).not.toMatch(/@font-face/i);
		expect(css).toContain(MATH_FONT_FALLBACK);
		expect(MATH_FONT_FALLBACK).toMatch(/\.TEX-I[^{]*\{ font-style: italic; \}/);
		// MathJax 4 clips characters to TeX-font boxes; fallback glyphs would lose their bottoms.
		expect(MATH_FONT_FALLBACK).toContain('mjx-container mjx-c { clip-path: none !important; }');
	});

	it('adds nothing when there are no MathJax rules', () => {
		expect(mathCss([])).toBe('');
	});

	it('puts extra CSS in its own style element that cannot be closed early', () => {
		expect(safeStyleText('a{}</style><script>x</script>')).toBe('a{}<\\/style><script>x</script>');
		const page = buildDocument('<p>x</p>', 'T', opts(), 'mjx-frac { display: inline-block; }</STYLE>');
		expect(page).toContain('<style>mjx-frac { display: inline-block; }<\\/STYLE></style>');
		expect(page.match(/<style>/g)).toHaveLength(2);
		expect(buildDocument('<p>x</p>', 'T', opts()).match(/<style>/g)).toHaveLength(1);
	});
});

describe('small styles', () => {
	it('prints tags as pills and kbd as keys', () => {
		const css = buildCss(opts());
		expect(css).toMatch(/a\.tag \{ text-decoration: none;[^}]*border-radius: 2em;/);
		expect(css).toMatch(/kbd \{[^}]*border: 1px solid #d0d7de; border-bottom-width: 2px;/);
	});

	it('gives H4, H5 and H6 decreasing sizes', () => {
		const size = (tag: string): number => Number(new RegExp(`${tag}, \\.lumin-embed-heading-\\d \\{ font-size: ([\\d.]+)em`).exec(buildCss(opts()))![1]);
		expect(size('h3')).toBeGreaterThan(size('h4'));
		expect(size('h4')).toBeGreaterThan(size('h5'));
		expect(size('h5')).toBeGreaterThan(size('h6'));
	});

	it('drops an embed title that is empty or repeats the first heading', () => {
		expect(isRedundantEmbedTitle('Fidelity embed', 'Fidelity  embed ')).toBe(true);
		expect(isRedundantEmbedTitle('fidelity embed', 'Fidelity Embed')).toBe(true);
		expect(isRedundantEmbedTitle('  ', 'Anything')).toBe(true);
		expect(isRedundantEmbedTitle('Meeting notes', 'Agenda')).toBe(false);
		expect(isRedundantEmbedTitle('Meeting notes', null)).toBe(false);
	});
});
