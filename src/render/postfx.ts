import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/** Radial speed blur, a hint of chromatic aberration while boosting and a vignette. */
const SpeedShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uStrength: { value: 0 },
    uVignette: { value: 0.32 },
    uTint: { value: new THREE.Color(0, 0, 0) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uStrength;
    uniform float uVignette;
    uniform vec3 uTint;
    varying vec2 vUv;
    void main() {
      vec2 centre = vec2(0.5, 0.55);
      vec2 dir = vUv - centre;
      float dist = length(dir);
      vec4 col = texture2D(tDiffuse, vUv);
      if (uStrength > 0.001) {
        float amount = uStrength * smoothstep(0.15, 0.75, dist);
        vec4 sum = col;
        for (int i = 1; i < 8; i++) {
          float k = float(i) / 8.0;
          sum += texture2D(tDiffuse, vUv - dir * amount * k * 0.12);
        }
        col = sum / 8.0;
        float shift = amount * 0.006;
        col.r = mix(col.r, texture2D(tDiffuse, vUv + dir * shift).r, 0.6);
        col.b = mix(col.b, texture2D(tDiffuse, vUv - dir * shift).b, 0.6);
      }
      float vig = 1.0 - smoothstep(0.25, 0.85, dist * (1.0 + uVignette));
      col.rgb *= mix(0.55, 1.0, vig);
      col.rgb += uTint * (1.0 - vig);
      gl_FragColor = col;
    }
  `,
};

export interface PostFx {
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  speed: ShaderPass;
  /** Sizes in CSS pixels, the composer applies the pixel ratio itself. */
  setSize(width: number, height: number, pixelRatio: number): void;
}

export function createPostFx(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, width: number, height: number): PostFx {
  const target = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.45, 0.55, 0.88);
  composer.addPass(bloom);
  const speed = new ShaderPass(SpeedShader);
  composer.addPass(speed);
  composer.addPass(new OutputPass());
  return {
    composer,
    bloom,
    speed,
    setSize(w: number, h: number, pixelRatio: number) {
      composer.setPixelRatio(pixelRatio);
      composer.setSize(w, h);
    },
  };
}
