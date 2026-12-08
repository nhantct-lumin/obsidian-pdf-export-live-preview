import type { FormFieldSpec } from './formFields';
import { FIELD_ID_PREFIX } from './formFields';
import { pdfText } from './pdfInfo';

/**
 * Adds PDF form fields where the printed page has field marks. Chromium
 * writes no form fields, but it writes a link annotation, with the exact
 * place on the page, for the empty link inside each mark (withFieldLinks).
 * Each such link annotation is rewritten as a form field widget, the
 * catalog gets an AcroForm, and in a tagged PDF the link's structure element
 * becomes a Form element. All of it is one incremental update appended to the
 * file, so every byte Chromium wrote stays in place. Pure, no Obsidian.
 */

const latin1 = (bytes: Uint8Array): string => {
	let s = '';
	for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + 0x8000)));
	return s;
};

interface Xref {
	/** Where each object starts; the newest section wins. */
	offsets: Map<number, number>;
	/** The newest trailer dictionary, as text. */
	trailer: string;
	/** Where the newest cross-reference section starts. */
	startxref: number;
}

/** The cross-reference tables, newest first, following /Prev. Null for a file that uses cross-reference streams. */
function readXref(text: string): Xref | null {
	const sx = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(text.slice(-2048));
	if (!sx) return null;
	const startxref = Number(sx[1]);
	const offsets = new Map<number, number>();
	let trailer: string | null = null;
	const seen = new Set<number>();
	let at: number | null = startxref;
	while (at !== null) {
		if (seen.has(at) || !text.startsWith('xref', at)) return null;
		seen.add(at);
		const head = /\s*(\d+)\s+(\d+)[ \t]*\r?\n/y;
		const entry = /(\d{10})[ \t](\d{5})[ \t]([nf])[ \t\r\n]*/y;
		let pos = at + 4;
		for (;;) {
			head.lastIndex = pos;
			const h = head.exec(text);
			if (!h) break;
			pos = head.lastIndex;
			const first = Number(h[1]);
			const count = Number(h[2]);
			for (let i = 0; i < count; i++) {
				entry.lastIndex = pos;
				const e = entry.exec(text);
				if (!e) return null;
				pos = entry.lastIndex;
				if (e[3] === 'n' && !offsets.has(first + i)) offsets.set(first + i, Number(e[1]));
			}
		}
		const tAt = text.indexOf('trailer', pos);
		const tEnd = text.indexOf('startxref', tAt);
		if (tAt < 0 || tEnd < 0) return null;
		const t = text.slice(tAt + 7, tEnd);
		trailer ??= t;
		const prev = /\/Prev\s+(\d+)/.exec(t);
		at = prev ? Number(prev[1]) : null;
	}
	return trailer === null ? null : { offsets, trailer, startxref };
}

/** The body of object `num` (between `obj` and `endobj`), or null. Only objects without a stream. */
function objectBody(text: string, xref: Xref, num: number): string | null {
	const at = xref.offsets.get(num);
	if (at === undefined) return null;
	const head = new RegExp(`${num}\\s+\\d+\\s+obj`, 'y');
	head.lastIndex = at;
	if (!head.exec(text)) return null;
	const end = text.indexOf('endobj', head.lastIndex);
	if (end < 0) return null;
	const body = text.slice(head.lastIndex, end).trim();
	return body.includes('stream') ? null : body;
}

const REF = /(\d+)\s+\d+\s+R/g;
const refNum = (v: string | undefined): number | null => {
	const m = v ? /^(\d+)\s+\d+\s+R$/.exec(v.trim()) : null;
	return m ? Number(m[1]) : null;
};
const refsIn = (v: string): number[] => Array.from(v.matchAll(REF), (m) => Number(m[1]));

/** A top-level entry of a dictionary: a reference, an array, a name, a number or a string, as written. */
function entry(dict: string, key: string): string | undefined {
	const m = new RegExp(`/${key}(?![A-Za-z])\\s*(\\d+\\s+\\d+\\s+R|\\[[^\\]]*\\]|/[^\\s/<>\\[\\]()]+|[-+]?\\d*\\.?\\d+|\\((?:\\\\.|[^\\\\)])*\\))`).exec(dict);
	return m?.[1];
}

/** `(text)` as a PDF literal string, for ASCII text. */
const literal = (s: string): string => `(${s.replace(/[\\()]/g, (c) => `\\${c}`)})`;

interface FoundField {
	annot: number;
	page: number;
	rect: number[];
	structParent?: number;
	spec: FormFieldSpec;
}

