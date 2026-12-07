import { type App, type TFile, TFolder, getLinkpath } from 'obsidian';
import { type RenderedPart, type TitlePageInfo, assembleBody, titlePageInfo } from '../shared/documentParts';
import { buildDocument, localDate, printOptions } from '../shared/exportHtml';
import { prepareMarkdown } from '../shared/exportMarkdown';
import { type ExportOptions, renderKey } from '../shared/exportOptions';
import { availablePath, cleanFolder, exportFileName } from '../shared/paths';
import { printHtmlToPdf } from './electronPdf';
import { NoteRenderer } from './renderNote';
import { dropEmbeds, hasWebResources, stripWebResources } from '../shared/webResources';

/** How many levels of embeds inside embeds are checked for web content. */
const MAX_EMBED_DEPTH = 5;

/** What an export is doing, for the progress shown while it runs. */
export type ExportStage = 'render' | 'print';

/** Thrown when an export was stopped before its PDF was made. Nothing is saved. */
export class ExportStoppedError extends Error {
	constructor() {
		super('Export stopped. Nothing was saved.');
		this.name = 'ExportStoppedError';
	}
}

/**
 * Keeps one rendered note while the export window is open, so changing an
 * option that only affects the printed pages (paper, margins, style, header…)
 * prints the PDF again without rendering the note again. See RENDER_OPTIONS.
 */
export class RenderCache {
	private entry: { key: string; part: Promise<RenderedPart> } | null = null;

	/** The rendered note for `key`, rendering it with `render` only when the key changed. */
	get(key: string, render: () => Promise<RenderedPart>): { part: Promise<RenderedPart>; cached: boolean } {
		if (this.entry?.key === key) return { part: this.entry.part, cached: true };
		const part = render();
		const entry = { key, part };
		this.entry = entry;
		// A failed render isn't kept, so the next build tries again.
		part.catch(() => {
			if (this.entry === entry) this.entry = null;
		});
		return { part, cached: false };
	}
}

export interface BuildRun {
	/** Markdown to export instead of the whole note, such as the text selected in the editor. */
	markdown?: string;
	/** Reuse the rendered note between builds (the export window keeps one). */
	cache?: RenderCache;
	/** Told when the export moves on to rendering the note or making the PDF. */
	onStage?: (stage: ExportStage) => void;
	/** Checked between steps: when it returns true, the export ends with ExportStoppedError. */
	stopped?: () => boolean;
	/** Told after the note is rendered (or taken from the cache) whether it had finished: false when it was still changing when the wait ran out. */
	onSettled?: (settled: boolean) => void;
}

/**
 * Export to PDF (Local zone): note → HTML → PDF bytes → new file in the vault.
 * Nothing is uploaded; sharing the result is a separate, explicit action.
 */
export class PdfExporter {
	private readonly renderer: NoteRenderer;

	/** `customCss` returns the user's own CSS from settings; it only ever reaches the print page. */
	constructor(
		private readonly app: App,
		private readonly customCss: () => string = () => '',
	) {
		this.renderer = new NoteRenderer(app);
	}

	async build(file: TFile, o: ExportOptions, run: BuildRun = {}): Promise<ArrayBuffer> {
		const stop = (): void => {
			if (run.stopped?.()) throw new ExportStoppedError();
		};
		stop();
		const render = (): Promise<RenderedPart> => {
			run.onStage?.('render');
			return this.renderPart(file, o, '', run.markdown);
		};
		// The key holds the file's modification time, so an edited note is rendered again.
		const key = `${file.path}|${file.stat.mtime}|${renderKey(o)}`;
		const part = await (run.cache ? run.cache.get(key, render).part : render());
		run.onSettled?.(!part.unsettled);
		stop();
		run.onStage?.('print');
		const cover = o.titlePage ? titlePageInfo(this.frontmatter(file), file.basename) : null;
		const bytes = await this.print([part], o, file.basename, cover);
		stop();
		return bytes;
	}

	/**
	 * Several notes in one PDF, in the order given, each starting on a new page.
	 * `headingPerNote` starts each note with its name as a heading, so the
	 * bookmarks and the contents list the notes. Returns null when stopped.
	 */
	async buildCombined(
		files: readonly TFile[],
		o: ExportOptions,
		title: string,
		run: { headingPerNote: boolean; onProgress?: (done: number, total: number) => void; stopped?: () => boolean },
	): Promise<ArrayBuffer | null> {
		const parts: RenderedPart[] = [];
		const partOptions: ExportOptions = { ...o, titleFromFileName: run.headingPerNote };
		for (const [i, file] of files.entries()) {
			if (run.stopped?.()) return null;
			run.onProgress?.(i, files.length);
			parts.push(await this.renderPart(file, partOptions, `n${i + 1}-`));
		}
		if (run.stopped?.()) return null;
		run.onProgress?.(files.length, files.length);
		return this.print(parts, o, title, o.titlePage ? { title } : null);
	}

