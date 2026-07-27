// WebglView: the three.js implementation of HostView, and the only view that
// can enter immersive XR. Owns its scene, camera, renderer, hit-testing, and
// XR wiring, so the host entry stays renderer-agnostic.

import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import type { Modality, PlannedAction } from '../core/types';
import type { HostView } from './view';

export const BASE_COLOR = '#8a8f98';

export class WebglView implements HostView {
  readonly kind: string;
  readonly supportsXR = true;

  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(55, 1, 0.1, 50);
  private renderer: THREE.WebGLRenderer;
  private cubes = new Map<string, THREE.Mesh>();
  private colors = new Map<string, string>();
  private ghostTargets = new Set<string>();
  private ghostColor = new THREE.Color('#ffffff');
  private clockStart = performance.now();
  private pickCb: ((id: string, modality: Modality) => void) | null = null;
  private modeCb: ((mode: 'flat' | 'xr') => void) | null = null;
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();

  constructor(count = 5) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    const gl = this.renderer.getContext();
    this.kind =
      typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext
        ? 'WebGL2'
        : 'WebGL1';

    this.scene.background = new THREE.Color('#101418');

    const ambient = new THREE.AmbientLight('#ffffff', 0.55);
    const key = new THREE.DirectionalLight('#ffffff', 1.4);
    key.position.set(2, 4, 3);
    this.scene.add(ambient, key);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(7, 48),
      new THREE.MeshStandardMaterial({ color: '#161b21', roughness: 1 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.6;
    this.scene.add(floor);

    const geo = new THREE.BoxGeometry(0.7, 0.7, 0.7);
    const spread = (count - 1) * 1.1;
    for (let i = 0; i < count; i++) {
      const id = `cube-${i + 1}`;
      const mat = new THREE.MeshStandardMaterial({ color: BASE_COLOR, roughness: 0.6 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(i * 1.1 - spread / 2, 0, 0);
      mesh.userData.interactableId = id;
      this.scene.add(mesh);
      this.cubes.set(id, mesh);
      this.colors.set(id, BASE_COLOR);
    }
  }

  // HostView ------------------------------------------------------------------
  mount(container: HTMLElement): void {
    this.frame();
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.xr.enabled = true;
    container.appendChild(this.renderer.domElement);

    if (navigator.xr) document.body.appendChild(VRButton.createButton(this.renderer));
    this.renderer.xr.addEventListener('sessionstart', () => this.modeCb?.('xr'));
    this.renderer.xr.addEventListener('sessionend', () => this.modeCb?.('flat'));

    addEventListener('resize', () => {
      this.frame();
      this.renderer.setSize(innerWidth, innerHeight);
    });

    this.renderer.domElement.addEventListener('pointerdown', (e) => {
      this.ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
      this.raycaster.setFromCamera(this.ndc, this.camera);
      const hit = this.raycaster.intersectObjects([...this.cubes.values()], false)[0];
      if (!hit) return;
      const id = hit.object.userData.interactableId as string;
      this.pickCb?.(id, e.pointerType === 'touch' ? 'touch' : 'pointer');
    });

    // XR controller: select reports the same interactable id as a pointer.
    const controller = this.renderer.xr.getController(0);
    this.scene.add(controller);
    controller.addEventListener('select', () => {
      const origin = new THREE.Vector3();
      const dir = new THREE.Vector3(0, 0, -1);
      controller.getWorldPosition(origin);
      dir.applyQuaternion(controller.getWorldQuaternion(new THREE.Quaternion()));
      this.raycaster.set(origin, dir);
      const hit = this.raycaster.intersectObjects([...this.cubes.values()], false)[0];
      if (!hit) return;
      this.pickCb?.(hit.object.userData.interactableId as string, 'controller');
    });
  }

  onPick(cb: (id: string, modality: Modality) => void): void {
    this.pickCb = cb;
  }
  onModeChange(cb: (mode: 'flat' | 'xr') => void): void {
    this.modeCb = cb;
  }

  start(onFrame: () => void, reducedMotion: boolean): void {
    this.renderer.setAnimationLoop(() => {
      this.tick(reducedMotion);
      this.renderer.render(this.scene, this.camera);
      onFrame();
    });
  }

  size(): { w: number; h: number } {
    const c = this.renderer.domElement;
    return { w: c.clientWidth, h: c.clientHeight };
  }

  siblingIds(): string[] {
    return [...this.cubes.keys()];
  }
  colorOf(id: string): string {
    return this.colors.get(id) ?? '';
  }
  snapshot(step: PlannedAction): unknown {
    return this.colorOf(step.targetId);
  }
  apply(step: PlannedAction): void {
    if (step.type === 'recolor') this.setColor(step.targetId, String(step.params.color));
  }
  revert(step: PlannedAction, memento: unknown): void {
    if (step.type === 'recolor') this.setColor(step.targetId, String(memento ?? BASE_COLOR));
  }

  setColor(id: string, color: string): void {
    const mesh = this.cubes.get(id);
    if (!mesh) return;
    (mesh.material as THREE.MeshStandardMaterial).color.set(color);
    this.colors.set(id, color);
  }

  setGhost(targetIds: string[], color: string): void {
    this.ghostTargets = new Set(targetIds);
    this.ghostColor.set(color);
  }
  clearGhost(): void {
    for (const id of this.ghostTargets) {
      const mesh = this.cubes.get(id);
      if (mesh) (mesh.material as THREE.MeshStandardMaterial).emissive.set('#000000');
    }
    this.ghostTargets.clear();
  }

  // Internals -----------------------------------------------------------------
  private frame(): void {
    this.camera.aspect = innerWidth / innerHeight;
    const rowHalfWidth = 2.65;
    const vHalf = Math.tan((this.camera.fov * Math.PI) / 360);
    const dist = Math.max(4.2, rowHalfWidth / (vHalf * this.camera.aspect) + 0.4);
    this.camera.position.set(0, 1.1, dist);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
    this.scene.fog = new THREE.Fog('#101418', dist + 2.5, dist + 13);
  }

  private tick(reducedMotion: boolean): void {
    if (this.ghostTargets.size === 0) return;
    const t = (performance.now() - this.clockStart) / 1000;
    const pulse = reducedMotion ? 0.35 : 0.25 + 0.2 * (0.5 + 0.5 * Math.sin(t * 3));
    for (const id of this.ghostTargets) {
      const mesh = this.cubes.get(id);
      if (!mesh) continue;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.emissive.copy(this.ghostColor).multiplyScalar(pulse);
    }
  }
}
