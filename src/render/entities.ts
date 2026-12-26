import * as THREE from 'three';
import { characterById } from '../core/characters';
import { characterName } from '../i18n/i18n';
import { ITEMS, KART } from '../core/constants';
import type { Hazard, Projectile } from '../core/items';
import type { Kart } from '../core/kart';
import { clamp, lerp, lerpAngle, smoothstep } from '../core/math';
import type { Race } from '../core/race';
import { type DuckKartModel, createDuckKart, getShieldMaterial } from './duckModel';
import { glowTexture } from './textures';
import { ROAD_Y } from './trackView';
import { disposeTree, enableShadows, standard } from './util';

export interface KartPose {
  position: THREE.Vector3;
  heading: number;
  /** Turn rate in rad/s, used for leaning and the camera. */
  turnRate: number;
}

interface KartView {
  kart: Kart;
  model: DuckKartModel;
  tag: THREE.Sprite | null;
  pose: KartPose;
  lean: number;
  /** Materials of the model, faded out when the kart gets right in front of the camera. */
  materials: THREE.Material[];
  opacity: number;
}

/**
 * Materials of a kart model, prepared for fading. Dithered transparency (alpha
 * hash) needs no sorting, so the nested parts of the model never show through
 * each other, and at full opacity it discards nothing.
 */
/** How far around its centre a kart covers the view, for the fade of karts in front of the camera. */
const KART_VIEW_RADIUS = 1.7;

/**
 * Fading karts stay opaque materials, so they need no sorting. With multisampling, alpha to coverage
 * blends them smoothly; without it, alpha hashing dithers them.
 */
function setFadeMode(material: THREE.Material, multisampled: boolean): void {
  material.alphaToCoverage = multisampled;
  material.alphaHash = !multisampled;
  material.needsUpdate = true;
}

function materialsOf(model: DuckKartModel, multisampled: boolean): THREE.Material[] {
  const found = new Set<THREE.Material>();
  model.body.traverse((child) => {
    const material = (child as THREE.Mesh).material;
    for (const m of Array.isArray(material) ? material : material ? [material] : []) {
      setFadeMode(m, multisampled);
      found.add(m);
    }
  });
  return [...found];
}

function nameTag(text: string, color: number): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.font = 'italic 800 34px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const width = Math.min(240, ctx.measureText(text).width + 34);
  ctx.fillStyle = 'rgba(20,22,40,0.72)';
  ctx.beginPath();
  ctx.roundRect(128 - width / 2, 8, width, 48, 24);
  ctx.fill();
  ctx.fillStyle = `#${new THREE.Color(color).getHexString()}`;
  ctx.fillRect(128 - width / 2 + 14, 26, 10, 12);
  ctx.fillStyle = '#ffffff';
  // Long names are squeezed to fit the tag.
  ctx.fillText(text, 136, 33, width - 44);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false, transparent: true, fog: false, toneMapped: false }));
  sprite.scale.set(3.2, 0.8, 1);
  sprite.position.y = 3.3;
  sprite.renderOrder = 6;
  return sprite;
}

function eggGeometry(): THREE.LatheGeometry {
  const points: THREE.Vector2[] = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const y = -Math.cos(t * Math.PI);
    // Wider at the bottom than at the top.
    const r = Math.sin(t * Math.PI) * (0.78 - 0.12 * y);
    points.push(new THREE.Vector2(r, y));
  }
  return new THREE.LatheGeometry(points, 28);
}

function balloonModel(): THREE.Group {
  const group = new THREE.Group();
  const skin = new THREE.Mesh(
    new THREE.SphereGeometry(0.85, 24, 18),
    new THREE.MeshStandardMaterial({ color: 0x3fa9f5, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.88, emissive: 0x0a3a66 }),
  );
  skin.scale.set(1, 1.1, 1);
  const knot = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 8), standard(0x2a7fd4));
  knot.position.y = -0.98;
  knot.rotation.x = Math.PI;
  const shine = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  shine.position.set(0.35, 0.45, 0.4);
  group.add(skin, knot, shine);
  return enableShadows(group, true, false);
}

function pikeModel(): THREE.Group {
  const group = new THREE.Group();
  const scales = standard(0x6f8f5a, { roughness: 0.35, metalness: 0.4 });
  const belly = standard(0xd8e0c8, { roughness: 0.4 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 14), scales);
  body.scale.set(2.4, 0.75, 0.6);
  const under = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), belly);
  under.scale.set(2.2, 0.5, 0.5);
  under.position.y = -0.12;
  const tail = new THREE.Group();
  tail.name = 'tail';
  tail.position.x = -1.1;
  const fin = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.7, 4), scales);
  fin.rotation.z = Math.PI / 2;
  fin.scale.set(1, 1, 0.25);
  fin.position.x = -0.3;
  tail.add(fin);
  const eyeWhite = standard(0xffffff);
  const pupil = standard(0x111111);
  for (const z of [-0.22, 0.22]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), eyeWhite);
    eye.position.set(0.8, 0.12, z);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), pupil);
    dot.position.set(0.87, 0.13, z * 1.1);
    group.add(eye, dot);
  }
  const jaw = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.6, 8), scales);
  jaw.rotation.z = -Math.PI / 2;
  jaw.scale.set(1, 1, 0.6);
  jaw.position.set(1.25, -0.05, 0);
  group.add(body, under, tail, jaw);
  return enableShadows(group, true, false);
}

