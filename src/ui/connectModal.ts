import { TEXT } from '../shared/text';
import { type App, Modal, Setting } from 'obsidian';
import { describeError } from '../cloud/errors';
import type { CachedWorkspace } from '../settings';

/** Asks for an API key, verifies it, and only then stores it (via `connect`). */
export class ConnectModal extends Modal {
	private key = '';

	constructor(
		app: App,
		private readonly connect: (key: string) => Promise<CachedWorkspace>,
		private readonly onConnected: (ws: CachedWorkspace) => void,
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		this.setTitle(TEXT.connect.title);
		contentEl.createEl('p', {
			text: TEXT.connect.intro,
		});
		contentEl.createEl('p', {
			cls: 'setting-item-description',
			text: TEXT.connect.storage,
		});
		const error = contentEl.createDiv({ cls: 'lumin-form-error' });
		let submit: () => Promise<void> = async () => {};

		new Setting(contentEl).setName(TEXT.connect.apiKey).addText((t) => {
			t.inputEl.type = 'password';
			t.inputEl.autocomplete = 'off';
			t.inputEl.addEventListener('keydown', (e) => {
				if (e.key === 'Enter') void submit();
			});
			t.onChange((v) => (this.key = v));
		});

		new Setting(contentEl)
			.addButton((b) => b.setButtonText(TEXT.connect.cancel).onClick(() => this.close()))
			.addButton((b) => {
				b.setButtonText(TEXT.connect.connect).setCta();
				submit = async () => {
					if (this.key.trim() === '') {
						error.setText(TEXT.connect.enterKey);
						return;
					}
					b.setDisabled(true).setButtonText(TEXT.connect.checking);
					error.setText('');
					try {
						const ws = await this.connect(this.key);
						this.onConnected(ws);
						this.close();
					} catch (e) {
						error.setText(describeError(e));
						b.setDisabled(false).setButtonText(TEXT.connect.connect);
					}
				};
				b.onClick(() => void submit());
			});
	}

	onClose(): void {
		this.key = '';
		this.contentEl.empty();
	}
}
