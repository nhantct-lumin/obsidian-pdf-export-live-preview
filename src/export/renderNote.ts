import { type App, Component, FileSystemAdapter, MarkdownRenderer, type TFile, arrayBufferToBase64, finishRenderMath, getIcon } from 'obsidian';
import { type RenderedPart, type TocHeading, headingId, orientationRuns } from '../shared/documentParts';
import { labelDiagrams } from '../shared/accessibility';
import { ImageBudget } from '../shared/imageBudget';
import { TEXT } from '../shared/text';
import { prepareCodeBlocks } from '../shared/codeBlocks';
import { EMBED_HEADING_CLASS, calloutIconIds, isRedundantEmbedTitle, mathCss, mathFontPath } from '../shared/exportHtml';
import { ORIENT_CLASS, type Orientation } from '../shared/exportMarkdown';
import { FIELD_CLASS, type FieldMark, fieldId, parseFieldMark } from '../shared/formFields';
import { RENDER_POLL_MS, RENDER_WAIT_MS, waitState } from '../shared/renderWait';
import { LINK_HEADING_ATTR, LINK_TARGET_ATTR, prepareFootnotes, splitLinkHref } from '../shared/longDocuments';
import { readMathFonts } from './mathFonts';
import { BASE_TOOLBAR, PENDING_BASES } from '../shared/baseDocument';
import { type ImageQuality, imagePlan, isOpaque } from '../shared/imageQuality';
import { PENDING_PLUGIN_BLOCKS, PLUGIN_CONTROLS, isBoard } from '../shared/pluginContent';
import { drawnImage, keepFormState, printCanvases, printGrids, settleCanvases } from './pluginContent';

/**
 * Renders Markdown to standalone HTML with Obsidian's own renderer.
 * Images stored in the vault are inlined as data: URLs, so the printed page
 * needs nothing from disk or the network, and made smaller first when the
 * export asks for it. Images that aren't in the vault (for example https://
 * links) are replaced by their alt text, unless the user turned on images
 * from the web: then those keep their address and load from the web.
 *
 * Local zone: reads the vault only. The plugin's code never uses the network;
 * a web image the user allowed is loaded by Chromium itself.
 */

/** How images are handled in one render. */
export interface ImageHandling {
	quality?: ImageQuality;
	/** Keep images from the web, which the user allowed. */
	webImages?: boolean;
}

/** An https: or http: address. */
const WEB_IMAGE_SRC = /^https?:\/\//i;

export const IMAGE_TYPES: Record<string, string> = {
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	gif: 'image/gif',
	webp: 'image/webp',
	svg: 'image/svg+xml',
	bmp: 'image/bmp',
	avif: 'image/avif',
};

/** Obsidian UI that makes no sense on paper. */
const STRIP_SELECTORS = [
	'.copy-code-button',
	'.collapse-indicator',
	'.heading-collapse-indicator',
	'.markdown-embed-link',
	'.edit-block-button',
	'.frontmatter-container',
	'.metadata-container',
	BASE_TOOLBAR,
	PLUGIN_CONTROLS,
	'button',
].join(',');

const IMAGE_WAIT_MS = 3000;

/** Mermaid blocks not drawn yet: still source code, or a diagram container without its SVG. */
const PENDING_DIAGRAMS = 'pre > code.language-mermaid, .mermaid:not(:has(svg))';

/**
 * Blocks still being filled in, waited for up to the render limit: diagrams,
 * bases without their results, and other plugins' blocks that are still empty
 * (Dataview and Tasks fill theirs in once their index is ready).
 */
const PENDING_BLOCKS = [PENDING_DIAGRAMS, PENDING_BASES, PENDING_PLUGIN_BLOCKS].join(', ');

/** Elements that actually draw something inside an SVG icon. */
const SVG_SHAPES = 'svg path, svg circle, svg line, svg polyline, svg polygon, svg rect, svg ellipse, svg use';

export class NoteRenderer {
	constructor(private readonly app: App) {}

