/**
 * What the on-screen controls send. That the level acts on it is checked by
 * driving the running game; see T299 in the audit.
 */
import { act, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GameEvents } from '../game/events/GameEvents';
import { TOUCH_TUTORIAL_TEXT } from '../game/tutorial/touchTutorial';
import { useGameStore } from '../state/gameStore';
import { TouchControls } from './TouchControls';

const initial = useGameStore.getState();
let sent: unknown[] = [];

beforeEach(() => {
  useGameStore.setState(
    { ...initial, touchPlay: true, secondaryName: 'Mine', equippedWeapons: ['Cannon', 'None'] },
    true,
  );
  sent = [];
  GameEvents.subscribe('ui:touch-stick', ({ stick, x, y }) => sent.push([stick, x, y]));
  GameEvents.subscribe('ui:touch-special', ({ held }) => sent.push(['special', held]));
  GameEvents.subscribe('ui:switch-weapon', () => sent.push(['switch']));
});
afterEach(() => {
  GameEvents.removeAllListeners();
});

/** jsdom has neither PointerEvent nor layout, so both are supplied. */
function touch(type: 'pointerDown' | 'pointerMove' | 'pointerUp', on: Element, id: number, x = 0, y = 0): void {
  on.getBoundingClientRect = () => ({ left: 100, top: 100, width: 200, height: 200 }) as DOMRect;
  const event = createEvent[type](on);
  Object.assign(event, { pointerId: id });
  Object.defineProperties(event, { clientX: { value: x }, clientY: { value: y } });
  fireEvent(on, event);
}

describe('when the controls are up', () => {
  it('only for a finger, and not over a paused or finished level', () => {
    const { container } = render(<TouchControls />);
    expect(container.querySelectorAll('.touch__stick')).toHaveLength(2);

    act(() => useGameStore.setState({ paused: true }));
    expect(container.querySelector('.touch')).toBeNull();
    act(() => useGameStore.setState({ paused: false, touchPlay: false }));
    expect(container.querySelector('.touch')).toBeNull();
  });

  it('has no driving stick on a Tower level, where the tank is fixed', () => {
    act(() => useGameStore.setState({ levelMode: 'Tower' }));
    render(<TouchControls />);
    expect(screen.queryByLabelText('Drive')).toBeNull();
    expect(screen.getByLabelText('Aim and shoot')).toBeTruthy();
  });

  it('offers the other weapon only when there is one', () => {
    render(<TouchControls />);
    expect(screen.queryByLabelText(/Switch to/)).toBeNull();
    act(() => useGameStore.setState({ equippedWeapons: ['Cannon', 'MiniGun'], weaponSlot: 1 }));
    fireEvent.pointerDown(screen.getByLabelText('Switch to MiniGun'));
    expect(sent).toEqual([['switch']]);
  });
});

describe('a stick', () => {
  it('sends where the finger is, from the middle to the rim and no further', () => {
    render(<TouchControls />);
    const stick = screen.getByLabelText('Drive');
    touch('pointerDown', stick, 1, 250, 200);
    touch('pointerMove', stick, 1, 200, 900);
    touch('pointerUp', stick, 1);
    expect(sent).toEqual([
      ['move', 0.5, 0],
      ['move', 0, 1],
      ['move', 0, 0],
    ]);
  });

  it('listens to the finger that took it, and not to another', () => {
    render(<TouchControls />);
    const stick = screen.getByLabelText('Aim and shoot');
    touch('pointerDown', stick, 1, 300, 200);
    touch('pointerDown', stick, 2, 100, 200);
    touch('pointerMove', stick, 2, 100, 200);
    touch('pointerUp', stick, 2);
    expect(sent).toEqual([['aim', 1, 0]]);
  });

  it('lets go when it is taken away with a finger still on it', () => {
    render(<TouchControls />);
    touch('pointerDown', screen.getByLabelText('Aim and shoot'), 1, 300, 200);
    sent = [];
    act(() => useGameStore.setState({ paused: true }));
    expect(sent).toContainEqual(['aim', 0, 0]);
    expect(sent).toContainEqual(['special', false]);
  });

  it('keeps its touches from Phaser, which would fire at them', () => {
    render(<TouchControls />);
    for (const label of ['Drive', 'Aim and shoot', 'Use Mine']) {
      const start = createEvent.touchStart(screen.getByLabelText(label));
      fireEvent(screen.getByLabelText(label), start);
      expect(start.defaultPrevented).toBe(true);
    }
  });
});

it('says how much of the corner the aiming stick takes, for the minimap', () => {
  const heights: number[] = [];
  GameEvents.subscribe('ui:touch-clearance', ({ height }) => heights.push(height));
  const top = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect');
  top.mockReturnValue({ top: window.innerHeight - 200 } as DOMRect);
  render(<TouchControls />);
  act(() => useGameStore.setState({ touchPlay: false }));
  top.mockRestore();
  // 200 and the 8 between them, then the corner is given back.
  expect(heights).toEqual([208, 0]);
});

it('the tutorial step is written out, and goes when the scene does', () => {
  const { container } = render(<TouchControls />);
  expect(container.querySelector('.touch__hint')).toBeNull();
  act(() => useGameStore.getState().setTouchHint(TOUCH_TUTORIAL_TEXT.Move));
  expect(container.querySelector('.touch__hint')?.textContent).toBe('Left stick to move');
  act(() => useGameStore.getState().setActiveScene('LevelSelect'));
  expect(container.querySelector('.touch__hint')).toBeNull();
});

it('the special weapon is held for as long as its button is', () => {
  render(<TouchControls />);
  const button = screen.getByLabelText('Use Mine');
  fireEvent.pointerDown(button);
  fireEvent.pointerUp(button);
  expect(sent).toEqual([
    ['special', true],
    ['special', false],
  ]);
});
