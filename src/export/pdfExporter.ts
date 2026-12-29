import { TEXT } from '../shared/text';
import { type App, type TFile, TFolder, arrayBufferToBase64, getLinkpath, normalizePath, parseYaml } from 'obsidian';
import { type BodyLayout, type RenderedPart, type TitlePageInfo, assembleBody, frontOf, titlePageInfo } from '../shared/documentParts';
import type { CaptionProblems } from '../shared/longDocuments';
import { type PrintContext, buildDocument, localDate, printOptions } from '../shared/exportHtml';
import { anchorHtml } from '../shared/longDocuments';
import { END_ANCHOR, LONG_PAGE_SLACK_MM, MAX_LONG_PAGE_MM, START_ANCHOR, longPageHeight, longPageOptions } from '../shared/longPage';
import type { HeaderImage } from '../shared/headerImage';
import { FONT_ROLES, type FontRole, MAX_SNIPPET_CSS, fontFaceCss, fontFamily, fontNames, fontSiblings, isFontFile, snippetName, variableWeights } from '../shared/look';
import { imageRatio } from './imageRatio';
import { printerOptions } from '../shared/printing';
import { prepareMarkdown } from '../shared/exportMarkdown';
import { drawingMarkdown, isDrawing } from '../shared/pluginContent';
import { placeholderValues } from '../shared/noteProperties';
import { type ExportOptions, effectiveMargins, paperOf, renderKey } from '../shared/exportOptions';
import { BODY_ANCHOR, needsSecondPass, numberingFrom, sameHeadingPages, skipsPages, usesTotal } from '../shared/pageNumbering';
import { availablePath, cleanFolder, exportFileName, formatBytes } from '../shared/paths';
import { type DocumentDetails, documentDetails, documentLanguage, withDocumentDetails } from '../shared/pdfInfo';
import { dateFormatFor, formFieldSpecs } from '../shared/formFields';
import { withFormFields } from '../shared/pdfForm';
import { ImageBudget } from '../shared/imageBudget';
import { NOTE_PROPS, appendixLinks } from '../shared/noteExportOptions';
import { type Appendix, withAppendices, withSheetLayout } from './pdfPages';
import { printHtmlToPdf, printHtmlToPrinter } from './electronPdf';
import { readHeight, readPrintedPages } from './printedPages';
import { IMAGE_TYPES, NoteRenderer } from './renderNote';
import { dropEmbeds, hasWebResources, stripWebResources } from '../shared/webResources';
import { canvasToMarkdown, parseCanvas } from '../shared/canvasDocument';
import { type BaseConfig, asBaseConfig, baseBlock, baseToMarkdown, pickView, printViewSource, printableBaseBlocks, splitBaseEmbed } from '../shared/baseDocument';

/** The files the export window and commands can make a PDF of. */
export const EXPORTABLE_EXTENSIONS = ['md', 'canvas', 'base'];

/** Whether `file` can be exported: a note, a canvas or a base. */
export function isExportable(file: TFile): boolean {
	return EXPORTABLE_EXTENSIONS.includes(file.extension.toLowerCase());
}

/** What an exported file reads as, before it is rendered. */
interface Source {
	markdown: string;
	/** The notes it embeds, when they aren't in the metadata cache (a canvas's cards). */
	embeds?: Array<{ original: string; file: TFile }>;
	/** The bases it embeds, the same way, as `original` text and link. */
	bases?: Array<{ original: string; link: string }>;
}

/** How many levels of embeds inside embeds are checked for web content. */
const MAX_EMBED_DEPTH = 5;

/** The largest image file used as a watermark or in the header. */
export const MAX_WATERMARK_IMAGE_BYTES = 1024 * 1024;

/** The largest font file put in a PDF. Fonts for Chinese, Japanese and Korean are this large. */
export const MAX_FONT_BYTES = 25 * 1024 * 1024;

/** The most PDF data appended to one export, all appendices together. */
export const MAX_APPENDIX_BYTES = 200 * 1024 * 1024;

/** Details of the whole document, from the note's properties. */
interface DocumentInfo {
	details?: DocumentDetails;
	lang?: string;
	/** PDFs from the vault to add after the pages. */
	appendices?: Appendix[];
	/** The note's properties for `{{prop:name}}`, for a PDF of one note. */
	properties?: Record<string, string>;
}

