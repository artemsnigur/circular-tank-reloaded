/**
 * The frame-rate readout's arithmetic — a port addition, with no AS3 original.
 *
 * ── Average FPS is the wrong statistic, and that is why this exists ───────
 * The counter was asked for to investigate "it doesn't feel like a smooth 144".
 * An average cannot answer that. A game running a clean 144 Hz that drops one
 * 40 ms frame every second still averages **~137 FPS** — a number that looks
 * almost perfect while the stutter is plainly visible. Averaging is precisely
 * the operation that hides the thing being looked for.
 *
 * So every window reports two numbers, and the second is the useful one:
 *
 *   - **`fps`** — frames divided by elapsed time. What everyone expects to see.
 *   - **`worstMs`** — the longest single frame in the window. One 40 ms frame
 *     shows up here as 40, at full size, however many good frames surround it.
 *
 * ── The hitch flag is self-calibrating, deliberately ──────────────────────
 * "Is this frame too slow" has no fixed answer: 16.7 ms is perfect on a 60 Hz
 * panel and nearly two and a half frames' worth on a 144 Hz one. A threshold in
 * milliseconds would therefore be wrong on one of the two displays this game is
 * expected to run on, and the desktop build makes that worse rather than better
 * — it can land on anything.
 *
 * So a hitch is defined **relative to how the game is actually running**: the
 * worst frame took more than `HITCH_RATIO` times the window's own mean. That
 * asks "did this frame stand out from its neighbours", which is the question
 * a player's eye is answering when something feels rough, and it needs no
 * knowledge of the refresh rate.
 */

/** One window's summary, emitted to React. */
export interface FpsSample {
  /** Frames per second over the window, rounded. */
  fps: number;
  /** The longest single frame in the window, in ms, to one decimal. */
  worstMs: number;
  /**
   * Whether the worst frame stood out from its neighbours — see the header.
   * Not "is the frame rate low": a steady 30 FPS is not a hitch, and a 144 FPS
   * average with one 40 ms frame in it is.
   */
  hitch: boolean;
}

/** Accumulator for the frames since the last sample. */
export interface FpsMeter {
  frames: number;
  elapsedMs: number;
  worstMs: number;
}

/**
 * How often a sample is published.
 *
 * 250 ms — four updates a second. Fast enough to feel live, slow enough that
 * the readout is readable rather than a blur of digits, and slow enough that
 * the React re-render it causes cannot itself be a measurable cost. **That last
 * point is not incidental**: a counter that re-rendered every frame would be
 * adding load to the thing it was brought in to measure.
 */
export const FPS_WINDOW_MS = 250;

/**
 * How far past the window's mean a frame has to be to count as a hitch.
 *
 * 2 — twice the mean. At a steady 144 Hz that is a 13.9 ms frame; at 60 Hz,
 * 33.3 ms. Both are one dropped frame, which is the smallest hitch a player
 * can actually see, and both fall out of the same constant without anyone
 * telling this module what the display does.
 */
export const HITCH_RATIO = 2;

/**
 * Frames longer than this are treated as a discontinuity, not a slow frame.
 *
 * A backgrounded tab, a minimised window or a breakpoint produces a single
 * "frame" of many seconds. Counted honestly, one alt-tab would pin `worstMs`
 * at some enormous number and make the readout useless for the rest of the
 * window.
 *
 * **The cost is real and worth stating:** a genuine one-second freeze is
 * discarded along with them, because from here the two are indistinguishable.
 * The readout is for finding stutter in a running game, and a freeze that long
 * does not need an instrument to notice.
 */
export const DISCONTINUITY_MS = 1000;

export function createFpsMeter(): FpsMeter {
  return { frames: 0, elapsedMs: 0, worstMs: 0 };
}

/**
 * Folds one frame in, and returns a sample when the window closes.
 *
 * Returns `null` on every other frame — the caller emits only when this
 * answers, so the event rate is `FPS_WINDOW_MS` and not the frame rate.
 *
 * The meter is mutated rather than replaced because this runs once per frame
 * and allocating a new object each time is the kind of thing a performance
 * readout should not be doing.
 */
export function recordFrame(meter: FpsMeter, deltaMs: number): FpsSample | null {
  // A non-finite or non-positive delta is not a frame. Phaser hands out a 0
  // on the very first step, and dividing by an elapsed time of 0 later would
  // put `Infinity` on the readout.
  if (!Number.isFinite(deltaMs) || deltaMs <= 0) return null;
  if (deltaMs > DISCONTINUITY_MS) return null;

  meter.frames += 1;
  meter.elapsedMs += deltaMs;
  if (deltaMs > meter.worstMs) meter.worstMs = deltaMs;

  if (meter.elapsedMs < FPS_WINDOW_MS) return null;

  const meanMs = meter.elapsedMs / meter.frames;
  const sample: FpsSample = {
    fps: Math.round((meter.frames * 1000) / meter.elapsedMs),
    worstMs: Math.round(meter.worstMs * 10) / 10,
    // `>` not `>=`, so a perfectly uniform window — where the worst frame *is*
    // the mean, at a ratio of exactly 1 — can never report a hitch.
    hitch: meter.worstMs > meanMs * HITCH_RATIO,
  };

  meter.frames = 0;
  meter.elapsedMs = 0;
  meter.worstMs = 0;

  return sample;
}
