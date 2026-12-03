"use client";

import type { StudioAudioAsset } from '@/features/story-studio/browser-media';
import type { Sequence, StudioProject, StudioSource } from '@/features/story-studio/model';
import { StudioScript } from '../../StudioScript';
import type { EditorialState } from '../hooks/useStoryPersistence';
import type { Confirmation } from '../studio-constants';
import { ConfirmModal } from './ConfirmModal';
import { EditorialModal } from './EditorialModal';
import { SoundPickerModal } from './SoundPickerModal';
import { TransferModal, type DirectionCheckItem } from './TransferModal';

export type StudioModalsProps = {
  project: StudioProject;
  source: StudioSource;
  sequence: Sequence;
  soundPicker: boolean;
  soundUrl: string;
  setSoundUrl: (url: string) => void;
  importingAudio: boolean;
  audioAssets: readonly StudioAudioAsset[];
  onImportSound: (file: File) => void;
  onBindSoundAsset: (asset: StudioAudioAsset) => void;
  onCloseSoundPicker: () => void;
  onSubmitSoundUrl: () => void;
  confirmation: Confirmation | null;
  onCancelConfirmation: () => void;
  onConfirmConfirmation: () => void;
  scriptOpen: boolean;
  onCloseScript: () => void;
  onGoToCue: (seqId: string, cueId: string) => void;
  onPlaceSentence: (sentenceId: string) => void;
  onCreateMomentFromSentence: (sentenceId: string) => void;
  onStageUnused: () => void;
  onLineSpeaker: (seqId: string, cueId: string, speakerId: string | null) => void;
  editorial: EditorialState;
  editingEditorial: boolean;
  onChangeEditorialText: (text: string) => void;
  onSaveEditorial: () => void;
  onCancelEditorial: () => void;
  transferOpen: boolean;
  directionChecks: readonly DirectionCheckItem[];
  transferring: boolean;
  onGoToSequenceFromTransfer: (seqId: string) => void;
  onExportPackage: () => void;
  onExportProject: () => void;
  onImportPackage: (file: File) => void;
  onCloseTransfer: () => void;
};

/** Agrupa los 5 modales del Estudio (sonido, confirmación, guion, edición editorial y transferencia de paquetes). */
export function StudioModals({
  project,
  source,
  sequence,
  soundPicker,
  soundUrl,
  setSoundUrl,
  importingAudio,
  audioAssets,
  onImportSound,
  onBindSoundAsset,
  onCloseSoundPicker,
  onSubmitSoundUrl,
  confirmation,
  onCancelConfirmation,
  onConfirmConfirmation,
  scriptOpen,
  onCloseScript,
  onGoToCue,
  onPlaceSentence,
  onCreateMomentFromSentence,
  onStageUnused,
  onLineSpeaker,
  editorial,
  editingEditorial,
  onChangeEditorialText,
  onSaveEditorial,
  onCancelEditorial,
  transferOpen,
  directionChecks,
  transferring,
  onGoToSequenceFromTransfer,
  onExportPackage,
  onExportProject,
  onImportPackage,
  onCloseTransfer,
}: StudioModalsProps) {
  return (
    <>
      {soundPicker && (
        <SoundPickerModal
          soundUrl={soundUrl}
          setSoundUrl={setSoundUrl}
          importingAudio={importingAudio}
          assets={audioAssets}
          onImportSound={onImportSound}
          onBindAsset={onBindSoundAsset}
          onClose={onCloseSoundPicker}
          onSubmitUrl={onSubmitSoundUrl}
        />
      )}
      {confirmation && (
        <ConfirmModal confirmation={confirmation} onCancel={onCancelConfirmation} onConfirm={onConfirmConfirmation} />
      )}
      {scriptOpen && (
        <StudioScript
          project={project}
          source={source}
          currentSequenceId={sequence.id}
          onClose={onCloseScript}
          onGoTo={onGoToCue}
          onPlace={onPlaceSentence}
          onCreateMoment={onCreateMomentFromSentence}
          onStageUnused={onStageUnused}
          onSpeaker={onLineSpeaker}
        />
      )}
      {editorial && (
        <EditorialModal
          text={editorial.text}
          editing={editingEditorial}
          onChangeText={onChangeEditorialText}
          onSave={onSaveEditorial}
          onCancel={onCancelEditorial}
        />
      )}
      {transferOpen && (
        <TransferModal
          checks={directionChecks}
          transferring={transferring}
          onGoToSequence={onGoToSequenceFromTransfer}
          onExportPackage={onExportPackage}
          onExportProject={onExportProject}
          onImportPackage={onImportPackage}
          onClose={onCloseTransfer}
        />
      )}
    </>
  );
}
