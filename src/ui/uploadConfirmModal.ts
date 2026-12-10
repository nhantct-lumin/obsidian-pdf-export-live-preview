import { type App, Modal, Setting } from 'obsidian';
import type { UploadManyPlan, UploadPlan } from '../cloud/uploadGate';
import { formatBytes } from '../shared/paths';
import { TEXT } from '../shared/text';
import { NEVER_TEXT } from './confirmModal';
import { type UploadDestination, destinationKey, destinationLabel } from '../settings';

/**
 * The UploadGate's confirmation dialog. Resolves only on an explicit click:
 * false on cancel, true to upload as shown, or the destination picked in
 * "Save to" when it differs from the default.
 */
export class UploadConfirmModal extends Modal {
	private resolved = false;
	private chosen: UploadDestination;

	constructor(
		app: App,
		private readonly plan: Readonly<UploadPlan>,
		private readonly resolve: (answer: boolean | UploadDestination) => void,
		private readonly onNever?: () => void,
	) {
		super(app);
		this.chosen = plan.destination;
	}

	/** `onNever` adds a "Don't show this again" button (used only for the offer after an export). */
	static ask(app: App, plan: Readonly<UploadPlan>, onNever?: () => void): Promise<boolean | UploadDestination> {
		return new Promise((resolve) => new UploadConfirmModal(app, plan, resolve, onNever).open());
	}

	onOpen(): void {
		const p = this.plan;
		const { contentEl } = this;
		const signing = p.kind === 'sign';
		const afterExport = p.context === 'export';
		const newVersion = p.context === 'newVersion';
		this.setTitle(signing ? TEXT.upload.sendTitle : afterExport ? TEXT.upload.uploadTitle : newVersion ? TEXT.upload.newVersionTitle : TEXT.upload.uploadTitle);
		if (afterExport) {
			contentEl.createEl('p', {
				cls: 'lumin-modal-intro',
				text: TEXT.upload.afterExportIntro(p.filePath),
			});
		}
		if (newVersion) {
			contentEl.createEl('p', {
				cls: 'lumin-modal-intro',
				text: TEXT.upload.newVersionIntro,
			});
		}

		if (p.previousUploadAt && !newVersion) {
			const ms = Date.parse(p.previousUploadAt);
			const when = Number.isFinite(ms) ? TEXT.upload.onDate(new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })) : '';
			contentEl.createEl('p', {
				cls: 'lumin-modal-warning',
				text: TEXT.upload.uploadedBefore(when),
			});
		}
		if (signing) {
			contentEl.createEl('p', { cls: 'lumin-modal-intro', text: p.alreadyInLumin ? TEXT.upload.sendsVaultFile : TEXT.upload.sendsLocalFile });
		}
		if (signing && p.editedSinceUpload) {
			contentEl.createEl('p', { cls: 'lumin-modal-warning', text: TEXT.upload.editedSinceUpload });
		}

		const dl = contentEl.createEl('dl', { cls: 'lumin-modal-summary' });
		const item = (k: string, v: string): void => {
			dl.createEl('dt', { text: k });
			dl.createEl('dd', { text: v });
		};
		item(TEXT.upload.file, p.fileName);
		item(TEXT.upload.size, formatBytes(p.size));
		item(TEXT.upload.workspace, p.workspace.name);
		if (p.uploadToWorkspace && p.destinationChoices.length === 0) item(TEXT.upload.saveTo, destinationLabel(p.destination));
		if (signing && p.title) item(TEXT.upload.title, p.title);
		if (signing && p.expiresAt) item(TEXT.upload.due, p.expiresAt.toLocaleDateString());

		const steps: string[] = [];
		if (p.uploadToWorkspace) steps.push(TEXT.upload.stepUpload);
		if (signing) {
			steps.push(TEXT.upload.stepSend);
			steps.push(
				p.signingOrder
					? TEXT.upload.stepEmailInOrder
					: TEXT.upload.stepEmailAll,
			);
		}
		if (p.uploadToWorkspace && p.destinationChoices.length > 0) {
			const byKey = new Map<string, UploadDestination>();
			for (const d of [p.destination, ...p.destinationChoices]) if (!byKey.has(destinationKey(d))) byKey.set(destinationKey(d), d);
			new Setting(contentEl)
				.setName(TEXT.upload.saveTo)
				.setDesc(TEXT.upload.saveToDesc)
				.addDropdown((dd) => {
					for (const [key, d] of byKey) dd.addOption(key, destinationLabel(d));
					dd.setValue(destinationKey(this.chosen)).onChange((key) => {
						this.chosen = byKey.get(key) ?? p.destination;
					});
				});
		}

		const ul = contentEl.createEl('ul');
		for (const s of steps) ul.createEl('li', { text: s });

		if (signing) {
			contentEl.createDiv({ text: TEXT.upload.recipients(p.recipients.length), cls: 'setting-item-name' });
			const list = contentEl.createEl('ol', { cls: 'lumin-recipients' });
			for (const r of [...p.recipients].sort((a, b) => a.order - b.order)) {
				list.createEl('li', { text: `${r.name} <${r.email}>${p.signingOrder ? ` (order ${r.order})` : ''}` });
			}
		}

		const buttons = new Setting(contentEl);
		const onNever = afterExport ? this.onNever : undefined;
		if (onNever) {
			buttons.addButton((b) =>
				b.setButtonText(NEVER_TEXT).onClick(() => {
					onNever();
					this.finish(false);
				}),
			);
		}
		buttons
			.addButton((b) => b.setButtonText(afterExport ? TEXT.upload.notNow : TEXT.upload.cancel).onClick(() => this.finish(false)))
			.addButton((b) =>
				b
					.setButtonText(signing ? (p.uploadToWorkspace ? TEXT.upload.uploadAndSend : TEXT.upload.send) : TEXT.upload.upload)
					.setCta()
					.onClick(() =>
						this.finish(destinationKey(this.chosen) === destinationKey(p.destination) ? true : this.chosen),
					),
			);
	}

	private finish(answer: boolean | UploadDestination): void {
		if (!this.resolved) {
			this.resolved = true;
			this.resolve(answer);
		}
		this.close();
	}

	onClose(): void {
		this.contentEl.empty();
		if (!this.resolved) {
			this.resolved = true;
			this.resolve(false);
		}
	}
}

