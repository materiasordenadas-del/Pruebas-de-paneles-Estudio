/**
 * Visor 3D del artefacto: escena SIMPLE (colinas, árboles y figuras de caja), no el escenario real.
 * Lo que sí es del Estudio: la cámara en el aire y los actores salen de createCameraVisit (camera-timeline.ts:
 * cortes, mezclas, caminos y lentes de las cámaras con nombre) y la luz de sampleLight (light.ts).
 * «Vista libre» enseña las cámaras (pirámide de visión y camino) para ver si funcionan.
 * three.js va dentro del paquete (misma versión que los Talleres).
 */
import * as THREE_NS from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createCameraVisit } from '@/features/story-studio/camera-timeline';
import { DEFAULT_LIGHT, sampleLight } from '@/features/story-studio/light';
import type { Sequence, StudioScene, Vec3 } from '@/features/story-studio/model';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type T3 = any;
const T_ALL: T3 = { ...THREE_NS, OrbitControls };
const THREE = (): T3 => T_ALL;
const mix = (a: number[], b: number[], k: number) => a.map((v, i) => v + (b[i] - v) * k);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const CAM_COLORS = [0xe8a23a, 0x5b8def, 0x47b07a, 0xd0566b];

export class Visor3D {
  cameraName = '';
  private r: T3; private scene: T3; private cam: T3; private free: T3; private orbit: T3 = null; private isFree = false;
  private sun: T3; private moon: T3; private hemi: T3; private stars: T3; private moonDisc: T3; private sunDisc: T3;
  private actors = new Map<string, T3>(); private helpers: T3; private heights: [number, number, number][] = [];
  private last: { scene: StudioScene; sequence: Sequence; time: number } | null = null;
  private terrainBuilt = false; private terrain: T3 = null; private pickCb: ((p: Vec3) => void) | null = null; private ray: T3 = null;

