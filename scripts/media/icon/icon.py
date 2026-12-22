"""Extension icon: the Ethereum diamond as a cast-concrete monolith under hard light.

No card behind it: the picture is the object alone on a transparent ground, and its values are kept
in the middle of the range so that no face sinks into a white page or a black one.

- concrete cast in courses, with a recessed joint between them, running parallel to each face's base edge
- three steps of value, as in the flat logo: lit faces, shaded faces, a dark underside
- one colour: the top of the lower piece, inside the gap, is painted cyan (seen because the camera looks
  down by a few degrees)

Options kept from the exploration: `cut=` sinks the Wake mark into a face, `neck=` puts a coloured core
between the pieces, `reveal=none` leaves the stone bare.

usage: python brut.py <out.png> [key=value ...]     (writes RGBA)
"""
import sys, math, re, os
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
A = dict(a.split('=', 1) for a in sys.argv[2:] if '=' in a)
OUT = os.path.abspath(sys.argv[1])
f = lambda k, d: float(A.get(k, d))
s = lambda k, d: A.get(k, d)
SIZE, SPP = int(f('size', 512)), int(f('spp', 96))
FRAME, CAM_Z = f('frame', 3.6), f('cam_z', -0.03)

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
sc.cycles.samples = SPP; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 6
sc.cycles.diffuse_bounces = int(f('gi', 0))        # 0: each facet is one flat value under the hard lights, the way the flat logo is
sc.render.resolution_x = sc.render.resolution_y = SIZE; sc.render.resolution_percentage = 100
sc.render.film_transparent = True
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.filepath = OUT
sc.view_settings.view_transform = s('view', 'Standard'); sc.view_settings.look = 'None'
sc.view_settings.exposure = f('exposure', 0.0)

def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c] + [1]

def mesh_obj(name, verts, faces):
    m = bpy.data.meshes.new(name); m.from_pydata(verts, [], faces); m.validate(); m.update()
    o = bpy.data.objects.new(name, m); sc.collection.objects.link(o); return o

# ---- the Wake mark's own 15 paths, as polygons in its 188 x 107 box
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
GAP = f('gap', 0.06)                                  # extra shadow gap between the two pieces
T, L, R, N, F, B = (0, 0, z(0)), (-1, 0, z(212.3)), (1, 0, z(212.3)), (0, -1, z(154.2)), (0, 1, z(154.2)), (0, 0, z(288))
UP_F = [(0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 1), (5, 2, 1), (5, 3, 2), (5, 4, 3), (5, 1, 4)]
upper = mesh_obj('eth_upper', [T, L, N, R, F, B], UP_F)
L2, R2, N2, F2, TIP = (-1, 0, z(236.6) - GAP), (1, 0, z(236.6) - GAP), (0, -1, z(312.2) - GAP), (0, 1, z(312.2) - GAP), (0, 0, z(417) - GAP)
LO_F = [(4, 1, 0), (4, 2, 1), (4, 3, 2), (4, 0, 3), (0, 1, 3), (2, 3, 1)]
lower = mesh_obj('eth_lower', [L2, N2, R2, F2, TIP], LO_F)

def board_uvs(o, apexes):
    """Per facet: u runs along the edge opposite the apex (the formwork boards lie parallel to it), v across the boards."""
    me = o.data; uv = me.uv_layers.new(name='boards')
    for p in me.polygons:
        vs = list(p.vertices); ap = [v for v in vs if v in apexes]
        base = [v for v in vs if v not in apexes] if len(ap) == 1 else vs[:2]
        p0, p1 = Vector(me.vertices[base[0]].co), Vector(me.vertices[base[1]].co)
        if p0.x > p1.x or (p0.x == p1.x and p0.y > p1.y): p0, p1 = p1, p0
        if s('boards', 'edge') == 'level':
            u = Vector((0, 0, 1)).cross(p.normal).normalized()
        else:
            u = (p1 - p0).normalized()
        v = p.normal.cross(u).normalized()
        apex = Vector(me.vertices[ap[0]].co) if len(ap) == 1 else p0 + v
        if (apex - p0).dot(v) < 0: v = -v
        for li in p.loop_indices:
            q = Vector(me.vertices[me.loops[li].vertex_index].co) - p0
            uv.data[li].uv = (q.dot(u) + p.index * 3.71, q.dot(v) + p.index * 10.0)

