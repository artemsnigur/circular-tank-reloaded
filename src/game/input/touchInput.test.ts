import { describe, expect, it } from 'vitest';

import {
  STICK_DEAD_ZONE,
  createTouchInput,
  moveStick,
  stickAimPoint,
  stickDirections,
} from './touchInput';

/** The stick pushed fully towards an angle, clockwise from the right. */
const towards = (degrees: number): { x: number; y: number } => ({
  x: Math.cos((degrees * Math.PI) / 180),
  y: Math.sin((degrees * Math.PI) / 180),
});

const keys = (position: { x: number; y: number }): string =>
  Object.entries(stickDirections(position))
    .filter(([, held]) => held)
    .map(([key]) => key)
    .join('+');

describe('the driving stick, as the four keys', () => {
  it.each([
    [0, 'right'],
    [45, 'down+right'],
    [90, 'down'],
    [135, 'down+left'],
    [180, 'left'],
    [225, 'up+left'],
    [270, 'up'],
    [315, 'up+right'],
  ])('at %i degrees holds %s', (degrees, expected) => {
    expect(keys(towards(degrees))).toBe(expected);
    // Each direction owns 45 degrees, so 22 either side is still it.
    expect(keys(towards(degrees - 22))).toBe(expected);
    expect(keys(towards(degrees + 22))).toBe(expected);
  });

  it('turns only on the angle, not on how far it is pushed', () => {
    expect(keys({ x: 0.2, y: 0.2 })).toBe('down+right');
  });

  it('holds nothing at rest', () => {
    expect(keys({ x: 0, y: 0 })).toBe('');
  });
});

describe('what the sticks do', () => {
  it('the driving stick does not fire, and the aiming one does', () => {
    const input = createTouchInput();
    moveStick(input, 'move', { x: 1, y: 0 });
    expect(input).toEqual({ move: { x: 1, y: 0 }, aim: null, firing: false, secondary: false });

    moveStick(input, 'aim', { x: 0, y: -1 });
    expect(input.firing).toBe(true);
    expect(input.move).toEqual({ x: 1, y: 0 });
  });

  it('letting go stops the tank and the gun, and leaves the turret where it was', () => {
    const input = createTouchInput();
    moveStick(input, 'move', { x: 1, y: 0 });
    moveStick(input, 'aim', { x: 0, y: -1 });
    moveStick(input, 'move', { x: 0, y: 0 });
    moveStick(input, 'aim', { x: 0, y: 0 });
    expect(input).toEqual({ move: { x: 0, y: 0 }, aim: { x: 0, y: -1 }, firing: false, secondary: false });
  });

  it('ignores a thumb resting near the middle', () => {
    const input = createTouchInput();
    const near = { x: STICK_DEAD_ZONE - 0.01, y: 0 };
    moveStick(input, 'move', near);
    moveStick(input, 'aim', near);
    expect(input).toEqual(createTouchInput());

    moveStick(input, 'aim', { x: STICK_DEAD_ZONE + 0.01, y: 0 });
    expect(input.firing).toBe(true);
  });
});

describe('where the aiming stick points', () => {
  const tank = { x: 1000, y: 500 };

  it('reaches half the shorter side of the screen at full stretch', () => {
    expect(stickAimPoint({ x: 1, y: 0 }, tank, { width: 640, height: 1387 })).toEqual({ x: 1320, y: 500 });
    expect(stickAimPoint({ x: 0, y: -1 }, tank, { width: 867, height: 400 })).toEqual({ x: 1000, y: 300 });
  });

  it('and half as far when pushed half way, for a grenade', () => {
    expect(stickAimPoint({ x: 0.5, y: 0 }, tank, { width: 640, height: 1387 })).toEqual({ x: 1160, y: 500 });
  });
});
