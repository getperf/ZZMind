import { type App, Modal } from 'obsidian';
import type { Question } from 'zzmind';
import { words } from './words';

/** The editor's yes-or-no question as an Obsidian modal: true when the user goes on. */
export function askInModal(app: App, question: Question): Promise<boolean> {
  return new Promise((resolve) => new QuestionModal(app, question, resolve).open());
}

class QuestionModal extends Modal {
  private accepted = false;

  constructor(
    app: App,
    private readonly question: Question,
    private readonly done: (accepted: boolean) => void,
  ) {
    super(app);
  }

  onOpen() {
    this.contentEl.createEl('p', { text: this.question.message });
    const buttons = this.contentEl.createDiv({ cls: 'modal-button-container' });
    const accept = buttons.createEl('button', { cls: 'mod-warning', text: this.question.accept });
    const cancel = buttons.createEl('button', { text: words().plugin.cancel });
    accept.addEventListener('click', () => {
      this.accepted = true;
      this.close();
    });
    cancel.addEventListener('click', () => this.close());
    // Cancel first: Enter keeps the changes rather than throwing them away.
    cancel.focus();
  }

  onClose() {
    this.contentEl.empty();
    this.done(this.accepted);
  }
}