/** What an export is doing, for the progress shown while it runs. */
export type ExportStage = 'render' | 'print';

/** Thrown when an export was stopped before its PDF was made. Nothing is saved. */
export class ExportStoppedError extends Error {
	constructor() {
		super(TEXT.notices.exportStopped);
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
	/** Told how many images were left out because they were too large. */
	onImagesLeftOut?: (count: number) => void;
	/**
	 * Told how to make again the page the finished PDF was made from, so the
	 * same page can be sent to a printer. The page itself isn't kept: it holds
	 * every image, and is only needed when someone prints.
	 */
	onPage?: (page: () => string) => void;
	/** Told about caption references that found no caption and labels used twice, when captions are on. */
	onCaptionProblems?: (problems: CaptionProblems) => void;
	/** Told how many PDFs from the vault were added after the note's pages (`pdf_appendix`). */
	onAppendices?: (count: number) => void;
	/** With **One long page** on: told whether the document fitted. When it didn't, it has normal pages. */
	onLongPage?: (fits: boolean) => void;
}

/**
 * Export to PDF (Local zone): note → HTML → PDF bytes → new file in the vault.
 * Nothing is uploaded; sharing the result is a separate, explicit action.
 */
export class PdfExporter {
	private readonly renderer: NoteRenderer;

	/**
	 * `customCss` returns the user's own CSS from settings; it only ever reaches
	 * the print page. `basesReady` says whether the print table view is
	 * registered with Bases (it isn't when the Bases core plugin is off).
	 * `webImages` says whether the user allowed images from the web.
	 */
	constructor(
		private readonly app: App,
		private readonly customCss: () => string = () => '',
		private readonly basesReady: () => boolean = () => false,
		private readonly webImages: () => boolean = () => false,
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
		const key = `${file.path}|${file.stat.mtime}|${renderKey(o)}|web=${String(this.webImages())}`;
		const part = await (run.cache ? run.cache.get(key, render).part : render());
		run.onSettled?.(!part.unsettled);
		run.onImagesLeftOut?.(part.imagesLeftOut ?? 0);
		stop();
		run.onStage?.('print');
		const fm = this.frontmatter(file);
		const cover = o.titlePage ? titlePageInfo(fm, file.basename) : null;
		const appendices = await this.appendicesOf([file]);
		run.onAppendices?.(appendices.length);
		const bytes = await this.print([part], o, file.basename, cover, { details: documentDetails(fm), lang: documentLanguage(fm), appendices, properties: placeholderValues(fm) }, stop, run);
		stop();
		return bytes;
	}

	/**
	 * Several notes in one PDF, in the order given, each starting on a new page.
	 * `headingPerNote` starts each note with its name as a heading, so the
	 * bookmarks and the contents list the notes; each note's own headings then
	 * move down a level, under its name. `main` is the index note the others were
	 * found from: its properties fill in the title page, the details and
	 * `{{prop:name}}`, as for a PDF of one note. Returns null when stopped.
	 */
	async buildCombined(
		files: readonly TFile[],
		o: ExportOptions,
		title: string,
		run: { headingPerNote: boolean; onProgress?: (done: number, total: number) => void; stopped?: () => boolean; onImagesLeftOut?: (count: number) => void; onLongPage?: (fits: boolean) => void; main?: TFile },
	): Promise<ArrayBuffer | null> {
		const parts: RenderedPart[] = [];
		// One image budget for the whole PDF.
		const budget = new ImageBudget();
		const partOptions: ExportOptions = { ...o, titleFromFileName: run.headingPerNote };
		for (const [i, file] of files.entries()) {
			if (run.stopped?.()) return null;
			run.onProgress?.(i, files.length);
			parts.push(await this.renderPart(file, partOptions, `n${i + 1}-`, undefined, run.headingPerNote, budget));
		}
		run.onImagesLeftOut?.(budget.leftOut);
		if (run.stopped?.()) return null;
		run.onProgress?.(files.length, files.length);
		const appendices = await this.appendicesOf(files);
		try {
			const fm = run.main ? this.frontmatter(run.main) : undefined;
			const info: DocumentInfo = run.main ? { details: documentDetails(fm), lang: documentLanguage(fm), properties: placeholderValues(fm) } : {};
			const cover = !o.titlePage ? null : run.main ? titlePageInfo(fm, title) : { title };
			return await this.print(
				parts,
				o,
				title,
				cover,
				{ ...info, appendices },
				() => {
					if (run.stopped?.()) throw new ExportStoppedError();
				},
				run,
			);
		} catch (e) {
			if (e instanceof ExportStoppedError) return null;
			throw e;
		}
	}

