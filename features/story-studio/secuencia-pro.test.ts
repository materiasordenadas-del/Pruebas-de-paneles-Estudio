import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_LIGHT,
  lightAtmosphereColors,
  lightProblem,
  sampleLight,
  type SceneLight,
} from './light';
import { validateProject, type Cue, type CustomTrack, type Sequence, type StudioProject, type StudioSource } from './model';
import { cueTrack } from './timing';
import {
  buildSoundWaveformPath,
  fallbackWaveformPeaks,
  sampleEnvelopeAt,
} from './audio-waveform';
import {
  addCustomTrack,
  fadeSoundEnvelope,
  filterTrackRows,
  findCustomTrack,
  findNearestLightPoint,
  findNearestSoundPoint,
  gainSoundEnvelope,
  insertLightCue,
  lightEnvelopePoints,
  normalizeLightEnvelope,
  normalizeSoundEnvelope,
  pickLightChannelAt,
  removeCustomTrack,
  renameCustomTrack,
  resetLightEnvelopes,
  scaleCueSpeed,
  setCameraCueEasing,
  setLightChannelEnvelope,
  setLightTarget,
  setSoundEnvelope,
  shiftLightEnvelope,
  shiftSoundEnvelope,
  soundVolumeAt,
  suggestCustomTrackName,
  upsertLightEnvelopePoint,
  upsertSoundEnvelopePoint,
} from './secuencia-pro';

const mockSource: StudioSource = {
  storyId: 's1',
  storyVersionId: 'v1',
  title: 'Prueba',
  status: 'DRAFT',
  blueprintId: null,
  sentences: [{ id: 'f1', text: 'Hola mundo.' }],
};

function makeProject(cues: Cue[], light?: SceneLight): StudioProject {
  return {
    schema: 1,
    id: 'p1',
    name: 'Proyecto prueba',
    storyId: 's1',
    storyVersionId: 'v1',
    revision: 1,
    navigation: { allowLook: true, travel: 'directed' },
    scenes: [
      {
        id: 'sc1',
        name: 'Escena 1',
        zoneId: 'colina-esmeralda',
        actors: [{ id: 'a1', characterId: 'rocinante', name: 'Rocinante', position: [0, 0, 0], rotation: 0, height: 2 }],
        shot: { position: [5, 5, 5], target: [0, 1, 0], fov: 45, transition: 0 },
        entryIds: [],
        light,
        cameras: [
          {
            id: 'cam1',
            name: 'Cámara 1',
            base: { position: [4, 3, 4], target: [0, 1, 0], fov: 44, transition: 0 },
            body: { kind: 'path', points: [[4, 3, 4], [8, 3, 4]] },
            aim: { kind: 'fixed' },
          },
        ],
        sequences: [{ id: 'seq1', name: 'Momento 1', cues, gate: { kind: 'auto' } }],
      },
    ],
  };
}

test('sampleLight interpolates sol, luna, temperatura, anguloSol, and niebla with backwards compatibility', () => {
  const legacyCues: Cue[] = [
    { id: 'l1', kind: 'light', at: 0, duration: 4, light: { sol: 1.0, luna: 0.2 }, easing: 'linear', label: 'Día' },
  ];
  const midLegacy = sampleLight(legacyCues, 2, { sol: 0.2, luna: 1.0 });
  assert.equal(Number(midLegacy.sol.toFixed(2)), 0.6);
  assert.equal(Number(midLegacy.luna.toFixed(2)), 0.6);
  assert.equal(midLegacy.temperatura, undefined);
  assert.equal(midLegacy.niebla, undefined);

  const extendedCues: Cue[] = [
    {
      id: 'l2',
      kind: 'light',
      at: 0,
      duration: 4,
      light: { sol: 1.0, luna: 0, temperatura: 0.8, anguloSol: 90, niebla: 0.8 },
      easing: 'linear',
      label: 'Atardecer cálido',
    },
  ];
  const midExt = sampleLight(extendedCues, 2, { sol: 0.2, luna: 0.4, temperatura: -0.4, anguloSol: -90, niebla: 0.2 });
  assert.equal(Number(midExt.temperatura!.toFixed(2)), 0.2);
  assert.equal(Number(midExt.niebla!.toFixed(2)), 0.5);
  assert.equal(lightProblem(midExt), null);
  assert.notEqual(lightProblem({ sol: 0.5, luna: 0.5, temperatura: 2.5 }), null);
  assert.notEqual(lightProblem({ sol: 0.5, luna: 0.5, niebla: -0.1 }), null);

  const colorsWarm = lightAtmosphereColors({ sol: 0.5, luna: 0.1, temperatura: 0.9, niebla: 0.2 });
  const colorsCool = lightAtmosphereColors({ sol: 0.5, luna: 0.1, temperatura: -0.9, niebla: 0.2 });
  assert.ok(colorsWarm.horizon[0] > colorsCool.horizon[0], 'warm horizon should have more red channel');
  assert.ok(colorsCool.top[2] > colorsWarm.top[2], 'cool sky should have more blue channel');
});

