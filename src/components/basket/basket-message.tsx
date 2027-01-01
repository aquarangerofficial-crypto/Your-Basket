"use client";

import type { FocusEventHandler, PointerEventHandler, ReactNode } from "react";
import { Basket } from "./basket";
import type { BasketSize, BasketState } from "./basket-animations";
import type { BasketAction } from "./basket-dialogue";
import styles from "./basket.module.css";

export interface BasketMessageProps {
  /** Leave out while he's quiet: `children` shows in the bubble's place. */
  message?: string;
  detail?: string;
  state?: BasketState;
  size?: BasketSize;
  action?: BasketAction;
  /** Shows a dismiss button when given. */
  onDismiss?: () => void;
  /** Plays the exit transition. */
  closing?: boolean;
  /** Called while the user is pointing at or focused inside the bubble. */
  onHold?: (held: boolean) => void;
  children?: ReactNode;
}

/** Basket and his speech bubble, side by side. */
export function BasketMessage({
  message,
  detail,
  state = "talking",
  size = "md",
  action,
  onDismiss,
  closing = false,
  onHold,
  children,
}: BasketMessageProps) {
  const hold: PointerEventHandler & FocusEventHandler = () => onHold?.(true);
  const release: PointerEventHandler & FocusEventHandler = () => onHold?.(false);

  return (
    <div className={styles.message} data-closing={closing || undefined}>
      {/* Stays mounted between lines, so his eyes morph instead of swapping */}
      <Basket state={message && !closing ? state : "idle"} size={size} />
      {message ? (
        <div
          // A new line is a new bubble, so its entrance plays again
          key={message}
          className={styles.bubble}
          onPointerEnter={hold}
          onPointerLeave={release}
          onFocus={hold}
          onBlur={release}
        >
          <div className={styles.text}>
            <p>{message}</p>{" "}
            {detail && <p className={styles.detail}>{detail}</p>}
            {action && (
              <button type="button" className={styles.action} onClick={action.onSelect}>
                {action.label}
              </button>
            )}
          </div>
          {onDismiss && (
            <button type="button" className={styles.dismiss} onClick={onDismiss} aria-label="Dismiss Basket's message">
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                <path d="M1 1 9 9 M9 1 1 9" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
              </svg>
            </button>
          )}
        </div>
      ) : children}
    </div>
  );
}
