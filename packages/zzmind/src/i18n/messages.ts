import { ja } from './ja';

/** The shape of every language's words: Japanese is the original. */
export type Messages = typeof ja;

/** What the editor shows when the host names no language, and what the tests read. */
export const DEFAULT_MESSAGES: Messages = ja;
