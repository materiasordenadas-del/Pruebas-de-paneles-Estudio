"use client";

import styles from './StudioModals.module.css';

export type EditorialModalProps = {
  text: string;
  editing: boolean;
  onChangeText: (text: string) => void;
  onSave: () => void;
  onCancel: () => void;
};

/** Modal para editar el texto de una intervención creando una nueva versión de borrador de la Story. */
export function EditorialModal({ text, editing, onChangeText, onSave, onCancel }: EditorialModalProps) {
  return (
    <div className={styles.modalShade}>
      <form
        className={styles.mediaDialog}
        onSubmit={e => {
          e.preventDefault();
          onSave();
        }}
      >
        <h3>Editar intervención</h3>
        <label>
          Texto de la Story
          <textarea
            aria-label="Texto de la intervención"
            value={text}
            onChange={e => onChangeText(e.target.value)}
            rows={6}
            maxLength={10000}
            required
            autoFocus
          />
        </label>
        <p>Se guardará una nueva versión de borrador. La versión publicada y sus palabras conservarán sus referencias originales.</p>
        <div>
          <button type="button" disabled={editing} onClick={onCancel}>
            Cancelar
          </button>
          <button className={styles.primary} disabled={editing}>
            {editing ? 'Guardando…' : 'Guardar nueva versión'}
          </button>
        </div>
      </form>
    </div>
  );
}