	private async renderPart(file: TFile, o: ExportOptions, idPrefix: string, markdown?: string, shiftHeadings = false, budget?: ImageBudget): Promise<RenderedPart> {
		const source = markdown === undefined ? await this.sourceOf(file) : { markdown };
		const md = this.basesReady() ? await this.printableBases(source.markdown, file, source.bases) : source.markdown;
		// Nothing that loads from the web may reach Obsidian's renderer: it would be fetched while rendering.
		// Only images, when the user allowed images from the web.
		const allow = { images: this.webImages() };
		// The properties table only for a whole note: a selection, a canvas or a base has none.
		const properties = markdown === undefined && file.extension.toLowerCase() === 'md' ? (this.frontmatter(file) ?? null) : null;
		const offline = dropEmbeds(stripWebResources(prepareMarkdown(md, file.basename, o, { shiftHeadings, properties }), allow), await this.embedsThatLoadFromWeb(file, source.embeds, allow));
		return { ...(await this.renderer.render(offline, file.path, idPrefix, budget, { quality: o.imageQuality, webImages: allow.images })), path: file.path };
	}

	/** The Markdown to render for a note, an Excalidraw drawing, a canvas (its cards in reading order) or a base (each view as a table). */
	private async sourceOf(file: TFile): Promise<Source> {
		const text = await this.app.vault.cachedRead(file);
		const ext = file.extension.toLowerCase();
		if (ext === 'canvas') {
			const doc = canvasToMarkdown(parseCanvas(text));
			const embeds = doc.embeds.map((e) => ({ original: e.original, file: this.app.vault.getFileByPath(e.path) })).filter((e): e is { original: string; file: TFile } => e.file !== null);
			return { markdown: doc.markdown, embeds, bases: doc.bases.map((b) => ({ original: b.original, link: b.path })) };
		}
		if (ext === 'base') {
			if (!this.basesReady()) throw new Error(TEXT.errors.basesOff);
			return { markdown: baseToMarkdown(this.readBase(text)) };
		}
		return { markdown: isDrawing(this.frontmatter(file)) ? drawingMarkdown(text, file.path) : text };
	}

	/** A base file's settings. Throws when it isn't a base. */
	private readBase(text: string): BaseConfig {
		let config: BaseConfig | null = null;
		try {
			config = asBaseConfig(parseYaml(text));
		} catch {
			config = null;
		}
		if (!config) throw new Error(TEXT.errors.baseUnreadable);
		return config;
	}

	/**
	 * Bases in a note print every result: each ```base block, and each
	 * `![[x.base]]` or `![[x.base#View]]` embed, becomes a print table block
	 * with the same filters, formulas and sorting.
	 */
	private async printableBases(md: string, file: TFile, extra: Array<{ original: string; link: string }> = []): Promise<string> {
		let out = printableBaseBlocks(md, (yaml) => parseYaml(yaml));
		for (const embed of [...(this.app.metadataCache.getFileCache(file)?.embeds ?? []), ...extra]) {
			if (!out.includes(embed.original)) continue;
			const { path, view } = splitBaseEmbed(embed.link);
			const dest = this.app.metadataCache.getFirstLinkpathDest(path, file.path);
			if (!dest || dest.extension.toLowerCase() !== 'base') continue;
			let config: BaseConfig | null;
			try {
				config = asBaseConfig(parseYaml(await this.app.vault.cachedRead(dest)));
			} catch {
				continue;
			}
			const chosen = config ? pickView(config, view) : null;
			if (!config || !chosen) continue;
			out = out.split(embed.original).join(`\n\n${baseBlock(printViewSource(config, chosen))}\n\n`);
		}
		return out;
	}

