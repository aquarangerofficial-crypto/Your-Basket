"use client";

import { BasketMessage } from "./basket-message";
import { useBasket } from "./basket-provider";
import styles from "./basket.module.css";

/** Show this instead of the header spot and item list when the drawer is empty. */
export function BasketEmptyState({ onAdd }: { onAdd: () => void }) {
  const { emptyMessage } = useBasket();
  return (
    <div className={styles.empty}>
      <BasketMessage message={emptyMessage} />
      <button type="button" className={styles.action} onClick={onAdd}>
        Let's add something
      </button>
    </div>
  );
}
