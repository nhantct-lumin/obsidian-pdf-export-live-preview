import { type App, Notice, PluginSettingTab, Setting, type SettingDefinitionItem, normalizePath } from 'obsidian';
import { describeError } from '../cloud/errors';
import { BASE_URLS } from '../cloud/luminClient';
import type LuminPlugin from '../main';
import { FEATURES } from '../shared/features';
import { MAX_PRESET_NAME_LENGTH, deletePreset, renamePreset } from '../shared/exportPresets';
import { cleanFolder } from '../shared/paths';
import { TEXT as UI_TEXT } from '../shared/text';
import { ConfirmModal } from './confirmModal';
import { TextPromptModal } from './textPromptModal';
import {
	DEFAULT_SETTINGS,
	type LuminSettings,
	MAX_EXPORT_CSS_LENGTH,
	MIN_POLL_MINUTES,
	type UploadDestination,
	defaultDestination,
	destinationKey,
	destinationLabel,
} from '../settings';

type Key =
	| 'environment'
	| 'uploadLocation'
	| 'confirmShareUploads'
	| 'askUploadAfterExport'
	| 'pollMinutes'
	| 'trackingFolder'
	| 'signedFolder'
	| 'exportFolder'
	| 'openAfterExport'
	| 'webImages';

const EXPORT_FOLDER_PLACEHOLDER = UI_TEXT.settings.nextToNote;

const TEXT = UI_TEXT.settings;

const SERVER_OPTIONS: Record<string, string> = {
	production: UI_TEXT.settings.production(new URL(BASE_URLS.production).host),
	sandbox: UI_TEXT.settings.sandbox(new URL(BASE_URLS.sandbox).host),
};

function asText(v: unknown): string {
	return typeof v === 'string' ? v.trim() : '';
}

/**
 * Settings tab. Uses declarative definitions on Obsidian 1.13+ (searchable)
 * and falls back to `display()` on 1.11.4–1.12.
 */
