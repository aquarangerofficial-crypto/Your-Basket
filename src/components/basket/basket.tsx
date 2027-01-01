import { BASKET_WIDTH, type BasketSize, type BasketState } from "./basket-animations";
import { BasketFace } from "./basket-face";
import styles from "./basket.module.css";

export const BODY = "M17 26 H103 L97.5 80 Q96 94 82 94 H38 Q24 94 22.5 80 Z";
export const SHADE = "M103 26 L97.5 80 Q96 94 82 94 H38 Q28.5 94 24.8 87.5 Q29 89 36 89 H76 Q89 89 90.3 77 L95.5 26 Z";
export const SLOTS = "M29.5 41 V49 M41.7 41 V49 M53.9 41 V49 M66.1 41 V49 M78.3 41 V49 M90.5 41 V49";

export interface BasketProps {
  state?: BasketState;
  size?: BasketSize;
  /** Accessible name. Leave out when Basket is decorative (the usual case). */
  label?: string;
}

/** The character: the only basket with a face, and the only one who talks. */
export function Basket({ state = "idle", size = "md", label }: BasketProps) {
  const width = BASKET_WIDTH[size];
  return (
    <svg
      viewBox="0 0 120 104"
      width={width}
      height={Math.round((width * 104) / 120)}
      className={styles.basket}
      data-state={state}
      data-size={size}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <ellipse className={styles.shadow} cx="60" cy="98" rx="38" ry="4" />
      <g className={styles.character}>
        {/* Body, shaded side and base, weave slots, then the open rim */}
        <path className={styles.body} d={BODY} />
        <path className={styles.shade} d={SHADE} />
        <path className={styles.slots} d={SLOTS} />
        <path className={styles.outline} d={BODY} />
        <rect className={styles.rim} x="8" y="6" width="104" height="26" rx="13" />
        <rect className={styles.opening} x="17" y="12" width="86" height="13" rx="6.5" />
        <BasketFace happy={state !== "idle"} />
      </g>
    </svg>
  );
}
