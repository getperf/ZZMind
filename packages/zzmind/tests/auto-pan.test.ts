import { describe, expect, it } from 'vitest';
import {
  AutoPanLoop,
  clampPanStep,
  EDGE_BAND_PX,
  edgePanVelocity,
  MAX_PAN_SPEED,
} from '../src/camera/auto-pan';

const size = { width: 800, height: 600 };

describe('edgePanVelocity', () => {
  it('is still away from the edges and at the inner side of the band', () => {
    expect(edgePanVelocity({ x: 400, y: 300 }, size)).toEqual({ x: 0, y: 0 });
    expect(edgePanVelocity({ x: EDGE_BAND_PX, y: 300 }, size)).toEqual({ x: 0, y: 0 });
  });

  it('rises with the square of the depth and stays at the maximum past the edge', () => {
    expect(edgePanVelocity({ x: EDGE_BAND_PX / 2, y: 300 }, size).x).toBeCloseTo(MAX_PAN_SPEED / 4);
    expect(edgePanVelocity({ x: 0, y: 300 }, size).x).toBe(MAX_PAN_SPEED);
    expect(edgePanVelocity({ x: -200, y: 300 }, size).x).toBe(MAX_PAN_SPEED);
  });

  it('moves the camera away from the edge the pointer is at, on both axes', () => {
    expect(edgePanVelocity({ x: 800, y: 600 }, size)).toEqual({
      x: -MAX_PAN_SPEED,
      y: -MAX_PAN_SPEED,
    });
    expect(edgePanVelocity({ x: 0, y: 0 }, size)).toEqual({ x: MAX_PAN_SPEED, y: MAX_PAN_SPEED });
  });

  it('narrows the band in a small viewport', () => {
    // Band 20px (10% of 200): 30px in is outside it.
    expect(edgePanVelocity({ x: 30, y: 100 }, { width: 300, height: 200 })).toEqual({
      x: 0,
      y: 0,
    });
  });
});

describe('clampPanStep', () => {
  // Map 0..1000 x 0..400 at scale 1 in an 800x600 view; band 48px.
  const bounds = { x: 0, y: 0, width: 1000, height: 400 };
  const at = (x: number, y: number) => ({ x, y, scale: 1 });

  it('stops a step once the map edge is an edge band inside the view', () => {
    expect(clampPanStep(at(0, 0), 100, 0, bounds, size).x).toBe(48);
    expect(clampPanStep(at(-100, 0), -200, 0, bounds, size).x).toBe(-248);
    expect(clampPanStep(at(-100, 0), -50, 0, bounds, size).x).toBe(-150);
  });

  it('never pulls the map back when it is already inside: it only stops', () => {
    // The map is 400 tall in a 600 view: neither vertical step moves it.
    expect(clampPanStep(at(0, 100), 0, 50, bounds, size).y).toBe(100);
    expect(clampPanStep(at(0, 100), 0, -50, bounds, size).y).toBe(100);
    expect(clampPanStep(at(200, 0), 30, 0, bounds, size).x).toBe(200);
  });

  it('applies the scale to the bounds', () => {
    expect(clampPanStep({ x: 0, y: 0, scale: 2 }, -2000, 0, bounds, size).x).toBe(800 - 48 - 2000);
  });
});

describe('AutoPanLoop', () => {
  const fakeFrames = () => {
    const queue = new Map<number, (time: number) => void>();
    let next = 1;
    return {
      frames: {
        request: (callback: (time: number) => void) => {
          queue.set(next, callback);
          return next++;
        },
        cancel: (handle: number) => void queue.delete(handle),
      },
      tick(time: number) {
        const callbacks = [...queue.values()];
        queue.clear();
        for (const callback of callbacks) callback(time);
      },
      get pending() {
        return queue.size;
      },
    };
  };

  it('pans by speed times elapsed time, capped for a stalled frame, until stopped', () => {
    const fake = fakeFrames();
    const steps: [number, number][] = [];
    const loop = new AutoPanLoop(
      () => ({ x: 1000, y: -500 }),
      (dx, dy) => steps.push([dx, dy]),
      fake.frames,
    );
    loop.start();
    loop.start();
    expect(fake.pending).toBe(1);
    fake.tick(0);
    fake.tick(16);
    fake.tick(1016);
    expect(steps).toEqual([
      [16, -8],
      [50, -25],
    ]);
    loop.stop();
    expect(loop.running).toBe(false);
    expect(fake.pending).toBe(0);
  });

  it('does not pan while the velocity is zero', () => {
    const fake = fakeFrames();
    let panned = 0;
    const loop = new AutoPanLoop(
      () => ({ x: 0, y: 0 }),
      () => panned++,
      fake.frames,
    );
    loop.start();
    fake.tick(0);
    fake.tick(16);
    expect(panned).toBe(0);
    loop.stop();
  });
});
