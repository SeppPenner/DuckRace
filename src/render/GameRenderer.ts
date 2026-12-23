import * as THREE from 'three';
import { COUNTDOWN_SECONDS, KART } from '../core/constants';
import type { RaceEvent } from '../core/events';
import { clamp, damp, lerp } from '../core/math';
import type { Race } from '../core/race';
import { BASE_FOV, CameraRig } from './camera';
import { type Decor, createDecor } from './decor';
import { EffectsView } from './effects';
import { EntitiesView } from './entities';
import {
  type Clouds,
  type Lights,
  type Water,
  createClouds,
  createFog,
  createGround,
  createLights,
  createMountains,
  createSky,
  createWater,
} from './environment';
import { type PostFx, createPostFx } from './postfx';
import { type TrackView, createTrackView } from './trackView';
import { disposeTree } from './util';

export type ViewMode = 'menu' | 'race';
export type RenderQuality = 'high' | 'low';

/** Owns the WebGL renderer, the static world of a track and the views of the running race. */
export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly rig: CameraRig;
  private readonly post: PostFx;
  private readonly lights: Lights;
  private readonly sky: THREE.Mesh;
  private readonly clouds: Clouds;
  private readonly world = new THREE.Group();
  private water: Water | null = null;
  private trackView: TrackView | null = null;
  private decor: Decor | null = null;
  private builtTrackId: string | null = null;
  private entities: EntitiesView | null = null;
  private effects: EffectsView | null = null;
  private race: Race | null = null;
  private focusId: number | null = null;
  private mode: ViewMode = 'menu';
  private time = 0;
  private demoFocus = 0;
  private demoTimer = 0;
  private hitFlash = 0;
  private quality: RenderQuality = 'high';
  /** Bloom and the composer render into half float targets, not every GPU can do that. */
  readonly supportsHighQuality: boolean;
  /** Race events wait here until the karts of the frame are placed, effects then start at the right spot. */
  private pendingEvents: RaceEvent[] = [];
  private readonly container: HTMLElement;

  constructor(container: HTMLElement) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.renderer.domElement.classList.add('game-canvas');
    container.appendChild(this.renderer.domElement);

    const extensions = this.renderer.extensions;
    this.supportsHighQuality = extensions.has('EXT_color_buffer_float') || extensions.has('EXT_color_buffer_half_float');

    this.camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.1, 3000);
    this.rig = new CameraRig(this.camera);
    this.scene.fog = createFog();
    this.sky = createSky();
    this.scene.add(this.sky);
    this.lights = createLights(this.scene);
    this.clouds = createClouds();
    this.scene.add(this.clouds.group, createMountains(), this.world);

    const { width, height } = this.size();
    this.post = createPostFx(this.renderer, this.scene, this.camera, width, height);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  private size(): { width: number; height: number } {
    return { width: Math.max(1, this.container.clientWidth), height: Math.max(1, this.container.clientHeight) };
  }

  resize(): void {
    const { width, height } = this.size();
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    const pixelRatio = this.renderer.getPixelRatio();
    this.post.setSize(width, height, pixelRatio);
    this.effects?.setViewportHeight(height * pixelRatio, BASE_FOV);
  }

  private buildWorld(race: Race): void {
    if (this.builtTrackId === race.track.definition.id) {
      return;
    }
    for (const child of [...this.world.children]) {
      this.world.remove(child);
      disposeTree(child);
    }
    const track = race.track;
    this.world.add(createGround(track));
    this.water = createWater(track);
    this.world.add(this.water.mesh);
    this.trackView = createTrackView(track, race.boostPads);
    this.world.add(this.trackView.group);
    this.decor = createDecor(track);
    this.world.add(this.decor.group);
    this.builtTrackId = track.definition.id;
  }

  /** Shows a race. `focusId` is the kart the camera follows in race mode. */
  attach(race: Race, focusId: number | null, mode: ViewMode): void {
    this.buildWorld(race);
    if (this.entities) {
      this.scene.remove(this.entities.group);
      this.entities.dispose();
    }
    if (this.effects) {
      this.scene.remove(this.effects.group);
      this.effects.dispose();
    }
    this.race = race;
    this.focusId = focusId;
    this.mode = mode;
    this.entities = new EntitiesView(race, mode === 'race' ? focusId : null);
    this.effects = new EffectsView(race, this.entities);
    this.scene.add(this.entities.group, this.effects.group);
    this.pendingEvents = [];
    this.hitFlash = 0;
    (this.post.speed.uniforms.uTint!.value as THREE.Color).setRGB(0, 0, 0);
    this.post.speed.uniforms.uStrength!.value = 0;
    this.rig.reset();
    this.resize();
  }

  handleEvents(events: RaceEvent[]): void {
    this.pendingEvents.push(...events);
  }

  private flushEvents(): void {
    const effects = this.effects;
    if (!effects) {
      this.pendingEvents = [];
      return;
    }
    for (const event of this.pendingEvents) {
      effects.handle(event, this.mode === 'race' ? this.focusId : null);
      if (event.type === 'hit' && event.kartId === this.focusId && this.mode === 'race') {
        this.hitFlash = 1;
      }
    }
    this.pendingEvents = [];
  }

  /** Renders one frame. `alpha` interpolates between the last two simulation steps. */
  render(dt: number, alpha: number): void {
    this.renderer.info.reset();
    this.time += dt;
    const race = this.race;
    // A frame with dt = 0 is a paused frame: keep the scene exactly as it is.
    if (race && this.entities && this.effects && dt > 0) {
      this.entities.update(alpha, dt, this.time, this.camera.position);
      this.flushEvents();
      this.effects.update(dt, this.time);
      this.updateCamera(race, dt);
    }
    if (dt > 0) {
      this.trackView?.update(dt);
      this.water?.update(this.time);
      this.decor?.update(this.time);
      this.clouds.update(dt);
    }
    this.sky.position.copy(this.camera.position);
    if (this.quality === 'high') {
      this.post.composer.render(dt);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  /** High renders with shadows, bloom and speed blur; low skips them for weak machines. */
  setQuality(requested: RenderQuality): void {
    const quality = this.supportsHighQuality ? requested : 'low';
    if (quality === this.quality) {
      return;
    }
    this.quality = quality;
    const high = quality === 'high';
    this.renderer.setPixelRatio(high ? Math.min(window.devicePixelRatio, 1.5) : 1);
    this.renderer.shadowMap.enabled = high;
    this.lights.sun.castShadow = high;
    this.scene.traverse((child) => {
      const material = (child as THREE.Mesh).material;
      for (const m of Array.isArray(material) ? material : material ? [material] : []) {
        m.needsUpdate = true;
      }
    });
    this.resize();
  }

  private updateCamera(race: Race, dt: number): void {
    const entities = this.entities!;
    let focus = race.karts.find((k) => k.id === this.focusId);
    if (this.mode === 'menu' || !focus) {
      this.demoTimer += dt;
      if (this.demoTimer > 9) {
        this.demoTimer = 0;
        this.demoFocus = (this.demoFocus + 1) % race.karts.length;
        this.rig.reset();
      }
      focus = race.karts[this.demoFocus]!;
      const pose = entities.poseOf(focus.id)!;
      this.rig.orbit(pose, this.time, dt);
      this.lights.follow(pose.position);
      this.setSpeedEffect(0, dt);
      return;
    }
    const pose = entities.poseOf(focus.id)!;
    const speedRatio = clamp(Math.abs(focus.speed) / KART.maxSpeed, 0, 1.6);
    const intro = race.phase === 'countdown' ? clamp((race.time + COUNTDOWN_SECONDS) / COUNTDOWN_SECONDS, 0, 1) : 1;
    this.rig.chase(pose, speedRatio, focus.boosting, this.effects!.shake, dt, intro);
    this.lights.follow(pose.position);
    const strength = focus.boosting ? 0.85 + (focus.tailwindTimer > 0 ? 0.3 : 0) : clamp((speedRatio - 0.9) * 1.5, 0, 0.3);
    this.setSpeedEffect(strength, dt);
    const uniforms = this.post.speed.uniforms;
    this.hitFlash = Math.max(0, this.hitFlash - dt * 2);
    const tint = uniforms.uTint!.value as THREE.Color;
    if (this.hitFlash > 0) {
      tint.setRGB(0.5 * this.hitFlash, 0.05 * this.hitFlash, 0.05 * this.hitFlash);
    } else if (focus.tailwindTimer > 0) {
      tint.setRGB(0.05, 0.22, 0.3);
    } else {
      tint.setRGB(0, 0, 0);
    }
  }

  private setSpeedEffect(target: number, dt: number): void {
    const uniform = this.post.speed.uniforms.uStrength!;
    uniform.value = lerp(uniform.value as number, target, damp(6, dt));
  }

  /** Numbers for the debug hook and the tests. */
  stats(): { calls: number; triangles: number; particles: number } {
    return {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      particles: (this.effects?.glow.activeCount ?? 0) + (this.effects?.solid.activeCount ?? 0),
    };
  }
}
