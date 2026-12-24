/**
 * The two on-screen sticks and the special-weapon button, as the level reads
 * them.
 *
 * The Flash game had a keyboard and a mouse and nothing here comes from it.
 * `ui/TouchControls.tsx` draws the controls and sends their positions over the
 * bus; `GameplayScene` keeps one of these and adds it to the keys and the
 * pointer, so every rule that asks "is the player firing" gets one answer.
 */
import type { DirectionalInput } from '../player/tankMovement';

/** Each axis -1 to 1, y downwards, and no longer than 1 overall. */
export interface StickPosition {
  x: number;
  y: number;
}

/** A thumb resting near the middle does nothing. */
export const STICK_DEAD_ZONE = 0.25;

const CENTRE: StickPosition = { x: 0, y: 0 };

export interface TouchInput {
  move: StickPosition;
  /**
   * Where the aiming stick last pointed. Kept after the thumb lifts, so the
   * turret stays put; null once the player points at the arena instead.
   */
  aim: StickPosition | null;
  firing: boolean;
  secondary: boolean;
}

export function createTouchInput(): TouchInput {
  return { move: CENTRE, aim: null, firing: false, secondary: false };
}

/** Pushing the aiming stick is also what fires: there is no thumb left for it. */
export function moveStick(
  input: TouchInput,
  stick: 'move' | 'aim',
  position: StickPosition,
): void {
  const held = Math.hypot(position.x, position.y) > STICK_DEAD_ZONE;
  if (stick === 'move') {
    input.move = held ? position : CENTRE;
    return;
  }
  input.firing = held;
  if (held) input.aim = position;
}

/** sin(22.5 degrees): each of the eight directions owns an equal 45. */
const SECTOR = Math.sin(Math.PI / 8);

/**
 * The stick as the four direction keys, which is all the tank's movement takes.
 * A stick between two of them holds both, so it drives the same eight ways the
 * keyboard does and at the same speed.
 */
export function stickDirections({ x, y }: StickPosition): DirectionalInput {
  const length = Math.hypot(x, y);
  const pushed = (component: number): boolean => length > 0 && component / length > SECTOR;
  return { up: pushed(-y), down: pushed(y), left: pushed(-x), right: pushed(x) };
}

/**
 * The world point the aiming stick stands for. How far it is pushed matters: a
 * grenade lands at the point, not merely towards it. Full stretch is half the
 * shorter side of the screen, so it never aims at something out of sight.
 */
export function stickAimPoint(
  aim: StickPosition,
  tank: { x: number; y: number },
  view: { width: number; height: number },
): { x: number; y: number } {
  const reach = Math.min(view.width, view.height) / 2;
  return { x: tank.x + aim.x * reach, y: tank.y + aim.y * reach };
}
