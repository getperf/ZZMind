import { mountMindMap, type MindMapHandle } from './mount';
import { blankDocument } from './file-session';
import type { DraftRecord, EditorPlatform, OpenedDocument } from '../platform/contracts';
import { createBrowserTextMeasurer } from '../platform/browser';
import { errorText } from '../i18n/error-text';
import { DEFAULT_APP_SETTINGS, messagesOf, type AppSettings } from '../settings/app-settings';

export interface StartOptions {
  platform: EditorPlatform;
  /** A file the host already read (a path on the command line, the file an Obsidian view shows). */
  file?: OpenedDocument;
  /** A draft left by a window that closed without saving it, opened instead of a new map. */
  draft?: DraftRecord;
  /** Focus the map at start: for a window that holds only the map, not an Obsidian view. */
  autoFocus?: boolean;
  /** The user's app settings the host keeps. */
  appSettings?: AppSettings;
  /** The host's languages for the language 自動; the browser's when omitted. */
  languages?: readonly string[];
}

/** The editor as a host starts it: the same mount as the web version, with the host's own platform. */
export async function startEditor(
  container: HTMLElement,
  { platform, file, draft, autoFocus = false, appSettings, languages }: StartOptions,
): Promise<MindMapHandle | null> {
  const messages = messagesOf(appSettings ?? DEFAULT_APP_SETTINGS, languages);
  try {
    const measureText = await createBrowserTextMeasurer(container.ownerDocument);
    return mountMindMap(container, {
      // Without a file, a new map: it is kept as a draft once it changes.
      document: blankDocument(messages.document),
      platform,
      measureText,
      autoFocus,
      ...(appSettings ? { appSettings } : {}),
      ...(languages ? { languages } : {}),
      ...(file ? { file } : {}),
      ...(draft ? { draft } : {}),
    });
  } catch (error) {
    platform.dispose();
    container.textContent = errorText(messages, error, messages.errors.startFailed);
    return null;
  }
}
