import { type App, type DropdownComponent, Modal, Notice, Setting, type TFile, loadPdfJs, setIcon } from 'obsidian';
import { describeError } from '../cloud/errors';
import { type ExportStage, ExportStoppedError, type PdfExporter, RenderCache } from '../export/pdfExporter';
import {
	type Alignment,
	ALIGNMENT_LABELS,
	ALIGNMENTS,
	CODE_WRAP_LABELS,
	CODE_WRAPS,
	type CodeWrap,
	DEFAULT_EXPORT_OPTIONS,
	type ExportOptions,
	type ExportStyle,
	MARGIN_PRESETS,
	MARGIN_SIDES,
	marginPreset,
	type MarginSide,
	MAX_FONT_SIZE,
	MAX_MARGIN_MM,
	MAX_WATERMARK_IMAGE_PATH,
	MAX_WATERMARK_LENGTH,
	MAX_WATERMARK_OPACITY,
	MIN_FONT_SIZE,
	MIN_WATERMARK_OPACITY,
	PAGE_NUMBER_START_LABELS,
	PAGE_NUMBER_STARTS,
	PAGE_SIZES,
	type PageNumberStart,
	type PageSize,
	parseMarginInput,
	sanitizeExportOptions,
	STYLE_LABELS,
} from '../shared/exportOptions';
import { type ExportPreset, MAX_PRESETS, MAX_PRESET_NAME_LENGTH, cleanPresetName, findPreset, matchingPreset, savePreset } from '../shared/exportPresets';
import { tabStep } from '../shared/accessibility';
import { sizeNotes } from '../shared/imageBudget';
import { IMAGE_QUALITIES, IMAGE_QUALITY_LABELS, type ImageQuality } from '../shared/imageQuality';
import { SHEET_LAYOUTS, SHEET_LAYOUT_LABELS, type SheetLayout } from '../shared/sheetLayout';
import type { PropertiesStyle } from '../shared/noteProperties';
import { HEADER_IMAGE_PAGES, type HeaderImagePages } from '../shared/headerImage';
import { MAX_FONT_NAME, TEXT_ALIGNS, type TextAlign, snippetChoices } from '../shared/look';
import { type CaptionProblems, captionNotes } from '../shared/longDocuments';
import { MAX_EXPORT_NAME_LENGTH, exportFileName } from '../shared/paths';
import { type PageBox, pagesToDraw, scrollAnchor, scrollTopFor } from '../shared/previewScroll';
import { DEFAULT_ZOOM, type Size, ZOOM_STEPS, type Zoom, canvasRatio, pageIndex, parseZoom, stepZoom, zoomPercent, zoomScale } from '../shared/previewZoom';
import { TEXT } from '../shared/text';
import { focusSoon } from './keys';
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
	/** Export only this Markdown, selected in the editor, instead of the whole note. */
	selection?: string;
}

/**
 * Export to PDF: options on the left, a live preview of the real PDF pages on
 * the right. The preview is the same PDF that gets saved, rendered with the
 * pdf.js that ships with Obsidian.
 */

const MARGIN_LABELS: Record<string, string> = TEXT.labels.margins;
const MARGIN_SIDE_LABELS: Record<MarginSide, string> = TEXT.labels.marginSide;

/** The option tabs, in order. The watermark is on the Page tab (asked for 2026-12-04). */
type TabId = 'page' | 'text' | 'doc' | 'marks';
const TABS: ReadonlyArray<readonly [TabId, string]> = [
	['page', TEXT.exportWindow.tab.page],
	['text', TEXT.exportWindow.tab.text],
	['doc', TEXT.exportWindow.tab.doc],
	['marks', TEXT.exportWindow.tab.marks],
];

/** The choices offered; a note's property can set any number between the limits. */
const LINE_HEIGHTS = [1, 1.15, 1.35, 1.5, 1.75, 2];
const PARAGRAPH_GAPS = [0, 0.25, 0.5, 0.75, 1, 1.5, 2];
const PARAGRAPH_INDENTS = [0, 1, 1.5, 2, 3];

const PREVIEW_DELAY_MS = 400;
/** How long the preview waits after the window is resized before fitting the pages again. */
const RESIZE_DELAY_MS = 150;

const ZOOM_LABELS: Record<string, string> = { 'fit-width': TEXT.exportOptions.fitWidth, 'fit-page': TEXT.exportOptions.fitPage };
const STAGE_TEXT: Record<ExportStage, string> = TEXT.exportWindow.stage;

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
	/** The page's size in PDF points. */
	size: Size;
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

/** One build of the PDF, for one set of options. `page` makes again the page it was printed from. */
interface BuildEntry {
	key: string;
	bytes: Promise<ArrayBuffer>;
	page?: () => string;
}

