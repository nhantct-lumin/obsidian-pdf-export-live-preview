import { type App, type DropdownComponent, Modal, Notice, Setting, type TFile, loadPdfJs } from 'obsidian';
import { describeError } from '../cloud/errors';
import type { PdfExporter } from '../export/pdfExporter';
import {
	ALIGNMENTS,
	ALIGNMENT_LABELS,
	type Alignment,
	DEFAULT_EXPORT_OPTIONS,
	type ExportOptions,
	type ExportStyle,
	MARGIN_PRESETS,
	MARGIN_SIDES,
	MAX_FONT_SIZE,
	MAX_MARGIN_MM,
	MAX_WATERMARK_LENGTH,
	MIN_FONT_SIZE,
	type MarginSide,
	PAGE_SIZES,
	type PageSize,
	STYLE_LABELS,
	marginPreset,
	parseMarginInput,
	sanitizeExportOptions,
} from '../shared/exportOptions';
import { type ExportPreset, MAX_PRESETS, MAX_PRESET_NAME_LENGTH, cleanPresetName, findPreset, matchingPreset, savePreset } from '../shared/exportPresets';
import { MAX_EXPORT_NAME_LENGTH, exportFileName } from '../shared/paths';
import { type PageBox, pagesToDraw, scrollAnchor, scrollTopFor } from '../shared/previewScroll';
import { TextPromptModal } from './textPromptModal';

/** Where the export window reads and writes the saved presets. */
export interface PresetAccess {
	list: () => ExportPreset[];
	set: (list: ExportPreset[]) => void;
}

/** What the export window needs to know besides the options. */
export interface ExportContext {
	/** The export folder from settings. Empty saves next to the note. */
	exportFolder?: string;
	presets?: PresetAccess;
	/** The note's own `pdf_` properties that set the starting options. With any, changes aren't remembered. */
	noteProperties?: string[];
}

/**
 * Export to PDF: options on the left, a live preview of the real PDF pages on
 * the right. The preview is the same PDF that gets saved, rendered with the
 * pdf.js that ships with Obsidian.
 */

const MARGIN_LABELS: Record<string, string> = { normal: 'Normal', narrow: 'Narrow', wide: 'Wide', custom: 'Custom' };
const MARGIN_SIDE_LABELS: Record<MarginSide, string> = { top: 'Top', right: 'Right', bottom: 'Bottom', left: 'Left' };

/** The option tabs, in order. The watermark is on the Page tab (asked for 2026-12-04). */
type TabId = 'page' | 'text' | 'doc' | 'marks';
const TABS: ReadonlyArray<readonly [TabId, string]> = [
	['page', 'Page'],
	['text', 'Text'],
	['doc', 'Document'],
	['marks', 'Header and footer'],
];

const PREVIEW_DELAY_MS = 400;
const PREVIEW_WIDTH_PX = 460;

interface PdfJsPage {
	getViewport(o: { scale: number }): PdfJsViewport;
	render(o: { canvasContext: CanvasRenderingContext2D; viewport: unknown; transform?: number[] }): { promise: Promise<void> };
}
interface PdfJsViewport {
	width: number;
	height: number;
}
interface PreviewPage {
	page: PdfJsPage;
	viewport: PdfJsViewport;
	canvas: HTMLCanvasElement;
	drawn: boolean;
}
interface PdfJsDoc {
	numPages: number;
	getPage(n: number): Promise<PdfJsPage>;
	destroy(): Promise<void>;
}
interface PdfJs {
	getDocument(src: { data: Uint8Array }): { promise: Promise<PdfJsDoc> };
}

export class ExportPdfModal extends Modal {
	private opts: ExportOptions;
	private previewEl!: HTMLElement;
	private statusEl!: HTMLElement;
	private exportBtn: HTMLButtonElement | null = null;
	private timer: number | null = null;
	private token = 0;
	private built: { key: string; bytes: ArrayBuffer } | null = null;
	private busy = false;
	// Not `doc`: Obsidian's Modal has a read-only `doc` getter, and assigning to
	// it threw in the constructor, so the window never opened.
	private pdfDoc: PdfJsDoc | null = null;
	private previewPages: PreviewPage[] = [];
	private drawQueue: Promise<void> = Promise.resolve();
	private scrollFrame: number | null = null;
	private optionsTab: TabId = 'page';
	/** The file name as typed. Belongs to this export only; it isn't remembered. */
	private fileName: string;
	private controlsEl!: HTMLElement;
	private presetDropdown: DropdownComponent | null = null;
	private readonly exportFolder: string;
	private readonly presets: PresetAccess;
	private readonly noteProperties: string[];

