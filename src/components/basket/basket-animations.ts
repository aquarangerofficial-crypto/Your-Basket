/** Timing shared between the provider (JS timers) and basket.module.css. */

export type BasketState = "idle" | "talking" | "happy" | "celebrating";
export type BasketSize = "sm" | "md" | "lg";

/** Rendered width in px. Height follows the artwork's 120:104 ratio. */
export const BASKET_WIDTH: Record<BasketSize, number> = { sm: 48, md: 72, lg: 168 };

/** Bubble exit transition. Keep in sync with `--basket-exit` in the CSS. */
export const EXIT_MS = 200;

/**
 * A line stays up at least this long before another may replace it, so a fast
 * upload doesn't flash "Got it!" for a fraction of a second.
 */
export const MIN_VISIBLE_MS = 1400;

/** How long a line stays on screen: longer text gets longer to read. */
export function readingTime(text: string): number {
  return Math.min(9000, Math.max(3500, 2000 + text.length * 60));
}
