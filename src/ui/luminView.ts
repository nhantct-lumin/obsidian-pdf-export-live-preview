import { ItemView, Menu, type WorkspaceLeaf, debounce, setIcon } from 'obsidian';
import type { TrackingStore } from '../local/trackingStore';
import type { VaultFileInfo } from '../local/vaultPort';
import { type ExportLink, canExportAgain } from '../shared/exportLinks';
import {
	type PanelItem,
	type ZoneFilter,
	buildPanelItems,
	canSelectForUpload,
	countByZone,
	describeItem,
	filterItems,
	opensRequest,
	selectedForUpload,
	viewHint,
	zoneTooltip,
} from '../shared/panelItems';
import { basename } from '../shared/paths';
import { ACTIVITY_ICON, type ActivityEntry, describeActivity, groupByDay, lastUploadOf } from '../shared/activity';
import { canCancel, canDownload, canRefresh, canSend } from '../shared/state';
import type { TrackingRecord } from '../shared/types';
import { TEXT } from '../shared/text';
import { onActivate, rovingTabs } from './keys';

export const VIEW_TYPE_LUMIN = 'lumin-panel';

/** Cloud actions are optional so the view works (read-only) without them. */
export interface ViewActions {
	openFile(path: string): void;
	/** Upload a Local PDF (asks to connect first if needed). */
	upload?(path: string): void;
	/** Upload several Local PDFs after one confirmation. */
	uploadMany?(paths: string[]): void;
	/** Export the PDF's notes again with the options it was made with, as a new copy. */
	exportAgain?(pdfPath: string): void;
	/** Open the uploaded document in Lumin on the web. */
	view?(record: TrackingRecord): void;
	/** Open the signature request in Lumin on the web. Only while signing is on. */
	viewRequest?(record: TrackingRecord): void;
	/** Upload the edited local file as a new Lumin document. */
	newVersion?(record: TrackingRecord): void;
	send?(path: string): void;
	refresh?(record: TrackingRecord): void;
	refreshAll?(): void;
	download?(record: TrackingRecord): void;
	cancel?(record: TrackingRecord): void;
}

export interface ViewHost {
	store: TrackingStore;
	listPdfs(): VaultFileInfo[];
	isConnected(): boolean;
	/** The notes and options a PDF was exported from on this device, or null. */
	exportLink(path: string): ExportLink | null;
	/** False where notes can't be exported, as in the mobile app. */
	canExport(): boolean;
	/** Activity log, newest first. */
	activity(): readonly ActivityEntry[];
	clearActivity(): void;
	actions: ViewActions;
	panelOpened(): void;
	panelClosed(): void;
	/** Fires `cb` when vault files change; returns an unsubscribe function. */
	onVaultChange(cb: () => void): () => void;
}

type Tab = 'files' | 'activity';

const FILTERS: ZoneFilter[] = ['all', 'local', 'uploaded', 'exported'];
const FILTER_LABEL = TEXT.panel.filter;
const FILTER_TIP = TEXT.panel.filterTip;

/**
 * The Lumin panel, in two tabs:
 * - Files: every PDF in the vault, labelled Local or "Last uploaded on …",
 *   with Upload or View as the main action and the rest in a menu.
 * - Activity: what the plugin did, newest first (on this device only).
 */
export class LuminView extends ItemView {
	private tab: Tab = 'files';
	private zone: ZoneFilter = 'all';
	private query = '';
	/** Picking Local PDFs to upload together. */
	private selecting = false;
	private readonly picked = new Set<string>();
	private selectBarEl!: HTMLElement;
	private tabsEl!: HTMLElement;
	private filesEl!: HTMLElement;
	private activityEl!: HTMLElement;
	private toolbarEl!: HTMLElement;
	private listEl!: HTMLElement;
	private readonly cleanups: Array<() => void> = [];
	private readonly requestRender = debounce(() => this.render(), 150, true);

	constructor(
		leaf: WorkspaceLeaf,
		private readonly host: ViewHost,
	) {
		super(leaf);
	}

	getViewType(): string {
		return VIEW_TYPE_LUMIN;
	}

	getDisplayText(): string {
		return TEXT.panel.title;
	}

	getIcon(): string {
		return 'file-signature';
	}

