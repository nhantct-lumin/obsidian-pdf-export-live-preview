import { TEXT } from '../shared/text';
import { type App, Modal, Setting, setIcon } from 'obsidian';
import { type SignatureForm, type ValidatedForm, defaultForm, validateForm } from '../shared/signatureForm';

/**
 * Collects the signature request details. Purely local: nothing is sent from
 * here. Submitting hands the form to the UploadGate, which asks for the final
 * confirmation.
 */
export class SendSignatureModal extends Modal {
	private readonly form: SignatureForm;
	private done = false;
	private signersEl!: HTMLElement;
	private errorEl!: HTMLElement;

	constructor(
		app: App,
		private readonly fileName: string,
		private readonly inWorkspace: boolean,
		private readonly resolve: (v: ValidatedForm | null) => void,
	) {
		super(app);
		this.form = defaultForm(fileName.replace(/\.pdf$/i, ''), new Date());
	}

	/** `inWorkspace`: the file was uploaded to the workspace before, so Lumin has a document for it. */
	static ask(app: App, fileName: string, inWorkspace: boolean): Promise<ValidatedForm | null> {
		return new Promise((resolve) => new SendSignatureModal(app, fileName, inWorkspace, resolve).open());
	}

	onOpen(): void {
		const { contentEl } = this;
		this.setTitle(TEXT.signing.title);
		contentEl.createEl('p', {
			cls: 'setting-item-description',
			text: this.inWorkspace
				? TEXT.signing.introUploaded(this.fileName)
				: TEXT.signing.introLocal(this.fileName),
		});

		new Setting(contentEl).setName(TEXT.signing.documentTitle).addText((t) =>
			t.setValue(this.form.title).onChange((v) => (this.form.title = v)),
		);

		new Setting(contentEl)
			.setName(TEXT.signing.signingOrder)
			.setDesc(TEXT.signing.signingOrderDesc)
			.addToggle((t) =>
				t.setValue(this.form.signingOrder).onChange((v) => {
					this.form.signingOrder = v;
					this.renderSigners();
				}),
			);

		new Setting(contentEl).setName(TEXT.signing.signers).setHeading();
		this.signersEl = contentEl.createDiv();
		this.renderSigners();
		new Setting(contentEl).addButton((b) =>
			b.setButtonText(TEXT.signing.addSigner).onClick(() => {
				const next = Math.max(0, ...this.form.signers.map((s) => s.order)) + 1;
				this.form.signers.push({ name: '', email: '', order: this.form.signingOrder ? next : 1 });
				this.renderSigners();
			}),
		);

		new Setting(contentEl).setName(TEXT.signing.dueDate).addText((t) => {
			t.inputEl.type = 'date';
			t.setValue(this.form.dueDate).onChange((v) => (this.form.dueDate = v));
		});

		new Setting(contentEl)
			.setName(TEXT.signing.emailHeading)
			.setDesc(TEXT.signing.emailHeadingDesc)
			.addText((t) => t.setValue(this.form.emailHeading).onChange((v) => (this.form.emailHeading = v)));

		this.errorEl = contentEl.createDiv({ cls: 'lumin-form-error', attr: { role: 'alert' } });

		new Setting(contentEl)
			.addButton((b) => b.setButtonText(TEXT.signing.cancel).onClick(() => this.close()))
			.addButton((b) => b.setButtonText(TEXT.signing.review).setCta().onClick(() => this.submit()));
	}

	private renderSigners(): void {
		this.signersEl.empty();
		this.form.signers.forEach((s, i) => {
			const row = this.signersEl.createDiv({ cls: 'lumin-signer-row' });
			const order = row.createEl('input', { type: 'number', attr: { min: '1', 'aria-label': TEXT.signing.signerOrder(i + 1) } });
			order.value = String(s.order);
			order.disabled = !this.form.signingOrder;
			order.addEventListener('input', () => (s.order = Number(order.value)));
			const name = row.createEl('input', { type: 'text', attr: { placeholder: TEXT.signing.name, 'aria-label': TEXT.signing.signerName(i + 1) } });
			name.value = s.name;
			name.addEventListener('input', () => (s.name = name.value));
			const email = row.createEl('input', {
				type: 'email',
				attr: { placeholder: TEXT.signing.email, 'aria-label': TEXT.signing.signerEmail(i + 1), autocomplete: 'off' },
			});
			email.value = s.email;
			email.addEventListener('input', () => (s.email = email.value));
			const remove = row.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': TEXT.signing.removeSigner(i + 1) } });
			setIcon(remove, 'trash-2');
			remove.disabled = this.form.signers.length === 1;
			remove.addEventListener('click', () => {
				this.form.signers.splice(i, 1);
				this.renderSigners();
			});
		});
	}

	private submit(): void {
		const result = validateForm(this.form, new Date());
		if (!result.ok) {
			this.errorEl.setText(result.errors.join(' '));
			return;
		}
		this.done = true;
		this.resolve(result.value);
		this.close();
	}

	onClose(): void {
		this.contentEl.empty();
		if (!this.done) {
			this.done = true;
			this.resolve(null);
		}
	}
}