function duckweedModel(): THREE.Group {
  const group = new THREE.Group();
  const puddle = new THREE.Mesh(
    new THREE.CircleGeometry(ITEMS.duckweedRadius + 0.3, 32),
    new THREE.MeshStandardMaterial({ color: 0x3c7a2a, roughness: 0.3, transparent: true, opacity: 0.85 }),
  );
  puddle.rotation.x = -Math.PI / 2;
  group.add(puddle);
  const leaf = new THREE.CircleGeometry(0.22, 8);
  leaf.rotateX(-Math.PI / 2);
  const leafMaterial = standard(0x8fd14f, { roughness: 0.4, emissive: 0x1c3a0a });
  for (let i = 0; i < 46; i++) {
    const a = (i * 2.399963) % (Math.PI * 2);
    const r = Math.sqrt(i / 46) * ITEMS.duckweedRadius;
    const m = new THREE.Mesh(leaf, leafMaterial);
    m.position.set(Math.cos(a) * r, 0.03 + (i % 3) * 0.004, Math.sin(a) * r);
    m.scale.setScalar(0.7 + (i % 5) * 0.12);
    group.add(m);
  }
  return group;
}

/** Keeps the 3D objects of karts, projectiles, hazards and eggs in sync with the race. */
export class EntitiesView {
  readonly group = new THREE.Group();
  private readonly karts: KartView[] = [];
  private readonly projectiles = new Map<number, THREE.Group>();
  private readonly hazards = new Map<number, THREE.Group>();
  private readonly eggs: { mesh: THREE.Mesh; glow: THREE.Sprite; material: THREE.MeshStandardMaterial; shown: number }[] = [];
  private readonly race: Race;
  private readonly focusId: number | null;

