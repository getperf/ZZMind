import type { DraftRecord, DraftStore } from '../platform/contracts';
import type { Messages } from '../i18n/messages';
import { draftLabel, leftoverDrafts } from './drafts';
import type { FileState, MindMapHandle, SaveOutcome } from './mount';

/** Quiet time after the last change before it is written to the file or the draft. */
const AUTOSAVE_DELAY = 1000;

/**
 * Saves the map a moment after each change: to its file, or to its draft when it has none.
 * Returns `cancel`, for a close that saves at once instead.
 */
export function keepSaved(editor: MindMapHandle): { cancel: () => void } {
  let timer: number | undefined;
  const stop = editor.onChange(() => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void editor.save(), AUTOSAVE_DELAY);
  });
  return {
    cancel() {
      window.clearTimeout(timer);
      stop();
    },
  };
}

export type CloseChoice = 'save' | 'discard' | 'cancel';

/**
 * On close: saves what can be saved without asking, and asks only about a map that could not be
 * kept in a file (`ask`: save as, close without saving, or stay). Resolves whether to close.
 * Closing without saving throws the map's draft away.
 */
export async function saveBeforeClose(
  editor: MindMapHandle,
  ask: (reason: SaveOutcome) => Promise<CloseChoice>,
): Promise<boolean> {
  const outcome = await editor.save({ commitDraft: true });
  if (outcome === 'saved' || outcome === 'clean') return true;
  const choice = await ask(outcome);
  if (choice === 'discard') {
    await editor.discard();
    return true;
  }
  return choice === 'save' && (await editor.save({ saveAs: true })) === 'saved';
}

export type RestoreChoice = 'open' | 'discard' | 'later';

/**
 * At start: offers the newest draft no window holds (left by a crash). `ask` gets the draft and
 * how many more there are (`restoreMessage` words them); 'discard' removes the draft, 'later'
 * leaves it for the next start.
 */
export async function leftoverToOpen(
  store: DraftStore | undefined,
  ask: (draft: DraftRecord, more: number) => Promise<RestoreChoice>,
): Promise<DraftRecord | undefined> {
  const [newest, ...rest] = await leftoverDrafts(store);
  if (!newest || !store) return undefined;
  const choice = await ask(newest, rest.length);
  if (choice === 'open') return newest;
  if (choice === 'discard') await store.remove(newest.id).catch(() => {});
  return undefined;
}

/** The window title: `● 無題.md（下書き） - ZZMind`. */
export function titleOf(m: Messages, { name, dirty, linked }: FileState, app = 'ZZMind'): string {
  return m.host.title(name, dirty, linked, app);
}

/** The question at start, in words every host shows the same way. */
export const restoreMessage = (m: Messages, draft: DraftRecord, more: number): string =>
  m.host.restore(draftLabel(m, draft), more);

/** The second question of a host with only OK and cancel (the web version). */
export const discardMessage = (m: Messages, draft: DraftRecord): string =>
  m.host.discardDraft(draftLabel(m, draft));