	async onOpen(): Promise<void> {
		this.contentEl.empty();
		this.contentEl.addClass('lumin-view');
		this.tabsEl = this.contentEl.createDiv({ cls: 'lumin-tabs', attr: { role: 'tablist', 'aria-label': TEXT.panel.tabs } });
		this.filesEl = this.contentEl.createDiv({ cls: 'lumin-tabpanel', attr: { role: 'tabpanel', id: 'lumin-tab-files' } });
		this.activityEl = this.contentEl.createDiv({ cls: 'lumin-tabpanel', attr: { role: 'tabpanel', id: 'lumin-tab-activity' } });
		const search = this.filesEl.createEl('input', {
			type: 'search',
			cls: 'lumin-search',
			attr: { placeholder: TEXT.panel.search, 'aria-label': TEXT.panel.search },
		});
		search.addEventListener('input', () => {
			this.query = search.value;
			this.renderList();
		});
		this.toolbarEl = this.filesEl.createDiv({ cls: 'lumin-toolbar' });
		this.listEl = this.filesEl.createDiv({ cls: 'lumin-list', attr: { role: 'list' } });
		this.selectBarEl = this.filesEl.createDiv({ cls: 'lumin-select-bar' });
		this.cleanups.push(this.host.store.onChange(() => this.requestRender()));
		this.cleanups.push(this.host.onVaultChange(() => this.requestRender()));
		this.render();
		this.host.panelOpened();
	}

	async onClose(): Promise<void> {
		for (const c of this.cleanups.splice(0)) c();
		this.host.panelClosed();
	}

	/** Called by the plugin when connection state changes. */
	refreshView(): void {
		this.requestRender();
	}

	private items(): PanelItem[] {
		const log = this.host.activity();
		return buildPanelItems(
			this.host.listPdfs(),
			this.host.store.all(),
			(path) => lastUploadOf(log, path),
			(path) => this.host.exportLink(path),
		);
	}

	private render(): void {
		if (!this.listEl) return;
		this.renderTabs();
		this.filesEl.toggle(this.tab === 'files');
		this.activityEl.toggle(this.tab === 'activity');
		if (this.tab === 'files') {
			this.renderToolbar();
			this.renderList();
		} else {
			this.renderActivity();
		}
	}

	private renderTabs(): void {
		const bar = this.tabsEl;
		bar.empty();
		const tabs: Array<[Tab, string, string]> = [
			['files', TEXT.panel.files, 'files'],
			['activity', TEXT.panel.activity, 'history'],
		];
		const buttons: HTMLElement[] = [];
		for (const [id, label, icon] of tabs) {
			const b = bar.createEl('button', {
				cls: 'lumin-tab',
				attr: { role: 'tab', 'aria-selected': String(this.tab === id), 'aria-controls': `lumin-tab-${id}` },
			});
			b.toggleClass('is-active', this.tab === id);
			setIcon(b.createSpan({ cls: 'lumin-tab-icon' }), icon);
			b.createSpan({ text: label });
			b.addEventListener('click', () => {
				if (this.tab === id) return;
				this.tab = id;
				this.render();
			});
			buttons.push(b);
		}
		rovingTabs(
			buttons,
			tabs.findIndex(([id]) => id === this.tab),
			(i) => {
				this.tab = tabs[i]![0];
				this.render();
			},
			() => this.focusSelected(this.tabsEl),
		);
	}

	/** After the panel is built again, the focus goes back to the selected tab or chip. */
	private focusSelected(bar: HTMLElement): void {
		bar.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
	}

