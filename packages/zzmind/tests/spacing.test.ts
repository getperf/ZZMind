import { expect, it } from 'vitest';
import { DEFAULT_SPACING, nearestStep, spacingOptions } from '../src/layout/spacing';

// The interpolation's middle anchor; the toolbar steps no longer include it.
const MIDDLE = { hspace: 25, vspace: 25, overrides: {} };

it('maps spacing anchors to gaps only', () => {
  expect(spacingOptions(MIDDLE)).toEqual({ hgap: 6, vgap: 2 });
  expect(spacingOptions({ ...DEFAULT_SPACING, hspace: 0, vspace: 0 })).toEqual({
    hgap: 4,
    vgap: 1,
  });
  expect(spacingOptions({ ...DEFAULT_SPACING, hspace: 100, vspace: 100 })).toEqual({
    hgap: 24,
    vgap: 12,
  });
});

it('scales gaps with the font size so density stays a ratio to text', () => {
  expect(spacingOptions(MIDDLE, 18)).toEqual({ hgap: 6.8, vgap: 2.3 });
  expect(spacingOptions({ ...DEFAULT_SPACING, hspace: 100, vspace: 100 }, 14)).toEqual({
    hgap: 21,
    vgap: 10.5,
  });
});

it('preserves individual px overrides while the other gap remains linked', () => {
  expect(spacingOptions({ hspace: 100, vspace: 100, overrides: { hgap: 9 } }, 18)).toEqual({
    hgap: 9,
    vgap: 13.5,
  });
});

it('moves horizontal and vertical gaps apart', () => {
  expect(spacingOptions({ ...DEFAULT_SPACING, hspace: 0, vspace: 100 })).toEqual({
    hgap: 4,
    vgap: 12,
  });
  expect(spacingOptions({ ...DEFAULT_SPACING, hspace: 100, vspace: 0 })).toEqual({
    hgap: 24,
    vgap: 1,
  });
});

it('shows a value off the steps as the nearest step', () => {
  expect(nearestStep([0, 25, 50, 100], 25)).toBe(25);
  expect(nearestStep([0, 25, 50, 100], 70)).toBe(50);
  expect(nearestStep([12, 13.75, 16, 18.75], 20)).toBe(18.75);
});

it('starts with a middle horizontal gap and the tightest vertical gap', () => {
  expect(spacingOptions(DEFAULT_SPACING)).toEqual({ hgap: 12, vgap: 1 });
  expect(spacingOptions(DEFAULT_SPACING, 18)).toEqual({ hgap: 13.5, vgap: 1.1 });
});
