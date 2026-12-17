import { useMessages } from '../../i18n/react';
import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type Ref,
} from 'react';
import './context-menu.css';

export interface MainMenuCommand {
  label: string;
  hint?: string;
  /**
   * The access key: one lower-case letter or digit that runs the item while ≡ is open. An item
   * in a submenu keeps its key without the submenu being opened (1〜9: the recent files).
   */
  access?: string;
  /** Shown on hover, e.g. the folder of a recent file. */
  title?: string;
  disabled?: boolean;
  run: () => void;
}

/** A row that opens a list to its right: the recent files. */
export interface MainMenuSubmenu {
  label: string;
  /** Opens the submenu with its first item focused. */
  access?: string;
  submenu: MainMenuCommand[];
}

export type MainMenuItem = MainMenuCommand | MainMenuSubmenu | { heading: string } | '-';

export interface MainMenuHandle {
  /** Alt or F10: opens ≡ with its access keys shown, or closes it. */
  toggleFromKeys: () => void;
}

interface Props {
  items: MainMenuItem[];
  /** Name of the open map, beside the button. */
  name: string;
  dirty: boolean;
  /** Where focus goes when the menu closes without running an item. */
  onClose: () => void;
  ref?: Ref<MainMenuHandle>;
}

/** How long the pointer rests on a submenu row before it opens, as in a desktop menu. */
const HOVER_OPEN_MS = 150;

const isCommand = (item: MainMenuItem): item is MainMenuCommand =>
  typeof item === 'object' && 'run' in item;
const isSubmenu = (item: MainMenuItem): item is MainMenuSubmenu =>
  typeof item === 'object' && 'submenu' in item;

/** ↑↓ round one level's rows: the list's own, not those of an open submenu. */
function step(event: ReactKeyboardEvent<HTMLElement>, level: HTMLElement) {
  const buttons = [
    ...level.querySelectorAll<HTMLButtonElement>(
      ':scope > button:not(:disabled), :scope > .menu-sub > button:not(:disabled)',
    ),
  ];
  const index = buttons.indexOf(event.target as HTMLButtonElement);
  const by = event.key === 'ArrowDown' ? 1 : -1;
  buttons[(index + by + buttons.length) % buttons.length]?.focus();
}

/**
 * The one control left on the minimal map: ≡ opens the file, view and help commands that
 * have no key of their own. Node commands stay on the right-click menu. Long lists (the recent
 * files) sit in submenus: → or Enter opens one, ← or Esc goes back.
 */
