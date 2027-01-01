import styles from "./basket.module.css";

/**
 * Each eye is one arc drawn as a single round-capped dash. With a near-zero
 * dash only the caps remain, which is a dot; growing the dash from its centre
 * unrolls that dot into an upside-down smile. It's a true morph that doesn't
 * depend on CSS `d: path()`, which Safari has been slow to support.
 */
export function BasketFace({ happy }: { happy: boolean }) {
  return (
    <g className={styles.face} data-happy={happy || undefined}>
      <path className={styles.eye} pathLength={100} d="M34 66 C35.5 57 45.5 57 47 66" />
      <path className={styles.eye} pathLength={100} d="M73 66 C74.5 57 84.5 57 86 66" />
      <path className={styles.mouth} d="M53.5 73.5 Q60 81 66.5 73.5" />
    </g>
  );
}
