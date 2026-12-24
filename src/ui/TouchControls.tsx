/**
 * The on-screen sticks and buttons, for playing without a keyboard or mouse.
 *
 * Left stick drives, right stick aims and fires. A Tower level fixes the tank
 * in place, so it has no left stick.
 *
 * ── Why the touches are swallowed ─────────────────────────────────────────
 * Phaser also listens on `window`, and takes a touch that lands on any other
 * element as a press at that point. Without `preventDefault` on `touchstart`,
 * holding the left stick would fire the main weapon at it. React registers its
 * own touch listeners as passive, where that call does nothing, so this one is
 * attached by hand.
 *
 * Preventing it also stops the `click`, so the buttons act on `pointerdown`.
 */
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

import { tankIsMobile } from '../game/entities/PlayerTank';
import { GameEvents } from '../game/events/GameEvents';
import { otherSlotWeapon, specialIconAlpha } from '../game/ui/weaponPanel';
import { useGameStore } from '../state/gameStore';
import { WeaponIcon } from './WeaponIcon';

const ICON_SIZE = 34;

const preventDefault = (event: Event): void => event.preventDefault();

function swallowTouches(node: HTMLElement | null): (() => void) | void {
  if (!node) return;
  node.addEventListener('touchstart', preventDefault, { passive: false });
  return () => node.removeEventListener('touchstart', preventDefault);
}

function Stick({ stick, label }: { stick: 'move' | 'aim'; label: string }): React.ReactElement {
  /** The finger holding it. A second one on the same stick is ignored. */
  const finger = useRef<number | null>(null);
  const knob = useRef<HTMLSpanElement>(null);

  const place = useCallback(
    (x: number, y: number) => {
      knob.current?.style.setProperty('--x', String(x));
      knob.current?.style.setProperty('--y', String(y));
      GameEvents.emit('ui:touch-stick', { stick, x, y });
    },
    [stick],
  );

  // Taken off the screen with a thumb still on it, by a pause or the results:
  // the browser sends no release for an element that has gone.
  useEffect(
    () => () => {
      GameEvents.emit('ui:touch-stick', { stick, x: 0, y: 0 });
    },
    [stick],
  );

  const follow = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const box = event.currentTarget.getBoundingClientRect();
    const radius = box.width / 2;
    const x = (event.clientX - box.left - radius) / radius;
    const y = (event.clientY - box.top - radius) / radius;
    const over = Math.max(1, Math.hypot(x, y));
    place(x / over, y / over);
  };

  const release = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.pointerId !== finger.current) return;
    finger.current = null;
    place(0, 0);
  };

  return (
    <div
      ref={swallowTouches}
      className="touch__stick"
      aria-label={label}
      onPointerDown={(event) => {
        if (finger.current !== null) return;
        finger.current = event.pointerId;
        follow(event);
      }}
      onPointerMove={(event) => {
        if (event.pointerId === finger.current) follow(event);
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <span ref={knob} className="touch__knob" />
    </div>
  );
}

function SpecialButton({ weapon }: { weapon: string }): React.ReactElement {
  const ready = useGameStore((s) => s.secondaryReady);
  const hold = (held: boolean): void => {
    GameEvents.emit('ui:touch-special', { held });
  };

  useEffect(
    () => () => {
      GameEvents.emit('ui:touch-special', { held: false });
    },
    [],
  );

  return (
    <button
      ref={swallowTouches}
      type="button"
      className="touch__button"
      aria-label={`Use ${weapon}`}
      onPointerDown={() => hold(true)}
      onPointerUp={() => hold(false)}
      onPointerCancel={() => hold(false)}
    >
      <WeaponIcon weapon={weapon} size={ICON_SIZE} opacity={specialIconAlpha(ready)} label="" />
    </button>
  );
}

/** Between the aiming stick and the minimap over it. */
const MINIMAP_GAP = 8;

/**
 * Tells the level how much of the corner the aiming stick takes, so the minimap
 * can sit over it. Measured, because the row underneath is sized by the
 * stylesheet, and again whenever the window changes.
 */
function useClearance(right: React.RefObject<HTMLDivElement | null>, shown: boolean): void {
  const viewport = useGameStore((s) => s.viewport);
  useLayoutEffect(() => {
    const top = right.current?.getBoundingClientRect().top;
    const height = shown && top !== undefined ? window.innerHeight - top + MINIMAP_GAP : 0;
    GameEvents.emit('ui:touch-clearance', { height });
  }, [right, shown, viewport]);
}

export function TouchControls(): React.ReactElement | null {
  const shown = useGameStore((s) => s.touchPlay && !s.paused && s.levelOutcome === null);
  const mode = useGameStore((s) => s.levelMode);
  const special = useGameStore((s) => s.secondaryName);
  const equipped = useGameStore((s) => s.equippedWeapons);
  const slot = useGameStore((s) => s.weaponSlot);
  const hint = useGameStore((s) => s.touchHint);
  const right = useRef<HTMLDivElement>(null);
  useClearance(right, shown);
  if (!shown) return null;

  const other = otherSlotWeapon(equipped, slot);

  return (
    <>
      {hint !== null && <p className="touch__hint">{hint}</p>}
      <div className="touch">
        {tankIsMobile(mode) && <Stick stick="move" label="Drive" />}
        <div className="touch__right" ref={right}>
          <div className="touch__buttons">
            {other !== null && (
              <button
                ref={swallowTouches}
                type="button"
                className="touch__button touch__button--small"
                aria-label={`Switch to ${other}`}
                onPointerDown={() => GameEvents.emit('ui:switch-weapon', {})}
              >
                <WeaponIcon weapon={other} size={ICON_SIZE * 0.7} label="" />
              </button>
            )}
            {special !== null && <SpecialButton weapon={special} />}
          </div>
          <Stick stick="aim" label="Aim and shoot" />
        </div>
      </div>
    </>
  );
}
