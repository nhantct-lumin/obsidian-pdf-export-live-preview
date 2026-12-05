import { type App, type TFile, TFolder, getLinkpath } from 'obsidian';
import { buildDocument, localDate, printOptions } from '../shared/exportHtml';
import { prepareMarkdown } from '../shared/exportMarkdown';
import type { ExportOptions } from '../shared/exportOptions';
import { availablePath, cleanFolder, exportFileName } from '../shared/paths';
import { printHtmlToPdf } from './electronPdf';
import { NoteRenderer } from './renderNote';
import { dropEmbeds, hasWebResources, stripWebResources } from '../shared/webResources';

/** How many levels of embeds inside embeds are checked for web content. */
const MAX_EMBED_DEPTH = 5;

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

	async build(file: TFile, o: ExportOptions): Promise<ArrayBuffer> {
		const md = await this.app.vault.cachedRead(file);
		// Nothing that loads from the web may reach Obsidian's renderer: it would be fetched while rendering.
		const offline = dropEmbeds(stripWebResources(prepareMarkdown(md, file.basename, o)), await this.embedsThatLoadFromWeb(file));
		const { html, css } = await this.renderer.render(offline, file.path);
		const page = buildDocument(html, file.basename, o, css, this.customCss());
		return printHtmlToPdf(page, printOptions(o, { file: file.basename, date: localDate(new Date()) }));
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
		const folder = this.folderFor(file, to.folder);
		await this.ensureFolder(folder);
		const base = exportFileName(to.name ?? '', file.basename);
		const path = availablePath(folder, base, 'pdf', (p) => this.app.vault.getAbstractFileByPath(p) !== null);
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
