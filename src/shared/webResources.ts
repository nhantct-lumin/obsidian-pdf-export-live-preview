/**
 * Takes web resources out of a note's Markdown before it is rendered for export.
 *
 * Why here and not on the rendered HTML: Obsidian's renderer builds the note in
 * the app window, and Chromium starts fetching an `<img>` or `<iframe>` the
 * moment it is created, before the export can touch it (seen 2026-12-04: an
 * export requested a web image in the note). So anything that would load from
 * the web is replaced in the source, and the export stays offline.
 *
 * Links (`[text](https://…)`, `<a href>`) are kept: a link loads nothing.
 * When the user turns on images from the web (off by default), web images
 * are kept too, and only images: videos, frames and web styles still go.
 * Pure string work, no Obsidian.
 */

import { TEXT } from './text';
import { escapeHtml } from './html';

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const INLINE_CODE = /(`+)(?!`)[\s\S]*?[^`]\1(?!`)/g;

/** `https://…`, `http://…`, `ftp://…` or protocol-relative `//host/…`. */
const WEB_URL = /^\s*(?:(?:https?|ftp):)?\/\//i;
/** The same, anywhere in an attribute value (covers `srcset` lists). */
const WEB_URL_IN_VALUE = /(?:^|[\s,])(?:(?:https?|ftp):)?\/\//i;

const NOTE_CLASS = 'lumin-missing-image';

/** What may still load from the web. */
export interface WebAllowance {
	/** Keep images from the web (the user turned this on). */
	images?: boolean;
}

