import { type Editor, Notice, Plugin, TAbstractFile, TFile, TFolder, type WorkspaceLeaf } from 'obsidian';
import { CloudService } from './cloud/cloudService';
import { SecretStorageCredentials } from './cloud/credentials';
import { describeError } from './cloud/errors';
import { LuminClient } from './cloud/luminClient';
import { StatusPoller } from './cloud/statusPoller';
import { UploadGate } from './cloud/uploadGate';
import { canExportPdf } from './export/electronPdf';
import { ExportStoppedError, PdfExporter } from './export/pdfExporter';
import { ObsidianVaultPort } from './local/obsidianVaultPort';
import { isPdfPath, listPdfs } from './local/pdfIndex';
import { TrackingStore } from './local/trackingStore';
import { type ActivityEntry, addActivity, lastUploadOf, renameInActivity } from './shared/activity';
import { type NewExportLink, addExportLink, againPlan, dropExportLinks, linkFor, renameInExportLinks, serializeExportLinks } from './shared/exportLinks';
import { basename } from './shared/paths';
import { FEATURES } from './shared/features';
import { leftOutNotice } from './shared/imageBudget';
import { TEXT } from './shared/text';
import { sortForExport } from './shared/documentParts';
import { type NoteExportOptions, optionsForNote } from './shared/noteExportOptions';
import { STATE_LABEL, canCancel, canDownload, canRefresh, canSend, canShare } from './shared/state';
import type { TrackingRecord } from './shared/types';
import { type LuminSettings, sanitizeSettings } from './settings';
import { BatchExportModal } from './ui/batchExportModal';
import { ConfirmModal } from './ui/confirmModal';
import { ConnectModal } from './ui/connectModal';
import { ExportPdfModal } from './ui/exportPdfModal';
import { LuminView, VIEW_TYPE_LUMIN, type ViewHost } from './ui/luminView';
import { SendSignatureModal } from './ui/sendSignatureModal';
import { LuminSettingTab } from './ui/settingsTab';
import { UploadConfirmModal, UploadManyConfirmModal } from './ui/uploadConfirmModal';

export default class LuminPlugin extends Plugin {
	settings!: LuminSettings;
	vaultPort!: ObsidianVaultPort;
	store!: TrackingStore;
	client!: LuminClient;
	cloud!: CloudService;
	poller!: StatusPoller;

	async onload(): Promise<void> {
		this.settings = sanitizeSettings(await this.loadData());
		this.vaultPort = new ObsidianVaultPort(this.app);
		this.store = new TrackingStore(this.vaultPort, () => this.settings.trackingFolder);

		const credentials = SecretStorageCredentials.fromApp(this.app);
		this.client = new LuminClient({
			apiKey: () => credentials.getApiKey(),
			environment: () => this.settings.environment,
		});
		const gate = new UploadGate(
			(plan) => UploadConfirmModal.ask(this.app, plan, plan.context === 'export' ? () => this.stopAskingAfterExport() : undefined),
			() => ({ confirmShareUploads: this.settings.confirmShareUploads }),
			(plan) => UploadManyConfirmModal.ask(this.app, plan),
		);
		this.cloud = new CloudService({
			client: this.client,
			gate,
			credentials,
			store: this.store,
			vault: this.vaultPort,
			settings: () => this.settings,
			saveSettings: () => this.saveSettings(),
			log: (e) => this.logActivity(e),
			lastUpload: (path) => lastUploadOf(this.settings.activity, path),
			signingEnabled: () => FEATURES.signing,
		});

		this.poller = new StatusPoller({
			isConnected: () => this.cloud.isConnected(),
			pendingCount: () => this.cloud.pendingRecords().length,
			refreshAll: () => this.cloud.refreshAll(),
			intervalMinutes: () => this.settings.pollMinutes,
			onAuthFailure: (e) => new Notice(describeError(e)),
			setInterval: (fn, ms) => window.setInterval(fn, ms),
			clearInterval: (id) => window.clearInterval(id),
		});

		this.registerView(VIEW_TYPE_LUMIN, (leaf) => new LuminView(leaf, this.viewHost()));
		this.addRibbonIcon('file-signature', 'Open Lumin panel', () => void this.activateView());
		this.addSettingTab(new LuminSettingTab(this.app, this));
		this.registerCommands();
		this.registerFileMenu();

		this.app.workspace.onLayoutReady(async () => {
			await this.store.load();
			this.registerEvent(
				this.app.vault.on('rename', (f, old) => {
					void this.store.handleRename(f.path, old);
					const moved = renameInActivity(this.settings.activity, old, f.path);
					if (moved) this.settings.activity = moved;
					const links = renameInExportLinks(this.settings.exports, old, f.path);
					if (links) this.settings.exports = links;
					if (moved || links) void this.saveSettings();
				}),
			);
			this.registerEvent(this.app.vault.on('delete', (f) => void this.onDelete(f.path)));
			this.registerEvent(this.app.vault.on('create', (f) => void this.store.handleCreate(f.path)));
		});
	}