/** Every page object, in order, with its annotations. */
function pages(text: string, xref: Xref, pagesRoot: number): Array<{ num: number; annots: number[] }> {
	const out: Array<{ num: number; annots: number[] }> = [];
	const seen = new Set<number>();
	const walk = (num: number, depth: number): void => {
		if (seen.has(num) || depth > 32) return;
		seen.add(num);
		const dict = objectBody(text, xref, num);
		if (!dict) return;
		const type = entry(dict, 'Type');
		if (type === '/Pages') {
			for (const kid of refsIn(entry(dict, 'Kids') ?? '')) walk(kid, depth + 1);
		} else if (type === '/Page') {
			const a = entry(dict, 'Annots');
			const arrayRef = refNum(a);
			const list = arrayRef === null ? (a ?? '') : (objectBody(text, xref, arrayRef) ?? '');
			out.push({ num, annots: refsIn(list) });
		}
	};
	walk(pagesRoot, 0);
	return out;
}

/** The structure element each StructParent key points to, from the parent tree. */
function parentTree(text: string, xref: Xref, catalog: string): Map<number, number> {
	const out = new Map<number, number>();
	const root = refNum(entry(catalog, 'StructTreeRoot'));
	const rootDict = root === null ? null : objectBody(text, xref, root);
	const tree = rootDict ? refNum(entry(rootDict, 'ParentTree')) : null;
	const seen = new Set<number>();
	const walk = (num: number | null, depth: number): void => {
		if (num === null || seen.has(num) || depth > 16) return;
		seen.add(num);
		const dict = objectBody(text, xref, num);
		if (!dict) return;
		const nums = /\/Nums\s*\[([^\]]*)\]/.exec(dict)?.[1];
		if (nums) {
			for (const m of nums.matchAll(/(\d+)\s+(\d+)\s+\d+\s+R/g)) out.set(Number(m[1]), Number(m[2]));
		}
		for (const kid of refsIn(entry(dict, 'Kids') ?? '')) walk(kid, depth + 1);
	};
	walk(tree, 0);
	return out;
}

/** The pieces of one form field: its widget dictionary and any objects it needs. */
function widget(f: FoundField, refs: { empty: number; check?: number }, dateFormat: string): string {
	const rect = `[${f.rect.map((n) => Math.round(n * 1000) / 1000).join(' ')}]`;
	const common = `/Type /Annot /Subtype /Widget /F 4 /Rect ${rect} /P ${f.page} 0 R /T ${pdfText(f.spec.name)} /TU ${pdfText(f.spec.tooltip)}${f.structParent === undefined ? '' : ` /StructParent ${f.structParent}`}`;
	switch (f.spec.type) {
		case 'signature':
		case 'initials':
			return `<<${common} /FT /Sig /AP <</N ${refs.empty} 0 R>>>>`;
		case 'checkbox':
			return `<<${common} /FT /Btn /V /Off /AS /Off /MK <<>> /AP <</N <</Yes ${refs.check} 0 R /Off ${refs.empty} 0 R>>>>>>`;
		case 'date': {
			const js = (s: string): string => `<</S /JavaScript /JS ${literal(s)}>>`;
			return `<<${common} /FT /Tx /DA (/Helv 0 Tf 0 g) /AP <</N ${refs.empty} 0 R>> /AA <</F ${js(`AFDate_FormatEx("${dateFormat}");`)} /K ${js(`AFDate_KeystrokeEx("${dateFormat}");`)}>>>>`;
		}
		default:
			return `<<${common} /FT /Tx /DA (/Helv 0 Tf 0 g) /AP <</N ${refs.empty} 0 R>>>>`;
	}
}

/** A form XObject drawing a tick that fills a w × h box. */
function tickStream(w: number, h: number): string {
	const r = (n: number): string => String(Math.round(n * 100) / 100);
	const content = `q 0 G ${r(Math.max(0.8, Math.min(w, h) * 0.12))} w 1 J 1 j ${r(w * 0.2)} ${r(h * 0.52)} m ${r(w * 0.42)} ${r(h * 0.26)} l ${r(w * 0.8)} ${r(h * 0.78)} l S Q`;
	return `<</Type /XObject /Subtype /Form /BBox [0 0 ${r(w)} ${r(h)}] /Resources <<>> /Length ${content.length}>>\nstream\n${content}\nendstream`;
}

/**
 * The PDF with a form field for every field mark it has links for. `fields`
 * names them by mark id (formFieldSpecs). Returns the bytes unchanged, with
 * `added` 0, when there is nothing to add or the file isn't laid out the way
 * Chromium writes it.
 */
