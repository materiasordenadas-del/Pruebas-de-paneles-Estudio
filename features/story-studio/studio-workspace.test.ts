import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProjectNavigationCommands,
  buildSceneOutlinerTree,
  computeQuickViewPose,
  computeScrubValue,
  detectWorkspacePreset,
  filterCommandItems,
  getWorkspacePreset,
  snapValue,
  type CommandPaletteItem,
} from './studio-workspace';
import type { Sequence, StudioProject, StudioScene } from './model';

const sampleScene: StudioScene = {
  id: 'escena-1',
  name: 'Colina Esmeralda',
  zoneId: 'colina-esmeralda',
  entryIds: [],
  shot: { position: [0, 5, 10], target: [0, 1, 0], fov: 44, transition: 0 },
  light: { sol: 0.85, luna: 0.1 },
  actors: [
    {
      id: 'actor-rocinante',
      characterId: 'rocinante',
      name: 'Rocinante',
      position: [10, 0, 12],
      rotation: 0,
      height: 1.8,
    },
    {
      id: 'actor-quijote',
      characterId: 'don-quijote',
      name: 'Don Quijote',
      position: [10, 1.3, 12],
      rotation: 0,
      height: 1.75,
      montura: { caballoId: 'actor-rocinante' },
    },
  ],
  cameras: [
    {
      id: 'cam-1',
      name: 'Plano General',
      base: { position: [20, 8, 20], target: [10, 1, 12], fov: 44, transition: 0 },
      body: { kind: 'static' },
      aim: { kind: 'actor', actorId: 'actor-quijote', offset: [0, 1.4, 0], smoothing: 0.3 },
    },
    {
      id: 'cam-2',
      name: 'Travelling Lateral',
      base: { position: [14, 4, 18], target: [10, 1.5, 12], fov: 38, transition: 0 },
      body: { kind: 'path', points: [[14, 4, 18], [6, 4, 18]], easing: 'easeInOut' },
      aim: { kind: 'fixed' },
    },
  ],
  sequences: [],
};

const sampleSequence: Sequence = {
  id: 'momento-1',
  name: 'Avance hacia los molinos',
  cues: [
    { id: 'c1', kind: 'dialogue', at: 0, duration: 4, sentenceId: 's1', speakerId: 'actor-quijote' },
    { id: 'c2', kind: 'cameraSwitch', at: 1.5, duration: 3, cameraId: 'cam-2', transition: { kind: 'cut' } },
    { id: 'c3', kind: 'actor', at: 0.5, duration: 5, actorId: 'actor-rocinante', action: 'walk' },
  ],
  gate: { kind: 'continue', prompt: 'Continuar' },
};

sampleScene.sequences = [sampleSequence];

const sampleProject: StudioProject = {
  id: 'proj-1',
  name: 'Don Quijote',
  revision: 1,
  storyId: 'st-1',
  storyVersionId: 'sv-1',
  navigation: { allowLook: true, travel: 'directed' },
  scenes: [sampleScene],
};

test('workspace presets return deterministic layouts and round-trip detection', () => {
  const dir = getWorkspacePreset('director');
  assert.equal(detectWorkspacePreset(dir.layout), 'director');

  const cine = getWorkspacePreset('cinematography');
  assert.equal(cine.layout.leftCollapsed, true);
  assert.equal(cine.layout.rightCollapsed, false);
  assert.equal(detectWorkspacePreset(cine.layout), 'cinematography');

  const edit = getWorkspacePreset('editing');
  assert.ok(edit.layout.dockHeight >= 320);
  assert.equal(detectWorkspacePreset(edit.layout), 'editing');

  const focus = getWorkspacePreset('focus');
  assert.equal(focus.layout.focusMode, true);
  assert.equal(detectWorkspacePreset(focus.layout), 'focus');
});