	onunload(): void {
		this.poller.stop();
	}

	async saveSettings(): Promise<void> {
		await this.saveData({ ...this.settings, exports: serializeExportLinks(this.settings.exports) });
	}

	async reloadTracking(): Promise<void> {
		await this.store.load();
	}

	/** A deleted tracking note makes its PDF Local again; say that the copy in Lumin stays. */
	private async onDelete(path: string): Promise<void> {
		const links = dropExportLinks(this.settings.exports, path);
		if (links) {
			this.settings.exports = links;
			void this.saveSettings();
		}
		const dropped = await this.store.handleDelete(path);
		if (dropped && !dropped.sourceMissing) {
			new Notice(`Tracking note deleted. "${dropped.sourcePath.split('/').pop() ?? dropped.sourcePath}" now shows as Local. Its copy in Lumin wasn't deleted.`);
		}
	}

	restartPolling(): void {
		this.poller.restart();
	}

	// ---- commands ------------------------------------------------------------

	private registerCommands(): void {
		this.addCommand({ id: 'open-panel', name: TEXT.commands.openPanel, callback: () => void this.activateView() });

		this.addCommand({
			id: 'export-to-pdf',
			name: TEXT.commands.exportNote,
			checkCallback: (checking) => {
				const f = this.app.workspace.getActiveFile();
				if (!f || f.extension !== 'md' || !canExportPdf()) return false;
				if (!checking) this.exportPdf(f);
				return true;
			},
		});

		this.addCommand({
			id: 'export-selection-to-pdf',
			name: TEXT.commands.exportSelection,
			editorCheckCallback: (checking, editor, ctx) => {
				const f = ctx.file;
				const selection = this.selectionToExport(editor);
				if (!f || f.extension !== 'md' || selection === null || !canExportPdf()) return false;
				if (!checking) this.exportPdf(f, selection);
				return true;
			},
		});

		this.addCommand({
			id: 'export-to-pdf-last-options',
			name: TEXT.commands.exportNoteNow,
			checkCallback: (checking) => {
				const f = this.app.workspace.getActiveFile();
				if (!f || f.extension !== 'md' || !canExportPdf()) return false;
				if (!checking) void this.run(() => this.exportPdfNow(f));
				return true;
			},
		});

		this.addCommand({
			id: 'connect-account',
			name: TEXT.commands.connect,
			callback: () => this.openConnectModal(),
		});

		this.addCommand({
			id: 'disconnect-account',
			name: TEXT.commands.disconnect,
			checkCallback: (checking) => {
				if (!this.cloud.isConnected()) return false;
				if (!checking) void this.disconnect();
				return true;
			},
		});

		this.addCommand({
			id: 'share-to-workspace',
			name: TEXT.commands.upload,
			checkCallback: (checking) => {
				const path = this.activePdfPath();
				if (!path || !canShare(this.store.stateOf(path))) return false;
				if (!checking) void this.share(path);
				return true;
			},
		});

		if (FEATURES.signing) this.registerSigningCommands();

		this.addCommand({
			id: 'open-in-lumin',
			name: TEXT.commands.openOnWeb,
			checkCallback: (checking) => {
				const r = this.activeRecord();
				if (!r?.url) return false;
				if (!checking) this.openInLumin(r);
				return true;
			},
		});
	}