export class ExportPdfModal extends Modal {
	private opts: ExportOptions;
	private previewEl!: HTMLElement;
	private statusEl!: HTMLElement;
	private exportBtn: HTMLButtonElement | null = null;
	private printBtn: HTMLButtonElement | null = null;
	private timer: number | null = null;
	private token = 0;
	/** The PDF for the options last asked for, finished or still being made. Shared by the preview and Export. */
	private building: BuildEntry | null = null;
	/** The rendered note, kept while the window is open. */
	private readonly renders = new RenderCache();
	/** False when the note was still changing (another plugin's block loading) when the wait ran out. */
	private settled = true;
	/** Images the last build left out because they were too large. */
	private imagesLeftOut = 0;
	/** PDFs from the vault the last build added after the note's pages. */
	private appendices = 0;
	/** Caption references that found nothing, and labels used twice, in the last preview. */
	private captionProblems: CaptionProblems = { missing: [], duplicate: [] };
	private closed = false;
	private busy = false;
	// Not `doc`: Obsidian's Modal has a read-only `doc` getter, and assigning to
	// it threw in the constructor, so the window never opened.
	private pdfDoc: PdfJsDoc | null = null;
	private previewPages: PreviewPage[] = [];
	private drawQueue: Promise<void> = Promise.resolve();
	private scrollFrame: number | null = null;
	private optionsTab: TabId = 'page';
	private zoom: Zoom = DEFAULT_ZOOM;
	private zoomSelect!: HTMLSelectElement;
	private pageInput!: HTMLInputElement;
	private pageTotalEl!: HTMLElement;
	private resizeTimer: number | null = null;
	private resizeObserver: ResizeObserver | null = null;
	private lastViewWidth = 0;
	/** The file name as typed. Belongs to this export only; it isn't remembered. */
	private fileName: string;
	private controlsEl!: HTMLElement;
	/** Whether the last build with **One long page** fitted on it. */
	private longPageFits = true;
	private presetDropdown: DropdownComponent | null = null;
	private readonly exportFolder: string;
	private readonly presets: PresetAccess;
	private readonly noteProperties: string[];
	private readonly selectedText: string | null;
	/** The name a PDF is saved under when the field is left empty. */
	private readonly defaultName: string;

	constructor(
		app: App,
		private readonly file: TFile,
		private readonly exporter: PdfExporter,
		initial: ExportOptions,
		private readonly remember: (o: ExportOptions) => void,
		/** After saving: the PDF's path, the options and the file name used. */
		private readonly onSaved: (path: string, used: { options: ExportOptions; name: string; selection: boolean }) => void,
		ctx: ExportContext = {},
	) {
		super(app);
		this.exportFolder = ctx.exportFolder ?? '';
		this.presets = ctx.presets ?? { list: () => [], set: () => undefined };
		this.noteProperties = ctx.noteProperties ?? [];
		this.selectedText = ctx.selection ?? null;
		this.defaultName = this.selectedText === null ? file.basename : `${file.basename} (selection)`;
		this.fileName = this.defaultName;
		this.opts = sanitizeExportOptions(initial);
	}

	onOpen(): void {
		this.modalEl.addClass('lumin-export-modal');
		this.setTitle(this.selectedText === null ? TEXT.exportOptions.title(this.file.basename) : TEXT.exportOptions.titleSelection(this.file.basename));
		const { contentEl } = this;
		const layout = contentEl.createDiv({ cls: 'lumin-export-layout' });
		const controls = layout.createDiv({ cls: 'lumin-export-controls' });
		const right = layout.createDiv({ cls: 'lumin-export-preview-pane' });
		this.renderToolbar(right);
		// Focusable, so the pages can be scrolled with the keyboard.
		this.previewEl = right.createDiv({ cls: 'lumin-export-preview', attr: { role: 'region', 'aria-label': TEXT.exportWindow.preview, tabindex: '0' } });
		this.previewEl.addEventListener('scroll', () => {
			if (this.scrollFrame !== null) return;
			this.scrollFrame = window.requestAnimationFrame(() => {
				this.scrollFrame = null;
				this.drawVisible();
				this.showCurrentPage();
			});
		});
		// Fit width and fit page follow the window's size.
		this.resizeObserver = new ResizeObserver(() => this.onResize());
		this.resizeObserver.observe(this.previewEl);

		this.controlsEl = controls;
		this.renderLeft();

		new Setting(contentEl)
			.setClass('lumin-export-actions')
			.addButton((b) => b.setButtonText(TEXT.exportWindow.cancel).onClick(() => this.close()))
			.addButton((b) => {
				this.printBtn = b.buttonEl;
				b.setButtonText(TEXT.exportWindow.print).setTooltip(TEXT.exportWindow.printTip).onClick(() => void this.print());
			})
			.addButton((b) => {
				this.exportBtn = b.buttonEl;
				b.setButtonText(TEXT.exportWindow.export).setCta().onClick(() => void this.export());
			});

		this.schedulePreview(0);
		// The focus starts on the options tab in use, at the top of the options.
		focusSoon(this.controlsEl.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]'));
	}

