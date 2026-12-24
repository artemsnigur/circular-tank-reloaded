/**
 * The bottom navigation bar — `BottomBar.as`, the whole row.
 *
 * ── Its own geometry, from the source ─────────────────────────────────────
 * `BottomBar.added` places the two wide tabs at x 5 and 209 — 204 apart, on a
 * 200-wide button — and then runs the icon buttons at a **45px pitch** from
 * 413: Achievements 413, Enemies 458, Premium 503, Menu 548, Options 593. The
 * port drops Premium with the rest of the monetisation surface, so the row
 * keeps its pitch and loses one icon.
 *
 * ── Hover and press are CSS, not state ────────────────────────────────────
 * Each button stacks its rest, hover and pressed frames and cross-fades them
 * with `:hover` / `:active`. Three images instead of one, and in exchange
 * there is no React state, no re-render on pointer move, and the keyboard's
 * `:focus-visible` gets the hover art for free — which a `useState`
 * implementation would have had to remember to do.
 */
import { GameEvents } from '../game/events/GameEvents';
import { useGameStore } from '../state/gameStore';
import { ChromeArt } from './ChromeArt';
import type { ChromeClipName } from './ChromeArt';
import { isNavigable, navFrames } from '../game/ui/navTabs';
import type { NavDestination } from '../game/ui/navTabs';
import type { SceneKey } from '../game/config/constants';

/** Which scene each destination opens. */
const SCENE_FOR: Readonly<Record<NavDestination, SceneKey>> = {
  Upgrades: 'Upgrades',
  LevelSelect: 'LevelSelect',
  Achievements: 'Achievements',
  Enemies: 'Bestiary',
  Options: 'Options',
};

const CLIP_FOR: Readonly<Record<NavDestination, ChromeClipName>> = {
  Upgrades: 'ButtonUpgrades',
  LevelSelect: 'ButtonLevelSelect',
  Achievements: 'ButtonAchievements',
  Enemies: 'ButtonEnemies',
  Options: 'ButtonOptions',
};

/** `BottomBar.as:51-68` — the icon row, in its own left-to-right order. */
const ICONS: readonly NavDestination[] = ['Achievements', 'Enemies', 'Options'];

function NavButton({
  clip,
  label,
  frames,
  current,
  onClick,
  wide,
}: {
  clip: ChromeClipName;
  label: string;
  frames: { rest: number; hover: number; pressed: number; current?: number };
  current: boolean;
  onClick: () => void;
  wide?: boolean;
}): React.ReactElement {
  // `chrome-stack` is what makes the state frames overlay the resting one;
  // see the primitive for why that cannot live in this screen's own rules.
  const className = wide ? 'nav-button chrome-stack nav-button--wide' : 'nav-button chrome-stack';

  if (current) {
    // Still a button, and still focusable. `aria-current` is what says "you are
    // here"; making it `disabled` would take it out of the tab order and hide
    // the fact that this row has a current item at all.
    return (
      <button type="button" className={className} aria-current="page" aria-label={label}>
        <ChromeArt clip={clip} frame={frames.current ?? frames.rest} />
      </button>
    );
  }

  return (
    <button type="button" className={className} aria-label={label} onClick={onClick}>
      <ChromeArt clip={clip} frame={frames.rest} className="nav-button__face" />
      <ChromeArt clip={clip} frame={frames.hover} className="nav-button__face chrome-art--face chrome-art--face--hover" />
      <ChromeArt
        clip={clip}
        frame={frames.pressed}
        className="nav-button__face chrome-art--face chrome-art--face--pressed"
      />
    </button>
  );
}

export function BottomNav({
  current,
}: {
  /** The destination the player is on, so exactly one tab marks itself. */
  current: NavDestination | null;
}): React.ReactElement {
  /*
   * Read here rather than passed in. Every screen that shows this bar
   * publishes the flag as it opens (`publishAffordable`), so the bar can ask
   * the store directly — and a screen cannot forget to forward a prop it never
   * has to hold.
   */
  const affordable = useGameStore((s) => s.shopAffordable);

  const go = (destination: NavDestination) => () =>
    GameEvents.emit('ui:goto', { key: SCENE_FOR[destination] });

  const tab = (destination: NavDestination, label: string, wide = false) => (
    <NavButton
      key={destination}
      clip={CLIP_FOR[destination]}
      label={label}
      frames={navFrames(destination, affordable)}
      current={!isNavigable(destination, current)}
      onClick={go(destination)}
      wide={wide}
    />
  );

  return (
    <nav className="bottom-nav" aria-label="Screens">
      <div className="bottom-nav__tabs">
        {tab('Upgrades', 'Upgrades', true)}
        {tab('LevelSelect', 'Level select', true)}
      </div>

      {/*
        ── No Main menu button here ─────────────────────────────────
        The AS3 puts `ButtonMenu` in this bar, third-from-last, and so did this
        port — first everywhere, then everywhere but options, and now
        nowhere.

        **The action did not disappear; it moved.** Options carries *Exit to
        Menu* in its own panel (`A54`), and the options button is in this bar
        on every screen, so the title screen is two clicks from anywhere. What
        is gone is a second control doing the same thing in a corner, which is
        the duplication `A52` is about.

        Kept as a comment rather than a dead prop: the previous shape was a
        `showMenu` flag defaulting to true, which became a switch nobody could
        turn on once the button was gone. An unreachable option is worse than
        no option.
      */}
      <div className="bottom-nav__icons">{ICONS.map((destination) => tab(destination, destination))}</div>
    </nav>
  );
}