	/** Send, cancel, refresh and download. Registered only while signing is on (D-28). */
	private registerSigningCommands(): void {
		this.addCommand({
			id: 'send-for-signature',
			name: TEXT.commands.send,
			checkCallback: (checking) => {
				const path = this.activePdfPath();
				if (!path || !canSend(this.store.stateOf(path))) return false;
				if (!checking) void this.send(path);
				return true;
			},
		});

		this.addCommand({
			id: 'cancel-signature-request',
			name: TEXT.commands.cancelSignature,
			checkCallback: (checking) => {
				const r = this.activeRecord();
				if (!r || !canCancel(r.status)) return false;
				if (!checking) void this.cancel(r);
				return true;
			},
		});

		this.addCommand({
			id: 'refresh-status',
			name: TEXT.commands.refresh,
			checkCallback: (checking) => {
				if (!this.cloud.isConnected()) return false;
				if (!checking) {
					const r = this.activeRecord();
					void (r && canRefresh(r.status) ? this.refresh(r) : this.refreshAll());
				}
				return true;
			},
		});

		this.addCommand({
			id: 'download-signed-copy',
			name: TEXT.commands.downloadSigned,
			checkCallback: (checking) => {
				const r = this.activeRecord();
				if (!r || !canDownload(r.status)) return false;
				if (!checking) void this.download(r);
				return true;
			},
		});
	}

	private registerFileMenu(): void {
		this.registerEvent(
			this.app.workspace.on('editor-menu', (menu, editor, info) => {
				const f = info.file;
				const selection = this.selectionToExport(editor);
				if (!f || f.extension !== 'md' || selection === null || !canExportPdf()) return;
				menu.addItem((i) =>
					i
						.setTitle(TEXT.menus.exportSelection)
						.setIcon('file-output')
						.onClick(() => this.exportPdf(f, selection)),
				);
			}),
		);

		this.registerEvent(
			this.app.workspace.on('files-menu', (menu, files) => {
				const notes = files.filter((f): f is TFile => f instanceof TFile && f.extension === 'md');
				if (notes.length < 2 || !canExportPdf()) return;
				menu.addItem((i) =>
					i
						.setTitle(TEXT.menus.exportNotes(notes.length))
						.setIcon('file-output')
						.onClick(() => this.exportPdfMany(sortForExport(notes), null)),
				);
			}),
		);

		this.registerEvent(
			this.app.workspace.on('file-menu', (menu, file) => {
				if (file instanceof TFolder && canExportPdf()) {
					const notes = this.notesIn(file);
					if (notes.length === 0) return;
					menu.addItem((i) =>
						i
							.setTitle(TEXT.menus.exportFolder)
							.setIcon('file-output')
							.onClick(() => this.exportPdfMany(notes, file.isRoot() ? this.app.vault.getName() : file.name)),
					);
					return;
				}
				if (file instanceof TFile && file.extension === 'md' && canExportPdf()) {
					menu.addItem((i) =>
						i
							.setTitle(TEXT.menus.exportAdvanced)
							.setIcon('file-output')
							.onClick(() => this.exportPdf(file)),
					);
					return;
				}
				if (!(file instanceof TFile) || file.extension.toLowerCase() !== 'pdf') return;
				const state = this.store.stateOf(file.path);
				if (canShare(state)) {
					menu.addItem((i) =>
						i
							.setTitle(TEXT.menus.upload)
							.setIcon('upload-cloud')
							.onClick(() => void this.share(file.path)),
					);
				}
				if (FEATURES.signing && canSend(state)) {
					menu.addItem((i) =>
						i
							.setTitle(TEXT.menus.send)
							.setIcon('pen-line')
							.onClick(() => void this.send(file.path)),
					);
				}
			}),
		);
	}

	/** The active PDF, or the PDF tracked by the active tracking note. */
	private activePdfPath(): string | null {
		const f = this.app.workspace.getActiveFile();
		if (!f) return null;
		if (isPdfPath(f.path)) return f.path;
		const r = this.store.forNote(f.path);
		return r && !r.sourceMissing ? r.sourcePath : null;
	}

	private activeRecord(): TrackingRecord | undefined {
		const f = this.app.workspace.getActiveFile();
		return f ? this.store.resolve(f.path) : undefined;
	}

	// ---- actions -------------------------------------------------------------

	private async run<T>(fn: () => Promise<T>): Promise<T | undefined> {
		try {
			return await fn();
		} catch (e) {
			new Notice(describeError(e));
			return undefined;
		}
	}

	openConnectModal(after?: () => void): void {
		new ConnectModal(
			this.app,
			(key) => this.cloud.connect(key),
			(ws) => {
				new Notice(TEXT.notices.connected(ws.name));
				this.poller.resume();
				this.refreshViews();
				after?.();
			},
		).open();
	}

