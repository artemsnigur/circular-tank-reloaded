import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useGameStore } from './gameStore';
import { watchTouchPlay } from './touchPlay';

const initial = useGameStore.getState();
let stop: () => void = () => undefined;

function start(coarse: boolean): void {
  vi.stubGlobal('matchMedia', () => ({ matches: coarse }));
  stop = watchTouchPlay();
}

/** jsdom has no PointerEvent, and only the type is read. */
function press(pointerType: string): void {
  window.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerType }));
}

beforeEach(() => useGameStore.setState(initial, true));
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
});

describe('whether the player is on a touch screen', () => {
  it('starts from the device', () => {
    start(true);
    expect(useGameStore.getState().touchPlay).toBe(true);
    stop();
    start(false);
    expect(useGameStore.getState().touchPlay).toBe(false);
  });

  it('then follows whatever was used last', () => {
    start(false);
    press('touch');
    expect(useGameStore.getState().touchPlay).toBe(true);
    press('mouse');
    expect(useGameStore.getState().touchPlay).toBe(false);
    press('touch');
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
    expect(useGameStore.getState().touchPlay).toBe(false);
  });
});
