/**
 * The FPS readout, end to end from the event bus to the screen.
 *
 * ── Why this is separate from `fpsMeter.test.ts` ──────────────────────────
 * That file proves the arithmetic. This one proves the arithmetic is *reached*
 * — the distinction this project keeps paying for. `isWaveComplete` was ported
 * and tested and nothing called it; `AmmoReadout` was correct and a bad emit
 * unmounted it. A green meter says nothing about a readout on screen.
 *
 * So these drive the real `Hud` through the real bridge, with nothing mocked.
 * What they cannot see is the scene: `GameplayScene` needs Phaser, so the
 * emit itself is pinned by a source-shape test in `fpsMeter.test.ts`, which
 * proves only that the call is written. The last link is the browser.
 */
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { Hud } from './Hud';
import { GameEvents } from '../game/events/GameEvents';
import { attachStoreBridge, detachStoreBridge } from '../state/bridge';
import { useGameStore } from '../state/gameStore';
import { OptionsScreen } from './screens/OptionsScreen';
import { DEFAULT_GAMEPLAY_OPTIONS } from '../game/options/gameplayOptions';

const initial = useGameStore.getState();

beforeEach(() => {
  useGameStore.setState(initial, true);
  attachStoreBridge();
});

afterEach(() => {
  detachStoreBridge();
  GameEvents.removeAllListeners();
});

/** The HUD only renders in gameplay. */
function inGameplay(): void {
  useGameStore.setState({ activeScene: 'Gameplay', phase: 'ready' });
}

describe('the readout on the HUD', () => {
  it('shows nothing at all until a sample arrives', () => {
    inGameplay();
    render(<Hud />);

    // Off is the default, and off must mean *absent* rather than a zero. A
    // readout showing "0 FPS" would look like a bug in the game.
    expect(screen.queryByText(/FPS/)).toBeNull();
    expect(screen.queryByText(/worst/)).toBeNull();
  });

  it('draws the rate and the worst frame once one does', () => {
    inGameplay();
    render(<Hud />);

    act(() => {
      GameEvents.emit('perf:fps', { fps: 144, worstMs: 6.9, hitch: false });
    });

    // Both numbers, because the second is the one the counter exists for.
    expect(screen.getByText('144')).toBeInTheDocument();
    expect(screen.getByText(/worst 6\.9 ms/)).toBeInTheDocument();
  });

  it('goes through the real bridge, not a direct store write', () => {
    /*
     * The wiring assertion. Every other test here would pass if the component
     * read a field some test had set by hand; this one proves the event
     * actually reaches the store, which is the seam that has broken before.
     */
    inGameplay();
    render(<Hud />);

    expect(useGameStore.getState().fps).toBeNull();
    act(() => {
      GameEvents.emit('perf:fps', { fps: 60, worstMs: 16.7, hitch: false });
    });
    expect(useGameStore.getState().fps).toEqual({ fps: 60, worstMs: 16.7, hitch: false });
    expect(screen.getByText('60')).toBeInTheDocument();
  });

  it('clears when the scene sends null, so a dead number cannot linger', () => {
    inGameplay();
    render(<Hud />);

    act(() => {
      GameEvents.emit('perf:fps', { fps: 144, worstMs: 6.9, hitch: false });
    });
    expect(screen.getByText('144')).toBeInTheDocument();

    // `GameplayScene` sends this on shutdown. Without it the last sample would
    // sit on the HUD of the next level looking live.
    act(() => {
      GameEvents.emit('perf:fps', null);
    });
    expect(screen.queryByText('144')).toBeNull();
    expect(screen.queryByText(/worst/)).toBeNull();
  });

  it('marks a hitch, and does not mark a steady window', () => {
    inGameplay();
    const { container } = render(<Hud />);

    act(() => {
      GameEvents.emit('perf:fps', { fps: 140, worstMs: 6.9, hitch: false });
    });
    expect(container.querySelector('.hud-fps')).not.toBeNull();
    expect(container.querySelector('.hud-fps--hitch')).toBeNull();

    // The counterpart on the identical context — without it, a class that was
    // never applied at all would pass the line above.
    act(() => {
      GameEvents.emit('perf:fps', { fps: 140, worstMs: 48, hitch: true });
    });
    expect(container.querySelector('.hud-fps--hitch')).not.toBeNull();
  });

  it('is not drawn outside gameplay', () => {
    // The HUD returns early when the scene is not Gameplay. A readout that
    // survived onto the menu would be measuring a scene it does not belong to.
    useGameStore.setState({ activeScene: 'MainMenu', phase: 'ready' });
    render(<Hud />);
    act(() => {
      GameEvents.emit('perf:fps', { fps: 144, worstMs: 6.9, hitch: false });
    });

    expect(screen.queryByText(/FPS/)).toBeNull();
  });
});

describe('the switch on the options screen', () => {
  beforeEach(() => {
    useGameStore.setState({
      activeScene: 'Options',
      gameplayOptions: { ...DEFAULT_GAMEPLAY_OPTIONS },
    });
  });

  it('offers a Show FPS switch, off by default', () => {
    render(<OptionsScreen />);

    const control = screen.getByRole('switch', { name: /Show FPS/ });
    expect(control).toBeInTheDocument();
    expect(control).toHaveAttribute('aria-checked', 'false');
  });

  it('asks the scene to turn it on, and changes nothing itself', () => {
    /*
     * React emits and the scene owns the store — the boundary rule. So the
     * assertion is on the *event*, and specifically that it is a partial
     * naming only `showFps`: a toggle that sent the whole object would rewrite
     * the other five with values read before something else changed them.
     */
    const changes: unknown[] = [];
    GameEvents.on('ui:set-option', (change) => changes.push(change));

    render(<OptionsScreen />);
    act(() => {
      screen.getByRole('switch', { name: /Show FPS/ }).click();
    });

    expect(changes).toEqual([{ showFps: true }]);
  });

  it('renders the switch on when the store says it is on', () => {
    // The counterpart to the default-off test: the switch reflects the store
    // rather than holding its own state, so a stored `true` must show as on.
    useGameStore.setState({
      gameplayOptions: { ...DEFAULT_GAMEPLAY_OPTIONS, showFps: true },
    });
    render(<OptionsScreen />);

    expect(screen.getByRole('switch', { name: /Show FPS/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });
});
