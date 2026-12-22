"""Extension icon, rendered in Blender (Cycles) through the bpy module.

The Ethereum octahedron, large, as one machined object. Each visible facet mirrors its own light
panel, so facets step in value the way the flat logo does and nothing is airbrushed. The Wake mark
is compounded into the object: inlaid across the two belt facets (`wake=inlay`), or laid on the
ground under the tip (`wake=ground`). ack3 is the register: near-black, off-white, one cyan.

usage: python icon.py <out.png> [key=value ...]     (writes RGBA; tile.py puts it on the card)
"""
import sys, math, re, os
import bpy
from mathutils import Vector, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
A = dict(a.split('=', 1) for a in sys.argv[2:] if '=' in a)
OUT = os.path.abspath(sys.argv[1])
f = lambda k, d: float(A.get(k, d))
SIZE, SPP = int(f('size', 512)), int(f('spp', 128))
WAKE = A.get('wake', 'inlay')              # inlay | ground | none
INK = A.get('ink', '#00FFFF')              # colour of the Wake mark
CHEVRON = A.get('chevron', 'metal')        # metal | cyan : the lower piece of the diamond
ELEV = math.radians(f('elev', 24))         # ground variant only: how far the camera looks down on the floor
FRAME = f('frame', 4.07)                   # world units across the picture; the diamond is 3.26 tall, 2 wide
CAM_Z = f('cam_z', -0.03)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'; prefs.get_devices()
    for d in prefs.devices: d.use = True
    sc.cycles.device = 'GPU'
except Exception as e:
    print('GPU unavailable', e)
sc.cycles.samples = SPP; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 8
sc.render.resolution_x = sc.render.resolution_y = SIZE; sc.render.resolution_percentage = 100
sc.render.film_transparent = True
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.filepath = OUT
sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'      # brand values come out exact

def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c] + [1]

def mesh_obj(name, verts, faces):
    m = bpy.data.meshes.new(name); m.from_pydata(verts, [], faces); m.validate(); m.update()
    o = bpy.data.objects.new(name, m); sc.collection.objects.link(o); return o

# ---- the Wake mark's own 15 paths (never redrawn), as polygons in its 188 x 107 box
def wake_polys():
    out = []
    for d in open(os.path.join(HERE, 'wake-paths.txt')).read().strip().split('\n'):
        pts, x, y = [], 0.0, 0.0
        for cmd, body in re.findall(r'([MLHVZ])([^MLHVZ]*)', d):
            a = [float(v) for v in re.split(r'[ ,]+', body.strip()) if v]
            if cmd == 'H': x = a[0]; pts.append((x, y))
            elif cmd == 'V': y = a[0]; pts.append((x, y))
            elif cmd != 'Z':
                for k in range(0, len(a), 2): x, y = a[k], a[k + 1]; pts.append((x, y))
        if pts[0] == pts[-1]: pts.pop()
        out.append([(px - 34, py - 75) for px, py in pts])
    return out
MW, MH = 188.0, 107.0

# ---- Ethereum mark as two solids; the straight-on view reproduces the flat logo exactly
z = lambda y: (208.5 - y) / 128
T, L, R, N, F, B = (0, 0, z(0)), (-1, 0, z(212.3)), (1, 0, z(212.3)), (0, -1, z(154.2)), (0, 1, z(154.2)), (0, 0, z(288))
upper = mesh_obj('eth_upper', [T, L, N, R, F, B], [(0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 1), (5, 2, 1), (5, 3, 2), (5, 4, 3), (5, 1, 4)])
L2, R2, N2, F2, TIP = (-1, 0, z(236.6)), (1, 0, z(236.6)), (0, -1, z(312.2)), (0, 1, z(312.2)), (0, 0, z(417))
lower = mesh_obj('eth_lower', [L2, N2, R2, F2, TIP], [(4, 1, 0), (4, 2, 1), (4, 3, 2), (4, 0, 3), (0, 1, 3), (2, 3, 1)])

def metal(name, color, rough):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = color; b.inputs['Metallic'].default_value = 1.0; b.inputs['Roughness'].default_value = rough
    return m
ROUGH = f('rough', 0.30)
body = metal('body', (0.93, 0.93, 0.94, 1), ROUGH)
chev = metal('chevron', (0.0, 1.0, 1.0, 1), ROUGH) if CHEVRON == 'cyan' else body