/**
 * The confirmation for uploading several PDFs: every file with its
 * size, the total, the workspace, where they are saved, and the files left out.
 * Same answers as UploadConfirmModal.
 */
export class UploadManyConfirmModal extends Modal {
	private resolved = false;
	private chosen: UploadDestination;

	constructor(
		app: App,
		private readonly plan: Readonly<UploadManyPlan>,
		private readonly resolve: (answer: boolean | UploadDestination) => void,
	) {
		super(app);
		this.chosen = plan.destination;
	}

	static ask(app: App, plan: Readonly<UploadManyPlan>): Promise<boolean | UploadDestination> {
		return new Promise((resolve) => new UploadManyConfirmModal(app, plan, resolve).open());
	}

	onOpen(): void {
		const p = this.plan;
		const n = p.items.length;
		const { contentEl } = this;
		this.setTitle(TEXT.upload.manyTitle(n));

		const total = p.items.reduce((sum, i) => sum + i.size, 0);
		const dl = contentEl.createEl('dl', { cls: 'lumin-modal-summary' });
		const item = (k: string, v: string): void => {
			dl.createEl('dt', { text: k });
			dl.createEl('dd', { text: v });
		};
		item(TEXT.upload.files, TEXT.upload.filesTotal(n, formatBytes(total)));
		item(TEXT.upload.workspace, p.workspace.name);
		if (p.destinationChoices.length === 0) item(TEXT.upload.saveTo, destinationLabel(p.destination));

		const list = contentEl.createEl('ul', { cls: 'lumin-upload-list' });
		for (const i of p.items) {
			const li = list.createEl('li');
			li.createSpan({ cls: 'lumin-upload-name', text: i.fileName });
			li.createSpan({ cls: 'lumin-upload-size', text: formatBytes(i.size) });
			if (i.previousUploadAt) {
				const ms = Date.parse(i.previousUploadAt);
				const when = Number.isFinite(ms) ? TEXT.upload.onDate(new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })) : '';
				li.createDiv({ cls: 'lumin-modal-warning', text: TEXT.upload.uploadedBeforeShort(when) });
			}
		}

		if (p.skipped.length > 0) {
			contentEl.createDiv({ cls: 'setting-item-name', text: TEXT.upload.leftOut(p.skipped.length) });
			const out = contentEl.createEl('ul', { cls: 'lumin-upload-list is-skipped' });
			for (const s of p.skipped) out.createEl('li', { text: `${s.fileName}: ${s.reason}` });
		}

		if (p.destinationChoices.length > 0) {
			const byKey = new Map<string, UploadDestination>();
			for (const d of [p.destination, ...p.destinationChoices]) if (!byKey.has(destinationKey(d))) byKey.set(destinationKey(d), d);
			new Setting(contentEl)
				.setName(TEXT.upload.saveTo)
				.setDesc(TEXT.upload.saveToDescMany)
				.addDropdown((dd) => {
					for (const [key, d] of byKey) dd.addOption(key, destinationLabel(d));
					dd.setValue(destinationKey(this.chosen)).onChange((key) => {
						this.chosen = byKey.get(key) ?? p.destination;
					});
				});
		}

		contentEl.createEl('p', {
			cls: 'lumin-modal-intro',
			text: TEXT.upload.manyIntro,
		});

		new Setting(contentEl)
			.addButton((b) => b.setButtonText(TEXT.upload.cancel).onClick(() => this.finish(false)))
			.addButton((b) =>
				b
					.setButtonText(n === 1 ? TEXT.upload.upload : TEXT.upload.uploadN(n))
					.setCta()
					.onClick(() => this.finish(destinationKey(this.chosen) === destinationKey(p.destination) ? true : this.chosen)),
			);
	}

	private finish(answer: boolean | UploadDestination): void {
		if (!this.resolved) {
			this.resolved = true;
			this.resolve(answer);
		}
		this.close();
	}

	onClose(): void {
		this.contentEl.empty();
		if (!this.resolved) {
			this.resolved = true;
			this.resolve(false);
		}
	}
}
