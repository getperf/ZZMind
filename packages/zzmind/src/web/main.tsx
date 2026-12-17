import {
  discardMessage,
  keepSaved,
  leftoverToOpen,
  restoreMessage,
  titleOf,
  type RestoreChoice,
} from '../editor/autosave';
import { errorText } from '../i18n/error-text';
import { messagesFor, resolveLocale } from '../i18n/locale';
import type { DraftRecord } from '../platform/contracts';
import { blankDocument } from '../editor/file-session';
import { mountMindMap } from '../editor/mount';
import { createBrowserPlatform, createBrowserTextMeasurer } from '../platform/browser';
import sample from '../../../../data/sample.md?raw';
import './web.css';

const container = window.document.querySelector<HTMLElement>('#app');
if (!container) throw new Error('no #app to start in');
// The web version has no settings: it follows the browser's language.
const m = messagesFor(resolveLocale('auto'));

/** The browser has only two-button questions: open it, else throw it away or keep it for later. */
async function askRestore(draft: DraftRecord, more: number): Promise<RestoreChoice> {
  if (window.confirm(restoreMessage(m, draft, more))) return 'open';
  return window.confirm(discardMessage(m, draft)) ? 'discard' : 'later';
}

async function start(container: HTMLElement) {
  const platform = createBrowserPlatform(container.ownerDocument, m);
  try {
    const measureText = await createBrowserTextMeasurer(container.ownerDocument);
    // Drafts live in this browser's storage; a tab that closed without saving leaves one.
    const draft = await leftoverToOpen(platform.drafts, askRestore);
    const editor = mountMindMap(container, {
      // A new map, kept as a draft once it changes.
      document: blankDocument(m.document),
      // Development starts on the bundled sample, read without a file: saving asks for one.
      ...(draft ? { draft } : { file: { name: 'sample.md', text: sample, link: null } }),
      // A browser page has only the browser's own question to ask with.
      platform: { ...platform, confirm: ({ message }) => Promise.resolve(window.confirm(message)) },
      measureText,
    });
    // Opened files are written only where the browser already allows it (after one Ctrl+S).
    const autosave = keepSaved(editor);
    editor.onFileState((state) => (window.document.title = titleOf(m, state)));
    import.meta.hot?.dispose(() => {
      autosave.cancel();
      editor.dispose();
    });
  } catch (error) {
    platform.dispose();
    container.textContent = errorText(m, error, m.errors.startFailed);
  }
}

void start(container);
