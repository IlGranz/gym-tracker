import { Asset } from 'expo-asset';
import type { ExpoWebGLRenderingContext } from 'expo-gl';
import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import { body, parseBody, viewProjection, axes, eyeDistance, type BodyData, type BodyView, type Size } from '../lib/body3d';

const model: number = require('../../assets/muscles/body.bin');
let loading: Promise<BodyData> | null = null;
/** The model travels inside the app: nothing is fetched from the internet. */
export function loadBody(): Promise<BodyData> {
  loading ??= (async () => {
    const asset = await Asset.fromModule(model).downloadAsync();
    const uri = asset.localUri ?? asset.uri;
    return parseBody(
      Platform.OS === 'web' ? new Uint8Array(await (await fetch(uri)).arrayBuffer()) : await new File(uri).bytes(),
    );
  })().catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}

const N = body.regions.length;
const VERTEX = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPosition;
layout(location=1) in vec2 aMarks;      // region, occlusion
layout(location=2) in vec3 aNormal;
layout(location=3) in float aFibre;     // fibre coordinate
layout(location=4) in float aEdge;      // distance to the groove
layout(location=5) in vec2 aStrength;   // of the fibres, of the groove
uniform mat4 uMatrix;
uniform vec3 uRight, uUp, uBack, uCenter, uEye;
uniform float uScale, uSide;
uniform vec4 uRegion[${N}];
out vec3 vNormal, vView, vEye;
out vec4 vFibre;                        // coordinate, groove distance, fade, strength
out float vOcclusion;
flat out vec4 vColor;
void main(){
  vec3 p = aPosition*uScale + uCenter, n = aNormal;
  p.x *= uSide; n.x *= uSide;
  gl_Position = uMatrix*vec4(p,1.0);
  vNormal = vec3(dot(n,uRight),dot(n,uUp),dot(n,uBack));
  vView = vec3(dot(p,uRight),dot(p,uUp),dot(p,uBack));
  vEye = vec3(dot(uEye-p,uRight),dot(uEye-p,uUp),dot(uEye-p,uBack));
  int region = int(aMarks.x*255.0+0.5);
  vColor = vec4(uRegion[region].rgb, region==${body.regions.findIndex((r) => r.name === 'head')} ? 1.0 : 0.0);
  vFibre = vec4(aFibre*2.0 + uRegion[region].w, aEdge*2.0, aStrength);
  vOcclusion = aMarks.y;
}`;

// The approved clay: grooves, bundles and fibres are computed for every pixel from the fibre
// coordinate, so they stay sharp at any zoom. Detail finer than a pixel turns into its average.
const FRAGMENT = `#version 300 es
precision highp float;
in vec3 vNormal, vView, vEye;
in vec4 vFibre;
in float vOcclusion;
flat in vec4 vColor;
out vec4 outColor;
float bell(float x, float w){ x/=w; return exp(-x*x); }
// A line of width w every unit of u, at u's pixel footprint px.
float line(float u, float w, float px){
  float sharp = bell(abs(u-floor(u+0.5)), w);
  return mix(sharp, min(1.0,w*1.77), smoothstep(0.16,0.50,px));
}
float bundle(float p, float size, float w, float px){
  float u = p/size;
  u += sin(u*1.9+0.6)*0.28 + sin(u*4.3+1.1)*0.17;
  return line(u, w, px/size);
}
float fibre(float p, float size, float jitter, float w, float px){
  float u = p/size;
  u += sin(u*2.3)*jitter;
  return line(u, w, px/size);
}
void main(){
  float p = vFibre.x, edge = vFibre.y, fade = vFibre.z, strength = max(vFibre.w,0.0001);
  float px = length(vec2(dFdx(p),dFdy(p)));
  float ex = max(length(vec2(dFdx(edge),dFdy(edge))),0.0001);
  float w = max(0.013, ex*0.62);
  float groove = 0.8*pow(strength,0.7)*bell(edge,w)*mix(1.0,0.013/w,0.6)
               + 0.30*strength*exp(-pow(edge/0.046,1.2));
  float bundles = (0.50*bundle(p,0.20,0.085,px) + 0.24*bundle(p+0.3,0.066,0.17,px))*fade;
  float fine = (0.65*fibre(p,0.030,0.22,0.17,px) + 0.35*fibre(p,0.0135,0.25,0.22,px))*fade;
  vec3 n = normalize(vNormal), e = normalize(vEye);
  // Fibre relief: the height field tilts the normal.
  vec3 dx = dFdx(vView), dy = dFdy(vView);
  vec3 r1 = cross(dy,n), r2 = cross(n,dx);
  float det = dot(dx,r1);
  float h = -0.0022*fine;
  vec3 grad = sign(det)*(dFdx(h)*r1 + dFdy(h)*r2);
  n = normalize(abs(det)*n - grad*smoothstep(0.0055,0.0015,px));
  float shade = clamp(0.72*groove + 0.58*bundles + 0.34*fine, 0.0, 1.0);
  float facing = clamp(dot(n,e),0.0,1.0);
  shade = clamp(shade + vColor.a*pow(1.0-facing,1.5)*0.36, 0.0, 1.0);
  vec3 base = vColor.rgb*mix(vec3(1.0),vec3(0.40,0.27,0.17),shade);
  // The studio turns with the camera: key from the upper left, weak fill, light on the edge.
  const vec3 key = vec3(-0.386,0.727,0.568), fill = vec3(0.814,0.153,0.560), rim = vec3(0.494,0.494,-0.715);
  float ao = vOcclusion*vOcclusion*0.55 + vOcclusion*0.45;
  float k = max(0.0,(dot(n,key)+0.12)/1.12), f = max(0.0,dot(n,fill)), b = max(0.0,dot(n,rim));
  vec3 light = vec3(1.0,0.94,0.86)*(0.20+0.14*n.y)*ao
             + vec3(1.0,0.965,0.915)*0.98*k*mix(ao,1.0,0.35)
             + vec3(1.0,0.95,0.90)*0.17*f*ao
             + vec3(1.0,0.97,0.93)*0.30*b*ao;
  light += vec3(1.0,0.90,0.80)*0.05*(1.0-ao)*vOcclusion;
  vec3 half1 = normalize(key+e);
  float gloss = pow(max(0.0,dot(n,half1)),18.0)*0.055*k*ao;
  float velvet = pow(1.0-facing,4.0)*0.10*ao;
  vec3 c = base*light + gloss + base*velvet;
  c = c/(1.0+max(vec3(0.0),c-0.80)*0.55);
  outColor = vec4(mix(12.92*c, 1.055*pow(max(c,vec3(0.0001)),vec3(1.0/2.4))-0.055, step(0.0031308,c)),1.0);
}`;
const SHADOW_VERTEX = `#version 300 es
uniform mat4 uMatrix;
out vec2 vUv;
void main(){
  vUv = vec2(gl_VertexID==1?3.0:-1.0, gl_VertexID==2?3.0:-1.0);
  gl_Position = uMatrix*vec4(vUv.x*3.9,0.0,vUv.y*2.6+0.3,1.0);
}`;
const SHADOW_FRAGMENT = `#version 300 es
precision mediump float;
in vec2 vUv;
out vec4 outColor;
void main(){ float r=length(vUv); outColor=vec4(0.0,0.0,0.0,0.62*smoothstep(1.0,0.15,r)); }`;
const SCREEN_VERTEX = `#version 300 es
uniform vec2 uUsed;
out vec2 vUv;
void main(){
  vec2 p = vec2(gl_VertexID==1?3.0:-1.0, gl_VertexID==2?3.0:-1.0);
  vUv = (p*0.5+0.5)*uUsed;
  gl_Position = vec4(p,0.0,1.0);
}`;
const SCREEN_FRAGMENT = `#version 300 es
precision mediump float;
uniform sampler2D uImage;
in vec2 vUv;
out vec4 outColor;
void main(){ outColor = texture(uImage,vUv); }`;

function program(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const p = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Shader: ' + gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Program: ' + gl.getProgramInfoLog(p));
  return p;
}

/** Most pixels ever drawn for one frame, before scaling down to the screen (memory and speed). */
const MAX_PIXELS = 5.5e6;

/** Owns one GL context and draws the body in it. */
export class BodyRenderer {
  private gl: WebGL2RenderingContext;
  private main: WebGLProgram;
  private shadow: WebGLProgram;
  private screen: WebGLProgram;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private uShadow: WebGLUniformLocation | null;
  private uUsed: WebGLUniformLocation | null;
  private target: WebGLFramebuffer;
  private size: { width: number; height: number };
  readonly best: number;

  constructor(
    private context: ExpoWebGLRenderingContext,
    data: BodyData,
  ) {
    const gl = (this.gl = context as unknown as WebGL2RenderingContext);
    const width = context.drawingBufferWidth,
      height = context.drawingBufferHeight;
    this.best = Math.min(2, Math.max(1, Math.sqrt(MAX_PIXELS / (width * height))));
    this.size = { width: Math.round(width * this.best), height: Math.round(height * this.best) };
    this.main = program(gl, VERTEX, FRAGMENT);
    this.shadow = program(gl, SHADOW_VERTEX, SHADOW_FRAGMENT);
    this.screen = program(gl, SCREEN_VERTEX, SCREEN_FRAGMENT);
    for (const name of ['uMatrix', 'uRight', 'uUp', 'uBack', 'uCenter', 'uEye', 'uScale', 'uSide', 'uRegion'])
      this.u[name] = gl.getUniformLocation(this.main, name);
    this.uShadow = gl.getUniformLocation(this.shadow, 'uMatrix');
    this.uUsed = gl.getUniformLocation(this.screen, 'uUsed');

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data.vertices, gl.STATIC_DRAW);
    for (const [i, count, type, offset] of [
      [0, 3, gl.SHORT, 0],
      [1, 2, gl.UNSIGNED_BYTE, 6],
      [2, 3, gl.SHORT, 8],
      [3, 1, gl.SHORT, 14],
      [4, 1, gl.UNSIGNED_SHORT, 16],
      [5, 2, gl.UNSIGNED_BYTE, 18],
    ]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, count, type, true, body.stride, offset);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);

    // expo-gl has no multisampling on Android: the body is drawn larger and scaled down.
    const image = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, image);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.size.width, this.size.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, this.size.width, this.size.height);
    this.target = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, image, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Framebuffer');
    gl.clearColor(0, 0, 0, 0);
  }

  /** Waits until the previous frame is really finished, so frames never queue up behind the finger. */
  sync() {
    if (Platform.OS !== 'web') this.gl.getError();
  }

  /** `regions`: linear r, g, b and fibre offset for each region. `quality` up to `best`. */
  draw(all: BodyView[], canvas: Size, regions: Float32Array, quality: number) {
    const views = all.filter(({ rect }) => rect.x < canvas.width - 1 && rect.x + rect.width > 1);
    const { gl, u, size, context } = this;
    const width = Math.min(size.width, Math.round(context.drawingBufferWidth * quality)),
      height = Math.min(size.height, Math.round(context.drawingBufferHeight * quality));
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const matrices = views.map((v) => viewProjection(v, canvas));

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.shadow);
    for (const matrix of matrices) {
      gl.uniformMatrix4fv(this.uShadow, false, matrix);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);

    gl.useProgram(this.main);
    gl.uniform4fv(u.uRegion, regions);
    gl.uniform3fv(u.uCenter, body.center);
    gl.uniform1f(u.uScale, body.scale);
    views.forEach(({ camera }, i) => {
      const { right, up, back } = axes(camera.yaw);
      gl.uniformMatrix4fv(u.uMatrix, false, matrices[i]);
      gl.uniform3fv(u.uRight, right);
      gl.uniform3fv(u.uUp, up);
      gl.uniform3fv(u.uBack, back);
      gl.uniform3fv(
        u.uEye,
        camera.target.map((v, k) => v + back[k] * eyeDistance(camera)),
      );
      for (const side of [1, -1]) {
        gl.uniform1f(u.uSide, side);
        gl.frontFace(side === 1 ? gl.CCW : gl.CW);
        gl.drawElements(gl.TRIANGLES, body.indices, gl.UNSIGNED_SHORT, 0);
      }
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, context.drawingBufferWidth, context.drawingBufferHeight);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.screen);
    gl.uniform2f(this.uUsed, width / size.width, height / size.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    context.endFrameEXP();
  }
}

export type Tween = { start: number; duration: number; ease: (t: number) => number; step: (t: number) => void; done?: () => void };

/** The state of one canvas (cameras, colors, animations) and its frame loop. */
export class BodyScene {
  views: BodyView[] = [];
  canvas: Size = { width: 1, height: 1 };
  /** Angular speed in radians per ms while the body keeps turning after a flick. */
  spin = 0;
  /** True while a finger is down: detail drops only if the phone cannot keep up. */
  touching = false;
  onFrame?: () => void;
  private renderer: BodyRenderer | null = null;
  private tweens = new Map<string, Tween>();
  private frame = 0;
  private dirty = false;
  private last = 0;
  private slow = 0;
  private sharp = true;
  private quality = 2;
  private colors: Float32Array = new Float32Array(N * 4);
  private hasColors = false;

  resizeTo(width: number, height: number) {
    this.canvas = { width, height };
  }
  attach(renderer: BodyRenderer) {
    this.renderer = renderer;
    this.quality = renderer.best;
    this.invalidate();
  }
  /** Android destroys the GL context together with its surface: drawing goes on in the next one. */
  detach() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.renderer = null;
  }
  invalidate = () => {
    this.dirty = true;
    if (!this.frame && this.renderer) this.frame = requestAnimationFrame(this.tick);
  };
  tween(name: string, duration: number, ease: (t: number) => number, step: (t: number) => void, done?: () => void) {
    this.tweens.set(name, { start: 0, duration, ease, step, done });
    this.invalidate();
  }
  cancel(name: string) {
    this.tweens.delete(name);
  }
  setColors(next: Float32Array, animate = true) {
    const from = this.colors.slice();
    if (!this.hasColors || !animate) {
      this.hasColors = true;
      this.colors.set(next);
      this.invalidate();
      return;
    }
    this.tween('colors', 260, easeOut, (t) => {
      for (let i = 0; i < from.length; i++) this.colors[i] = from[i] + (next[i] - from[i]) * t;
    });
  }

  private tick = () => {
    this.frame = 0;
    const renderer = this.renderer;
    if (!renderer) return;
    const now = performance.now();
    const moving = this.touching || this.spin !== 0 || this.tweens.size > 0;
    const elapsed = Math.min(50, now - this.last);
    if (this.last && moving) this.adapt(now - this.last, renderer.best);
    if (this.spin) {
      for (const view of this.views) view.camera = { ...view.camera, yaw: view.camera.yaw + this.spin * elapsed };
      this.spin *= Math.exp(-elapsed / 420);
      if (Math.abs(this.spin) < 0.00004) this.spin = 0;
      this.dirty = true;
    }
    for (const [name, t] of [...this.tweens]) {
      t.start ||= now;
      const progress = Math.min(1, (now - t.start) / t.duration);
      t.step(t.ease(progress));
      this.dirty = true;
      if (progress === 1) {
        if (this.tweens.get(name) === t) this.tweens.delete(name);
        t.done?.();
      }
    }
    const still = !this.touching && !this.spin && !this.tweens.size;
    if (this.dirty) {
      const quality = still ? renderer.best : this.quality;
      this.dirty = false;
      renderer.sync();
      renderer.draw(this.views, this.canvas, this.colors, quality);
      this.sharp = quality === renderer.best;
      this.onFrame?.();
    } else if (still && !this.sharp) this.dirty = true; // the last frame of a motion, redrawn at full detail
    this.last = still ? 0 : now;
    if ((this.dirty || this.spin || this.tweens.size || (still && !this.sharp)) && !this.frame)
      this.frame = requestAnimationFrame(this.tick);
  };
  /** Call when the finger lifts, so the picture settles at full detail. */
  release() {
    this.touching = false;
    this.invalidate();
  }
  /** Lowers the drawing resolution only when several frames in a row miss 60 per second. */
  private adapt(interval: number, best: number) {
    if (interval > 200) return;
    this.slow = this.slow * 0.8 + (interval > 19 ? 0.2 : 0);
    if (this.slow > 0.5 && this.quality > 0.8) {
      this.quality = Math.max(0.8, this.quality * 0.86);
      this.slow = 0;
    } else if (interval < 13) this.quality = Math.min(best, this.quality * 1.004);
  }
}
export const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