  constructor(private host: HTMLElement) {
    const T = THREE();
    if (!T) { host.textContent = 'No se pudo cargar three.js'; return; }
    this.r = new T.WebGLRenderer({ antialias: true });
    this.r.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    host.appendChild(this.r.domElement);
    Object.assign(this.r.domElement.style, { width: '100%', height: '100%', display: 'block' });
    this.scene = new T.Scene();
    this.scene.fog = new T.Fog(0x0b1430, 60, 260);
    this.cam = new T.PerspectiveCamera(44, 1, .1, 600);
    this.free = new T.PerspectiveCamera(50, 1, .1, 900);
    this.free.position.set(70, 60, 70);
    this.hemi = new T.HemisphereLight(0x8899cc, 0x223322, .5); this.scene.add(this.hemi);
    this.sun = new T.DirectionalLight(0xffd6a0, 1); this.sun.position.set(-120, 40, -160); this.scene.add(this.sun);
    this.moon = new T.DirectionalLight(0xb8c4ff, .6); this.moon.position.set(80, 120, -140); this.scene.add(this.moon);
    this.sunDisc = new T.Mesh(new T.SphereGeometry(7, 16, 12), new T.MeshBasicMaterial({ color: 0xffe2a8, fog: false, transparent: true }));
    this.moonDisc = new T.Mesh(new T.SphereGeometry(5, 16, 12), new T.MeshBasicMaterial({ color: 0xeef0ff, fog: false, transparent: true }));
    this.scene.add(this.sunDisc, this.moonDisc);
    const sg = new T.BufferGeometry(), sp: number[] = [];
    let q = 7; for (let i = 0; i < 700; i++) { q = (q * 16807) % 2147483647; const a = (q / 2147483647) * Math.PI * 2; q = (q * 16807) % 2147483647; const e = .08 + (q / 2147483647) * 1.3; sp.push(Math.cos(a) * Math.cos(e) * 400, Math.sin(e) * 400, Math.sin(a) * Math.cos(e) * 400); }
    sg.setAttribute('position', new T.Float32BufferAttribute(sp, 3));
    this.stars = new T.Points(sg, new T.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, fog: false }));
    this.scene.add(this.stars);
    this.helpers = new T.Group(); this.helpers.visible = false; this.scene.add(this.helpers);
    if (T.OrbitControls) {
      this.orbit = new T.OrbitControls(this.free, this.r.domElement);
      this.orbit.enabled = false; this.orbit.addEventListener('change', () => this.draw());
    }
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    // Clic en el suelo (colocar personajes, dibujar caminos): igual que el PICK del motor real.
    this.ray = new T.Raycaster();
    let down: [number, number] | null = null;
    const el = this.r.domElement as HTMLElement;
    el.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
    el.addEventListener('pointerup', e => {
      if (!down || !this.pickCb || !this.terrain || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
      const b = el.getBoundingClientRect();
      this.ray.setFromCamera(new T.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1), this.isFree ? this.free : this.cam);
      const hit = this.ray.intersectObject(this.terrain)[0];
      if (hit) { const cb = this.pickCb; cb([+hit.point.x.toFixed(2), +hit.point.y.toFixed(2), +hit.point.z.toFixed(2)]); }
    });
  }

  /** Espera un clic en el suelo y entrega su posición; cb se mantiene hasta cancelPick (caminos de varios puntos). */
  pickGround(cb: (p: Vec3) => void) { this.pickCb = cb; (this.r.domElement as HTMLElement).style.cursor = 'crosshair'; }
  cancelPick() { this.pickCb = null; if (this.r) (this.r.domElement as HTMLElement).style.cursor = ''; }
  /** Plano actual de la cámara visible (lo que guarda «Capturar plano»). */
  currentShot() {
    const c = this.isFree ? this.free : this.cam, T = THREE();
    const dir = new T.Vector3(); c.getWorldDirection(dir);
    const pos: Vec3 = [c.position.x, c.position.y, c.position.z];
    const tgt = this.isFree && this.orbit ? this.orbit.target : c.position.clone().add(dir.multiplyScalar(20));
    return { shot: { position: pos.map(n => +n.toFixed(3)) as Vec3, target: [tgt.x, tgt.y, tgt.z].map(n => +n.toFixed(3)) as Vec3, fov: +c.fov.toFixed(2), transition: 0 }, position: [+tgt.x.toFixed(2), +this.heightAt(tgt.x, tgt.z).toFixed(2), +tgt.z.toFixed(2)] as Vec3 };
  }
  frameActorById(id: string) {
    const g = this.actors.get(id); if (!g || !this.orbit) return;
    this.setFree(true); document.querySelector('[data-artefacto=libre]')?.setAttribute('aria-pressed', 'true');
    this.orbit.target.copy(g.position); this.free.position.copy(g.position).add(new (THREE().Vector3)(8, 5, 8)); this.orbit.update();
  }

  setFree(on: boolean) { this.isFree = on; if (this.orbit) this.orbit.enabled = on; this.helpers.visible = on; this.draw(); }
  focusActors() {
    const first = this.actors.values().next().value; if (!first || !this.orbit) return;
    this.setFree(true); document.querySelector('[data-artefacto=libre]')?.setAttribute('aria-pressed', 'true');
    this.orbit.target.copy(first.position); this.free.position.copy(first.position).add(new (THREE().Vector3)(14, 9, 14)); this.orbit.update();
  }

  private heightAt(x: number, z: number) {
    let w = 0, s = 0;
    for (const [px, py, pz] of this.heights) { const d2 = (x - px) ** 2 + (z - pz) ** 2 + 4; const k = 1 / (d2 * d2); w += k; s += py * k; }
    return (w ? s / w : 0) + Math.sin(x * .07) * .6 + Math.cos(z * .05 + x * .02) * .8 - .4;
  }

  private build(scene: StudioScene, sequence: Sequence) {
    const T = THREE();
    // Alturas de referencia: donde están y por donde caminan los actores (el terreno las acompaña).
    for (const a of scene.actors) this.heights.push([a.position[0], a.position[1], a.position[2]]);
    for (const c of sequence.cues) if (c.kind === 'actor') for (const p of [...(c.path ?? []), ...(c.destination ? [c.destination] : [])]) this.heights.push([p[0], p[1], p[2]]);
    // Las cámaras miran al suelo real: sus objetivos son alturas de referencia, y el terreno queda bajo sus caminos.
    for (const c of scene.cameras ?? []) this.heights.push([c.base.target[0], c.base.target[1], c.base.target[2]]);
    const camGround = (scene.cameras ?? []).flatMap(c => [c.base.position, ...(c.body.kind === 'path' ? c.body.points : [])]);
    const g = new T.PlaneGeometry(320, 320, 160, 160); g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position, col: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      let y = this.heightAt(x, z);
      for (const [cx, cy, cz] of camGround) { const d = Math.hypot(x - cx, z - cz); if (d < 18) y = Math.min(y, cy - 1.8 - d * .1); }
      pos.setY(i, y);
      const k = .5 + .5 * Math.sin(x * .3) * Math.cos(z * .27); col.push(.22 + k * .08, .42 + k * .12, .2);
    }
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
    this.terrain = new T.Mesh(g, new T.MeshLambertMaterial({ vertexColors: true })); this.scene.add(this.terrain);
    const trunk = new T.MeshLambertMaterial({ color: 0x5a3d26 }), leaves = new T.MeshLambertMaterial({ color: 0x2f6b34 }), rock = new T.MeshLambertMaterial({ color: 0x8a8a80 });
    let q = 99; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 90; i++) {
      const x = (rnd() - .5) * 280, z = (rnd() - .5) * 280, y = this.heightAt(x, z);
      if (camGround.some(([cx, , cz]) => Math.hypot(x - cx, z - cz) < 12)) continue; // nada tapa las cámaras
      if (rnd() < .7) { const t = new T.Mesh(new T.CylinderGeometry(.25, .35, 2, 6), trunk); t.position.set(x, y + 1, z); const c = new T.Mesh(new T.ConeGeometry(1.6 + rnd(), 3.5 + rnd() * 2, 7), leaves); c.position.set(x, y + 3.6, z); this.scene.add(t, c); }
      else { const r = new T.Mesh(new T.DodecahedronGeometry(.6 + rnd() * 1.2), rock); r.position.set(x, y + .3, z); this.scene.add(r); }
    }
    // Actores: figuras de caja con su tamaño aproximado (caballo 2,4 m, jinete 1,7 m).
    for (const a of scene.actors) {
      const grp = new T.Group();
      const horse = a.characterId === 'rocinante' || /caballo|rocinante/i.test(a.name);
      const m = new T.MeshLambertMaterial({ color: horse ? 0x7a5536 : 0x8d8d95 });
      if (horse) {
        const body = new T.Mesh(new T.BoxGeometry(.7, .8, 2.1), m); body.position.y = 1.35; grp.add(body);
        const neck = new T.Mesh(new T.BoxGeometry(.35, .9, .4), m); neck.position.set(0, 1.9, .95); neck.rotation.x = -.5; grp.add(neck);
        const head = new T.Mesh(new T.BoxGeometry(.3, .35, .7), m); head.position.set(0, 2.3, 1.3); grp.add(head);
        for (const [lx, lz] of [[-.25, .8], [.25, .8], [-.25, -.8], [.25, -.8]]) { const l = new T.Mesh(new T.BoxGeometry(.16, 1, .16), m); l.position.set(lx, .5, lz); grp.add(l); }
      } else {
        const body = new T.Mesh(new T.CylinderGeometry(.22, .25, 1, 8), m); body.position.y = 1.0; grp.add(body);
        const head = new T.Mesh(new T.SphereGeometry(.17, 10, 8), new T.MeshLambertMaterial({ color: 0xd9b48f })); head.position.y = 1.65; grp.add(head);
        const lance = new T.Mesh(new T.CylinderGeometry(.03, .03, 3, 5), new T.MeshLambertMaterial({ color: 0x6b5a40 })); lance.position.set(.35, 1.4, .6); lance.rotation.x = 1.2; grp.add(lance);
      }
      grp.userData = { horse, mounted: !!a.montura };
      this.actors.set(a.id, grp); this.scene.add(grp);
    }
    // Ayudas de la vista libre: camino de cada cámara y de cada actor.
    (scene.cameras ?? []).forEach((rig, i) => {
      const pts = rig.body.kind === 'path' ? rig.body.points : [rig.base.position];
      const line = new T.Line(new T.BufferGeometry().setFromPoints(pts.map((p: Vec3) => new T.Vector3(...p))), new T.LineBasicMaterial({ color: CAM_COLORS[i % 4] }));
      this.helpers.add(line);
    });
    for (const c of sequence.cues) if (c.kind === 'actor' && c.path?.length) {
      const pts = c.path.map(p => new T.Vector3(p[0], this.heightAt(p[0], p[2]) + .15, p[2]));
      this.helpers.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineDashedMaterial({ color: 0xffffff, dashSize: 1, gapSize: .6 })).computeLineDistances());
    }
    this.terrainBuilt = true;
  }

  update(scene: StudioScene, sequence: Sequence, time: number) {
    const T = THREE(); if (!T || !this.r) return;
    if (!this.terrainBuilt) this.build(scene, sequence);
    this.last = { scene, sequence, time };
    const visit = createCameraVisit(scene, [sequence], [], time, () => undefined);
    const { shot, camera } = visit.program();
    this.cam.position.set(...shot.position); this.cam.lookAt(new T.Vector3(...shot.target)); this.cam.fov = shot.fov; this.cam.updateProjectionMatrix();
    this.cameraName = (camera.id && scene.cameras?.find(c => c.id === camera.id)?.name) || sequence.name;
    // Actores donde los pone el Estudio en este instante (actor-motion vía la visita de cámara).
    const now = visit.actorsAt(visit.now);
    for (const a of now) {
      const g = this.actors.get(a.id); if (!g) continue;
      const rider = a.montura ? now.find(o => o.id === a.montura!.caballoId) : undefined;
      const p = rider ? rider.position : a.position;
      g.position.set(p[0], this.heightAt(p[0], p[2]) + (rider ? 1.3 : 0), p[2]);
      g.rotation.y = (rider ? rider.rotation : a.rotation) ?? 0;
    }
    // Cámaras en la vista libre: una pirámide de visión en su pose actual.
    this.helpers.children.filter((h: T3) => h.userData.rig).forEach((h: T3) => { this.helpers.remove(h); h.dispose?.(); });
    (scene.cameras ?? []).forEach((rig, i) => {
      const pose = visit.cameraNow(rig.id); if (!pose) return;
      const c = new T.PerspectiveCamera(pose.fov, 16 / 9, .5, 6); c.position.set(...pose.position); c.lookAt(new T.Vector3(...pose.target)); c.updateMatrixWorld(); c.updateProjectionMatrix();
      const h = new T.CameraHelper(c); h.userData.rig = true; h.material.color = new T.Color(CAM_COLORS[i % 4]); this.helpers.add(h);
    });
    // Luz dirigida (light.ts): sol y luna en 0–1,5.
    const l = sampleLight(sequence.cues, time, scene.light ?? DEFAULT_LIGHT);
    const day = clamp(l.sol / 1.2, 0, 1), moon = clamp(l.luna, 0, 1.5);
    const top = mix(mix([8, 14, 38], [24, 38, 84], clamp(moon, 0, 1) * .5), [110, 165, 225], day);
    const warm = Math.exp(-((l.sol - .45) ** 2) / .05);
    const low = mix(mix(mix([18, 26, 58], [40, 56, 110], clamp(moon, 0, 1) * .5), [190, 220, 245], day), [255, 168, 110], warm * .7);
    this.scene.background = new T.Color(`rgb(${top.map(Math.round).join(',')})`);
    this.scene.fog.color = new T.Color(`rgb(${low.map(Math.round).join(',')})`);
    this.sun.intensity = l.sol * 1.3; this.moon.intensity = moon * .55; this.hemi.intensity = .25 + day * .5 + moon * .12;
    this.sunDisc.position.set(-150, -10 + clamp(l.sol, 0, 1.5) * 90, -200); this.sunDisc.material.opacity = clamp(l.sol * 2, 0, 1);
    this.moonDisc.position.set(90, 130, -180); this.moonDisc.material.opacity = clamp(moon, 0, 1);
    this.stars.material.opacity = clamp(1 - l.sol * 2.2, 0, 1);
    this.draw();
  }

  private resize() {
    if (!this.r) return;
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.r.setSize(w, h, false); this.cam.aspect = this.free.aspect = w / h; this.cam.updateProjectionMatrix(); this.free.updateProjectionMatrix(); this.draw();
  }
  private draw() { if (this.r) this.r.render(this.scene, this.isFree ? this.free : this.cam); }
}
