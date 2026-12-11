// Dev tool (?portraits): renders a critter, a boss or Biscuit alone on a clear background, for the scrapbook and the
// house map pictures (assets/ui/portraits). Not used in play. window.__portrait('gummy' | 'boss:kitchen' | 'hero', size)
// returns a PNG data: URL.

import * as THREE from 'three';
import { Critters } from './critters';
import { makeBoss } from './bosses';
import type { Kind, AreaKey } from '../data';
import type { Game } from '../game';

export function installPortraits(game: Game): void {
  const canvas = document.createElement('canvas');
  const r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  r.outputColorSpace = THREE.SRGBColorSpace; r.setClearColor(0x000000, 0);
  (window as unknown as { __portrait: unknown }).__portrait = (what: string, size = 512, yaw = 0.35) => {
    r.setSize(size, size, false);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xfff4e0, 0x8aa0c0, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.position.set(-3, 6, 8); scene.add(sun);
    let obj: THREE.Object3D, back: (() => void) | null = null;
    if (what === 'hero') {
      const h = game.hero.root, parent = h.parent!, pos = h.position.clone(), rot = h.rotation.clone();
      scene.add(h); h.position.set(0, 0, 0); h.rotation.set(0, yaw, 0);
      back = () => { parent.add(h); h.position.copy(pos); h.rotation.copy(rot); };
      obj = h;
    } else if (what.startsWith('boss:')) {
      const b = makeBoss(what.slice(5) as AreaKey);
      b.jelly.scale.setScalar(1.25); b.root.rotation.y = yaw; b.root.visible = true; obj = b.root; scene.add(obj);
    } else {
      const c = new Critters(); c.begin(); c.add({ kind: what as Kind, x: 0, y: 0, z: 0, yaw, sx: 1, sy: 1, flash: 0 }); c.end();
      c.group.children[c.group.children.length - 1].visible = false; // no ground shadow
      obj = c.group; scene.add(obj);
    }
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3();
    obj.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh || !m.visible || m.userData.outline) return; if ((m as THREE.InstancedMesh).isInstancedMesh) { const im = m as THREE.InstancedMesh; if (!im.count) return; im.computeBoundingBox(); box.union(im.boundingBox!.clone().applyMatrix4(im.matrixWorld)); } else { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld)); } });
    const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
    const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 200);
    const d = Math.max(sz.y, sz.x, sz.z * 0.8) * 0.5 / Math.tan(15 * Math.PI / 180) * 1.12;
    cam.position.set(c.x, c.y + sz.y * 0.12, c.z + d); cam.lookAt(c);
    r.render(scene, cam);
    const url = canvas.toDataURL('image/png');
    back?.();
    return url;
  };
}
