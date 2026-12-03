"use client";

import type { Confirmation } from '../studio-constants';
import styles from './StudioModals.module.css';

export type ConfirmModalProps = {
  confirmation: Confirmation;
  onConfirm: () => void;
  onCancel: () => void;
};

/** Modal genérico de confirmación de acciones destructivas o irreversibles. */
export function ConfirmModal({ confirmation, onConfirm, onCancel }: ConfirmModalProps) {
  return (
    <div className={styles.modalShade}>
      <form
        className={styles.mediaDialog}
        role="alertdialog"
        aria-modal="true"
        aria-label={confirmation.title}
        onSubmit={e => {
          e.preventDefault();
          onConfirm();
        }}
        onKeyDown={e => {
          if (e.key === 'Escape') onCancel();
        }}
      >
        <h3>{confirmation.title}</h3>
        <p className={styles.confirmText}>{confirmation.message}</p>
        <div>
          <button type="button" autoFocus onClick={onCancel}>
            Cancelar
          </button>
          <button className={styles.dangerSolid}>{confirmation.confirmLabel}</button>
        </div>
      </form>
    </div>
  );
}
