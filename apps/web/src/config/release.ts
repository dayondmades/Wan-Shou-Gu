/// <reference types="vite/client" />
/**
 * Public Release Configuration — Wàn Shòu Gǔ (Battle Royale + Campaign Chapter 1).
 * In production builds (`import.meta.env.PROD`), all debug panels, TP bars, and ?debug overrides are stripped.
 */
export const IS_PROD_BUILD = import.meta.env.PROD;

/** ?debug tools (perf overlay, TP bar, debug unlocks) are strictly disabled in production builds. */
export const ALLOW_DEBUG_MODE = !IS_PROD_BUILD;

/** Public release ships Free Match (Battle Royale) + Campaign Chapter 1 (M1-M4) only. */
export const CHAPTER_2_LOCKED = true;

/** Monotonic localStorage save schema version — bump on breaking save format changes for safe auto-reset. */
export const SAVE_SCHEMA_VERSION = 1;