export function withFormFields(bytes: Uint8Array, fields: ReadonlyMap<string, FormFieldSpec>, dateFormat = 'dd/mm/yyyy'): { bytes: Uint8Array; added: number } {
	const none = { bytes, added: 0 };
	if (fields.size === 0) return none;
	const text = latin1(bytes);
	if (!text.includes(`/${FIELD_ID_PREFIX}`)) return none;
	const xref = readXref(text);
	if (!xref) return none;
	const size = Number(entry(xref.trailer, 'Size'));
	const rootNum = refNum(entry(xref.trailer, 'Root'));
	if (!Number.isInteger(size) || rootNum === null) return none;
	const catalog = objectBody(text, xref, rootNum);
	const pagesRoot = catalog ? refNum(entry(catalog, 'Pages')) : null;
	if (!catalog || pagesRoot === null || /\/AcroForm(?![A-Za-z])/.test(catalog)) return none;

	const found: FoundField[] = [];
	const done = new Set<string>();
	for (const page of pages(text, xref, pagesRoot)) {
		for (const annot of page.annots) {
			const dict = objectBody(text, xref, annot);
			if (!dict || entry(dict, 'Subtype') !== '/Link') continue;
			const id = /\/Dest\s*\/(lumin-field-[A-Za-z0-9-]+)/.exec(dict)?.[1];
			const spec = id ? fields.get(id) : undefined;
			if (!id || !spec || done.has(id)) continue;
			const rect = (entry(dict, 'Rect') ?? '').replace(/[[\]]/g, '').trim().split(/\s+/).map(Number);
			if (rect.length !== 4 || rect.some((n) => !Number.isFinite(n))) continue;
			const sp = entry(dict, 'StructParent');
			done.add(id);
			found.push({ annot, page: page.num, rect, spec, ...(sp === undefined ? {} : { structParent: Number(sp) }) });
		}
	}
	if (found.length === 0) return none;

	// New objects after the last one, then the objects that change.
	let next = size;
	const objects = new Map<number, string>();
	const font = next++;
	objects.set(font, '<</Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding>>');
	const empty = next++;
	objects.set(empty, '<</Type /XObject /Subtype /Form /BBox [0 0 1 1] /Resources <<>> /Length 0>>\nstream\n\nendstream');
	for (const f of found) {
		let check: number | undefined;
		if (f.spec.type === 'checkbox') {
			check = next++;
			objects.set(check, tickStream(Math.abs(f.rect[2]! - f.rect[0]!), Math.abs(f.rect[3]! - f.rect[1]!)));
		}
		objects.set(f.annot, widget(f, { empty, ...(check === undefined ? {} : { check }) }, dateFormat));
	}
	const acroForm = next++;
	objects.set(acroForm, `<</Fields [${found.map((f) => `${f.annot} 0 R`).join(' ')}] /DA (/Helv 0 Tf 0 g) /DR <</Font <</Helv ${font} 0 R>>>> /NeedAppearances true>>`);
	objects.set(rootNum, catalog.replace(/>>\s*$/, ` /AcroForm ${acroForm} 0 R>>`));

	// In a tagged PDF, the link's structure element says Link; a field is a Form element.
	const tree = parentTree(text, xref, catalog);
	for (const f of found) {
		const elem = f.structParent === undefined ? undefined : tree.get(f.structParent);
		const dict = elem === undefined || objects.has(elem) ? null : objectBody(text, xref, elem);
		if (elem !== undefined && dict && /\/S\s*\/Link(?![A-Za-z])/.test(dict)) objects.set(elem, dict.replace(/\/S\s*\/Link(?![A-Za-z])/, '/S /Form'));
	}

	// The update: the objects, a cross-reference section with a run per block of numbers, and a trailer.
	const nums = [...objects.keys()].sort((a, b) => a - b);
	const lead = bytes[bytes.length - 1] === 0x0a ? '' : '\n';
	let body = lead;
	const offsetOf = new Map<number, number>();
	for (const n of nums) {
		offsetOf.set(n, bytes.length + body.length);
		body += `${n} 0 obj\n${objects.get(n)!}\nendobj\n`;
	}
	const xrefAt = bytes.length + body.length;
	let table = 'xref\n';
	for (let i = 0; i < nums.length; ) {
		let j = i;
		while (j + 1 < nums.length && nums[j + 1] === nums[j]! + 1) j++;
		table += `${nums[i]} ${j - i + 1}\n`;
		for (let k = i; k <= j; k++) table += `${String(offsetOf.get(nums[k]!)).padStart(10, '0')} 00000 n \n`;
		i = j + 1;
	}
	const info = entry(xref.trailer, 'Info');
	const id = /\/ID\s*(\[[^\]]*\])/.exec(xref.trailer)?.[1];
	const trailer = `trailer\n<</Size ${next} /Root ${rootNum} 0 R${info ? ` /Info ${info}` : ''}${id ? ` /ID ${id}` : ''} /Prev ${xref.startxref}>>\nstartxref\n${xrefAt}\n%%EOF\n`;
	const update = body + table + trailer;
	const out = new Uint8Array(bytes.length + update.length);
	out.set(bytes);
	for (let i = 0; i < update.length; i++) out[bytes.length + i] = update.charCodeAt(i) & 0xff;
	return { bytes: out, added: found.length };
}
