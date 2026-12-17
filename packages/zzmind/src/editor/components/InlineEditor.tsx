import { useMessages } from '../../i18n/react';
import { useEffect, useRef } from 'react';
import type { InlineBox, InlineNext } from '../model/inline-edit';
import './inline-editor.css';

interface Props {
  box: InlineBox;
  /** An emphasized node drawn in bold: typed in bold too, so the lines break where they will. */
  bold?: boolean;
  value: string;
  onChange: (value: string) => void;
  /**
   * `child` (Tab) or `sibling-before` (Shift+Tab) asks to add a node next to the committed one
   * and keep typing.
   */
  onCommit: (next?: InlineNext) => void;
  onCancel: () => void;
}

/**
 * Textarea laid over the node being edited. Keys and pointer presses stay here so the map's
 * shortcuts and pan gesture do not fire while typing. Each mount ends exactly once: by Enter,
 * Tab, Esc or losing focus.
 */
export function InlineEditor({ box, bold = false, value, onChange, onCommit, onCancel }: Props) {
  const m = useMessages();
  const ref = useRef<HTMLTextAreaElement>(null);
  const ended = useRef(false);
  const end = (finish: () => void) => {
    if (ended.current) return;
    ended.current = true;
    finish();
  };

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  return (
    <textarea
      ref={ref}
      className="inline-editor"
      aria-label={m.screen.nodeText}
      rows={1}
      spellCheck={false}
      value={value}
      style={{
        left: box.left,
        top: box.top,
        width: box.width,
        height: box.height,
        fontSize: box.fontSize,
        fontWeight: bold ? 'bold' : undefined,
        lineHeight: `${box.lineHeight}px`,
        textAlign: box.align,
      }}
      onChange={(event) => onChange(event.target.value)}
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        // The key Process (keyCode 229): some browsers report IME keys this way without isComposing.
        if (event.nativeEvent.isComposing || event.key === 'Process') return;
        if (event.key === 'Enter' && !event.shiftKey && !event.altKey) {
          event.preventDefault();
          end(() => onCommit());
        } else if (event.key === 'Tab') {
          event.preventDefault();
          end(() => onCommit(event.shiftKey ? 'sibling-before' : 'child'));
        } else if (event.key === 'Escape') {
          event.preventDefault();
          end(onCancel);
        } else if (
          event.key.toLowerCase() === 'f' &&
          (event.ctrlKey || event.metaKey) &&
          !event.altKey
        ) {
          // Ctrl+F does nothing while typing: neither the map's search nor the browser's.
          event.preventDefault();
        }
      }}
      onBlur={() => end(() => onCommit())}
    />
  );
}
