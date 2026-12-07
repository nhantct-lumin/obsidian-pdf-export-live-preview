/**
 * PDF details (step 11.6): author, subject and keywords. Chromium writes only
 * the title (from <title>) and the language (from <html lang>), so the other
 * details are added after printing, as an incremental update: a new document
 * information dictionary and a short cross-reference section appended to the
 * file, which leaves every byte Chromium wrote in place (D-41). Pure, no Obsidian.
 */

export interface DocumentDetails {
	author?: string;
	subject?: string;
	keywords?: string;
}

/** The properties the details are read from, first match wins. */
export const DETAIL_PROPS = {
	author: ['author', 'authors'],
	subject: ['description', 'subject', 'summary'],
	keywords: ['keywords', 'tags'],
	lang: ['lang', 'language'],
} as const;

const MAX_DETAIL_LENGTH = 1000;

function propText(v: unknown, sep: string): string {
	if (typeof v === 'string') return v.replace(/\s+/g, ' ').trim();
	if (typeof v === 'number') return String(v);
	if (Array.isArray(v)) {
		return (v as unknown[])
			.map((x) => propText(x, sep))
			.filter((s) => s !== '')
			.join(sep);
	}
	return '';
}

function firstProp(fm: Record<string, unknown>, names: readonly string[], sep = ', '): string {
	for (const n of names) {
		const t = propText(fm[n], sep);
		if (t) return t.slice(0, MAX_DETAIL_LENGTH);
	}
	return '';
}

/** Author, subject and keywords from a note's properties. Tags lose their `#`. */
export function documentDetails(frontmatter: Record<string, unknown> | null | undefined): DocumentDetails {
	const fm = frontmatter ?? {};
	const out: DocumentDetails = {};
	const author = firstProp(fm, DETAIL_PROPS.author);
	const subject = firstProp(fm, DETAIL_PROPS.subject);
	const keywords = firstProp(fm, DETAIL_PROPS.keywords)
		.split(/\s*,\s*/)
		.map((k) => k.replace(/^#/, '').trim())
		.filter((k) => k !== '')
		.join(', ');
	if (author) out.author = author;
	if (subject) out.subject = subject;
	if (keywords) out.keywords = keywords;
	return out;
}

/** The document language from a note's properties, as written; check it with languageTag. */
export function documentLanguage(frontmatter: Record<string, unknown> | null | undefined): string {
	return firstProp(frontmatter ?? {}, DETAIL_PROPS.lang);
}

/** A PDF text string: UTF-16BE with a byte order mark, as hex, so any language works. */
export function pdfText(s: string): string {
	let hex = 'FEFF';
	for (let i = 0; i < s.length; i++) hex += s.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase();
	return `<${hex}>`;
}

const latin1 = (bytes: Uint8Array, from = 0, to = bytes.length): string => {
	let s = '';
	for (let i = from; i < to; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, Math.min(to, i + 0x8000)));
	return s;
};

/** The entries of a dictionary's text, as raw `/Key value` strings by key. Only simple values (strings, names, numbers, references). */
function dictEntries(text: string): Map<string, string> {
	const out = new Map<string, string>();
	const re = /\/([A-Za-z]+)\s*(\((?:\\.|[^\\)])*\)|<[0-9A-Fa-f\s]*>|\/[^\s/<>[\]()]+|\d+\s+\d+\s+R|[-+]?\d+(?:\.\d+)?|true|false)/g;
	for (const m of text.matchAll(re)) out.set(m[1]!, m[2]!);
	return out;
}

/** Where object `num` starts, from the cross-reference table at `xrefAt`, or null. */
function objectOffset(bytes: Uint8Array, xrefAt: number, num: number): number | null {
	if (!Number.isInteger(xrefAt) || xrefAt <= 0 || xrefAt >= bytes.length) return null;
	const text = latin1(bytes, xrefAt, Math.min(bytes.length, xrefAt + 64));
	const head = /^xref\s+(\d+)\s+(\d+)\s+/.exec(text);
	if (!head) return null;
	const first = Number(head[1]);
	const count = Number(head[2]);
	if (num < first || num >= first + count) return null;
	const entryAt = xrefAt + head[0].length + (num - first) * 20;
	const entry = /^(\d{10}) (\d{5}) n/.exec(latin1(bytes, entryAt, Math.min(bytes.length, entryAt + 20)));
	const offset = entry ? Number(entry[1]) : NaN;
	return Number.isFinite(offset) && offset < bytes.length ? offset : null;
}

/**
 * The PDF with `details` added to its information dictionary. Entries the PDF
 * already has (title, creator, producer, dates) are kept. Returns the bytes
 * unchanged when there is nothing to add, or when the file's end isn't laid
 * out the way Chromium writes it (a classic cross-reference table and trailer).
 */
export function withDocumentDetails(bytes: Uint8Array, details: DocumentDetails): Uint8Array {
	const add: Array<[string, string]> = [];
	if (details.author) add.push(['Author', details.author]);
	if (details.subject) add.push(['Subject', details.subject]);
	if (details.keywords) add.push(['Keywords', details.keywords]);
	if (add.length === 0) return bytes;

	const tailStart = Math.max(0, bytes.length - 2048);
	const tail = latin1(bytes, tailStart);
	const startxref = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(tail);
	const trailerAt = tail.lastIndexOf('trailer');
	if (!startxref || trailerAt < 0) return bytes;
	const trailerText = tail.slice(trailerAt, tail.lastIndexOf('startxref'));
	const trailer = dictEntries(trailerText);
	const size = Number(trailer.get('Size'));
	const root = trailer.get('Root');
	if (!Number.isInteger(size) || size < 1 || !root || !/R$/.test(root)) return bytes;

	// Keep what the old information dictionary had.
	const info = new Map<string, string>();
	const infoRef = /^(\d+)\s+(\d+)\s+R$/.exec(trailer.get('Info') ?? '');
	const at = infoRef ? objectOffset(bytes, Number(startxref[1]), Number(infoRef[1])) : null;
	if (infoRef && at !== null) {
		const text = latin1(bytes, at, Math.min(bytes.length, at + 8192));
		const end = text.indexOf('endobj');
		if (text.startsWith(`${infoRef[1]} ${infoRef[2]} obj`) && end > 0) {
			for (const [k, v] of dictEntries(text.slice(text.indexOf('<<'), end))) info.set(k, v);
		}
	}
	for (const [k, v] of add) info.set(k, pdfText(v));

	const id = /\/ID\s*(\[[^\]]*\])/.exec(trailerText)?.[1];
	const num = size;
	const lead = bytes[bytes.length - 1] === 0x0a ? '' : '\n';
	const objText = `${num} 0 obj\n<<${[...info].map(([k, v]) => `/${k} ${v}`).join(' ')}>>\nendobj\n`;
	const objOffset = bytes.length + lead.length;
	const xrefOffset = objOffset + objText.length;
	const update =
		`${lead}${objText}` +
		`xref\n${num} 1\n${String(objOffset).padStart(10, '0')} 00000 n \n` +
		`trailer\n<</Size ${num + 1} /Root ${root} /Info ${num} 0 R${id ? ` /ID ${id}` : ''} /Prev ${startxref[1]}>>\n` +
		`startxref\n${xrefOffset}\n%%EOF\n`;
	const out = new Uint8Array(bytes.length + update.length);
	out.set(bytes);
	for (let i = 0; i < update.length; i++) out[bytes.length + i] = update.charCodeAt(i) & 0xff;
	return out;
}
