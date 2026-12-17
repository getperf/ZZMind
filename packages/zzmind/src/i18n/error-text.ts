import { FormatError } from '../core/format-error';
import { FileChangedError, WriteDeniedError } from '../platform/contracts';
import type { Messages } from './messages';

/**
 * An error in the user's words: the kinds the editor knows by type, else the error's own message
 * (from the host, such as the system's), else `fallback`.
 */
export function errorText(m: Messages, error: unknown, fallback: string): string {
  if (error instanceof FormatError) {
    const text = m.format[error.problem];
    return error.line === undefined ? text : m.format.atLine(error.line, text);
  }
  if (error instanceof FileChangedError) return m.status.changedOutside(error.fileName, false);
  if (error instanceof WriteDeniedError) return m.errors.writeDenied;
  return error instanceof Error && error.message ? error.message : fallback;
}