	async disconnect(): Promise<void> {
		await this.cloud.disconnect();
		this.restartPolling();
		this.refreshViews();
		new Notice(TEXT.notices.disconnected);
	}

	/** The text selected in the editor, or null when nothing but white space is selected. */
	private selectionToExport(editor: Editor): string | null {
		const text = editor.getSelection();
		return text.trim() === '' ? null : text;
	}

	/** Export to PDF (Local only), the whole note or only `selection`. Afterwards, offers to share the new PDF to Lumin. */
	exportPdf(file: TFile, selection?: string): void {
		const start = this.exportOptionsFor(file);
		new ExportPdfModal(
			this.app,
			file,
			this.pdfExporter(),
			start.options,
			(o) => {
				this.settings.exportOptions = o;
				void this.saveSettings();
			},
			(path, used) => this.exported(path, { pdf: path, notes: [file.path], ...used }),
			{
				exportFolder: this.settings.exportFolder,
				noteProperties: start.used,
				...(selection === undefined ? {} : { selection }),
				presets: {
					list: () => this.settings.exportPresets,
					set: (list) => {
						this.settings.exportPresets = list;
						void this.saveSettings();
					},
				},
			},
		).open();
	}

	/** The notes in a folder and its subfolders, in file explorer order. Read only when the user picks the folder. */
	private notesIn(folder: TFolder): TFile[] {
		const out: TFile[] = [];
		const walk = (f: TFolder): void => {
			for (const child of f.children) {
				if (child instanceof TFolder) walk(child);
				else if (child instanceof TFile && child.extension === 'md') out.push(child);
			}
		};
		walk(folder);
		return sortForExport(out);
	}

	/** Export several notes, from a folder or a selection in the file explorer. */
	exportPdfMany(files: TFile[], sourceName: string | null): void {
		new BatchExportModal(this.app, files, sourceName, this.pdfExporter(), {
			optionsFor: (f) => this.exportOptionsFor(f).options,
			lastOptions: () => this.settings.exportOptions,
			exportFolder: this.settings.exportFolder,
			onDone: (saved, mode, failed, imagesLeftOut) => {
				this.noticeLeftOut(imagesLeftOut);
				// One combined PDF is handled like any other export: logged, opened, and offered for upload.
				if (mode === 'combined' && saved.length === 1 && failed.length === 0) {
					this.exported(saved[0]!.pdf, saved[0]);
					return;
				}
				const at = new Date().toISOString();
				for (const s of saved) this.remember(s, at);
				for (const s of saved) this.logActivity({ at, kind: 'exported', path: s.pdf });
				const paths = saved.map((s) => s.pdf);
				if (mode === 'combined' && paths[0] && this.settings.openAfterExport) void this.run(() => this.openInNewTab(paths[0]!));
				const done = paths.length === 1 ? TEXT.notices.saved(paths[0]!) : TEXT.notices.savedMany(paths.length);
				const problems = failed.length ? TEXT.notices.couldNotExport(failed.length, `${failed.slice(0, 3).join('; ')}${failed.length > 3 ? '…' : ''}`) : '';
				new Notice(paths.length === 0 && failed.length === 0 ? TEXT.notices.exportStopped : `${done}${problems}`, failed.length ? 0 : undefined);
			},
		}).open();
	}

	/** Export without the window: the last options (and the note's own properties), the note's name, the export folder. */
	private async exportPdfNow(file: TFile): Promise<void> {
		const exporter = this.pdfExporter();
		let stopped = false;
		const message = createFragment((f) => {
			f.appendText(`Exporting "${file.basename}" to PDF… `);
			const stop = f.createEl('button', { text: 'Stop' });
			stop.addEventListener('click', () => {
				stopped = true;
			});
		});
		const notice = new Notice(message, 0);
		try {
			const options = this.exportOptionsFor(file).options;
			let imagesLeftOut = 0;
			const bytes = await exporter.build(file, options, {
				stopped: () => stopped,
				onImagesLeftOut: (count) => {
					imagesLeftOut = count;
				},
			});
			if (stopped) throw new ExportStoppedError();
			const path = await exporter.save(file, bytes, { folder: this.settings.exportFolder });
			this.noticeLeftOut(imagesLeftOut);
			this.exported(path, { pdf: path, notes: [file.path], options, name: file.basename });
		} catch (e) {
			if (!(e instanceof ExportStoppedError)) throw e;
			new Notice(e.message);
		} finally {
			notice.hide();
		}
	}

