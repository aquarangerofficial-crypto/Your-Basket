import { BINS, type Bin } from "../../lib/bins";

/** A little sibling of the big basket: same rounded rim, its own color and mark. Papers peek out once it holds something. */
export function BinIcon({ bin, filled }: { bin: Bin; filled: boolean }) {
  const { color, icon } = BINS[bin];
  return (
    <svg viewBox="0 0 64 60" className="bin-icon" aria-hidden="true">
      {filled && (
        <g stroke="#cfc5b7" strokeWidth="1.3" strokeLinejoin="round">
          <rect x="15" y="4" width="18" height="22" rx="2" fill="#fffefb" transform="rotate(-8 24 15)" />
          <rect x="31" y="3" width="18" height="22" rx="2" fill="#fffefb" transform="rotate(7 40 14)" />
        </g>
      )}
      <path d="M8 18 H56 L52.5 51 Q52 57 46 57 H18 Q12 57 11.5 51 Z" fill={color} />
      <path d="M56 18 L52.5 51 Q52 57 46 57 H18 Q14.5 57 12.8 54.8 Q15 55 18 55 H42 Q48 55 48.6 49 L51.5 18 Z" fill="#2b2622" opacity=".08" />
      <rect x="4" y="13" width="56" height="11" rx="5.5" fill={color} />
      <rect x="4" y="13" width="56" height="11" rx="5.5" fill="#fff" opacity=".45" />
      <g transform="translate(20.5 28) scale(.96)" fill="none" stroke="#2b2622" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={icon} /></g>
    </svg>
  );
}
