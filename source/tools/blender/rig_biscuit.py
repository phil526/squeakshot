"""Biscuit (0.4.0): Philip's Tripo model -> a light, rigged game mesh.

  /root/bpyenv/bin/python tools/blender/rig_biscuit.py <tripo.glb> <out.glb> [tris=14000]

1. import the Tripo GLB, join it, stand it on the floor facing -Y, scale it to 1.0 tall
2. decimate to about `tris` triangles (collapse keeps the UVs, so the painted texture still fits)
3. measure the body (legs, hands, head, ears, tail) and build a small skeleton:
   root > hips > spine > head > ear.L/R, arm.L/R > hand.L/R, leg.L/R > foot.L/R, tail.0-3
4. skin it with bone heat (voxel proxy fallback, 4 influences, normalised) from the rigging skill's bind_mesh.py
5. export a GLB (skin, rest pose, JPEG texture 1024) for the game to animate in code
Prints a JSON report with the measured joints."""
import json
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.expanduser('~/.claude/skills/blender-character-rigging/scripts'))
import bind_mesh  # noqa: E402

src, out = sys.argv[1], sys.argv[2]
TRIS = int(sys.argv[3]) if len(sys.argv) > 3 else 14000

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
for o in bpy.context.scene.objects: o.select_set(False)
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
if len(meshes) > 1: bpy.ops.object.join()
ob = bpy.context.view_layer.objects.active
ob.name = 'Biscuit'
for o in [o for o in bpy.context.scene.objects if o.type != 'MESH']: bpy.data.objects.remove(o)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# stand on the floor, centred, 1.0 tall
me = ob.data
vs = [v.co.copy() for v in me.vertices]
mn = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
mx = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
k = 1.0 / (mx.z - mn.z)
cx, cy = (mn.x + mx.x) / 2, (mn.y + mx.y) / 2
for v in me.vertices: v.co = Vector(((v.co.x - cx) * k, (v.co.y - cy) * k, (v.co.z - mn.z) * k))
me.update()

# weld the UV-seam splits first (collapse can't cross them), then decimate; again if still too heavy
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.0002); bpy.ops.object.mode_set(mode='OBJECT')
n0 = len(me.polygons)
tri0 = sum(len(p.vertices) - 2 for p in me.polygons)
for _ in range(3):
    now = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if now <= TRIS * 1.15: break
    dec = ob.modifiers.new('dec', 'DECIMATE'); dec.ratio = min(1.0, TRIS / now); dec.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='dec')
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.0005); bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.object.shade_smooth()
me = ob.data
P = [v.co.copy() for v in me.vertices]

def band(z0, z1):
    return [p for p in P if z0 <= p.z <= z1]

# ---- measure. Facing -Y: the character's left is +X.
front_y = min(p.y for p in P)
# hands: the widest points between 0.18 and 0.38 high, away from the body
def hand(side):
    pts = [p for p in band(0.16, 0.40) if p.x * side > 0 and p.y < 0.1]
    tip = max(pts, key=lambda p: p.x * side)
    return tip
hl, hr = hand(1), hand(-1)
# torso half-width just above the hands' height
torso = [p for p in band(0.30, 0.42) if p.y < 0.15]
# head: from the chin up; ears are the widest part above 0.62
ears = band(0.62, 1.0)
el = max(ears, key=lambda p: p.x); er = min(ears, key=lambda p: p.x)
top = max(P, key=lambda p: p.z)
# tail: points well behind the body, low down; the tip is the one furthest from the body's middle
back = [p for p in P if p.z < 0.35 and p.y > 0.12]
tail_tip = max(back, key=lambda p: (p.x ** 2 + p.y ** 2)) if back else Vector((-0.3, 0.3, 0.1))
legs = band(0.0, 0.06)
leg_x = sum(abs(p.x) for p in legs) / max(1, len(legs))
toe_y = min(p.y for p in legs) if legs else -0.08