test('setLightTarget and insertLightCue preserve and clamp extended lighting fields', () => {
  const { cues, id } = insertLightCue([], DEFAULT_LIGHT, 2, {
    light: { sol: 0.9, luna: 0.1, temperatura: 0.5, anguloSol: 45, niebla: 0.6 },
    label: 'Cálido',
  });
  const updated = setLightTarget(cues, id, { temperatura: 2, niebla: -1, anguloSol: 200 });
  const cue = updated[0];
  assert.equal(cue.kind, 'light');
  if (cue.kind === 'light') {
    assert.equal(cue.light.temperatura, 1);
    assert.equal(cue.light.niebla, 0);
    assert.equal(cue.light.anguloSol, 180);
  }
});

test('sound volumeEnvelope normalization, fades, dB gain, evaluation, and validateProject', () => {
  const baseCue: Extract<Cue, { kind: 'sound' }> = {
    id: 'snd1',
    kind: 'sound',
    at: 0,
    duration: 10,
    audioUrl: './audio/noche.wav',
    volume: 0.5,
    label: 'Noche',
  };
  assert.equal(soundVolumeAt(baseCue, 0.5), 0.5);

  const faded = fadeSoundEnvelope([{ at: 0, volume: 1 }, { at: 1, volume: 1 }], 'in', 2, 10);
  assert.equal(faded[0].at, 0);
  assert.equal(faded[0].volume, 0);
  assert.equal(faded[faded.length - 1].at, 1);
  assert.equal(Number(sampleEnvelopeAt(faded, 0.1).toFixed(2)), 0.5);

  const boosted = gainSoundEnvelope(faded, 6);
  assert.ok(boosted[boosted.length - 1].volume > 1.4 && boosted[boosted.length - 1].volume <= 1.5);

  const cues = setSoundEnvelope([baseCue], 'snd1', boosted);
  const project = makeProject(cues, { sol: 0.4, luna: 0.5, temperatura: 0.2, anguloSol: -40, niebla: 0.3 });
  assert.doesNotThrow(() => validateProject(project, mockSource));

  const peaks = fallbackWaveformPeaks('./audio/noche.wav', 64);
  assert.equal(peaks.length, 64);
  const svgPath = buildSoundWaveformPath(peaks, faded, 0.8);
  assert.ok(svgPath.startsWith('M ') && svgPath.endsWith(' Z'));

  const badProject = makeProject([{ ...baseCue, volumeEnvelope: [{ at: 0.2, volume: 1 }, { at: 1, volume: 1 }] }]);
  assert.throws(() => validateProject(badProject, mockSource), /Envolvente de sonido inválida/);
  assert.equal(normalizeSoundEnvelope([]).length, 2);
});

test('scaleCueSpeed and setCameraCueEasing adjust camera clip timing deterministically', () => {
  const cues: Cue[] = [
    { id: 'm1', kind: 'cameraMove', at: 0, duration: 8, cameraId: 'cam1', from: 0, to: 1, easing: 'linear' },
    {
      id: 'sw1',
      kind: 'cameraSwitch',
      at: 8,
      duration: 2,
      cameraId: 'cam1',
      label: 'Cámara 1',
      transition: { kind: 'blend', duration: 2, easing: 'linear', route: 'linear' },
    },
  ];
  const faster = scaleCueSpeed(cues, 'm1', 2);
  assert.equal(faster[0].duration, 4);
  const slower = scaleCueSpeed(faster, 'sw1', 0.5);
  assert.equal(slower[1].duration, 4);
  if (slower[1].kind === 'cameraSwitch' && slower[1].transition.kind === 'blend') {
    assert.equal(slower[1].transition.duration, 4);
  }
  const eased = setCameraCueEasing(slower, 'm1', 'easeInOut');
  assert.equal(eased[0].kind === 'cameraMove' ? eased[0].easing : '', 'easeInOut');
});