	constructor(
		app: App,
		private readonly file: TFile,
		private readonly exporter: PdfExporter,
		initial: ExportOptions,
		private readonly remember: (o: ExportOptions) => void,
		private readonly onSaved: (path: string) => void,
		ctx: ExportContext = {},
	) {
		super(app);
		this.exportFolder = ctx.exportFolder ?? '';
		this.presets = ctx.presets ?? { list: () => [], set: () => undefined };
		this.noteProperties = ctx.noteProperties ?? [];
		this.fileName = file.basename;
		this.opts = sanitizeExportOptions(initial);
	}

	onOpen(): void {
		this.modalEl.addClass('lumin-export-modal');
		this.setTitle(`Export "${this.file.basename}" to PDF`);
		const { contentEl } = this;
		const layout = contentEl.createDiv({ cls: 'lumin-export-layout' });
		const controls = layout.createDiv({ cls: 'lumin-export-controls' });
		const right = layout.createDiv({ cls: 'lumin-export-preview-pane' });
		this.statusEl = right.createDiv({ cls: 'lumin-export-status' });
		this.previewEl = right.createDiv({ cls: 'lumin-export-preview' });
		this.previewEl.addEventListener('scroll', () => {
			if (this.scrollFrame !== null) return;
			this.scrollFrame = window.requestAnimationFrame(() => {
				this.scrollFrame = null;
				this.drawVisible();
			});
		});

		this.controlsEl = controls;
		this.renderLeft();

		new Setting(contentEl)
			.setClass('lumin-export-actions')
			.addButton((b) => b.setButtonText('Cancel').onClick(() => this.close()))
			.addButton((b) => {
				this.exportBtn = b.buttonEl;
				b.setButtonText('Export').setCta().onClick(() => void this.export());
			});

		this.schedulePreview(0);
	}

	onClose(): void {
		this.token++;
		if (this.timer !== null) window.clearTimeout(this.timer);
		if (this.scrollFrame !== null) window.cancelAnimationFrame(this.scrollFrame);
		this.previewPages = [];
		void this.pdfDoc?.destroy();
		this.pdfDoc = null;
		this.contentEl.empty();
	}

	private change(patch: Partial<ExportOptions>): void {
		this.opts = sanitizeExportOptions({ ...this.opts, ...patch });
		this.keep();
		this.presetDropdown?.setValue(matchingPreset(this.presets.list(), this.opts) ?? '');
		this.schedulePreview(PREVIEW_DELAY_MS);
	}

	/** Saves the options as the next export's defaults, unless they came from this note's own properties. */
	private keep(): void {
		if (this.noteProperties.length === 0) this.remember(this.opts);
	}

	/** The left side: preset, option tabs, file name. Built again when a preset replaces every option. */
	private renderLeft(): void {
		this.controlsEl.empty();
		this.renderPresets(this.controlsEl);
		this.renderControls(this.controlsEl);
		this.renderFileName(this.controlsEl);
	}

	/**
	 * Above the tabs: pick a saved preset, or save the current options as one.
	 * The list shows the preset the options match, and "No preset" once they differ.
	 */
	private renderPresets(container: HTMLElement): void {
		const list = this.presets.list();
		new Setting(container)
			.setClass('lumin-export-preset')
			.setName('Preset')
			.addDropdown((d) => {
				this.presetDropdown = d;
				d.addOption('', list.length === 0 ? 'No presets yet' : 'No preset');
				for (const p of list) d.addOption(p.name, p.name);
				d.setValue(matchingPreset(list, this.opts) ?? '').onChange((name) => {
					const preset = findPreset(this.presets.list(), name);
					if (!preset) {
						d.setValue(matchingPreset(this.presets.list(), this.opts) ?? '');
						return;
					}
					this.opts = sanitizeExportOptions(preset.options);
					this.keep();
					this.renderLeft();
					this.schedulePreview(0);
				});
			})
			.addExtraButton((b) =>
				b
					.setIcon('save')
					.setTooltip('Save these options as a preset')
					.onClick(() => void this.savePreset()),
			);
		if (this.noteProperties.length > 0) {
			container.createDiv({
				cls: 'lumin-export-note-props',
				text: `Starting from this note's properties: ${this.noteProperties.join(', ')}. Changes you make here aren't remembered.`,
			});
		}
	}

