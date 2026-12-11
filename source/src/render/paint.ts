// Painted textures (0.4.0): hand-painted floor and wall tiles made in Nano Banana (Gemini) from Philip's account,
// made seamless by tools/tex/tileable.py and kept in assets/tex. Each replaces a made-in-code canvas texture; if a
// file is missing the canvas one stays. Images load from data: links in an <img>, which the Claude link allows.

import * as THREE from 'three';

const files = import.meta.glob('../../assets/tex/*.jpg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const urls = new Map(Object.entries(files).map(([p, u]) => [p.split('/').pop()!.replace(/\.jpg$/, ''), u]));

/** The painted texture `name`, wrapping like `fallback` with its repeat times `k`; or `fallback` if there is none. */
export function painted<T extends THREE.Texture>(name: string, fallback: T, k = 1): THREE.Texture {
  const u = urls.get(name);
  if (!u) return fallback;
  const t = new THREE.Texture();
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.copy(fallback.repeat).multiplyScalar(k);
  t.anisotropy = 8;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  // show the canvas version until the picture has decoded (a frame or two)
  t.image = fallback.image; t.needsUpdate = true;
  const img = new Image();
  // dispose first: the GPU copy was sized for the canvas, and a picture of another size needs fresh storage
  img.onload = () => { t.dispose(); t.image = img; t.needsUpdate = true; fallback.dispose(); };
  img.src = u;
  return t;
}