export function MainMenu({ items, name, dirty, onClose, ref }: Props) {
  const m = useMessages();
  const [open, setOpen] = useState(false);
  // Opened from the keyboard: the access keys are shown beside the labels.
  const [keyed, setKeyed] = useState(false);
  /** The open submenu, by its row's label, and whether its first item takes focus. */
  const [sub, setSub] = useState<{ label: string; focus: boolean } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<number | null>(null);

  const clearHover = () => {
    if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
    hoverTimer.current = null;
  };
  useEffect(() => clearHover, []);

  useEffect(() => {
    if (open) listRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    else setSub(null);
  }, [open]);

  useEffect(() => {
    if (!sub?.focus) return;
    listRef.current
      ?.querySelector<HTMLButtonElement>('.main-menu-sub-list button:not(:disabled)')
      ?.focus();
  }, [sub]);

  const close = () => {
    clearHover();
    setOpen(false);
    onClose();
  };

  useImperativeHandle(ref, () => ({
    toggleFromKeys() {
      if (open) close();
      else {
        setKeyed(true);
        setOpen(true);
      }
    },
  }));

  const run = (item: MainMenuCommand, owner: Document) => {
    clearHover();
    setOpen(false);
    item.run();
    // The list goes away with the focused item in it, and a confirm dialog hands focus back to
    // that item once it closes: focus then falls to the page body and no key reaches the map.
    // Give it to the map unless the command moved it.
    window.setTimeout(() => {
      const active = owner.activeElement;
      if (!active || active === owner.body) onClose();
    });
  };

  /** Back from a submenu to its row. */
  const leaveSub = (label: string) => {
    setSub(null);
    const rows = listRef.current?.querySelectorAll<HTMLElement>('.menu-sub') ?? [];
    [...rows]
      .find((row) => row.dataset.label === label)
      ?.querySelector<HTMLButtonElement>(':scope > button')
      ?.focus();
  };

  const accessMark = (access: string | undefined) =>
    keyed && access && <span className="menu-access">({access.toUpperCase()})</span>;

  const commandRow = (item: MainMenuCommand) => (
    <button
      key={item.label}
      type="button"
      role="menuitem"
      disabled={item.disabled}
      {...(item.title ? { title: item.title } : {})}
      onClick={(event) => run(item, event.currentTarget.ownerDocument)}
    >
      <span className="menu-label">
        {item.label}
        {accessMark(item.access)}
      </span>
      {item.hint && <kbd>{item.hint}</kbd>}
    </button>
  );

  const submenuRow = (item: MainMenuSubmenu) => {
    const expanded = sub?.label === item.label;
    return (
      <div key={item.label} className="menu-sub" data-label={item.label}>
        <button
          type="button"
          role="menuitem"
          aria-haspopup="menu"
          aria-expanded={expanded}
          onClick={() => {
            clearHover();
            setSub(expanded ? null : { label: item.label, focus: true });
          }}
          onMouseEnter={() => {
            clearHover();
            if (!expanded)
              hoverTimer.current = window.setTimeout(
                () => setSub({ label: item.label, focus: false }),
                HOVER_OPEN_MS,
              );
          }}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowRight') return;
            event.preventDefault();
            event.stopPropagation();
            setSub({ label: item.label, focus: true });
          }}
        >
          <span className="menu-label">
            {item.label}
            {accessMark(item.access)}
          </span>
          <span className="menu-arrow" aria-hidden="true">
            ▸
          </span>
        </button>
        {expanded && (
          <div
            className="map-context-menu main-menu-sub-list"
            role="menu"
            aria-label={item.label}
            onMouseEnter={clearHover}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                event.stopPropagation();
                step(event, event.currentTarget);
              } else if (event.key === 'ArrowLeft' || event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                leaveSub(item.label);
              }
              // Access keys and Tab go on to the list's handler.
            }}
          >
            {item.submenu.map(commandRow)}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="main-menu">
      <button
        type="button"
        className="main-menu-button"
        aria-label={m.menu.button}
        aria-haspopup="menu"
        aria-expanded={open}
        title={m.menu.button}
        onClick={() => {
          if (open) close();
          else {
            setKeyed(false);
            setOpen(true);
          }
        }}
      >
        ≡
      </button>
      <span className="file-name" title={name}>
        {name}
        {dirty && (
          <span className="file-dirty" aria-label={m.menu.unsaved}>
            ●
          </span>
        )}
      </span>
      {open && (
        <div
          ref={listRef}
          className="map-context-menu main-menu-list"
          role="menu"
          onBlur={(event) => {
            const next = event.relatedTarget as Node | null;
            if (!event.currentTarget.parentElement?.contains(next)) setOpen(false);
          }}
          onFocus={(event) => {
            // Moving to another row of the list closes the submenu that was open.
            const target = event.target as HTMLElement;
            if (!sub || target.closest('.main-menu-sub-list')) return;
            if (target.closest<HTMLElement>('.menu-sub')?.dataset.label !== sub.label) setSub(null);
          }}
          onMouseOver={(event) => {
            // The pointer on a plain row of the list closes the open submenu.
            const target = event.target as HTMLElement;
            if (target.closest('.menu-sub') || !target.closest('button')) return;
            clearHover();
            if (sub) setSub(null);
          }}
          onKeyDown={(event) => {
            event.stopPropagation();
            const key =
              !event.ctrlKey && !event.metaKey && !event.altKey && event.key.length === 1
                ? event.key.toLowerCase()
                : '';
            const command = key
              ? items
                  .flatMap((item) =>
                    isSubmenu(item) ? item.submenu : isCommand(item) ? [item] : [],
                  )
                  .find((item) => !item.disabled && item.access === key)
              : undefined;
            const submenu = key
              ? items.filter(isSubmenu).find((item) => item.access === key)
              : undefined;
            if (command) {
              event.preventDefault();
              run(command, event.currentTarget.ownerDocument);
            } else if (submenu) {
              event.preventDefault();
              setSub({ label: submenu.label, focus: true });
            } else if (event.key === 'Escape' || event.key === 'Tab') {
              event.preventDefault();
              close();
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              step(event, event.currentTarget);
            }
          }}
        >
          {items.map((item, index) =>
            item === '-' ? (
              <hr key={`-${index}`} />
            ) : 'heading' in item ? (
              <span key={`h-${item.heading}`} className="menu-heading">
                {item.heading}
              </span>
            ) : isSubmenu(item) ? (
              submenuRow(item)
            ) : (
              commandRow(item)
            ),
          )}
        </div>
      )}
    </div>
  );
}