	private async savePreset(): Promise<void> {
		const typed = await TextPromptModal.ask(this.app, {
			title: 'Save preset',
			label: 'Name',
			desc: 'A preset with the same name is replaced. Manage presets in the plugin settings.',
			value: matchingPreset(this.presets.list(), this.opts) ?? '',
			maxLength: MAX_PRESET_NAME_LENGTH,
			confirmText: 'Save',
		});
		if (typed === null) return;
		const name = cleanPresetName(typed);
		if (name === '') {
			new Notice('The preset needs a name.');
			return;
		}
		const next = savePreset(this.presets.list(), name, this.opts);
		if (!next) {
			new Notice(`You can keep up to ${MAX_PRESETS} presets. Delete one in the plugin settings first.`);
			return;
		}
		this.presets.set(next);
		this.renderLeft();
		new Notice(`Preset "${name}" saved.`);
	}

	/**
	 * A tab bar and one panel per tab. Every panel is built once and only shown
	 * or hidden, so switching tabs keeps what was typed and doesn't re-render
	 * the preview. Returns the panels by tab id.
	 */
	private renderTabs(container: HTMLElement): Record<TabId, HTMLElement> {
		const bar = container.createDiv({ cls: 'lumin-tabs lumin-export-tabs', attr: { role: 'tablist', 'aria-label': 'Export options' } });
		const buttons = {} as Record<TabId, HTMLButtonElement>;
		const panels = {} as Record<TabId, HTMLElement>;
		const select = (id: TabId, focus = false): void => {
			this.optionsTab = id;
			for (const [key] of TABS) {
				const on = key === id;
				buttons[key].toggleClass('is-active', on);
				buttons[key].setAttr('aria-selected', String(on));
				buttons[key].tabIndex = on ? 0 : -1;
				panels[key].toggle(on);
			}
			if (focus) buttons[id].focus();
		};
		TABS.forEach(([id, label], i) => {
			const b = bar.createEl('button', { cls: 'lumin-tab', text: label, attr: { role: 'tab', id: `lumin-export-tab-${id}`, 'aria-controls': `lumin-export-panel-${id}` } });
			b.addEventListener('click', () => select(id));
			b.addEventListener('keydown', (e) => {
				const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
				if (!step) return;
				e.preventDefault();
				select(TABS[(i + step + TABS.length) % TABS.length]![0], true);
			});
			buttons[id] = b;
			panels[id] = container.createDiv({ cls: 'lumin-export-tabpanel', attr: { role: 'tabpanel', id: `lumin-export-panel-${id}`, 'aria-labelledby': `lumin-export-tab-${id}` } });
		});
		select(this.optionsTab);
		return panels;
	}

	/** Below the tabs, always in view: the name the PDF is saved under, and where. */
	private renderFileName(container: HTMLElement): void {
		const folder = this.exporter.folderFor(this.file, this.exportFolder);
		const where = folder === '' ? 'the vault root' : folder;
		const row = new Setting(container)
			.setClass('lumin-export-filename')
			.setName('File name')
			.setDesc(`Saved in ${where}. A file with the same name is never replaced: a number is added.`);
		row.addText((t) => {
			t.inputEl.maxLength = MAX_EXPORT_NAME_LENGTH;
			t.inputEl.setAttr('aria-label', 'File name, without .pdf');
			t.setPlaceholder(this.file.basename)
				.setValue(this.fileName)
				.onChange((v) => {
					this.fileName = v;
				});
			// On leaving the field, show the name that will be used.
			t.inputEl.addEventListener('blur', () => {
				this.fileName = exportFileName(this.fileName, this.file.basename);
				t.setValue(this.fileName);
			});
		});
		row.controlEl.createSpan({ cls: 'lumin-export-filename-ext', text: '.pdf' });
	}

