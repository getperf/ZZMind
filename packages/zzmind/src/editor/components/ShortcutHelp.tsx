import { useMessages } from '../../i18n/react';
import { useEffect, useRef } from 'react';
import type { HelpGroup } from '../model/hints';

interface Props {
  groups: HelpGroup[];
  onClose: () => void;
}

/** Every key at once, opened with `?` or from the menu; any key or click closes it. */
export function ShortcutHelp({ groups, onClose }: Props) {
  const m = useMessages();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div
      ref={ref}
      className="shortcut-help"
      role="dialog"
      aria-label={m.actions.help.label}
      tabIndex={-1}
      onKeyDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) onClose();
      }}
      onPointerDown={(event) => {
        event.stopPropagation();
        onClose();
      }}
      onBlur={onClose}
    >
      <div className="help-groups">
        {groups.map((group) => (
          <section key={group.title}>
            <h2>{group.title}</h2>
            <dl>
              {group.hints.map((hint) => (
                <div key={hint.keys + hint.label}>
                  <dt>
                    <kbd>{hint.keys}</kbd>
                  </dt>
                  <dd>{hint.label}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <p className="help-close">{m.help.close}</p>
    </div>
  );
}
