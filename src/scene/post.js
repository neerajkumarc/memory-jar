import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * Lightweight filmic color grading shader placed right before OutputPass:
 * - Very gentle warm-afternoon lift / gamma / gain
 * - Subtle wide radial vignette
 * - Delicate monochrome film grain to prevent wall/sky banding
 */
const FilmicGradingShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0.0 },
    uVignette: { value: 0.18 },
    uGrain: { value: 0.012 },
    uLift: { value: new THREE.Vector3(0.004, 0.002, 0.000) },
    uGamma: { value: new THREE.Vector3(1.01, 1.00, 0.985) },
    uGain: { value: new THREE.Vector3(1.025, 1.005, 0.975) },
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
    uniform float uTime;
    uniform float uVignette;
    uniform float uGrain;
    uniform vec3 uLift;
    uniform vec3 uGamma;
    uniform vec3 uGain;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 color = max(texel.rgb, vec3(0.0));

      // Gentle linear warm-afternoon lift / gamma / gain
      color = (color + uLift * (1.0 - smoothstep(0.0, 0.35, dot(color, vec3(0.2126, 0.7152, 0.0722))))) * uGain;
      color = pow(max(color, vec3(0.0)), 1.0 / uGamma);

      // Subtle wide radial vignette
      vec2 d = vUv - 0.5;
      float vig = 1.0 - uVignette * smoothstep(0.32, 0.92, dot(d, d) * 1.9);
      color *= vig;

      // Delicate monochrome film grain (eliminates plaster/sky gradient banding)
      float n = hash12(vUv * 1024.0 + fract(uTime * 0.13) * 17.0) - 0.5;
      color += vec3(n * uGrain);

      gl_FragColor = vec4(max(color, vec3(0.0)), texel.a);
    }
  `,
};

/**
 * Create a restrained filmic post-processing pipeline:
 * - RenderPass
 * - Crisp GTAOPass (skipped on 'low', 8 samples on 'med', 16 on 'high')
 * - Very weak UnrealBloomPass (window highlight breath; skipped on 'low')
 * - Lightweight Filmic Grading ShaderPass (lift/gamma/gain + vignette + grain; skipped on 'low')
 * - OutputPass (tone mapping + sRGB conversion)
 *
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 * @param {THREE.Camera} camera
 */
export function createPost(renderer, scene, camera) {
  const width = window.innerWidth || 1;
  const height = window.innerHeight || 1;

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(width, height);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const gtaoPass = new GTAOPass(scene, camera, width, height);
  gtaoPass.output = GTAOPass.OUTPUT.Default;
  gtaoPass.blendIntensity = 0.56;
  gtaoPass.updateGtaoMaterial({
    radius: 0.34,
    distanceExponent: 1.6,
    thickness: 0.65,
    scale: 1.0,
    samples: 16,
  });
  composer.addPass(gtaoPass);

  // Half-res subtle bloom strictly on bright window specular highlights.
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5))),
    0.055, // subtle strength
    0.35,  // radius
    0.96,  // threshold
  );
  composer.addPass(bloomPass);

  const filmicPass = new ShaderPass(FilmicGradingShader);
  composer.addPass(filmicPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  /** @param {'low'|'med'|'high'} level */
  function setQuality(level) {
    if (level === 'low') {
      gtaoPass.enabled = false;
      bloomPass.enabled = false;
      filmicPass.enabled = false;
    } else if (level === 'med') {
      // Skip full-res GTAO on medium for smooth integrated-GPU / mobile frame times.
      gtaoPass.enabled = false;
      bloomPass.enabled = true;
      filmicPass.enabled = true;
    } else {
      gtaoPass.enabled = true;
      gtaoPass.updateGtaoMaterial({ samples: 12 });
      bloomPass.enabled = true;
      filmicPass.enabled = true;
    }
  }

  /**
   * @param {number} [w]
   * @param {number} [h]
   */
  function resize(w = window.innerWidth, h = window.innerHeight) {
    const safeW = Math.max(1, w);
    const safeH = Math.max(1, h);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(safeW, safeH);
    gtaoPass.setSize(safeW, safeH);
    bloomPass.resolution.set(Math.max(1, Math.floor(safeW * 0.5)), Math.max(1, Math.floor(safeH * 0.5)));
  }

  let elapsed = 0;

  /** @param {number} [dt] */
  function render(dt = 0) {
    if (filmicPass.enabled && dt) {
      elapsed += dt;
      filmicPass.uniforms.uTime.value = elapsed;
    }
    composer.render();
  }

  function dispose() {
    gtaoPass.dispose?.();
    bloomPass.dispose?.();
    filmicPass.dispose?.();
    outputPass.dispose?.();
    composer.dispose?.();
  }

  return {
    composer,
    render,
    resize,
    setQuality,
    dispose,
  };
}
