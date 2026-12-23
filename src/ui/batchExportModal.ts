import { type App, Modal, Setting, type TFile } from 'obsidian';
import { describeError } from '../cloud/errors';
import type { PdfExporter } from '../export/pdfExporter';
import { MAX_BATCH_NOTES } from '../shared/documentParts';
import type { NewExportLink } from '../shared/exportLinks';
import type { ExportOptions } from '../shared/exportOptions';
import { MAX_EXPORT_NAME_LENGTH, exportFileName } from '../shared/paths';
import { TEXT } from '../shared/text';
import { focusSoon } from './keys';

type Mode = 'each' | 'combined';

export interface BatchExportHost {
	/** The options for one note: the last options, changed by its own `pdf_` properties. */
	optionsFor: (file: TFile) => ExportOptions;
	/** The last options, for a combined PDF. */
	lastOptions: () => ExportOptions;
	/** The export folder from settings. Empty saves next to each note (or the first note, for one PDF). */
	exportFolder: string;
	/**
	 * Called with every saved PDF, and what it was made from, when the export
	 * ends, stopped or not. `imagesLeftOut`: images left out of the PDFs because
	 * they were too large. `longPageTooLong`: a PDF didn't fit on one long page.
	 */
	onDone: (saved: NewExportLink[], mode: Mode, failed: string[], imagesLeftOut: number, longPageTooLong: boolean) => void;
}

/** What decides which notes are exported, or their order, besides the files given. */
export interface BatchSource {
	/** An index note: the notes it links to, with or without the note itself. */
	index?: { file: TFile; notes: (withIndex: boolean) => TFile[]; missing: number };
	/** A folder with an index note: its notes in the order the index names them. */
	byIndex?: { name: string; files: TFile[] };
}

/**
 * Export several notes: one PDF per note, or one combined PDF with a page
 * break between notes. Shows progress and can be stopped between notes.
 */
export class BatchExportModal extends Modal {
	private mode: Mode = 'each';
	private combinedName: string;
	private headingPerNote = true;
	private withIndex = true;
	private files: TFile[];
	private listEl!: HTMLElement;
	/** A contents page in the combined PDF. Starts from the last export's choice. */
	private contents: boolean;
	private running = false;
	private stopRequested = false;
	private statusEl!: HTMLElement;
	private exportBtn: HTMLButtonElement | null = null;
	private cancelBtn: HTMLButtonElement | null = null;

	constructor(
		app: App,
		files: TFile[],
		/** What was picked, for the title and the default name: a folder name, or null for a selection. */
		private readonly sourceName: string | null,
		private readonly exporter: PdfExporter,
		private readonly host: BatchExportHost,
		private readonly source: BatchSource = {},
	) {
		super(app);
		this.files = files;
		if (source.index) this.mode = 'combined';
		this.combinedName = sourceName ?? TEXT.batch.combinedName(files[0]?.basename ?? 'Notes', files.length - 1);
		this.contents = this.combinedOptions().toc;
	}

	onOpen(): void {
		const n = this.files.length;
		const { index, byIndex } = this.source;
		this.setTitle(index ? TEXT.batch.titleLinked(index.file.basename) : this.sourceName ? TEXT.batch.titleFolder(this.sourceName) : TEXT.batch.titleNotes(n));
		const { contentEl } = this;
		if (n > MAX_BATCH_NOTES) {
			contentEl.createEl('p', { text: TEXT.batch.tooMany(n, MAX_BATCH_NOTES) });
			new Setting(contentEl).addButton((b) => b.setButtonText(TEXT.batch.close).onClick(() => this.close()));
			return;
		}
		this.listEl = contentEl.createEl('p', { cls: 'lumin-batch-list' });
		this.showList();
		if (index && index.missing > 0) contentEl.createEl('p', { cls: 'lumin-batch-list', text: TEXT.batch.missingLinks(index.missing) });
		if (index && index.notes(false).length > 0) {
			new Setting(contentEl)
				.setName(TEXT.batch.withIndex)
				.setDesc(TEXT.batch.withIndexDesc)
				.addToggle((t) =>
					t.setValue(this.withIndex).onChange((v) => {
						this.withIndex = v;
						this.files = index.notes(v);
						this.showList();
					}),
				);
		}

		let combinedRows: Setting[] = [];
		new Setting(contentEl).setName(TEXT.batch.make).addDropdown((d) =>
			d
				.addOptions({ each: TEXT.batch.each, combined: TEXT.batch.combined })
				.setValue(this.mode)
				.onChange((v) => {
					this.mode = v as Mode;
					for (const r of combinedRows) r.settingEl.toggle(this.mode === 'combined');
					this.describe();
				}),
		);
		combinedRows = [
			new Setting(contentEl).setName(TEXT.batch.fileName).addText((t) => {
				t.inputEl.maxLength = MAX_EXPORT_NAME_LENGTH;
				t.setValue(this.combinedName).onChange((v) => {
					this.combinedName = v;
				});
			}),
			new Setting(contentEl)
				.setName(TEXT.batch.headingPerNote)
				.setDesc(TEXT.batch.headingPerNoteDesc)
				.addToggle((t) =>
					t.setValue(this.headingPerNote).onChange((v) => {
						this.headingPerNote = v;
					}),
				),
			new Setting(contentEl)
				.setName(TEXT.batch.toc)
				.setDesc(TEXT.batch.tocDesc)
				.addToggle((t) =>
					t.setValue(this.contents).onChange((v) => {
						this.contents = v;
					}),
				),
		];
		if (byIndex) {
			const byName = this.files;
			combinedRows.unshift(
				new Setting(contentEl)
					.setName(TEXT.batch.order)
					.setDesc(TEXT.batch.orderDesc)
					.addDropdown((d) =>
						d.addOptions({ name: TEXT.batch.orderByName, index: TEXT.batch.orderByIndex(byIndex.name) }).onChange((v) => {
							this.files = v === 'index' ? byIndex.files : byName;
							this.showList();
						}),
					),
			);
		}
		for (const r of combinedRows) r.settingEl.toggle(this.mode === 'combined');

		this.statusEl = contentEl.createEl('p', { cls: 'lumin-batch-status', attr: { role: 'status', 'aria-live': 'polite' } });
		this.describe();

		new Setting(contentEl)
			.addButton((b) => {
				this.cancelBtn = b.buttonEl;
				b.setButtonText(TEXT.batch.cancel).onClick(() => {
					if (this.running) {
						this.stopRequested = true;
						this.statusEl.setText(TEXT.batch.stopping);
						b.setDisabled(true);
					} else {
						this.close();
					}
				});
			})
			.addButton((b) => {
				this.exportBtn = b.buttonEl;
				b.setButtonText(TEXT.batch.export).setCta().onClick(() => void this.run());
			});
		// The focus starts on Export: the window opens with the usual choices made.
		focusSoon(this.exportBtn);
	}

