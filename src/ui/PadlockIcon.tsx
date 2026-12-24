/**
 * A padlock, for a level or a world that is not open yet.
 *
 * One path on a square box, so it cannot be stretched by the tile it sits on
 * and one translucent colour covers all of it. The CSS padlocks it replaces
 * were a body and a shackle drawn separately: the level tiles' shackle
 * filled in solid and read as a keyhole, and the two halves of the world
 * cards' darkened where they overlapped.
 *
 * Drawn after the original's `ParticleLock` (shape 843): a body with a keyhole
 * and an open shackle. Authored rather than extracted for the reason
 * `LevelModeIcon` gives.
 */

/** Body and shackle, then the shackle's opening, then the keyhole. */
const PADLOCK =
  'M7 10.5V7.5A5 5 0 0 1 17 7.5V10.5H17.5A2 2 0 0 1 19.5 12.5V19.5A2 2 0 0 1 17.5 21.5H6.5' +
  'A2 2 0 0 1 4.5 19.5V12.5A2 2 0 0 1 6.5 10.5Z' +
  'M9.2 10.5V7.5A2.8 2.8 0 0 1 14.8 7.5V10.5Z' +
  'M12 13.4A1.6 1.6 0 0 1 12.8 16.386V18.6H11.2V16.386A1.6 1.6 0 0 1 12 13.4Z';

export function PadlockIcon({ className }: { className?: string }): React.ReactElement {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={PADLOCK} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}