/** Sites whose links Obsidian shows as a player or a post in a frame, not as an image. */
const FRAME_SITES = /^\s*(?:(?:https?:)?\/\/)(?:[^/]*\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com|twitter\.com|x\.com)(?:[/:?#]|$)/i;

/** A web address that Obsidian shows as an ordinary image. */
function isWebImage(url: string): boolean {
	return WEB_URL.test(url) && !FRAME_SITES.test(url);
}

function note(text: string): string {
	return `<span class="${NOTE_CLASS}">[${escapeHtml(text)}]</span>`;
}

function imageNote(alt: string): string {
	// Obsidian's size suffix (`alt|300`) isn't part of the description.
	const clean = alt.replace(/\|[^|]*$/, '').trim();
	return note(TEXT.pdf.webImage(clean));
}

const WEB_CONTENT_NOTE = TEXT.pdf.webContent;

/** Runs `fn` over the text outside fenced code blocks and inline code. */
export function mapOutsideCode(md: string, fn: (text: string) => string): string {
	const out: string[] = [];
	let chunk: string[] = [];
	let fence: string | null = null;
	const flush = (): void => {
		if (chunk.length === 0) return;
		const kept: string[] = [];
		const masked = chunk.join('\n').replace(INLINE_CODE, (code) => {
			kept.push(code);
			return `${kept.length - 1}`;
		});
		out.push(fn(masked).replace(/(\d+)/g, (_, i: string) => kept[Number(i)] ?? ''));
		chunk = [];
	};
	for (const line of md.split(/\r?\n/)) {
		const f = FENCE.exec(line);
		if (fence) {
			out.push(line);
			if (f && f[1]![0] === fence[0] && f[1]!.length >= fence.length && line.trim() === f[1]) fence = null;
			continue;
		}
		if (f) {
			flush();
			fence = f[1]!;
			out.push(line);
			continue;
		}
		chunk.push(line);
	}
	flush();
	return out.join('\n');
}

/** Labels of reference definitions that point at the web: `[logo]: https://…`. */
function webReferenceLabels(text: string): Set<string> {
	const labels = new Set<string>();
	for (const m of text.matchAll(/^ {0,3}\[([^\]\n]+)\]:[ \t]*<?([^\s>]+)/gm)) {
		if (WEB_URL.test(m[2]!)) labels.add(m[1]!.trim().toLowerCase());
	}
	return labels;
}

const ATTR = /\b(src|srcset|poster|data|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;

function tagLoadsFromWeb(tag: string): boolean {
	for (const m of tag.matchAll(ATTR)) {
		if (WEB_URL_IN_VALUE.test(m[2] ?? m[3] ?? m[4] ?? '')) return true;
	}
	return false;
}

function altOf(tag: string): string {
	const m = /\balt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
	return m ? (m[1] ?? m[2] ?? m[3] ?? '') : '';
}

/** `url(https://…)` inside a tag's style attribute or a style block. */
const CSS_WEB_URL = /url\(\s*(['"]?)\s*(?:(?:https?|ftp):)?\/\/[^)]*\)/gi;

/** Labels of reference definitions that point at a web image, which the user allowed. */
function webImageLabels(text: string): Set<string> {
	const labels = new Set<string>();
	for (const m of text.matchAll(/^ {0,3}\[([^\]\n]+)\]:[ \t]*<?([^\s>]+)/gm)) {
		if (isWebImage(m[2]!)) labels.add(m[1]!.trim().toLowerCase());
	}
	return labels;
}

function stripText(text: string, allow: WebAllowance): string {
	const refs = webReferenceLabels(text);
	if (allow.images) for (const label of webImageLabels(text)) refs.delete(label);
	const keepUrl = (url: string): boolean => !WEB_URL.test(url) || (allow.images === true && isWebImage(url));
	let s = text;

	// Markdown images: ![alt](https://… "title"). Obsidian turns some of these into iframes (video sites).
	// The URL may be in angle brackets, which allows spaces: ![alt](<https://… …>).
	s = s.replace(
		/!\[([^\]]*)\]\(\s*(?:<([^>\n]*)>|([^\s)]+))(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g,
		(all: string, alt: string, bracketed: string | undefined, plain: string | undefined) => (keepUrl(bracketed ?? plain ?? '') ? all : imageNote(alt)),
	);

	// Reference-style images: ![alt][label], ![label][] and ![label].
	if (refs.size > 0) {
		s = s.replace(/!\[([^\]]*)\]\[([^\]]*)\]/g, (all: string, alt: string, label: string) => (refs.has((label || alt).trim().toLowerCase()) ? imageNote(alt) : all));
		s = s.replace(/!\[([^\]]+)\](?![[(])/g, (all: string, label: string) => (refs.has(label.trim().toLowerCase()) ? imageNote(label) : all));
	}

	// HTML elements with content: an iframe, a video with <source> children, and so on.
	s = s.replace(/<(iframe|video|audio|object|picture)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, (all: string, name: string) => {
		if (allow.images && name.toLowerCase() === 'picture') return all;
		const tags = all.match(/<[^>]+>/g) ?? [];
		return tags.some(tagLoadsFromWeb) ? note(WEB_CONTENT_NOTE) : all;
	});

	// Single tags.
	s = s.replace(/<(img|iframe|video|audio|source|embed|object|track|link|input)\b[^>]*>/gi, (tag: string, name: string) => {
		if (!tagLoadsFromWeb(tag)) return tag;
		const img = name.toLowerCase() === 'img';
		if (img && allow.images) return tag;
		return img ? imageNote(altOf(tag)) : note(WEB_CONTENT_NOTE);
	});

	// CSS that loads from the web.
	s = s.replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, (block: string) => block.replace(/@import[^;]*;?/gi, '').replace(CSS_WEB_URL, 'none'));
	s = s.replace(/<[a-z][^<>]*\bstyle\s*=[^<>]*>/gi, (tag: string) => tag.replace(CSS_WEB_URL, 'none'));

	return s;
}

/** The Markdown with everything that would load from the web replaced by a short note, except what `allow` keeps. */
export function stripWebResources(md: string, allow: WebAllowance = {}): string {
	return mapOutsideCode(md, (text) => stripText(text, allow));
}

/** True when rendering this Markdown would load something from the web that `allow` doesn't keep. */
export function hasWebResources(md: string, allow: WebAllowance = {}): boolean {
	return stripWebResources(md, allow) !== md.split(/\r?\n/).join('\n');
}

/**
 * Replaces embeds (given as written in the note, such as `![[Plan#Risks]]`)
 * with a note. Used for embedded notes that load from the web themselves:
 * their Markdown is read by Obsidian, not by the export, so it can't be cleaned.
 */
export function dropEmbeds(md: string, embeds: ReadonlyArray<{ original: string; name: string }>): string {
	if (embeds.length === 0) return md;
	return mapOutsideCode(md, (text) => {
		let s = text;
		for (const e of embeds) {
			if (e.original) s = s.split(e.original).join(note(TEXT.pdf.webEmbed(e.name)));
		}
		return s;
	});
}