test('filterTrackRows filters categories and individual tracks cleanly', () => {
  const rows = [
    { id: 'camera' },
    { id: 'camera:cam1' },
    { id: 'actor:a1' },
    { id: 'gallop-audio' },
    { id: 'dialogue' },
    { id: 'sound' },
    { id: 'light' },
  ];
  assert.deepEqual(filterTrackRows(rows, 'all').map(r => r.id), rows.map(r => r.id));
  assert.deepEqual(filterTrackRows(rows, 'camera').map(r => r.id), ['camera', 'camera:cam1']);
  assert.deepEqual(filterTrackRows(rows, 'audio').map(r => r.id), ['gallop-audio', 'sound']);
  assert.deepEqual(filterTrackRows(rows, 'light').map(r => r.id), ['light']);
  assert.deepEqual(filterTrackRows(rows, 'acting').map(r => r.id), ['actor:a1', 'dialogue']);
  assert.deepEqual(filterTrackRows(rows, 'track:camera:cam1').map(r => r.id), ['camera:cam1']);
});

test('full-wave regulator helpers for sound envelope and multipoint light curves work anywhere along the clip', () => {
  const flat = [{ at: 0, volume: 1 }, { at: 1, volume: 1 }];
  assert.equal(findNearestSoundPoint(flat, 0.5, 1), -1);
  assert.equal(findNearestSoundPoint(flat, 0.01, 1.05), 0);

  const upserted = upsertSoundEnvelopePoint(flat, 0.45, 0.6);
  assert.equal(upserted.points.length, 3);
  assert.equal(upserted.index, 1);
  assert.equal(upserted.points[1].at, 0.45);
  assert.equal(upserted.points[1].volume, 0.6);

  const shifted = shiftSoundEnvelope(upserted.points, 0.3);
  assert.equal(shifted[0].volume, 1.3);
  assert.equal(shifted[1].volume, 0.9);
  assert.equal(shifted[2].volume, 1.3);

  assert.equal(pickLightChannelAt(0.4, 0.9, 0.85), 'luna');
  assert.equal(pickLightChannelAt(0.4, 0.9, 0.45), 'sol');
  assert.equal(pickLightChannelAt(0.4, 0.9, 0.85, 'sol'), 'sol');

  const startLight: SceneLight = { sol: 0.25, luna: 1.0 };
  const baseLightCue: Extract<Cue, { kind: 'light' }> = {
    id: 'l-env',
    kind: 'light',
    at: 0,
    duration: 10,
    light: { sol: 0.45, luna: 0.3 },
    easing: 'easeInOut',
    label: 'Amanecer',
  };
  const solPts = lightEnvelopePoints(baseLightCue, 'sol', startLight);
  assert.deepEqual(solPts, [{ at: 0, value: 0.25 }, { at: 1, value: 0.45 }]);
  assert.equal(findNearestLightPoint(solPts, 0.5, 0.35), -1);
  assert.equal(findNearestLightPoint(solPts, 0.01, 0.27), 0);

  const upSol = upsertLightEnvelopePoint(solPts, 0.4, 1.35);
  assert.equal(upSol.points.length, 3);
  assert.equal(upSol.points[1].at, 0.4);
  assert.equal(upSol.points[1].value, 1.35);

  const shiftedSol = shiftLightEnvelope(upSol.points, 0.1);
  assert.equal(shiftedSol[0].value, 0.35);
  assert.equal(shiftedSol[1].value, 1.45);

  const cuesWithEnv = setLightChannelEnvelope([baseLightCue], 'l-env', 'sol', upSol.points, startLight);
  const editedCue = cuesWithEnv[0] as Extract<Cue, { kind: 'light' }>;
  assert.equal(editedCue.solEnvelope?.length, 3);
  assert.equal(Number(sampleLight(cuesWithEnv, 4, startLight).sol.toFixed(2)), 1.35);
  assert.equal(Number(sampleLight(cuesWithEnv, 2, startLight).sol.toFixed(2)), 0.8);
  assert.equal(Number(sampleLight(cuesWithEnv, 10, startLight).sol.toFixed(2)), 0.45);
  assert.doesNotThrow(() => validateProject(makeProject(cuesWithEnv, startLight), mockSource));

  const badLightProj = makeProject([{ ...editedCue, solEnvelope: [{ at: 0.2, value: 0.5 }, { at: 1, value: 0.5 }] }], startLight);
  assert.throws(() => validateProject(badLightProj, mockSource), /Curva de sol inválida/);
  assert.equal(normalizeLightEnvelope([]).length, 2);

  const reset = resetLightEnvelopes(cuesWithEnv, 'l-env')[0] as Extract<Cue, { kind: 'light' }>;
  assert.equal(reset.solEnvelope, undefined);
});

