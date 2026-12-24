/**
 * Access to the decompiled original, for tests that compare the port with it.
 *
 * The ActionScript source is not in this repository. Put a JPEXS export of the
 * game in `original/` (gitignored) to run these tests; without it they are
 * skipped. See docs/ASSETS.md.
 */
import { existsSync, readFileSync } from 'node:fs';

export const ORIGINAL_SCRIPTS = 'original/scripts';
export const hasOriginal = existsSync(ORIGINAL_SCRIPTS);

/** The text of one decompiled class, or an empty string when it is absent. */
export const readOriginal = (file: string): string =>
  hasOriginal ? readFileSync(`${ORIGINAL_SCRIPTS}/${file}`, 'utf8') : '';