	/**
	 * Prints the parts. When the contents shows page numbers, or the page total
	 * leaves out the title page or contents, it prints once to find where the
	 * headings landed and prints again with the numbers. If the second
	 * print moved a heading, it prints a third time with the new numbers.
	 */
	private async print(
		parts: RenderedPart[],
		o: ExportOptions,
		title: string,
		cover: TitlePageInfo | null,
		info: DocumentInfo = {},
		stop: () => void = () => undefined,
		hooks: Pick<BuildRun, 'onPage' | 'onCaptionProblems' | 'onLongPage'> = {},
	): Promise<ArrayBuffer> {
		const { onPage } = hooks;
		let problems: CaptionProblems | undefined;
		const ctx: PrintContext = { file: title, date: localDate(new Date()) };
		if (info.lang) ctx.lang = info.lang;
		if (info.properties) ctx.properties = info.properties;
		if (this.webImages()) ctx.webImages = true;
		if (o.watermarkImage) ctx.watermarkImage = await this.imageUrl(o.watermarkImage, { missing: TEXT.errors.watermarkMissing, type: TEXT.errors.watermarkType, size: TEXT.errors.watermarkSize });
		if (o.headerImage) ctx.headerImage = await this.headerImage(o.headerImage);
		Object.assign(ctx, await this.fontsOf(o));
		if (o.cssSnippets.length > 0) ctx.snippetCss = await this.snippetCss(o.cssSnippets);
		stop();
		const page = (layout: BodyLayout, total?: number): string => {
			const body = assembleBody(parts, o, cover, layout);
			problems = body.captionProblems;
			return buildDocument(body.html, title, o, body.css, this.customCss(), total === undefined ? ctx : { ...ctx, total });
		};
		const front = frontOf(parts, o, cover);
		let bytes: ArrayBuffer;
		const long = o.longPage ? await this.printLongPage(parts, o, title, cover, ctx, stop) : null;
		if (o.longPage) hooks.onLongPage?.(long !== null);
		if (long) {
			bytes = long.bytes;
			problems = long.problems;
		} else if (!needsSecondPass(o, front)) {
			bytes = await printHtmlToPdf(page({}), printOptions(o));
			onPage?.(() => page({}));
		} else {
			const ids = parts.flatMap((p) => p.headings.map((h) => h.id));
			const fixedTotal = usesTotal(o) && skipsPages(o, front);
			let found = await readPrintedPages(await printHtmlToPdf(page({ anchor: true }), printOptions(o)), ids, BODY_ANCHOR);
			for (let pass = 2; ; pass++) {
				stop();
				const numbering = numberingFrom(o, front, found);
				const total = fixedTotal ? numbering.total : undefined;
				bytes = await printHtmlToPdf(page({ anchor: true, numbering }, total), printOptions(o));
				const again = pass >= 3 ? found : await readPrintedPages(bytes, ids, BODY_ANCHOR);
				if (pass >= 3 || sameHeadingPages(found, again)) {
					onPage?.(() => page({ anchor: true, numbering }, total));
					break;
				}
				found = again;
			}
		}
		if (problems) hooks.onCaptionProblems?.(problems);
		const printed = new Uint8Array(bytes);
		let out: Uint8Array = printed;
		if (info.details) out = withDocumentDetails(out, info.details);
		// After the details: the fields' update follows every earlier one, so it can find the newest objects.
		const marks = parts.flatMap((p) => p.fields ?? []);
		if (o.formFields && marks.length > 0) out = withFormFields(out, formFieldSpecs(marks), dateFormatFor(info.lang)).bytes;
		// Last: these write the whole file again, which the updates above can't follow.
		if (info.appendices && info.appendices.length > 0) out = await withAppendices(out, info.appendices, o.outline);
		stop();
		if (!long) out = await withSheetLayout(out, o.sheetLayout);
		return out === printed ? bytes : (out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer);
	}