test('computeScrubValue respects normal, Shift fine, Alt coarse, and min/max clamping', () => {
  assert.equal(computeScrubValue({ startValue: 10, deltaPx: 18, baseStep: 0.1, pixelsPerStep: 6 }), 10.3);
  assert.equal(computeScrubValue({ startValue: 10, deltaPx: 18, baseStep: 0.1, pixelsPerStep: 6, shiftKey: true }), 10.03);
  assert.equal(computeScrubValue({ startValue: 10, deltaPx: 18, baseStep: 0.1, pixelsPerStep: 6, altKey: true }), 13);
  assert.equal(computeScrubValue({ startValue: 5, deltaPx: -600, baseStep: 0.1, pixelsPerStep: 6, min: 0, max: 10 }), 0);
  assert.equal(snapValue(1.37, 0.5), 1.5);
  assert.equal(snapValue(23, 15), 30);
});

test('buildSceneOutlinerTree nests mounted riders under their mount and filters accents', () => {
  const tree = buildSceneOutlinerTree({
    scene: sampleScene,
    sequence: sampleSequence,
    activeCameraId: 'cam-1',
    sentences: [{ id: 's1', text: 'Mira allí, amigo Sancho' }],
  });

  assert.equal(tree.actors.length, 1);
  assert.equal(tree.actors[0].actor.id, 'actor-rocinante');
  assert.equal(tree.actors[0].riders.length, 1);
  assert.equal(tree.actors[0].riders[0].id, 'actor-quijote');
  assert.equal(tree.cameras.length, 2);
  assert.equal(tree.cameras[0].isActive, true);
  assert.equal(tree.clips.length, 3);
  assert.equal(tree.clips[0].cue.id, 'c1'); // sorted by `at`

  // Filtering by rider keeps mount parent with only the matching rider
  const filtered = buildSceneOutlinerTree({
    scene: sampleScene,
    sequence: sampleSequence,
    query: 'quijote',
  });
  assert.equal(filtered.actors.length, 1);
  assert.equal(filtered.actors[0].actor.id, 'actor-rocinante');
  assert.equal(filtered.actors[0].riders.length, 1);
  assert.equal(filtered.actors[0].riders[0].name, 'Don Quijote');
  assert.equal(filtered.cameras.length, 0);
});

test('computeQuickViewPose generates distinct top, front, side, and perspective views', () => {
  const target: [number, number, number] = [10, 2, 12];
  const top = computeQuickViewPose('top', target, 16);
  const front = computeQuickViewPose('front', target, 16);
  const side = computeQuickViewPose('side', target, 16);
  const persp = computeQuickViewPose('perspective', target, 16);

  assert.ok(top.position[1] > target[1] + 20);
  assert.equal(top.position[0], target[0]);
  assert.ok(front.position[2] > target[2] + 10);
  assert.ok(side.position[0] > target[0] + 10);
  assert.ok(persp.position[0] > target[0] && persp.position[1] > target[1] && persp.position[2] > target[2]);
});

test('filterCommandItems ranks exact/prefix matches ahead of substring matches and builds project commands', () => {
  const nav = buildProjectNavigationCommands(sampleProject, sampleScene);
  assert.ok(nav.some(i => i.id === 'actor:actor-quijote'));
  assert.ok(nav.some(i => i.id === 'camera:cam-2'));
  assert.ok(nav.some(i => i.id === 'sequence:momento-1'));

  const items: CommandPaletteItem[] = [
    { id: '1', category: 'Herramientas 3D', title: 'Mover objeto (W)', keywords: 'gizmo' },
    { id: '2', category: 'Cámaras', title: 'Plano General', subtitle: 'Fija' },
    { id: '3', category: 'Guías', title: 'Regla de tercios', keywords: 'composicion' },
  ];
  const res = filterCommandItems(items, 'mover');
  assert.equal(res.length, 1);
  assert.equal(res[0].id, '1');

  const accentRes = filterCommandItems(items, 'composicion');
  assert.equal(accentRes.length, 1);
  assert.equal(accentRes[0].id, '3');
});
