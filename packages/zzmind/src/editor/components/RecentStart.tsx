import { useMessages } from '../../i18n/react';
import type { RecentFile } from '../../platform/contracts';

interface Props {
  files: RecentFile[];
  onOpen: (file: RecentFile) => void;
  onClose: () => void;
}

/**
 * The files used lately, over the blank map a plain start opens. It
 * never takes focus: the first key, an IME's included, still goes to the map, and the list goes
 * with the first change. ≡ lists the same files for the keyboard.
 */
export function RecentStart({ files, onOpen, onClose }: Props) {
  const m = useMessages();
  return (
    <section className="recent-start" aria-label={m.menu.recent}>
      <header>
        <span>{m.menu.recent}</span>
        <button
          type="button"
          aria-label={m.screen.close}
          title={m.screen.closeEsc}
          onClick={onClose}
        >
          ×
        </button>
      </header>
      <ul>
        {files.map((file) => (
          <li key={file.id}>
            <button type="button" title={file.id} onClick={() => onOpen(file)}>
              <span className="recent-name">{file.name}</span>
              <span className="recent-folder">{file.folder}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