	/**
	 * The document on one long page, or null when it doesn't fit on the tallest
	 * page a PDF may have. Printed once on that page to find where the content
	 * ends, then on a page of that height.
	 */
	private async printLongPage(
		parts: RenderedPart[],
		o: ExportOptions,
		title: string,
		cover: TitlePageInfo | null,
		ctx: PrintContext,
		stop: () => void,
	): Promise<{ bytes: ArrayBuffer; problems?: CaptionProblems } | null> {
		const lo = longPageOptions(o);
		const body = assembleBody(parts, lo, cover);
		const html = anchorHtml(START_ANCHOR) + body.html + anchorHtml(END_ANCHOR);
		// The page's own size says which way it is turned.
		const options = { ...printOptions(lo), landscape: false };
		const printAt = (longPageMm: number): Promise<ArrayBuffer> => printHtmlToPdf(buildDocument(html, title, lo, body.css, this.customCss(), { ...ctx, longPageMm }), options);
		const measure = (bytes: ArrayBuffer): Promise<{ pages: number; height: number | null }> => readHeight(bytes, START_ANCHOR, END_ANCHOR);
		const found = await measure(await printAt(MAX_LONG_PAGE_MM));
		if (found.pages !== 1 || found.height === null) return null;
		for (const slack of LONG_PAGE_SLACK_MM) {
			stop();
			const bytes = await printAt(longPageHeight(found.height, effectiveMargins(lo), paperOf(lo).height, slack));
			if ((await measure(bytes)).pages === 1) return { bytes, ...(body.captionProblems ? { problems: body.captionProblems } : {}) };
		}
		return null;
	}

	/**
	 * The PDFs the notes name in `pdf_appendix`, in order, each once. Throws
	 * with a clear message when one is missing, isn't a PDF, or they are too
	 * large together.
	 */
	private async appendicesOf(files: readonly TFile[]): Promise<Appendix[]> {
		const found: TFile[] = [];
		for (const file of files) {
			for (const link of appendixLinks(this.frontmatter(file)?.[NOTE_PROPS.appendix])) {
				const dest = this.app.metadataCache.getFirstLinkpathDest(link, file.path) ?? this.app.vault.getFileByPath(link);
				if (!dest) throw new Error(TEXT.errors.appendixMissing(link));
				if (dest.extension.toLowerCase() !== 'pdf') throw new Error(TEXT.errors.appendixType(dest.path));
				if (!found.some((f) => f.path === dest.path)) found.push(dest);
			}
		}
		if (found.reduce((sum, f) => sum + f.stat.size, 0) > MAX_APPENDIX_BYTES) throw new Error(TEXT.errors.appendixSize(formatBytes(MAX_APPENDIX_BYTES)));
		const out: Appendix[] = [];
		for (const f of found) out.push({ name: f.basename, bytes: await this.app.vault.readBinary(f) });
		return out;
	}

	/** A file from the vault, by its path or its name. */
	private vaultFile(path: string): TFile | null {
		return this.app.vault.getFileByPath(path) ?? this.app.metadataCache.getFirstLinkpathDest(path, '');
	}

	private async headerImage(path: string): Promise<HeaderImage> {
		const url = await this.imageUrl(path, { missing: TEXT.errors.headerImageMissing, type: TEXT.errors.headerImageType, size: TEXT.errors.headerImageSize });
		return { url, ratio: await imageRatio(url) };
	}

	/** The fonts the options name: installed ones by name, and files from the vault put in the page with their bold and italic. */
	private async fontsOf(o: ExportOptions): Promise<Pick<PrintContext, 'fonts' | 'fontCss'>> {
		const wanted: Record<FontRole, string> = { body: o.bodyFont, heading: o.headingFont, code: o.codeFont };
		const fonts: Partial<Record<FontRole, string>> = {};
		const css: string[] = [];
		for (const role of FONT_ROLES) {
			const font = wanted[role];
			if (!isFontFile(font)) {
				const names = fontNames(font);
				if (names !== '') fonts[role] = names;
				continue;
			}
			// The same file for two parts is put in the page once.
			const same = FONT_ROLES.find((r) => r !== role && fonts[r] !== undefined && wanted[r] === font);
			if (same) {
				fonts[role] = fonts[same]!;
				continue;
			}
			css.push(await this.fontFaces(role, font));
			fonts[role] = `"${fontFamily(role)}"`;
		}
		return { fonts, ...(css.length > 0 ? { fontCss: css.join('\n') } : {}) };
	}

