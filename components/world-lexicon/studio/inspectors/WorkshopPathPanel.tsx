"use client";

import { createPortal } from 'react-dom';
import { PathControls } from './PathControls';
import type { MomentPanelProps } from './MomentPanel';
import theme from '../StoryStudio.module.css';
import styles from './MomentPanel.module.css';

export function WorkshopPathPanel(props: Pick<MomentPanelProps, 'selectedCue' | 'pathPoint' | 'setPathPoint' |
  'scene' | 'sequence' | 'cueStart' | 'connected' | 'picking' | 'drawWalkPath' | 'editSequence' | 'capture' | 'pickWalkDestination'>) {
  const cue = props.selectedCue;
  const slot = typeof document === 'undefined' ? null : document.querySelector('[data-workshop-root="animacion"] #colRight');
  if (!slot || cue?.kind !== 'actor' || props.pathPoint?.cueId !== cue.id) return null;
  return createPortal(
    <div className={`${theme.studioScope} ${styles.workshopPathPanel}`}>
      <PathControls cue={cue} scene={props.scene} sequence={props.sequence} start={props.cueStart(cue.id)}
        index={props.pathPoint.index} connected={props.connected} picking={props.picking}
        draw={props.drawWalkPath} editSequence={props.editSequence} clearSelection={() => props.setPathPoint(null)}
        capture={props.capture} pickDestination={props.pickWalkDestination} />
    </div>, slot);
}
