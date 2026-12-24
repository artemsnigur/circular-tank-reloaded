/**
 * A trigger released while the game is paused stays released.
 *
 * Phaser's real `KeyboardPlugin` and the scene's real `setupInput`, joined by
 * the few emitters the plugin listens on. The fault was in the gap between the
 * two: the plugin delivers nothing to a paused scene, so a flag the scene
 * cleared on `keyup` alone was never cleared.
 */
import Phaser from 'phaser';
import { afterEach, describe, expect, it } from 'vitest';

import { moveStick } from '../input/touchInput';
import type { TouchInput } from '../input/touchInput';
import { GameplayScene } from './GameplayScene';

const CODES = { E: 69, SPACE: 32, W: 87 } as const;
type KeyName = keyof typeof CODES;

interface Triggers {
  firePressed: boolean;
  secondaryPressed: boolean;
  setupInput: () => void;
  touch: TouchInput;
  wasd: { W: { isDown: boolean } };
}

let shutdown: (() => void) | null = null;
afterEach(() => {
  shutdown?.();
  shutdown = null;
});

function rig() {
  const { EventEmitter } = Phaser.Events;
  const scene = new GameplayScene();
  const sceneEvents = new EventEmitter();
  const gameEvents = new EventEmitter();
  const pluginEvents = new EventEmitter();
  const managerEvents = new EventEmitter();
  const queue: object[] = [];
  let paused = false;

  const registry = new Map<string, unknown>();
  const game = {
    events: gameEvents,
    registry: {
      get: (key: string) => registry.get(key),
      set: (key: string, value: unknown) => registry.set(key, value),
    },
  };
  const sys = { game, events: sceneEvents, settings: { input: {} }, canInput: () => !paused };
  const inputPlugin = {
    systems: sys,
    scene: { sys },
    manager: {
      events: managerEvents,
      keyboard: { queue, addCapture: () => undefined, removeCapture: () => undefined },
    },
    pluginEvents,
  };

  const keyboard = new Phaser.Input.Keyboard.KeyboardPlugin(
    inputPlugin as unknown as Phaser.Input.InputPlugin,
  );
  pluginEvents.emit('boot');
  pluginEvents.emit('start');
  shutdown = () => pluginEvents.emit('shutdown');

  const image = { setDisplaySize: () => image, setDepth: () => image, setVisible: () => image };
  const pointer = new EventEmitter();
  const input = { keyboard, on: pointer.on.bind(pointer) };
  Object.assign(scene, { game, add: { image: () => image }, input });
  const triggers = scene as unknown as Triggers;
  triggers.setupInput();

  let time = 0;
  const send = (type: 'keydown' | 'keyup', key: KeyName): void => {
    queue.push({ type, keyCode: CODES[key], timeStamp: (time += 1) });
    // `KeyboardManager` announces the event and empties the queue each step,
    // whether or not the scene was in a state to read it.
    managerEvents.emit('process');
    queue.length = 0;
  };

  return {
    triggers,
    press: (key: KeyName) => send('keydown', key),
    release: (key: KeyName) => send('keyup', key),
    pause: () => {
      paused = true;
      sceneEvents.emit('pause');
    },
    resume: () => {
      paused = false;
      sceneEvents.emit('resume');
    },
    blur: () => gameEvents.emit('blur'),
    pointAtArena: () => pointer.emit('pointerdown'),
  };
}

const cases = [
  { key: 'E', held: (t: Triggers) => t.firePressed, other: (t: Triggers) => t.secondaryPressed },
  { key: 'SPACE', held: (t: Triggers) => t.secondaryPressed, other: (t: Triggers) => t.firePressed },
] as const;

describe.each(cases)('$key', ({ key, held, other }) => {
  it('is held from press to release, and is not the other trigger', () => {
    const { triggers, press, release } = rig();
    press(key);
    expect(held(triggers)).toBe(true);
    expect(other(triggers)).toBe(false);
    release(key);
    expect(held(triggers)).toBe(false);
  });

  it('released during a pause, does not fire after it', () => {
    const { triggers, press, release, pause, resume } = rig();
    press(key);
    pause();
    release(key);
    resume();
    expect(held(triggers)).toBe(false);
  });

  it('still held after a pause, resumes at the next auto-repeat', () => {
    // The counterpart: a trigger the pause disabled for good passes the above.
    const { triggers, press, pause, resume } = rig();
    press(key);
    pause();
    resume();
    press(key);
    expect(held(triggers)).toBe(true);
  });

  it('is dropped when the window loses focus', () => {
    // Alt-tab with the key down: the release goes to another window.
    const { triggers, press, blur } = rig();
    press(key);
    blur();
    expect(held(triggers)).toBe(false);
  });
});

it('movement follows the same rule, which is where it came from', () => {
  const { triggers, press, release, pause, resume } = rig();
  press('W');
  expect(triggers.wasd.W.isDown).toBe(true);
  pause();
  release('W');
  resume();
  expect(triggers.wasd.W.isDown).toBe(false);
});

describe('on a touch screen', () => {
  it('the aiming stick is the main trigger and the button the other', () => {
    const { triggers } = rig();
    moveStick(triggers.touch, 'aim', { x: 1, y: 0 });
    expect([triggers.firePressed, triggers.secondaryPressed]).toEqual([true, false]);
    moveStick(triggers.touch, 'aim', { x: 0, y: 0 });
    triggers.touch.secondary = true;
    expect([triggers.firePressed, triggers.secondaryPressed]).toEqual([false, true]);
  });

  it('pointing at the arena takes the aim from the stick', () => {
    const { triggers, pointAtArena } = rig();
    moveStick(triggers.touch, 'aim', { x: 1, y: 0 });
    expect(triggers.touch.aim).toEqual({ x: 1, y: 0 });
    pointAtArena();
    expect(triggers.touch.aim).toBeNull();
  });
});
