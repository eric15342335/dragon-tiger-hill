import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import {
  dot,
  float,
  Fn,
  fract,
  hash,
  mix,
  type Nd,
  pass,
  renderOutput,
  saturate,
  screenUV,
  smoothstep,
  vec3,
} from 'three/tsl';
/** WebGPU renderer (with automatic WebGL 2 fallback), post-processing stack and resolution governor. */
import {
  ACESFilmicToneMapping,
  InstancedMesh,
  LinearSRGBColorSpace,
  Mesh,
  NoToneMapping,
  type Object3D,
  PCFShadowMap,
  type PerspectiveCamera,
  RenderPipeline,
  type Scene,
  SRGBColorSpace,
  WebGPURenderer,
} from 'three/webgpu';

import { balance, FRESH, REACH, SHARP } from '../../logic/governor';
import { gradeAll } from './grade';
import type { Quality } from './quality';
import { U } from './shared-uniforms';

export class Graphics {
  private pipeline: RenderPipeline | null = null;
  private direct: (() => void) | null = null;
  private load = FRESH;
  private window = { frames: 0, seconds: 0, worst: 0, busy: 0 };
  /** What the player is getting, measured afresh about once a second. */
  readonly pace = { fps: 0, ms: 0, worst: 0 };

  private constructor(
    readonly renderer: WebGPURenderer,
    private readonly quality: Quality,
  ) {}

  /** `onLost` fires once when the graphics chip drops the game, as phones do when memory runs short. Nothing can be drawn after it. */
  static async create(stage: HTMLElement, quality: Quality, forceWebGL: boolean, onLost: () => void) {
    const renderer = new WebGPURenderer({
      // the desktop chain has its own samples, and only copies the finished picture to the canvas
      antialias: quality.lite && quality.msaa > 0,
      samples: quality.lite ? quality.msaa : 0,
      forceWebGL,
      powerPreference: 'high-performance',
    });
    // phone materials grade themselves, so the canvas takes their output untouched and no second pass is needed
    renderer.toneMapping = quality.lite ? NoToneMapping : ACESFilmicToneMapping;
    renderer.outputColorSpace = quality.lite ? LinearSRGBColorSpace : SRGBColorSpace;
    // set before init: the canvas only gets its own multisampling if nothing has to be copied into it
    await renderer.init();
    renderer.shadowMap.enabled = quality.shadows > 0;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.domElement.setAttribute('role', 'img');
    renderer.domElement.setAttribute('aria-label', 'Game view: Dragon Tiger Hill');
    stage.append(renderer.domElement);
    const lost = renderer.onDeviceLost.bind(renderer);
    renderer.onDeviceLost = (info) => {
      lost(info);
      onLost();
    };
    return new Graphics(renderer, quality);
  }

  /** Which graphics API actually ended up in use. */
  get backend(): 'WebGPU' | 'WebGL 2' {
    return 'isWebGPUBackend' in this.renderer.backend ? 'WebGPU' : 'WebGL 2';
  }

  compose(scene: Scene, camera: PerspectiveCamera) {
    if (this.quality.lite) {
      gradeAll(scene);
      this.direct = () => {
        this.renderer.render(scene, camera);
      };
      return;
    }
    const main = pass(scene, camera, {
      samples: this.quality.msaa,
      // only the resolved picture is read afterwards, so the four samples per pixel never have to leave the chip
      storeMultisampledColorBuffer: false,
      storeMultisampledDepthBuffer: false,
      resolveDepthBuffer: this.quality.ao,
    });
    let color: Nd = main.getTextureNode('output').rgb;
    if (this.quality.ao) {
      const gtao = ao(main.getTextureNode('depth'), null, camera);
      gtao.resolutionScale = 0.5;
      const shade = gtao.getTextureNode().r;
      color = color.mul(mix(1, shade, 0.8));
    }
    if (this.quality.bloom) color = color.add(bloom(main.getTextureNode('output'), 0.34, 0.55, 1));
    const grade = Fn(() => {
      const ldr = renderOutput(color.mul(U.exposure), ACESFilmicToneMapping, SRGBColorSpace).rgb;
      const luma = dot(ldr, vec3(0.299, 0.587, 0.114));
      // teal in the shadows, amber in the lights, a touch less saturation as the storm closes in
      const toned = ldr.add(mix(vec3(-0.008, 0.008, 0.016), vec3(0.016, 0.006, -0.012), smoothstep(0.05, 0.85, luma)));
      const sat = mix(vec3(luma), toned, mix(1.12, 0.92, U.storm));
      const edge = screenUV.sub(0.5).length();
      const vignette = float(1).sub(smoothstep(0.42, 0.95, edge).mul(mix(0.5, 0.72, U.storm)));
      const grain = hash(dot(screenUV, vec3(1920.7, 81_113.3, 0).xy).add(fract(U.t).mul(977)))
        .sub(0.5)
        .mul(0.02);
      const hurt = vec3(0.5, 0.04, 0.02)
        .mul(U.hurt)
        .mul(smoothstep(0.2, 0.75, edge));
      return saturate(sat.mul(vignette).add(grain).add(hurt));
    })();
    const out = this.quality.msaa ? grade : fxaa(grade);
    this.pipeline = Object.assign(new RenderPipeline(this.renderer), { outputNode: out, outputColorTransform: false });
  }