	/**
	 * Renders `markdown` as if it were in `sourcePath`. Returns body HTML, the
	 * extra CSS that HTML needs (MathJax's layout rules, when there is math), and
	 * the headings with the ids given to them for the contents page. `idPrefix`
	 * keeps ids apart when several notes go into one PDF. `budget` limits the
	 * image data, shared by the notes of one PDF.
	 */
	async render(markdown: string, sourcePath: string, idPrefix = '', budget = new ImageBudget(), images: ImageHandling = {}): Promise<RenderedPart> {
		// Rendered inside the document, off screen: Mermaid measures text while it
		// draws, which it can't do in a detached element (diagrams printed as code).
		// Inert, so it is out of reach for the keyboard and screen readers. Not hidden with `visibility`:
		// `innerText` is empty then, and Dataview reads its inline queries from it.
		const host = activeDocument.body.createDiv({ cls: 'lumin-export-render-host', attr: { inert: '' } });
		const el = host.createDiv({ cls: 'markdown-rendered' });
		const component = new Component();
		component.load();
		try {
			const deadline = Date.now() + RENDER_WAIT_MS;
			// Watch from the start: other plugins fill in their blocks while the renderer is still returning.
			const changes = this.watchChanges(el);
			let settled: boolean;
			try {
				await MarkdownRenderer.render(this.app, markdown, el, sourcePath, component);
				settled = await this.settle(el, changes, deadline);
				settled = (await settleCanvases(el, deadline)) && settled;
			} finally {
				changes.stop();
			}
			this.markUnrenderedDiagrams(el);
			printGrids(el);
			printCanvases(el);
			this.dropBoardMarks(el, sourcePath);
			keepFormState(el);
			el.querySelectorAll(STRIP_SELECTORS).forEach((n) => n.remove());
			this.dropEmbedTitles(el);
			this.flattenEmbedHeadings(el);
			this.fillCalloutIcons(el);
			this.applyOrientation(el);
			const fields = this.markFields(el, idPrefix);
			this.markInternalLinks(el, sourcePath);
			const headings = this.nameHeadings(el, idPrefix);
			const leftBefore = budget.leftOut;
			await this.inlineImages(el, sourcePath, budget, images);
			const imagesLeftOut = budget.leftOut - leftBefore;
			const css = el.querySelector('mjx-container') ? await this.mathStyles() : '';
			const xs = new XMLSerializer();
			const html = prepareFootnotes(
				labelDiagrams(
					prepareCodeBlocks(
						Array.from(el.childNodes)
							.map((n) => xs.serializeToString(n))
							.join(''),
					),
				),
				idPrefix,
			);
			return { html, css, headings, ...(settled ? {} : { unsettled: true }), ...(imagesLeftOut > 0 ? { imagesLeftOut } : {}), ...(fields.length > 0 ? { fields } : {}) };
		} finally {
			component.unload();
			host.remove();
		}
	}

