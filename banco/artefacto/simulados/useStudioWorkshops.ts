/** SUSTITUTO de hooks/useStudioWorkshops.ts: los Talleres de animación y facial no van en el artefacto. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useRef, useState } from 'react';

export function useStudioWorkshops(p: any) {
  const workshopRef = useRef<any>(null), workshopFlush = useRef<any>(null), workshopClose = useRef<any>(null);
  const [sceneLive, setSceneLive] = useState(false);
  const none = useCallback(async () => true, []);
  const openWorkshop = useCallback(async () => { p.setStatus('Los Talleres (animación y facial) viven en el Estudio real; el artefacto no los incluye.'); }, [p]);
  return {
    workshop: null, workshopRef, shownWorkshop: null, sceneLive, setSceneLive, workshopFlush, workshopClose,
    openWorkshop, closeWorkshop: () => undefined, prepareWorkshops: none, applyBehavior: () => undefined,
    applyMountedBehaviors: () => undefined, applyAttachments: () => undefined, applyLife: () => undefined,
    replaceBehaviors: () => undefined, handleWorkshopClose: () => undefined, handleWorkshopEditor: () => undefined,
  };
}
