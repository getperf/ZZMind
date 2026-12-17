import { describe, expect, it } from 'vitest';
import { ja } from '../src/i18n/ja';
import { labelWithKey, SHORTCUTS, shortcutFor } from '../src/editor/model/shortcuts';

const key = (k: string, mods: { shift?: boolean; ctrl?: boolean; alt?: boolean } = {}) => ({
  key: k,
  shiftKey: mods.shift ?? false,
  ctrlKey: mods.ctrl ?? false,
  metaKey: false,
  altKey: mods.alt ?? false,
});

describe('shortcut table', () => {
  it('maps Z to the branch and Shift+Z to the whole map', () => {
    expect(shortcutFor(key('z'))).toBe('fit-branch');
    expect(shortcutFor(key('Z', { shift: true }))).toBe('fit');
    // Caps Lock gives "Z" without Shift: still the branch.
    expect(shortcutFor(key('Z'))).toBe('fit-branch');
  });

  it('adds a child with Tab, a sibling above with Shift+Tab and leaves Shift+Enter free', () => {
    expect(shortcutFor(key('Tab'))).toBe('child');
    expect(shortcutFor(key('Tab', { shift: true }))).toBe('sibling-before');
    expect(shortcutFor(key('Enter'))).toBe('sibling');
    expect(shortcutFor(key('Enter', { shift: true }))).toBeUndefined();
  });

  it('opens levels with digits, focuses with Shift+Space and goes to the root with Home', () => {
    expect(shortcutFor(key('1'))).toBe('expand-1');
    expect(shortcutFor(key('9'))).toBe('expand-9');
    expect(shortcutFor(key('0'))).toBe('expand-all');
    expect(shortcutFor(key(' '))).toBe('fold');
    expect(shortcutFor(key(' ', { shift: true }))).toBe('focus');
    expect(shortcutFor(key('Home'))).toBe('root');
  });

  it('starts editing with F2 or Ctrl+Enter, apart from Enter', () => {
    expect(shortcutFor(key('F2'))).toBe('edit');
    expect(shortcutFor(key('Enter', { ctrl: true }))).toBe('edit');
    expect(shortcutFor(key('Enter'))).toBe('sibling');
  });

  it('keeps Ctrl shortcuts apart from the single keys', () => {
    expect(shortcutFor(key('z', { ctrl: true }))).toBe('undo');
    expect(shortcutFor(key('Z', { ctrl: true, shift: true }))).toBe('redo');
    expect(shortcutFor(key('y', { ctrl: true }))).toBe('redo');
    expect(shortcutFor(key('y'))).toBeUndefined();
    expect(shortcutFor(key('z', { alt: true }))).toBeUndefined();
  });

  it('gives each key to one action only', () => {
    const seen = new Set<string>();
    for (const { keys } of SHORTCUTS)
      for (const combo of keys) {
        const id = `${combo.mod ?? false}+${combo.shift ?? false}+${combo.key.toLowerCase()}`;
        expect(seen.has(id)).toBe(false);
        seen.add(id);
      }
  });

  it('labels buttons with their key', () => {
    expect(labelWithKey(ja, 'fit')).toBe('全体表示 (Shift+Z)');
    expect(labelWithKey(ja, 'fit-branch')).toBe('枝に合わせる（続けて広く） (Z)');
    expect(labelWithKey(ja, 'fold')).toBe('折り畳み (Space)');
    expect(labelWithKey(ja, 'duplicate')).toBe('枝を複製');
    expect(labelWithKey(ja, 'copy')).toBe('枝をコピー (Ctrl+C)');
    expect(labelWithKey(ja, 'cut')).toBe('切り取り (Ctrl+X)');
    expect(labelWithKey(ja, 'copy-markdown')).toBe('Markdownとしてコピー');
  });
});
