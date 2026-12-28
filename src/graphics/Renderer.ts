import * as THREE from 'three/webgpu';
import {
  pass,
  uniform,
  screenUV,
  vec2,
  vec3,
  vec4,
  float,
  length,
  smoothstep,
  mix,
  luminance,
  nodeObject,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { chromaticAberration } from 'three/addons/tsl/display/ChromaticAberrationNode.js';

function createPostFXUniforms() {
  return {
    impactAberration: uniform(0.0),
    damageVignette: uniform(0.0),
    adrenalineGlow: uniform(0.0),
    stunDesat: uniform(0.0),
  };
}

export type PostFXUniforms = ReturnType<typeof createPostFXUniforms>;

export interface ArenaRendererContext {
  renderer: THREE.WebGPURenderer;
  pipeline: THREE.RenderPipeline | null;
  postFX: PostFXUniforms;
  backendLabel: string;
  render: () => void;
  resize: (width: number, height: number) => void;
}

/**
 * Initializes a Three.js WebGPURenderer with TSL RenderPipeline post-processing
 * (selective/HDR bloom, dynamic impact chromatic aberration, blood/adrenaline vignette,
 * and stun desaturation). Gracefully falls back to WebGL2 backend if WebGPU is unavailable.
 */
export async function createArenaRenderer(
  canvas: HTMLCanvasElement,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera
): Promise<ArenaRendererContext> {
  let renderer: THREE.WebGPURenderer;
  let backendLabel = 'WEBGPU';

  const makeRenderer = (forceWebGL: boolean) =>
    new THREE.WebGPURenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      forceWebGL,
    });

  renderer = makeRenderer(false);

  try {
    await renderer.init();
    const isWebGPU =
      Boolean((renderer.backend as { isWebGPUBackend?: boolean })?.isWebGPUBackend);
    backendLabel = isWebGPU ? 'WEBGPU' : 'WEBGL2 (TSL)';
  } catch (err) {
    console.warn('WebGPU init failed, falling back to WebGL2 TSL backend:', err);
    try {
      renderer.dispose();
    } catch {
      // ignore dispose error on failed init
    }
    renderer = makeRenderer(true);
    await renderer.init();
    backendLabel = 'WEBGL2 (TSL)';
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const postFX = createPostFXUniforms();

  let pipeline: THREE.RenderPipeline | null = null;
  let usePipeline = true;

  try {
    pipeline = new THREE.RenderPipeline(renderer);
    const scenePass = pass(scene, camera);
    const sceneColor = scenePass.getTextureNode('output');

    // Dynamic impact chromatic aberration
    const caCenter = vec2(0.5, 0.5);
    const caColor = vec4(
      nodeObject(
        chromaticAberration(sceneColor, postFX.impactAberration, caCenter, float(1.1))
      ) as never
    );

    // True HDR Arena spotlight & LED bloom (threshold > 1.1 preserves crisp matte canvas & realistic skin!)
    const bloomPass = vec4(nodeObject(bloom(sceneColor, 0.34, 0.42, 1.14)) as never);
    const litColor = caColor.add(bloomPass);

    // Broadcast cinematic vignette + impact red flash + adrenaline gold edge + stun desat
    const centered = screenUV.sub(vec2(0.5, 0.5));
    const dist = length(centered);
    const baseVig = smoothstep(float(0.38), float(0.86), dist);

    // Desaturate slightly when stunned / low HP
    const lum = luminance(litColor.rgb);
    const desatRgb = mix(litColor.rgb, vec3(lum, lum, lum), postFX.stunDesat.mul(0.65));

    // Darken edges slightly for dramatic broadcast camera framing
    const framedRgb = desatRgb.mul(float(1.0).sub(baseVig.mul(0.28)));

    // Red blood-pulse edge when taking heavy hits
    const dmgMask = smoothstep(float(0.22), float(0.75), dist).mul(postFX.damageVignette);
    const withDamage = mix(framedRgb, vec3(0.75, 0.04, 0.04), dmgMask.mul(0.65));

    // Warm championship gold rim glow when finisher adrenaline is active
    const adrMask = smoothstep(float(0.35), float(0.82), dist).mul(postFX.adrenalineGlow);
    const finalRgb = withDamage.add(vec3(0.42, 0.28, 0.04).mul(adrMask.mul(0.5)));

    pipeline.outputNode = vec4(finalRgb, float(1.0));
  } catch (err) {
    console.warn('TSL RenderPipeline setup failed, falling back to direct render:', err);
    pipeline = null;
    usePipeline = false;
  }

  let pipelineTested = false;

  const render = () => {
    if (usePipeline && pipeline) {
      try {
        pipeline.render();
        pipelineTested = true;
      } catch (err) {
        if (!pipelineTested) {
          console.warn('TSL RenderPipeline runtime error, switching to direct renderer:', err);
        }
        usePipeline = false;
        renderer.render(scene, camera);
      }
    } else {
      renderer.render(scene, camera);
    }
  };

  const resize = (width: number, height: number) => {
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  };

  return {
    renderer,
    pipeline,
    postFX,
    backendLabel,
    render,
    resize,
  };
}