for o in (upper, lower):
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    o.select_set(False)
board_uvs(upper, {0, 5}); board_uvs(lower, {4})

# ---- concrete
def concrete():
    m = bpy.data.materials.new('concrete'); m.use_nodes = True; nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    N_ = nt.nodes.new; Lk = nt.links.new
    def val(v):
        n = N_('ShaderNodeValue'); n.outputs[0].default_value = v; return n.outputs[0]
    def math_(op, a, b=None, c=None, clamp=False):
        n = N_('ShaderNodeMath'); n.operation = op; n.use_clamp = clamp
        for i, x in enumerate((a, b, c)):
            if x is None: continue
            if isinstance(x, (int, float)): n.inputs[i].default_value = x
            else: Lk(x, n.inputs[i])
        return n.outputs[0]
    uvn = N_('ShaderNodeUVMap'); uvn.uv_map = 'boards'
    sep = N_('ShaderNodeSeparateXYZ'); Lk(uvn.outputs[0], sep.inputs[0]); U, V = sep.outputs[0], sep.outputs[1]
    tc = N_('ShaderNodeTexCoord'); OBJ = tc.outputs['Object']
    BW = f('board', 0.36)
    vb = math_('DIVIDE', V, BW); idx = math_('FLOOR', vb); fr = math_('FRACT', vb)
    wn = N_('ShaderNodeTexWhiteNoise'); wn.noise_dimensions = '1D'; Lk(idx, wn.inputs['W']); brand = wn.outputs['Value']
    # joints between boards: a fine dark fin line
    JW = f('joint', 0.05)
    joint = math_('MULTIPLY', math_('SUBTRACT', 1.0, math_('DIVIDE', fr, 2 * JW), clamp=True), math_('GREATER_THAN', vb, 0.5))   # one joint per course, none on the base edge
    seam = math_('GREATER_THAN', joint, 0.0)                                       # a recessed joint: a hard shadow line
    # wood grain left by the boards: noise stretched along the board
    gv = N_('ShaderNodeCombineXYZ'); Lk(math_('MULTIPLY', U, 2.2), gv.inputs[0]); Lk(math_('MULTIPLY', V, 70.0), gv.inputs[1]); Lk(math_('MULTIPLY', idx, 3.3), gv.inputs[2])
    grain = N_('ShaderNodeTexNoise'); grain.inputs['Scale'].default_value = 1.0; grain.inputs['Detail'].default_value = 5.0; grain.inputs['Roughness'].default_value = 0.6
    Lk(gv.outputs[0], grain.inputs['Vector'])
    fv = N_('ShaderNodeCombineXYZ'); Lk(math_('MULTIPLY', U, 0.9), fv.inputs[0]); Lk(math_('MULTIPLY', V, 16.0), fv.inputs[1]); Lk(math_('MULTIPLY', idx, 9.1), fv.inputs[2])
    fig = N_('ShaderNodeTexNoise'); fig.inputs['Scale'].default_value = 1.0; fig.inputs['Detail'].default_value = 3.0; Lk(fv.outputs[0], fig.inputs['Vector'])   # the broad figure of each plank
    # pores (blowholes) and broad mottling
    vor = N_('ShaderNodeTexVoronoi'); vor.inputs['Scale'].default_value = f('pore_scale', 40.0); Lk(OBJ, vor.inputs['Vector'])
    gate = N_('ShaderNodeSeparateColor'); Lk(vor.outputs['Color'], gate.inputs[0])
    pr = math_('MULTIPLY', gate.outputs[0], f('pore_r', 0.38))                                   # pore radius varies per cell
    pore = math_('MULTIPLY', math_('LESS_THAN', vor.outputs['Distance'], pr), math_('GREATER_THAN', gate.outputs[1], f('pore_gate', 0.72)))
    mot = N_('ShaderNodeTexNoise'); mot.inputs['Scale'].default_value = 1.6; mot.inputs['Detail'].default_value = 6.0; mot.inputs['Roughness'].default_value = 0.62; Lk(OBJ, mot.inputs['Vector'])
    fine = N_('ShaderNodeTexNoise'); fine.inputs['Scale'].default_value = 140.0; fine.inputs['Detail'].default_value = 2.0; Lk(OBJ, fine.inputs['Vector'])
    # formwork tie holes on a regular grid
    TU, TV, TR = f('tie_u', 0.52), BW * f('tie_boards', 3), f('tie_r', 0.022)
    du = math_('MULTIPLY', math_('SUBTRACT', math_('FRACT', math_('ADD', math_('DIVIDE', U, TU), 0.5)), 0.5), TU)
    dv = math_('MULTIPLY', math_('SUBTRACT', math_('FRACT', math_('DIVIDE', V, TV)), 0.5), TV)
    dist = math_('SQRT', math_('ADD', math_('MULTIPLY', du, du), math_('MULTIPLY', dv, dv)))
    hole = math_('SUBTRACT', 1.0, math_('DIVIDE', dist, TR), clamp=True)
    hole = math_('MULTIPLY', hole, f('ties', 0.0))
    holeb = math_('GREATER_THAN', hole, 0.0)
    # colour
    base = f('albedo', 0.52)
    tone = math_('ADD', 1.0 - f('board_var', 0.26) / 2, math_('MULTIPLY', brand, f('board_var', 0.26)))
    tone = math_('MULTIPLY', tone, math_('ADD', 1.0 - f('mottle', 0.34) / 2, math_('MULTIPLY', mot.outputs['Fac'], f('mottle', 0.34))))
    GC = f('grain_c', 0.16)
    tone = math_('MULTIPLY', tone, math_('ADD', 1.0 - GC / 2, math_('MULTIPLY', grain.outputs['Fac'], GC)))
    tone = math_('MULTIPLY', tone, math_('ADD', 1.0 - GC / 2, math_('MULTIPLY', fig.outputs['Fac'], GC)))
    tone = math_('MULTIPLY', tone, math_('SUBTRACT', 1.0, math_('MULTIPLY', seam, f('joint_dark', 0.72))))
    tone = math_('MULTIPLY', tone, math_('SUBTRACT', 1.0, math_('MULTIPLY', pore, f('pore_dark', 0.5))))
    tone = math_('MULTIPLY', tone, math_('SUBTRACT', 1.0, math_('MULTIPLY', holeb, 0.85)))
    g = math_('MULTIPLY', tone, base, clamp=True)
    col = N_('ShaderNodeCombineColor'); Lk(g, col.inputs[0]); Lk(g, col.inputs[1]); Lk(math_('MULTIPLY', g, 1.025), col.inputs[2])   # faintly cool, never warm
    Lk(col.outputs[0], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.88; bsdf.inputs['Metallic'].default_value = 0.0
    try: bsdf.inputs['Specular IOR Level'].default_value = 0.25
    except Exception: pass
    # relief
    h = math_('ADD', math_('MULTIPLY', grain.outputs['Fac'], f('grain_h', 0.6)), math_('MULTIPLY', fig.outputs['Fac'], 0.5))
    h = math_('ADD', h, math_('MULTIPLY', brand, f('step_h', 0.9)))                # boards sit slightly proud of one another
    h = math_('SUBTRACT', h, math_('MULTIPLY', joint, f('joint_h', 1.2)))
    h = math_('SUBTRACT', h, math_('MULTIPLY', pore, f('pore_h', 1.0)))
    h = math_('SUBTRACT', h, math_('MULTIPLY', hole, 6.0))
    h = math_('ADD', h, math_('MULTIPLY', fine.outputs['Fac'], 0.25))
    h = math_('ADD', h, math_('MULTIPLY', mot.outputs['Fac'], 0.6))
    bump = N_('ShaderNodeBump'); bump.inputs['Strength'].default_value = f('bump', 0.9); bump.inputs['Distance'].default_value = f('bump_d', 0.006)
    Lk(h, bump.inputs['Height']); Lk(bump.outputs[0], bsdf.inputs['Normal'])
    return m
conc = concrete()

def paint(name, hexc, flat):
    """The one colour. To the camera it is flat ink (`flat`) or lit paint; to every other ray it is plain grey,
    so it never tints the concrete around it."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    grey = nt.nodes.new('ShaderNodeBsdfDiffuse'); grey.inputs['Color'].default_value = (0.5, 0.5, 0.5, 1)
    if flat:
        seen = nt.nodes.new('ShaderNodeEmission'); seen.inputs['Color'].default_value = lin(hexc)
    else:
        seen = nt.nodes.new('ShaderNodeBsdfDiffuse'); seen.inputs['Color'].default_value = lin(hexc)
    lp = nt.nodes.new('ShaderNodeLightPath'); mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(lp.outputs['Is Camera Ray'], mix.inputs[0]); nt.links.new(grey.outputs[0], mix.inputs[1]); nt.links.new(seen.outputs[0], mix.inputs[2])
    out = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(mix.outputs[0], out.inputs[0])
    return m

for o in (upper, lower):
    o.data.materials.append(conc)
    for e in o.data.edges: e.use_edge_sharp = True
    bw = o.data.attributes.new('bevel_weight_edge', 'FLOAT', 'EDGE')
    for d in bw.data: d.value = 1.0
    bv = o.modifiers.new('bevel', 'BEVEL'); bv.width = f('bevel', 0.022); bv.segments = int(f('bevel_seg', 1)); bv.limit_method = 'WEIGHT'

# ---- the Wake mark, cut into one facet. It is laid out as the camera sees it and sunk along the view axis,
#      with the floor of the cut parallel to the facet, so it reads undistorted head-on.
CUT = s('cut', 'none')                       # none | ul | ur | bl | br | cl | cr | up (across the upper ridge) | belt (across the belt ridge)
FACETS = {'ul': (upper, (T, L, N)), 'ur': (upper, (T, N, R)), 'bl': (upper, (B, N, L)), 'br': (upper, (B, R, N)),
          'cl': (lower, (TIP, N2, L2)), 'cr': (lower, (TIP, R2, N2))}
PARTS = {'up': [('ul', -1), ('ur', 1)], 'belt': [('bl', -1), ('br', 1)], 'chev': [('cl', -1), ('cr', 1)]}.get(CUT, [(CUT, 0)])
cutters = []
def clip(poly, side):
    """Keep the part of a polygon on one side of the ridge (x = 0)."""
    if side == 0: return poly
    out = []
    for i in range(len(poly)):
        p, q = poly[i], poly[(i + 1) % len(poly)]
        pin, qin = p[0] * side >= 0, q[0] * side >= 0
        if pin: out.append(p)
        if pin != qin:
            t = p[0] / (p[0] - q[0]); out.append((0.0, p[1] + t * (q[1] - p[1])))
    return out
if CUT != 'none':
    fill = s('cut_fill', 'raw')              # raw (bare concrete) | paint (lit paint) | cyan (flat ink)
    ink = None if fill == 'raw' else paint('ink', s('ink', '#00FFFF'), fill == 'cyan')
    W = f('cut_w', 0.42); sc_ = W / MW; depth = f('cut_depth', 0.035)
    for key, side in PARTS:
        obj, tri = FACETS[key]
        a, b_, c = (Vector(p) for p in tri); n = (b_ - a).cross(c - a).normalized()
        if n.y > 0: n = -n
        cen = (a + b_ + c) / 3
        cx = (0.0 if side else cen.x) + f('cut_x', 0.0)
        cz = (f('cut_zabs', 0.0) if side else cen.z + f('cut_z', 0.0))
        yplane = lambda x, zz, off: a.y - (n.x * (x - a.x) + n.z * (zz - a.z) + off) / n.y      # y on the facet plane moved `off` inward
        verts, faces, mats = [], [], []
        for poly in wake_polys():
            pts = clip([(cx + (px - MW / 2) * sc_, cz - (py - MH / 2) * sc_) for px, py in poly], side)
            pts = [p for i, p in enumerate(pts) if (Vector(p) - Vector(pts[i - 1])).length > 1e-6]
            k = len(pts); base = len(verts)
            if k < 3: continue
            if side: pts = [(x - side * 1e-4 if abs(x) < 1e-9 else x, zz) for x, zz in pts]   # the two halves overlap by a hair on the ridge
            verts += [(x, yplane(x, zz, depth), zz) for x, zz in pts]           # floor, parallel to the facet
            verts += [(x, yplane(x, zz, 0) - 0.4, zz) for x, zz in pts]         # well in front of the surface
            faces.append(tuple(range(base, base + k))); mats.append(1)
            faces.append(tuple(range(base + k, base + 2 * k))[::-1]); mats.append(0)
            for i in range(k):
                j = (i + 1) % k
                faces.append((base + i, base + j, base + k + j, base + k + i)); mats.append(0)
        cutter = mesh_obj('wake_cut_' + key, verts, faces); cutters.append(cutter)
        cutter.data.materials.append(conc); cutter.data.materials.append(ink or conc)
        for p, mi in zip(cutter.data.polygons, mats): p.material_index = mi
        bpy.context.view_layer.objects.active = cutter; cutter.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
        cutter.select_set(False); cutter.hide_render = True; cutter.display_type = 'WIRE'
        bo = obj.modifiers.new('cut_' + key, 'BOOLEAN'); bo.operation = 'DIFFERENCE'; bo.object = cutter; bo.solver = 'EXACT'
        try: bo.material_mode = 'TRANSFER'
        except Exception as e: print('material_mode', e)

# ---- a painted reveal: the faces inside the shadow gap carry the one colour (seen when the camera looks slightly down)
if s('reveal', 'cyan') != 'none':
    flat = s('reveal', 'cyan') == 'cyan'
    c = lin(s('ink', '#00FFFF')); k = f('reveal_r', 0.72) ** 2.2
    lower.data.materials.append(paint('reveal_l', s('ink', '#00FFFF'), flat))
    mr = paint('reveal_r', s('ink', '#00FFFF'), flat); lower.data.materials.append(mr)
    for n_ in mr.node_tree.nodes:
        if n_.type == 'EMISSION': n_.inputs['Color'].default_value = (c[0] * k, c[1] * k, c[2] * k, 1)
    for p in lower.data.polygons:
        if p.normal.z > 0.5: p.material_index = len(lower.data.materials) - (2 if p.normal.x > 0 else 1)

# ---- the joint. Instead of a void, the two pieces can sit on a recessed core that carries the one colour:
#      it is bounded by concrete above and below, so it reads the same on a white page and a black one.
NECK = s('neck', 'none')                     # none | cyan (flat ink, two values) | paint (lit paint) | dark
necks = []
if NECK != 'none':
    k = f('neck_s', 0.80)
    sx = lambda p, dz=0.0: (p[0] * k, p[1] * k, p[2] + dz)
    ring_u = [sx(L, 0.05), sx(N, 0.05), sx(R, 0.05), sx(F, 0.05)]
    ring_l = [sx(L2, -0.05), sx(N2, -0.05), sx(R2, -0.05), sx(F2, -0.05)]
    nf = [(0, 1, 2, 3), (7, 6, 5, 4)] + [(i, 4 + i, 4 + (i + 1) % 4, (i + 1) % 4) for i in range(4)]
    neck = mesh_obj('neck', ring_u + ring_l, nf); necks.append(neck)
    bpy.context.view_layer.objects.active = neck; neck.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    neck.select_set(False)
    if NECK == 'dark':
        dm = bpy.data.materials.new('dark'); dm.use_nodes = True
        dm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.006, 0.006, 0.007, 1); dm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 1.0
        neck.data.materials.append(dm)
    else:
        flat = NECK == 'cyan'; c = lin(s('ink', '#00FFFF')); kk = f('reveal_r', 0.72) ** 2.2
        neck.data.materials.append(paint('neck_l', s('ink', '#00FFFF'), flat))
        mr = paint('neck_r', s('ink', '#00FFFF'), flat); neck.data.materials.append(mr)
        if flat:
            for n_ in mr.node_tree.nodes:
                if n_.type == 'EMISSION': n_.inputs['Color'].default_value = (c[0] * kk, c[1] * kk, c[2] * kk, 1)
        for p in neck.data.polygons: p.material_index = 1 if p.normal.x > 0.05 else 0

# ---- light: one hard sun high on the left, a low soft bounce so the underside keeps its shape
def sun(name, to_light, strength, angle_deg):
    d = bpy.data.lights.new(name, 'SUN'); d.energy = strength; d.angle = math.radians(angle_deg)
    o = bpy.data.objects.new(name, d); sc.collection.objects.link(o)
    o.rotation_euler = Vector(to_light).normalized().to_track_quat('Z', 'Y').to_euler(); return o
# Three steps of value, as in the flat logo: lit faces, shaded faces, and a dark underside.
#   key   high on the left: the upper left face, and raking light across the upper right
#   side  level, from slightly behind on each side: reaches the upper faces and the lower piece but not the belt
#   low   weak, from below in front: keeps the belt just off black
KEY = (f('key_x', -0.50), f('key_y', -0.45), f('key_z', 0.74))
SIDE = (-1.0, f('side_y', 0.6), f('side_z', 0.0)); LOW = (-0.95, -0.10, -0.30)
mir = lambda v: (-v[0], v[1], v[2])
sun('key', KEY, f('key', 2.16), f('key_angle', 1.2))
sun('side_l', SIDE, f('side_l', 2.74), 6); sun('side_r', mir(SIDE), f('side_r', 0.81), 6)
for o_ in (sun('low_l', LOW, f('low_l', 0.64), 20), sun('low_r', mir(LOW), f('low_r', 0.52), 20)):
    o_.data.use_shadow = False                 # the underside is one flat value, not a vignette
wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True
wv = f('world', 0.0); wd.node_tree.nodes['Background'].inputs['Color'].default_value = (wv, wv, wv * 1.08, 1)
# ---- camera: straight on by default; `yaw`/`pitch` turn the stone, `persp` gives a lens
yaw, pitch = math.radians(f('yaw', 0)), math.radians(f('pitch', 0))
root = bpy.data.objects.new('root', None); sc.collection.objects.link(root)
for o in [upper, lower] + cutters + necks: o.parent = root
root.rotation_euler = (pitch, 0, yaw)
cam = bpy.data.cameras.new('cam')
if f('persp', 0) > 0:
    cam.type = 'PERSP'; cam.lens = f('persp', 0); dist = FRAME * cam.lens / 36.0
else:
    cam.type = 'ORTHO'; cam.ortho_scale = FRAME; dist = 30
co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co
target = Vector((0, 0, CAM_Z)); el = math.radians(f('cam_el', 6))
co.location = target + Vector((0, -math.cos(el), math.sin(el))) * dist
co.rotation_euler = (target - co.location).to_track_quat('-Z', 'Y').to_euler()
bpy.ops.render.render(write_still=True)

from PIL import Image
im = Image.open(OUT).convert('RGBA'); px = im.load()
for nm, tri in (('ul', (T, L, N)), ('ur', (T, N, R)), ('bl', (B, N, L)), ('br', (B, R, N)), ('cl', (TIP, N2, L2)), ('cr', (TIP, R2, N2))):
    c3 = sum((Vector(p) for p in tri), Vector()) / 3
    sx = int((c3.x / FRAME + 0.5) * SIZE); sy = int((0.5 - (c3.y * math.sin(el) + c3.z * math.cos(el) - CAM_Z * math.cos(el)) / FRAME) * SIZE)
    v = [px[sx + i, sy + j][0] for i in range(-6, 7) for j in range(-6, 7)]
    print(nm, 'sRGB %.2f' % (sum(v) / len(v) / 255))
