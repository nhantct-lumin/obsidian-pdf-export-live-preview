import { TEXT } from '../shared/text';
import { type App, Modal, Setting } from 'obsidian';

export interface TextPromptOptions {
	title: string;
	label: string;
	desc?: string;
	value?: string;
	maxLength?: number;
	confirmText: string;
}

/** Asks for one line of text. Resolves with the text, or null when canceled. */
export class TextPromptModal extends Modal {
	private answered = false;
	private text: string;

	constructor(
		app: App,
		private readonly opts: TextPromptOptions,
		private readonly resolve: (text: string | null) => void,
	) {
		super(app);
		this.text = opts.value ?? '';
	}

	static ask(app: App, opts: TextPromptOptions): Promise<string | null> {
		return new Promise((resolve) => new TextPromptModal(app, opts, resolve).open());
	}

	onOpen(): void {
		this.setTitle(this.opts.title);
		const row = new Setting(this.contentEl).setName(this.opts.label);
		if (this.opts.desc) row.setDesc(this.opts.desc);
		row.addText((t) => {
			if (this.opts.maxLength) t.inputEl.maxLength = this.opts.maxLength;
			t.setValue(this.text).onChange((v) => {
				this.text = v;
			});
			t.inputEl.addEventListener('keydown', (e) => {
				if (e.key === 'Enter' && !e.isComposing) {
					e.preventDefault();
					this.finish(this.text);
				}
			});
			window.setTimeout(() => {
				t.inputEl.focus();
				t.inputEl.select();
			}, 0);
		});
		new Setting(this.contentEl)
			.addButton((b) => b.setButtonText(TEXT.common.cancel).onClick(() => this.finish(null)))
			.addButton((b) => b.setButtonText(this.opts.confirmText).setCta().onClick(() => this.finish(this.text)));
	}

	onClose(): void {
		this.finish(null);
		this.contentEl.empty();
	}

	private finish(text: string | null): void {
		if (this.answered) return;
		this.answered = true;
		this.resolve(text);
		this.close();
	}
}
