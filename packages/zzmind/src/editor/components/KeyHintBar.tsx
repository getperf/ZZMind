import type { Hint } from '../model/hints';

interface Props {
  /** In priority order: the line drops whole items from the end when narrow. */
  hints: Hint[];
  /** Kept at the end whatever the width: the wheel and the `?` list. */
  tail: Hint[];
  /** A message from the last command, shown ahead of the hints for a while. */
  status: string;
}

const items = (hints: Hint[]) =>
  hints.map((hint) => (
    <span key={hint.keys + hint.label} className="hint">
      <kbd>{hint.keys}</kbd> {hint.label}
      {hint.also && (
        <>
          {' / '}
          <kbd>{hint.also.keys}</kbd> {hint.also.label}
        </>
      )}
    </span>
  ));

/** One line under the map: what the keys do now, with the wheel's meaning always in view. */
export function KeyHintBar({ hints, tail, status }: Props) {
  return (
    <div className="key-hint-bar">
      <p className="hint-keys">
        <span className="status" role="status">
          {status}
        </span>
        {items(hints)}
      </p>
      <p className="hint-tail">{items(tail)}</p>
    </div>
  );
}