J = {
  'hips': (0, 0.02, 0.14), 'spine': (0, 0.02, 0.30), 'neck': (0, 0.02, 0.46), 'head_top': (0, 0.02, 0.78),
  'shoulder.L': (0.15, 0.01, 0.42), 'elbow.L': ((0.15 + hl.x) / 2 + 0.02, 0.0, (0.42 + hl.z) / 2 + 0.02), 'hand.L': (hl.x - 0.03, hl.y, hl.z),
  'hip.L': (leg_x, 0.0, 0.14), 'ankle.L': (leg_x, 0.0, 0.035), 'toe.L': (leg_x, toe_y + 0.02, 0.02),
  'ear.L': (0.17, 0.03, 0.68), 'ear_tip.L': (el.x - 0.04, el.y, el.z - 0.06),
  'tail0': (0, 0.16, 0.12), 'tail_tip': tuple(tail_tip),
}
for a, b in (('shoulder', 'shoulder'), ('elbow', 'elbow'), ('hand', 'hand'), ('hip', 'hip'), ('ankle', 'ankle'), ('toe', 'toe'), ('ear', 'ear'), ('ear_tip', 'ear_tip')):
    x, y, z = J[a + '.L']
    J[b + '.R'] = (-x, y, z)
J['hand.R'] = (hr.x + 0.03, hr.y, hr.z)
J['elbow.R'] = (-((0.15 - hr.x) / 2 + 0.02), 0.0, (0.42 + hr.z) / 2 + 0.02)
J['ear_tip.R'] = (er.x + 0.04, er.y, er.z - 0.06)

# ---- armature
bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
arm = bpy.context.object; arm.name = 'Rig'; arm.data.name = 'Rig'
eb = arm.data.edit_bones
eb.remove(eb[0])
def bone(name, h, t, parent=None, deform=True, connect=False):
    b = eb.new(name); b.head = Vector(h); b.tail = Vector(t)
    if parent: b.parent = eb[parent]; b.use_connect = connect
    b.use_deform = deform
    return b
bone('root', (0, 0, 0), (0, -0.15, 0), deform=False)
bone('hips', J['hips'], J['spine'], 'root')
bone('spine', J['spine'], J['neck'], 'hips', connect=True)
bone('head', J['neck'], J['head_top'], 'spine', connect=True)
for s in 'LR':
    bone(f'ear.{s}', J[f'ear.{s}'], J[f'ear_tip.{s}'], 'head')
    bone(f'arm.{s}', J[f'shoulder.{s}'], J[f'elbow.{s}'], 'spine')
    bone(f'hand.{s}', J[f'elbow.{s}'], J[f'hand.{s}'], f'arm.{s}', connect=True)
    bone(f'leg.{s}', J[f'hip.{s}'], J[f'ankle.{s}'], 'hips')
    bone(f'foot.{s}', J[f'ankle.{s}'], J[f'toe.{s}'], f'leg.{s}', connect=True)
# tail: four links from the base to the tip along a gentle curve
t0, t1 = Vector(J['tail0']), Vector(J['tail_tip'])
prev = 'hips'
for i in range(4):
    a = t0.lerp(t1, i / 4); b = t0.lerp(t1, (i + 1) / 4)
    lift = lambda q, f: q + Vector((0, 0, 0.04 * math.sin(f * math.pi)))
    bone(f'tail.{i}', lift(a, i / 4), lift(b, (i + 1) / 4), prev, connect=i > 0)
    prev = f'tail.{i}'
for b in eb:
    b.roll = 0
bpy.ops.object.mode_set(mode='OBJECT')

rep = bind_mesh.run(armature='Rig', meshes=['Biscuit'], method='auto', limit=4, clean=0.01)

# ---- export
for img in bpy.data.images:
    if img.size[0] > 1024: img.scale(1024, 1024)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_skins=True, export_animations=False,
                          export_image_format='JPEG', export_jpeg_quality=86, export_apply=False, export_yup=True)
print(json.dumps({'tris_in': tri0, 'tris_out': sum(len(p.vertices) - 2 for p in me.polygons), 'verts': len(me.vertices),
                  'joints': {k2: [round(c, 3) for c in v] for k2, v in J.items()}, 'bind': rep, 'out': out, 'kb': os.path.getsize(out) // 1024}))