	private renderControls(container: HTMLElement): void {
		const o = this.opts;
		const panels = this.renderTabs(container);
		let el = panels.page;
		new Setting(el).setName('Paper size').addDropdown((d) => {
			for (const s of PAGE_SIZES) d.addOption(s, s);
			d.setValue(o.pageSize).onChange((v) => this.change({ pageSize: v as PageSize }));
		});
		new Setting(el).setName('Orientation').addDropdown((d) =>
			d
				.addOptions({ portrait: 'Portrait', landscape: 'Landscape' })
				.setValue(o.landscape ? 'landscape' : 'portrait')
				.onChange((v) => this.change({ landscape: v === 'landscape' })),
		);
		// Custom keeps the margins as they are and shows four fields to change them.
		// The fields aren't rewritten while typing; a preset fills them in again.
		const fields = {} as Record<MarginSide, HTMLInputElement>;
		let custom: Setting | null = null;
		new Setting(el).setName('Margins').addDropdown((d) => {
			const current = marginPreset(o.margins);
			for (const [k, label] of Object.entries(MARGIN_LABELS)) d.addOption(k, label);
			d.setValue(current).onChange((v) => {
				const m = MARGIN_PRESETS[v];
				if (m) {
					this.change({ margins: { ...m } });
					for (const side of MARGIN_SIDES) fields[side].value = String(m[side]);
				}
				custom?.settingEl.toggle(v === 'custom');
			});
		});
		custom = new Setting(el).setName('Custom margins').setDesc(`In millimetres, 0 to ${MAX_MARGIN_MM}.`);
		custom.settingEl.addClass('lumin-export-margins');
		for (const side of MARGIN_SIDES) {
			const label = custom.controlEl.createEl('label', { cls: 'lumin-export-margin' });
			label.createSpan({ text: MARGIN_SIDE_LABELS[side] });
			const input = label.createEl('input', { type: 'number', attr: { min: '0', max: String(MAX_MARGIN_MM), step: '1', inputmode: 'decimal' } });
			input.value = String(o.margins[side]);
			input.addEventListener('input', () => {
				const value = parseMarginInput(input.value);
				if (value !== null) this.change({ margins: { ...this.opts.margins, [side]: value } });
			});
			// On leaving the field, show the value actually used (clamped, or the old one if it was left empty).
			input.addEventListener('blur', () => (input.value = String(this.opts.margins[side])));
			fields[side] = input;
		}
		custom.settingEl.toggle(marginPreset(o.margins) === 'custom');
		new Setting(el)
			.setName('Watermark')
			.setDesc('Text printed large and faint across every page, such as "Draft".')
			.addText((t) => {
				t.inputEl.maxLength = MAX_WATERMARK_LENGTH;
				t.setPlaceholder('None')
					.setValue(o.watermarkText)
					.onChange((v) => this.change({ watermarkText: v }));
			});

		el = panels.text;
		new Setting(el).setName('Style').addDropdown((d) =>
			d
				.addOptions(STYLE_LABELS)
				.setValue(o.style)
				.onChange((v) => this.change({ style: v as ExportStyle })),
		);
		new Setting(el).setName('Font size').addSlider((s) =>
			s
				.setLimits(MIN_FONT_SIZE, MAX_FONT_SIZE, 1)
				.setValue(o.fontSize)
				.onChange((v) => this.change({ fontSize: v })),
		);
		new Setting(el)
			.setName('Title from file name')
			.setDesc('Start with the note name as a heading.')
			.addToggle((t) => t.setValue(o.titleFromFileName).onChange((v) => this.change({ titleFromFileName: v })));
		new Setting(el)
			.setName('Hide properties')
			.setDesc('Leave out the frontmatter. When off, it is printed as a code block.')
			.addToggle((t) => t.setValue(o.hideFrontmatter).onChange((v) => this.change({ hideFrontmatter: v })));

		el = panels.doc;
		new Setting(el)
			.setName('Title page')
			.setDesc('A first page with the title, subtitle, author and date from the note\'s properties. It has no header or footer.')
			.addToggle((t) => t.setValue(o.titlePage).onChange((v) => this.change({ titlePage: v })));
		let depth: Setting | null = null;
		new Setting(el)
			.setName('Table of contents')
			.setDesc('A page of links to the headings, after the title page.')
			.addToggle((t) =>
				t.setValue(o.toc).onChange((v) => {
					this.change({ toc: v });
					depth?.settingEl.toggle(v);
				}),
			);
		depth = new Setting(el).setName('Contents depth').addDropdown((d) => {
			for (let i = 1; i <= 6; i++) d.addOption(String(i), i === 1 ? 'Level 1 headings' : `Levels 1 to ${i}`);
			d.setValue(String(o.tocDepth)).onChange((v) => this.change({ tocDepth: Number(v) }));
		});
		depth.settingEl.toggle(o.toc);
		new Setting(el)
			.setName('New page before each H1')
			.setDesc('Type /// on its own line for a page break, or /// landscape and /// portrait to turn the pages that follow.')
			.addToggle((t) => t.setValue(o.breakBeforeH1).onChange((v) => this.change({ breakBeforeH1: v })));
		new Setting(el)
			.setName('Bookmarks')
			.setDesc('Add a PDF outline from the headings.')
			.addToggle((t) => t.setValue(o.outline).onChange((v) => this.change({ outline: v })));

		el = panels.marks;
		const position = (name: string, key: 'headerAlign' | 'footerAlign' | 'pageNumberAlign'): void => {
			new Setting(el).setName(name).addDropdown((d) => {
				for (const a of ALIGNMENTS) d.addOption(a, ALIGNMENT_LABELS[a]);
				d.setValue(o[key]).onChange((v) => this.change({ [key]: v as Alignment }));
			});
		};
		new Setting(el)
			.setName('Header')
			.setDesc('Header and footer can use {{file}}, {{date}}, {{current}} and {{total}}.')
			.addText((t) =>
				t
					.setPlaceholder('None')
					.setValue(o.headerText)
					.onChange((v) => this.change({ headerText: v })),
			);
		position('Header position', 'headerAlign');
		new Setting(el).setName('Footer').addText((t) =>
			t
				.setPlaceholder('None')
				.setValue(o.footerText)
				.onChange((v) => this.change({ footerText: v })),
		);
		position('Footer position', 'footerAlign');
		const fmt = new Setting(el)
			.setName('Page numbers')
			.setDesc('Use {{current}} and {{total}}; {{file}} and {{date}} work too.')
			.addText((t) =>
				t
					.setPlaceholder(DEFAULT_EXPORT_OPTIONS.pageNumberFormat)
					.setValue(o.pageNumberFormat)
					.onChange((v) => this.change({ pageNumberFormat: v })),
			)
			.addToggle((t) => t.setValue(o.pageNumbers).onChange((v) => this.change({ pageNumbers: v })));
		fmt.controlEl.addClass('lumin-export-pagenum');
		position('Page number position', 'pageNumberAlign');
	}

