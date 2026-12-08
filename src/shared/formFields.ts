/**
 * Field marks: inline code in a note such as `field: signature 2` prints as a
 * blank line (a box for a checkbox) in the PDF. With the "Fillable fields"
 * option, the export also adds a PDF form field at the same place (see
 * pdfForm.ts), so the PDF can be filled in, or signed in a signing tool,
 * without placing the fields again. Pure, no Obsidian.
 *
 * The form is `field: <type> [<signer>] [<label>]`:
 * - type: signature, initials, text, date or checkbox
 * - signer: who fills it in, 1 to MAX_SIGNER; 1 when left out
 * - label: optional words that name the field, such as "Company name"
 */

export const FIELD_TYPES = ['signature', 'initials', 'text', 'date', 'checkbox'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

/** The most signers a mark can name. */
export const MAX_SIGNER = 20;
const MAX_LABEL_LENGTH = 100;

export interface FieldMark {
	type: FieldType;
	signer: number;
	/** Words after the type and signer, or empty. */
	label: string;
}

/** The class every printed field has, and the prefix of their ids. */
export const FIELD_CLASS = 'lumin-field';
export const FIELD_ID_PREFIX = 'lumin-field-';
export const FIELD_LINK_CLASS = 'lumin-field-link';

const MARK = /^field:[ \t]*([A-Za-z]+)(?:[ \t]+(\d{1,2})(?=[ \t]|$))?(?:[ \t]+(.*\S))?[ \t]*$/;

/** The mark written in inline code, or null when the text isn't one. */
export function parseFieldMark(code: string): FieldMark | null {
	const m = MARK.exec(code.trim());
	if (!m) return null;
	const type = m[1]!.toLowerCase();
	if (!(FIELD_TYPES as readonly string[]).includes(type)) return null;
	const signer = m[2] === undefined ? 1 : Number(m[2]);
	if (!Number.isInteger(signer) || signer < 1 || signer > MAX_SIGNER) return null;
	const label = (m[3] ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL_LENGTH);
	return { type: type as FieldType, signer, label };
}

/** The id of the n-th field of a note (from 1). `idPrefix` keeps the notes of one PDF apart. */
export function fieldId(idPrefix: string, n: number): string {
	return `${FIELD_ID_PREFIX}${idPrefix}${n}`;
}

/**
 * Puts an empty link inside every printed field, pointing to the field itself.
 * Chromium writes a link annotation with the field's exact place on the page,
 * which pdfForm.ts then turns into the form field. Only when the option is on:
 * without it, the PDF keeps plain blank lines and no links.
 */
export function withFieldLinks(html: string): string {
	return html.replace(/<span ([^>]*\bid="(lumin-field-[A-Za-z0-9-]+)"[^>]*)><\/span>/g, (all, attrs: string, id: string) =>
		/\bclass="lumin-field\b/.test(attrs) ? `<span ${attrs}><a class="${FIELD_LINK_CLASS}" href="#${id}"></a></span>` : all,
	);
}

const TYPE_NAMES: Record<FieldType, string> = {
	signature: 'Signature',
	initials: 'Initials',
	text: 'Text',
	date: 'Date',
	checkbox: 'Checkbox',
};

/** How a field is named in the PDF form. */
export interface FormFieldSpec {
	type: FieldType;
	/** The field's name (`/T`): unique in the PDF, without dots, which would nest fields. */
	name: string;
	/** What a reader shows for it, and what a screen reader says (`/TU`). */
	tooltip: string;
}

/**
 * Names for the fields of one PDF, in the order they appear. A field with a
 * label is named after it; one without is named after its signer and type,
 * such as "Signer 2 signature". Repeated names get " 2", " 3"…
 */
export function formFieldSpecs(marks: ReadonlyArray<{ id: string; mark: FieldMark }>): Map<string, FormFieldSpec> {
	const used = new Map<string, number>();
	const out = new Map<string, FormFieldSpec>();
	for (const { id, mark } of marks) {
		const plain = `Signer ${mark.signer} ${TYPE_NAMES[mark.type].toLowerCase()}`;
		const base = (mark.label || plain).replace(/\./g, ' ').replace(/\s+/g, ' ').trim();
		const key = base.toLowerCase();
		const seen = used.get(key) ?? 0;
		used.set(key, seen + 1);
		const name = seen === 0 ? base : `${base} ${seen + 1}`;
		const tooltip = mark.label ? `${mark.label} (signer ${mark.signer})` : `${TYPE_NAMES[mark.type]}, signer ${mark.signer}`;
		out.set(id, { type: mark.type, name, tooltip });
	}
	return out;
}

/** How a date field shows its date: month first for US English, day first otherwise. */
export function dateFormatFor(lang: string | undefined): string {
	return /^en-US$/i.test((lang ?? '').trim()) ? 'mm/dd/yyyy' : 'dd/mm/yyyy';
}