test('custom tracks support add, rename, remove, filtering, cueTrack routing, and project validation', () => {
  let seq: Sequence = { id: 'seq1', name: 'Momento 1', cues: [], gate: { kind: 'auto' } };
  assert.equal(suggestCustomTrackName(seq, 'sound'), 'Sonido 2');

  const added1 = addCustomTrack(seq, { kind: 'sound' }, () => 'trk-sfx');
  seq = added1.sequence;
  assert.equal(added1.track.id, 'trk-sfx');
  assert.equal(added1.track.name, 'Sonido 2');
  assert.equal(findCustomTrack(seq, 'custom:trk-sfx')?.name, 'Sonido 2');

  const added2 = addCustomTrack(seq, { kind: 'light', name: 'Relámpagos' }, () => 'trk-flash');
  seq = added2.sequence;
  const added3 = addCustomTrack(seq, { kind: 'actor', actorId: 'a1', actorName: 'Rocinante' }, () => 'trk-act');
  seq = added3.sequence;
  assert.equal(added3.track.name, 'Rocinante (capa) 2');
  assert.equal(added3.track.actorId, 'a1');

  seq = renameCustomTrack(seq, 'trk-sfx', 'Música de fondo');
  assert.equal(findCustomTrack(seq, 'custom:trk-sfx')?.name, 'Música de fondo');

  const lightAdded = insertLightCue(seq.cues, DEFAULT_LIGHT, 1.5, { label: 'Rayo', trackId: 'trk-flash' });
  const soundCue: Cue = {
    id: 'snd-custom',
    kind: 'sound',
    at: 0,
    duration: 4,
    audioUrl: './audio/noche.wav',
    volume: 0.7,
    label: 'Fondo',
    trackId: 'trk-sfx',
  };
  seq = { ...seq, cues: [...lightAdded.cues, soundCue] };

  assert.equal(cueTrack(soundCue), 'custom:trk-sfx');
  assert.equal(cueTrack(lightAdded.cues[0]), 'custom:trk-flash');

  const rows = [
    { id: 'camera' },
    { id: 'sound' },
    { id: 'light' },
    { id: 'custom:trk-sfx' },
    { id: 'custom:trk-flash' },
    { id: 'custom:trk-act' },
  ];
  const customTracks: CustomTrack[] = seq.customTracks ?? [];
  assert.deepEqual(filterTrackRows(rows, 'audio', customTracks).map(r => r.id), ['sound', 'custom:trk-sfx']);
  assert.deepEqual(filterTrackRows(rows, 'light', customTracks).map(r => r.id), ['light', 'custom:trk-flash']);
  assert.deepEqual(filterTrackRows(rows, 'acting', customTracks).map(r => r.id), ['custom:trk-act']);
  assert.deepEqual(filterTrackRows(rows, 'track:custom:trk-sfx', customTracks).map(r => r.id), ['custom:trk-sfx']);

  const validProject = makeProject(seq.cues);
  validProject.scenes[0].sequences[0] = seq;
  assert.doesNotThrow(() => validateProject(validProject, mockSource));

  const danglingProject = makeProject([{ ...soundCue, trackId: 'trk-inexistente' }]);
  danglingProject.scenes[0].sequences[0].customTracks = customTracks;
  assert.throws(() => validateProject(danglingProject, mockSource), /pista inexistente/);

  const removed = removeCustomTrack(seq, 'trk-sfx');
  assert.equal(removed.removedCues, 1);
  assert.equal(removed.sequence.cues.length, 1);
  assert.equal(removed.sequence.customTracks?.length, 2);
});

