"use client";

import styles from './StudioModals.module.css';

export type DirectionCheckItem = {
  message: string;
  sequenceId?: string;
};

export type TransferModalProps = {
  checks: readonly DirectionCheckItem[];
  transferring: boolean;
  onGoToSequence: (sequenceId: string) => void;
  onExportPackage: () => void;
  onExportProject: () => void;
  onImportPackage: (file: File) => void;
  onClose: () => void;
};

/** Modal de comprobación de la historia y exportación/importación de paquetes de puesta en escena. */
export function TransferModal({
  checks,
  transferring,
  onGoToSequence,
  onExportPackage,
  onExportProject,
  onImportPackage,
  onClose,
}: TransferModalProps) {
  return (
    <div className={styles.modalShade}>
      <section className={`${styles.mediaDialog} ${styles.transferDialog}`} role="dialog" aria-modal="true" aria-labelledby="studio-files-title">
        <h3 id="studio-files-title">Archivos de puesta en escena</h3>
        <p>
          El paquete incluye las escenas, cámaras, actuaciones y grabaciones locales. Los modelos y escenarios se utilizan desde sus
          bibliotecas; los audios enlazados por dirección conservan ese enlace.
        </p>
        <details>
          <summary>Comprobación de la historia · {checks.length ? `${checks.length} avisos` : 'sin avisos'}</summary>
          {checks.length ? (
            <ul className={styles.checksList}>
              {checks.map((check, i) => (
                <li key={i}>
                  {check.message}
                  {check.sequenceId && (
                    <button disabled={transferring} onClick={() => onGoToSequence(check.sequenceId!)}>
                      Revisar momento
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p>
              Las rutas y las referencias de modelos, escenarios y grabaciones disponibles no presentan avisos. La revisión artística se
              realiza por separado.
            </p>
          )}
        </details>
        <div className={styles.dialogueActions}>
          <button disabled={transferring} onClick={onExportPackage}>
            {transferring ? 'Procesando…' : 'Exportar paquete con recursos'}
          </button>
          <button disabled={transferring} onClick={onExportProject}>
            Exportar solo dirección
          </button>
          <label className={styles.fileControl}>
            Abrir paquete
            <input
              aria-label="Abrir paquete de puesta en escena"
              type="file"
              accept=".json,application/json"
              disabled={transferring}
              onChange={e => {
                const file = e.target.files?.[0];
                if (file) onImportPackage(file);
                e.target.value = '';
              }}
            />
          </label>
        </div>
        <p>Para abrirlo selecciona primero la misma Story y versión. La importación queda sin guardar y permite deshacer.</p>
        <button disabled={transferring} onClick={onClose}>
          Cerrar
        </button>
      </section>
    </div>
  );
}