	/**
	 * Gives the note's own headings ids, so the contents page can link to them,
	 * and lists them. Headings in callouts and tables are left out; headings in
	 * embeds are no longer headings (see flattenEmbedHeadings).
	 */
	private nameHeadings(el: HTMLElement, idPrefix: string): TocHeading[] {
		const used = new Set<string>();
		const out: TocHeading[] = [];
		for (const h of Array.from(el.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6'))) {
			if (h.closest('.callout, table')) continue;
			const text = (h.textContent ?? '').replace(/\s+/g, ' ').trim();
			const id = headingId(text, used, idPrefix);
			h.id = id;
			out.push({ level: Number(h.tagName.slice(1)), text, id });
		}
		return out;
	}

	/**
	 * `/// landscape` and `/// portrait` leave a marker block. Everything after a
	 * marker, up to the next one, is wrapped in a block printed on pages of that
	 * orientation (a CSS named page, see pageCss).
	 */
	private applyOrientation(el: HTMLElement): void {
		const blocks = Array.from(el.children);
		const markers = blocks.map((b): Orientation | null => {
			const m = b.classList.contains(ORIENT_CLASS) ? b : b.querySelector(`.${ORIENT_CLASS}`);
			if (!m) return null;
			return m.classList.contains(`${ORIENT_CLASS}-landscape`) ? 'landscape' : 'portrait';
		});
		if (!markers.some((m) => m !== null)) return;
		for (const run of orientationRuns(markers)) {
			const wrap = createDiv({ cls: `lumin-${run.orientation}` });
			blocks[run.from]!.before(wrap);
			wrap.append(...blocks.slice(run.from, run.to));
		}
		blocks.forEach((b, i) => {
			if (markers[i] !== null) b.remove();
		});
	}

	/**
	 * Inline code that is a field mark (`field: signature 2`) becomes an empty
	 * box printed as a blank line, or a square for a checkbox. Code in code
	 * blocks is left alone. Returns the marks by the id given to each box.
	 */
	private markFields(el: HTMLElement, idPrefix: string): Array<{ id: string; mark: FieldMark }> {
		const out: Array<{ id: string; mark: FieldMark }> = [];
		for (const code of Array.from(el.querySelectorAll('code'))) {
			if (code.closest('pre')) continue;
			const mark = parseFieldMark(code.textContent ?? '');
			if (!mark) continue;
			const id = fieldId(idPrefix, out.length + 1);
			code.replaceWith(createSpan({ cls: [FIELD_CLASS, `${FIELD_CLASS}-${mark.type}`], attr: { id } }));
			out.push({ id, mark });
		}
		return out;
	}

	/**
	 * Notes which note (and heading) each link to a note points to, so the
	 * export can turn it into a jump inside the PDF, or into plain text when the
	 * place isn't in the PDF. `[[#Heading]]` points into the note itself.
	 */
	private markInternalLinks(el: HTMLElement, sourcePath: string): void {
		for (const a of Array.from(el.querySelectorAll<HTMLAnchorElement>('a.internal-link'))) {
			const { link, heading } = splitLinkHref(a.getAttribute('data-href') ?? a.getAttribute('href') ?? '');
			// A link inside an embedded note is relative to that note, not to the one being exported.
			const from = this.embedSource(a, el, sourcePath);
			const target = link === '' ? this.app.vault.getFileByPath(from) : this.app.metadataCache.getFirstLinkpathDest(link, from);
			a.setAttribute(LINK_TARGET_ATTR, target?.path ?? '');
			a.setAttribute(LINK_HEADING_ATTR, heading);
		}
	}

	/** The path of the innermost embedded note `node` sits in, or `sourcePath` when it isn't in an embed. */
	private embedSource(node: Element, root: HTMLElement, sourcePath: string): string {
		const embeds: Element[] = [];
		for (let e = node.parentElement?.closest('.internal-embed'); e && root.contains(e); e = e.parentElement?.closest('.internal-embed')) embeds.unshift(e);
		let path = sourcePath;
		for (const e of embeds) {
			const { link } = splitLinkHref(e.getAttribute('src') ?? '');
			const file = link === '' ? null : this.app.metadataCache.getFirstLinkpathDest(link, path);
			if (file) path = file.path;
		}
		return path;
	}

	/**
	 * A Kanban list whose cards count as done starts with a bold word
	 * ("Complete", in the language Kanban was in). It is a mark for the plugin,
	 * which never shows it, so it isn't printed.
	 */
	private dropBoardMarks(el: HTMLElement, sourcePath: string): void {
		for (const p of Array.from(el.querySelectorAll('h2 + p'))) {
			const only = p.childNodes.length === 1 ? p.firstElementChild : null;
			if (only?.tagName !== 'STRONG') continue;
			const file = this.app.vault.getFileByPath(this.embedSource(p, el, sourcePath));
			if (file && isBoard(this.app.metadataCache.getFileCache(file)?.frontmatter)) p.remove();
		}
	}

	/** Records when anything in the rendered note last changed. */
	private watchChanges(el: HTMLElement): { last: () => number; stop: () => void } {
		let last = Date.now();
		const observer = new MutationObserver(() => {
			last = Date.now();
		});
		observer.observe(el, { childList: true, subtree: true, characterData: true });
		return { last: () => last, stop: () => observer.disconnect() };
	}

	/**
	 * Waits until the note stops changing: embeds, Mermaid diagrams, and blocks
	 * that other plugins (Dataview, Tasks…) fill in after the renderer returns.
	 * Then gives images a moment to load. Returns false when the note was still
	 * changing, or a diagram still undrawn, at the deadline.
	 */
	private async settle(el: HTMLElement, changes: { last: () => number }, deadline: number): Promise<boolean> {
		let state = waitState(changes.last(), Date.now(), deadline);
		while (state === 'wait' || (state === 'done' && el.querySelector(PENDING_BLOCKS) && Date.now() < deadline)) {
			await new Promise((r) => window.setTimeout(r, RENDER_POLL_MS));
			state = waitState(changes.last(), Date.now(), deadline);
		}
		const settled = state === 'done' && !el.querySelector(PENDING_BLOCKS);
		const pending = Array.from(el.querySelectorAll('img')).filter((img) => !img.complete);
		await Promise.race([
			Promise.all(
				pending.map(
					(img) =>
						new Promise((r) => {
							img.addEventListener('load', r, { once: true });
							img.addEventListener('error', r, { once: true });
						}),
				),
			),
			new Promise((r) => window.setTimeout(r, IMAGE_WAIT_MS)),
		]);
		return settled;
	}

	/**
	 * MathJax lays out math with a stylesheet it keeps in the app's <head>, not
	 * on the elements, so the export page printed math as a run of characters.
	 * Flush it (as Obsidian's API asks after rendering math) and copy its rules,
	 * with MathJax's fonts read from Obsidian's app package.
	 */
	private async mathStyles(): Promise<string> {
		await finishRenderMath();
		const rules: string[] = [];
		for (const style of Array.from(activeDocument.head.querySelectorAll('style'))) {
			if (!style.id.startsWith('MJX')) continue;
			const sheet = style.sheet;
			if (sheet) for (const rule of Array.from(sheet.cssRules)) rules.push(rule.cssText);
			else if (style.textContent) rules.push(style.textContent);
		}
		const files = rules.map(mathFontPath).filter((p): p is string => p !== null);
		return mathCss(rules, readMathFonts(files));
	}

	/** A diagram that didn't draw in time keeps its source, with a visible note, like a missing image. */
	private markUnrenderedDiagrams(el: HTMLElement): void {
		for (const block of Array.from(el.querySelectorAll(PENDING_DIAGRAMS))) {
			const target = block.closest('pre') ?? block;
			target.insertAdjacentElement('afterend', createDiv({ cls: 'lumin-missing-image', text: '[Diagram not rendered]' }));
		}
	}

	/**
	 * A whole-note embed can carry the note's name as a title line. Obsidian
	 * hides `.inline-title` in embeds, so it is removed. The embed title is
	 * removed when it is empty or repeats the note's first heading (Fidelity 11
	 * printed "Fidelity embed" twice); otherwise it stays, to say what was embedded.
	 */
	private dropEmbedTitles(el: HTMLElement): void {
		el.querySelectorAll('.internal-embed .inline-title').forEach((n) => n.remove());
		for (const title of Array.from(el.querySelectorAll('.internal-embed .markdown-embed-title, .internal-embed .embed-title'))) {
			const heading = title.closest('.internal-embed')?.querySelector('h1, h2, h3, h4, h5, h6');
			if (isRedundantEmbedTitle(title.textContent ?? '', heading?.textContent)) title.remove();
		}
	}

	/**
	 * Headings inside embedded notes would become PDF bookmarks and take over
	 * the outline (an embed's H1 turns into a second top-level entry). They are
	 * printed as styled blocks instead, so only the note's own headings are
	 * bookmarked. See EMBED_HEADING_CLASS in exportHtml.ts for the styles.
	 */
	private flattenEmbedHeadings(el: HTMLElement): void {
		for (const h of Array.from(el.querySelectorAll('.internal-embed h1, .internal-embed h2, .internal-embed h3, .internal-embed h4, .internal-embed h5, .internal-embed h6'))) {
			const level = h.tagName.slice(1);
			const div = createDiv({ cls: [EMBED_HEADING_CLASS, `${EMBED_HEADING_CLASS}-${level}`] });
			div.append(...Array.from(h.childNodes));
			h.replaceWith(div);
		}
	}

	/**
	 * In a note rendered for export, `.callout-icon` holds an <svg> with nothing
	 * drawn in it (found 2026-12-04: the PDF kept the icon's space but had no
	 * icon strokes; in reading view the same icon is a full Lucide SVG). Replace
	 * such icons from Obsidian's own icon set, using the default icon for the
	 * callout's type. Icons that do have shapes are kept.
	 */
	private fillCalloutIcons(el: HTMLElement): void {
		for (const slot of Array.from(el.querySelectorAll('.callout-icon'))) {
			// An <svg> can already be there with nothing drawn in it yet: treat that as empty too.
			if (slot.querySelector(SVG_SHAPES)) continue;
			slot.empty();
			const type = slot.closest('.callout')?.getAttribute('data-callout');
			for (const id of calloutIconIds(type)) {
				const svg = getIcon(id);
				if (svg) {
					slot.appendChild(svg);
					break;
				}
			}
		}
	}

	private async inlineImages(el: HTMLElement, sourcePath: string, budget: ImageBudget, images: ImageHandling): Promise<void> {
		for (const img of Array.from(el.querySelectorAll('img'))) {
			const file = this.vaultImage(img, sourcePath);
			const type = file ? IMAGE_TYPES[file.extension.toLowerCase()] : undefined;
			const verdict = file && type ? budget.take(file.stat.size) : null;
			if (file && verdict && !verdict.ok) {
				img.replaceWith(createSpan({ cls: 'lumin-missing-image', text: TEXT.images.notIncluded(file.name, verdict.reason) }));
				continue;
			}
			if (file && type) {
				const original = await this.app.vault.readBinary(file);
				const smaller = images.quality ? await smallerImage(original, type, images.quality) : null;
				const data = smaller?.data ?? original;
				img.setAttribute('src', `data:${smaller?.type ?? type};base64,${arrayBufferToBase64(data)}`);
				img.removeAttribute('srcset');
				// An image with no alt attribute is a Figure without a description in the tagged PDF;
				// the file's name is what Obsidian itself uses for embeds. alt="" (decorative) is kept.
				if (!img.hasAttribute('alt')) img.setAttribute('alt', file.basename);
				continue;
			}
			const made = this.madeImage(img);
			if (made) {
				const fits = budget.take(made.src.length);
				if (!fits.ok) {
					img.replaceWith(createSpan({ cls: 'lumin-missing-image', text: TEXT.images.notIncluded(img.alt, fits.reason) }));
					continue;
				}
				img.setAttribute('src', made.src);
				if (made.width !== undefined) img.setAttribute('width', String(made.width));
				img.removeAttribute('srcset');
				continue;
			}
			if (images.webImages && WEB_IMAGE_SRC.test(img.getAttribute('src') ?? '')) {
				img.removeAttribute('srcset');
				continue;
			}
			const alt = img.getAttribute('alt')?.trim();
			const note = createSpan({ cls: 'lumin-missing-image', text: `[Image not included${alt ? `: ${alt}` : ''}]` });
			img.replaceWith(note);
		}
	}

	/** An image that is already in the page: written into it (`data:`), or made by a plugin (`blob:`). */
	private madeImage(img: HTMLImageElement): { src: string; width?: number } | null {
		const src = img.getAttribute('src') ?? '';
		if (/^data:image\//i.test(src)) return { src };
		return src.startsWith('blob:') ? drawnImage(img) : null;
	}

	/** Finds the vault file behind an <img>, from an embed's link or the resource URL. */
	private vaultImage(img: HTMLImageElement, sourcePath: string): TFile | null {
		const embedSrc = img.closest('.internal-embed')?.getAttribute('src') ?? img.getAttribute('data-src');
		if (embedSrc) {
			const link = embedSrc.split('#')[0]!.split('|')[0]!.trim();
			const f = this.app.metadataCache.getFirstLinkpathDest(link, sourcePath);
			if (f) return f;
		}
		const src = img.getAttribute('src') ?? '';
		if (!src.startsWith('app://')) return null;
		const adapter = this.app.vault.adapter;
		if (!(adapter instanceof FileSystemAdapter)) return null;
		let abs: string;
		try {
			abs = decodeURIComponent(new URL(src).pathname);
		} catch {
			return null;
		}
		const base = adapter.getBasePath().replace(/\\/g, '/').replace(/\/+$/, '');
		const norm = abs.replace(/\\/g, '/').replace(/^\/([A-Za-z]:\/)/, '$1');
		if (!norm.startsWith(`${base}/`)) return null;
		return this.app.vault.getFileByPath(norm.slice(base.length + 1));
	}
}

/**
 * The image drawn again smaller, as `imagePlan` says, or null when it is
 * better kept as it is: nothing to gain, the result isn't smaller, or the
 * image can't be decoded here.
 */
async function smallerImage(data: ArrayBuffer, type: string, quality: ImageQuality): Promise<{ data: ArrayBuffer; type: string } | null> {
	if (quality === 'original') return null;
	let bitmap: ImageBitmap;
	try {
		bitmap = await createImageBitmap(new Blob([data], { type }));
	} catch {
		return null;
	}
	try {
		const plan = imagePlan(quality, type, bitmap.width, bitmap.height);
		if (!plan) return null;
		const canvas = createEl('canvas');
		canvas.width = plan.width;
		canvas.height = plan.height;
		const ctx = canvas.getContext('2d');
		if (!ctx) return null;
		ctx.imageSmoothingEnabled = true;
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(bitmap, 0, 0, plan.width, plan.height);
		const jpeg = plan.format === 'jpeg' || (plan.format === 'jpeg-if-opaque' && isOpaque(ctx.getImageData(0, 0, plan.width, plan.height).data));
		const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, jpeg ? 'image/jpeg' : 'image/png', jpeg ? plan.quality : undefined));
		if (!blob || blob.size >= data.byteLength) return null;
		return { data: await blob.arrayBuffer(), type: jpeg ? 'image/jpeg' : 'image/png' };
	} catch {
		return null;
	} finally {
		bitmap.close();
	}
}
