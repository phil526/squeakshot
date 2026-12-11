// The finishing pass (0.4.0, high quality only): the scene is drawn into an off-screen picture with its depth, then
// one full-screen pass softly blurs what is far away (so the play space stays crisp and the room beyond melts into a
// toy-photo backdrop), grades the colours to each area's mood and adds a gentle vignette. On low quality (phones,
// Xbox) the scene is drawn straight to the screen as before.

import * as THREE from 'three';
import type { AreaKey } from '../data';

export interface Grade { lift: [number, number, number]; gain: [number, number, number]; sat: number; contrast: number; vignette: number; focus: [number, number] }

export const GRADES: Record<AreaKey, Grade> = {
  meadow: { lift: [0.01, 0.015, 0.03], gain: [1.04, 1.02, 0.97], sat: 1.12, contrast: 1.04, vignette: 0.22, focus: [34, 110] },
  doorstep: { lift: [0.02, 0.01, 0.0], gain: [1.06, 1.0, 0.92], sat: 1.08, contrast: 1.05, vignette: 0.25, focus: [34, 100] },
  kitchen: { lift: [0.02, 0.015, 0.0], gain: [1.05, 1.01, 0.94], sat: 1.06, contrast: 1.03, vignette: 0.24, focus: [32, 90] },
  toys: { lift: [0.02, 0.0, 0.03], gain: [1.02, 0.99, 1.05], sat: 1.1, contrast: 1.04, vignette: 0.28, focus: [32, 90] },
  bath: { lift: [0.0, 0.02, 0.03], gain: [0.97, 1.03, 1.06], sat: 1.04, contrast: 1.02, vignette: 0.22, focus: [32, 90] },
  cellar: { lift: [0.015, 0.0, 0.03], gain: [1.08, 0.98, 0.92], sat: 0.92, contrast: 1.1, vignette: 0.45, focus: [26, 70] },
};

const vert = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const frag = /* glsl */`
  #include <packing>
  uniform sampler2D tColor; uniform sampler2D tDepth;
  uniform float near; uniform float far; uniform vec2 texel;
  uniform vec3 lift; uniform vec3 gain; uniform float sat; uniform float contrast; uniform float vignette; uniform vec2 focus;
  varying vec2 vUv;
  float viewZ(vec2 uv) { float d = texture2D(tDepth, uv).x; return -perspectiveDepthToViewZ(d, near, far); }
  void main() {
    vec3 c = texture2D(tColor, vUv).rgb;
    float z = viewZ(vUv);
    float b = smoothstep(focus.x, focus.y, z);
    if (b > 0.01) {
      // a small disc of taps, wider the further away; taps nearer than this pixel are left out so near edges stay sharp
      vec3 acc = c; float w = 1.0;
      float r = b * 3.2;
      for (int i = 0; i < 12; i++) {
        float a = float(i) * 2.39996;
        float rr = r * sqrt((float(i) + 0.5) / 12.0);
        vec2 o = vec2(cos(a), sin(a)) * rr * texel;
        float zz = viewZ(vUv + o);
        float k = step(focus.x * 0.9, zz);
        acc += texture2D(tColor, vUv + o).rgb * k; w += k;
      }
      c = acc / w;
    }
    // grade: lift and gain, saturation and contrast round mid grey, vignette
    c = c * gain + lift * (1.0 - c);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l), c, sat);
    c = (c - 0.18) * contrast + 0.18;
    vec2 q = vUv - 0.5;
    c *= 1.0 - vignette * smoothstep(0.25, 0.85, dot(q, q) * 2.2);
    gl_FragColor = vec4(max(c, 0.0), 1.0);
    #include <colorspace_fragment>
  }`;

export class Post {
  enabled: boolean;
  private rt: THREE.WebGLRenderTarget | null = null;
  private quad: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private scene = new THREE.Scene();
  private target: Grade = GRADES.meadow;

  constructor(private renderer: THREE.WebGLRenderer, enabled: boolean) {
    this.enabled = enabled && renderer.capabilities.isWebGL2;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: frag, depthTest: false, depthWrite: false,
      uniforms: {
        tColor: { value: null }, tDepth: { value: null }, near: { value: 0.1 }, far: { value: 900 }, texel: { value: new THREE.Vector2() },
        lift: { value: new THREE.Vector3() }, gain: { value: new THREE.Vector3(1, 1, 1) }, sat: { value: 1 }, contrast: { value: 1 }, vignette: { value: 0.2 }, focus: { value: new THREE.Vector2(34, 110) },
      },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.setArea('meadow', true);
  }

  setArea(k: AreaKey, now = false): void {
    this.target = GRADES[k];
    if (now) this.blend(1);
  }

  private blend(k: number): void {
    const u = this.mat.uniforms, g = this.target;
    (u.lift.value as THREE.Vector3).lerp(new THREE.Vector3(...g.lift), k);
    (u.gain.value as THREE.Vector3).lerp(new THREE.Vector3(...g.gain), k);
    u.sat.value += (g.sat - u.sat.value) * k; u.contrast.value += (g.contrast - u.contrast.value) * k;
    u.vignette.value += (g.vignette - u.vignette.value) * k;
    (u.focus.value as THREE.Vector2).lerp(new THREE.Vector2(...g.focus), k);
  }

  private ensure(): THREE.WebGLRenderTarget {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    if (!this.rt || this.rt.width !== size.x || this.rt.height !== size.y) {
      this.rt?.dispose();
      const depth = new THREE.DepthTexture(size.x, size.y); depth.type = THREE.UnsignedIntType;
      this.rt = new THREE.WebGLRenderTarget(size.x, size.y, { samples: 4, depthTexture: depth, type: THREE.HalfFloatType });
      this.mat.uniforms.texel.value.set(1 / size.x, 1 / size.y);
      // keep the blur the same size on screen at any pixel ratio
      this.mat.uniforms.texel.value.multiplyScalar(this.renderer.getPixelRatio());
    }
    return this.rt;
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, dt: number): void {
    if (!this.enabled) { this.renderer.render(scene, camera); return; }
    const rt = this.ensure();
    this.blend(1 - Math.exp(-dt * 3));
    this.renderer.setRenderTarget(rt);
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(null);
    const u = this.mat.uniforms;
    u.tColor.value = rt.texture; u.tDepth.value = rt.depthTexture; u.near.value = camera.near; u.far.value = camera.far;
    this.renderer.render(this.scene, this.cam);
  }
}
