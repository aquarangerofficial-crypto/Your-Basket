"use client";

import type { ReactNode } from "react";
import { BasketMessage } from "./basket-message";
import { useBasket, useBasketInternal } from "./basket-provider";
import styles from "./basket.module.css";

/** Where Basket lives and says everything he says. Use one per page. */
export function BasketSpot({ children }: { /** Shown beside him while he's quiet. */ children?: ReactNode }) {
  const { line, closing, dismiss } = useBasket();
  const { hold } = useBasketInternal();
  return (
    <div className={styles.spot}>
      <BasketMessage
        message={line?.message}
        detail={line?.detail}
        state={line?.state}
        action={line?.action}
        closing={closing}
        onDismiss={dismiss}
        onHold={hold}
      >
        {children}
      </BasketMessage>
    </div>
  );
}