	private pdfExporter(): PdfExporter {
		return new PdfExporter(this.app, () => this.settings.exportCss);
	}

	/** The remembered options, changed by the note's own `pdf_` properties (D-37). */
	private exportOptionsFor(file: TFile): NoteExportOptions {
		const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
		return optionsForNote(fm, this.settings.exportOptions, this.settings.exportPresets);
	}

	/**
	 * Export again (D-42): the PDF's notes, with the options it was made with
	 * and their current `pdf_` properties, saved next to it as a new copy.
	 */
	async exportAgain(pdfPath: string): Promise<void> {
		const link = linkFor(this.settings.exports, pdfPath);
		if (!link) throw new Error('This plugin has no record of how this PDF was made, so it can\'t export it again. Export the note instead.');
		const plan = againPlan(link, (p) => this.app.vault.getFileByPath(p) !== null);
		const files = plan.notes.map((p) => this.app.vault.getFileByPath(p)).filter((f): f is TFile => f !== null);
		const exporter = this.pdfExporter();
		let stopped = false;
		const what = files.length === 1 ? `"${files[0]!.basename}"` : `${files.length} notes`;
		const notice = new Notice(
			createFragment((f) => {
				f.appendText(`Exporting ${what} again… `);
				f.createEl('button', { text: 'Stop' }).addEventListener('click', () => {
					stopped = true;
				});
			}),
			0,
		);
		try {
			let bytes: ArrayBuffer | null;
			let options = link.options;
			let imagesLeftOut = 0;
			const onImagesLeftOut = (count: number): void => {
				imagesLeftOut = count;
			};
			if (link.notes.length === 1) {
				const file = files[0]!;
				const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
				options = optionsForNote(fm, link.options, this.settings.exportPresets).options;
				bytes = await exporter.build(file, options, { stopped: () => stopped, onImagesLeftOut });
			} else {
				bytes = await exporter.buildCombined(files, options, plan.name, { headingPerNote: link.headingPerNote ?? true, stopped: () => stopped, onImagesLeftOut });
			}
			if (stopped || !bytes) throw new ExportStoppedError();
			const path = await exporter.saveAs(plan.folder, plan.name, bytes);
			this.noticeLeftOut(imagesLeftOut);
			if (plan.missing.length > 0) {
				new Notice(`Left out ${plan.missing.length === 1 ? 'a note that is' : `${plan.missing.length} notes that are`} no longer in the vault: ${plan.missing.map(basename).join(', ')}.`, 0);
			}
			this.exported(path, { ...link, pdf: path, notes: plan.notes, options });
		} catch (e) {
			if (!(e instanceof ExportStoppedError)) throw e;
			new Notice(e.message);
		} finally {
			notice.hide();
		}
	}

	/** Says, in a notice that stays, how many images an export left out because they were too large (D-44). */
	private noticeLeftOut(imagesLeftOut: number): void {
		const text = leftOutNotice(imagesLeftOut);
		if (text) new Notice(text, 0);
	}

	/** Remembers which notes a saved PDF came from (D-42). */
	private remember(link: NewExportLink, at = new Date().toISOString()): void {
		this.settings.exports = addExportLink(this.settings.exports, { ...link, at });
	}

	/** After a PDF is saved: remember its notes, log it, open it when asked to, and offer the upload. */
	private exported(path: string, link?: NewExportLink): void {
		if (link) this.remember(link);
		this.logActivity({ at: new Date().toISOString(), kind: 'exported', path });
		if (this.settings.openAfterExport) void this.run(() => this.openInNewTab(path));
		void this.afterExport(path);
	}

	/** Opens a vault file in a new tab. Used for **Open after export**. */
	private async openInNewTab(path: string): Promise<void> {
		const file = this.app.vault.getFileByPath(path);
		if (file) await this.app.workspace.getLeaf('tab').openFile(file);
	}

	/** Adds an Activity entry, saves it and redraws the panel. */
	logActivity(entry: ActivityEntry): void {
		this.settings.activity = addActivity(this.settings.activity, entry);
		void this.saveSettings();
		this.refreshViews();
	}

