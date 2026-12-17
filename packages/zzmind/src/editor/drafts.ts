import { parsePersistent } from '../core/persistent-format';
import type { Messages } from '../i18n/messages';
import type { DraftRecord, DraftStore } from '../platform/contracts';
import type { LoadedMap } from './file-session';

/** How often an open draft is touched, so other windows see it is still in use. */
export const DRAFT_HEARTBEAT = 15_000;
/** A draft not touched for this long was left by a window that is gone (closed by a crash). */
export const DRAFT_STALE = 60_000;

/** Sortable and readable in the draft folder: `20261119-153012-k3f9a`. */
export function newDraftId(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp =
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `${stamp}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Drafts no open window holds, newest first. A store that cannot be read has none. */
export async function leftoverDrafts(
  store: DraftStore | undefined,
  now = Date.now(),
): Promise<DraftRecord[]> {
  if (!store) return [];
  try {
    const drafts = await store.list();
    return drafts
      .filter((draft) => now - draft.updated >= DRAFT_STALE)
      .sort((a, b) => b.updated - a.updated);
  } catch {
    return [];
  }
}

/** A left-over draft to open again: no file yet, and unsaved until it gets one. */
export function loadDraft(draft: DraftRecord): LoadedMap {
  const map = parsePersistent(draft.text);
  return {
    root: map.root,
    file: {
      name: draft.name,
      link: null,
      style: map.style,
      settings: map.settings,
      readOnly: false,
      draft: draft.id,
    },
    note: { kind: 'draft-restored', name: draft.name },
  };
}

/** For the question at start: `無題.md（11/19 15:30）`. */
export const draftLabel = (m: Messages, draft: DraftRecord): string =>
  m.host.draftLabel(draft.name, new Date(draft.updated));
