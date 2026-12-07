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
	/** Called with every saved PDF, and what it was made from, when the export ends, stopped or not. */
	/** `imagesLeftOut`: images left out of the PDFs because they were too large (D-44). */
	onDone: (saved: NewExportLink[], mode: Mode, failed: string[], imagesLeftOut: number) => void;
}

/**
 * Export several notes: one PDF per note, or one combined PDF with a page
 * break between notes. Shows progress and can be stopped between notes.
 */
export class BatchExportModal extends Modal {
	private mode: Mode = 'each';
	private combinedName: string;
	private headingPerNote = true;
	/** A contents page in the combined PDF. Starts from the last export's choice. */
	private contents: boolean;
	private running = false;
	private stopRequested = false;
	private statusEl!: HTMLElement;
	private exportBtn: HTMLButtonElement | null = null;
	private cancelBtn: HTMLButtonElement | null = null;

	constructor(
		app: App,
		private readonly files: TFile[],
		/** What was picked, for the title and the default name: a folder name, or null for a selection. */
		private readonly sourceName: string | null,
		private readonly exporter: PdfExporter,
		private readonly host: BatchExportHost,
	) {
		super(app);
		this.combinedName = sourceName ?? `${files[0]?.basename ?? 'Notes'} and ${files.length - 1} more`;
		this.contents = host.lastOptions().toc;
	}

	onOpen(): void {
		const n = this.files.length;
		this.setTitle(this.sourceName ? `Export "${this.sourceName}" to PDF` : `Export ${n} notes to PDF`);
		const { contentEl } = this;
		if (n > MAX_BATCH_NOTES) {
			contentEl.createEl('p', { text: TEXT.batch.tooMany(n, MAX_BATCH_NOTES) });
			new Setting(contentEl).addButton((b) => b.setButtonText('Close').onClick(() => this.close()));
			return;
		}
		const names = this.files.slice(0, 5).map((f) => f.basename);
		contentEl.createEl('p', {
			cls: 'lumin-batch-list',
			text: `${n} ${n === 1 ? 'note' : 'notes'}: ${names.join(', ')}${n > names.length ? `, and ${n - names.length} more` : ''}.`,
		});

		let combinedRows: Setting[] = [];
		new Setting(contentEl).setName('Make').addDropdown((d) =>
			d
				.addOptions({ each: 'One PDF per note', combined: 'One PDF with all notes' })
				.setValue(this.mode)
				.onChange((v) => {
					this.mode = v as Mode;
					for (const r of combinedRows) r.settingEl.toggle(this.mode === 'combined');
					this.describe();
				}),
		);
		combinedRows = [
			new Setting(contentEl).setName('File name').addText((t) => {
				t.inputEl.maxLength = MAX_EXPORT_NAME_LENGTH;
				t.setValue(this.combinedName).onChange((v) => {
					this.combinedName = v;
				});
			}),
			new Setting(contentEl)
				.setName('Start each note with its name')
				.setDesc('As a heading, with the note\'s own headings under it, so the bookmarks and the contents list the notes.')
				.addToggle((t) =>
					t.setValue(this.headingPerNote).onChange((v) => {
						this.headingPerNote = v;
					}),
				),
			new Setting(contentEl)
				.setName('Table of contents')
				.setDesc('A page of links to the notes and their headings, at the start.')
				.addToggle((t) =>
					t.setValue(this.contents).onChange((v) => {
						this.contents = v;
					}),
				),
		];
		for (const r of combinedRows) r.settingEl.hide();

		this.statusEl = contentEl.createEl('p', { cls: 'lumin-batch-status', attr: { role: 'status', 'aria-live': 'polite' } });
		this.describe();

		new Setting(contentEl)
			.addButton((b) => {
				this.cancelBtn = b.buttonEl;
				b.setButtonText('Cancel').onClick(() => {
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
				b.setButtonText('Export').setCta().onClick(() => void this.run());
			});
		// The focus starts on Export: the window opens with the usual choices made (13.2).
		focusSoon(this.exportBtn);
	}

	onClose(): void {
		// Closing the window (Esc) while exporting stops after the current note.
		this.stopRequested = true;
		this.contentEl.empty();
	}

	private describe(): void {
		const where = this.host.exportFolder ? `in ${this.host.exportFolder}` : this.mode === 'each' ? 'next to each note' : 'next to the first note';
		this.statusEl.setText(
			this.mode === 'each'
				? `Uses the options from your last export, and each note's own pdf_ properties. Saved ${where}.`
				: `Uses the options from your last export. Saved ${where}.`,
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
						const bytes = await this.exporter.build(file, options, { onImagesLeftOut: countLeftOut });
						const pdf = await this.exporter.save(file, bytes, { folder: this.host.exportFolder });
						saved.push({ pdf, notes: [file.path], options, name: file.basename });
					} catch (e) {
						failed.push(`${file.basename}: ${describeError(e)}`);
					}
				}
			} else {
				const first = this.files[0]!;
				const name = exportFileName(this.combinedName, this.sourceName ?? first.basename);
				const options: ExportOptions = { ...this.host.lastOptions(), toc: this.contents };
				const bytes = await this.exporter.buildCombined(this.files, options, name, {
					headingPerNote: this.headingPerNote,
					stopped: () => this.stopRequested,
					onImagesLeftOut: countLeftOut,
					onProgress: (done, all) =>
						this.statusEl.setText(done < all ? TEXT.batch.rendering(done + 1, all, this.files[done]!.basename) : TEXT.batch.printing),
				});
				if (bytes) {
					const pdf = await this.exporter.saveAs(this.exporter.folderFor(first, this.host.exportFolder), name, bytes);
					saved.push({ pdf, notes: this.files.map((f) => f.path), options, name, headingPerNote: this.headingPerNote });
				}
			}
		} catch (e) {
			failed.push(describeError(e));
		} finally {
			this.running = false;
		}
		this.host.onDone(saved, this.mode, failed, imagesLeftOut);
		this.close();
	}
}