	private renderActivity(): void {
		const el = this.activityEl;
		el.empty();
		const log = this.host.activity();
		if (log.length === 0) {
			el.createDiv({
				cls: 'lumin-empty',
				text: this.host.actions.send
					? TEXT.panel.emptyActivitySigning
					: TEXT.panel.emptyActivity,
			});
			return;
		}
		const head = el.createDiv({ cls: 'lumin-toolbar' });
		head.createSpan({ cls: 'lumin-activity-note', text: TEXT.panel.activityNote });
		const clear = head.createEl('button', { cls: 'clickable-icon lumin-action', attr: { 'aria-label': TEXT.panel.clearActivity } });
		setIcon(clear, 'trash-2');
		clear.addEventListener('click', () => this.host.clearActivity());

		const now = Date.now();
		const list = el.createDiv({ cls: 'lumin-activity' });
		for (const group of groupByDay(log, now)) {
			list.createDiv({ cls: 'lumin-activity-day', text: group.label });
			for (const e of group.entries) {
				const row = list.createDiv({
					cls: `lumin-activity-row is-${e.kind}`,
					attr: { role: 'button', tabindex: '0', 'aria-label': describeActivity(e) },
				});
				setIcon(row.createSpan({ cls: 'lumin-activity-icon' }), ACTIVITY_ICON[e.kind]);
				const body = row.createDiv({ cls: 'lumin-activity-body' });
				body.createDiv({ cls: 'lumin-activity-text', text: describeActivity(e) });
				body.createDiv({
					cls: 'lumin-activity-time',
					text: new Date(e.at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }),
				});
				const open = (): void => this.host.actions.openFile(e.kind === 'downloaded' && e.detail ? e.detail : e.path);
				row.addEventListener('click', open);
				onActivate(row, open);
			}
		}
	}

	private renderToolbar(): void {
		const bar = this.toolbarEl;
		bar.empty();
		const counts = countByZone(this.items());
		const chips = bar.createDiv({ cls: 'lumin-filters', attr: { role: 'tablist', 'aria-label': TEXT.panel.filters } });
		const shown: Array<[ZoneFilter, HTMLElement]> = [];
		for (const f of FILTERS) {
			// Shown once there is something to filter, or while it is the filter in use.
			if (f === 'exported' && counts.exported === 0 && this.zone !== 'exported') continue;
			const b = chips.createEl('button', {
				cls: 'lumin-filter',
				text: `${FILTER_LABEL[f]} ${counts[f]}`,
				attr: { role: 'tab', 'aria-selected': String(this.zone === f), title: FILTER_TIP[f] },
			});
			b.toggleClass('is-active', this.zone === f);
			b.addEventListener('click', () => {
				this.zone = f;
				this.render();
			});
			shown.push([f, b]);
		}
		rovingTabs(
			shown.map(([, b]) => b),
			Math.max(0, shown.findIndex(([f]) => f === this.zone)),
			(i) => {
				this.zone = shown[i]![0];
				this.render();
			},
			() => this.focusSelected(this.toolbarEl),
		);
		const a = this.host.actions;
		const tools = bar.createDiv({ cls: 'lumin-row-actions' });
		if (a.uploadMany && !this.selecting && this.items().some(canSelectForUpload)) {
			const s = tools.createEl('button', { cls: 'clickable-icon lumin-action', attr: { 'aria-label': TEXT.panel.selectToUpload } });
			setIcon(s, 'list-checks');
			s.addEventListener('click', () => {
				this.selecting = true;
				this.picked.clear();
				this.render();
			});
		}
		if (this.host.isConnected() && a.refreshAll) {
			const r = tools.createEl('button', { cls: 'clickable-icon lumin-action', attr: { 'aria-label': TEXT.panel.refresh } });
			setIcon(r, 'refresh-cw');
			r.addEventListener('click', () => a.refreshAll?.());
		}
	}

	private renderList(): void {
		const list = this.listEl;
		list.empty();
		const all = this.items();
		const items = filterItems(all, this.zone, this.query);
		this.renderSelectBar(all, items);
		if (!this.host.isConnected()) {
			list.createDiv({ cls: 'lumin-hint', text: TEXT.panel.localHint });
		}
		if (items.length === 0) {
			const empty =
				all.length === 0
					? this.host.canExport()
						? TEXT.panel.emptyVault
						: TEXT.panel.emptyVaultNoExport
					: this.query
						? TEXT.panel.noMatch
						: this.zone === 'uploaded'
							? TEXT.panel.emptyUploaded
							: this.zone === 'exported'
								? TEXT.panel.emptyExported
								: TEXT.panel.allUploaded;
			list.createDiv({ cls: 'lumin-empty', text: empty });
			return;
		}
		const now = Date.now();
		for (const item of items) this.renderRow(list, item, now);
	}

	/** The bar under the list while picking PDFs to upload: how many, select all, cancel, upload. */
	private renderSelectBar(all: readonly PanelItem[], shown: readonly PanelItem[]): void {
		const bar = this.selectBarEl;
		bar.empty();
		bar.toggle(this.selecting);
		if (!this.selecting) return;
		// Drop picks that were uploaded, moved or deleted meanwhile.
		const still = new Set(selectedForUpload(all, this.picked));
		for (const p of [...this.picked]) if (!still.has(p)) this.picked.delete(p);
		const n = this.picked.size;
		bar.createSpan({ cls: 'lumin-select-count', text: n === 0 ? TEXT.panel.pickToUpload : TEXT.panel.selected(n) });
		const buttons = bar.createDiv({ cls: 'lumin-row-actions' });
		const selectable = shown.filter(canSelectForUpload);
		const allPicked = selectable.length > 0 && selectable.every((i) => this.picked.has(i.path));
		const toggleAll = buttons.createEl('button', { cls: 'lumin-primary', text: allPicked ? TEXT.panel.clear : TEXT.panel.selectAll });
		toggleAll.setAttr('aria-label', allPicked ? TEXT.panel.clearSelection : TEXT.panel.selectAllLabel);
		if (selectable.length === 0) toggleAll.setAttr('disabled', 'true');
		toggleAll.addEventListener('click', () => {
			for (const i of selectable) {
				if (allPicked) this.picked.delete(i.path);
				else this.picked.add(i.path);
			}
			this.render();
		});
		const cancel = buttons.createEl('button', { cls: 'lumin-primary', text: TEXT.panel.cancel });
		cancel.addEventListener('click', () => this.stopSelecting());
		const go = buttons.createEl('button', { cls: 'lumin-primary mod-cta', text: n > 1 ? TEXT.panel.uploadN(n) : TEXT.panel.upload });
		go.setAttr('aria-label', TEXT.panel.uploadNLabel(n));
		if (n === 0) go.setAttr('disabled', 'true');
		go.addEventListener('click', () => {
			const paths = selectedForUpload(this.items(), this.picked);
			if (paths.length === 0) return;
			this.stopSelecting();
			this.host.actions.uploadMany?.(paths);
		});
	}

	private stopSelecting(): void {
		this.selecting = false;
		this.picked.clear();
		this.render();
	}

	private renderRow(list: HTMLElement, item: PanelItem, now: number): void {
		const a = this.host.actions;
		const r = item.record;
		const row = list.createDiv({ cls: `lumin-row is-${item.zone}`, attr: { role: 'listitem' } });
		row.toggleClass('is-missing', item.missing);
		row.toggleClass('is-signed-copy', item.signedCopyOf !== null);
		if (this.selecting) {
			this.renderPickRow(row, item, now);
			return;
		}

		const main = row.createDiv({ cls: 'lumin-row-main', attr: { role: 'button', tabindex: '0', 'aria-label': TEXT.panel.open(item.name) } });
		main.createDiv({ cls: 'lumin-row-title', text: item.name });

		// The label leads the line under the name, so long names get the full width.
		const line = main.createDiv({
			cls: `lumin-row-sub lumin-zone-${item.zone} lumin-state-${item.state}`,
			attr: { title: zoneTooltip(item) },
		});
		line.toggleClass('is-changed', item.change === 'edited');
		setIcon(line.createSpan({ cls: 'lumin-zone-icon' }), item.signedCopyOf !== null ? 'file-check' : item.zone === 'uploaded' ? 'upload' : 'hard-drive');
		line.createSpan({ cls: 'lumin-row-subtext', text: describeItem(item, now) });

		const open = (): void => a.openFile(item.missing && r ? r.notePath : item.path);
		main.addEventListener('click', open);
		onActivate(main, open);

		const actions = row.createDiv({ cls: 'lumin-row-actions' });
		if (r && item.change === 'edited' && r.status !== 'signing' && a.newVersion) {
			const nv = actions.createEl('button', { cls: 'clickable-icon lumin-action lumin-new-version', attr: { 'aria-label': TEXT.panel.newVersion } });
			setIcon(nv, 'file-up');
			nv.addEventListener('click', (e) => {
				e.stopPropagation();
				a.newVersion?.(r);
			});
		}
		if (item.zone === 'local' && item.signedCopyOf === null && a.upload) {
			this.textButton(actions, 'upload', TEXT.panel.upload, TEXT.panel.uploadToLumin, () => a.upload?.(item.path), true);
		} else if (r && a.viewRequest && opensRequest(item)) {
			const hint = TEXT.panelLines.viewRequest;
			const b = this.textButton(actions, 'external-link', TEXT.panel.view, hint, () => a.viewRequest?.(r), false);
			b.setAttr('title', hint);
		} else if (r && a.view) {
			const hint = viewHint(item, now);
			const b = this.textButton(actions, 'external-link', TEXT.panel.view, hint, () => a.view?.(r), false);
			b.setAttr('title', hint);
			if (!r.url) b.setAttr('disabled', 'true');
		}
		const more = actions.createEl('button', { cls: 'clickable-icon lumin-action', attr: { 'aria-label': TEXT.panel.more } });
		setIcon(more, 'more-horizontal');
		more.addEventListener('click', (e) => {
			e.stopPropagation();
			this.menu(item).showAtMouseEvent(e);
		});
	}

	/** A row while picking PDFs to upload: a check box, the name and its line; no actions. */
	private renderPickRow(row: HTMLElement, item: PanelItem, now: number): void {
		const can = canSelectForUpload(item);
		row.addClass('is-picking');
		row.toggleClass('is-disabled', !can);
		const box = row.createEl('input', { type: 'checkbox', cls: 'lumin-row-check' });
		box.checked = this.picked.has(item.path);
		box.disabled = !can;
		box.setAttr('aria-label', can ? TEXT.panel.select(item.name) : TEXT.panel.cantSelect(item.name));
		const main = row.createDiv({ cls: 'lumin-row-main' });
		main.createDiv({ cls: 'lumin-row-title', text: item.name });
		const line = main.createDiv({ cls: `lumin-row-sub lumin-zone-${item.zone}` });
		line.createSpan({ cls: 'lumin-row-subtext', text: can ? describeItem(item, now) : `${describeItem(item, now)} · Use Upload new version` });
		if (!can) return;
		const toggle = (): void => {
			if (this.picked.has(item.path)) this.picked.delete(item.path);
			else this.picked.add(item.path);
			this.render();
		};
		box.addEventListener('change', toggle);
		main.addEventListener('click', toggle);
	}

	private menu(item: PanelItem): Menu {
		const a = this.host.actions;
		const r = item.record;
		const m = new Menu();
		const add = (title: string, icon: string, fn: () => void): void => {
			m.addItem((i) => i.setTitle(title).setIcon(icon).onClick(fn));
		};
		if (!item.missing) add(TEXT.panel.openPdf, 'file', () => a.openFile(item.path));
		const link = item.exported;
		if (link && !item.missing) {
			const notes = link.notes.slice(0, 5);
			for (const n of notes) {
				const name = basename(n).replace(/\.(md|canvas|base)$/i, '');
				add(link.notes.length === 1 ? TEXT.panel.openNote : TEXT.panel.openNoteNamed(name), 'file-text', () => a.openFile(n));
			}
			if (a.exportAgain && canExportAgain(link)) add(TEXT.panel.exportAgain, 'file-output', () => a.exportAgain?.(item.path));
		}
		if (item.signedCopyOf !== null) {
			const original = item.signedCopyOf;
			add(TEXT.panel.openOriginal, 'file', () => a.openFile(original));
		}
		if (a.send && !item.missing && item.signedCopyOf === null && canSend(item.state)) add(TEXT.panel.send, 'pen-line', () => a.send?.(item.path));
		if (r) {
			// Two links once a request exists: the uploaded document and the request.
			if (a.viewRequest && r.requestUrl) {
				if (a.view && r.url) add(TEXT.panel.viewDocument, 'external-link', () => a.view?.(r));
				add(TEXT.panel.viewRequest, 'external-link', () => a.viewRequest?.(r));
			}
			if (a.newVersion && !item.missing) {
				m.addItem((i) => {
					i.setTitle(item.change === 'none' ? TEXT.panel.newVersionNoChanges : TEXT.panel.newVersion)
						.setIcon('file-up')
						.onClick(() => a.newVersion?.(r));
					if (r.status === 'signing') {
						i.setTitle(a.cancel ? TEXT.panel.newVersionCancelFirst : TEXT.panel.newVersionCancelInLumin).setDisabled(true);
					}
				});
			}
			if (a.refresh && canRefresh(r.status)) add(TEXT.panel.refreshOne, 'refresh-cw', () => a.refresh?.(r));
			if (a.download && canDownload(r.status)) add(TEXT.panel.downloadSigned, 'download', () => a.download?.(r));
			if (r.signedCopyPath) add(TEXT.panel.openSigned, 'file-check', () => a.openFile(r.signedCopyPath!));
			if (a.cancel && canCancel(r.status)) add(TEXT.panel.cancelSignature, 'x-circle', () => a.cancel?.(r));
			m.addSeparator();
			add(TEXT.panel.openTracking, 'file-text', () => a.openFile(r.notePath));
		}
		return m;
	}

	private textButton(parent: HTMLElement, icon: string, text: string, label: string, onClick: () => void, cta: boolean): HTMLButtonElement {
		const b = parent.createEl('button', { cls: 'lumin-primary', attr: { 'aria-label': label } });
		b.toggleClass('mod-cta', cta);
		setIcon(b.createSpan({ cls: 'lumin-primary-icon' }), icon);
		b.createSpan({ text });
		b.addEventListener('click', (e) => {
			e.stopPropagation();
			onClick();
		});
		return b;
	}
}
