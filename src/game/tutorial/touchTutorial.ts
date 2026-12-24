/**
 * The tutorial on a touch screen, in words.
 *
 * The original's panels are drawings, five of them of keys and a mouse, and
 * 160 units wide: a quarter of an upright phone, with letters 7 pixels high. So
 * there the same steps are written out by `ui/TouchControls.tsx` instead. The
 * wording is the panels' own wherever it does not name a key.
 */
import type { TutorialId } from './tutorialData';

export const TOUCH_TUTORIAL_TEXT: Readonly<Record<TutorialId, string>> = {
  Move: 'Left stick to move',
  AimShoot: 'Right stick to aim and shoot',
  KillEnemies: 'Kill the enemies',
  Objective: 'Complete the objective to win the level',
  CollectFlags: 'Collect the flags',
  Pause: 'Top right button to pause',
  Special: 'Hold the large button to use special weapon',
  NoMoveTowerMode: "You can't move in tower mode",
  DefendBottom: 'Defend the bottom in defense mode',
  ShiftWeapon: 'Small button to change weapon',
  Strength: 'Use another weapon',
  Weakness: 'Max damage',
};
