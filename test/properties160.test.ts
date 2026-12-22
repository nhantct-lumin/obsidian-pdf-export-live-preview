import { describe, expect, it } from 'vitest';
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions, sanitizeExportOptions } from '../src/shared/exportOptions';
import { buildCss, marginContent } from '../src/shared/exportHtml';
import { prepareMarkdown } from '../src/shared/exportMarkdown';
import { optionsForNote, readPropertiesChoice } from '../src/shared/noteExportOptions';
import {
	MAX_PROPERTY_ROWS,
	MAX_PROPERTY_TEXT,
	isSettingProperty,
	placeholderValues,
	propertiesTableHtml,
	propertyNameList,
	propertyRows,
	propertyText,
} from '../src/shared/noteProperties';

const opts = (over: Partial<ExportOptions> = {}): ExportOptions => ({ ...DEFAULT_EXPORT_OPTIONS, ...over });

describe('property values as text', () => {
	it('prints lists, links, numbers and yes or no', () => {
		expect(propertyText('Acme')).toBe('Acme');
		expect(propertyText(['a', 'b', '', null])).toBe('a, b');
		expect(propertyText('[[People/Jane Doe]]')).toBe('Jane Doe');
		expect(propertyText('[[Jane Doe|Jane]] and [site](https://example.com)')).toBe('Jane and site');
		expect(propertyText(['[[A]]', '[[B|Bee]]'])).toBe('A, Bee');
		expect(propertyText(3.5)).toBe('3.5');
		expect(propertyText(true)).toBe('Yes');
		expect(propertyText(false)).toBe('No');
		expect(propertyText(null)).toBe('');
		expect(propertyText({ a: 1 })).toBe('{"a":1}');
		expect(propertyText('two\nlines')).toBe('two lines');
	});

	it('cuts very long values', () => {
		const long = propertyText('x'.repeat(MAX_PROPERTY_TEXT + 50));
		expect(long.length).toBe(MAX_PROPERTY_TEXT);
		expect(long.endsWith('…')).toBe(true);
	});
});

