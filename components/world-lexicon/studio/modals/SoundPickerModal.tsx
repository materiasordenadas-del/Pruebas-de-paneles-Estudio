"use client";

import type { StudioAudioAsset } from '@/features/story-studio/browser-media';
import styles from './StudioModals.module.css';

export type SoundPickerModalProps = {
  soundUrl: string;
  setSoundUrl: (url: string) => void;
  importingAudio: boolean;
  assets: readonly StudioAudioAsset[];
  onImportSound: (file: File) => void;
  onBindAsset: (asset: StudioAudioAsset) => void;
  onSubmitUrl: () => void;
  onClose: () => void;
};

/** Modal para importar o enlazar un archivo de sonido ambiente en la secuencia actual. */
export function SoundPickerModal({
  soundUrl,
  setSoundUrl,
  importingAudio,
  assets,
  onImportSound,
  onBindAsset,
  onSubmitUrl,
  onClose,
}: SoundPickerModalProps) {
  return (
    <div className={styles.modalShade}>
      <form
        className={styles.mediaDialog}
        onSubmit={e => {
          e.preventDefault();
          onSubmitUrl();
        }}
      >
        <h3>Vincular sonido</h3>
        <div className={styles.audioFilePicker}>
          <label className={styles.fileControl}>
            {importingAudio ? 'Importando…' : 'Elegir audio del equipo'}
            <input
              aria-label="Importar sonido"
              type="file"
              accept="audio/*"
              disabled={importingAudio}
              onChange={e => {
                const file = e.target.files?.[0];
                if (file) onImportSound(file);
                e.target.value = '';
              }}
            />
          </label>
          {assets.map(asset => (
            <button type="button" key={asset.id} onClick={() => onBindAsset(asset)}>
              {asset.name} · {asset.duration.toFixed(1)}s
            </button>
          ))}
        </div>
        <details>
          <summary>Usar una dirección de audio existente</summary>
          <label>
            Dirección del archivo
            <input placeholder="/audio/ambiente.mp3" value={soundUrl} onChange={e => setSoundUrl(e.target.value)} required />
          </label>
          <p>La duración se podrá ajustar en la secuencia.</p>
          <button className={styles.primary}>Vincular dirección</button>
        </details>
        <div>
          <button type="button" disabled={importingAudio} onClick={onClose}>
            Cerrar
          </button>
        </div>
      </form>
    </div>
  );
}
