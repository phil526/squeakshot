"""Squeakshot 0.5.0 toy-box button plates, rendered in Blender (pip bpy) to assets/ui/sq_btn_<kind>.webp.
candy = pink sweet with white stripes (main buttons), cheese = yellow wedge face with holes, block = teal toy block
with studs (back / small buttons). Same framing as the Powder Panic plates (512 x 200, dark base, seen from above).
Run: /root/bpyenv/bin/python tools/blender/make_buttons.py <out dir>"""
import bpy, sys, math, os
out = sys.argv[-1]

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'; s.cycles.samples = 48; s.cycles.use_denoising = True; s.cycles.device = 'CPU'
    s.render.resolution_x, s.render.resolution_y = 512, 200
    s.render.film_transparent = True
    s.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.85, 0.9, 1.0, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.6
    return s

def mat(name, col, rough=0.25, coat=0.6):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough
    b.inputs['Coat Weight'].default_value = coat
    return m

def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)

def rbox(name, sx, sy, sz, z, bevel, m):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, z))
    o = bpy.context.active_object; o.name = name; o.scale = (sx, sy, sz)
    bpy.ops.object.transform_apply(scale=True)
    md = o.modifiers.new('b', 'BEVEL'); md.width = bevel; md.segments = 8; md.limit_method = 'NONE'
    o.data.materials.append(m)
    bpy.ops.object.shade_smooth()
    return o

def stripes_mat(a, b):
    m = mat('stripes', srgb(a)); nt = m.node_tree
    wave = nt.nodes.new('ShaderNodeTexWave'); wave.wave_type = 'BANDS'; wave.bands_direction = 'DIAGONAL'; wave.inputs['Scale'].default_value = 1.1
    ramp = nt.nodes.new('ShaderNodeValToRGB'); ramp.color_ramp.interpolation = 'CONSTANT'
    ramp.color_ramp.elements[0].color = (*srgb(a), 1); ramp.color_ramp.elements[1].position = 0.55; ramp.color_ramp.elements[1].color = (*srgb(b), 1)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    nt.links.new(tc.outputs['Object'], wave.inputs['Vector']); nt.links.new(wave.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], nt.nodes['Principled BSDF'].inputs['Base Color'])
    return m

def scene_common(s):
    base = rbox('base', 4.3, 1.25, 0.28, 0.0, 0.2, mat('base', srgb('2b2f45'), 0.5, 0.2))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam); s.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = 4.95
    cam.location = (0.0, -10.0, 7.6); cam.rotation_euler = (math.radians(54), 0, 0)
    cam.data.shift_y = -0.02
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); s.collection.objects.link(sun)
    sun.data.energy = 3.2; sun.rotation_euler = (math.radians(35), math.radians(-25), 0)
    fill = bpy.data.objects.new('fill', bpy.data.lights.new('fill', 'AREA')); s.collection.objects.link(fill)
    fill.data.energy = 600; fill.data.size = 8; fill.location = (3, -6, 8); fill.rotation_euler = (math.radians(40), 0, math.radians(25))

def render(s, name):
    s.render.filepath = os.path.join(out, name + '.png'); bpy.ops.render.render(write_still=True)

# candy
s = reset(); scene_common(s)
rbox('top', 4.0, 1.0, 0.45, 0.3, 0.22, stripes_mat('ff6f91', 'fff4f6'))
render(s, 'sq_btn_candy')

# cheese: yellow with darker holes sunk into the top and front
s = reset(); scene_common(s)
rbox('top', 4.0, 1.0, 0.45, 0.3, 0.18, mat('cheese', srgb('ffcf4a'), 0.35, 0.3))
hole = mat('hole', srgb('d99a22'), 0.5, 0.0)
import random; random.seed(4)
for (x, y, r) in [(-1.55, 0.12, 0.17), (-0.95, -0.24, 0.11), (1.35, 0.18, 0.2), (1.78, -0.2, 0.11), (0.85, -0.3, 0.09), (-1.85, -0.28, 0.09)]:
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(x, y, 0.53)); o = bpy.context.active_object; o.scale = (1, 1, 0.35); o.data.materials.append(hole); bpy.ops.object.shade_smooth()
render(s, 'sq_btn_cheese')

# block: teal toy block with a raised rim and four studs
s = reset(); scene_common(s)
rbox('top', 4.0, 1.0, 0.45, 0.3, 0.1, mat('block', srgb('35c2b2'), 0.3, 0.5))
stud = mat('stud', srgb('5fd9ca'), 0.25, 0.6)
for x in (-1.75, 1.75):
    for y in (-0.25, 0.25):
        bpy.ops.mesh.primitive_cylinder_add(radius=0.13, depth=0.12, location=(x, y, 0.57)); o = bpy.context.active_object; o.data.materials.append(stud)
        md = o.modifiers.new('b', 'BEVEL'); md.width = 0.03; md.segments = 4; bpy.ops.object.shade_smooth()
render(s, 'sq_btn_block')
