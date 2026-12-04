import { type App, Modal, Setting, type TFile, loadPdfJs } from 'obsidian';
import { describeError } from '../cloud/errors';
import type { PdfExporter } from '../export/pdfExporter';
import {
	DEFAULT_EXPORT_OPTIONS,
	type ExportOptions,
	type ExportStyle,
	MAX_FONT_SIZE,
	MAX_WATERMARK_LENGTH,
	MIN_FONT_SIZE,
	PAGE_SIZES,
	type PageSize,
	STYLE_LABELS,
	sanitizeExportOptions,
} from '../shared/exportOptions';
import { type PageBox, pagesToDraw, scrollAnchor, scrollTopFor } from '../shared/previewScroll';

/**
 * Export to PDF: options on the left, a live preview of the real PDF pages on
 * the right. The preview is the same PDF that gets saved, rendered with the
 * pdf.js that ships with Obsidian.
 */

const MARGIN_PRESETS: Record<string, ExportOptions['margins']> = {
	normal: { top: 20, right: 18, bottom: 20, left: 18 },
	narrow: { top: 12, right: 12, bottom: 12, left: 12 },
	wide: { top: 30, right: 25, bottom: 30, left: 25 },
};
const MARGIN_LABELS: Record<string, string> = { normal: 'Normal', narrow: 'Narrow', wide: 'Wide', custom: 'Custom' };

/** The option tabs, in order. The watermark is on the Page tab (asked for 2026-12-04). */
type TabId = 'page' | 'text' | 'marks';
const TABS: ReadonlyArray<readonly [TabId, string]> = [
	['page', 'Page'],
	['text', 'Text'],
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

function marginKey(m: ExportOptions['margins']): string {
	for (const [k, v] of Object.entries(MARGIN_PRESETS)) {
		if (v.top === m.top && v.right === m.right && v.bottom === m.bottom && v.left === m.left) return k;
	}
	return 'custom';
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

	constructor(
		app: App,
		private readonly file: TFile,
		private readonly exporter: PdfExporter,
		initial: ExportOptions,
		private readonly remember: (o: ExportOptions) => void,
		private readonly onSaved: (path: string) => void,
	) {
		super(app);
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

		this.renderControls(controls);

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
		this.remember(this.opts);
		this.schedulePreview(PREVIEW_DELAY_MS);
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
		new Setting(el).setName('Margins').addDropdown((d) => {
			const current = marginKey(o.margins);
			for (const [k, label] of Object.entries(MARGIN_LABELS)) if (k !== 'custom' || current === 'custom') d.addOption(k, label);
			d.setValue(current).onChange((v) => {
				const m = MARGIN_PRESETS[v];
				if (m) this.change({ margins: { ...m } });
			});
		});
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
		new Setting(el)
			.setName('New page before each H1')
			.setDesc('Type /// on its own line for a manual page break.')
			.addToggle((t) => t.setValue(o.breakBeforeH1).onChange((v) => this.change({ breakBeforeH1: v })));
		new Setting(el)
			.setName('Bookmarks')
			.setDesc('Add a PDF outline from the headings.')
			.addToggle((t) => t.setValue(o.outline).onChange((v) => this.change({ outline: v })));

		el = panels.marks;
		new Setting(el).setName('Header').addText((t) =>
			t
				.setPlaceholder('None')
				.setValue(o.headerText)
				.onChange((v) => this.change({ headerText: v })),
		);
		new Setting(el).setName('Footer').addText((t) =>
			t
				.setPlaceholder('None')
				.setValue(o.footerText)
				.onChange((v) => this.change({ footerText: v })),
		);
		const fmt = new Setting(el)
			.setName('Page numbers')
			.setDesc('Use {{current}}, {{total}} and {{title}}.')
			.addText((t) =>
				t
					.setPlaceholder(DEFAULT_EXPORT_OPTIONS.pageNumberFormat)
					.setValue(o.pageNumberFormat)
					.onChange((v) => this.change({ pageNumberFormat: v })),
			)
			.addToggle((t) => t.setValue(o.pageNumbers).onChange((v) => this.change({ pageNumbers: v })));
		fmt.controlEl.addClass('lumin-export-pagenum');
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
			const path = await this.exporter.save(this.file, bytes);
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
