import { TEXT } from '../shared/text';
import { type App, Modal, Setting } from 'obsidian';

export interface ConfirmOptions {
	cancelText?: string;
	/** Style the confirm button as the main action instead of a warning. */
	cta?: boolean;
	/** Adds a "Don't show this again" button that calls this, then closes like cancel. */
	onNever?: () => void;
}

export const NEVER_TEXT = TEXT.common.never;

/** A plain yes/no dialog for non-upload actions such as canceling a request. */
export class ConfirmModal extends Modal {
	private answered = false;

	constructor(
		app: App,
		private readonly title: string,
		private readonly message: string,
		private readonly confirmText: string,
		private readonly resolve: (ok: boolean) => void,
		private readonly opts: ConfirmOptions = {},
	) {
		super(app);
	}

	static ask(app: App, title: string, message: string, confirmText: string, opts: ConfirmOptions = {}): Promise<boolean> {
		return new Promise((resolve) => new ConfirmModal(app, title, message, confirmText, resolve, opts).open());
	}

	onOpen(): void {
		this.setTitle(this.title);
		this.contentEl.createEl('p', { text: this.message });
		const buttons = new Setting(this.contentEl);
		const onNever = this.opts.onNever;
		if (onNever) {
			buttons.addButton((b) =>
				b.setButtonText(NEVER_TEXT).onClick(() => {
					onNever();
					this.finish(false);
				}),
			);
		}
		buttons
			.addButton((b) => b.setButtonText(this.opts.cancelText ?? TEXT.common.back).onClick(() => this.finish(false)))
			.addButton((b) => {
				b.setButtonText(this.confirmText).onClick(() => this.finish(true));
				if (this.opts.cta) b.setCta();
				else b.setClass('mod-warning');
			});
	}

	private finish(ok: boolean): void {
		if (!this.answered) {
			this.answered = true;
			this.resolve(ok);
		}
		this.close();
	}

	onClose(): void {
		this.contentEl.empty();
		if (!this.answered) {
			this.answered = true;
			this.resolve(false);
		}
	}
}