	/** After an export: ask whether to share the new PDF, in a modal, unless the user turned that off. */
	private async afterExport(path: string): Promise<void> {
		if (!this.settings.askUploadAfterExport) {
			new Notice(TEXT.notices.saved(path));
			return;
		}
		if (!this.cloud.isConnected()) {
			const connect = await ConfirmModal.ask(
				this.app,
				'Upload to Lumin?',
				`Your PDF was saved to ${path}. Connect your Lumin account to upload it, or upload it later from the Lumin panel.`,
				'Connect and upload',
				{ cancelText: 'Not now', cta: true, onNever: () => this.stopAskingAfterExport() },
			);
			if (connect) this.openConnectModal(() => void this.share(path, { afterExport: true }));
			return;
		}
		await this.share(path, { afterExport: true });
	}

	/** "Don't show this again" on the offer after an export. Undone in settings. */
	private stopAskingAfterExport(): void {
		this.settings.askUploadAfterExport = false;
		void this.saveSettings();
		new Notice(TEXT.notices.noAskAfterExport);
	}

	/** Upload from the panel: connect first if needed, then the usual confirmation. */
	upload(path: string): void {
		if (!this.cloud.isConnected()) {
			this.openConnectModal(() => void this.share(path));
			return;
		}
		void this.share(path);
	}

	/** Upload several Local PDFs from the panel after one confirmation (D-43). Connects first if needed. */
	uploadMany(paths: string[]): void {
		const go = async (): Promise<void> => {
			const r = await this.run(() => this.cloud.shareMany(paths));
			if (!r) return;
			const n = r.uploaded.length;
			if (!r.confirmed) {
				if (r.skipped.length > 0) new Notice(`Nothing to upload. ${describeLeftOut(r.skipped)}`, 0);
				return;
			}
			const parts = [n === 0 ? 'Nothing was uploaded.' : `Uploaded ${n} ${n === 1 ? 'PDF' : 'PDFs'} to ${r.location ?? 'Lumin'}.`];
			for (const f of r.failed.slice(0, 3)) parts.push(`${basename(f.path)}: ${f.message}`);
			if (r.failed.length > 3) parts.push(`${r.failed.length - 3} more failed.`);
			if (r.notTried.length > 0) parts.push(`Not tried: ${r.notTried.length} more. Upload them again when the problem above is fixed.`);
			new Notice(parts.join(' '), r.failed.length > 0 ? 0 : undefined);
		};
		if (!this.cloud.isConnected()) {
			this.openConnectModal(() => void go());
			return;
		}
		void go();
	}

	async share(path: string, opts: { afterExport?: boolean } = {}): Promise<void> {
		const r = await this.run(() => this.cloud.share(path, opts));
		if (r) new Notice(TEXT.notices.uploaded(this.settings.workspace?.name ?? 'Lumin'));
	}

	/** Upload an edited, already uploaded PDF as a new Lumin document (connects first if needed). */
	newVersion(record: TrackingRecord): void {
		const go = async (): Promise<void> => {
			const current = this.store.forNote(record.notePath) ?? record;
			const r = await this.run(() => this.cloud.uploadNewVersion(current));
			if (r === 'unchanged') new Notice(TEXT.notices.unchanged);
			else if (r) new Notice(TEXT.notices.newVersion);
		};
		if (!this.cloud.isConnected()) {
			this.openConnectModal(() => void go());
			return;
		}
		void go();
	}

	async send(path: string): Promise<void> {
		if (!this.cloud.isConnected()) {
			new Notice(TEXT.notices.connectFirst);
			return;
		}
		const state = this.store.stateOf(path);
		const form = await SendSignatureModal.ask(this.app, path.split('/').pop() ?? path, state === 'local');
		if (!form) return;
		const r = await this.run(() => this.cloud.sendForSignature(path, form));
		if (r) {
			new Notice(`Sent for signature to ${form.signers.length} ${form.signers.length === 1 ? 'signer' : 'signers'}.`);
			this.restartPolling();
		}
	}

	async cancel(r: TrackingRecord): Promise<void> {
		const ok = await ConfirmModal.ask(
			this.app,
			'Cancel signature request?',
			`Signers will no longer be able to sign "${r.title ?? r.sourcePath}". This can't be undone.`,
			'Cancel request',
		);
		if (!ok) return;
		const updated = await this.run(() => this.cloud.cancel(r));
		if (updated) new Notice('Signature request canceled.');
	}