	onClose(): void {
		this.closed = true;
		this.token++;
		this.resizeObserver?.disconnect();
		if (this.resizeTimer !== null) window.clearTimeout(this.resizeTimer);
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
			.setName(TEXT.exportOptions.preset)
			.addDropdown((d) => {
				this.presetDropdown = d;
				d.addOption('', list.length === 0 ? TEXT.exportOptions.noPresetsYet : TEXT.exportOptions.noPreset);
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
					.setTooltip(TEXT.exportOptions.savePresetTip)
					.onClick(() => void this.savePreset()),
			);
		if (this.noteProperties.length > 0) {
			container.createDiv({
				cls: 'lumin-export-note-props',
				text: TEXT.exportOptions.fromProperties(this.noteProperties.join(', ')),
			});
		}
	}

	private async savePreset(): Promise<void> {
		const typed = await TextPromptModal.ask(this.app, {
			title: TEXT.exportOptions.savePresetTitle,
			label: TEXT.exportOptions.savePresetLabel,
			desc: TEXT.exportOptions.savePresetDesc,
			value: matchingPreset(this.presets.list(), this.opts) ?? '',
			maxLength: MAX_PRESET_NAME_LENGTH,
			confirmText: TEXT.exportOptions.savePresetConfirm,
		});
		if (typed === null) return;
		const name = cleanPresetName(typed);
		if (name === '') {
			new Notice(TEXT.exportOptions.presetNeedsName);
			return;
		}
		const next = savePreset(this.presets.list(), name, this.opts);
		if (!next) {
			new Notice(TEXT.exportOptions.tooManyPresets(MAX_PRESETS));
			return;
		}
		this.presets.set(next);
		this.renderLeft();
		new Notice(TEXT.exportOptions.presetSaved(name));
	}

	/**
	 * A tab bar and one panel per tab. Every panel is built once and only shown
	 * or hidden, so switching tabs keeps what was typed and doesn't re-render
	 * the preview. Returns the panels by tab id.
	 */
	private renderTabs(container: HTMLElement): Record<TabId, HTMLElement> {
		const bar = container.createDiv({ cls: 'lumin-tabs lumin-export-tabs', attr: { role: 'tablist', 'aria-label': TEXT.exportWindow.tabs } });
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
				const next = tabStep(e.key, i, TABS.length);
				if (next === null) return;
				e.preventDefault();
				select(TABS[next]![0], true);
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
		const where = folder === '' ? TEXT.exportOptions.vaultRoot : folder;
		const row = new Setting(container)
			.setClass('lumin-export-filename')
			.setName(TEXT.exportOptions.fileName)
			.setDesc(TEXT.exportOptions.fileNameDesc(where));
		row.addText((t) => {
			t.inputEl.maxLength = MAX_EXPORT_NAME_LENGTH;
			t.inputEl.setAttr('aria-label', TEXT.exportOptions.fileNameLabel);
			t.setPlaceholder(this.defaultName)
				.setValue(this.fileName)
				.onChange((v) => {
					this.fileName = v;
				});
			// On leaving the field, show the name that will be used.
			t.inputEl.addEventListener('blur', () => {
				this.fileName = exportFileName(this.fileName, this.defaultName);
				t.setValue(this.fileName);
			});
		});
		row.controlEl.createSpan({ cls: 'lumin-export-filename-ext', text: '.pdf' });
	}

	private renderControls(container: HTMLElement): void {
		const o = this.opts;
		const panels = this.renderTabs(container);
		let el = panels.page;
		new Setting(el).setName(TEXT.exportOptions.paperSize).addDropdown((d) => {
			for (const s of PAGE_SIZES) d.addOption(s, s);
			d.setValue(o.pageSize).onChange((v) => this.change({ pageSize: v as PageSize }));
		});
		new Setting(el).setName(TEXT.exportOptions.orientation).addDropdown((d) =>
			d
				.addOptions({ portrait: TEXT.exportOptions.portrait, landscape: TEXT.exportOptions.landscape })
				.setValue(o.landscape ? 'landscape' : 'portrait')
				.onChange((v) => this.change({ landscape: v === 'landscape' })),
		);
		new Setting(el)
			.setName(TEXT.exportOptions.sheetLayout)
			.setDesc(TEXT.exportOptions.sheetLayoutDesc)
			.addDropdown((d) => {
				for (const l of SHEET_LAYOUTS) d.addOption(l, SHEET_LAYOUT_LABELS[l]);
				d.setValue(o.sheetLayout).onChange((v) => this.change({ sheetLayout: v as SheetLayout }));
			});
		new Setting(el)
			.setName(TEXT.exportOptions.longPage)
			.setDesc(TEXT.exportOptions.longPageDesc)
			.addToggle((t) => t.setValue(o.longPage).onChange((longPage) => this.change({ longPage })));
		// Custom keeps the margins as they are and shows four fields to change them.
		// The fields aren't rewritten while typing; a preset fills them in again.
		const fields = {} as Record<MarginSide, HTMLInputElement>;
		let custom: Setting | null = null;
		new Setting(el).setName(TEXT.exportOptions.margins).addDropdown((d) => {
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
		custom = new Setting(el).setName(TEXT.exportOptions.customMargins).setDesc(TEXT.exportOptions.customMarginsDesc(MAX_MARGIN_MM));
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
		// Colour, opacity and angle show once there is a watermark.
		const look: Setting[] = [];
		const showLook = (): void => {
			const on = this.opts.watermarkText.trim() !== '' || this.opts.watermarkImage !== '';
			for (const s of look) s.settingEl.toggle(on);
		};
		new Setting(el)
			.setName(TEXT.exportOptions.watermark)
			.setDesc(TEXT.exportOptions.watermarkDesc)
			.addText((t) => {
				t.inputEl.maxLength = MAX_WATERMARK_LENGTH;
				t.setPlaceholder(TEXT.exportOptions.none)
					.setValue(o.watermarkText)
					.onChange((v) => {
						this.change({ watermarkText: v });
						showLook();
					});
			});
		new Setting(el)
			.setName(TEXT.exportOptions.watermarkImage)
			.setDesc(TEXT.exportOptions.watermarkImageDesc)
			.addText((t) => {
				t.inputEl.maxLength = MAX_WATERMARK_IMAGE_PATH;
				t.setPlaceholder(TEXT.exportOptions.none).setValue(o.watermarkImage);
				// Used when the field is left, so a half-typed path isn't looked for.
				t.inputEl.addEventListener('change', () => {
					this.change({ watermarkImage: t.getValue() });
					t.setValue(this.opts.watermarkImage);
					showLook();
				});
			});
		look.push(
			new Setting(el).setName(TEXT.exportOptions.watermarkColour).addColorPicker((c) => c.setValue(o.watermarkColor).onChange((v) => this.change({ watermarkColor: v }))),
			new Setting(el)
				.setName(TEXT.exportOptions.watermarkOpacity)
				.setDesc(TEXT.exportOptions.watermarkOpacityDesc)
				.addSlider((s) =>
					s
						.setLimits(MIN_WATERMARK_OPACITY, MAX_WATERMARK_OPACITY, 1)
						.setValue(o.watermarkOpacity)
						.onChange((v) => this.change({ watermarkOpacity: v })),
				),
			new Setting(el)
				.setName(TEXT.exportOptions.watermarkAngle)
				.setDesc(TEXT.exportOptions.watermarkAngleDesc)
				.addSlider((s) =>
					s
						.setLimits(-90, 90, 5)
						.setValue(o.watermarkAngle)
						.onChange((v) => this.change({ watermarkAngle: v })),
				),
		);
		showLook();

		el = panels.text;
		new Setting(el).setName(TEXT.exportOptions.style).addDropdown((d) =>
			d
				.addOptions(STYLE_LABELS)
				.setValue(o.style)
				.onChange((v) => this.change({ style: v as ExportStyle })),
		);
		new Setting(el).setName(TEXT.exportOptions.fontSize).addSlider((s) =>
			s
				.setLimits(MIN_FONT_SIZE, MAX_FONT_SIZE, 1)
				.setValue(o.fontSize)
				.onChange((v) => this.change({ fontSize: v })),
		);
		const font = (name: string, desc: string, key: 'bodyFont' | 'headingFont' | 'codeFont'): void => {
			new Setting(el)
				.setName(name)
				.setDesc(desc)
				.addText((t) => {
					t.inputEl.maxLength = MAX_FONT_NAME;
					t.setPlaceholder(TEXT.exportOptions.fontOfStyle).setValue(o[key]);
					// Used when the field is left, so a half-typed path isn't looked for.
					t.inputEl.addEventListener('change', () => {
						this.change({ [key]: t.getValue() });
						t.setValue(this.opts[key]);
					});
				});
		};
		font(TEXT.exportOptions.bodyFont, TEXT.exportOptions.bodyFontDesc, 'bodyFont');
		font(TEXT.exportOptions.headingFont, '', 'headingFont');
		font(TEXT.exportOptions.codeFont, '', 'codeFont');

		new Setting(el).setName(TEXT.exportOptions.paragraphs).setHeading();
		new Setting(el).setName(TEXT.exportOptions.textAlign).addDropdown((d) => {
			for (const a of TEXT_ALIGNS) d.addOption(a, TEXT.labels.textAlign[a]);
			d.setValue(o.textAlign).onChange((v) => this.change({ textAlign: v as TextAlign }));
		});
		/** A number to pick from a list, with the current one added when it isn't in it. `''` is the style's own. */
		const numbers = (d: DropdownComponent, list: readonly number[], current: number | null, label: (n: number) => string): DropdownComponent => {
			const all = current === null || list.includes(current) ? list : [...list, current].sort((a, b) => a - b);
			for (const n of all) d.addOption(String(n), label(n));
			return d.setValue(current === null ? '' : String(current));
		};
		new Setting(el).setName(TEXT.exportOptions.lineHeight).addDropdown((d) => {
			d.addOption('', TEXT.exportOptions.ofStyle);
			numbers(d, LINE_HEIGHTS, o.lineHeight, String).onChange((v) => this.change({ lineHeight: v === '' ? null : Number(v) }));
		});
		new Setting(el).setName(TEXT.exportOptions.paragraphGap).addDropdown((d) => {
			d.addOption('', TEXT.exportOptions.ofStyle);
			numbers(d, PARAGRAPH_GAPS, o.paragraphGap, (n) => (n === 0 ? TEXT.exportOptions.none : TEXT.exportOptions.lines(n))).onChange((v) => this.change({ paragraphGap: v === '' ? null : Number(v) }));
		});
		new Setting(el)
			.setName(TEXT.exportOptions.paragraphIndent)
			.setDesc(TEXT.exportOptions.paragraphIndentDesc)
			.addDropdown((d) =>
				numbers(d, PARAGRAPH_INDENTS, o.paragraphIndent, (n) => (n === 0 ? TEXT.exportOptions.noIndent : TEXT.exportOptions.letters(n))).onChange((v) => this.change({ paragraphIndent: Number(v) })),
			);
		const headingColour = new Setting(el).setName(TEXT.exportOptions.headingColour);
		headingColour.addColorPicker((c) => {
			c.setValue(o.headingColor || '#000000').onChange((v) => this.change({ headingColor: v }));
			headingColour.addExtraButton((b) =>
				b
					.setIcon('rotate-ccw')
					.setTooltip(TEXT.exportOptions.headingColourReset)
					.onClick(() => {
						c.setValue('#000000');
						this.change({ headingColor: '' });
					}),
			);
		});
		new Setting(el)
			.setName(TEXT.exportOptions.calloutColours)
			.setDesc(TEXT.exportOptions.calloutColoursDesc)
			.addText((t) =>
				t
					.setPlaceholder('note: #2f5bd3, tip: #00aa77')
					.setValue(o.calloutColors)
					.onChange((v) => this.change({ calloutColors: v })),
			);

		new Setting(el).setName(TEXT.exportOptions.content).setHeading();
		new Setting(el)
			.setName(TEXT.exportOptions.titleFromFileName)
			.setDesc(TEXT.exportOptions.titleFromFileNameDesc)
			.addToggle((t) => t.setValue(o.titleFromFileName).onChange((v) => this.change({ titleFromFileName: v })));
		const propertiesChoice = o.hideFrontmatter ? 'hide' : o.propertiesStyle;
		new Setting(el)
			.setName(TEXT.exportOptions.properties)
			.setDesc(TEXT.exportOptions.propertiesDesc)
			.addDropdown((d) =>
				d
					.addOptions(TEXT.labels.properties)
					.setValue(propertiesChoice)
					.onChange((v) => {
						names.settingEl.toggle(v === 'table');
						this.change(v === 'hide' ? { hideFrontmatter: true } : { hideFrontmatter: false, propertiesStyle: v as PropertiesStyle });
					}),
			);
		const names = new Setting(el)
			.setName(TEXT.exportOptions.propertyNames)
			.setDesc(TEXT.exportOptions.propertyNamesDesc)
			.addText((t) => t.setValue(o.propertyNames).onChange((v) => this.change({ propertyNames: v })));
		names.settingEl.toggle(propertiesChoice === 'table');
		new Setting(el)
			.setName(TEXT.exportOptions.longCodeLines)
			.setDesc(TEXT.exportOptions.longCodeLinesDesc)
			.addDropdown((d) => {
				for (const w of CODE_WRAPS) d.addOption(w, CODE_WRAP_LABELS[w]);
				d.setValue(o.codeWrap).onChange((v) => this.change({ codeWrap: v as CodeWrap }));
			});
		new Setting(el)
			.setName(TEXT.exportOptions.codeLineNumbers)
			.setDesc(TEXT.exportOptions.codeLineNumbersDesc)
			.addToggle((t) => t.setValue(o.codeLineNumbers).onChange((v) => this.change({ codeLineNumbers: v })));
		void this.renderSnippets(el.createDiv());

		el = panels.doc;
		new Setting(el)
			.setName(TEXT.exportOptions.titlePage)
			.setDesc(TEXT.exportOptions.titlePageDesc)
			.addToggle((t) => t.setValue(o.titlePage).onChange((v) => this.change({ titlePage: v })));
		const tocRows: Setting[] = [];
		new Setting(el)
			.setName(TEXT.exportOptions.toc)
			.setDesc(TEXT.exportOptions.tocDesc)
			.addToggle((t) =>
				t.setValue(o.toc).onChange((v) => {
					this.change({ toc: v });
					for (const r of tocRows) r.settingEl.toggle(v);
				}),
			);
		tocRows.push(
			new Setting(el).setName(TEXT.exportOptions.tocDepth).addDropdown((d) => {
				for (let i = 1; i <= 6; i++) d.addOption(String(i), i === 1 ? TEXT.exportOptions.level1 : TEXT.exportOptions.levels(i));
				d.setValue(String(o.tocDepth)).onChange((v) => this.change({ tocDepth: Number(v) }));
			}),
			new Setting(el)
				.setName(TEXT.exportOptions.tocPageNumbers)
				.setDesc(TEXT.exportOptions.tocPageNumbersDesc)
				.addToggle((t) => t.setValue(o.tocPageNumbers).onChange((v) => this.change({ tocPageNumbers: v }))),
		);
		for (const r of tocRows) r.settingEl.toggle(o.toc);
		new Setting(el)
			.setName(TEXT.exportOptions.breakBeforeH1)
			.setDesc(TEXT.exportOptions.breakBeforeH1Desc)
			.addToggle((t) => t.setValue(o.breakBeforeH1).onChange((v) => this.change({ breakBeforeH1: v })));
		new Setting(el)
			.setName(TEXT.exportOptions.bookmarks)
			.setDesc(TEXT.exportOptions.bookmarksDesc)
			.addToggle((t) => t.setValue(o.outline).onChange((v) => this.change({ outline: v })));
		new Setting(el)
			.setName(TEXT.exportOptions.headingNumbers)
			.setDesc(TEXT.exportOptions.headingNumbersDesc)
			.addToggle((t) => t.setValue(o.headingNumbers).onChange((v) => this.change({ headingNumbers: v })));
		new Setting(el)
			.setName(TEXT.exportOptions.captions)
			.setDesc(TEXT.exportOptions.captionsDesc)
			.addToggle((t) => t.setValue(o.captions).onChange((v) => this.change({ captions: v })));
		new Setting(el)
			.setName(TEXT.exportOptions.images)
			.setDesc(TEXT.exportOptions.imagesDesc)
			.addDropdown((d) => {
				for (const q of IMAGE_QUALITIES) d.addOption(q, IMAGE_QUALITY_LABELS[q]);
				d.setValue(o.imageQuality).onChange((v) => this.change({ imageQuality: v as ImageQuality }));
			});
		new Setting(el)
			.setName(TEXT.exportOptions.formFields)
			.setDesc(TEXT.exportOptions.formFieldsDesc)
			.addToggle((t) => t.setValue(o.formFields).onChange((v) => this.change({ formFields: v })));

		el = panels.marks;
		const position = (name: string, key: 'headerAlign' | 'footerAlign' | 'pageNumberAlign'): void => {
			new Setting(el).setName(name).addDropdown((d) => {
				for (const a of ALIGNMENTS) d.addOption(a, ALIGNMENT_LABELS[a]);
				d.setValue(o[key]).onChange((v) => this.change({ [key]: v as Alignment }));
			});
		};
		new Setting(el)
			.setName(TEXT.exportOptions.header)
			.setDesc(TEXT.exportOptions.headerDesc)
			.addText((t) =>
				t
					.setPlaceholder(TEXT.exportOptions.none)
					.setValue(o.headerText)
					.onChange((v) => this.change({ headerText: v })),
			);
		position(TEXT.exportOptions.headerPosition, 'headerAlign');
		// Position and pages show once there is an image.
		const imageRows: Setting[] = [];
		const showImageRows = (): void => {
			for (const r of imageRows) r.settingEl.toggle(this.opts.headerImage !== '');
		};
		new Setting(el)
			.setName(TEXT.exportOptions.headerImage)
			.setDesc(TEXT.exportOptions.headerImageDesc)
			.addText((t) => {
				t.inputEl.maxLength = MAX_WATERMARK_IMAGE_PATH;
				t.setPlaceholder(TEXT.exportOptions.none).setValue(o.headerImage);
				t.inputEl.addEventListener('change', () => {
					this.change({ headerImage: t.getValue() });
					t.setValue(this.opts.headerImage);
					showImageRows();
				});
			});
		imageRows.push(
			new Setting(el).setName(TEXT.exportOptions.headerImagePosition).addDropdown((d) => {
				for (const a of ALIGNMENTS) d.addOption(a, ALIGNMENT_LABELS[a]);
				d.setValue(o.headerImageAlign).onChange((v) => this.change({ headerImageAlign: v as Alignment }));
			}),
			new Setting(el).setName(TEXT.exportOptions.headerImagePages).addDropdown((d) => {
				for (const p of HEADER_IMAGE_PAGES) d.addOption(p, TEXT.labels.headerImagePages[p]);
				d.setValue(o.headerImagePages).onChange((v) => this.change({ headerImagePages: v as HeaderImagePages }));
			}),
		);
		showImageRows();
		new Setting(el).setName(TEXT.exportOptions.footer).addText((t) =>
			t
				.setPlaceholder(TEXT.exportOptions.none)
				.setValue(o.footerText)
				.onChange((v) => this.change({ footerText: v })),
		);
		position(TEXT.exportOptions.footerPosition, 'footerAlign');
		const fmt = new Setting(el)
			.setName(TEXT.exportOptions.pageNumbers)
			.setDesc(TEXT.exportOptions.pageNumbersDesc)
			.addText((t) =>
				t
					.setPlaceholder(DEFAULT_EXPORT_OPTIONS.pageNumberFormat)
					.setValue(o.pageNumberFormat)
					.onChange((v) => this.change({ pageNumberFormat: v })),
			)
			.addToggle((t) => t.setValue(o.pageNumbers).onChange((v) => this.change({ pageNumbers: v })));
		fmt.controlEl.addClass('lumin-export-pagenum');
		position(TEXT.exportOptions.pageNumberPosition, 'pageNumberAlign');
		new Setting(el)
			.setName(TEXT.exportOptions.pageOneIs)
			.setDesc(TEXT.exportOptions.pageOneIsDesc)
			.addDropdown((d) => {
				for (const s of PAGE_NUMBER_STARTS) d.addOption(s, PAGE_NUMBER_START_LABELS[s]);
				d.setValue(o.pageNumbersFrom).onChange((v) => this.change({ pageNumbersFrom: v as PageNumberStart }));
			});
	}

	/** A toggle for each CSS snippet in the vault, and for chosen ones that are gone, so they can be turned off. */
	private async renderSnippets(el: HTMLElement): Promise<void> {
		new Setting(el).setName(TEXT.exportOptions.snippets).setDesc(TEXT.exportOptions.snippetsDesc).setHeading();
		let found: string[] = [];
		let note = TEXT.exportOptions.snippetsNone as string;
		try {
			found = await this.exporter.snippetNames();
		} catch {
			note = TEXT.exportOptions.snippetsFailed;
		}
		if (this.closed) return;
		const choices = snippetChoices(found, this.opts.cssSnippets);
		if (found.length === 0) el.createEl('p', { cls: 'setting-item-description', text: note });
		for (const { name, missing } of choices) {
			new Setting(el)
				.setName(name)
				.setDesc(missing ? TEXT.exportOptions.snippetMissing : '')
				.addToggle((t) =>
					t.setValue(this.opts.cssSnippets.includes(name)).onChange((on) => {
						const others = this.opts.cssSnippets.filter((n) => n !== name);
						this.change({ cssSnippets: on ? [...others, name] : others });
					}),
				);
		}
	}

	private schedulePreview(delay: number): void {
		if (this.timer !== null) window.clearTimeout(this.timer);
		this.timer = window.setTimeout(() => {
			this.timer = null;
			void this.preview();
		}, delay);
	}

	/**
	 * The PDF for these options. The preview and Export share one build when
	 * they ask for the same options, and the rendered note is reused when only
	 * the page layout changed. Closing the window stops the build before it
	 * makes the PDF.
	 */
	private bytesFor(o: ExportOptions): Promise<ArrayBuffer> {
		return this.entryFor(o).bytes;
	}

	/** The build for these options, shared as `bytesFor` says. Kept by Print, so a later change of options can't take its page away. */
	private entryFor(o: ExportOptions): BuildEntry {
		const key = JSON.stringify(o);
		if (this.building?.key === key) return this.building;
		const entry: BuildEntry = { key, bytes: Promise.resolve(new ArrayBuffer(0)) };
		const bytes = this.exporter.build(this.file, o, {
			...(this.selectedText === null ? {} : { markdown: this.selectedText }),
			cache: this.renders,
			stopped: () => this.closed,
			onStage: (stage) => {
				if (!this.closed && !this.busy) this.statusEl.setText(STAGE_TEXT[stage]);
			},
			onSettled: (settled) => {
				this.settled = settled;
			},
			onImagesLeftOut: (count) => {
				this.imagesLeftOut = count;
			},
			onAppendices: (count) => {
				this.appendices = count;
			},
			onLongPage: (fits) => {
				this.longPageFits = fits;
			},
			onCaptionProblems: (problems) => {
				this.captionProblems = problems;
			},
			onPage: (page) => {
				entry.page = page;
			},
		});
		entry.bytes = bytes;
		this.building = entry;
		bytes.catch(() => {
			if (this.building === entry) this.building = null;
		});
		return entry;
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
		this.statusEl.setText(STAGE_TEXT.print);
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
			const sources: Array<{ page: PdfJsPage; size: Size }> = [];
			for (let n = 1; n <= doc.numPages; n++) {
				const page = await doc.getPage(n);
				const base = page.getViewport({ scale: 1 });
				sources.push({ page, size: { width: base.width, height: base.height } });
			}
			const pages = this.layoutPages(sources);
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
			const unfinished = this.settled ? '' : TEXT.exportWindow.unfinished;
			const captions = o.captions ? captionNotes(this.captionProblems) : '';
			const long = !o.longPage ? '' : this.longPageFits ? TEXT.exportWindow.longPage : TEXT.exportWindow.longPageTooLong;
			const appended = this.appendices > 0 ? TEXT.exportWindow.appendices(this.appendices) : '';
			this.statusEl.setText(`${TEXT.exportWindow.paper(o.pageSize, o.landscape)}${long}${appended}${unfinished}${sizeNotes(bytes.byteLength, this.imagesLeftOut)}${captions}`);
			this.pageTotalEl.setText(TEXT.exportWindow.ofPages(doc.numPages));
			this.pageInput.max = String(doc.numPages);
			this.drawVisible();
			this.showCurrentPage();
		} catch (e) {
			if (token !== this.token || e instanceof ExportStoppedError) return;
			this.statusEl.setText(TEXT.exportWindow.previewFailed(describeError(e)));
		} finally {
			if (token === this.token) this.previewEl.removeClass('is-stale');
		}
	}

	private ratio(): number {
		return window.devicePixelRatio || 1;
	}

	/** Above the pages: what the preview shows, the page in view, and the zoom. */
	private renderToolbar(container: HTMLElement): void {
		const bar = container.createDiv({ cls: 'lumin-export-toolbar' });
		// Read out when it changes: building, failed, the page size, notes about the PDF.
		this.statusEl = bar.createDiv({ cls: 'lumin-export-status', attr: { role: 'status', 'aria-live': 'polite' } });
		const button = (parent: HTMLElement, icon: string, label: string, onClick: () => void): void => {
			const b = parent.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': label } });
			setIcon(b, icon);
			b.addEventListener('click', onClick);
		};
		const pager = bar.createDiv({ cls: 'lumin-export-pager' });
		button(pager, 'chevron-up', TEXT.exportWindow.previousPage, () => this.goToPage(this.currentPage() - 1));
		this.pageInput = pager.createEl('input', { type: 'number', attr: { min: '1', step: '1', 'aria-label': TEXT.exportWindow.pageInput } });
		this.pageInput.addEventListener('change', () => {
			const i = pageIndex(this.pageInput.value, this.previewPages.length);
			if (i === null) this.showCurrentPage();
			else this.goToPage(i);
		});
		this.pageTotalEl = pager.createSpan({ cls: 'lumin-export-pager-total' });
		button(pager, 'chevron-down', TEXT.exportWindow.nextPage, () => this.goToPage(this.currentPage() + 1));

		const zoom = bar.createDiv({ cls: 'lumin-export-zoom' });
		button(zoom, 'zoom-out', TEXT.exportOptions.zoomOut, () => this.setZoom(stepZoom(zoomPercent(this.scale()), -1)));
		this.zoomSelect = zoom.createEl('select', { cls: 'dropdown', attr: { 'aria-label': TEXT.exportWindow.zoom } });
		for (const [value, label] of Object.entries(ZOOM_LABELS)) this.zoomSelect.createEl('option', { value, text: label });
		for (const step of ZOOM_STEPS) this.zoomSelect.createEl('option', { value: String(step), text: `${step}%` });
		this.zoomSelect.value = String(this.zoom);
		this.zoomSelect.addEventListener('change', () => this.setZoom(parseZoom(this.zoomSelect.value)));
		button(zoom, 'zoom-in', TEXT.exportOptions.zoomIn, () => this.setZoom(stepZoom(zoomPercent(this.scale()), 1)));
	}

	/** The width and height the pages can use inside the preview, without its padding. */
	private viewSize(): Size {
		const cs = activeWindow.getComputedStyle(this.previewEl);
		const px = (v: string): number => Number.parseFloat(v) || 0;
		return {
			width: Math.max(0, this.previewEl.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight)),
			height: Math.max(0, this.previewEl.clientHeight - px(cs.paddingTop) - px(cs.paddingBottom)),
		};
	}

	/** CSS pixels per PDF point for the current zoom and view. */
	private scale(pages: readonly Size[] = this.previewPages.map((p) => p.size)): number {
		return zoomScale(this.zoom, pages, this.viewSize());
	}

	/** A blank canvas of the right size for every page, at the current zoom. Nothing is drawn yet. */
	private layoutPages(sources: ReadonlyArray<{ page: PdfJsPage; size: Size }>): PreviewPage[] {
		const scale = this.scale(sources.map((s) => s.size));
		this.lastViewWidth = this.viewSize().width;
		return sources.map(({ page, size }, i) => {
			const viewport = page.getViewport({ scale });
			const canvas = createEl('canvas', { cls: 'lumin-export-page', attr: { role: 'img', 'aria-label': TEXT.exportWindow.page(i + 1, sources.length) } });
			const ratio = canvasRatio(viewport, this.ratio());
			canvas.width = Math.floor(viewport.width * ratio);
			canvas.height = Math.floor(viewport.height * ratio);
			canvas.style.setProperty('--lumin-page-w', `${Math.floor(viewport.width)}px`);
			return { page, size, viewport, canvas, drawn: false };
		});
	}

	/** Lays the same pages out again at a new size, keeping the place the reader was at. */
	private relayout(): void {
		if (this.previewPages.length === 0) return;
		const anchor = scrollAnchor(this.pageBoxes(), this.previewEl.scrollTop);
		const pages = this.layoutPages(this.previewPages);
		this.previewPages = pages;
		this.previewEl.empty();
		for (const p of pages) this.previewEl.appendChild(p.canvas);
		this.previewEl.scrollTop = scrollTopFor(this.pageBoxes(), anchor);
		this.drawVisible();
		this.showCurrentPage();
	}

	private setZoom(zoom: Zoom): void {
		this.zoom = zoom;
		this.zoomSelect.value = String(zoom);
		this.relayout();
	}

	/** Fit width and fit page follow the preview's size; a fixed zoom doesn't. */
	private onResize(): void {
		if (typeof this.zoom === 'number') return;
		if (this.resizeTimer !== null) window.clearTimeout(this.resizeTimer);
		this.resizeTimer = window.setTimeout(() => {
			this.resizeTimer = null;
			if (Math.abs(this.viewSize().width - this.lastViewWidth) >= 1 || this.zoom === 'fit-page') this.relayout();
		}, RESIZE_DELAY_MS);
	}

	/** The page in the middle of the view. */
	private currentPage(): number {
		return scrollAnchor(this.pageBoxes(), this.previewEl.scrollTop + this.previewEl.clientHeight / 2).index;
	}

	private showCurrentPage(): void {
		if (this.previewPages.length === 0 || activeDocument.activeElement === this.pageInput) return;
		this.pageInput.value = String(this.currentPage() + 1);
	}

	/** Scrolls the page with this index to the top of the view. */
	private goToPage(index: number): void {
		const boxes = this.pageBoxes();
		const box = boxes[Math.min(boxes.length - 1, Math.max(0, index))];
		if (!box) return;
		const pad = Number.parseFloat(activeWindow.getComputedStyle(this.previewEl).paddingTop) || 0;
		this.previewEl.scrollTop = Math.max(0, box.top - pad);
		this.pageInput.value = String(Math.min(boxes.length, Math.max(1, index + 1)));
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
		const ratio = canvasRatio(p.viewport, this.ratio());
		try {
			await p.page.render({ canvasContext: ctx, viewport: p.viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] }).promise;
		} catch {
			// The document was replaced or closed while this page was drawing.
			p.drawn = false;
		}
	}

