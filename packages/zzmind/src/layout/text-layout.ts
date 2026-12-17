import type { WrapMode } from './types';

type Measure = (text: string) => number;

const segmenter = new Intl.Segmenter('ja', { granularity: 'grapheme' });
const opening = /[（［｛〈《「『【([]$/;
const closing = /^[、。，．！？：；）］｝〉》」』】,.!?;:)\]]/;

function wrapGreedy(characters: string[], maxWidth: number, measure: Measure): string[] {
  const rest = [...characters];
  const lines: string[] = [];
  while (rest.length) {
    let end = 0;
    while (end < rest.length && measure(rest.slice(0, end + 1).join('')) <= maxWidth) end++;
    end = Math.max(1, end);
    if (end < rest.length) {
      if (/[A-Za-z0-9]/.test(rest[end - 1] ?? '') && /[A-Za-z0-9]/.test(rest[end] ?? '')) {
        let boundary = end;
        while (boundary > 0 && /[A-Za-z0-9]/.test(rest[boundary - 1] ?? '')) boundary--;
        if (boundary >= end / 2) end = boundary;
      }
      if (end > 1 && opening.test(rest[end - 1] ?? '')) end--;
      while (end < rest.length && closing.test(rest[end] ?? '')) end++;
    }
    lines.push(rest.splice(0, end).join(''));
  }
  return lines;
}

/** Narrowest width that keeps the greedy line count, like CSS `text-wrap: balance`. */
function wrapBalanced(characters: string[], maxWidth: number, measure: Measure): string[] {
  const greedy = wrapGreedy(characters, maxWidth, measure);
  if (greedy.length < 2) return greedy;
  let low = measure(characters.join('')) / greedy.length;
  let high = maxWidth;
  let best = greedy;
  for (let step = 0; step < 12 && high - low > 0.5; step++) {
    const middle = (low + high) / 2;
    const lines = wrapGreedy(characters, middle, measure);
    if (lines.length <= greedy.length) {
      best = lines;
      high = middle;
    } else low = middle;
  }
  return best;
}

/** Preserve explicit newlines; automatic wrapping never changes document text. */
export function wrapText(
  text: string,
  maxWidth: number,
  measure: Measure,
  mode: WrapMode = 'greedy',
): string[] {
  return text.split('\n').flatMap((paragraph) => {
    if (!paragraph) return [''];
    const characters = [...segmenter.segment(paragraph)].map((item) => item.segment);
    return (mode === 'balanced' ? wrapBalanced : wrapGreedy)(characters, maxWidth, measure);
  });
}
