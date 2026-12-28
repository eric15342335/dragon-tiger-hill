/**
 * Project typing for `three/tsl` (wired up through `paths` in tsconfig.json).
 *
 * Upstream typings model every GLSL overload, which makes long node chains impractical to check.
 * This declares what the game uses: chainable nodes, swizzles and the functions below. Because the
 * module itself is typed here, no source file needs a cast to write shaders.
 */
import type { Color, DirectionalLight, LightShadow, Object3D, Texture, Vector2, Vector3, Vector4 } from 'three/webgpu';

type C = 'x' | 'y' | 'z' | 'w';
type K = 'r' | 'g' | 'b' | 'a';
type Swizzle = C | K | 'xyz' | `${C}${C}` | `${C}${C}${C}` | `${K}${K}` | `${K}${K}${K}`;
type Unary =
  | 'negate'
  | 'length'
  | 'abs'
  | 'cos'
  | 'sin'
  | 'toVar'
  | 'oneMinus'
  | 'normalize'
  | 'saturate'
  | 'not'
  | 'fract'
  | 'exp'
  | 'floor';
type Binary = 'add' | 'sub' | 'mul' | 'div' | 'mod' | 'max' | 'min' | 'pow' | 'dot' | 'step';
type Compare = 'greaterThan' | 'lessThan' | 'equal' | 'and' | 'or';

export type Num = Nd | number;
interface Chain
  extends
    Record<Swizzle, Nd>,
    Record<Unary, () => Nd>,
    Record<Binary, (...v: Num[]) => Nd>,
    Record<Compare, (v: Num) => Nd> {
  level(v: Num): Nd;
  /** Layer of an array texture. */
  depth(v: Num): Nd;
  /** Hardware depth comparison, for shadow maps. */
  compare(v: Num): Nd;
  assign(v: Num): Nd;
  addAssign(v: Num): Nd;
  mulAssign(v: Num): Nd;
  setName(name: string): Nd;
}
/** A chainable shader node. */
export interface Nd extends Chain {
  readonly isNode: true;
}
export interface UniformNd<T> extends Nd {
  value: T;
  setGroup(group: object): this;
  /** Asked again for every object that is drawn. */
  onObjectUpdate(value: (frame: { object: Object3D }) => T): this;
}
/** Uniforms that are the same for everything drawn in one go. */
export const renderGroup: object;
/** How strongly the sky lights a material. */
export const materialEnvIntensity: UniformNd<number>;

type F1 = (a: Num) => Nd;
type F2 = (a: Num, b: Num) => Nd;
type F3 = (a: Num, b: Num, c: Num) => Nd;
type FN = (...a: Num[]) => Nd;

export const abs: F1,
  cos: F1,
  exp: F1,
  float: F1,
  int: F1,
  floor: F1,
  fract: F1,
  fwidth: F1,
  hash: F1,
  interleavedGradientNoise: F1,
  length: F1,
  normalize: F1,
  oneMinus: F1,
  saturate: F1,
  sin: F1,
  sqrt: F1,
  transformNormalToView: F1;
export const cross: F2, dot: F2, pow: F2, reflect: F2, step: F2, atan: F2;
export const clamp: F3, mix: F3, select: F3, smoothstep: F3;
export const max: FN, min: FN, vec2: FN, vec3: FN, vec4: FN, ivec2: FN, mat4: FN;
/** Which of the objects in a `BatchedMesh` is being drawn, in the vertex stage. */
export const batchIndirectIndex: Nd;
export const cameraPosition: Nd,
  instanceIndex: Nd,
  normalGeometry: Nd,
  normalLocal: Nd,
  normalView: Nd,
  normalWorld: Nd,
  output: Nd,
  positionGeometry: Nd,
  positionLocal: Nd,
  positionWorld: Nd,
  screenCoordinate: Nd,
  screenSize: Nd,
  screenUV: Nd,
  time: Nd;
export const cameraProjectionMatrix: { element(column: number): Nd },
  cameraWorldMatrix: { element(column: number): Nd };
export function uv(): Nd;
export function attribute(name: string, type: string): Nd;
export function texture(map: Texture, uv?: Nd): Nd;
/** One texel, by its whole-numbered place. */
export function textureLoad(map: Texture, at: Nd): Nd;
export function normalMap(sample: Nd, scale?: Num): Nd;
export function uniform(value: number): UniformNd<number>;
export function uniform<T extends Color | Vector2 | Vector3 | Vector4>(value: T): UniformNd<T>;
export function fog(color: Nd, factor: Nd): Nd;
export function Loop(count: number, body: (v: { i: Nd }) => void): void;
export function Fn<A extends unknown[]>(body: (args: A) => Nd): (...args: A) => Nd;
export function shadow(light: DirectionalLight, map: LightShadow): Nd;
/** Runs the body only where the condition holds. Only works inside `Fn`. */
export function If(when: Nd, body: () => void): void;
/** Skips the pixel being drawn. Only works inside `Fn`. */
export function Discard(when: Nd): void;
export function varying(node: Nd): Nd;
export function pass(
  scene: object,
  camera: object,
  options?: object,
): Nd & {
  getTextureNode(name?: string): Nd;
  getLinearDepthNode(): Nd;
  setResolutionScale(v: number): void;
  compileAsync(renderer: WebGPURenderer): Promise<void>;
};
export function renderOutput(color: Nd, toneMapping?: number, colorSpace?: string): Nd;
export function rtt(
  node: Nd,
  width: number | null,
  height: number | null,
  options: { depthBuffer: boolean; type: number },
): Nd;