	/** Sends the pages in the preview to the system's print window. Nothing is saved, and the window stays open. */
	private async print(): Promise<void> {
		if (this.busy) return;
		this.setBusy(true);
		const before = this.statusEl.getText();
		this.statusEl.setText(TEXT.exportWindow.printing);
		try {
			// Paper has pages: one long page is for reading on screen.
			const o = { ...this.opts, longPage: false };
			// The entry is taken now: changing an option while it builds starts another build, but prints this one.
			const entry = this.entryFor(o);
			await entry.bytes;
			if (this.closed) return;
			if (!entry.page) throw new Error(TEXT.errors.printFailed);
			await this.exporter.sendToPrinter(entry.page, o);
			// The preview may have finished meanwhile and written its own line.
			// A booklet or appended PDFs aren't in the page the printer gets, so say so.
			const plain = this.opts.longPage || o.sheetLayout === 'booklet' || this.appendices > 0;
			if (!this.closed && this.statusEl.getText() === TEXT.exportWindow.printing) this.statusEl.setText(plain ? TEXT.exportWindow.printPlain : before);
		} catch (e) {
			if (this.closed || e instanceof ExportStoppedError) return;
			this.statusEl.setText(TEXT.exportWindow.printFailed(describeError(e)));
		} finally {
			this.setBusy(false);
			// Back to Print once the system's print window has closed, so the keyboard carries on from there.
			if (!this.closed) this.printBtn?.focus();
		}
	}

	/** While printing or exporting, both actions are turned off, so a click can't be lost. */
	private setBusy(busy: boolean): void {
		this.busy = busy;
		for (const b of [this.printBtn, this.exportBtn]) {
			if (busy) b?.setAttr('disabled', 'true');
			else b?.removeAttribute('disabled');
		}
	}

	private async export(): Promise<void> {
		if (this.busy) return;
		this.setBusy(true);
		this.exportBtn?.setText(TEXT.exportWindow.exportingButton);
		this.statusEl.setText(TEXT.exportWindow.exporting);
		try {
			const bytes = await this.bytesFor(this.opts);
			// Cancel was pressed while the PDF was being made: don't save it.
			if (this.closed) return;
			const path = await this.exporter.save(this.file, bytes, { folder: this.exportFolder, name: this.fileName });
			this.close();
			this.onSaved(path, { options: { ...this.opts }, name: exportFileName(this.fileName, this.defaultName), selection: this.selectedText !== null });
		} catch (e) {
			if (this.closed || e instanceof ExportStoppedError) return;
			this.statusEl.setText(TEXT.exportWindow.exportFailed(describeError(e)));
		} finally {
			this.setBusy(false);
			this.exportBtn?.setText(TEXT.exportWindow.export);
		}
	}
}
