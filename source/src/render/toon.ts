// The cartoon look: soft three-step cel shading with a warm rim of light, and an ink outline made the classic way
// (the mesh again, pushed out along its normals, drawn back faces only). Outlines are a warm dark brown, never black.

import * as THREE from 'three';
import { mergeVertices, mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

let ramp: THREE.DataTexture | null = null;
export function gradient(): THREE.DataTexture {
  if (ramp) return ramp;
  const d = new Uint8Array([150, 150, 150, 255, 214, 214, 214, 255, 255, 255, 255, 255]);
  ramp = new THREE.DataTexture(d, 3, 1, THREE.RGBAFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.needsUpdate = true;
  return ramp;
}

export const RIM = { colour: { value: new THREE.Color(0xfff1c8) }, strength: { value: 0.42 } };

const cache = new Map<string, THREE.MeshToonMaterial>();

export interface ToonOpts { vertexColors?: boolean; map?: THREE.Texture | null; rim?: boolean; emissive?: number; transparent?: boolean; opacity?: number; side?: THREE.Side }

/** A toon material with a rim light. Plain colours are shared. */
export function toon(color: THREE.ColorRepresentation, o: ToonOpts = {}): THREE.MeshToonMaterial {
  const key = o.map || o.transparent ? '' : `${new THREE.Color(color).getHexString()}|${o.vertexColors ? 1 : 0}|${o.rim === false ? 0 : 1}|${o.emissive ?? 0}|${o.side ?? 0}`;
  if (key && cache.has(key)) return cache.get(key)!;
  const m = new THREE.MeshToonMaterial({ color, gradientMap: gradient(), vertexColors: !!o.vertexColors, map: o.map ?? null, transparent: !!o.transparent, opacity: o.opacity ?? 1, side: o.side ?? THREE.FrontSide });
  if (o.emissive) m.emissive = new THREE.Color(o.emissive);
  if (o.rim !== false) {
    m.onBeforeCompile = sh => {
      sh.uniforms.uRimCol = RIM.colour; sh.uniforms.uRimK = RIM.strength;
      sh.fragmentShader = 'uniform vec3 uRimCol;\nuniform float uRimK;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
        float rimF = 1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
        outgoingLight += uRimCol * uRimK * smoothstep(0.6, 0.98, rimF) * (0.3 + 0.7 * diffuseColor.rgb);
        #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => 'sq-toon-rim';
  }
  if (key) cache.set(key, m);
  return m;
}

const thick = { value: 1 };
const outlines = new Map<number, THREE.MeshBasicMaterial>();
/** The ink outline, `w` world units thick (scaled by the object's own scale). */
export function outlineMat(w: number): THREE.MeshBasicMaterial {
  const k = Math.round(w * 1000) / 1000;
  let m = outlines.get(k);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color: 0x3a2418, side: THREE.BackSide });
    m.onBeforeCompile = sh => {
      sh.uniforms.uThick = thick;
      // pushed out in view space, so the line is the same width whatever the part's own scale
      sh.vertexShader = 'uniform float uThick;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        vec3 oN = normal;
        #ifdef USE_INSTANCING
          oN = mat3(instanceMatrix) * oN;
        #endif
        mvPosition.xyz += normalize(normalMatrix * oN) * uThick * ${k.toFixed(4)};
        gl_Position = projectionMatrix * mvPosition;`);
    };
    m.customProgramCacheKey = () => 'sq-outline-' + k;
    outlines.set(k, m);
  }
  return m;
}

/** Outline geometry: the same shape with its seams welded so the hull does not split at hard edges. */
export function hullGeo(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const c = new THREE.BufferGeometry();
  c.setAttribute('position', g.getAttribute('position').clone());
  if (g.index) c.setIndex(g.index.clone());
  const w = mergeVertices(c, 1e-4);
  w.computeVertexNormals();
  return w;
}

/** Add an outline twin to every plain mesh under root (not to ones marked noOutline). */
export function outline(root: THREE.Object3D, w = 0.03): void {
  const list: THREE.Mesh[] = [];
  root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.outline && !m.userData.noOutline && !(m as THREE.InstancedMesh).isInstancedMesh) list.push(m); });
  for (const m of list) {
    const geo = m.userData.hull ?? (m.geometry.userData.hull ??= hullGeo(m.geometry));
    const o = new THREE.Mesh(geo, outlineMat(w));
    o.userData.outline = true;
    o.castShadow = false; o.receiveShadow = false;
    o.raycast = () => {};
    m.add(o);
  }
}

/** Scale all outlines (0 hides them). */
export function setOutlineScale(k: number): void { thick.value = k; }

/** A toon material of its own (not shared), for things that flash or change colour. */
export function ownToon(color: THREE.ColorRepresentation, o: ToonOpts = {}): THREE.MeshToonMaterial {
  const base = toon(color, o);
  const m = base.clone();
  m.onBeforeCompile = base.onBeforeCompile; m.customProgramCacheKey = base.customProgramCacheKey;
  return m;
}


/**
 * Bake every plain, untextured, toon-shaded mesh under `root` into one vertex-coloured mesh (plus one merged outline),
 * so a scene of hundreds of parts costs two draw calls. Textured meshes, instanced meshes, lines and anything marked
 * `keep` stay as they are. Parts marked noOutline get no outline.
 */
export function bakeStatic(root: THREE.Object3D, w = 0.05, shadows = true): THREE.Group {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const cols: THREE.BufferGeometry[] = [], hulls: THREE.BufferGeometry[] = [], drop: THREE.Object3D[] = [];
  const m4 = new THREE.Matrix4();
  root.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || m.userData.outline || m.userData.keep) return;
    const mat = m.material as THREE.MeshToonMaterial;
    if (!mat || !mat.isMeshToonMaterial || mat.map || mat.transparent) return;
    for (let p: THREE.Object3D | null = m.parent; p && p !== root; p = p.parent) if (p.userData.keep) return;
    m4.multiplyMatrices(inv, m.matrixWorld);
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.applyMatrix4(m4);
    const n = g.getAttribute('position').count, c = new Float32Array(n * 3), col = mat.color;
    for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    cols.push(g);
    if (!m.userData.noOutline) {
      const h = (m.geometry.userData.hull ??= hullGeo(m.geometry)).clone() as THREE.BufferGeometry;
      for (const k of Object.keys(h.attributes)) if (k !== 'position' && k !== 'normal') h.deleteAttribute(k);
      h.applyMatrix4(m4);
      hulls.push(h.index ? h.toNonIndexed() : h);
    }
    drop.push(m);
  });
  for (const d of drop) d.removeFromParent();
  const out = new THREE.Group();
  if (cols.length) {
    const mesh = new THREE.Mesh(mergeGeometries(cols)!, toon(0xffffff, { vertexColors: true }));
    mesh.castShadow = shadows; mesh.receiveShadow = true;
    out.add(mesh);
  }
  if (hulls.length && w > 0) {
    const ink = new THREE.Mesh(mergeGeometries(hulls)!, outlineMat(w));
    ink.userData.outline = true; out.add(ink);
  }
  root.add(out);
  return out;
}

let jellyMat: THREE.MeshToonMaterial | null = null;
/**
 * Gummy jelly: the toon steps plus a hard little candy highlight up and to the left (in view space, so it always
 * catches the eye), a second smaller glint, and a soft brighter glow just inside the edges as if light passes through.
 */
export function jelly(): THREE.MeshToonMaterial {
  if (jellyMat) return jellyMat;
  const m = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: gradient(), vertexColors: true });
  m.onBeforeCompile = sh => {
    sh.uniforms.uRimCol = RIM.colour; sh.uniforms.uRimK = RIM.strength;
    sh.fragmentShader = 'uniform vec3 uRimCol;\nuniform float uRimK;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 vV = normalize(vViewPosition);
      float rimF = 1.0 - clamp(dot(vV, normal), 0.0, 1.0);
      outgoingLight += uRimCol * uRimK * smoothstep(0.6, 0.98, rimF) * (0.3 + 0.7 * diffuseColor.rgb);
      // light through the jelly: the body colour, lifted, in a band inside the edge
      outgoingLight += diffuseColor.rgb * 0.22 * smoothstep(0.25, 0.75, rimF) * (1.0 - smoothstep(0.8, 1.0, rimF));
      vec3 hl = normalize(vec3(-0.45, 0.6, 0.66));
      float sp = dot(normal, normalize(hl + vV));
      outgoingLight += vec3(1.0) * 0.85 * smoothstep(0.965, 0.975, sp);
      vec3 hl2 = normalize(vec3(0.5, -0.1, 0.86));
      outgoingLight += vec3(1.0) * 0.35 * smoothstep(0.988, 0.993, dot(normal, normalize(hl2 + vV)));
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'sq-jelly';
  jellyMat = m;
  return m;
}
