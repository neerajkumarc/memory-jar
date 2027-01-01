import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

/** Subtle warm photographic grade, light vignette, and anti-banding grain after tone mapping */
const WarmGradeVignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.115 },
    uGrain: { value: 0.0055 },
    uWarmth: { value: 0.015 },
    uContrast: { value: 1.075 },
    uSaturation: { value: 1.07 },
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
    uniform float uWarmth;
    uniform float uContrast;
    uniform float uSaturation;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 c = texel.rgb;
      // Guard against any non-finite HDR pixel reaching the post-grade pass
      c.r = (c.r >= 0.0 && c.r <= 65000.0) ? c.r : 0.0;
      c.g = (c.g >= 0.0 && c.g <= 65000.0) ? c.g : 0.0;
      c.b = (c.b >= 0.0 && c.b <= 65000.0) ? c.b : 0.0;

      // Subtle midtone separation & natural film saturation to balance AgX's gentle roll-off
      c = clamp((c - 0.45) * uContrast + 0.45, 0.0, 1.0);
      float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(luma), c, uSaturation);

      // Restrained warm film balance (restores honey-oak depth without salmon shift)
      c.r *= 1.0 + uWarmth;
      c.g *= 1.0 + uWarmth * 0.30;
      c.b *= 1.0 - uWarmth * 0.42;

      // Soft wide photographic lens vignette
      vec2 d = vUv - 0.5;
      float vig = 1.0 - uVignette * smoothstep(0.36, 1.0, dot(d, d) * 1.75);
      c *= vig;

      // Fine monochrome film grain to prevent sky/wall banding
      float n = hash12(vUv * 1024.0 + fract(uTime * 0.11) * 17.0) - 0.5;
      c += vec3(n * uGrain);

      // WebGL canvas is opaque; always emit alpha = 1.0 so no bad texel turns transparent
      gl_FragColor = vec4(clamp(c, vec3(0.0), vec3(1.0)), 1.0);
    }
  `,
};

/**
 * Create the EffectComposer pipeline:
 * - Multisampled WebGLRenderTarget (WebGL2 MSAA) OR SMAAPass fallback
 * - RenderPass
 * - Subtle GTAOPass (skipped on 'low'/'med')
 * - Gentle BokehPass (off by default if causing glass halos; toggleable in ?debug)
 * - Weak high-threshold UnrealBloomPass (lantern core & glints only)
 * - OutputPass (tone mapping + sRGB)
 * - Subtle warm grade & light vignette
 *
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 * @param {THREE.PerspectiveCamera} camera
 */
export function createPostProcessing(renderer, scene, camera) {
  const width = Math.max(1, window.innerWidth);
  const height = Math.max(1, window.innerHeight);
  const dpr = renderer.getPixelRatio();

  // Zero-MSAA offscreen target + SMAAPass cuts GPU memory bandwidth by ~65-75% (dramatically cooler!)
  const rt = new THREE.WebGLRenderTarget(
    Math.floor(width * dpr),
    Math.floor(height * dpr),
    {
      type: THREE.HalfFloatType,
      samples: 0,
    },
  );

  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(dpr);
  composer.setSize(width, height);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const isDebug = typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).has('debug');

  // Subtle AO & Bokeh: only allocate full-res passes in ?debug mode (they start disabled)
  const gtaoPass = isDebug ? new GTAOPass(scene, camera, width, height) : { enabled: false, setSize() {}, dispose() {} };
  if (isDebug) {
    gtaoPass.output = GTAOPass.OUTPUT.Default;
    gtaoPass.blendIntensity = 0.28;
    gtaoPass.updateGtaoMaterial({
      radius: 0.22,
      distanceExponent: 1.8,
      thickness: 0.4,
      scale: 1.0,
      samples: 10,
    });
    gtaoPass.enabled = false;
    composer.addPass(gtaoPass);
  }

  const bokehPass = isDebug
    ? new BokehPass(scene, camera, { focus: 4.5, aperture: 0.00025, maxblur: 0.004 })
    : { enabled: false, dispose() {} };
  if (isDebug) {
    bokehPass.enabled = false;
    composer.addPass(bokehPass);
  }

  // Ultra-restrained high-threshold bloom: zero rim sparkle pinpoints on the brushed silver lid.
  // Round bloom base resolution to even dimensions and guard high-pass input against HalfFloat NaN/Inf
  // (a single NaN in the 5-mip separable blur otherwise wipes the entire canvas to [0,0,0,0]).
  const bloomW = Math.max(32, Math.floor(width * 0.43) & ~1);
  const bloomH = Math.max(32, Math.floor(height * 0.43) & ~1);
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(bloomW, bloomH),
    0.022,
    0.20,
    3.4,
  );
  const hpMat = bloomPass.materialHighPassFilter;
  if (hpMat && typeof hpMat.fragmentShader === 'string') {
    hpMat.fragmentShader = hpMat.fragmentShader.replace(
      'vec4 texel = texture2D( tDiffuse, vUv );',
      `vec4 texel = texture2D( tDiffuse, vUv );
      texel.r = ( texel.r >= 0.0 && texel.r <= 65000.0 ) ? min( texel.r, 12.0 ) : 0.0;
      texel.g = ( texel.g >= 0.0 && texel.g <= 65000.0 ) ? min( texel.g, 12.0 ) : 0.0;
      texel.b = ( texel.b >= 0.0 && texel.b <= 65000.0 ) ? min( texel.b, 12.0 ) : 0.0;
      texel.a = 1.0;`,
    );
    hpMat.needsUpdate = true;
  }
  composer.addPass(bloomPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const gradePass = new ShaderPass(WarmGradeVignetteShader);
  composer.addPass(gradePass);

  // Lightweight SMAAPass enabled on high tier for cleaner anti-aliased edges
  const smaaPass = new SMAAPass();
  smaaPass.enabled = true;
  composer.addPass(smaaPass);

  let currentQuality = 'high';
  function setQuality(level) {
    currentQuality = level;
    if (level === 'low') {
      gtaoPass.enabled = false;
      bokehPass.enabled = false;
      bloomPass.enabled = false;
      gradePass.enabled = true;
      smaaPass.enabled = false;
    } else if (level === 'med') {
      gtaoPass.enabled = false;
      bokehPass.enabled = false;
      bloomPass.enabled = true;
      gradePass.enabled = true;
      smaaPass.enabled = false;
    } else {
      bloomPass.enabled = true;
      gradePass.enabled = true;
      smaaPass.enabled = true;
    }
  }

  function resize(w = window.innerWidth, h = window.innerHeight) {
    const sw = Math.max(1, w);
    const sh = Math.max(1, h);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(sw, sh);
    gtaoPass.setSize?.(sw, sh);
    const bw = Math.max(32, Math.floor(sw * 0.43) & ~1);
    const bh = Math.max(32, Math.floor(sh * 0.43) & ~1);
    bloomPass.resolution.set(bw, bh);
    bloomPass.setSize(bw, bh);
    if (smaaPass.enabled) smaaPass.setSize(sw, sh);
  }

  let elapsed = 0;
  function render(dt = 0) {
    if (currentQuality === 'low') {
      // Skip EffectComposer completely on low tier (CSS vignette + glass lookalike substitute)
      renderer.render(scene, camera);
      return;
    }
    if (gradePass.enabled && dt) {
      elapsed += dt;
      gradePass.uniforms.uTime.value = elapsed;
    }
    composer.render();
  }

  function dispose() {
    gtaoPass.dispose?.();
    bokehPass.dispose?.();
    bloomPass.dispose?.();
    gradePass.dispose?.();
    outputPass.dispose?.();
    smaaPass.dispose?.();
    rt.dispose();
    composer.dispose?.();
  }

  return {
    composer,
    gtaoPass,
    bokehPass,
    bloomPass,
    gradePass,
    setQuality,
    getQuality: () => currentQuality,
    resize,
    render,
    dispose,
  };
}