describe('the properties table', () => {
	const fm = { title: 'NDA', pdf_style: 'formal', cssclasses: ['wide'], client: 'Acme', empty: '', 'Due date': '2027-01-15', tags: ['legal', 'draft'] };

	it('lists the note properties in order, without settings or empty values', () => {
		expect(isSettingProperty('pdf_toc')).toBe(true);
		expect(isSettingProperty('PDF_Style')).toBe(true);
		expect(isSettingProperty('client')).toBe(false);
		expect(propertyRows(fm)).toEqual([
			['title', 'NDA'],
			['client', 'Acme'],
			['Due date', '2027-01-15'],
			['tags', 'legal, draft'],
		]);
		expect(propertyRows(null)).toEqual([]);
	});

	it('lists only the names asked for, in that order, without case', () => {
		expect(propertyNameList(' client, "due date" ,,tags ')).toEqual(['client', 'due date', 'tags']);
		expect(propertyRows(fm, ['due date', 'CLIENT', 'missing', 'client'])).toEqual([
			['Due date', '2027-01-15'],
			['client', 'Acme'],
		]);
		expect(propertyRows(fm, ['pdf_style'])).toEqual([]);
	});

	it('stops at the row limit', () => {
		const many = Object.fromEntries(Array.from({ length: MAX_PROPERTY_ROWS + 5 }, (_, i) => [`p${i}`, 'v']));
		expect(propertyRows(many)).toHaveLength(MAX_PROPERTY_ROWS);
	});

	it('escapes names and values', () => {
		expect(propertiesTableHtml([['<b>', 'a & "b"']])).toBe('<table class="lumin-properties"><tbody><tr><th scope="row">&lt;b&gt;</th><td>a &amp; &quot;b&quot;</td></tr></tbody></table>');
		expect(propertiesTableHtml([])).toBe('');
	});

	it('goes after the title and before the body, and only when asked', () => {
		const md = '---\nclient: Acme\n---\nBody';
		const props = { client: 'Acme' };
		expect(prepareMarkdown(md, 'NDA', opts(), { properties: props })).toBe('Body');
		expect(prepareMarkdown(md, 'NDA', opts({ hideFrontmatter: false, titleFromFileName: true }), { properties: props })).toBe(
			'# NDA\n\n<table class="lumin-properties"><tbody><tr><th scope="row">client</th><td>Acme</td></tr></tbody></table>\n\nBody',
		);
		// Only settings: nothing to print.
		expect(prepareMarkdown('---\npdf_toc: true\n---\nBody', 'NDA', opts({ hideFrontmatter: false }), { properties: { pdf_toc: true } })).toBe('Body');
		expect(prepareMarkdown(md, 'NDA', opts({ hideFrontmatter: false, propertyNames: 'other' }), { properties: props })).toBe('Body');
	});

	it('keeps the table on one page and styles it', () => {
		const css = buildCss(opts());
		expect(css).toContain('table.lumin-properties');
		expect(css).toMatch(/blockquote, li:not\(:has\(ul, ol\)\)[^{]*\.lumin-properties \{ break-inside: avoid; \}/);
	});
});

describe('property placeholders', () => {
	it('fills {{prop:name}} in the header and footer, without case', () => {
		const ctx = { file: 'NDA', properties: placeholderValues({ Client: 'Acme', parties: ['[[A]]', 'B'], pdf_header: 'x' }) };
		expect(marginContent('{{prop:client}} – {{prop:Parties}}', ctx)).toBe('"Acme" " – " "A, B"');
		expect(marginContent('{{prop: client }}', ctx)).toBe('"Acme"');
		expect(marginContent('{{prop:missing}}{{file}}', ctx)).toBe('"" "NDA"');
		expect(marginContent('{{prop:pdf_header}}', ctx)).toBe('""');
		expect(marginContent('{{prop:client}}')).toBe('""');
	});
});

describe('pdf_properties', () => {
	it('reads hide, table, yaml, yes and no, or names', () => {
		expect(readPropertiesChoice('hide')).toEqual({ hideFrontmatter: true });
		expect(readPropertiesChoice(false)).toEqual({ hideFrontmatter: true });
		expect(readPropertiesChoice('none')).toEqual({ hideFrontmatter: true });
		expect(readPropertiesChoice(true)).toEqual({ hideFrontmatter: false, propertiesStyle: 'table' });
		expect(readPropertiesChoice('Table')).toEqual({ hideFrontmatter: false, propertiesStyle: 'table' });
		expect(readPropertiesChoice('yaml')).toEqual({ hideFrontmatter: false, propertiesStyle: 'yaml' });
		expect(readPropertiesChoice('client, date')).toEqual({ hideFrontmatter: false, propertiesStyle: 'table', propertyNames: 'client, date' });
		expect(readPropertiesChoice(['client', 'due date', 7])).toEqual({ hideFrontmatter: false, propertiesStyle: 'table', propertyNames: 'client, due date, 7' });
		expect(readPropertiesChoice([])).toBeNull();
		expect(readPropertiesChoice('')).toBeNull();
		expect(readPropertiesChoice(3)).toBeNull();
	});

	it('changes the options for that note and is reported as used', () => {
		const r = optionsForNote({ pdf_properties: ['client'] }, DEFAULT_EXPORT_OPTIONS);
		expect(r.options).toMatchObject({ hideFrontmatter: false, propertiesStyle: 'table', propertyNames: 'client' });
		expect(r.used).toEqual(['pdf_properties']);
		// pdf_properties wins over pdf_hide_properties.
		expect(optionsForNote({ pdf_hide_properties: false, pdf_properties: 'hide' }, DEFAULT_EXPORT_OPTIONS).options.hideFrontmatter).toBe(true);
	});

	it('keeps saved options valid', () => {
		expect(sanitizeExportOptions({ propertiesStyle: 'html', propertyNames: 5 })).toMatchObject({ propertiesStyle: 'table', propertyNames: '' });
		expect(sanitizeExportOptions({ propertiesStyle: 'yaml', propertyNames: '  a,\n b ' })).toMatchObject({ propertiesStyle: 'yaml', propertyNames: 'a, b' });
		expect(sanitizeExportOptions({}).propertyNames).toBe('');
	});
});