if WAKE == 'inlay':
    # A mask of the mark, projected straight from the front onto the two belt facets, switches the
    # surface from metal to flat ink: an inlay that follows the ridge and reads undistorted head-on.
    from PIL import Image, ImageDraw
    PX = 2048; PY = int(PX * MH / MW)
    im = Image.new('L', (PX, PY), 0); dr = ImageDraw.Draw(im)
    for p in wake_polys(): dr.polygon([(x / MW * PX, y / MH * PY) for x, y in p], fill=255)
    mask = os.path.join(os.path.dirname(OUT), '_wake_mask.png'); im.save(mask)
    w = f('inlay_w', 0.90); h = w * MH / MW; zc = f('inlay_z', -0.10)
    nt = body.node_tree; bsdf = nt.nodes['Principled BSDF']; outn = nt.nodes['Material Output']
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'], sep.inputs[0])
    def remap(src, lo, hi, flip=False):
        n = nt.nodes.new('ShaderNodeMapRange'); n.clamp = False
        n.inputs[1].default_value, n.inputs[2].default_value = lo, hi
        n.inputs[3].default_value, n.inputs[4].default_value = (1, 0) if flip else (0, 1)
        nt.links.new(src, n.inputs[0]); return n.outputs[0]
    comb = nt.nodes.new('ShaderNodeCombineXYZ')
    nt.links.new(remap(sep.outputs['X'], -w / 2, w / 2), comb.inputs[0])
    nt.links.new(remap(sep.outputs['Z'], zc - h / 2, zc + h / 2), comb.inputs[1])
    tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = bpy.data.images.load(mask); tex.image.colorspace_settings.name = 'Non-Color'; tex.extension = 'CLIP'
    nt.links.new(comb.outputs[0], tex.inputs['Vector'])
    front = nt.nodes.new('ShaderNodeMath'); front.operation = 'LESS_THAN'; front.inputs[1].default_value = 0.0; nt.links.new(sep.outputs['Y'], front.inputs[0])
    fac = nt.nodes.new('ShaderNodeMath'); fac.operation = 'MULTIPLY'; nt.links.new(tex.outputs['Color'], fac.inputs[0]); nt.links.new(front.outputs[0], fac.inputs[1])
    ink = nt.nodes.new('ShaderNodeEmission'); ink.inputs['Color'].default_value = lin(INK)
    lp = nt.nodes.new('ShaderNodeLightPath'); nt.links.new(lp.outputs['Is Camera Ray'], ink.inputs['Strength'])   # flat ink: it colours nothing around it
    mix = nt.nodes.new('ShaderNodeMixShader'); nt.links.new(fac.outputs[0], mix.inputs[0]); nt.links.new(bsdf.outputs[0], mix.inputs[1]); nt.links.new(ink.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], outn.inputs['Surface'])

lean = ELEV if WAKE == 'ground' else 0.0
ROT = Euler((-lean, 0, 0))
for o, m in ((upper, body), (lower, chev)):
    o.data.materials.append(m)
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    for p in o.data.polygons: p.use_smooth = True
    bv = o.modifiers.new('bevel', 'BEVEL'); bv.width = f('bevel', 0.012); bv.segments = 3; bv.limit_method = 'ANGLE'; bv.harden_normals = True
    o.rotation_euler = ROT; o.select_set(False)
    o.visible_glossy = A.get('interreflect', '1') == '1'   # the belt facets mirror the lower piece: that is where the depth comes from

# ---- light: one panel per visible facet, placed along the direction that facet mirrors toward the camera
def panel(name, direction, value, size=f('panel', 3.6), dist=11.0):
    d = Vector(direction).normalized(); loc = ROT.to_matrix() @ (d * dist)
    bpy.ops.mesh.primitive_plane_add(size=size, location=loc); o = bpy.context.object; o.name = name
    o.rotation_euler = (-loc).to_track_quat('Z', 'Y').to_euler()
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (1, 1, 1, 1); e.inputs['Strength'].default_value = value
    out = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], out.inputs[0]); o.data.materials.append(m)
    o.visible_camera = False
V = [f('v_ul', 1.25), f('v_ur', 0.70), f('v_bl', 0.40), f('v_br', 0.20), f('v_cl', 1.05), f('v_cr', 0.55)]
panel('upper_left', (-0.773, 0.436, 0.466), V[0]); panel('upper_right', (0.773, 0.436, 0.466), V[1])
panel('belt_left', (-0.504, 0.110, -0.855), V[2]); panel('belt_right', (0.504, 0.110, -0.855), V[3])
panel('chevron_left', (-0.633, 0.632, -0.450), V[4]); panel('chevron_right', (0.633, 0.632, -0.450), V[5])
wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True
wd.node_tree.nodes['Background'].inputs['Color'].default_value = (0.012, 0.012, 0.014, 1)

if WAKE == 'ground':
    # the mark lies on the ground; the tip comes down onto the apex of its W
    s = f('ground_w', 3.236) / MW                      # the diamond is 2 wide: the mark is the golden ratio times that
    floor_z = z(417) * math.cos(lean) - f('hover', 0.05)
    verts, faces = [], []
    for p in wake_polys():
        faces.append(tuple(range(len(verts), len(verts) + len(p))))
        verts += [((x - MW / 2) * s, -y * s + f('ground_y', -0.02), 0) for x, y in p]
    g = mesh_obj('wake', verts, faces); g.location = (0, 0, floor_z)
    m = bpy.data.materials.new('ink'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = lin(INK)
    out = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], out.inputs[0]); g.data.materials.append(m)
    g.visible_glossy = A.get('mirror', '0') == '1'

cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; cam.ortho_scale = FRAME
co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co
target = Vector((0, 0, CAM_Z))
co.location = target + Vector((0, -math.cos(lean), math.sin(lean))) * 30
co.rotation_euler = (target - co.location).to_track_quat('-Z', 'Y').to_euler()
bpy.ops.render.render(write_still=True)
