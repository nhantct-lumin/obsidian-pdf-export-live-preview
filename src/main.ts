// Must stay the first import: it translates the UI text before any module reads it.
import './language';
import { type Editor, Notice, Platform, Plugin, TAbstractFile, TFile, TFolder, type WorkspaceLeaf, getLinkpath } from 'obsidian';
import { CloudService } from './cloud/cloudService';
import { SecretStorageCredentials } from './cloud/credentials';
import { describeError } from './cloud/errors';
import { LuminClient, MAX_UPLOAD_BYTES, MAX_UPLOAD_BYTES_MOBILE } from './cloud/luminClient';
import { StatusPoller } from './cloud/statusPoller';
import { UploadGate } from './cloud/uploadGate';
import { canExportPdf } from './export/electronPdf';
import { ExportStoppedError, PdfExporter, isExportable } from './export/pdfExporter';
import { PrintTableView } from './export/printTableView';
import { PRINT_TABLE_VIEW } from './shared/baseDocument';
import { ObsidianVaultPort } from './local/obsidianVaultPort';
import { isPdfPath, listPdfs } from './local/pdfIndex';
import { TrackingStore } from './local/trackingStore';
import { type ActivityEntry, addActivity, lastUploadOf, renameInActivity } from './shared/activity';
import { type ExportLink, type NewExportLink, addExportLink, againPlan, dropExportLinks, linkFor, renameInExportLinks, serializeExportLinks } from './shared/exportLinks';
import { basename } from './shared/paths';
import { FEATURES } from './shared/features';
import { leftOutNotice } from './shared/imageBudget';
import { TEXT } from './shared/text';
import { MAX_BATCH_NOTES, sortForExport } from './shared/documentParts';
import { type NoteRef, compiledNotes, folderIndexNote, missingLinks, orderByIndex } from './shared/noteOrder';
import { type NoteExportOptions, optionsForNote } from './shared/noteExportOptions';
import { STATE_LABEL, canCancel, canDownload, canRefresh, canSend, canShare } from './shared/state';
import type { TrackingRecord } from './shared/types';
import { type LuminSettings, SETTINGS_VERSION, sanitizeSettings, unknownFields } from './settings';
import { BatchExportModal, type BatchSource } from './ui/batchExportModal';
import { ConfirmModal } from './ui/confirmModal';
import { ConnectModal } from './ui/connectModal';
import { ExportPdfModal } from './ui/exportPdfModal';
import { LuminView, VIEW_TYPE_LUMIN, type ViewHost } from './ui/luminView';
import { SendSignatureModal } from './ui/sendSignatureModal';
import { LuminSettingTab } from './ui/settingsTab';
import { UploadConfirmModal, UploadManyConfirmModal } from './ui/uploadConfirmModal';

export default class LuminPlugin extends Plugin {
	settings!: LuminSettings;
	/** Fields in data.json this version doesn't know (from a newer version), kept when saving. */
	private otherData: Record<string, unknown> = {};
	/** Whether the print table view is registered with Bases. */
	private printTableRegistered = false;
	vaultPort!: ObsidianVaultPort;
	store!: TrackingStore;
	client!: LuminClient;
	cloud!: CloudService;
	poller!: StatusPoller;