	onClose(): void {
		// Closing the window (Esc) while exporting stops after the current note.
		this.stopRequested = true;
		this.contentEl.empty();
	}

	/** The first notes by name, in the order they are printed. */
	private showList(): void {
		const names = this.files.slice(0, 5).map((f) => f.basename);
		this.listEl.setText(TEXT.batch.noteList(this.files.length, names.join(', '), this.files.length - names.length));
	}

	/** The options for one PDF of every note: the index note's own, or the last ones. */
	private combinedOptions(): ExportOptions {
		return this.source.index ? this.host.optionsFor(this.source.index.file) : this.host.lastOptions();
	}

	private describe(): void {
		const { index } = this.source;
		const nextTo = this.mode === 'each' ? TEXT.batch.nextToEach : index ? TEXT.batch.nextToIndex : TEXT.batch.nextToFirst;
		const where = this.host.exportFolder ? TEXT.batch.inFolder(this.host.exportFolder) : nextTo;
		this.statusEl.setText(
			this.mode === 'each'
				? TEXT.batch.describeEach(where)
				: index
					? TEXT.batch.describeLinked(where)
					: TEXT.batch.describeCombined(where),
		);
	}

	private async run(): Promise<void> {
		if (this.running) return;
		this.running = true;
		this.stopRequested = false;
		this.exportBtn?.setAttr('disabled', 'true');
		this.cancelBtn?.setText(TEXT.batch.stop);
		const saved: NewExportLink[] = [];
		const failed: string[] = [];
		const total = this.files.length;
		let imagesLeftOut = 0;
		let longPageTooLong = false;
		const onLongPage = (fits: boolean): void => {
			if (!fits) longPageTooLong = true;
		};
		const countLeftOut = (count: number): void => {
			imagesLeftOut += count;
		};
		try {
			if (this.mode === 'each') {
				for (const [i, file] of this.files.entries()) {
					if (this.stopRequested) break;
					this.statusEl.setText(TEXT.batch.exporting(i + 1, total, file.basename));
					try {
						const options = this.host.optionsFor(file);
						const bytes = await this.exporter.build(file, options, { onImagesLeftOut: countLeftOut, onLongPage });
						const pdf = await this.exporter.save(file, bytes, { folder: this.host.exportFolder });
						saved.push({ pdf, notes: [file.path], options, name: file.basename });
					} catch (e) {
						failed.push(`${file.basename}: ${describeError(e)}`);
					}
				}
			} else {
				const index = this.source.index?.file;
				const first = index ?? this.files[0]!;
				const name = exportFileName(this.combinedName, this.sourceName ?? first.basename);
				const options: ExportOptions = { ...this.combinedOptions(), toc: this.contents };
				const bytes = await this.exporter.buildCombined(this.files, options, name, {
					headingPerNote: this.headingPerNote,
					stopped: () => this.stopRequested,
					onImagesLeftOut: countLeftOut,
					onLongPage,
					...(index ? { main: index } : {}),
					onProgress: (done, all) =>
						this.statusEl.setText(done < all ? TEXT.batch.rendering(done + 1, all, this.files[done]!.basename) : TEXT.batch.printing),
				});
				if (bytes) {
					const pdf = await this.exporter.saveAs(this.exporter.folderFor(first, this.host.exportFolder), name, bytes);
					saved.push({ pdf, notes: this.files.map((f) => f.path), options, name, headingPerNote: this.headingPerNote, ...(index ? { index: index.path, withIndex: this.withIndex } : {}) });
				}
			}
		} catch (e) {
			failed.push(describeError(e));
		} finally {
			this.running = false;
		}
		this.host.onDone(saved, this.mode, failed, imagesLeftOut, longPageTooLong);
		this.close();
	}
}
