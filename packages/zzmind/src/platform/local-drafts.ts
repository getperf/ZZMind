import type { DraftRecord, DraftStore } from './contracts';

const PREFIX = 'mindmap-draft:';

/**
 * Drafts in the browser's localStorage, one key per draft. Null when the storage is blocked (a
 * private window, site data turned off): the editor then keeps no drafts, as before.
 */
export function createLocalDrafts(view: Window | null): DraftStore | null {
  let storage: Storage;
  try {
    if (!view) return null;
    storage = view.localStorage;
    storage.getItem(PREFIX);
  } catch {
    return null;
  }
  const read = (key: string): DraftRecord | null => {
    try {
      const value = JSON.parse(storage.getItem(key) ?? 'null') as Partial<DraftRecord> | null;
      if (
        typeof value?.name !== 'string' ||
        typeof value.text !== 'string' ||
        typeof value.updated !== 'number'
      )
        return null;
      return {
        id: key.slice(PREFIX.length),
        name: value.name,
        text: value.text,
        updated: value.updated,
      };
    } catch {
      return null;
    }
  };
  const put = (draft: DraftRecord) =>
    storage.setItem(
      PREFIX + draft.id,
      JSON.stringify({ name: draft.name, text: draft.text, updated: draft.updated }),
    );
  return {
    async list() {
      const drafts: DraftRecord[] = [];
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        const draft = key?.startsWith(PREFIX) ? read(key) : null;
        if (draft) drafts.push(draft);
      }
      return drafts;
    },
    async write(draft) {
      put({ ...draft, updated: Date.now() });
    },
    async touch(id) {
      const draft = read(PREFIX + id);
      if (draft) put({ ...draft, updated: Date.now() });
    },
    async remove(id) {
      storage.removeItem(PREFIX + id);
    },
  };
}
