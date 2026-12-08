import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assembleBody } from '../src/shared/documentParts';
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions, sanitizeExportOptions } from '../src/shared/exportOptions';
import { type FieldMark, dateFormatFor, fieldId, formFieldSpecs, parseFieldMark, withFieldLinks } from '../src/shared/formFields';
import { NOTE_PROPS, optionsForNote } from '../src/shared/noteExportOptions';
import { withFormFields } from '../src/shared/pdfForm';
import { withDocumentDetails } from '../src/shared/pdfInfo';

const opts = (over: Partial<ExportOptions> = {}): ExportOptions => ({ ...DEFAULT_EXPORT_OPTIONS, ...over });
const latin1 = (b: Uint8Array): string => Buffer.from(b).toString('latin1');

describe('field marks', () => {
	it('reads the type, the signer and a label', () => {
		expect(parseFieldMark('field: signature')).toEqual({ type: 'signature', signer: 1, label: '' });
		expect(parseFieldMark('field: signature 2')).toEqual({ type: 'signature', signer: 2, label: '' });
		expect(parseFieldMark('field:date 3')).toEqual({ type: 'date', signer: 3, label: '' });
		expect(parseFieldMark('  field: Text 2   Company   name ')).toEqual({ type: 'text', signer: 2, label: 'Company name' });
		expect(parseFieldMark('field: text Full name')).toEqual({ type: 'text', signer: 1, label: 'Full name' });
		expect(parseFieldMark('field: text 2nd line')).toEqual({ type: 'text', signer: 1, label: '2nd line' });
		expect(parseFieldMark('field: checkbox 20')).toEqual({ type: 'checkbox', signer: 20, label: '' });
		expect(parseFieldMark('field: initials')?.type).toBe('initials');
	});

	it('leaves other inline code alone', () => {
		for (const code of ['field: stamp', 'field: signature 0', 'field: signature 21', 'field:', 'fields: text', 'my field: text', 'signature', 'field: signature-2']) {
			expect(parseFieldMark(code), code).toBeNull();
		}
	});

	it('keeps labels short', () => {
		expect(parseFieldMark(`field: text ${'x'.repeat(300)}`)?.label).toHaveLength(100);
	});

	it('puts a link to itself in every field, and nowhere else', () => {
		const html = `<p>Name: <span class="lumin-field lumin-field-text" id="${fieldId('n2-', 1)}"></span> <span id="other"></span> <span class="lumin-field" id="lumin-field-3">x</span></p>`;
		expect(withFieldLinks(html)).toBe(
			'<p>Name: <span class="lumin-field lumin-field-text" id="lumin-field-n2-1"><a class="lumin-field-link" href="#lumin-field-n2-1"></a></span> <span id="other"></span> <span class="lumin-field" id="lumin-field-3">x</span></p>',
		);
	});

	it('adds the links only when Fillable fields is on and the note has marks', () => {
		const mark: FieldMark = { type: 'signature', signer: 1, label: '' };
		const html = '<p><span class="lumin-field lumin-field-signature" id="lumin-field-1"></span></p>';
		const part = { html, css: '', headings: [], fields: [{ id: 'lumin-field-1', mark }] };
		expect(assembleBody([part], opts(), null).html).not.toContain('lumin-field-link');
		expect(assembleBody([part], opts({ formFields: true }), null).html).toContain('<a class="lumin-field-link" href="#lumin-field-1"></a>');
		expect(assembleBody([{ ...part, fields: [] }], opts({ formFields: true }), null).html).not.toContain('lumin-field-link');
	});

	it('names fields after their label, or their signer and type, without repeats or dots', () => {
		const m = (type: FieldMark['type'], signer = 1, label = ''): FieldMark => ({ type, signer, label });
		const specs = formFieldSpecs([
			{ id: 'a', mark: m('signature') },
			{ id: 'b', mark: m('signature') },
			{ id: 'c', mark: m('signature', 2) },
			{ id: 'd', mark: m('text', 2, 'Company name') },
			{ id: 'e', mark: m('text', 1, 'company  name') },
			{ id: 'f', mark: m('date', 1, 'Signed on 1.2.2026') },
		]);
		expect([...specs.values()].map((s) => s.name)).toEqual(['Signer 1 signature', 'Signer 1 signature 2', 'Signer 2 signature', 'Company name', 'company name 2', 'Signed on 1 2 2026']);
		expect(specs.get('c')).toEqual({ type: 'signature', name: 'Signer 2 signature', tooltip: 'Signature, signer 2' });
		expect(specs.get('d')?.tooltip).toBe('Company name (signer 2)');
	});

	it('writes dates month first only for US English', () => {
		expect(dateFormatFor('en-US')).toBe('mm/dd/yyyy');
		expect(dateFormatFor('en')).toBe('dd/mm/yyyy');
		expect(dateFormatFor('vi')).toBe('dd/mm/yyyy');
		expect(dateFormatFor(undefined)).toBe('dd/mm/yyyy');
	});

	it('is an export option, off by default, and a note property', () => {
		expect(DEFAULT_EXPORT_OPTIONS.formFields).toBe(false);
		expect(sanitizeExportOptions({ formFields: true }).formFields).toBe(true);
		expect(sanitizeExportOptions({ formFields: 'yes' }).formFields).toBe(false);
		expect(optionsForNote({ [NOTE_PROPS.formFields]: true }, opts()).options.formFields).toBe(true);
	});
});