  constructor(race: Race, focusId: number | null, multisampled: boolean) {
    this.race = race;
    this.focusId = focusId;
    for (const kart of race.karts) {
      const character = characterById(kart.character);
      const model = createDuckKart(character);
      const tag = kart.id === focusId ? null : nameTag(characterName(character.id), character.colors.kart);
      if (tag) {
        model.root.add(tag);
      }
      this.group.add(model.root);
      this.karts.push({
        kart,
        model,
        tag,
        pose: { position: new THREE.Vector3(), heading: kart.heading, turnRate: 0 },
        lean: 0,
        materials: materialsOf(model, multisampled),
        opacity: 1,
      });
    }
    const geometry = eggGeometry();
    const glow = glowTexture();
    for (const egg of race.eggs) {
      const material = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.15,
        metalness: 0.2,
        transparent: true,
        opacity: 0.92,
        emissive: 0xffffff,
        emissiveIntensity: 0.6,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(egg.pos.x, 1.6, egg.pos.y);
      mesh.castShadow = true;
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: glow, color: 0xfff3b0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.6 }),
      );
      sprite.scale.set(3.2, 3.2, 1);
      sprite.position.copy(mesh.position);
      this.group.add(mesh, sprite);
      this.eggs.push({ mesh, glow: sprite, material, shown: 1 });
    }
  }

  poseOf(kartId: number): KartPose | undefined {
    return this.karts.find((v) => v.kart.id === kartId)?.pose;
  }

  modelOf(kartId: number): DuckKartModel | undefined {
    return this.karts.find((v) => v.kart.id === kartId)?.model;
  }

  update(alpha: number, dt: number, time: number, cameraPosition: THREE.Vector3): void {
    getShieldMaterial().uniforms.uTime!.value = time;
    for (const view of this.karts) {
      this.updateKart(view, alpha, dt, time, cameraPosition);
    }
    this.fadeKartsInFrontOfTheCamera(cameraPosition, time);
    this.syncProjectiles(alpha, time);
    this.syncHazards(time);
    this.updateEggs(dt, time);
  }

  private updateKart(view: KartView, alpha: number, dt: number, time: number, cameraPosition: THREE.Vector3): void {
    const { kart, model } = view;
    const x = lerp(kart.prevPos.x, kart.pos.x, alpha);
    const z = lerp(kart.prevPos.y, kart.pos.y, alpha);
    const heading = lerpAngle(kart.prevHeading, kart.heading, alpha);
    const turnRate = dt > 0 ? (((kart.heading - kart.prevHeading + Math.PI * 3) % (Math.PI * 2)) - Math.PI) / (1 / 60) : 0;
    const hop = kart.hopTimer > 0 ? Math.sin(Math.PI * (1 - kart.hopTimer / 0.28)) * 0.5 : 0;
    view.pose.position.set(x, ROAD_Y + hop, z);
    view.pose.heading = heading;
    view.pose.turnRate = turnRate;

    model.root.position.copy(view.pose.position);
    model.root.rotation.y = -heading;
    model.body.rotation.y = -kart.visualYaw;
    const targetLean = clamp(turnRate * Math.abs(kart.speed) * 0.0035, -0.16, 0.16);
    view.lean = lerp(view.lean, targetLean, Math.min(1, dt * 8));
    model.body.rotation.x = view.lean;
    model.body.rotation.z = kart.boosting ? 0.05 : 0;

    // In reverse the kart turns against its front wheels.
    const steer = clamp((kart.speed < 0 ? -turnRate : turnRate) / 1.5, -1, 1);
    for (const wheel of model.frontWheels) {
      wheel.rotation.y = -steer * 0.45;
    }
    for (const wheel of model.wheels) {
      wheel.rotation.z = -kart.wheelSpin;
    }
    const speedRatio = clamp(Math.abs(kart.speed) / KART.maxSpeed, 0, 1.5);
    model.head.rotation.z = kart.spinning ? Math.sin(time * 18) * 0.3 : Math.sin(time * 7 + kart.id) * 0.04 - (kart.boosting ? 0.15 : 0);
    model.head.rotation.x = kart.spinning ? Math.cos(time * 14) * 0.3 : -view.lean * 1.5;
    model.scarfTail.rotation.z = -0.15 - speedRatio * 0.5;
    model.scarfTail.rotation.x = Math.sin(time * (10 + speedRatio * 18) + kart.id) * (0.15 + speedRatio * 0.35);

    // A faded kart in front of the camera drops its bubble, the additive shader cannot fade per kart.
    model.shield.visible = (kart.shieldTimer > 0 || kart.tailwindTimer > 0) && view.opacity > 0.6;
    if (model.shield.visible) {
      const pulse = 1 + Math.sin(time * 6) * 0.03;
      model.shield.scale.set(1.25 * pulse, pulse, pulse);
    }
    if (kart.tailwindTimer > 0) {
      model.kartMaterial.emissive.setHSL((time * 1.5) % 1, 1, 0.5);
      model.kartMaterial.emissiveIntensity = 0.7;
    } else if (kart.boosting) {
      model.kartMaterial.emissive.setHex(0xff7a1a);
      model.kartMaterial.emissiveIntensity = 0.25;
    } else {
      model.kartMaterial.emissiveIntensity = 0;
    }
    if (view.tag) {
      const distance = cameraPosition.distanceTo(view.pose.position);
      view.tag.visible = distance < 70 && distance > 14;
    }
  }

  /** Karts clearly closer to the camera than the followed one fade out instead of hiding the race. */
  /** Switches the fade of karts between alpha to coverage (multisampled target) and alpha hashing. */
  setMultisampled(multisampled: boolean): void {
    for (const view of this.karts) {
      for (const material of view.materials) {
        setFadeMode(material, multisampled);
      }
    }
  }

  /**
   * Fades karts that stand between the camera and the followed kart, and karts right at the lens.
   * Karts beside the line of sight stay solid.
   */
  private fadeKartsInFrontOfTheCamera(cameraPosition: THREE.Vector3, time: number): void {
    // A duck that recovers from a spin out cannot be hit, it blinks meanwhile.
    const blink = (view: KartView): number => (view.kart.recovering && Math.floor(time * 14) % 2 === 0 ? 0.35 : 1);
    const focus = this.karts.find((v) => v.kart.id === this.focusId);
    if (!focus) {
      for (const view of this.karts) {
        this.setOpacity(view, blink(view));
      }
      return;
    }
    const sightX = focus.pose.position.x - cameraPosition.x;
    const sightZ = focus.pose.position.z - cameraPosition.z;
    const focusDistance = Math.max(Math.hypot(sightX, sightZ), 1e-6);
    const dirX = sightX / focusDistance;
    const dirZ = sightZ / focusDistance;
    for (const view of this.karts) {
      if (view === focus) {
        this.setOpacity(view, blink(view));
        continue;
      }
      const dx = view.pose.position.x - cameraPosition.x;
      const dz = view.pose.position.z - cameraPosition.z;
      const along = dx * dirX + dz * dirZ;
      let opacity = 1;
      if (along > 0 && along < focusDistance - 1) {
        // Seen from the camera the two karts overlap while their sideways gap is below this reach.
        const across = Math.abs(dx * dirZ - dz * dirX);
        const reach = KART_VIEW_RADIUS * (1 + along / focusDistance);
        opacity = lerp(0.3, 1, smoothstep(reach * 0.5, reach + 1, across));
      }
      const distance = Math.hypot(dx, dz);
      opacity = Math.min(opacity, clamp((distance - 1.5) / 3, 0.3, 1), blink(view));
      this.setOpacity(view, opacity);
    }
  }

  private setOpacity(view: KartView, opacity: number): void {
    if (Math.abs(opacity - view.opacity) < 0.01) {
      return;
    }
    const castShadow = opacity > 0.9;
    if (castShadow !== view.opacity > 0.9) {
      view.model.body.traverse((child) => {
        child.castShadow = castShadow;
      });
    }
    view.opacity = opacity;
    for (const material of view.materials) {
      material.opacity = opacity;
    }
  }

  private syncProjectiles(alpha: number, time: number): void {
    const seen = new Set<number>();
    for (const p of this.race.projectiles) {
      seen.add(p.id);
      let model = this.projectiles.get(p.id);
      if (!model) {
        model = p.kind === 'balloon' ? balloonModel() : pikeModel();
        this.projectiles.set(p.id, model);
        this.group.add(model);
      }
      this.placeProjectile(model, p, alpha, time);
    }
    for (const [id, model] of this.projectiles) {
      if (!seen.has(id)) {
        this.group.remove(model);
        disposeTree(model);
        this.projectiles.delete(id);
      }
    }
  }

  private placeProjectile(model: THREE.Group, p: Projectile, alpha: number, time: number): void {
    const x = lerp(p.prevPos.x, p.pos.x, alpha);
    const z = lerp(p.prevPos.y, p.pos.y, alpha);
    model.rotation.y = -p.heading;
    if (p.kind === 'balloon') {
      model.position.set(x, 1.1 + Math.abs(Math.sin(time * 9 + p.id)) * 0.5, z);
      const squash = 1 + Math.sin(time * 18 + p.id) * 0.08;
      model.scale.set(squash, 1 / squash, squash);
    } else {
      model.position.set(x, 0.9 + Math.sin(time * 12 + p.id) * 0.25, z);
      const tail = model.getObjectByName('tail');
      if (tail) {
        tail.rotation.y = Math.sin(time * 22) * 0.5;
      }
    }
  }

  private syncHazards(time: number): void {
    const seen = new Set<number>();
    for (const hazard of this.race.hazards) {
      seen.add(hazard.id);
      let model = this.hazards.get(hazard.id);
      if (!model) {
        model = duckweedModel();
        this.hazards.set(hazard.id, model);
        this.group.add(model);
      }
      this.placeHazard(model, hazard, time);
    }
    for (const [id, model] of this.hazards) {
      if (!seen.has(id)) {
        this.group.remove(model);
        disposeTree(model);
        this.hazards.delete(id);
      }
    }
  }

  private placeHazard(model: THREE.Group, hazard: Hazard, time: number): void {
    const grow = Math.min(1, hazard.age * 4);
    const fade = Math.min(1, (hazard.life - hazard.age) / 1.5);
    model.position.set(hazard.pos.x, ROAD_Y + 0.02, hazard.pos.y);
    model.scale.setScalar(Math.max(0.01, grow * fade));
    model.rotation.y = time * 0.3 + hazard.id;
  }

  private updateEggs(dt: number, time: number): void {
    this.race.eggs.forEach((egg, i) => {
      const view = this.eggs[i]!;
      const target = egg.respawn > 0 ? 0 : 1;
      view.shown = target === 0 ? 0 : Math.min(1, view.shown + dt * 2.5);
      // A little overshoot when an egg pops back in.
      const t = view.shown;
      const scale = t >= 1 ? 1 : t * (1 + Math.sin(t * Math.PI) * 0.6);
      view.mesh.visible = scale > 0.01;
      view.glow.visible = view.mesh.visible;
      view.mesh.scale.set(scale * 0.95, scale * 1.1, scale * 0.95);
      view.mesh.position.y = 1.6 + Math.sin(time * 2.5 + i) * 0.25;
      view.mesh.rotation.y = time * 1.4 + i;
      view.mesh.rotation.z = Math.sin(time * 1.7 + i) * 0.2;
      view.glow.position.y = view.mesh.position.y;
      view.material.color.setHSL((time * 0.25 + i * 0.13) % 1, 0.85, 0.65);
      view.material.emissive.setHSL((time * 0.25 + i * 0.13 + 0.05) % 1, 0.9, 0.45);
    });
  }

  dispose(): void {
    disposeTree(this.group);
  }
}
