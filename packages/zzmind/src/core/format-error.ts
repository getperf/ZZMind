/**
 * What is wrong with a text that is read as a map (tab text, the persistent format, a code
 * block). Core keeps no wording: the editor turns `problem` and `line` into the user's language
 * (src/i18n). The message is for developers only.
 */
export type FormatProblem =
  /** The front matter has no closing `---`. */
  | 'front-matter-end'
  /** Tab text indented with something other than tabs. */
  | 'tab-indent'
  /** Tab text that goes down more than one level at once. */
  | 'level-skip'
  /** A second top-level item. */
  | 'one-root'
  /** Tab text indented under nothing. */
  | 'no-parent'
  /** A line of the persistent format outside the list. */
  | 'not-list'
  /** No list item at all. */
  | 'no-list'
  /** Tab text with no line. */
  | 'empty';

export class FormatError extends Error {
  constructor(
    readonly problem: FormatProblem,
    /** 1-based line of the problem, when it has one. */
    readonly line?: number,
  ) {
    super(line === undefined ? problem : `line ${line}: ${problem}`);
    this.name = 'FormatError';
  }
}
