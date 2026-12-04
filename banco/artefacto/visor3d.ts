/**
 * Visor 3D del artefacto: escena ligera (colinas, árboles y figuras de caja) con la cámara
 * dirigida real (createCameraVisit), luz atmosférica extendida (light.ts), manipulación 3D
 * con TransformControls (Mover/Rotar), pilotaje libre (órbita + WASD/QE), menú contextual 3D
 * y recuadro PiP del estudiante mediante scissor viewport en un único WebGLRenderer.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { createCameraVisit } from '@/features/story-studio/camera-timeline';
import {
  DEFAULT_LIGHT,
  LIGHT_DEFAULTS,
  lightAtmosphereColors,
  sampleLight,
  type SceneLight,
} from '@/features/story-studio/light';
import type { Sequence, StudioScene, Vec3 } from '@/features/story-studio/model';
import {
  computeQuickViewPose,
  type GizmoSpace,
  type GizmoTool,
  type QuickCameraView,
} from '@/features/story-studio/studio-workspace';
import type { RenderStatsSnapshot } from '@/components/world-lexicon/studio/chrome/ViewportGuidesOverlay';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const round2 = (n: number) => Math.round(n * 100) / 100;
const CAM_COLORS = [0xe8a23a, 0x5b8def, 0x47b07a, 0xd0566b];
const SELECTED_CAM_COLOR = 0x2563eb;

export type CameraGizmoInfo = {
  cameraId: string;
  index: number;
  name: string;
  count: number;
  mode: 'translate' | 'rotate';
};

export type CameraTransformCommit =
  | { kind: 'camera'; cameraId: string; position: Vec3; target: Vec3 }
  | { kind: 'waypoint'; cameraId: string; index: number; point: Vec3 };

export type Visor3DCallbacks = {
  onCameraSelect?: (info: CameraGizmoInfo | null) => void;
  onCameraContextMenu?: (cameraId: string, clientX: number, clientY: number) => void;
  onCameraTransformCommit?: (commit: CameraTransformCommit) => void;
  onPilotCommit?: (cameraId: string, shot: { position: Vec3; target: Vec3; fov: number }) => void;
  onFreeChange?: (free: boolean) => void;
  onActorSelect?: (actorId: string) => void;
  onActorTransformCommit?: (actorId: string, position: Vec3, rotation: number) => void;
  onRenderStats?: (stats: RenderStatsSnapshot) => void;
};

type RigVisual = {
  cameraId: string;
  color: number;
  frustumCam: THREE.PerspectiveCamera;
  frustumHelper: THREE.CameraHelper;
  bodyGroup: THREE.Group;
  bodyMesh: THREE.Mesh;
  lensMesh: THREE.Mesh;
  aimLine: THREE.Line;
  aimGeom: THREE.BufferGeometry;
  pathLine: THREE.Line | null;
  pathGeom: THREE.BufferGeometry | null;
  waypoints: THREE.Mesh[];
  lastPos: THREE.Vector3;
  lastTarget: THREE.Vector3;
  lastFov: number;
};

function detectSoftwareWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : String(gl.getParameter(gl.RENDERER) || '');
    return /SwiftShader|llvmpipe|Software|Mesa|Microsoft Basic Render/i.test(rendererStr);
  } catch {
    return false;
  }
}

export class Visor3D {
  cameraName = '';
  private r: THREE.WebGLRenderer;
  private isSoftwareGl: boolean;
  private scene: THREE.Scene;
  private cam: THREE.PerspectiveCamera;
  private free: THREE.PerspectiveCamera;
  private orbit: OrbitControls;
  private tc: TransformControls;
  private tcHelper: THREE.Object3D;
  private gizmoAnchor: THREE.Object3D;
  private isFree = false;
  private studentInset = true;
  private pilotCameraId: string | null = null;
  private selectedCameraId: string | null = null;
  private selectedActorId: string | null = null;
  private gizmoTool: GizmoTool = 'select';
  private gizmoSpace: GizmoSpace = 'world';
  private snapEnabled = false;
  private gizmoTarget: { cameraId: string; index: number; name: string } | null = null;
  private gizmoActorId: string | null = null;
  private gizmoMode: 'translate' | 'rotate' = 'translate';
  private gizmoDragging = false;
  private gizmoStartPos = new THREE.Vector3();
  private gizmoStartTarget = new THREE.Vector3();
  private gizmoStartQuat = new THREE.Quaternion();
  private gizmoStartOffset = new THREE.Vector3();
  private gizmoStartYaw = 0;
  private gizmoLivePos = new THREE.Vector3();
  private gizmoLiveTarget = new THREE.Vector3();
  private gizmoLiveYaw = 0;
  private liveLightOverride: SceneLight | null = null;

  private sun: THREE.DirectionalLight;
  private moon: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private stars: THREE.Points;
  private moonDisc: THREE.Mesh;
  private sunDisc: THREE.Mesh;
  private selectionRing: THREE.Mesh;
  private gridHelper: THREE.GridHelper;
  private gridVisible = false;
  private statsEnabled = false;
  private lastStatsTime = 0;
  private actors = new Map<string, THREE.Group>();
  private actorPickTargets: THREE.Object3D[] = [];
  private helpers: THREE.Group;
  private rigVisuals = new Map<string, RigVisual>();
  private pickTargets: THREE.Object3D[] = [];
  private actorPathsBuilt = false;
  private heights: [number, number, number][] = [];
  private last: { scene: StudioScene; sequence: Sequence; time: number } | null = null;
  private terrainBuilt = false;
  private terrain: THREE.Mesh | null = null;
  private pickCb: ((p: Vec3) => void) | null = null;
  private ray = new THREE.Raycaster();
  private cbs: Visor3DCallbacks = {};

  // Smooth damped camera transition state (zero per-frame allocations)
  private camTransitionActive = false;
  private camTransitionGoalPos = new THREE.Vector3();
  private camTransitionGoalTarget = new THREE.Vector3();
  private camTransitionLastTime = 0;
  private camTransitionRaf = 0;

  // Reusable shared geometries for camera visuals
  private bodyBoxGeom = new THREE.BoxGeometry(0.9, 0.56, 1.15);
  private lensConeGeom = new THREE.ConeGeometry(0.32, 0.55, 8);
  private waypointSphereGeom = new THREE.SphereGeometry(0.45, 12, 10);

  // Reusable scratch objects (zero per-frame allocations)
  private _v1 = new THREE.Vector3();
  private _v2 = new THREE.Vector3();
  private _v3 = new THREE.Vector3();
  private _q1 = new THREE.Quaternion();
  private _q2 = new THREE.Quaternion();
  private _e1 = new THREE.Euler(0, 0, 0, 'YXZ');
  private _c1 = new THREE.Color();
  private _c2 = new THREE.Color();
  private _ndc = new THREE.Vector2();

  // Coalesced rendering & software WebGL fence sync
  private rafPending = 0;
  private activeCameraId: string | null = null;
  private keysPressed = new Set<string>();
  private flyRaf = 0;
  private lastFlyTime = 0;
  private resizeObserver: ResizeObserver;

  constructor(private host: HTMLElement) {
    this.isSoftwareGl = detectSoftwareWebGL();
    this.r = new THREE.WebGLRenderer({ antialias: !this.isSoftwareGl, powerPreference: 'high-performance' });
    this.r.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(2, devicePixelRatio || 1));
    this.r.autoClear = true;
    host.appendChild(this.r.domElement);
    Object.assign(this.r.domElement.style, { width: '100%', height: '100%', display: 'block' });

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1430);
    this.scene.fog = new THREE.Fog(0x0b1430, 60, 260);
    this.cam = new THREE.PerspectiveCamera(44, 1, 0.1, 600);
    this.free = new THREE.PerspectiveCamera(50, 1, 0.1, 900);
    this.free.position.set(70, 60, 70);

    this.hemi = new THREE.HemisphereLight(0x8899cc, 0x223322, 0.5);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffd6a0, 1);
    this.sun.position.set(-120, 40, -160);
    this.scene.add(this.sun);
    this.moon = new THREE.DirectionalLight(0xb8c4ff, 0.6);
    this.moon.position.set(80, 120, -140);
    this.scene.add(this.moon);

    this.sunDisc = new THREE.Mesh(
      new THREE.SphereGeometry(7, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xffe2a8, fog: false, transparent: true }),
    );
    this.moonDisc = new THREE.Mesh(
      new THREE.SphereGeometry(5, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xeef0ff, fog: false, transparent: true }),
    );
    this.scene.add(this.sunDisc, this.moonDisc);

    const sg = new THREE.BufferGeometry();
    const sp: number[] = [];
    let q = 7;
    for (let i = 0; i < 700; i++) {
      q = (q * 16807) % 2147483647;
      const a = (q / 2147483647) * Math.PI * 2;
      q = (q * 16807) % 2147483647;
      const e = 0.08 + (q / 2147483647) * 1.3;
      sp.push(Math.cos(a) * Math.cos(e) * 400, Math.sin(e) * 400, Math.sin(a) * Math.cos(e) * 400);
    }
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    this.stars = new THREE.Points(
      sg,
      new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, fog: false }),
    );
    this.scene.add(this.stars);

    this.helpers = new THREE.Group();
    this.helpers.visible = false;
    this.scene.add(this.helpers);

    // Director-blue selection ring for selected 3D actor
    const ringGeom = new THREE.RingGeometry(0.68, 0.88, 36);
    ringGeom.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x2563eb,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.selectionRing = new THREE.Mesh(ringGeom, ringMat);
    this.selectionRing.visible = false;
    this.selectionRing.renderOrder = 2;
    this.scene.add(this.selectionRing);

    // Toggleable 3D spatial reference grid
    this.gridHelper = new THREE.GridHelper(160, 80, 0x2563eb, 0x94a3b8);
    const gridMats = Array.isArray(this.gridHelper.material) ? this.gridHelper.material : [this.gridHelper.material];
    for (const gm of gridMats) {
      gm.transparent = true;
      gm.opacity = 0.34;
      gm.depthWrite = false;
    }
    this.gridHelper.visible = false;
    this.scene.add(this.gridHelper);

    // Orient lens cone along -Z (camera forward)
    this.lensConeGeom.rotateX(Math.PI / 2);

    // Orbit controls
    this.orbit = new OrbitControls(this.free, this.r.domElement);
    this.orbit.enabled = false;
    this.orbit.enableDamping = false;
    this.orbit.addEventListener('start', () => {
      this.cancelCameraTransition();
    });
    this.orbit.addEventListener('change', () => {
      if (this.pilotCameraId && this.isFree) {
        this.syncPilotLiveVisual();
      }
      this.requestRender();
    });
    this.orbit.addEventListener('end', () => {
      if (this.pilotCameraId && this.isFree) {
        this.emitPilotCommit();
      }
    });

    // TransformControls for camera body, path waypoints, and selected actors
    this.gizmoAnchor = new THREE.Object3D();
    this.scene.add(this.gizmoAnchor);
    this.tc = new TransformControls(this.free, this.r.domElement);
    this.tc.setSize(0.85);
    this.tcHelper = this.tc.getHelper();
    this.tcHelper.visible = false;
    this.scene.add(this.tcHelper);

    this.tc.addEventListener('dragging-changed', (ev: { value: unknown }) => {
      const dragging = Boolean(ev.value);
      this.gizmoDragging = dragging;
      this.orbit.enabled = !dragging && this.isFree;
      if (dragging) {
        this.cancelCameraTransition();
        this.captureGizmoDragStart();
      } else {
        this.commitGizmoDrag();
      }
      this.requestRender();
    });

    this.tc.addEventListener('objectChange', () => {
      if (!this.gizmoDragging || (!this.gizmoTarget && !this.gizmoActorId)) return;
      this.applyGizmoDragLive();
      this.requestRender();
    });

    // Pointer interaction (ground picking, camera/waypoint & actor selection, 3D context menu)
    const el = this.r.domElement;
    let leftDown: [number, number] | null = null;
    let rightDown: [number, number] | null = null;

    el.addEventListener('pointerdown', (e: PointerEvent) => {
      if (e.button === 0) leftDown = [e.clientX, e.clientY];
      if (e.button === 2) rightDown = [e.clientX, e.clientY];
    });

    el.addEventListener('pointerup', (e: PointerEvent) => {
      if (e.button !== 0 || !leftDown) return;
      const dist = Math.hypot(e.clientX - leftDown[0], e.clientY - leftDown[1]);
      leftDown = null;
      if (dist > 5 || this.gizmoDragging) return;

      const b = el.getBoundingClientRect();
      this._ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
      const activeCam = this.isFree ? this.free : this.cam;
      this.ray.setFromCamera(this._ndc, activeCam);

      if (this.pickCb && this.terrain) {
        const hit = this.ray.intersectObject(this.terrain)[0];
        if (hit) {
          this.pickCb([round2(hit.point.x), round2(hit.point.y), round2(hit.point.z)]);
        }
        return;
      }

      if (this.isFree && !this.pilotCameraId && this.pickTargets.length > 0) {
        const hit = this.ray.intersectObjects(this.pickTargets, false)[0];
        if (hit) {
          const ud = hit.object.userData as { pickKind?: string; cameraId?: string; index?: number };
          if (ud.cameraId) {
            const idx = ud.pickKind === 'waypoint' ? (ud.index ?? 0) : -1;
            this.gizmoActorId = null;
            this.selectGizmo(ud.cameraId, idx, idx >= 0 ? 'translate' : this.gizmoMode);
            return;
          }
        }
      }

      if (!this.pilotCameraId && this.actorPickTargets.length > 0) {
        const actorHit = this.ray.intersectObjects(this.actorPickTargets, false)[0];
        if (actorHit) {
          const ud = actorHit.object.userData as { pickKind?: string; actorId?: string };
          if (ud.pickKind === 'actor' && ud.actorId) {
            this.selectActorInViewport(ud.actorId);
            return;
          }
        }
      }
    });

    el.addEventListener('contextmenu', (e: MouseEvent) => {
      if (!this.isFree) return;
      const dist = rightDown ? Math.hypot(e.clientX - rightDown[0], e.clientY - rightDown[1]) : 0;
      rightDown = null;
      if (dist > 6) return;

      const b = el.getBoundingClientRect();
      this._ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
      this.ray.setFromCamera(this._ndc, this.free);
      const hit = this.pickTargets.length > 0 ? this.ray.intersectObjects(this.pickTargets, false)[0] : undefined;
      const ud = hit?.object.userData as { cameraId?: string; pickKind?: string; index?: number } | undefined;
      const targetCamId = ud?.cameraId ?? this.selectedCameraId ?? this.activeCameraId ?? this.last?.scene.cameras?.[0]?.id;
      if (!targetCamId) return;
      e.preventDefault();
      if (ud?.cameraId) {
        this.selectGizmo(ud.cameraId, ud.pickKind === 'waypoint' ? (ud.index ?? 0) : -1);
      }
      this.cbs.onCameraContextMenu?.(targetCamId, e.clientX, e.clientY);
    });

    // WASD / QE pilot flight listeners
    window.addEventListener('keydown', this.handlePilotKeyDown);
    window.addEventListener('keyup', this.handlePilotKeyUp);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
  }

  setCallbacks(cbs: Visor3DCallbacks) {
    this.cbs = { ...this.cbs, ...cbs };
  }

  /** Espera un clic en el suelo y entrega su posición. */
  pickGround(cb: (p: Vec3) => void) {
    this.pickCb = cb;
    this.r.domElement.style.cursor = 'crosshair';
  }

  cancelPick() {
    this.pickCb = null;
    this.r.domElement.style.cursor = '';
  }

  /** Plano actual de la cámara visible (lo que guarda «Capturar plano»). */
  currentShot() {
    const c = this.isFree ? this.free : this.cam;
    c.getWorldDirection(this._v1);
    const pos: Vec3 = [round3(c.position.x), round3(c.position.y), round3(c.position.z)];
    const tgt = this.isFree ? this.orbit.target : this._v2.copy(c.position).addScaledVector(this._v1, 20);
    return {
      shot: {
        position: pos,
        target: [round3(tgt.x), round3(tgt.y), round3(tgt.z)] as Vec3,
        fov: round2(c.fov),
        transition: 0,
      },
      position: [round2(tgt.x), round2(this.heightAt(tgt.x, tgt.z)), round2(tgt.z)] as Vec3,
    };
  }

  goToShot(shot: { position: Vec3; target: Vec3; fov?: number }) {
    this.cancelCameraTransition();
    this.setFree(true);
    this.free.position.set(shot.position[0], shot.position[1], shot.position[2]);
    this.orbit.target.set(shot.target[0], shot.target[1], shot.target[2]);
    if (typeof shot.fov === 'number' && Number.isFinite(shot.fov)) {
      this.free.fov = clamp(shot.fov, 15, 110);
      this.free.updateProjectionMatrix();
    }
    this.orbit.update();
    this.requestRender();
  }

  private cancelCameraTransition() {
    this.camTransitionActive = false;
    if (this.camTransitionRaf) {
      cancelAnimationFrame(this.camTransitionRaf);
      this.camTransitionRaf = 0;
    }
  }

  private glideFreeTo(pos: Vec3, target: Vec3) {
    if (!this.isFree) {
      // Seed free camera from current program camera for seamless glide
      this.free.position.copy(this.cam.position);
      this.cam.getWorldDirection(this._v1);
      this.orbit.target.copy(this.cam.position).addScaledVector(this._v1, 14);
      this.orbit.update();
      this.setFree(true);
    }
    this.camTransitionGoalPos.set(pos[0], pos[1], pos[2]);
    this.camTransitionGoalTarget.set(target[0], target[1], target[2]);
    this.camTransitionActive = true;
    this.camTransitionLastTime = performance.now();
    if (!this.camTransitionRaf) {
      this.camTransitionRaf = requestAnimationFrame(this.stepCameraTransition);
    }
  }

  private stepCameraTransition = (now: number) => {
    this.camTransitionRaf = 0;
    if (!this.camTransitionActive) return;
    const dt = Math.min(0.1, Math.max(0.008, (now - this.camTransitionLastTime) / 1000));
    this.camTransitionLastTime = now;
    const lambda = this.isSoftwareGl ? 18 : 10;

    this.free.position.x = THREE.MathUtils.damp(this.free.position.x, this.camTransitionGoalPos.x, lambda, dt);
    this.free.position.y = THREE.MathUtils.damp(this.free.position.y, this.camTransitionGoalPos.y, lambda, dt);
    this.free.position.z = THREE.MathUtils.damp(this.free.position.z, this.camTransitionGoalPos.z, lambda, dt);

    this.orbit.target.x = THREE.MathUtils.damp(this.orbit.target.x, this.camTransitionGoalTarget.x, lambda, dt);
    this.orbit.target.y = THREE.MathUtils.damp(this.orbit.target.y, this.camTransitionGoalTarget.y, lambda, dt);
    this.orbit.target.z = THREE.MathUtils.damp(this.orbit.target.z, this.camTransitionGoalTarget.z, lambda, dt);

    const posDist = this.free.position.distanceTo(this.camTransitionGoalPos);
    const tgtDist = this.orbit.target.distanceTo(this.camTransitionGoalTarget);
    if (posDist < 0.08 && tgtDist < 0.08) {
      this.free.position.copy(this.camTransitionGoalPos);
      this.orbit.target.copy(this.camTransitionGoalTarget);
      this.camTransitionActive = false;
    } else {
      this.camTransitionRaf = requestAnimationFrame(this.stepCameraTransition);
    }
    this.orbit.update();
    this.requestRender();
  };

  private focusCenter(): Vec3 {
    if (this.selectedActorId) {
      const g = this.actors.get(this.selectedActorId);
      if (g) return [g.position.x, g.position.y + 1.1, g.position.z];
    }
    if (this.selectedCameraId) {
      const vis = this.rigVisuals.get(this.selectedCameraId);
      if (vis) return [vis.lastPos.x, vis.lastPos.y, vis.lastPos.z];
    }
    const first = this.actors.values().next().value;
    if (first) return [first.position.x, first.position.y + 1.1, first.position.z];
    return [0, 1, 0];
  }

  frameActorById(id: string) {
    const g = this.actors.get(id);
    if (!g) return;
    const pose = computeQuickViewPose([g.position.x, g.position.y + 1.1, g.position.z], 'perspective', 10);
    this.glideFreeTo(pose.position, pose.target);
  }

  focusCameraById(cameraId: string) {
    const vis = this.rigVisuals.get(cameraId);
    if (!vis) return;
    const pose = computeQuickViewPose([vis.lastPos.x, vis.lastPos.y, vis.lastPos.z], 'perspective', 9);
    this.glideFreeTo(pose.position, pose.target);
  }

  frameSelected() {
    const center = this.focusCenter();
    const pose = computeQuickViewPose(center, 'perspective', 11);
    this.glideFreeTo(pose.position, pose.target);
  }

  setQuickView(view: QuickCameraView) {
    const center = this.focusCenter();
    const pose = computeQuickViewPose(center, view, view === 'top' ? 22 : 14);
    this.glideFreeTo(pose.position, pose.target);
  }

  focusActors() {
    const first = this.actors.values().next().value;
    if (!first) return;
    const pose = computeQuickViewPose([first.position.x, first.position.y + 1, first.position.z], 'perspective', 16);
    this.glideFreeTo(pose.position, pose.target);
  }

  setFree(on: boolean) {
    if (this.isFree === on) return;
    this.isFree = on;
    this.orbit.enabled = on && !this.gizmoDragging;
    this.helpers.visible = on;
    if (!on) {
      this.cancelCameraTransition();
      this.detachGizmoSilent();
    } else if (this.gizmoTarget || (this.gizmoActorId && this.gizmoTool !== 'select')) {
      this.reattachGizmoToTarget();
    }
    document.querySelector('[data-artefacto=libre]')?.setAttribute('aria-pressed', String(on));
    this.cbs.onFreeChange?.(on);
    this.requestRender();
  }

  setStudentInset(on: boolean) {
    if (this.studentInset === on) return;
    this.studentInset = on;
    this.requestRender();
  }

  setGridVisible(visible: boolean) {
    if (this.gridVisible === visible) return;
    this.gridVisible = visible;
    this.gridHelper.visible = visible;
    this.requestRender();
  }

  setStatsEnabled(enabled: boolean) {
    this.statsEnabled = enabled;
    if (enabled) {
      this.lastStatsTime = 0;
      this.requestRender();
    }
  }

  setSelectedCameraId(cameraId: string | null) {
    if (this.selectedCameraId === cameraId) return;
    this.selectedCameraId = cameraId;
    this.refreshRigHighlights();
    this.requestRender();
  }

  setSelectedActorId(actorId: string | null) {
    this.selectedActorId = actorId;
    if (actorId && !this.gizmoTarget) {
      this.gizmoActorId = this.gizmoTool !== 'select' ? actorId : null;
    } else if (!actorId) {
      this.gizmoActorId = null;
    }
    this.syncSelectionRing();
    if (this.isFree && !this.gizmoTarget && this.gizmoActorId && this.gizmoTool !== 'select') {
      this.reattachGizmoToTarget();
    } else if (!this.gizmoTarget && !this.gizmoActorId) {
      this.tc.detach();
      this.tcHelper.visible = false;
    }
    this.requestRender();
  }

  private selectActorInViewport(actorId: string) {
    this.selectedActorId = actorId;
    this.gizmoTarget = null;
    this.cbs.onCameraSelect?.(null);
    this.gizmoActorId = this.gizmoTool !== 'select' ? actorId : null;
    this.syncSelectionRing();
    if (this.isFree && this.gizmoActorId && this.gizmoTool !== 'select') {
      this.reattachGizmoToTarget();
    } else {
      this.tc.detach();
      this.tcHelper.visible = false;
    }
    this.cbs.onActorSelect?.(actorId);
    this.requestRender();
  }

  private syncSelectionRing() {
    if (!this.selectedActorId) {
      this.selectionRing.visible = false;
      return;
    }
    const g = this.actors.get(this.selectedActorId);
    if (!g) {
      this.selectionRing.visible = false;
      return;
    }
    const groundY = this.heightAt(g.position.x, g.position.z);
    this.selectionRing.position.set(g.position.x, groundY + 0.08, g.position.z);
    const isHorse = Boolean(g.userData?.horse);
    this.selectionRing.scale.setScalar(isHorse ? 1.55 : 1.0);
    this.selectionRing.visible = true;
  }

  setGizmoTool(tool: GizmoTool) {
    this.gizmoTool = tool;
    if (tool === 'select') {
      this.gizmoActorId = null;
      this.gizmoTarget = null;
      this.tc.detach();
      this.tcHelper.visible = false;
      this.cbs.onCameraSelect?.(null);
      this.requestRender();
      return;
    }
    this.gizmoMode = tool;
    this.tc.setMode(tool);
    if (this.gizmoTarget) {
      this.setGizmoMode(tool);
      return;
    }
    if (this.selectedActorId) {
      if (!this.isFree) this.setFree(true);
      this.gizmoActorId = this.selectedActorId;
      this.reattachGizmoToTarget();
    } else if (this.selectedCameraId) {
      this.selectGizmo(this.selectedCameraId, -1, tool);
      return;
    }
    this.requestRender();
  }

  setGizmoSpace(space: GizmoSpace) {
    this.gizmoSpace = space;
    this.tc.setSpace(space);
    this.requestRender();
  }

  setSnapEnabled(enabled: boolean) {
    this.snapEnabled = enabled;
    this.tc.setTranslationSnap(enabled ? 0.5 : null);
    this.tc.setRotationSnap(enabled ? Math.PI / 12 : null);
    this.requestRender();
  }

  setPilotCamera(cameraId: string | null) {
    if (this.pilotCameraId === cameraId) return;
    this.pilotCameraId = cameraId;
    if (!cameraId) {
      this.stopFlyLoop();
      this.requestRender();
      return;
    }
    this.detachGizmoSilent();
    this.cbs.onCameraSelect?.(null);
    this.setFree(true);
    this.selectedCameraId = cameraId;
    this.refreshRigHighlights();
    const rig = this.last?.scene.cameras?.find(c => c.id === cameraId);
    const vis = this.rigVisuals.get(cameraId);
    if (vis) {
      this.free.position.copy(vis.lastPos);
      this.orbit.target.copy(vis.lastTarget);
      this.free.fov = vis.lastFov;
      this.free.updateProjectionMatrix();
      this.orbit.update();
    } else if (rig) {
      this.free.position.set(...rig.base.position);
      this.orbit.target.set(...rig.base.target);
      this.free.fov = rig.base.fov;
      this.free.updateProjectionMatrix();
      this.orbit.update();
    }
    this.requestRender();
  }

  selectGizmo(cameraId: string | null, index = -1, mode?: 'translate' | 'rotate') {
    if (!cameraId) {
      this.detachGizmoSilent();
      this.cbs.onCameraSelect?.(null);
      this.requestRender();
      return;
    }
    const rig = this.last?.scene.cameras?.find(c => c.id === cameraId);
    if (!rig) return;
    if (!this.isFree) this.setFree(true);
    this.selectedCameraId = cameraId;
    this.gizmoTarget = { cameraId, index, name: rig.name };
    this.gizmoMode = index >= 0 ? 'translate' : (mode ?? this.gizmoMode);
    this.tc.setMode(this.gizmoMode);
    this.reattachGizmoToTarget();
    this.refreshRigHighlights();
    this.cbs.onCameraSelect?.({
      cameraId,
      index,
      name: rig.name,
      count: 1,
      mode: this.gizmoMode,
    });
    this.requestRender();
  }

  setGizmoMode(mode: 'translate' | 'rotate') {
    if (this.gizmoTarget && this.gizmoTarget.index >= 0 && mode === 'rotate') {
      // Waypoints only translate cleanly; switch target to camera body for rotation
      this.gizmoTarget = { ...this.gizmoTarget, index: -1 };
    }
    this.gizmoMode = mode;
    this.tc.setMode(mode);
    this.reattachGizmoToTarget();
    if (this.gizmoTarget) {
      this.cbs.onCameraSelect?.({
        cameraId: this.gizmoTarget.cameraId,
        index: this.gizmoTarget.index,
        name: this.gizmoTarget.name,
        count: 1,
        mode,
      });
    }
    this.requestRender();
  }

  clearGizmo() {
    this.detachGizmoSilent();
    this.cbs.onCameraSelect?.(null);
    this.requestRender();
  }

  previewLight(light: SceneLight | null) {
    this.liveLightOverride = light;
    if (light) {
      this.applyLight(light);
      this.requestRender();
    } else if (this.last) {
      const l = sampleLight(this.last.sequence.cues, this.last.time, this.last.scene.light ?? DEFAULT_LIGHT);
      this.applyLight(l);
      this.requestRender();
    }
  }

  private detachGizmoSilent() {
    this.gizmoTarget = null;
    this.gizmoActorId = null;
    this.tc.detach();
    this.tcHelper.visible = false;
  }

  private reattachGizmoToTarget() {
    if (!this.isFree || this.pilotCameraId || (!this.gizmoTarget && !this.gizmoActorId)) {
      this.tc.detach();
      this.tcHelper.visible = false;
      return;
    }
    if (this.gizmoTarget) {
      const vis = this.rigVisuals.get(this.gizmoTarget.cameraId);
      const rig = this.last?.scene.cameras?.find(c => c.id === this.gizmoTarget!.cameraId);
      if (!vis || !rig) {
        this.tc.detach();
        this.tcHelper.visible = false;
        return;
      }
      if (this.gizmoTarget.index >= 0 && rig.body.kind === 'path' && rig.body.points[this.gizmoTarget.index]) {
        const pt = rig.body.points[this.gizmoTarget.index];
        this.gizmoAnchor.position.set(pt[0], pt[1], pt[2]);
        this.gizmoAnchor.quaternion.identity();
      } else {
        this.gizmoAnchor.position.copy(vis.lastPos);
        this.gizmoAnchor.lookAt(vis.lastTarget);
      }
      this.gizmoAnchor.updateMatrixWorld();
      this.tc.setMode(this.gizmoMode);
      this.tc.setSpace(this.gizmoSpace);
      this.tc.attach(this.gizmoAnchor);
      this.tcHelper.visible = true;
      return;
    }

    if (this.gizmoActorId && this.gizmoTool !== 'select') {
      const grp = this.actors.get(this.gizmoActorId);
      if (!grp) {
        this.tc.detach();
        this.tcHelper.visible = false;
        return;
      }
      this.gizmoAnchor.position.copy(grp.position);
      this.gizmoAnchor.rotation.set(0, grp.rotation.y, 0);
      this.gizmoAnchor.updateMatrixWorld();
      this.tc.setMode(this.gizmoMode);
      this.tc.setSpace(this.gizmoSpace);
      this.tc.attach(this.gizmoAnchor);
      this.tcHelper.visible = true;
    }
  }

  private captureGizmoDragStart() {
    if (this.gizmoTarget) {
      const vis = this.rigVisuals.get(this.gizmoTarget.cameraId);
      const rig = this.last?.scene.cameras?.find(c => c.id === this.gizmoTarget!.cameraId);
      if (!vis || !rig) return;
      if (this.gizmoTarget.index >= 0 && rig.body.kind === 'path' && rig.body.points[this.gizmoTarget.index]) {
        const pt = rig.body.points[this.gizmoTarget.index];
        this.gizmoStartPos.set(pt[0], pt[1], pt[2]);
        this.gizmoLivePos.copy(this.gizmoStartPos);
      } else {
        this.gizmoStartPos.copy(vis.lastPos);
        this.gizmoStartTarget.copy(vis.lastTarget);
        this.gizmoStartOffset.copy(vis.lastTarget).sub(vis.lastPos);
        this.gizmoStartQuat.copy(this.gizmoAnchor.quaternion);
        this.gizmoLivePos.copy(vis.lastPos);
        this.gizmoLiveTarget.copy(vis.lastTarget);
      }
      return;
    }
    if (this.gizmoActorId) {
      const grp = this.actors.get(this.gizmoActorId);
      if (!grp) return;
      this.gizmoStartPos.copy(grp.position);
      this.gizmoStartYaw = grp.rotation.y;
      this.gizmoLivePos.copy(grp.position);
      this.gizmoLiveYaw = grp.rotation.y;
    }
  }

  private applyGizmoDragLive() {
    if (this.gizmoActorId && !this.gizmoTarget) {
      const grp = this.actors.get(this.gizmoActorId);
      if (!grp) return;
      if (this.gizmoMode === 'translate') {
        const groundY = this.heightAt(this.gizmoAnchor.position.x, this.gizmoAnchor.position.z);
        this.gizmoLivePos.set(this.gizmoAnchor.position.x, groundY, this.gizmoAnchor.position.z);
        grp.position.copy(this.gizmoLivePos);
        this.gizmoAnchor.position.y = groundY;
        this.syncSelectionRing();
      } else {
        this._e1.setFromQuaternion(this.gizmoAnchor.quaternion, 'YXZ');
        this.gizmoLiveYaw = this._e1.y;
        grp.rotation.y = this.gizmoLiveYaw;
      }
      return;
    }

    if (!this.gizmoTarget) return;
    const vis = this.rigVisuals.get(this.gizmoTarget.cameraId);
    if (!vis) return;
    if (this.gizmoTarget.index >= 0) {
      this.gizmoLivePos.copy(this.gizmoAnchor.position);
      const wp = vis.waypoints[this.gizmoTarget.index];
      if (wp) wp.position.copy(this.gizmoLivePos);
      if (vis.pathGeom) {
        const posAttr = vis.pathGeom.getAttribute('position') as THREE.BufferAttribute | undefined;
        if (posAttr && this.gizmoTarget.index < posAttr.count) {
          posAttr.setXYZ(this.gizmoTarget.index, this.gizmoLivePos.x, this.gizmoLivePos.y, this.gizmoLivePos.z);
          posAttr.needsUpdate = true;
        }
      }
      return;
    }

    if (this.gizmoMode === 'translate') {
      this._v1.copy(this.gizmoAnchor.position).sub(this.gizmoStartPos);
      this.gizmoLivePos.copy(this.gizmoAnchor.position);
      this.gizmoLiveTarget.copy(this.gizmoStartTarget).add(this._v1);
    } else {
      // Rotate aim offset around camera position by relative quaternion delta
      this._q1.copy(this.gizmoStartQuat).invert();
      this._q2.copy(this.gizmoAnchor.quaternion).multiply(this._q1);
      this.gizmoLivePos.copy(this.gizmoStartPos);
      this.gizmoLiveTarget.copy(this.gizmoStartOffset).applyQuaternion(this._q2).add(this.gizmoStartPos);
    }
    this.updateRigPoseVisual(vis, this.gizmoLivePos, this.gizmoLiveTarget, vis.lastFov);
    if (this.activeCameraId === this.gizmoTarget.cameraId) {
      this.cam.position.copy(this.gizmoLivePos);
      this.cam.lookAt(this.gizmoLiveTarget);
      this.cam.updateMatrixWorld();
    }
  }

  private commitGizmoDrag() {
    if (this.gizmoActorId && !this.gizmoTarget) {
      const actorId = this.gizmoActorId;
      this.cbs.onActorTransformCommit?.(
        actorId,
        [round3(this.gizmoLivePos.x), round3(this.gizmoLivePos.y), round3(this.gizmoLivePos.z)],
        round3(this.gizmoLiveYaw),
      );
      return;
    }
    if (!this.gizmoTarget) return;
    const { cameraId, index } = this.gizmoTarget;
    if (index >= 0) {
      this.cbs.onCameraTransformCommit?.({
        kind: 'waypoint',
        cameraId,
        index,
        point: [round3(this.gizmoLivePos.x), round3(this.gizmoLivePos.y), round3(this.gizmoLivePos.z)],
      });
    } else {
      this.cbs.onCameraTransformCommit?.({
        kind: 'camera',
        cameraId,
        position: [round3(this.gizmoLivePos.x), round3(this.gizmoLivePos.y), round3(this.gizmoLivePos.z)],
        target: [round3(this.gizmoLiveTarget.x), round3(this.gizmoLiveTarget.y), round3(this.gizmoLiveTarget.z)],
      });
    }
  }

  private syncPilotLiveVisual() {
    if (!this.pilotCameraId) return;
    const vis = this.rigVisuals.get(this.pilotCameraId);
    if (vis) {
      this.updateRigPoseVisual(vis, this.free.position, this.orbit.target, this.free.fov);
    }
    if (this.activeCameraId === this.pilotCameraId) {
      this.cam.position.copy(this.free.position);
      this.cam.lookAt(this.orbit.target);
      this.cam.fov = this.free.fov;
      this.cam.updateProjectionMatrix();
    }
  }

  private emitPilotCommit() {
    if (!this.pilotCameraId) return;
    this.cbs.onPilotCommit?.(this.pilotCameraId, {
      position: [round3(this.free.position.x), round3(this.free.position.y), round3(this.free.position.z)],
      target: [round3(this.orbit.target.x), round3(this.orbit.target.y), round3(this.orbit.target.z)],
      fov: round2(this.free.fov),
    });
  }

  private handlePilotKeyDown = (e: KeyboardEvent) => {
    if (!this.pilotCameraId || !this.isFree) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const k = e.key.toLowerCase();
    if (!'wasdqe'.includes(k)) return;
    this.keysPressed.add(k);
    if (!this.flyRaf) {
      this.lastFlyTime = performance.now();
      this.flyRaf = requestAnimationFrame(this.stepFly);
    }
  };

  private handlePilotKeyUp = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (!this.keysPressed.has(k)) return;
    this.keysPressed.delete(k);
    if (this.keysPressed.size === 0) {
      this.stopFlyLoop();
      if (this.pilotCameraId && this.isFree) this.emitPilotCommit();
    }
  };

  private stopFlyLoop() {
    if (this.flyRaf) {
      cancelAnimationFrame(this.flyRaf);
      this.flyRaf = 0;
    }
    this.keysPressed.clear();
  }

  private stepFly = (now: number) => {
    this.flyRaf = 0;
    if (!this.pilotCameraId || !this.isFree || this.keysPressed.size === 0) return;
    const dt = Math.min(0.1, (now - this.lastFlyTime) / 1000);
    this.lastFlyTime = now;
    const speed = 14 * dt;

    this.free.getWorldDirection(this._v1);
    this._v2.crossVectors(this._v1, this.free.up).normalize();
    this._v3.set(0, 0, 0);

    if (this.keysPressed.has('w')) this._v3.addScaledVector(this._v1, speed);
    if (this.keysPressed.has('s')) this._v3.addScaledVector(this._v1, -speed);
    if (this.keysPressed.has('d')) this._v3.addScaledVector(this._v2, speed);
    if (this.keysPressed.has('a')) this._v3.addScaledVector(this._v2, -speed);
    if (this.keysPressed.has('e')) this._v3.y += speed;
    if (this.keysPressed.has('q')) this._v3.y -= speed;

    this.free.position.add(this._v3);
    this.orbit.target.add(this._v3);
    this.orbit.update();
    this.syncPilotLiveVisual();
    this.requestRender();
    this.flyRaf = requestAnimationFrame(this.stepFly);
  };

  private heightAt(x: number, z: number) {
    let w = 0;
    let s = 0;
    for (const [px, py, pz] of this.heights) {
      const d2 = (x - px) ** 2 + (z - pz) ** 2 + 4;
      const k = 1 / (d2 * d2);
      w += k;
      s += py * k;
    }
    return (w ? s / w : 0) + Math.sin(x * 0.07) * 0.6 + Math.cos(z * 0.05 + x * 0.02) * 0.8 - 0.4;
  }

  private build(scene: StudioScene, sequence: Sequence) {
    for (const a of scene.actors) this.heights.push([a.position[0], a.position[1], a.position[2]]);
    for (const c of sequence.cues) {
      if (c.kind === 'actor') {
        for (const p of [...(c.path ?? []), ...(c.destination ? [c.destination] : [])]) {
          this.heights.push([p[0], p[1], p[2]]);
        }
      }
    }
    for (const c of scene.cameras ?? []) this.heights.push([c.base.target[0], c.base.target[1], c.base.target[2]]);
    const camGround = (scene.cameras ?? []).flatMap(c => [c.base.position, ...(c.body.kind === 'path' ? c.body.points : [])]);

    const g = new THREE.PlaneGeometry(320, 320, 140, 140);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    const col: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      let y = this.heightAt(x, z);
      for (const [cx, cy, cz] of camGround) {
        const d = Math.hypot(x - cx, z - cz);
        if (d < 18) y = Math.min(y, cy - 1.8 - d * 0.1);
      }
      pos.setY(i, y);
      const k = 0.5 + 0.5 * Math.sin(x * 0.3) * Math.cos(z * 0.27);
      col.push(0.22 + k * 0.08, 0.42 + k * 0.12, 0.2);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    this.terrain = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.scene.add(this.terrain);

    // Instanced trees & rocks for low draw calls
    const trunkGeom = new THREE.CylinderGeometry(0.25, 0.35, 2, 6);
    const crownGeom = new THREE.ConeGeometry(2.0, 4.4, 7);
    const rockGeom = new THREE.DodecahedronGeometry(1.0);
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5a3d26 });
    const leavesMat = new THREE.MeshLambertMaterial({ color: 0x2f6b34 });
    const rockMat = new THREE.MeshLambertMaterial({ color: 0x8a8a80 });

    const treePositions: [number, number, number, number][] = [];
    const rockPositions: [number, number, number, number][] = [];
    let q = 99;
    const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 90; i++) {
      const x = (rnd() - 0.5) * 280;
      const z = (rnd() - 0.5) * 280;
      const y = this.heightAt(x, z);
      if (camGround.some(([cx, , cz]) => Math.hypot(x - cx, z - cz) < 12)) continue;
      if (rnd() < 0.7) treePositions.push([x, y, z, 0.8 + rnd() * 0.5]);
      else rockPositions.push([x, y, z, 0.6 + rnd() * 1.1]);
    }
    const dummy = new THREE.Object3D();
    if (treePositions.length > 0) {
      const trunks = new THREE.InstancedMesh(trunkGeom, trunkMat, treePositions.length);
      const crowns = new THREE.InstancedMesh(crownGeom, leavesMat, treePositions.length);
      treePositions.forEach(([x, y, z, sc], i) => {
        dummy.position.set(x, y + 1, z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        dummy.position.set(x, y + 3.5, z);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        crowns.setMatrixAt(i, dummy.matrix);
      });
      trunks.instanceMatrix.needsUpdate = true;
      crowns.instanceMatrix.needsUpdate = true;
      this.scene.add(trunks, crowns);
    }
    if (rockPositions.length > 0) {
      const rocks = new THREE.InstancedMesh(rockGeom, rockMat, rockPositions.length);
      rockPositions.forEach(([x, y, z, sc], i) => {
        dummy.position.set(x, y + 0.3, z);
        dummy.scale.set(sc, sc * 0.7, sc);
        dummy.updateMatrix();
        rocks.setMatrixAt(i, dummy.matrix);
      });
      rocks.instanceMatrix.needsUpdate = true;
      this.scene.add(rocks);
    }

    for (const a of scene.actors) {
      const grp = new THREE.Group();
      const horse = a.characterId === 'rocinante' || /caballo|rocinante/i.test(a.name);
      const m = new THREE.MeshLambertMaterial({ color: horse ? 0x7a5536 : 0x8d8d95 });
      if (horse) {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.8, 2.1), m);
        body.position.y = 1.35;
        grp.add(body);
        const neck = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.9, 0.4), m);
        neck.position.set(0, 1.9, 0.95);
        neck.rotation.x = -0.5;
        grp.add(neck);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.35, 0.7), m);
        head.position.set(0, 2.3, 1.3);
        grp.add(head);
        for (const [lx, lz] of [[-0.25, 0.8], [0.25, 0.8], [-0.25, -0.8], [0.25, -0.8]]) {
          const l = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1, 0.16), m);
          l.position.set(lx, 0.5, lz);
          grp.add(l);
        }
      } else {
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 1, 8), m);
        body.position.y = 1.0;
        grp.add(body);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), new THREE.MeshLambertMaterial({ color: 0xd9b48f }));
        head.position.y = 1.65;
        grp.add(head);
        const lance = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 3, 5), new THREE.MeshLambertMaterial({ color: 0x6b5a40 }));
        lance.position.set(0.35, 1.4, 0.6);
        lance.rotation.x = 1.2;
        grp.add(lance);
      }
      grp.userData = { horse, mounted: !!a.montura, actorId: a.id };
      grp.traverse(child => {
        if ((child as THREE.Mesh).isMesh) {
          child.userData = { pickKind: 'actor', actorId: a.id };
          this.actorPickTargets.push(child);
        }
      });
      this.actors.set(a.id, grp);
      this.scene.add(grp);
    }

    // Align reference grid to average actor ground elevation
    if (scene.actors.length > 0) {
      const avgY =
        scene.actors.reduce((acc, a) => acc + this.heightAt(a.position[0], a.position[2]), 0) / scene.actors.length;
      const first = scene.actors[0];
      this.gridHelper.position.set(first.position[0], avgY + 0.04, first.position[2]);
    }

    if (!this.actorPathsBuilt) {
      for (const c of sequence.cues) {
        if (c.kind === 'actor' && c.path?.length) {
          const pts = c.path.map(p => new THREE.Vector3(p[0], this.heightAt(p[0], p[2]) + 0.15, p[2]));
          const line = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(pts),
            new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 1, gapSize: 0.6 }),
          );
          line.computeLineDistances();
          this.helpers.add(line);
        }
      }
      this.actorPathsBuilt = true;
    }

    this.terrainBuilt = true;
  }

  private ensureRigVisual(cameraId: string, color: number, rigName: string): RigVisual {
    const existing = this.rigVisuals.get(cameraId);
    if (existing) {
      existing.bodyMesh.userData.name = rigName;
      existing.lensMesh.userData.name = rigName;
      return existing;
    }
    const frustumCam = new THREE.PerspectiveCamera(44, 16 / 9, 0.5, 6);
    const frustumHelper = new THREE.CameraHelper(frustumCam);
    (frustumHelper.material as THREE.LineBasicMaterial).color.setHex(color);
    this.helpers.add(frustumHelper);

    const bodyGroup = new THREE.Group();
    const bodyMat = new THREE.MeshLambertMaterial({ color });
    const bodyMesh = new THREE.Mesh(this.bodyBoxGeom, bodyMat);
    bodyMesh.userData = { pickKind: 'camera', cameraId, index: -1, name: rigName };
    const lensMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const lensMesh = new THREE.Mesh(this.lensConeGeom, lensMat);
    lensMesh.position.set(0, 0, -0.78);
    lensMesh.userData = { pickKind: 'camera', cameraId, index: -1, name: rigName };
    bodyGroup.add(bodyMesh, lensMesh);
    this.helpers.add(bodyGroup);

    const aimGeom = new THREE.BufferGeometry();
    aimGeom.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, -5], 3));
    const aimLine = new THREE.Line(
      aimGeom,
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.5 }),
    );
    this.helpers.add(aimLine);

    const vis: RigVisual = {
      cameraId,
      color,
      frustumCam,
      frustumHelper,
      bodyGroup,
      bodyMesh,
      lensMesh,
      aimLine,
      aimGeom,
      pathLine: null,
      pathGeom: null,
      waypoints: [],
      lastPos: new THREE.Vector3(),
      lastTarget: new THREE.Vector3(),
      lastFov: 44,
    };
    this.rigVisuals.set(cameraId, vis);
    return vis;
  }

  private syncRigWaypoints(vis: RigVisual, points: Vec3[] | null, rigName: string) {
    if (!points || points.length === 0) {
      if (vis.pathLine) {
        this.helpers.remove(vis.pathLine);
        vis.pathGeom?.dispose();
        (vis.pathLine.material as THREE.Material).dispose();
        vis.pathLine = null;
        vis.pathGeom = null;
      }
      for (const wp of vis.waypoints) {
        this.helpers.remove(wp);
        (wp.material as THREE.Material).dispose();
      }
      vis.waypoints = [];
      return;
    }

    if (!vis.pathLine || (vis.pathGeom?.getAttribute('position')?.count ?? 0) !== points.length) {
      if (vis.pathLine) {
        this.helpers.remove(vis.pathLine);
        vis.pathGeom?.dispose();
        (vis.pathLine.material as THREE.Material).dispose();
      }
      vis.pathGeom = new THREE.BufferGeometry().setFromPoints(points.map(p => new THREE.Vector3(p[0], p[1], p[2])));
      vis.pathLine = new THREE.Line(vis.pathGeom, new THREE.LineBasicMaterial({ color: vis.color }));
      this.helpers.add(vis.pathLine);
    } else if (vis.pathGeom) {
      const attr = vis.pathGeom.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < points.length; i++) {
        attr.setXYZ(i, points[i][0], points[i][1], points[i][2]);
      }
      attr.needsUpdate = true;
    }

    while (vis.waypoints.length > points.length) {
      const wp = vis.waypoints.pop()!;
      this.helpers.remove(wp);
      (wp.material as THREE.Material).dispose();
    }
    for (let i = 0; i < points.length; i++) {
      let wp = vis.waypoints[i];
      if (!wp) {
        wp = new THREE.Mesh(this.waypointSphereGeom, new THREE.MeshLambertMaterial({ color: 0x9b6dff }));
        this.helpers.add(wp);
        vis.waypoints.push(wp);
      }
      wp.position.set(points[i][0], points[i][1], points[i][2]);
      wp.userData = { pickKind: 'waypoint', cameraId: vis.cameraId, index: i, name: rigName };
    }
  }

  private updateRigPoseVisual(vis: RigVisual, pos: THREE.Vector3, target: THREE.Vector3, fov: number) {
    vis.lastPos.copy(pos);
    vis.lastTarget.copy(target);
    vis.lastFov = fov;

    vis.frustumCam.fov = fov;
    vis.frustumCam.position.copy(pos);
    vis.frustumCam.lookAt(target);
    vis.frustumCam.updateMatrixWorld();
    vis.frustumCam.updateProjectionMatrix();
    vis.frustumHelper.update();

    vis.bodyGroup.position.copy(pos);
    vis.bodyGroup.lookAt(target);

    const aimAttr = vis.aimGeom.getAttribute('position') as THREE.BufferAttribute;
    aimAttr.setXYZ(0, pos.x, pos.y, pos.z);
    aimAttr.setXYZ(1, target.x, target.y, target.z);
    aimAttr.needsUpdate = true;
  }

  private refreshRigHighlights() {
    for (const [id, vis] of this.rigVisuals) {
      const selected = id === this.selectedCameraId || id === this.gizmoTarget?.cameraId;
      const col = selected ? SELECTED_CAM_COLOR : vis.color;
      (vis.frustumHelper.material as THREE.LineBasicMaterial).color.setHex(col);
      (vis.bodyMesh.material as THREE.MeshLambertMaterial).color.setHex(col);
      (vis.aimLine.material as THREE.LineBasicMaterial).color.setHex(col);
      if (vis.pathLine) (vis.pathLine.material as THREE.LineBasicMaterial).color.setHex(col);
      vis.bodyGroup.scale.setScalar(selected ? 1.18 : 1);
      vis.waypoints.forEach((wp, idx) => {
        const isHot = this.gizmoTarget?.cameraId === id && this.gizmoTarget.index === idx;
        (wp.material as THREE.MeshLambertMaterial).color.setHex(isHot ? 0xf59e0b : selected ? 0x7c3aed : 0x9b6dff);
        wp.scale.setScalar(isHot ? 1.35 : 1);
      });
    }
  }

  private applyLight(l: SceneLight) {
    const day = clamp(l.sol / 1.2, 0, 1);
    const moon = clamp(l.luna, 0, 1.5);
    const temp = clamp(l.temperatura ?? LIGHT_DEFAULTS.temperatura, -1, 1);
    const sunAngleDeg = l.anguloSol ?? LIGHT_DEFAULTS.anguloSol;
    const fogAmount = clamp(l.niebla ?? LIGHT_DEFAULTS.niebla, 0, 1);

    const { top, horizon } = lightAtmosphereColors(l);
    this._c1.setRGB(top[0] / 255, top[1] / 255, top[2] / 255);
    this._c2.setRGB(horizon[0] / 255, horizon[1] / 255, horizon[2] / 255);
    (this.scene.background as THREE.Color).copy(this._c1);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(this._c2);
    fog.near = 76 - fogAmount * 60;
    fog.far = 310 - fogAmount * 215;

    // Temperature tint on sun and hemisphere light
    this.sun.color.setRGB(
      clamp(1 + temp * 0.08, 0.78, 1),
      clamp(0.86 - Math.abs(temp) * 0.06, 0.72, 0.96),
      clamp(0.68 - temp * 0.25, 0.35, 1),
    );
    this.hemi.color.setRGB(
      clamp(0.58 + temp * 0.14, 0.4, 0.85),
      clamp(0.64 + day * 0.12, 0.45, 0.9),
      clamp(0.84 - temp * 0.18, 0.55, 1),
    );

    const rad = (sunAngleDeg * Math.PI) / 180;
    const sunRadius = 210;
    const sunY = -10 + clamp(l.sol, 0, 1.5) * 95;
    const sunX = Math.sin(rad) * sunRadius;
    const sunZ = -Math.cos(rad) * sunRadius;
    this.sun.position.set(sunX * 0.7, Math.max(12, sunY), sunZ * 0.7);
    this.sunDisc.position.set(sunX, sunY, sunZ);
    (this.sunDisc.material as THREE.MeshBasicMaterial).opacity = clamp(l.sol * 2, 0, 1);

    this.sun.intensity = l.sol * 1.3;
    this.moon.intensity = moon * 0.55;
    this.hemi.intensity = 0.25 + day * 0.5 + moon * 0.12;
    this.moonDisc.position.set(-sunX * 0.55 + 40, 125, -sunZ * 0.45 - 90);
    (this.moonDisc.material as THREE.MeshBasicMaterial).opacity = clamp(moon, 0, 1);
    (this.stars.material as THREE.PointsMaterial).opacity = clamp(1 - l.sol * 2.2 - fogAmount * 0.4, 0, 1);
  }

  update(scene: StudioScene, sequence: Sequence, time: number) {
    if (!this.terrainBuilt) this.build(scene, sequence);
    this.last = { scene, sequence, time };
    const visit = createCameraVisit(scene, [sequence], [], time, () => undefined);
    const { shot, camera } = visit.program();
    this.activeCameraId = camera.id ?? null;

    this.cam.position.set(shot.position[0], shot.position[1], shot.position[2]);
    this.cam.lookAt(this._v1.set(shot.target[0], shot.target[1], shot.target[2]));
    this.cam.fov = shot.fov;
    this.cam.updateProjectionMatrix();
    this.cameraName = (camera.id && scene.cameras?.find(c => c.id === camera.id)?.name) || sequence.name;

    // Actors
    const now = visit.actorsAt(visit.now);
    for (const a of now) {
      const g = this.actors.get(a.id);
      if (!g) continue;
      if (this.gizmoDragging && this.gizmoActorId === a.id) continue;
      const rider = a.montura ? now.find(o => o.id === a.montura!.caballoId) : undefined;
      const p = rider ? rider.position : a.position;
      g.position.set(p[0], this.heightAt(p[0], p[2]) + (rider ? 1.3 : 0), p[2]);
      g.rotation.y = (rider ? rider.rotation : a.rotation) ?? 0;
    }
    this.syncSelectionRing();

    // Camera rigs in Vista libre
    const rigs = scene.cameras ?? [];
    const seenIds = new Set<string>();
    this.pickTargets = [];

    rigs.forEach((rig, i) => {
      seenIds.add(rig.id);
      const vis = this.ensureRigVisual(rig.id, CAM_COLORS[i % CAM_COLORS.length], rig.name);
      const pose = visit.cameraNow(rig.id);
      if (pose && !this.gizmoDragging) {
        this._v1.set(pose.position[0], pose.position[1], pose.position[2]);
        this._v2.set(pose.target[0], pose.target[1], pose.target[2]);
        this.updateRigPoseVisual(vis, this._v1, this._v2, pose.fov);
      }
      if (!this.gizmoDragging) {
        this.syncRigWaypoints(vis, rig.body.kind === 'path' ? rig.body.points : null, rig.name);
      }
      this.pickTargets.push(vis.bodyMesh, vis.lensMesh, ...vis.waypoints);
    });

    // Clean up deleted camera rigs
    for (const [id, vis] of this.rigVisuals) {
      if (seenIds.has(id)) continue;
      this.helpers.remove(vis.frustumHelper, vis.bodyGroup, vis.aimLine);
      vis.frustumHelper.dispose();
      vis.aimGeom.dispose();
      (vis.aimLine.material as THREE.Material).dispose();
      (vis.bodyMesh.material as THREE.Material).dispose();
      (vis.lensMesh.material as THREE.Material).dispose();
      this.syncRigWaypoints(vis, null, '');
      this.rigVisuals.delete(id);
      if (this.gizmoTarget?.cameraId === id) this.clearGizmo();
    }

    this.refreshRigHighlights();
    if (!this.gizmoDragging && (this.gizmoTarget || (this.gizmoActorId && this.gizmoTool !== 'select'))) {
      this.reattachGizmoToTarget();
    }

    // Apply light (live preview override takes precedence while dragging)
    const l = this.liveLightOverride ?? sampleLight(sequence.cues, time, scene.light ?? DEFAULT_LIGHT);
    this.applyLight(l);
    this.requestRender();
  }

  private resize() {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.r.setSize(w, h, false);
    this.cam.aspect = this.free.aspect = w / h;
    this.cam.updateProjectionMatrix();
    this.free.updateProjectionMatrix();
    this.requestRender();
  }

  private requestRender() {
    if (this.rafPending) return;
    this.rafPending = requestAnimationFrame(() => {
      this.rafPending = 0;
      this.drawNow();
    });
  }

  private drawNow() {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.r.setScissorTest(false);
    this.r.setViewport(0, 0, w, h);
    this.r.render(this.scene, this.isFree ? this.free : this.cam);

    if (this.statsEnabled) {
      const now = performance.now();
      if (now - this.lastStatsTime > 250) {
        this.lastStatsTime = now;
        this.cbs.onRenderStats?.({
          calls: this.r.info.render.calls,
          triangles: this.r.info.render.triangles,
          geometries: this.r.info.memory.geometries,
          textures: this.r.info.memory.textures,
        });
      }
    }

    // Student Inset PiP in Vista libre (bottom-left scissor viewport)
    if (this.isFree && this.studentInset && w >= 320 && h >= 200) {
      const iw = Math.round(clamp(w * 0.25, 168, 260));
      const ih = Math.round((iw * 9) / 16);
      const ix = 12;
      const iy = 12;

      const prevHelpers = this.helpers.visible;
      const prevGizmo = this.tcHelper.visible;
      const prevRing = this.selectionRing.visible;
      const prevGrid = this.gridHelper.visible;
      const prevAspect = this.cam.aspect;
      this.helpers.visible = false;
      this.tcHelper.visible = false;
      this.selectionRing.visible = false;
      this.gridHelper.visible = false;

      // Crisp 2px border frame
      this.r.setScissorTest(true);
      this.r.setScissor(ix - 2, iy - 2, iw + 4, ih + 4);
      this.r.setViewport(ix - 2, iy - 2, iw + 4, ih + 4);
      const prevBg = this.scene.background;
      this.r.setClearColor(0x141413, 1);
      this.r.clear(true, true, false);

      // Render student camera view into inset
      this.r.setScissor(ix, iy, iw, ih);
      this.r.setViewport(ix, iy, iw, ih);
      this.cam.aspect = iw / ih;
      this.cam.updateProjectionMatrix();
      this.r.clearDepth();
      this.r.render(this.scene, this.cam);

      // Restore main state
      this.scene.background = prevBg;
      this.r.setScissorTest(false);
      this.r.setViewport(0, 0, w, h);
      this.cam.aspect = prevAspect;
      this.cam.updateProjectionMatrix();
      this.helpers.visible = prevHelpers;
      this.tcHelper.visible = prevGizmo;
      this.selectionRing.visible = prevRing;
      this.gridHelper.visible = prevGrid;
    }

    if (this.isSoftwareGl) {
      const gl = this.r.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (sync) {
          gl.flush();
          gl.deleteSync(sync);
        }
      }
    }
  }

  dispose() {
    this.stopFlyLoop();
    this.cancelCameraTransition();
    if (this.rafPending) cancelAnimationFrame(this.rafPending);
    window.removeEventListener('keydown', this.handlePilotKeyDown);
    window.removeEventListener('keyup', this.handlePilotKeyUp);
    this.resizeObserver.disconnect();
    this.tc.dispose();
    this.orbit.dispose();
    this.selectionRing.geometry.dispose();
    (this.selectionRing.material as THREE.Material).dispose();
    this.gridHelper.geometry.dispose();
    const gm = this.gridHelper.material;
    if (Array.isArray(gm)) gm.forEach(m => m.dispose());
    else gm.dispose();
    this.bodyBoxGeom.dispose();
    this.lensConeGeom.dispose();
    this.waypointSphereGeom.dispose();
    this.r.dispose();
  }
}