	private schedulePreview(delay: number): void {
		if (this.timer !== null) window.clearTimeout(this.timer);
		this.timer = window.setTimeout(() => {
			this.timer = null;
			void this.preview();
		}, delay);
	}

	private async bytesFor(o: ExportOptions): Promise<ArrayBuffer> {
		const key = JSON.stringify(o);
		if (this.built?.key === key) return this.built.bytes;
		const bytes = await this.exporter.build(this.file, o);
		this.built = { key, bytes };
		return bytes;
	}

	/**
	 * Builds the PDF and shows its pages. Every page gets a blank canvas of the
	 * right size at once, but only the pages in view (and one either side) are
	 * drawn; the rest are drawn as they scroll into view. The old pages stay
	 * until the page the reader was looking at is drawn again, and the view
	 * returns to the same place in it.
	 */
	private async preview(): Promise<void> {
		const token = ++this.token;
		const o = this.opts;
		this.statusEl.setText('Rendering preview…');
		this.previewEl.addClass('is-stale');
		try {
			const bytes = await this.bytesFor(o);
			if (token !== this.token) return;
			const pdfjs = (await loadPdfJs()) as PdfJs;
			const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes.slice(0)) }).promise;
			if (token !== this.token) {
				await doc.destroy();
				return;
			}
			const pages: PreviewPage[] = [];
			for (let n = 1; n <= doc.numPages; n++) {
				const page = await doc.getPage(n);
				const base = page.getViewport({ scale: 1 });
				const viewport = page.getViewport({ scale: PREVIEW_WIDTH_PX / base.width });
				const canvas = createEl('canvas', { cls: 'lumin-export-page' });
				canvas.width = Math.floor(viewport.width * this.ratio());
				canvas.height = Math.floor(viewport.height * this.ratio());
				canvas.style.setProperty('--lumin-page-w', `${Math.floor(viewport.width)}px`);
				pages.push({ page, viewport, canvas, drawn: false });
			}
			if (token !== this.token) {
				await doc.destroy();
				return;
			}

			// Draw the page the reader is on (and the next) before swapping, so the view doesn't flash blank.
			const anchor = scrollAnchor(this.pageBoxes(), this.previewEl.scrollTop);
			const first = Math.min(anchor.index, pages.length - 1);
			for (const i of [first, first + 1]) if (pages[i]) await this.draw(pages[i]);
			if (token !== this.token) {
				await doc.destroy();
				return;
			}

			const old = this.pdfDoc;
			this.pdfDoc = doc;
			this.previewPages = pages;
			this.previewEl.empty();
			for (const p of pages) this.previewEl.appendChild(p.canvas);
			this.previewEl.scrollTop = scrollTopFor(this.pageBoxes(), anchor);
			if (old) void old.destroy();
			this.statusEl.setText(`${doc.numPages} page${doc.numPages === 1 ? '' : 's'} · ${o.pageSize} ${o.landscape ? 'landscape' : 'portrait'}`);
			this.drawVisible();
		} catch (e) {
			if (token !== this.token) return;
			this.statusEl.setText(`Preview failed: ${describeError(e)}`);
		} finally {
			if (token === this.token) this.previewEl.removeClass('is-stale');
		}
	}

	private ratio(): number {
		return window.devicePixelRatio || 1;
	}

	/** Each page's place in the scrolling preview. */
	private pageBoxes(): PageBox[] {
		const origin = this.previewEl.getBoundingClientRect().top - this.previewEl.scrollTop;
		return this.previewPages.map((p) => {
			const r = p.canvas.getBoundingClientRect();
			return { top: r.top - origin, height: r.height };
		});
	}

	/** Queues the pages in view that aren't drawn yet. Pages are drawn one at a time. */
	private drawVisible(): void {
		const pages = this.previewPages;
		const wanted = pagesToDraw(this.pageBoxes(), this.previewEl.scrollTop, this.previewEl.clientHeight).map((i) => pages[i]!);
		for (const p of wanted) {
			if (p.drawn) continue;
			this.drawQueue = this.drawQueue.then(() => (this.previewPages === pages ? this.draw(p) : undefined));
		}
	}

	private async draw(p: PreviewPage): Promise<void> {
		if (p.drawn) return;
		p.drawn = true;
		const ctx = p.canvas.getContext('2d');
		if (!ctx) return;
		const ratio = this.ratio();
		try {
			await p.page.render({ canvasContext: ctx, viewport: p.viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] }).promise;
		} catch {
			// The document was replaced or closed while this page was drawing.
			p.drawn = false;
		}
	}

	private async export(): Promise<void> {
		if (this.busy) return;
		this.busy = true;
		this.exportBtn?.setAttr('disabled', 'true');
		try {
			const bytes = await this.bytesFor(this.opts);
			const path = await this.exporter.save(this.file, bytes, { folder: this.exportFolder, name: this.fileName });
			this.close();
			this.onSaved(path);
		} catch (e) {
			this.statusEl.setText(`Export failed: ${describeError(e)}`);
		} finally {
			this.busy = false;
			this.exportBtn?.removeAttribute('disabled');
		}
	}
}
