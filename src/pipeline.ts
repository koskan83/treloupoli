import * as THREE from 'three/webgpu';
import { builtinAOContext, emissive, mrt, normalView, output, pass, renderOutput, rtt, toneMapping, toneMappingExposure, screenUV, uniform, vec2, vec4 } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { depthAwareBlur } from 'three/addons/tsl/display/depthAwareBlur.js';

export type Quality = 'high' | 'medium' | 'low';

export interface Pipeline { render(): void; resize(w: number, h: number): void; quality: Quality; setQuality(q: Quality): void; /** 1 = as sharp as the quality allows; less = fewer pixels, for a device that is still too slow on low */ setSharpness(s: number): void }

const MAX_PIXELS: Record<Quality, number> = { high: 1920 * 1200 * 1.35, medium: 1600 * 1000, low: 1280 * 720 };

export function buildPipeline(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, start: Quality, opts: { /** see render/world-toy.ts: the contact-shade pass draws the simplified models of layer 1 */ proxies?: boolean } = {}): Pipeline {
  const pipe = new THREE.RenderPipeline(renderer);
  let quality = start, w = 1, h = 1, sharpness = 1;
  const px = uniform(new THREE.Vector2(1, 1));

  /*
   * Where the time goes on an Intel UHD (medium, 1686 x 948): the picture itself 2/3, contact shade 1/4, sun shadow and output the rest.
   * - Contact shade is soft, so its depth, its rays and its first blur are half size; the last blur follows the depth and hides the steps.
   * - `game` (the big map) goes further than the approved sample, which keeps its full-size contact shade on high.
   * - On high the game writes tone-mapped 8 bit sRGB instead of 16 bit floats: half the memory traffic of four samples per pixel.
   */
  const build = (): void => {
    const high = quality === 'high', game = !!opts.proxies, half = !high || game, ldr = high && game;
    const scenePass = pass(scene, camera, { samples: 4, ...(ldr ? { type: THREE.UnsignedByteType } : {}) });
    // Integrated GPUs choke on bandwidth, so only 'high' writes the extra glow target and blooms it.
    if (ldr) {
      scenePass.renderTarget.texture.colorSpace = THREE.SRGBColorSpace;
      scenePass.getTexture('emissive').colorSpace = THREE.NoColorSpace; // stays 16 bit float
    }
    if (high) scenePass.setMRT(mrt({ output: ldr ? toneMapping(renderer.toneMapping, toneMappingExposure as any, output as any) : output, emissive }));
    let col: any = scenePass.getTextureNode('output');
    if (quality !== 'low') {
      const pre = pass(scene, camera, { samples: 0 });
      pre.transparent = false;
      if (opts.proxies) { const l = new THREE.Layers(); l.enable(1); pre.setLayers(l); }
      pre.setMRT(mrt({ output: vec4(normalView, 1) }));
      const depth: any = pre.getTextureNode('depth');
      const gtao = ao(depth, pre.getTextureNode() as any, camera);
      if (half) pre.setResolutionScale(0.5);
      gtao.resolutionScale = half ? 0.5 : 1;
      gtao.radius.value = 0.6;
      gtao.thickness.value = 1.2;
      gtao.samples.value = !half ? 16 : game && !high ? 9 : 12;
      const step = vec2(px as any).reciprocal().mul(1.4);
      const blur = (from: any, x: any, y: any, scale: number): any => rtt(depthAwareBlur(from, depth, vec2(x, y) as any, camera, 2, 0.4) as any, null as any, null as any, { type: THREE.UnsignedByteType, format: THREE.RedFormat, resolutionScale: scale } as any);
      const h1 = blur(gtao.getTextureNode(), step.x, 0, half ? 0.5 : 1);
      const occ = blur(h1, 0, step.y, game && !high ? 0.5 : 1).sample(screenUV).r;
      // Indirect light takes it through the AO context; lighting.ts reads the same context to tint the sun.
      scenePass.contextNode = builtinAOContext(occ) as any;
    }
    if (high) {
      const glow = bloom(scenePass.getTextureNode('emissive') as any, 0.55, 0.55, 0);
      glow.setResolutionScale(0.5);
      col = col.add(glow as any);
    }
    pipe.outputColorTransform = !ldr;
    pipe.outputNode = ldr ? renderOutput(col, THREE.NoToneMapping, renderer.outputColorSpace) : col;
    pipe.needsUpdate = true;
  };

  const size = (): void => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const ratio = Math.min(dpr, Math.sqrt(MAX_PIXELS[quality] / Math.max(w * h, 1))) * sharpness;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    (px.value as THREE.Vector2).set(w * ratio, h * ratio);
  };
  build();
  return {
    render: () => pipe.render(),
    resize(nw, nh) { w = nw; h = nh; size(); },
    get quality() { return quality; },
    setSharpness(s) { sharpness = s; size(); },
    setQuality(q) { if (q === quality) return; quality = q; size(); build(); },
  };
}
