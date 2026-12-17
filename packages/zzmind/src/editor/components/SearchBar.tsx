import { useEffect, useRef } from 'react';
import { useMessages } from '../../i18n/react';
import './search-bar.css';

interface Props {
  query: string;
  /** 1-based place of the match shown now, or 0 before the first step. */
  at: number;
  total: number;
  onQuery: (query: string) => void;
  onStep: (step: 1 | -1) => void;
  /** Esc: back to the view, selection and folds before the search. */
  onCancel: () => void;
  /**
   * Tab (`refocus`: the map takes the keys), or focus going elsewhere in the window, such as a
   * click on the map: end on the match.
   */
  onKeep: (refocus: boolean) => void;
}

/**
 * The search box over the map. The map does the searching; this box only takes the words
 * and the keys: Enter and Shift+Enter step through the matches, Esc goes back, leaving it ends
 * the search where it is.
 */
export function SearchBar({ query, at, total, onQuery, onStep, onCancel, onKeep }: Props) {
  const m = useMessages();
  const inputRef = useRef<HTMLInputElement>(null);
  // Set once Esc or Tab has ended the search, so the blur that follows does not end it again.
  const ended = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const end = (how: () => void) => {
    if (ended.current) return;
    ended.current = true;
    how();
  };
  const count = !query.trim() ? '' : total ? m.search.count(at, total) : m.search.none;

  return (
    <div className="search-bar" role="search" aria-label={m.search.box}>
      <input
        ref={inputRef}
        type="search"
        value={query}
        placeholder={m.search.placeholder}
        aria-label={m.search.box}
        spellCheck={false}
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={(event) => {
          event.stopPropagation();
          // The key Process (keyCode 229): some browsers report IME keys this way without isComposing.
          if (event.nativeEvent.isComposing || event.key === 'Process') return;
          if (event.key === 'Enter') {
            event.preventDefault();
            onStep(event.shiftKey ? -1 : 1);
          } else if (event.key === 'Escape') {
            event.preventDefault();
            end(onCancel);
          } else if (event.key === 'Tab') {
            event.preventDefault();
            end(() => onKeep(true));
          } else if (
            event.key.toLowerCase() === 'f' &&
            (event.ctrlKey || event.metaKey) &&
            !event.altKey
          ) {
            // Ctrl+F again: the words are selected, ready to be typed over.
            event.preventDefault();
            inputRef.current?.select();
          }
        }}
        onBlur={(event) => {
          // The window losing focus (another app) leaves the search open: focus goes nowhere
          // in the page then. A click on the page that takes no focus still ends it.
          const inPage = event.relatedTarget || event.currentTarget.ownerDocument.hasFocus();
          if (!inPage) return;
          end(() => onKeep(false));
        }}
      />
      <span className="search-count" aria-live="polite">
        {count}
      </span>
      <button
        type="button"
        title={`${m.search.previous} (Shift+Enter)`}
        aria-label={m.search.previous}
        disabled={!total}
        // Keep the focus in the box: a click on a button is not leaving the search.
        onPointerDown={(event) => event.preventDefault()}
        onClick={() => onStep(-1)}
      >
        ↑
      </button>
      <button
        type="button"
        title={`${m.search.next} (Enter)`}
        aria-label={m.search.next}
        disabled={!total}
        onPointerDown={(event) => event.preventDefault()}
        onClick={() => onStep(1)}
      >
        ↓
      </button>
      <button
        type="button"
        title={`${m.search.back} (Esc)`}
        aria-label={m.search.back}
        onPointerDown={(event) => event.preventDefault()}
        onClick={() => end(onCancel)}
      >
        ×
      </button>
    </div>
  );
}