/**
 * A PDF printed by Chromium 156 (Electron 45) from the plugin's own HTML: six
 * field marks with their links (signature, initials, text, date and checkbox
 * on page 1, a signature on page 2) and a small image, tagged, with no text so it holds no fonts.
 */
const printed = new Uint8Array(readFileSync('test/fixtures/form-fields/printed.pdf'));
const marks: Array<{ id: string; mark: FieldMark }> = [
	{ id: 'lumin-field-1', mark: { type: 'signature', signer: 1, label: '' } },
	{ id: 'lumin-field-2', mark: { type: 'initials', signer: 1, label: '' } },
	{ id: 'lumin-field-3', mark: { type: 'text', signer: 1, label: 'Full name' } },
	{ id: 'lumin-field-4', mark: { type: 'date', signer: 1, label: '' } },
	{ id: 'lumin-field-5', mark: { type: 'checkbox', signer: 2, label: '' } },
	{ id: 'lumin-field-6', mark: { type: 'signature', signer: 2, label: '' } },
];

/** Objects by number, newest version, read through the file's own cross-reference sections. */
function objects(bytes: Uint8Array): Map<number, string> {
	const text = latin1(bytes);
	const out = new Map<number, string>();
	let at: number | null = Number(/startxref\s+(\d+)\s+%%EOF\s*$/.exec(text)![1]);
	while (at !== null) {
		expect(text.startsWith('xref', at)).toBe(true);
		const end = text.indexOf('trailer', at);
		const section = text.slice(at + 4, end);
		const lines = section.trim().split(/\r?\n/);
		for (let i = 0; i < lines.length; ) {
			const [first, count] = lines[i]!.trim().split(/\s+/).map(Number);
			for (let k = 0; k < count!; k++) {
				const [offset, , kind] = lines[i + 1 + k]!.trim().split(/\s+/);
				const num = first! + k;
				if (kind !== 'n' || out.has(num)) continue;
				const o = Number(offset);
				expect(text.slice(o, o + 20), `object ${num}`).toMatch(new RegExp(`^${num} 0 obj`));
				out.set(num, text.slice(o, text.indexOf('endobj', o)));
			}
			i += 1 + count!;
		}
		const prev = /\/Prev\s+(\d+)/.exec(text.slice(end, text.indexOf('startxref', end)));
		at = prev ? Number(prev[1]) : null;
	}
	return out;
}

