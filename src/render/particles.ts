import * as THREE from 'three';

export interface ParticleSpec {
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  life: number;
  size: number;
  sizeEnd?: number;
  color: THREE.Color;
  colorEnd?: THREE.Color;
  alpha?: number;
  gravity?: number;
  drag?: number;
}

/**
 * A pooled CPU particle system drawn as one THREE.Points object. Particles are
 * soft round sprites; additive systems glow (sparks, flames), normal ones look
 * solid (dust, water, feathers, confetti).
 */
export class ParticleSystem {
  readonly points: THREE.Points;
  private readonly capacity: number;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly sizes: Float32Array;
  private readonly alphas: Float32Array;
  private readonly velocity: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly sizeStart: Float32Array;
  private readonly sizeEnd: Float32Array;
  private readonly colorStart: Float32Array;
  private readonly colorEnd: Float32Array;
  private readonly alphaStart: Float32Array;
  private readonly gravity: Float32Array;
  private readonly drag: Float32Array;
  private next = 0;
  private alive = 0;

  constructor(capacity: number, additive: boolean) {
    this.capacity = capacity;
    this.positions = new Float32Array(capacity * 3);
    this.colors = new Float32Array(capacity * 3);
    this.sizes = new Float32Array(capacity);
    this.alphas = new Float32Array(capacity);
    this.velocity = new Float32Array(capacity * 3);
    this.age = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.sizeStart = new Float32Array(capacity);
    this.sizeEnd = new Float32Array(capacity);
    this.colorStart = new Float32Array(capacity * 3);
    this.colorEnd = new Float32Array(capacity * 3);
    this.alphaStart = new Float32Array(capacity);
    this.gravity = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('size', new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('alpha', new THREE.BufferAttribute(this.alphas, 1).setUsage(THREE.DynamicDrawUsage));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);

    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uScale: { value: 400 } },
      vertexShader: /* glsl */ `
        attribute float size;
        attribute float alpha;
        attribute vec3 color;
        uniform float uScale;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = color;
          vAlpha = alpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * uScale / max(0.1, -mv.z);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float r = length(d) * 2.0;
          if (r > 1.0) discard;
          float soft = ${additive ? 'pow(1.0 - r, 1.6)' : '1.0 - smoothstep(0.55, 1.0, r)'};
          gl_FragColor = vec4(vColor, vAlpha * soft);
          #include <colorspace_fragment>
        }
      `,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 5 : 4;
  }

  /** The renderer calls this on resize so that sizes stay in world units. */
  setViewportHeight(height: number, fov: number): void {
    const material = this.points.material as THREE.ShaderMaterial;
    material.uniforms.uScale!.value = height / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
  }

  get activeCount(): number {
    return this.alive;
  }

  emit(spec: ParticleSpec): void {
    const i = this.next;
    this.next = (this.next + 1) % this.capacity;
    const i3 = i * 3;
    this.positions[i3] = spec.x;
    this.positions[i3 + 1] = spec.y;
    this.positions[i3 + 2] = spec.z;
    this.velocity[i3] = spec.vx ?? 0;
    this.velocity[i3 + 1] = spec.vy ?? 0;
    this.velocity[i3 + 2] = spec.vz ?? 0;
    this.age[i] = 0;
    this.life[i] = spec.life;
    this.sizeStart[i] = spec.size;
    this.sizeEnd[i] = spec.sizeEnd ?? spec.size;
    const end = spec.colorEnd ?? spec.color;
    this.colorStart[i3] = spec.color.r;
    this.colorStart[i3 + 1] = spec.color.g;
    this.colorStart[i3 + 2] = spec.color.b;
    this.colorEnd[i3] = end.r;
    this.colorEnd[i3 + 1] = end.g;
    this.colorEnd[i3 + 2] = end.b;
    this.alphaStart[i] = spec.alpha ?? 1;
    this.gravity[i] = spec.gravity ?? 0;
    this.drag[i] = spec.drag ?? 0;
  }

  update(dt: number): void {
    let alive = 0;
    for (let i = 0; i < this.capacity; i++) {
      const life = this.life[i]!;
      if (life <= 0) {
        continue;
      }
      const age = this.age[i]! + dt;
      const i3 = i * 3;
      if (age >= life) {
        this.life[i] = 0;
        this.alphas[i] = 0;
        this.sizes[i] = 0;
        continue;
      }
      alive++;
      this.age[i] = age;
      const t = age / life;
      const dragFactor = Math.max(0, 1 - this.drag[i]! * dt);
      this.velocity[i3] = this.velocity[i3]! * dragFactor;
      this.velocity[i3 + 1] = this.velocity[i3 + 1]! * dragFactor - this.gravity[i]! * dt;
      this.velocity[i3 + 2] = this.velocity[i3 + 2]! * dragFactor;
      this.positions[i3] = this.positions[i3]! + this.velocity[i3]! * dt;
      this.positions[i3 + 1] = this.positions[i3 + 1]! + this.velocity[i3 + 1]! * dt;
      this.positions[i3 + 2] = this.positions[i3 + 2]! + this.velocity[i3 + 2]! * dt;
      this.sizes[i] = this.sizeStart[i]! + (this.sizeEnd[i]! - this.sizeStart[i]!) * t;
      this.colors[i3] = this.colorStart[i3]! + (this.colorEnd[i3]! - this.colorStart[i3]!) * t;
      this.colors[i3 + 1] = this.colorStart[i3 + 1]! + (this.colorEnd[i3 + 1]! - this.colorStart[i3 + 1]!) * t;
      this.colors[i3 + 2] = this.colorStart[i3 + 2]! + (this.colorEnd[i3 + 2]! - this.colorStart[i3 + 2]!) * t;
      // Fade in quickly, fade out over the last 40 percent.
      const fade = Math.min(1, t * 10) * Math.min(1, (1 - t) / 0.4);
      this.alphas[i] = this.alphaStart[i]! * fade;
    }
    this.alive = alive;
    const geometry = this.points.geometry;
    geometry.attributes.position!.needsUpdate = true;
    geometry.attributes.color!.needsUpdate = true;
    geometry.attributes.size!.needsUpdate = true;
    geometry.attributes.alpha!.needsUpdate = true;
  }

  clear(): void {
    this.life.fill(0);
    this.alphas.fill(0);
    this.sizes.fill(0);
    this.alive = 0;
  }
}
