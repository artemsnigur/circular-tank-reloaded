/**
 * Which part of a looping track repeats.
 *
 * ── Why the file cannot simply loop end to end ────────────────────────────
 * An MP3 encoder pads both ends of what it is given, and records how much in a
 * header these files lost when they were pulled out of the SWF
 * (`docs/AUDIO_PIPELINE.md`). So each one starts with about 35ms of silence and
 * ends with 15 to 55ms more, and looping the whole file put 50 to 90ms of
 * nothing into the music at every repeat.
 *
 * ── How long the music itself is ──────────────────────────────────────────
 * Every track is a whole number of beats at a steady tempo, so its length is
 * arithmetic and not a guess at where the sound stops: a last note may fade
 * early, and cutting there would drop the beat. The tempos were measured from
 * the recordings, by how far apart their own beats repeat over 16 to 96 beats,
 * and each count is the only one that leaves a plausible amount of padding.
 * `loopRegion.test.ts` holds that against the files.
 *
 * The two looping effects are noise with no beat, so theirs is what is audible.
 */
import type { MusicTrackName } from '../../assets/audioManifest';

export const MUSIC_TEMPO: Readonly<Record<MusicTrackName, { bpm: number; beats: number }>> = {
  Menu: { bpm: 100, beats: 144 },
  Normal: { bpm: 100, beats: 112 },
  Flag: { bpm: 132, beats: 128 },
  Tower: { bpm: 76.36, beats: 80 },
  Defense: { bpm: 123, beats: 152 },
  Boss: { bpm: 120, beats: 128 },
  Win: { bpm: 110, beats: 96 },
  Lose: { bpm: 70, beats: 32 },
};

export function musicSeconds(track: MusicTrackName): number {
  const { bpm, beats } = MUSIC_TEMPO[track];
  return (beats * 60) / bpm;
}

/** Quieter than this is padding. About -54dBFS, under the quietest opening. */
const AUDIBLE = 0.002;

export interface LoopRegion {
  /** Seconds into the decoded file. */
  start: number;
  duration: number;
}

/**
 * The region to repeat, or `null` to leave the sound looping whole.
 *
 * The start is found in the decoded samples and not written down, because
 * browsers disagree about how much of the padding they drop while decoding. The
 * first sound is the same one in all of them.
 *
 * `seconds` is the music's length; without it the region runs to the last
 * audible sample.
 */
export function loopRegion(
  samples: Float32Array,
  sampleRate: number,
  seconds?: number,
): LoopRegion | null {
  let first = 0;
  while (first < samples.length && Math.abs(samples[first]) < AUDIBLE) first += 1;
  if (first === samples.length) return null;

  let end = samples.length;
  if (seconds !== undefined) {
    end = first + Math.round(seconds * sampleRate);
    // Longer than the file: the length belongs to some other track.
    if (end > samples.length) return null;
  } else {
    while (Math.abs(samples[end - 1]) < AUDIBLE) end -= 1;
  }

  return { start: first / sampleRate, duration: (end - first) / sampleRate };
}
