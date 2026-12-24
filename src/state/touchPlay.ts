/**
 * Whether the player is using a touch screen, which is what puts the on-screen
 * sticks up.
 *
 * It follows the last thing used, not what the device has: a laptop with a
 * touch screen reports both, and its owner may use either.
 */
import { useGameStore } from './gameStore';

export function watchTouchPlay(): () => void {
  const publish = (touch: boolean): void => {
    const store = useGameStore.getState();
    if (store.touchPlay !== touch) store.setTouchPlay(touch);
  };

  // Before the first tap there is only the device to go by. jsdom has no
  // `matchMedia`.
  publish(window.matchMedia?.('(pointer: coarse)').matches ?? false);

  const onPointer = (event: PointerEvent): void => publish(event.pointerType === 'touch');
  const onKey = (): void => publish(false);

  // Capturing, so a control that stops its own events still counts.
  window.addEventListener('pointerdown', onPointer, true);
  window.addEventListener('keydown', onKey, true);
  return () => {
    window.removeEventListener('pointerdown', onPointer, true);
    window.removeEventListener('keydown', onKey, true);
  };
}
