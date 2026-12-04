import { type App, type TFile, getLinkpath } from 'obsidian';
import { buildDocument, printOptions } from '../shared/exportHtml';
import { prepareMarkdown } from '../shared/exportMarkdown';
import type { ExportOptions } from '../shared/exportOptions';
import { availablePath } from '../shared/paths';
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

	constructor(private readonly app: App) {
		this.renderer = new NoteRenderer(app);
	}

	async build(file: TFile, o: ExportOptions): Promise<ArrayBuffer> {
		const md = await this.app.vault.cachedRead(file);
		// Nothing that loads from the web may reach Obsidian's renderer: it would be fetched while rendering.
		const offline = dropEmbeds(stripWebResources(prepareMarkdown(md, file.basename, o)), await this.embedsThatLoadFromWeb(file));
		const { html, css } = await this.renderer.render(offline, file.path);
		return printHtmlToPdf(buildDocument(html, file.basename, o, css), printOptions(o));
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

	/** Saves next to the note as `<name>.pdf`, or `<name> 2.pdf`... Never overwrites. */
	async save(file: TFile, bytes: ArrayBuffer): Promise<string> {
		const parent = file.parent?.path ?? '';
		const folder = parent === '/' ? '' : parent;
		const path = availablePath(folder, file.basename, 'pdf', (p) => this.app.vault.getAbstractFileByPath(p) !== null);
		await this.app.vault.createBinary(path, bytes);
		return path;
	}
}
