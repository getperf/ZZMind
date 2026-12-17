import { DEFAULT_MESSAGES, type Messages } from '../i18n/messages';
import { textFont, type MeasureText } from '../layout/types';
import {
  FileChangedError,
  WriteDeniedError,
  type EditorPlatform,
  type FileLink,
  type OpenedDocument,
  type SaveRequest,
  type TextSource,
} from './contracts';
import { createLocalDrafts } from './local-drafts';

// The File System Access API (Chrome, Edge) is not in TypeScript's DOM types yet.
interface Writable {
  write: (data: string) => Promise<void>;
  close: () => Promise<void>;
}
interface PickedHandle {
  readonly name: string;
  getFile: () => Promise<File>;
  createWritable: () => Promise<Writable>;
  queryPermission?: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState>;
}
interface PickerType {
  description: string;
  accept: Record<string, string[]>;
}
interface PickerWindow {
  showOpenFilePicker?: (options: { types: PickerType[] }) => Promise<PickedHandle[]>;
  showSaveFilePicker?: (options: {
    suggestedName: string;
    types: PickerType[];
  }) => Promise<PickedHandle>;
}

const mapTypes = (m: Messages): PickerType[] => [
  {
    description: m.host.filters.maps,
    accept: { 'text/markdown': ['.md'], 'text/plain': ['.txt'] },
  },
];
const saveTypes = (m: Messages): PickerType[] => [
  { description: m.host.filters.markdown, accept: { 'text/markdown': ['.md'] } },
];

/** A picked file, with the modified time it had when last read or written. */
class BrowserLink implements FileLink {
  constructor(
    readonly name: string,
    readonly handle: PickedHandle,
    readonly stamp: number,
  ) {}
}

const cancelled = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';

/** `m`: the words of the browser's file pickers. */
export function createBrowserPlatform(
  owner: Document,
  m: Messages = DEFAULT_MESSAGES,
): EditorPlatform {
  const pending = new Set<() => void>();
  let disposed = false;
  const picker = (): PickerWindow => (owner.defaultView ?? {}) as PickerWindow;
  const drafts = createLocalDrafts(owner.defaultView);

  /** A file through a temporary `<input type=file>`: read only, no way to write it back. */
  function pickWithInput(accept: string): Promise<File | null> {
    if (disposed) return Promise.resolve(null);
    return new Promise<File | null>((resolve) => {
      const input = owner.createElement('input');
      input.type = 'file';
      input.accept = accept;
      input.hidden = true;
      const finish = (file: File | null) => {
        input.remove();
        pending.delete(cancel);
        resolve(disposed ? null : file);
      };
      const cancel = () => finish(null);
      pending.add(cancel);
      input.oncancel = cancel;
      input.onchange = () => finish(input.files?.[0] ?? null);
      owner.body.append(input);
      input.click();
    });
  }

  async function write(handle: PickedHandle, text: string): Promise<BrowserLink> {
    if (
      handle.requestPermission &&
      (await handle.requestPermission({ mode: 'readwrite' })) !== 'granted'
    )
      throw new WriteDeniedError();
    const writable = await handle.createWritable();
    await writable.write(text);
    await writable.close();
    return new BrowserLink(handle.name, handle, (await handle.getFile()).lastModified);
  }

  function download(text: string, name: string): FileLink {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
    const anchor = owner.createElement('a');
    anchor.href = url;
    anchor.download = name;
    anchor.hidden = true;
    owner.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    // Not a BrowserLink: the next save downloads again.
    return { name };
  }

  return {
    async openTextDocument(): Promise<TextSource | null> {
      const file = await pickWithInput('.txt,text/plain');
      if (!file) return null;
      const text = await file.text();
      return disposed ? null : { name: file.name, text };
    },
    async openDocument(): Promise<OpenedDocument | null> {
      if (disposed) return null;
      const open = picker().showOpenFilePicker;
      if (!open) {
        const file = await pickWithInput('.md,.txt,text/markdown,text/plain');
        if (!file) return null;
        const text = await file.text();
        return disposed ? null : { name: file.name, text, link: null };
      }
      let handle: PickedHandle | undefined;
      try {
        [handle] = await open.call(owner.defaultView, { types: mapTypes(m) });
      } catch (error) {
        if (cancelled(error)) return null;
        throw error;
      }
      if (!handle || disposed) return null;
      const file = await handle.getFile();
      const text = await file.text();
      if (disposed) return null;
      return {
        name: handle.name,
        text,
        link: new BrowserLink(handle.name, handle, file.lastModified),
      };
    },
    async saveDocument({ text, link, suggestedName, overwrite, auto }: SaveRequest) {
      if (disposed) throw new Error('the editor is disposed');
      // An autosave writes only where the browser already lets it, without a prompt or download.
      if (auto) {
        if (!(link instanceof BrowserLink)) return null;
        const granted = await link.handle.queryPermission?.({ mode: 'readwrite' });
        if (granted !== 'granted') return null;
      }
      if (link instanceof BrowserLink) {
        if (!overwrite && (await link.handle.getFile()).lastModified !== link.stamp)
          throw new FileChangedError(link.name);
        return write(link.handle, text);
      }
      const save = picker().showSaveFilePicker;
      if (!save) return download(text, suggestedName);
      let handle: PickedHandle;
      try {
        handle = await save.call(owner.defaultView, { suggestedName, types: saveTypes(m) });
      } catch (error) {
        if (cancelled(error)) return null;
        throw error;
      }
      return write(handle, text);
    },
    async writeClipboard(text) {
      if (disposed) throw new Error('the editor is disposed');
      const clipboard = owner.defaultView?.navigator.clipboard;
      if (!clipboard) throw new Error('no clipboard');
      await clipboard.writeText(text);
    },
    ...(drafts ? { drafts } : {}),
    dispose() {
      disposed = true;
      for (const cancel of [...pending]) cancel();
    },
  };
}

export async function createBrowserTextMeasurer(owner: Document): Promise<MeasureText> {
  await owner.fonts.ready;
  const context = owner.createElement('canvas').getContext('2d');
  if (!context) throw new Error('cannot create a canvas to measure text');
  let current = '';
  return (text, fontSize, bold = false, family) => {
    // Hinting makes widths non-linear in size, so measure at the actual size.
    const font = textFont(fontSize, bold, family);
    if (font !== current) {
      context.font = font;
      current = font;
    }
    return context.measureText(text).width;
  };
}
