import type { ReactNode } from "react";
import styles from "./training-library.module.css";

export function TrainingPickerResults({ bounded, label, children, footer }: {
  bounded?: boolean; label: string; children: ReactNode; footer: ReactNode;
}) {
  if (!bounded) return <>{children}{footer}</>;
  // A sibling footer cannot overlap the hit area of a scrolling checkbox row.
  return <>
    <div className={styles.pickerResults} role="region" aria-label={label} tabIndex={0}>{children}</div>
    {footer}
  </>;
}