  resize(camera: PerspectiveCamera) {
    const { innerWidth: w, innerHeight: h } = window;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.quality.dpr) * SHARP[this.load.sharp.step]);
    this.renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  render() {
    if (this.direct) this.direct();
    else this.pipeline?.render();
  }

  /** How much of the usual viewing distance small things keep, 0 to 1. */
  get reach() {
    return REACH[this.load.reach.step];
  }

  /**
   * Draws everything once, wherever it is, while the loading screen is still up. Shaders are compiled and geometry is
   * uploaded then, instead of in the middle of a ride. A handful of pixels is enough, so it is quick on any machine.
   *
   * Shaders are slow to compile on some chips, so they are drawn one material at a time, with a `breathe` between.
   * `redraw` asks for the kept shadow maps again, which would otherwise hold the casters of one slice only.
   */
  async warm(scene: Scene, camera: PerspectiveCamera, redraw: () => void, breathe: () => Promise<void>) {
    const undo: (() => void)[] = [];
    const slices = new Map<unknown, Object3D[]>();
    scene.traverse((o) => {
      const { visible, frustumCulled } = o;
      const count = o instanceof InstancedMesh ? o.count : 0;
      const range = o instanceof Mesh && !(o instanceof InstancedMesh) ? o.geometry.drawRange.count : -1;
      undo.push(() => {
        Object.assign(o, { visible, frustumCulled });
        if (o instanceof InstancedMesh) o.count = count;
        if (range === 0 && o instanceof Mesh) o.geometry.setDrawRange(0, 0);
      });
      Object.assign(o, { visible: true, frustumCulled: false });
      if ('material' in o) {
        const slice = slices.get(o.material);
        if (slice) slice.push(o);
        else slices.set(o.material, [o]);
      }
      if (o instanceof InstancedMesh) o.count = Math.max(1, count);
      if (range === 0 && o instanceof Mesh) o.geometry.setDrawRange(0, 6);
    });
    const draw = async () => {
      // every time, as turning the phone between two slices sets the full size again
      this.renderer.setSize(64, 36, false);
      if (this.direct) await this.renderer.compileAsync(scene, camera);
      redraw();
      this.render();
    };
    // not `visible`, which would hide the children too. The shadow cameras go by layer as well.
    const layers = [...slices.values()].flat().map((o) => [o, o.layers.mask] as const);
    for (const [o] of layers) o.layers.mask = 0;
    let since = performance.now();
    // first with nothing in it, for the sky and the shaders that finish the picture
    const each = async (slice: Object3D[]) => {
      for (const [o, mask] of layers) o.layers.mask = slice.includes(o) ? mask : 0;
      await draw();
      // most are done in no time, and waiting a frame after each would add up
      if (performance.now() - since < 50) return;
      await breathe();
      since = performance.now();
    };
    // `compileAsync` leaves the page free by itself, and asking it once for every material takes longer
    const parts = this.direct ? [] : [[], ...slices.values()];
    await parts.reduce((before, slice) => before.then(() => each(slice)), Promise.resolve());
    // all of it at once, for whatever only shows up in company
    for (const [o, mask] of layers) o.layers.mask = mask;
    // the scene and the shadow maps are drawn once for every frame of the page: without a new one nothing is drawn here
    await breathe();
    await draw();
    for (const back of undo) back();
    await breathe();
    redraw();
    this.render();
    this.resize(camera);
  }

  /** `busy` is how many milliseconds the processor spent on this frame. Counts frames, and trades sharpness and distant detail for speed whenever they run late. */
  govern(seconds: number, busy: number, camera: PerspectiveCamera) {
    // a frame this long means the tab was hidden or the computer slept
    if (seconds > 3) return;
    const w = this.window;
    w.frames += 1;
    w.seconds += seconds;
    w.busy += busy;
    w.worst = Math.max(w.worst, seconds);
    if (w.seconds < 0.75) return;
    const ms = (w.seconds * 1000) / w.frames;
    Object.assign(this.pace, { fps: Math.round(1000 / ms), ms, worst: w.worst * 1000 });
    const before = this.load.sharp.step;
    // one hiccup is no reason to blur the picture, so the worst frame does not count
    const usual = w.frames > 4 ? ((w.seconds - w.worst) * 1000) / (w.frames - 1) : ms;
    this.load = balance(this.load, usual, w.busy / w.frames, w.seconds);
    this.window = { frames: 0, seconds: 0, worst: 0, busy: 0 };
    if (this.load.sharp.step !== before) this.resize(camera);
  }
}