	private async fontFaces(role: FontRole, path: string): Promise<string> {
		const file = this.vaultFile(path);
		if (!file) throw new Error(TEXT.errors.fontMissing(path));
		if (file.stat.size > MAX_FONT_BYTES) throw new Error(TEXT.errors.fontSize(file.path, formatBytes(MAX_FONT_BYTES)));
		const data = await this.app.vault.readBinary(file);
		const extension = file.extension.toLowerCase();
		const weights = variableWeights(data);
		const faces = [fontFaceCss(role, { weight: weights ?? '400', italic: false, extension, base64: arrayBufferToBase64(data) })];
		const have = new Set<string>();
		for (const s of fontSiblings(file.path)) {
			const key = `${s.weight}${String(s.italic)}`;
			if (have.has(key) || (weights && !s.italic)) continue;
			const sibling = this.app.vault.getFileByPath(s.path);
			if (!sibling || sibling.stat.size > MAX_FONT_BYTES) continue;
			have.add(key);
			faces.push(fontFaceCss(role, { weight: s.weight, italic: s.italic, extension, base64: arrayBufferToBase64(await this.app.vault.readBinary(sibling)) }));
		}
		return faces.join('\n');
	}

	/** Obsidian's snippets folder. */
	private snippetsFolder(): string {
		return normalizePath(`${this.app.vault.configDir}/snippets`);
	}

	/** The CSS snippets in the vault, by file name without `.css`, turned on in Obsidian or not. */
	async snippetNames(): Promise<string[]> {
		const folder = this.snippetsFolder();
		if (!(await this.app.vault.adapter.exists(folder))) return [];
		const { files } = await this.app.vault.adapter.list(folder);
		return files.filter((f) => f.endsWith('.css')).map((f) => snippetName(f.slice(f.lastIndexOf('/') + 1))).filter((n) => n !== '');
	}

	private async snippetCss(names: readonly string[]): Promise<string> {
		const parts: string[] = [];
		for (const name of names) {
			const path = `${this.snippetsFolder()}/${name}.css`;
			if (!(await this.app.vault.adapter.exists(path))) throw new Error(TEXT.errors.snippetMissing(name));
			parts.push(await this.app.vault.adapter.read(path));
		}
		const css = parts.join('\n');
		if (css.length > MAX_SNIPPET_CSS) throw new Error(TEXT.errors.snippetsTooLarge);
		return css;
	}

	/** An image from the vault as a data: URL. A path or a file name both work. `errors` says what is wrong with it. */
	private async imageUrl(path: string, errors: Record<'missing' | 'type' | 'size', (path: string) => string>): Promise<string> {
		const file = this.vaultFile(path);
		if (!file) throw new Error(errors.missing(path));
		const type = IMAGE_TYPES[file.extension.toLowerCase()];
		if (!type) throw new Error(errors.type(file.path));
		if (file.stat.size > MAX_WATERMARK_IMAGE_BYTES) throw new Error(errors.size(file.path));
		return `data:${type};base64,${arrayBufferToBase64(await this.app.vault.readBinary(file))}`;
	}

	/**
	 * Opens the system's print window for a page that `build` made (see
	 * `BuildRun.onPage`). Local: nothing is saved or uploaded. Resolves to false
	 * when the print window was cancelled.
	 */
	async sendToPrinter(page: () => string, o: ExportOptions): Promise<boolean> {
		return printHtmlToPrinter(page(), printerOptions(o));
	}

	private frontmatter(file: TFile): Record<string, unknown> | undefined {
		return this.app.metadataCache.getFileCache(file)?.frontmatter;
	}

	/**
	 * Embedded notes are read and rendered by Obsidian, so their Markdown can't
	 * be cleaned like the exported note's. An embed whose note (or a note it
	 * embeds in turn) would load from the web is left out, with a note saying so.
	 */
	private async embedsThatLoadFromWeb(file: TFile, targets?: Array<{ original: string; file: TFile }>, allow: { images?: boolean } = {}): Promise<Array<{ original: string; name: string }>> {
		const verdicts = new Map<string, boolean>();
		const loadsFromWeb = async (note: TFile, depth: number): Promise<boolean> => {
			const known = verdicts.get(note.path);
			if (known !== undefined) return known;
			verdicts.set(note.path, false); // a note that embeds itself isn't a reason on its own
			let result = hasWebResources(await this.app.vault.cachedRead(note), allow);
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
		for (const target of targets ?? this.embeddedNotes(file)) {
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