describe('form fields in the PDF', () => {
	it('turns each field link into a form field of the right kind, in place', () => {
		const { bytes, added } = withFormFields(printed, formFieldSpecs(marks), 'mm/dd/yyyy');
		expect(added).toBe(6);
		// Everything Chromium wrote is still there, byte for byte.
		expect(bytes.subarray(0, printed.length)).toEqual(printed);
		const objs = [...objects(bytes).values()];
		const widgets = objs.filter((o) => o.includes('/Subtype /Widget'));
		expect(widgets).toHaveLength(6);
		expect(objs.filter((o) => o.includes('/Subtype /Link'))).toHaveLength(0);
		expect(widgets.map((w) => /\/FT \/(\w+)/.exec(w)![1])).toEqual(['Sig', 'Sig', 'Tx', 'Tx', 'Btn', 'Sig']);
		const date = widgets[3]!;
		expect(date).toContain('AFDate_FormatEx\\("mm/dd/yyyy"\\);');
		expect(widgets.every((w) => /\/P \d+ 0 R/.test(w) && /\/Rect \[[\d. ]+\]/.test(w) && /\/StructParent \d+/.test(w))).toBe(true);
		// The second page's field points to the second page.
		const pageOf = (w: string): string => /\/P (\d+) 0 R/.exec(w)![1]!;
		expect(new Set(widgets.slice(0, 5).map(pageOf)).size).toBe(1);
		expect(pageOf(widgets[5]!)).not.toBe(pageOf(widgets[0]!));
	});

	it('gives the catalog a form, and the tagged PDF Form elements', () => {
		const objs = [...objects(withFormFields(printed, formFieldSpecs(marks)).bytes).values()];
		const catalog = objs.find((o) => o.includes('/Type /Catalog'))!;
		const formRef = /\/AcroForm (\d+) 0 R/.exec(catalog)![1];
		const form = objs.find((o) => o.startsWith(`${formRef} 0 obj`))!;
		expect(form.match(/\d+ 0 R/g)!.length).toBe(7); // six fields and the font
		expect(form).toContain('/NeedAppearances true');
		expect(objs.filter((o) => /\/S \/Form\b/.test(o))).toHaveLength(6);
		expect(objs.filter((o) => /\/S \/Link\b/.test(o))).toHaveLength(0);
	});

	it('names the fields in UTF-16, so any language works', () => {
		const specs = formFieldSpecs([{ id: 'lumin-field-3', mark: { type: 'text', signer: 1, label: 'Họ và tên' } }]);
		const text = latin1(withFormFields(printed, specs).bytes);
		expect(text).toContain('/T <FEFF00481ECD0020007600E00020007400EA006E>');
	});

	it('works after the document details were added, and keeps them', () => {
		const withDetails = withDocumentDetails(printed, { author: 'A. Writer' });
		const { bytes, added } = withFormFields(withDetails, formFieldSpecs(marks));
		expect(added).toBe(6);
		const text = latin1(bytes);
		const trailer = text.slice(text.lastIndexOf('trailer'));
		const info = /\/Info (\d+) 0 R/.exec(trailer)![1];
		expect(objects(bytes).get(Number(info))).toContain('/Author');
	});

	it('changes nothing without marks, for links it was not told about, or a second time', () => {
		expect(withFormFields(printed, new Map()).bytes).toBe(printed);
		const others = formFieldSpecs([{ id: 'lumin-field-99', mark: { type: 'text', signer: 1, label: '' } }]);
		expect(withFormFields(printed, others).added).toBe(0);
		const once = withFormFields(printed, formFieldSpecs(marks)).bytes;
		expect(withFormFields(once, formFieldSpecs(marks)).bytes).toBe(once);
	});

	it('fills in only the marks it was given', () => {
		const { bytes, added } = withFormFields(printed, formFieldSpecs(marks.slice(0, 2)));
		expect(added).toBe(2);
		const objs = [...objects(bytes).values()];
		expect(objs.filter((o) => o.includes('/Subtype /Widget'))).toHaveLength(2);
		expect(objs.filter((o) => o.includes('/Subtype /Link'))).toHaveLength(4);
	});

	it('leaves a file it cannot read as it is', () => {
		const broken = printed.slice(0, printed.length - 40);
		expect(withFormFields(broken, formFieldSpecs(marks)).bytes).toBe(broken);
	});
});