	private async renderPart(file: TFile, o: ExportOptions, idPrefix: string, markdown?: string): Promise<RenderedPart> {
		const md = markdown ?? (await this.app.vault.cachedRead(file));
		// Nothing that loads from the web may reach Obsidian's renderer: it would be fetched while rendering.
		const offline = dropEmbeds(stripWebResources(prepareMarkdown(md, file.basename, o)), await this.embedsThatLoadFromWeb(file));
		return this.renderer.render(offline, file.path, idPrefix);
	}

	private print(parts: RenderedPart[], o: ExportOptions, title: string, cover: TitlePageInfo | null): Promise<ArrayBuffer> {
		const body = assembleBody(parts, o, cover);
		const page = buildDocument(body.html, title, o, body.css, this.customCss(), { file: title, date: localDate(new Date()) });
		return printHtmlToPdf(page, printOptions(o));
	}

	private frontmatter(file: TFile): Record<string, unknown> | undefined {
		return this.app.metadataCache.getFileCache(file)?.frontmatter;
	}

	/**
	 * Embedded notes are read and rendered by Obsidian, so their Markdown can't
	 * be cleaned like the exported note's. An embed whose note (or a note it
	 * embeds in turn) would load from the web is left out, with a note saying so.
	 */
	private async embedsThatLoadFromWeb(file: TFile): Promise<Array<{ original: string; name: string }>> {
		const verdicts = new Map<string, boolean>();
		const loadsFromWeb = async (note: TFile, depth: number): Promise<boolean> => {
			const known = verdicts.get(note.path);
			if (known !== undefined) return known;
			verdicts.set(note.path, false); // a note that embeds itself isn't a reason on its own
			let result = hasWebResources(await this.app.vault.cachedRead(note));
			if (!result && depth < MAX_EMBED_DEPTH) {
				for (const target of this.embeddedNotes(note)) {
					if (await loadsFromWeb(target.file, depth + 1)) {
						result = true;
						break;
					}
				}
			}
			verdicts.set(note.path, result);
			return result;
		};
		const blocked: Array<{ original: string; name: string }> = [];
		for (const target of this.embeddedNotes(file)) {
			if (target.file.path !== file.path && (await loadsFromWeb(target.file, 1))) blocked.push({ original: target.original, name: target.file.basename });
		}
		return blocked;
	}

	/** The Markdown notes a note embeds (`![[Note]]`, `![[Note#Heading]]`), as written. */
	private embeddedNotes(note: TFile): Array<{ original: string; file: TFile }> {
		const out: Array<{ original: string; file: TFile }> = [];
		for (const embed of this.app.metadataCache.getFileCache(note)?.embeds ?? []) {
			const dest = this.app.metadataCache.getFirstLinkpathDest(getLinkpath(embed.link), note.path);
			if (dest && dest.extension === 'md') out.push({ original: embed.original, file: dest });
		}
		return out;
	}

	/** The folder a note's PDF is saved in: the export folder from settings, or the note's own folder when none is set. */
	folderFor(file: TFile, exportFolder = ''): string {
		const fixed = cleanFolder(exportFolder);
		if (fixed !== '') return fixed;
		const parent = file.parent?.path ?? '';
		return parent === '/' ? '' : parent;
	}

	/**
	 * Saves as `<name>.pdf`, or `<name> 2.pdf`... Never overwrites. `to.name` is
	 * the name typed in the export window (default: the note's name) and
	 * `to.folder` the export folder from settings (default: next to the note).
	 */
	async save(file: TFile, bytes: ArrayBuffer, to: { folder?: string; name?: string } = {}): Promise<string> {
		return this.saveAs(this.folderFor(file, to.folder), exportFileName(to.name ?? '', file.basename), bytes);
	}

	/** Saves `<base>.pdf` in `folder` (created when missing), or `<base> 2.pdf`... Never overwrites. */
	async saveAs(folder: string, base: string, bytes: ArrayBuffer): Promise<string> {
		const f = cleanFolder(folder);
		await this.ensureFolder(f);
		const path = availablePath(f, exportFileName(base, 'Export'), 'pdf', (p) => this.app.vault.getAbstractFileByPath(p) !== null);
		await this.app.vault.createBinary(path, bytes);
		return path;
	}

	/** Creates the folder, and any folder above it, when missing. */
	private async ensureFolder(folder: string): Promise<void> {
		let path = '';
		for (const part of folder.split('/').filter((p) => p !== '')) {
			path = path === '' ? part : `${path}/${part}`;
			const existing = this.app.vault.getAbstractFileByPath(path);
			if (existing instanceof TFolder) continue;
			if (existing) throw new Error(`A file already exists where the export folder should be: ${path}`);
			await this.app.vault.createFolder(path);
		}
	}
}
