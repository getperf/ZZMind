import { useEffect, useRef, useState, type RefObject } from 'react';
import type { MainMenuHandle } from '../components/MainMenu';
import type { HintMode } from '../model/hints';

/** How long a hint for a held modifier waits, so Shift+Tab and capitals do not flash it. */
const HOLD_DELAY = 250;
const MODIFIERS: Record<string, HintMode> = {
  Shift: 'shift',
  Alt: 'alt',
  Control: 'ctrl',
  Meta: 'ctrl',
};

interface Options {
  menuRef: RefObject<MainMenuHandle | null>;
  /** Typing into a node: Esc and the menu keys belong to the text box. */
  typing: boolean;
  /** The key list is open: Alt and F10 leave ≡ alone. */
  helpOpen: boolean;
  /** The start list is over the map: Esc closes it. */
  startShown: boolean;
  closeStart: () => void;
}

/**
 * Keys of the editor's frame: Alt pressed and let go alone, or F10, opens ≡; a
 * modifier held a moment switches the hint line to what it does; Esc closes the start list.
 * Returns the held modifier and the capture handlers for the editor's root.
 */
export function useMenuKeys({ menuRef, typing, helpOpen, startShown, closeStart }: Options) {
  const busy = typing || helpOpen;
  const [held, setHeld] = useState<HintMode | null>(null);
  const heldTimer = useRef<number>(undefined);
  /**
   * Alt went down alone and nothing else happened yet: letting it go opens ≡. Any other
   * key, the wheel, a click, the window losing focus or the Alt hint showing call it off.
   */
  const altTap = useRef(false);

  useEffect(() => {
    const reset = () => {
      altTap.current = false;
      window.clearTimeout(heldTimer.current);
      setHeld(null);
    };
    window.addEventListener('blur', reset);
    return () => {
      window.removeEventListener('blur', reset);
      window.clearTimeout(heldTimer.current);
    };
  }, []);

  // The modifier's hint shows once it is held a moment, and goes when it is let go.
  function onKeyDownCapture(event: React.KeyboardEvent) {
    if (
      startShown &&
      !typing &&
      event.key === 'Escape' &&
      !(event.target as Element).closest?.('.main-menu')
    ) {
      event.preventDefault();
      event.stopPropagation();
      closeStart();
      return;
    }
    if (
      !busy &&
      event.key === 'F10' &&
      !event.shiftKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.metaKey
    ) {
      event.preventDefault();
      event.stopPropagation();
      altTap.current = false;
      menuRef.current?.toggleFromKeys();
      return;
    }
    if (event.key === 'Alt') {
      if (!event.repeat)
        altTap.current = !busy && !event.shiftKey && !event.ctrlKey && !event.metaKey;
    } else altTap.current = false;
    const mode = MODIFIERS[event.key];
    // Alt alone would move focus to the browser's menu (Chrome, Firefox on Windows).
    if (event.key === 'Alt') event.preventDefault();
    window.clearTimeout(heldTimer.current);
    if (mode && !event.repeat)
      heldTimer.current = window.setTimeout(() => {
        // Held long enough to read the hint: letting go just hides it.
        if (mode === 'alt') altTap.current = false;
        setHeld(mode);
      }, HOLD_DELAY);
    else if (!mode) setHeld(null);
  }
  function onKeyUpCapture(event: React.KeyboardEvent) {
    if (!MODIFIERS[event.key]) return;
    window.clearTimeout(heldTimer.current);
    setHeld(null);
    if (event.key === 'Alt' && altTap.current) {
      altTap.current = false;
      event.preventDefault();
      if (!busy) menuRef.current?.toggleFromKeys();
    }
  }
  const cancelAltTap = () => {
    altTap.current = false;
  };

  return {
    held,
    handlers: {
      onKeyDownCapture,
      onKeyUpCapture,
      onWheelCapture: cancelAltTap,
      onPointerDownCapture: cancelAltTap,
    },
  };
}