	async refresh(r: TrackingRecord): Promise<void> {
		const next = await this.run(() => this.cloud.refresh(r));
		if (next) new Notice(next.status === r.status ? 'Status is unchanged.' : `Status: ${STATE_LABEL[next.status].toLowerCase()}.`);
	}

	async refreshAll(): Promise<void> {
		const pending = this.cloud.pendingRecords().length;
		if (pending === 0) {
			new Notice('No documents are out for signature.');
			return;
		}
		const res = await this.run(() => this.cloud.refreshAll());
		if (res) {
			const parts = [`Checked ${pending} ${pending === 1 ? 'request' : 'requests'}`, `${res.updated} updated`];
			if (res.failed > 0) parts.push(`${res.failed} failed`);
			new Notice(`${parts.join(', ')}.`);
		}
	}

	async download(r: TrackingRecord): Promise<void> {
		const next = await this.run(() => this.cloud.downloadSigned(r));
		if (next?.signedCopyPath) {
			new Notice(`Signed copy saved to ${next.signedCopyPath}.`);
			await this.openFile(next.signedCopyPath);
		}
	}

	openInLumin(r: TrackingRecord): void {
		if (r.url?.startsWith('https://')) window.open(r.url);
	}

	// ---- view ----------------------------------------------------------------

	private refreshViews(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_LUMIN)) {
			if (leaf.view instanceof LuminView) leaf.view.refreshView();
		}
	}

	protected viewHost(): ViewHost {
		return {
			store: this.store,
			listPdfs: () => listPdfs(this.vaultPort),
			isConnected: () => this.cloud.isConnected(),
			exportLink: (path) => linkFor(this.settings.exports, path),
			activity: () => this.settings.activity,
			clearActivity: () => {
				this.settings.activity = [];
				void this.saveSettings();
				this.refreshViews();
			},
			actions: {
				openFile: (path) => void this.openFile(path),
				upload: (path) => this.upload(path),
				uploadMany: (paths) => this.uploadMany(paths),
				...(canExportPdf() ? { exportAgain: (path: string) => void this.run(() => this.exportAgain(path)) } : {}),
				view: (r) => this.openInLumin(r),
				newVersion: (r) => this.newVersion(r),
				// Without these the panel shows no signing action (D-28).
				...(FEATURES.signing
					? {
							send: (path: string) => void this.send(path),
							cancel: (r: TrackingRecord) => void this.cancel(r),
							refresh: (r: TrackingRecord) => void this.refresh(r),
							refreshAll: () => void this.refreshAll(),
							download: (r: TrackingRecord) => void this.download(r),
						}
					: {}),
			},
			panelOpened: () => this.poller.panelOpened(),
			panelClosed: () => this.poller.panelClosed(),
			onVaultChange: (cb) => {
				const handler = (f: TAbstractFile): void => {
					if (f instanceof TFile && f.extension.toLowerCase() === 'pdf') cb();
				};
				const refs = [
					this.app.vault.on('create', handler),
					this.app.vault.on('delete', handler),
					this.app.vault.on('rename', handler),
					this.app.vault.on('modify', handler),
				];
				return () => refs.forEach((r) => this.app.vault.offref(r));
			},
		};
	}

	async openFile(path: string): Promise<void> {
		const file = this.app.vault.getFileByPath(path);
		if (file) await this.app.workspace.getLeaf(false).openFile(file);
		else new Notice(TEXT.notices.missingFile(basename(path)));
	}

	async activateView(): Promise<void> {
		const { workspace } = this.app;
		let leaf: WorkspaceLeaf | null = workspace.getLeavesOfType(VIEW_TYPE_LUMIN)[0] ?? null;
		if (!leaf) {
			leaf = workspace.getRightLeaf(false);
			if (!leaf) return;
			await leaf.setViewState({ type: VIEW_TYPE_LUMIN, active: true });
		}
		await workspace.revealLeaf(leaf);
	}
}

/** "Left out: a.pdf (already uploaded); b.pdf (no longer in the vault)." */
function describeLeftOut(skipped: ReadonlyArray<{ path: string; reason: string }>): string {
	const shown = skipped.slice(0, 3).map((s) => `${basename(s.path)} (${s.reason})`);
	const more = skipped.length > shown.length ? `, and ${skipped.length - shown.length} more` : '';
	return `Left out: ${shown.join('; ')}${more}.`;
}
