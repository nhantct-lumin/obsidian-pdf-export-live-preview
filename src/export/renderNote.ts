import { type App, Component, FileSystemAdapter, MarkdownRenderer, type TFile, arrayBufferToBase64, finishRenderMath, getIcon } from 'obsidian';
import { EMBED_HEADING_CLASS, calloutIconIds, isRedundantEmbedTitle, mathCss } from '../shared/exportHtml';

/**
 * Renders Markdown to standalone HTML with Obsidian's own renderer.
 * Images stored in the vault are inlined as data: URLs, so the printed page
 * needs nothing from disk or the network. Images that aren't in the vault
 * (for example https:// links) are replaced by their alt text.
 *
 * Local zone: reads the vault only, never the network.
 */

const IMAGE_TYPES: Record<string, string> = {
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
	'button',
].join(',');

const IMAGE_WAIT_MS = 3000;

/** Mermaid blocks not drawn yet: still source code, or a diagram container without its SVG. */
const PENDING_DIAGRAMS = 'pre > code.language-mermaid, .mermaid:not(:has(svg))';
const DIAGRAM_WAIT_MS = 5000;
const DIAGRAM_POLL_MS = 100;

/** Elements that actually draw something inside an SVG icon. */
const SVG_SHAPES = 'svg path, svg circle, svg line, svg polyline, svg polygon, svg rect, svg ellipse, svg use';

export class NoteRenderer {
	constructor(private readonly app: App) {}

	/**
	 * Renders `markdown` as if it were in `sourcePath`. Returns body HTML, and
	 * the extra CSS that HTML needs (MathJax's layout rules, when there is math).
	 */
	async render(markdown: string, sourcePath: string): Promise<{ html: string; css: string }> {
		// Rendered inside the document, off screen: Mermaid measures text while it
		// draws, which it can't do in a detached element (diagrams printed as code).
		const host = activeDocument.body.createDiv({ cls: 'lumin-export-render-host' });
		const el = host.createDiv({ cls: 'markdown-rendered' });
		const component = new Component();
		component.load();
		try {
			await MarkdownRenderer.render(this.app, markdown, el, sourcePath, component);
			await this.settle(el);
			this.markUnrenderedDiagrams(el);
			el.querySelectorAll(STRIP_SELECTORS).forEach((n) => n.remove());
			this.dropEmbedTitles(el);
			this.flattenEmbedHeadings(el);
			this.fillCalloutIcons(el);
			await this.inlineImages(el, sourcePath);
			const css = el.querySelector('mjx-container') ? await this.mathStyles() : '';
			const xs = new XMLSerializer();
			const html = Array.from(el.childNodes)
				.map((n) => xs.serializeToString(n))
				.join('');
			return { html, css };
		} finally {
			component.unload();
			host.remove();
		}
	}

	/** Gives embeds a moment to render, images a moment to load and diagrams time to draw. */
	private async settle(el: HTMLElement): Promise<void> {
		await new Promise((r) => window.setTimeout(r, 50));
		const deadline = Date.now() + DIAGRAM_WAIT_MS;
		while (el.querySelector(PENDING_DIAGRAMS) && Date.now() < deadline) {
			await new Promise((r) => window.setTimeout(r, DIAGRAM_POLL_MS));
		}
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
	}

	/**
	 * MathJax lays out math with a stylesheet it keeps in the app's <head>, not
	 * on the elements, so the export page printed math as a run of characters.
	 * Flush it (as Obsidian's API asks after rendering math) and copy its rules.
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
		return mathCss(rules);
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

	private async inlineImages(el: HTMLElement, sourcePath: string): Promise<void> {
		for (const img of Array.from(el.querySelectorAll('img'))) {
			const file = this.vaultImage(img, sourcePath);
			const type = file ? IMAGE_TYPES[file.extension.toLowerCase()] : undefined;
			if (file && type) {
				const data = await this.app.vault.readBinary(file);
				img.setAttribute('src', `data:${type};base64,${arrayBufferToBase64(data)}`);
				img.removeAttribute('srcset');
				continue;
			}
			const alt = img.getAttribute('alt')?.trim();
			const note = createSpan({ cls: 'lumin-missing-image', text: `[Image not included${alt ? `: ${alt}` : ''}]` });
			img.replaceWith(note);
		}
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
