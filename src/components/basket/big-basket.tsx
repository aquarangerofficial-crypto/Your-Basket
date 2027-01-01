import { BODY, SHADE, SLOTS } from "./basket";
import styles from "./basket.module.css";

/** With no face to make room for, the weave fills the whole front. */
const MORE_SLOTS =
  "M31 57 V65 M42.6 57 V65 M54.2 57 V65 M65.8 57 V65 M77.4 57 V65 M89 57 V65 M32.5 73 V81 M43.5 73 V81 M54.5 73 V81 M65.5 73 V81 M76.5 73 V81 M87.5 73 V81";
/** The near side of the rim. Drawn last, so things sit inside rather than on top. */
const LIP = "M8 19 A13 13 0 0 0 21 32 H99 A13 13 0 0 0 112 19 H103 A6.5 6.5 0 0 1 96.5 25 H23.5 A6.5 6.5 0 0 1 17 19 Z";

/**
 * The big basket that holds everything. An object, not a character: no face,
 * no movement. What's inside is decoration and says nothing about the real items.
 */
export function BigBasket({ className }: { className?: string }) {
  return (
    <svg viewBox="0 -46 120 149" className={[styles.bigBasket, className].filter(Boolean).join(" ")} aria-hidden="true">
      <ellipse className={styles.shadow} cx="60" cy="98" rx="42" ry="4.5" />
      <path className={styles.body} d={BODY} />
      <path className={styles.shade} d={SHADE} />
      <path className={styles.slots} d={SLOTS} />
      <path className={styles.slots} d={MORE_SLOTS} />
      <path className={styles.outline} d={BODY} />
      <rect className={styles.rim} x="8" y="6" width="104" height="26" rx="13" />
      <rect className={styles.opening} x="17" y="12" width="86" height="13" rx="6.5" />

      <g>
        {/* Folder */}
        <g transform="rotate(-9 38 10)">
          <path d="M20 -24 Q20 -27 23 -27 H33 L37 -22 H54 Q57 -22 57 -19 V28 H20 Z" fill="#3f66bf" />
          <path d="M20 -15 H57 V28 H20 Z" fill="#5a80d6" />
        </g>
        {/* Document */}
        <g transform="rotate(5 58 0)">
          <path d="M42 -37 H64 L73 -28 V28 H42 Z" fill="#fff" stroke="#cfc5b7" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M64 -37 V-28 H73 Z" fill="#e6dccd" stroke="#cfc5b7" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M48 -27 H58 M48 -20 H67 M48 -13 H67 M48 -6 H62" stroke="#b9ad9c" strokeWidth="2.4" strokeLinecap="round" fill="none" />
        </g>
        {/* Photo */}
        <g transform="rotate(13 84 0)">
          <rect x="67" y="-25" width="32" height="50" rx="2" fill="#fff" stroke="#cfc5b7" strokeWidth="1.5" />
          <rect x="71" y="-21" width="24" height="23" fill="#a9d3ea" />
          <circle cx="88.5" cy="-14.5" r="3.6" fill="#ffd46b" />
          <path d="M71 2 V-4 L78 -11 L84 -4.5 L88 -8 L95 -1 V2 Z" fill="#6f9f63" />
        </g>
        {/* Toys: a ball and two blocks */}
        <circle cx="62" cy="14" r="11.5" fill="#ffd46b" />
        <path d="M51.5 9.5 Q62 17 73 10.5" stroke="#fff" strokeWidth="3.4" fill="none" />
        <g transform="rotate(-12 39 14)">
          <rect x="27" y="2" width="23" height="26" rx="3.5" fill="#df5f52" />
          <rect x="30.5" y="5.5" width="16" height="16" rx="2" fill="#f0897d" />
          <path d="M34.3 18.5 L38.5 8.5 L42.7 18.5 M35.8 15.2 H41.2" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        <g transform="rotate(9 84 16)">
          <rect x="74" y="6" width="21" height="23" rx="3.5" fill="#3b9a8f" />
          <rect x="77" y="9" width="15" height="15" rx="2" fill="#5fb9ae" />
          <circle cx="84.5" cy="15" r="3.6" fill="none" stroke="#fff" strokeWidth="2.2" />
        </g>
      </g>

      <path className={styles.body} d={LIP} />
      <path className={styles.outline} d="M8 19 A13 13 0 0 0 21 32 H99 A13 13 0 0 0 112 19" />
    </svg>
  );
}