	async onload(): Promise<void> {
		const stored: unknown = await this.loadData();
		this.settings = sanitizeSettings(stored);
		this.otherData = unknownFields(stored);
		this.vaultPort = new ObsidianVaultPort(this.app);
		this.store = new TrackingStore(this.vaultPort, () => this.settings.trackingFolder);

		const credentials = SecretStorageCredentials.fromApp(this.app);
		this.client = new LuminClient({
			apiKey: () => credentials.getApiKey(),
			environment: () => this.settings.environment,
		});
		const gate = new UploadGate(
			(plan) => UploadConfirmModal.ask(this.app, plan, plan.context === 'export' ? () => this.stopAskingAfterExport() : undefined),
			() => ({
				confirmShareUploads: this.settings.confirmShareUploads,
				maxUploadBytes: Platform.isMobileApp ? MAX_UPLOAD_BYTES_MOBILE : MAX_UPLOAD_BYTES,
			}),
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
		this.addRibbonIcon('file-signature', TEXT.notices.ribbon, () => void this.activateView());
		this.addSettingTab(new LuminSettingTab(this.app, this));
		this.registerCommands();
		// So bases print every row. Returns false while the Bases core plugin is off; tried again at export.
		if (canExportPdf()) this.printTableReady();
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
		await this.saveData({ ...this.otherData, ...this.settings, exports: serializeExportLinks(this.settings.exports), dataVersion: SETTINGS_VERSION });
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
			new Notice(TEXT.notices.trackingDeleted(dropped.sourcePath.split('/').pop() ?? dropped.sourcePath));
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
				if (!f || !isExportable(f)) return false;
				// Listed where export can't run too, so the phone says why instead of hiding it.
				if (!canExportPdf()) {
					if (!checking) new Notice(TEXT.errors.desktopOnly);
					return true;
				}
				if (!checking) this.exportPdf(f);
				return true;
			},
		});

		this.addCommand({
			id: 'export-linked-to-pdf',
			name: TEXT.commands.exportLinked,
			checkCallback: (checking) => {
				const f = this.app.workspace.getActiveFile();
				if (!f || f.extension !== 'md' || !canExportPdf()) return false;
				if (!checking) this.exportPdfLinked(f);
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
				if (!f || !isExportable(f) || !canExportPdf()) return false;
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

	/** Send, cancel, refresh and download. Registered only while signing is on. */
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
				const notes = files.filter((f): f is TFile => f instanceof TFile && isExportable(f));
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
							.onClick(() => this.exportPdfMany(notes, file.isRoot() ? this.app.vault.getName() : file.name, this.folderOrder(file, notes))),
					);
					return;
				}
				if (file instanceof TFile && isExportable(file) && canExportPdf()) {
					menu.addItem((i) =>
						i
							.setTitle(TEXT.menus.exportAdvanced)
							.setIcon('file-output')
							.onClick(() => this.exportPdf(file)),
					);
					if (file.extension === 'md' && this.filesOf(compiledNotes(file.path, this.linkedNotes(file), false)).length > 0) {
						menu.addItem((i) =>
							i
								.setTitle(TEXT.menus.exportLinked)
								.setIcon('files')
								.onClick(() => this.exportPdfLinked(file)),
						);
					}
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

	/**
	 * The notes, canvases and bases a note links to or embeds in its text, from
	 * Obsidian's metadata cache. Links in its properties, to headings in the note
	 * itself, and to other kinds of files are left out.
	 */
	private linkedNotes(file: TFile): NoteRef[] {
		const cache = this.app.metadataCache.getFileCache(file);
		const out: NoteRef[] = [];
		const add = (link: string, offset: number, embed: boolean): void => {
			const path = getLinkpath(link);
			if (path === '') return;
			const dest = this.app.metadataCache.getFirstLinkpathDest(path, file.path);
			if (dest ? isExportable(dest) : !/\.[a-z0-9]{2,5}$/i.test(path)) out.push({ path: dest?.path ?? null, offset, embed });
		};
		for (const l of cache?.links ?? []) add(l.link, l.position.start.offset, false);
		for (const e of cache?.embeds ?? []) add(e.link, e.position.start.offset, true);
		return out;
	}

	private filesOf(paths: readonly string[]): TFile[] {
		return paths.map((p) => this.app.vault.getFileByPath(p)).filter((f): f is TFile => f !== null);
	}

	/** The folder's notes in the order of its index note, when it has one that links to them. */
	private folderOrder(folder: TFolder, notes: readonly TFile[]): BatchSource {
		const paths = notes.map((f) => f.path);
		const path = folderIndexNote(folder.isRoot() ? { path: '', name: this.app.vault.getName() } : folder, paths);
		const index = path === null ? null : this.app.vault.getFileByPath(path);
		const order = index ? orderByIndex(paths, index.path, this.linkedNotes(index)) : null;
		return index && order ? { byIndex: { name: index.basename, files: this.filesOf(order) } } : {};
	}

	/** Export an index note and the notes it links to, as one PDF or one each. */
	exportPdfLinked(file: TFile): void {
		const refs = this.linkedNotes(file);
		const notes = (withIndex: boolean): TFile[] => this.filesOf(compiledNotes(file.path, refs, withIndex));
		if (notes(false).length === 0) {
			new Notice(TEXT.notices.noLinkedNotes);
			return;
		}
		this.exportPdfMany(notes(true), file.basename, { index: { file, notes, missing: missingLinks(refs) } });
	}

	/** A record made from an index note, with the notes the index links to now. Any other record as it is. */
	private withCurrentLinks(link: ExportLink): ExportLink {
		const index = link.index === undefined ? null : this.app.vault.getFileByPath(link.index);
		if (!index) return link;
		const notes = compiledNotes(index.path, this.linkedNotes(index), link.withIndex !== false);
		if (notes.length > MAX_BATCH_NOTES) throw new Error(TEXT.batch.tooMany(notes.length, MAX_BATCH_NOTES));
		return notes.length === 0 ? link : { ...link, notes };
	}

	/** Export several notes, from a folder, an index note or a selection in the file explorer. */
	exportPdfMany(files: TFile[], sourceName: string | null, source: BatchSource = {}): void {
		new BatchExportModal(this.app, files, sourceName, this.pdfExporter(), {
			optionsFor: (f) => this.exportOptionsFor(f).options,
			lastOptions: () => this.settings.exportOptions,
			exportFolder: this.settings.exportFolder,
			onDone: (saved, mode, failed, imagesLeftOut, longPageTooLong) => {
				this.noticeLeftOut(imagesLeftOut);
				if (longPageTooLong) this.noticeLongPage(false);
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
		}, source).open();
	}

	/** Export without the window: the last options (and the note's own properties), the note's name, the export folder. */
	private async exportPdfNow(file: TFile): Promise<void> {
		const exporter = this.pdfExporter();
		let stopped = false;
		const message = createFragment((f) => {
			f.appendText(TEXT.notices.exporting(file.basename));
			const stop = f.createEl('button', { text: TEXT.notices.stop });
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
				onLongPage: (fits) => this.noticeLongPage(fits),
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
		return new PdfExporter(
			this.app,
			() => this.settings.exportCss,
			() => this.printTableReady(),
			() => this.settings.webImages,
		);
	}

	/** Whether Bases has the print table view. Registered again when Bases was turned on after the plugin loaded. */
	private printTableReady(): boolean {
		if (!this.printTableRegistered) {
			this.printTableRegistered = this.registerBasesView(PRINT_TABLE_VIEW, {
				name: TEXT.pdf.baseView,
				icon: 'printer',
				factory: (controller, containerEl) => new PrintTableView(controller, containerEl),
			});
		}
		return this.printTableRegistered;
	}

	/** The remembered options, changed by the note's own `pdf_` properties. */
	private exportOptionsFor(file: TFile): NoteExportOptions {
		const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
		return optionsForNote(fm, this.settings.exportOptions, this.settings.exportPresets);
	}

	/**
	 * Export again: the PDF's notes, with the options it was made with
	 * and their current `pdf_` properties, saved next to it as a new copy.
	 */
	async exportAgain(pdfPath: string): Promise<void> {
		const stored = linkFor(this.settings.exports, pdfPath);
		if (!stored) throw new Error(TEXT.notices.noRecord);
		const link = this.withCurrentLinks(stored);
		const plan = againPlan(link, (p) => this.app.vault.getFileByPath(p) !== null);
		const files = plan.notes.map((p) => this.app.vault.getFileByPath(p)).filter((f): f is TFile => f !== null);
		const exporter = this.pdfExporter();
		let stopped = false;
		const what = files.length === 1 ? `"${files[0]!.basename}"` : TEXT.notices.notesCount(files.length);
		const notice = new Notice(
			createFragment((f) => {
				f.appendText(TEXT.notices.exportingAgain(what));
				f.createEl('button', { text: TEXT.notices.stop }).addEventListener('click', () => {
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
			const onLongPage = (fits: boolean): void => this.noticeLongPage(fits);
			if (link.notes.length === 1 && link.index === undefined) {
				const file = files[0]!;
				const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
				options = optionsForNote(fm, link.options, this.settings.exportPresets).options;
				bytes = await exporter.build(file, options, { stopped: () => stopped, onImagesLeftOut, onLongPage });
			} else {
				const main = link.index === undefined ? null : this.app.vault.getFileByPath(link.index);
				if (main) options = { ...optionsForNote(this.app.metadataCache.getFileCache(main)?.frontmatter, link.options, this.settings.exportPresets).options, toc: link.options.toc };
				bytes = await exporter.buildCombined(files, options, plan.name, {
					headingPerNote: link.headingPerNote ?? true,
					stopped: () => stopped,
					onImagesLeftOut,
					onLongPage,
					...(main ? { main } : {}),
				});
			}
			if (stopped || !bytes) throw new ExportStoppedError();
			const path = await exporter.saveAs(plan.folder, plan.name, bytes);
			this.noticeLeftOut(imagesLeftOut);
			if (plan.missing.length > 0) {
				new Notice(TEXT.notices.notesLeftOut(plan.missing.length, plan.missing.map(basename).join(', ')), 0);
			}
			this.exported(path, { ...link, pdf: path, notes: plan.notes, options });
		} catch (e) {
			if (!(e instanceof ExportStoppedError)) throw e;
			new Notice(e.message);
		} finally {
			notice.hide();
		}
	}

	/** Says, in a notice that stays, how many images an export left out because they were too large. */
	private noticeLeftOut(imagesLeftOut: number): void {
		const text = leftOutNotice(imagesLeftOut);
		if (text) new Notice(text, 0);
	}

	/** Says when a PDF asked for on one long page has normal pages instead. */
	private noticeLongPage(fits: boolean): void {
		if (!fits) new Notice(TEXT.notices.longPageTooLong);
	}

	/** Remembers which notes a saved PDF came from. */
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
				TEXT.notices.uploadTitle,
				TEXT.notices.savedConnectToUpload(path),
				TEXT.notices.connectAndUpload,
				{ cancelText: TEXT.notices.notNow, cta: true, onNever: () => this.stopAskingAfterExport() },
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

	/** Upload several Local PDFs from the panel after one confirmation. Connects first if needed. */
	uploadMany(paths: string[]): void {
		const go = async (): Promise<void> => {
			const r = await this.run(() => this.cloud.shareMany(paths));
			if (!r) return;
			const n = r.uploaded.length;
			if (!r.confirmed) {
				if (r.skipped.length > 0) new Notice(TEXT.notices.nothingToUpload(describeLeftOut(r.skipped)), 0);
				return;
			}
			const parts = [n === 0 ? TEXT.notices.nothingUploaded : TEXT.notices.uploadedMany(n, r.location ?? 'Lumin')];
			for (const f of r.failed.slice(0, 3)) parts.push(`${basename(f.path)}: ${f.message}`);
			if (r.failed.length > 3) parts.push(TEXT.notices.moreFailed(r.failed.length - 3));
			if (r.notTried.length > 0) parts.push(TEXT.notices.notTried(r.notTried.length));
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
		const inWorkspace = !!this.store.forSource(path)?.documentId;
		const form = await SendSignatureModal.ask(this.app, path.split('/').pop() ?? path, inWorkspace);
		if (!form) return;
		const r = await this.run(() => this.cloud.sendForSignature(path, form));
		if (r) {
			new Notice(TEXT.notices.sent(form.signers.length));
			this.restartPolling();
		}
	}

	async cancel(r: TrackingRecord): Promise<void> {
		const ok = await ConfirmModal.ask(
			this.app,
			TEXT.notices.cancelSignatureTitle,
			TEXT.notices.cancelSignatureBody(r.title ?? r.sourcePath),
			TEXT.notices.cancelRequest,
		);
		if (!ok) return;
		const updated = await this.run(() => this.cloud.cancel(r));
		if (updated) new Notice(TEXT.notices.canceled);
	}

	async refresh(r: TrackingRecord): Promise<void> {
		const next = await this.run(() => this.cloud.refresh(r));
		if (next) new Notice(next.status === r.status ? TEXT.notices.statusUnchanged : TEXT.notices.status(STATE_LABEL[next.status].toLowerCase()));
	}

	async refreshAll(): Promise<void> {
		const pending = this.cloud.pendingRecords().length;
		if (pending === 0) {
			new Notice(TEXT.notices.nothingPending);
			return;
		}
		const res = await this.run(() => this.cloud.refreshAll());
		if (res) {
			new Notice(TEXT.notices.checked(pending, res.updated, res.failed));
		}
	}

	async download(r: TrackingRecord): Promise<void> {
		const next = await this.run(() => this.cloud.downloadSigned(r));
		if (next?.signedCopyPath) {
			new Notice(TEXT.notices.signedSaved(next.signedCopyPath));
			await this.openFile(next.signedCopyPath);
		}
	}

	openInLumin(r: TrackingRecord): void {
		this.openLink(r.url);
	}

	private openLink(url: string | null): void {
		if (url?.startsWith('https://')) window.open(url);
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
			canExport: () => canExportPdf(),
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
				// Without these the panel shows no signing action.
				...(FEATURES.signing
					? {
							send: (path: string) => void this.send(path),
							viewRequest: (r: TrackingRecord) => this.openLink(r.requestUrl),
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
	return TEXT.notices.leftOutList(shown.join('; '), skipped.length - shown.length);
}