export class LuminSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private readonly plugin: LuminPlugin,
	) {
		super(app, plugin);
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				type: 'group',
				heading: UI_TEXT.settings.account,
				items: [
					{ name: UI_TEXT.settings.connection, aliases: ['API key', 'connect', 'disconnect'], render: (setting) => this.renderConnection(setting) },
					{ ...TEXT.server, control: { type: 'dropdown', key: 'environment', options: SERVER_OPTIONS } },
				],
			},
			{
				type: 'group',
				heading: UI_TEXT.settings.exportHeading,
				items: [
					{ ...TEXT.exportFolder, aliases: ['output folder', 'save PDF'], control: { type: 'folder', key: 'exportFolder', placeholder: EXPORT_FOLDER_PLACEHOLDER } },
					{ ...TEXT.openAfterExport, control: { type: 'toggle', key: 'openAfterExport' } },
					{ ...TEXT.webImages, aliases: ['web images', 'download images', 'online images'], control: { type: 'toggle', key: 'webImages' } },
					{ ...TEXT.presets, aliases: ['rename preset', 'delete preset'], render: (setting) => this.renderPresets(setting) },
					{ ...TEXT.css, aliases: ['style', 'stylesheet'], render: (setting) => this.renderCss(setting) },
				],
			},
			{
				type: 'group',
				heading: UI_TEXT.settings.uploads,
				items: [
					{ ...TEXT.location, aliases: ['space', 'save uploads to'], render: (setting) => this.renderLocation(setting) },
					{ ...TEXT.confirm, control: { type: 'toggle', key: 'confirmShareUploads' } },
					{ ...TEXT.afterExport, control: { type: 'toggle', key: 'askUploadAfterExport' } },
					// Status checks and signed copies belong to signing, which is off.
					...(FEATURES.signing
						? [{ ...TEXT.poll, control: { type: 'number' as const, key: 'pollMinutes', min: MIN_POLL_MINUTES, step: 1 } }]
						: []),
				],
			},
			{
				type: 'group',
				heading: UI_TEXT.settings.files,
				items: [
					{ ...TEXT.tracking, control: { type: 'folder', key: 'trackingFolder', placeholder: DEFAULT_SETTINGS.trackingFolder } },
					...(FEATURES.signing
						? [{ ...TEXT.signed, control: { type: 'folder' as const, key: 'signedFolder', placeholder: DEFAULT_SETTINGS.signedFolder } }]
						: []),
				],
			},
		];
	}

	getControlValue(key: string): unknown {
		return this.plugin.settings[key as keyof LuminSettings];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		await this.apply(key as Key, value);
	}

	/** Validates and persists one setting, then runs its side effects. */
	private async apply(key: Key, value: unknown): Promise<void> {
		const s = this.plugin.settings;
		switch (key) {
			case 'environment':
				s.environment = value === 'sandbox' ? 'sandbox' : 'production';
				s.workspace = null; // the cached workspace belongs to the other server
				break;
			case 'uploadLocation': {
				const picked = this.locationChoices().find((d) => destinationKey(d) === value);
				if (picked?.type === 'space' && picked.space) {
					s.uploadLocation = 'space';
					s.defaultSpace = { ...picked.space };
				} else {
					s.uploadLocation = picked?.type === 'personal' ? 'personal' : 'workspace';
				}
				break;
			}
			case 'confirmShareUploads':
				s.confirmShareUploads = value === true;
				break;
			case 'askUploadAfterExport':
				s.askUploadAfterExport = value === true;
				break;
			case 'pollMinutes': {
				const n = Number(value);
				if (!Number.isFinite(n)) return;
				s.pollMinutes = Math.max(MIN_POLL_MINUTES, Math.round(n));
				break;
			}
			case 'trackingFolder': {
				const next = normalizePath(asText(value) || DEFAULT_SETTINGS.trackingFolder);
				if (next === s.trackingFolder) return;
				s.trackingFolder = next;
				await this.plugin.saveSettings();
				await this.plugin.reloadTracking();
				return;
			}
			case 'exportFolder':
				s.exportFolder = cleanFolder(asText(value));
				break;
			case 'openAfterExport':
				s.openAfterExport = value === true;
				break;
			case 'webImages':
				s.webImages = value === true;
				break;
			case 'signedFolder':
				s.signedFolder = normalizePath(asText(value) || DEFAULT_SETTINGS.signedFolder);
				break;
		}
		await this.plugin.saveSettings();
		if (key === 'pollMinutes' || key === 'environment') this.plugin.restartPolling();
	}

	/** Workspace, personal documents, the saved default Space and any Spaces loaded this session. */
	private locationChoices(): UploadDestination[] {
		const s = this.plugin.settings;
		const out: UploadDestination[] = [{ type: 'workspace' }, { type: 'personal' }];
		const spaces = this.plugin.cloud.knownSpaces();
		if (s.defaultSpace && !spaces.some((sp) => sp.id === s.defaultSpace?.id)) spaces.unshift(s.defaultSpace);
		for (const sp of spaces) out.push({ type: 'space', space: sp });
		return out;
	}

	/**
	 * The default location row. Spaces are loaded only when the user clicks
	 * "Load spaces" (or when an upload confirmation fetched them earlier).
	 */
	private renderCss(setting: Setting): void {
		setting.settingEl.addClass('lumin-setting-css');
		setting.addTextArea((t) => {
			t.inputEl.rows = 6;
			t.inputEl.maxLength = MAX_EXPORT_CSS_LENGTH;
			t.inputEl.spellcheck = false;
			t.inputEl.setAttr('aria-label', TEXT.css.name);
			t.setPlaceholder('.lumin-export h1 { color: #1a5fb4; }')
				.setValue(this.plugin.settings.exportCss)
				.onChange(async (v) => {
					this.plugin.settings.exportCss = v.slice(0, MAX_EXPORT_CSS_LENGTH);
					await this.plugin.saveSettings();
				});
		});
	}

	/** Pick a saved export preset, then rename or delete it. */
	private renderPresets(setting: Setting): void {
		let selected = '';
		const draw = (): void => {
			setting.controlEl.empty();
			const list = this.plugin.settings.exportPresets;
			if (list.length === 0) {
				setting.controlEl.createSpan({ cls: 'lumin-muted', text: UI_TEXT.settings.noPresets });
				return;
			}
			if (!list.some((p) => p.name === selected)) selected = list[0]!.name;
			setting.addDropdown((d) => {
				d.selectEl.setAttr('aria-label', UI_TEXT.settings.preset);
				for (const p of list) d.addOption(p.name, p.name);
				d.setValue(selected).onChange((v) => {
					selected = v;
				});
			});
			setting.addExtraButton((b) =>
				b
					.setIcon('pencil')
					.setTooltip(UI_TEXT.settings.renamePreset)
					.onClick(async () => {
						const typed = await TextPromptModal.ask(this.app, {
							title: UI_TEXT.settings.renamePreset,
							label: UI_TEXT.settings.presetName,
							value: selected,
							maxLength: MAX_PRESET_NAME_LENGTH,
							confirmText: UI_TEXT.settings.rename,
						});
						if (typed === null) return;
						const next = renamePreset(this.plugin.settings.exportPresets, selected, typed);
						if (!next) {
							new Notice(typed.trim() === '' ? UI_TEXT.settings.presetNeedsName : UI_TEXT.settings.presetNameTaken);
							return;
						}
						const index = this.plugin.settings.exportPresets.findIndex((p) => p.name === selected);
						this.plugin.settings.exportPresets = next;
						selected = next[index]?.name ?? '';
						await this.plugin.saveSettings();
						draw();
					}),
			);
			setting.addExtraButton((b) =>
				b
					.setIcon('trash-2')
					.setTooltip(UI_TEXT.settings.deletePreset)
					.onClick(async () => {
						const ok = await ConfirmModal.ask(
							this.app,
							UI_TEXT.settings.deletePresetTitle,
							UI_TEXT.settings.deletePresetBody(selected),
							UI_TEXT.settings.delete,
							{ cancelText: UI_TEXT.settings.cancel },
						);
						if (!ok) return;
						this.plugin.settings.exportPresets = deletePreset(this.plugin.settings.exportPresets, selected);
						await this.plugin.saveSettings();
						draw();
					}),
			);
		};
		draw();
	}

	private renderLocation(setting: Setting): void {
		const draw = (): void => {
			setting.controlEl.empty();
			const current = destinationKey(defaultDestination(this.plugin.settings));
			setting.addDropdown((d) => {
				for (const c of this.locationChoices()) d.addOption(destinationKey(c), destinationLabel(c));
				d.setValue(current).onChange(async (v) => {
					await this.apply('uploadLocation', v);
				});
			});
			if (!this.plugin.cloud.isConnected()) return;
			setting.addExtraButton((b) =>
				b
					.setIcon('refresh-cw')
					.setTooltip(UI_TEXT.settings.loadSpaces)
					.onClick(async () => {
						try {
							const spaces = await this.plugin.cloud.listSpaces(true);
							new Notice(spaces.length === 0 ? UI_TEXT.settings.noSpaces : UI_TEXT.settings.foundSpaces(spaces.length));
						} catch (e) {
							new Notice(describeError(e));
						} finally {
							draw();
						}
					}),
			);
		};
		draw();
	}

	/** The connection row redraws itself, so it works in both rendering modes. */
	private renderConnection(setting: Setting): void {
		const draw = (): void => {
			const connected = this.plugin.cloud.isConnected();
			const ws = this.plugin.settings.workspace;
			setting.controlEl.empty();
			setting.setDesc(
				connected
					? UI_TEXT.settings.connected(ws?.name ?? null)
					: UI_TEXT.settings.notConnected,
			);
			if (!connected) {
				setting.addButton((b) =>
					b
						.setButtonText(UI_TEXT.settings.connect)
						.setCta()
						.onClick(() => this.plugin.openConnectModal(draw)),
				);
				return;
			}
			setting.addButton((b) =>
				b.setButtonText(UI_TEXT.settings.testConnection).onClick(async () => {
					b.setDisabled(true);
					try {
						const w = await this.plugin.cloud.testConnection();
						new Notice(UI_TEXT.notices.connected(w.name));
					} catch (e) {
						new Notice(describeError(e));
					} finally {
						draw();
					}
				}),
			);
			setting.addButton((b) =>
				b
					.setButtonText(UI_TEXT.settings.disconnect)
					.setClass('mod-warning')
					.onClick(async () => {
						await this.plugin.disconnect();
						draw();
					}),
			);
		};
		draw();
	}

	/** Fallback for Obsidian versions before 1.13 (no declarative settings). */
	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		const s = this.plugin.settings;

		new Setting(containerEl).setName(UI_TEXT.settings.account).setHeading();
		this.renderConnection(new Setting(containerEl).setName(UI_TEXT.settings.connection));
		new Setting(containerEl)
			.setName(TEXT.server.name)
			.setDesc(TEXT.server.desc)
			.addDropdown((d) => d.addOptions(SERVER_OPTIONS).setValue(s.environment).onChange((v) => this.apply('environment', v)));

		new Setting(containerEl).setName(UI_TEXT.settings.exportHeading).setHeading();
		new Setting(containerEl)
			.setName(TEXT.exportFolder.name)
			.setDesc(TEXT.exportFolder.desc)
			.addText((t) => t.setPlaceholder(EXPORT_FOLDER_PLACEHOLDER).setValue(s.exportFolder).onChange((v) => this.apply('exportFolder', v)));
		new Setting(containerEl)
			.setName(TEXT.openAfterExport.name)
			.setDesc(TEXT.openAfterExport.desc)
			.addToggle((t) => t.setValue(s.openAfterExport).onChange((v) => this.apply('openAfterExport', v)));
		new Setting(containerEl)
			.setName(TEXT.webImages.name)
			.setDesc(TEXT.webImages.desc)
			.addToggle((t) => t.setValue(s.webImages).onChange((v) => this.apply('webImages', v)));
		this.renderPresets(new Setting(containerEl).setName(TEXT.presets.name).setDesc(TEXT.presets.desc));
		this.renderCss(new Setting(containerEl).setName(TEXT.css.name).setDesc(TEXT.css.desc));

		new Setting(containerEl).setName(UI_TEXT.settings.uploads).setHeading();
		this.renderLocation(new Setting(containerEl).setName(TEXT.location.name).setDesc(TEXT.location.desc));
		new Setting(containerEl)
			.setName(TEXT.confirm.name)
			.setDesc(TEXT.confirm.desc)
			.addToggle((t) => t.setValue(s.confirmShareUploads).onChange((v) => this.apply('confirmShareUploads', v)));
		new Setting(containerEl)
			.setName(TEXT.afterExport.name)
			.setDesc(TEXT.afterExport.desc)
			.addToggle((t) => t.setValue(s.askUploadAfterExport).onChange((v) => this.apply('askUploadAfterExport', v)));
		if (FEATURES.signing) {
			new Setting(containerEl)
				.setName(TEXT.poll.name)
				.setDesc(TEXT.poll.desc)
				.addText((t) => {
					t.inputEl.type = 'number';
					t.inputEl.min = String(MIN_POLL_MINUTES);
					t.setValue(String(s.pollMinutes)).onChange((v) => this.apply('pollMinutes', v));
				});
		}

		new Setting(containerEl).setName(UI_TEXT.settings.files).setHeading();
		new Setting(containerEl)
			.setName(TEXT.tracking.name)
			.setDesc(TEXT.tracking.desc)
			.addText((t) => t.setValue(s.trackingFolder).onChange((v) => this.apply('trackingFolder', v)));
		if (FEATURES.signing) {
			new Setting(containerEl)
				.setName(TEXT.signed.name)
				.setDesc(TEXT.signed.desc)
				.addText((t) => t.setValue(s.signedFolder).onChange((v) => this.apply('signedFolder', v)));
		}
	}
}
