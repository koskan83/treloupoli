"""Builds the characters (the first six here, the other hospital ones in patients.py, the cured in well.py, the fun park in visitors.py) from the CC0 KayKit Adventurers heads + skeleton.

blender -b --factory-startup --python art/blender/characters.py -- build [name ...]
blender -b --factory-startup --python art/blender/characters.py -- shot lineup|park|sheet|close|head|turn|game|morphs [name ...]

Blender space: Z up, front = -Y, character left = +X.
All colour is vertex colour (no textures); ambient occlusion is baked into it.
"""
import bpy, bmesh, sys, os, math, json, struct
import numpy as np
from mathutils import Vector, Quaternion, Matrix
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
VENDOR = os.path.join(ROOT, 'art/vendor/kaykit-adventurers')
OUT = os.path.join(ROOT, 'public/models/characters')
TMP = os.path.join(ROOT, '.tmp/chars')
NAMES = ['doctor', 'nurse', 'receptionist', 'patient_balloon', 'patient_spaghetti', 'patient_rainbow',
         'patient_ice', 'patient_robot', 'patient_flower', 'patient_bunny', 'patient_spots', 'patient_nose', 'patient_magnet', 'patient_cloud', 'patient_jam', 'handyman', 'vip',
         'well_balloon', 'well_spaghetti', 'well_rainbow', 'well_ice', 'well_robot', 'well_spots', 'well_jam']
CLIPS = ['Idle', 'Walking_A', 'Sit_Chair_Idle', 'Interact', 'Use_Item', 'Cheer', 'Hit_A']
PI = math.pi

# ------------------------------------------------------------------ colour
def lin(h):
    c = np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)

P = {k: lin(v) for k, v in dict(
    cream='FFF4E0', peach='FFD9B8', sand='E8C9A0', wood='C98F5B', wood_dark='9A6440', mint='BFEBDD', aqua='7FD6CF',
    teal='2FA7A0', teal_dark='1F6F78', sky='BDE3FA', blue='5AA9E6', navy='34507A', white='FBFBF7', grey_light='DCE3EA',
    grey='A9B5C2', grey_dark='5D6B7C', pink='FFB3C1', coral='FF7F6B', red='E5484D', orange='FF9F45', yellow='FFD25E',
    green='7CC96B', green_dark='3F8F5B', lilac='C9B6F2', purple='8566C9',
    # skin / hair / face, in the family of the KayKit gradients
    skin='FBCDAA', skin_tan='E3A67C', skin_pink='FFC9B4', hair_grey='B9BABF', hair_brown='A85A3C', hair_blond='F2C368',
    ink='2B2836', mouth='8C3440', tongue='FF7F6B', blush='FF9C8C').items()}

def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

# ------------------------------------------------------------------ part container
class Part:
    """Vertices, faces, per-vertex colour, weights and optional morph positions."""
    def __init__(s, V, F, col, mat='vinyl', w=None, morph=None):
        s.V = np.asarray(V, float); s.F = [tuple(f) for f in F]; s.mat = mat
        s.C = np.broadcast_to(np.asarray(col, float), (len(s.V), 3)).copy()
        s.W = w; s.morph = {k: np.asarray(v, float) for k, v in (morph or {}).items()}; s.ao = 1.
    def weight(s, fn): s.W = [fn(*v) for v in s.V]; return s
    def bone(s, b): s.W = [{b: 1.}] * len(s.V); return s
    def grad(s, z0, z1, dark, axis=2):
        """multiply towards `dark` at z0, 1 at z1"""
        t = smooth(z0, z1, s.V[:, axis])[:, None]; s.C *= np.asarray(dark) * (1 - t) + t; return s
    def mirror(s):
        V = s.V * [-1, 1, 1]
        W = [{(k[:-2] + ('.r' if k.endswith('.l') else '.l') if k[-2:] in ('.l', '.r') else k): x for k, x in w.items()} for w in s.W] if s.W else None
        return Part(V, [f[::-1] for f in s.F], s.C, s.mat, W, {k: v * [-1, 1, 1] for k, v in s.morph.items()})

def sew(rings, closed_u=True, cap0=True, cap1=True, loop=False, flip=False):
    """rings: list of (n,3) arrays -> V, F"""
    n = len(rings[0]); V = np.concatenate(rings); F = []; m = len(rings)
    for i in range(m if loop else m - 1):
        a, b = i * n, ((i + 1) % m) * n
        for j in range(n if closed_u else n - 1):
            k = (j + 1) % n; F.append((a + j, a + k, b + k, b + j))
    if not loop:
        for on, r, rev in ((cap0, 0, True), (cap1, m - 1, False)):
            if on:
                c = len(V); V = np.vstack([V, rings[r].mean(0)])
                for j in range(n):
                    k = (j + 1) % n; q = (r * n + j, r * n + k, c); F.append(q[::-1] if rev else q)
    if flip: F = [f[::-1] for f in F]
    return V, F

def spline(keys, xs):
    """monotone-ish cubic through rows (x, a, b, ...)"""
    K = np.asarray(keys, float); x = K[:, 0]; Y = K[:, 1:]; d = np.diff(Y, axis=0) / np.diff(x)[:, None]
    m = np.vstack([d[:1], np.where(d[:-1] * d[1:] > 0, 2 * d[:-1] * d[1:] / (d[:-1] + d[1:] + 1e-12), 0), d[-1:]])
    xs = np.atleast_1d(np.clip(xs, x[0], x[-1])); i = np.clip(np.searchsorted(x, xs) - 1, 0, len(x) - 2); h = x[i + 1] - x[i]
    t = ((xs - x[i]) / h)[:, None]; h = h[:, None]
    return Y[i] * (1 + 2 * t) * (1 - t) ** 2 + m[i] * h * t * (1 - t) ** 2 + Y[i + 1] * t * t * (3 - 2 * t) + m[i + 1] * h * t * t * (t - 1)

def tube(path, r, n=8, loop=False, col=(1, 1, 1), flat=1., up=None, mat='vinyl', cap=True):
    p = np.asarray(path, float); m = len(p); r = np.broadcast_to(r, (m,)).astype(float)
    if cap and not loop:   # hemispherical ends
        t0 = p[0] - p[1]; t0 /= np.linalg.norm(t0); t1 = p[-1] - p[-2]; t1 /= np.linalg.norm(t1)
        p = np.vstack([p[0] + t0 * r[0] * .85, p[0] + t0 * r[0] * .5, p, p[-1] + t1 * r[-1] * .5, p[-1] + t1 * r[-1] * .85])
        r = np.concatenate([[r[0] * .45, r[0] * .85], r, [r[-1] * .85, r[-1] * .45]]); m = len(p)
    T = np.roll(p, -1, 0) - np.roll(p, 1, 0)
    if not loop: T[0] = p[1] - p[0]; T[-1] = p[-1] - p[-2]
    T /= np.linalg.norm(T, axis=1)[:, None]
    u = np.array(up if up is not None else ([0, 0, 1] if abs(T[0][2]) < .9 else [0, 1, 0]), float); R = []
    a = np.arange(n) / n * 2 * PI
    for i in range(m):
        if up is not None: u = np.array(up, float)
        u = u - T[i] * u.dot(T[i]); u /= np.linalg.norm(u); v = np.cross(T[i], u)
        R.append(p[i] + r[i] * (np.outer(np.cos(a), u) * flat + np.outer(np.sin(a), v)))
    V, F = sew(R, loop=loop); return Part(V, F, col, mat)

def ball(c, r, col, n=14, m=9, e=1., mat='vinyl', rot=None):
    r = np.broadcast_to(r, (3,)); R = []; a = np.arange(n) / n * 2 * PI
    for t in np.linspace(.12, PI - .12, m):
        s = np.sin(t) ** e; R.append(np.stack([np.cos(a) * s, np.sin(a) * s, np.full(n, -np.cos(t))], 1) * r)
    V, F = sew(R)
    if rot is not None: V = V @ np.array(rot.to_matrix()).T
    return Part(V + np.asarray(c), F, col, mat)

def lathe_x(rows, n=18, col=(1, 1, 1), y=0., z=1.107, sq=1.):
    """rows of (x, r): sleeve along +X"""
    a = np.arange(n) / n * 2 * PI
    R = [np.stack([np.full(n, x), y + np.cos(a) * r * sq, z + np.sin(a) * r], 1) for x, r in rows]
    V, F = sew(R); return Part(V, F, col)

def merge(parts):
    V = []; F = []; C = []; W = []; o = 0
    for p in parts:
        V.append(p.V); C.append(p.C); F += [tuple(i + o for i in f) for f in p.F]; W += p.W or [{}] * len(p.V); o += len(p.V)
    return Part(np.concatenate(V), F, np.concatenate(C), parts[0].mat, W)

def fuse(parts, voxel=.014, it=6, tris=420, col=(1, 1, 1)):
    """voxel-fuse overlapping blobs into one soft vinyl form"""
    q = merge(parts); me = bpy.data.meshes.new('f'); me.from_pydata(q.V.tolist(), [], q.F); o = bpy.data.objects.new('f', me)
    bpy.context.scene.collection.objects.link(o)
    m = o.modifiers.new('r', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = voxel
    m = o.modifiers.new('s', 'SMOOTH'); m.iterations = it; m.factor = .5
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = .5
    dg = bpy.context.evaluated_depsgraph_get(); n = len(o.evaluated_get(dg).data.loop_triangles) or 1
    ev = o.evaluated_get(dg).data; ev.calc_loop_triangles(); m.ratio = min(1, .5 * tris / max(1, len(ev.loop_triangles)))
    dg = bpy.context.evaluated_depsgraph_get(); ev = o.evaluated_get(dg).data
    r = Part([tuple(v.co) for v in ev.vertices], [tuple(p.vertices) for p in ev.polygons], col)
    bpy.data.objects.remove(o); return r

# ------------------------------------------------------------------ weights
def w2(a, b, t): return {k: float(v) for k, v in ((a, 1 - t), (b, t)) if v > 1e-3}

def w_arm(x, y, z):
    s = '.l' if x > 0 else '.r'; x = abs(x)
    if x < .6: return w2('upperarm' + s, 'lowerarm' + s, smooth(.385, .525, x))
    if x < .75: return w2('lowerarm' + s, 'wrist' + s, smooth(.685, .745, x))
    return w2('wrist' + s, 'hand' + s, smooth(.76, .81, x))

def w_torso(x, y, z):
    if z < .78: return w2('hips', 'spine', smooth(.5, .72, z))
    return w2('spine', 'chest', smooth(.86, 1.06, z))

def w_skirt(amt=.42, back=.22, top=.56, bot=.3):
    def f(x, y, z):
        w = w_torso(x, y, z); a = float(smooth(top, bot, z)) if z < top else 0.
        a *= back + (amt - back) * float(smooth(.12, -.15, y))
        if a < .004: return w
        l = float(smooth(-.16, .16, x)); r = {k: v * (1 - a) for k, v in w.items()}
        r['upperleg.l'] = a * l; r['upperleg.r'] = a * (1 - l); return r
    return f

def w_leg(x, y, z):
    s = '.l' if x > 0 else '.r'; return w2('lowerleg' + s, 'upperleg' + s, smooth(.23, .355, z))

def w_foot(x, y, z):
    s = '.l' if x > 0 else '.r'
    if z > .1: return w2('foot' + s, 'lowerleg' + s, smooth(.1, .17, z))
    return w2('foot' + s, 'toes' + s, smooth(-.07, -.14, y) if y < -.07 else 0.)

# ------------------------------------------------------------------ torso surface
class Surf:
    """Body of revolution-ish surface: keys (z, rx, ry, yc)."""
    def __init__(s, keys, n=2.25): s.k = keys; s.n = n
    def at(s, th, z, off=0.):
        th = np.asarray(th, float); rx, ry, yc = spline(s.k, np.atleast_1d(z)).T
        c, q = np.cos(th), np.sin(th); e = 2 / s.n
        k = (np.abs(c) ** s.n + np.abs(q) ** s.n) ** (-1 / s.n)
        off = np.asarray(off, float)
        return np.stack([(rx + off) * k * q, yc - (ry + off) * k * c, np.broadcast_to(z, np.shape(k * rx * q))], -1)
    def ring(s, z, off=0., n=36): return s.at(np.arange(n) / n * 2 * PI, z, off)
    def loft(s, rows, col, n=36, cap0=True, cap1=True):
        """rows: (z, off)"""
        V, F = sew([s.ring(z, o, n) for z, o in rows], cap0=cap0, cap1=cap1); return Part(V, F, col)
    def patch(s, th0, z0, a, b, col, h=.02, off=0., pw=2., n=16, lo=False, rot=0., fn=None, mat='vinyl'):
        """raised rounded patch (pocket, dot, button). fn(angle)->radius multiplier for free outlines"""
        t = np.arange(n) / n * 2 * PI; sg = lambda q, e: np.sign(q) * np.abs(q) ** e
        ux, uy = sg(np.cos(t), 2 / pw), sg(np.sin(t), 2 / pw)
        if fn is not None: ux, uy = np.array([fn(q) for q in t]).T
        R = []; rad = float(spline(s.k, z0)[0][0] + spline(s.k, z0)[0][1]) / 2
        for k, hh in (((1., -.01), (1., .4 * h), (.86, h)) if lo else ((1., -.012), (1., .35 * h), (.95, .8 * h), (.85, h), (.45, h * 1.04))):
            X, Y = ux * a * k, uy * b * k; X, Y = X * math.cos(rot) - Y * math.sin(rot), X * math.sin(rot) + Y * math.cos(rot)
            R.append(np.array([s.at(th0 + x / rad, z0 + y, off + hh)[0] for x, y in zip(X, Y)]))
        V, F = sew(R, cap0=False); return Part(V, F, col, mat)

def heart(t):
    return np.array([16 * math.sin(t) ** 3, 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t) + 2.5]) / 16 * [-1, 1]

# ------------------------------------------------------------------ KayKit import
def import_rig(src):
    s = bpy.context.scene; s.render.fps = 30; s.render.fps_base = 1
    bpy.ops.import_scene.gltf(filepath=os.path.join(VENDOR, src + '.glb'))
    rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    return rig, next(o for o in bpy.data.objects if o.name.endswith('_Head'))

def head_parts(o, skin, hair, skin_mat='vinyl', hair_mat='vinyl', edit=None, level=1, keep_z=None):
    """KayKit head: drop eyes, brows, earring; weld, re-quad, subdivide; split to skin / hair parts."""
    bm = bmesh.new(); bm.from_mesh(o.data); bm.transform(o.matrix_world)
    uvl = bm.loops.layers.uv.active; lay = bm.faces.layers.int.new('hair')
    for f in bm.faces:
        u = sum((l[uvl].uv.x for l in f.loops)) / len(f.loops); f[lay] = 1 if u > .118 else 0; f.select = False
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-4)
    seen = set(); kill = []
    for v in bm.verts:
        if v in seen: continue
        st = [v]; isl = []; seen.add(v)
        while st:
            q = st.pop(); isl.append(q)
            for e in q.link_edges:
                w = e.other_vert(q)
                if w not in seen: seen.add(w); st.append(w)
        lo = [min(q.co[k] for q in isl) for k in range(3)]; hi = [max(q.co[k] for q in isl) for k in range(3)]
        cx = abs(lo[0] + hi[0]) / 2; dx = hi[0] - lo[0]
        eye_brow = dx < .3 and hi[1] < -.24 and cx > .1
        ring = dx < .1 and hi[2] < 1.47 and cx > .4
        if eye_brow or ring: kill += isl
        elif dx < .3 and hi[1] < -.24 and cx < .03:   # nose: shorter and rounder
            for q in isl:
                if q.co.y < -.40: q.co.y = -.40 + (q.co.y + .40) * .72
                q.co.z = 1.525 + (q.co.z - 1.525) * .86
            for _ in range(2): bmesh.ops.smooth_vert(bm, verts=isl, factor=.45, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bmesh.ops.delete(bm, geom=list(set(kill)), context='VERTS')
    if edit: edit(bm, lay)
    bmesh.ops.join_triangles(bm, faces=bm.faces, angle_face_threshold=.7, angle_shape_threshold=.9, cmp_seam=False, cmp_sharp=False, cmp_uvs=False)
    cr = bm.edges.layers.float.get('crease_edge') or bm.edges.layers.float.new('crease_edge')
    for e in bm.edges:
        if len(e.link_faces) == 2:
            a = e.calc_face_angle(0); b = e.link_faces[0][lay] != e.link_faces[1][lay]
            e[cr] = .75 if b and a > .3 else (.45 if a > .9 else 0)
    me = bpy.data.meshes.new('h'); bm.to_mesh(me); bm.free(); t = bpy.data.objects.new('h', me); bpy.context.scene.collection.objects.link(t)
    m = t.modifiers.new('s', 'SUBSURF'); m.levels = level; ev = t.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    V = np.array([v.co[:] for v in ev.vertices]); at = ev.attributes['hair'].data
    res = []
    for h, c, mt in ((0, skin, skin_mat), (1, hair, hair_mat)):
        fs = [tuple(p.vertices) for p in ev.polygons if at[p.index].value == h]
        if not fs: continue
        ids = sorted({i for f in fs for i in f}); mp = {k: i for i, k in enumerate(ids)}
        res.append(Part(V[ids], [tuple(mp[i] for i in f) for f in fs], c, mt).bone('head'))
    bpy.data.objects.remove(t); return res

def bvh_of(parts):
    q = merge(parts); return BVHTree.FromPolygons([tuple(v) for v in q.V], q.F)

# ------------------------------------------------------------------ face (decals that hug the head)
class Face:
    def __init__(s, bvh): s.b = bvh
    def y(s, x, z):
        h = s.b.ray_cast(Vector((x, -3, z)), Vector((0, 1, 0)))
        return h[1] if h[0] is not None else None, h[0].y if h[0] is not None else -.3
    def proj(s, XZ, H):
        out = []
        for (x, z), h in zip(XZ, H):
            n, y = s.y(x, z); out.append((x, y - h, z))
        return np.array(out)
    def dome(s, shapes, col, h=.03, mat='vinyl', n=20, cols=None, lift=None):
        """shapes: {'': outline fn(k)->(n,2) ; morphname: ...}  k = 0..1 radial"""
        ks = [(1., -.012), (1., .25), (.93, .6), (.75, .88), (.4, 1.)]
        def pos(fn, hh): return np.concatenate([s.proj(fn(k), np.full(n, hh * q if q > 0 else q)) for k, q in ks] + [s.proj(fn(0.)[:1], [hh * 1.03])])
        hs = lift or {}
        base = pos(shapes[''], hs.get('', h)); F = []; m = len(ks)
        for i in range(m - 1):
            for j in range(n):
                k = (j + 1) % n; F.append((i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j))
        F += [((m - 1) * n + j, (m - 1) * n + (j + 1) % n, m * n) for j in range(n)]
        return Part(base, F, col, mat, None, {k: pos(f, hs.get(k, h)) for k, f in shapes.items() if k}).bone('head')
    @staticmethod
    def oval(cx, cz, a, b, bend=0., tilt=0., n=20, pw=2.):
        t = np.arange(n) / n * 2 * PI
        def f(k):
            c, q = np.cos(t), np.sin(t); X = np.sign(c) * np.abs(c) ** (2 / pw) * a * k; Z = np.sign(q) * np.abs(q) ** (2 / pw) * b * k
            Z = Z + bend * (1 - (X / max(a, 1e-6)) ** 2) + tilt * X
            return np.stack([cx + X, cz + Z], 1)
        return f
    @staticmethod
    def lips(cz, w, up, lo, corner, n=20, cx=0.):
        """mouth between an upper and a lower parabola; corner = height of the corners"""
        t = np.arange(n) / n * 2 * PI
        def f(k):
            X = np.cos(t) * k
            Z = corner * X * X + (up + lo) / 2 * (1 - X * X) + np.sin(t) * k * (up - lo) / 2
            return np.stack([cx + X * w, cz + Z], 1)
        return f

def face_set(fc, eye_x=.198, eye_z=1.6, ea=.062, eb=.088, brow=None, brow_z=1.79, brow_w=.092, brow_h=.022, mouth=None, blush=None, brow_bend=.028, brow_tilt=-.06):
    ps = []; O = fc.oval
    for sx in (1, -1):
        cx = sx * eye_x
        ps.append(fc.dome({'': O(cx, eye_z, ea, eb), 'blink': O(cx, eye_z - .012, ea * 1.12, .013, .034), 'happy': O(cx, eye_z + .004, ea * 1.03, eb * .98),
                           'sad': O(cx, eye_z - .008, ea * .97, eb * .92)}, P['ink'], .026, 'gloss', lift={'': .026, 'blink': .02, 'happy': .026, 'sad': .026}))
        # catch-lights, both on the same side as the key light
        for dx, dz, r in ((-.02, .034, .0225), (.022, -.036, .011)):
            hx, hz = cx + dx, eye_z + dz
            ps.append(fc.dome({'': O(hx, hz, r, r * 1.1, n=10), 'blink': O(cx, eye_z - .01, .001, .001, n=10), 'happy': O(hx, hz + .002, r * 1.15, r * 1.25, n=10), 'sad': O(hx, hz - .008, r, r, n=10)},
                              np.ones(3), .034, 'gloss', n=10, lift={'': .034, 'blink': -.03, 'happy': .034, 'sad': .033}))
        if brow is not None:
            T = sx * brow_tilt; b = lambda dz, tl, bd: O(cx * 1.03, brow_z + dz, brow_w, brow_h, bd, sx * tl, pw=2.6)
            ps.append(fc.dome({'': b(0, brow_tilt, brow_bend), 'blink': b(-.012, brow_tilt, brow_bend), 'happy': b(.032, brow_tilt, brow_bend * 1.5), 'sad': b(.012, -.42, .004)}, brow, .034))
        if blush is not None:
            ps.append(fc.dome({'': O(sx * .315, 1.455, .062, .04, n=14), 'happy': O(sx * .315, 1.475, .07, .046, n=14), 'sad': O(sx * .315, 1.45, .056, .034, n=14), 'blink': O(sx * .315, 1.455, .062, .04, n=14)}, blush, .006, n=14))
    if mouth:
        p = fc.dome({k: fc.lips(*v) for k, v in mouth.items()}, P['mouth'], .012, lift={'': .012})
        # tongue: lower inner rings
        n = 20; t = np.sin(np.arange(n) / n * 2 * PI)
        for ring in (3, 4): p.C[ring * n:(ring + 1) * n][t < -.3] = P['tongue']
        ps.append(p)
    return ps

MOUTH = {'': (1.372, .088, -.022, -.05, .02), 'blink': (1.372, .088, -.022, -.05, .02), 'happy': (1.392, .118, -.01, -.122, .012), 'sad': (1.352, .066, .024, .002, -.022)}

# ------------------------------------------------------------------ shared body bits
_hand = None
def hand(col, mat='vinyl', r=1.):
    """chunky four-digit toy hand, left"""
    global _hand
    if _hand is None:
        q = lambda a, b, r: tube(np.linspace(a, b, 4), r, 10)
        parts = [ball((.845, 0, 1.105), (.082, .084, .062), (1, 1, 1), 16, 10)]
        for y, l in ((-.05, .925), (0, .94), (.048, .92)): parts.append(q((.86, y * .9, 1.105), (l - .02, y * 1.08, 1.092), .036))
        parts.append(q((.80, -.06, 1.108), (.85, -.112, 1.112), .033)); parts.append(q((.70, 0, 1.107), (.80, 0, 1.107), .05))
        _hand = fuse(parts, .0125, 5, 560)
    h = Part(_hand.V, _hand.F, col, mat); return h.weight(w_arm)

def forearm(col, x0=.42, mat='vinyl', r=.062):
    p = lathe_x([(x, r * k) for x, k in ((x0, 1.08), (.5, 1.08), (.56, 1.04), (.62, .98), (.68, .92), (.74, .88))], 14, col); p.mat = mat; return p.weight(w_arm)

def sleeve(col, end, r0=.128, r1=.122, trim=None, inner=None):
    """round shoulder at the joint pivot, soft rolled cuff"""
    a = np.linspace(.18, PI / 2, 5); rows = [(.212 - r0 * math.cos(t), r0 * math.sin(t)) for t in a]
    for x in np.linspace(.27, end - .02, max(4, int((end - .25) / .055))): rows.append((x, r0 + (r1 - r0) * (x - .212) / (end - .212)))
    rows += [(end - .006, r1), (end + .003, r1 * .955), (end - .002, r1 * .88), (end - .05, r1 * .8)]
    p = lathe_x(rows, 20, col).weight(w_arm); ps = [p]
    if trim is not None:
        t = np.arange(18) / 18 * 2 * PI
        c = tube(np.stack([np.full(18, end - .012), np.cos(t) * r1, 1.107 + np.sin(t) * r1], 1), .019, 6, True, trim, up=(1, 0, 0)); ps.append(c.weight(w_arm))
    return ps

def leg(col, r=.105, z0=.1, r1=None, mat='vinyl', cuff=None):
    r1 = r1 or r; a = np.arange(16) / 16 * 2 * PI; R = []
    rows = [(z0 + .05, r1 * .8), (z0 + .004, r1 * .86), (z0, r1 * .95), (z0 + .012, r1)] + [(z, r1 + (r - r1) * smooth(z0, .45, z)) for z in np.linspace(z0 + .05, .47, 6)] + [(.52, r * .9), (.555, r * .6)]
    for z, q in rows: R.append(np.stack([.171 + np.cos(a) * q, .004 + np.sin(a) * q, np.full(16, z)], 1))
    V, F = sew(R); p = Part(V, F, col, mat).weight(w_leg); ps = [p]
    if cuff is not None:
        c = tube(np.stack([.171 + np.cos(a) * r1, .004 + np.sin(a) * r1, np.full(16, z0 + .018)], 1), .018, 8, True, cuff, up=(0, 0, 1)); ps.append(c.weight(w_leg))
    return ps

def shoe(col, sole, slipper=False):
    """soft chunky shoe: superellipse sections stacked in z"""
    n = 20; t = np.arange(n) / n * 2 * PI
    def ring(z, w, y0, y1, e=2.5):
        c, s = np.cos(t), np.sin(t); X = np.sign(c) * np.abs(c) ** (2 / e) * w; Y = np.sign(s) * np.abs(s) ** (2 / e)
        fr = np.where(Y < 0, 1, .9); return np.stack([.171 + X * fr, (y0 + y1) / 2 + Y * (y1 - y0) / 2, np.full(n, z)], 1)
    ps = []
    V, F = sew([ring(.0, .098, -.25, .108), ring(.01, .112, -.268, .122), ring(.038, .115, -.272, .125), ring(.05, .108, -.264, .118)]); ps.append(Part(V, F, sole))
    if slipper:
        rows = [(.045, .104, -.258, .112), (.07, .107, -.262, .108), (.1, .1, -.25, .09), (.125, .084, -.22, .05), (.142, .055, -.18, -.0), (.15, .02, -.13, -.05)]
    else:
        rows = [(.045, .104, -.258, .114), (.075, .107, -.262, .114), (.105, .1, -.243, .112), (.13, .092, -.2, .108), (.15, .088, -.145, .105), (.172, .086, -.1, .102), (.186, .08, -.088, .094), (.186, .066, -.07, .078)]
    V, F = sew([ring(*r) for r in rows]); ps.append(Part(V, F, col))
    if slipper: ps.append(ball((.171, -.168, .17), (.04, .04, .034), P['white'], 9, 6))
    return [p.weight(w_foot) for p in ps]

def bothsides(ps): return ps + [p.mirror() for p in ps]

BODY = Surf([(.3, .285, .262, 0), (.42, .335, .315, 0), (.55, .362, .345, -.004), (.7, .358, .345, -.008), (.88, .318, .305, -.004), (1.03, .262, .245, .004), (1.14, .2, .185, .012), (1.22, .14, .135, .018), (1.27, .10, .1, .02)])
GOWN = Surf([(.29, .405, .38, 0), (.38, .393, .369, 0), (.5, .378, .358, -.002), (.66, .362, .345, -.006), (.86, .322, .306, -.004), (1.03, .264, .247, .004), (1.14, .204, .19, .012), (1.22, .145, .14, .018), (1.27, .10, .1, .02)])

def ring_tube(S, z, off, r, col, n=36): return tube(S.ring(z, off, n), r, 6, True, col, up=(0, 0, 1))

def bow(S, z, col, k=1.):
    c = S.at(PI, z, .02)[0]; ps = []
    for s in (1, -1): ps.append(ball(c + [s * .062 * k, .005, .008], (.06 * k, .024, .037 * k), col, 10, 6, rot=Quaternion((0, 1, 0), s * -.35)))
    ps.append(ball(c + [0, .012, 0], (.024, .024, .026), col, 8, 5))
    for s in (1, -1): ps.append(tube([c + [s * .012, .004, -.01], c + [s * .035, .012, -.06 * k], c + [s * .05, .006, -.1 * k]], .014, 6, col=col))
    return ps

def gown_body(S, col, trim, dots, z_hem=.305, sk=None, dot_r=.036, dotmat='vinyl', trim_mat='vinyl'):
    """hospital gown: soft bell, piping, dots, two bows on the back"""
    W = w_skirt() if sk is None else sk
    zs = np.linspace(z_hem + .04, 1.24, 17)
    g = S.loft([(z_hem + .1, -.09), (z_hem + .02, -.03), (z_hem + .002, -.018), (z_hem, 0)] + [(z, 0.) for z in zs] + [(1.265, -.03)], col, 34)
    ps = [g.grad(z_hem - .1, .75, np.array([.86, .9, .96]))]
    ps.append(ring_tube(S, z_hem + .014, .004, .02, trim, 34))
    # neckline piping, dips at the front
    th = np.arange(32) / 32 * 2 * PI; z = 1.175 - .055 * np.clip(np.cos(th), 0, 1) ** 2
    ps.append(tube(np.array([S.at(t, q, .004)[0] for t, q in zip(th, z)]), .02, 8, True, trim, up=(0, 0, 1)))
    for (t, q, c, *k) in dots:
        ps.append(S.patch(t, q, dot_r * (k[0] if k else 1), dot_r * (k[0] if k else 1), c, .008, n=10, lo=True, mat=dotmat))
    ps += bow(S, 1.06, trim, 1.0) + bow(S, .74, trim, 1.0)
    if trim_mat != 'vinyl':
        for q in ps[1:]: q.mat = trim_mat; q.C[:] = .8
    return [p.weight(W) for p in ps]

def neck(S, col, dip=.055, mat='vinyl', z0=1.175):
    n = 28; th = np.arange(n) / n * 2 * PI; z = z0 - dip * np.clip(np.cos(th), 0, 1) ** 2
    R = [np.array([S.at(t, q + (1.262 - q) * k, .007)[0] for t, q in zip(th, z)]) for k in (0, .35, .7, 1.)]
    V, F = sew(R, cap0=False); return Part(V, F, col, mat).weight(w_torso)

def dot_grid(cols, zs=((.40, 9, 0), (.58, 8, .5), (.76, 8, 0), (.94, 6, .5)), skip_back=True):
    out = []; i = 0
    for z, n, ph in zs:
        for j in range(n):
            t = (j + ph) / n * 2 * PI; t = (t + PI) % (2 * PI) - PI
            i += 1
            if abs(abs(t) - PI) < .45 and z > .6: continue
            out.append((t, z, cols[(j + int(ph * 2)) % len(cols)]))
    return out

def wristband(col): 
    t = np.arange(14) / 14 * 2 * PI
    return tube(np.stack([np.full(14, .715), np.cos(t) * .06, 1.107 + np.sin(t) * .06], 1), .014, 6, True, col, flat=1.6, up=(1, 0, 0)).weight(w_arm)

# ------------------------------------------------------------------ characters
def smooth_mouth(bm, lay, soft=3):
    """iron out the carved KayKit mouth and jaw facets (nose, ears and hairline stay put)"""
    skin = [v for v in bm.verts if v.link_faces and all(f[lay] == 0 for f in v.link_faces) and abs(v.co.x) < .5 and v.co.y < .1
            and not (abs(v.co.x) < .16 and v.co.y < -.36 and v.co.z > 1.42) and not (abs(v.co.x) > .366 and v.co.y > -.05)]
    ax = dict(use_axis_x=True, use_axis_y=True, use_axis_z=True)
    a = [v for v in skin if abs(v.co.x) < .3 and 1.2 < v.co.z < 1.46 and v.co.y < -.28]
    for _ in range(10): bmesh.ops.smooth_vert(bm, verts=a, factor=.5, **ax)
    c = [v for v in skin if v.co.z < 1.56]
    for _ in range(soft): bmesh.ops.smooth_vert(bm, verts=c, factor=.5, **ax)

def skin_shade(p, warm=True):
    """gentle KayKit-like vertical gradient"""
    return p.grad(1.15, 1.75, np.array([.95, .86, .84]))

def doctor(rig, head):
    hp = head_parts(head, P['skin'], P['hair_grey'], edit=None); skin_shade(hp[0]); hp[1].grad(1.1, 1.6, np.array([.8, .82, .9]))
    fc = Face(bvh_of(hp)); H = hp + face_set(fc, brow=P['hair_grey'] * 1.25, brow_z=1.815, brow_w=.1, brow_h=.033, brow_bend=.03, mouth={'': (1.34, .078, -.014, -.042, .016), 'blink': (1.34, .078, -.014, -.042, .016), 'happy': (1.345, .085, -.012, -.11, .008), 'sad': (1.32, .05, .02, -.004, -.018)})
    B = []
    # trousers + shirt
    B.append(BODY.loft([(.3, -.06), (.31, -.02), (.34, 0)] + [(z, 0) for z in (.42, .5, .58, .62)], P['navy']).weight(w_skirt(.4, .22)))
    B.append(BODY.loft([(z, .008) for z in (.56, .565, .6, .68, .76, .84, .92, 1., 1.06, 1.12, 1.17, 1.21, 1.25)], P['teal']).grad(.5, .95, np.array([.8, .86, .92])).weight(w_torso))
    # coat: C-section shell
    S = Surf([(.24, .425, .392, 0), (.36, .408, .378, 0), (.5, .394, .37, -.002), (.66, .38, .36, -.006), (.86, .34, .325, -.004), (1.03, .282, .265, .004), (1.14, .224, .208, .012), (1.22, .172, .165, .018)])
    def gap(z): return float(spline([(.22, .30), (.5, .24), (.75, .24), (1.0, .52), (1.14, .78), (1.24, .95)], z)[0][0])
    n = 32; R = []; T = .034
    rows = [(.235, .25), (.238, .7), (.25, 1.)] + [(z, 1.) for z in np.linspace(.29, 1.18, 16)] + [(1.2, .8), (1.208, .3)]
    for z, k in rows:
        g = gap(z); th = np.linspace(g, 2 * PI - g, n); o = T / 2 * k
        dt = .03 / 1.0
        outer = S.at(th, z, o); inner = S.at(th[::-1], z, -o)
        r1 = S.at(np.array([2 * PI - g + dt * .7, 2 * PI - g + dt, 2 * PI - g + dt * .7]), z, np.array([o * .7, 0, -o * .7]))
        r0 = S.at(np.array([g - dt * .7, g - dt, g - dt * .7]), z, np.array([-o * .7, 0, o * .7]))
        R.append(np.vstack([outer, r1, inner, r0]))
    V, F = sew(R, cap0=False, cap1=False); m = 2 * n + 6
    for r, rev in ((0, True), (len(R) - 1, False)):   # close rim between outer and inner
        o = r * m
        for j in range(n - 1):
            q = (o + j, o + j + 1, o + n + 3 + n - 2 - j, o + n + 3 + n - 1 - j); F.append(q[::-1] if rev else q)
    coat = Part(V, F, P['white']).grad(.1, .8, np.array([.84, .88, .96])).weight(w_skirt(.4, .2)); B.append(coat)
    # lapels: soft leaf shapes lying on the coat edge
    for s in (1, -1):
        pts = [(1.19, .98, .05), (1.13, .86, .062), (1.05, .7, .066), (.97, .55, .056), (.89, .42, .036), (.83, .33, .012)]
        B.append(tube(np.array([S.at(s * t, z, T / 2 + .01)[0] for z, t, _ in pts]), np.array([w for *_, w in pts]), 10, col=P['white']).weight(w_torso))
    # collar roll at the back of the neck
    th = np.linspace(1.0, 2 * PI - 1.0, 22); B.append(tube(np.array([S.at(t, 1.195, .012)[0] for t in th]), .036, 10, col=P['white']).weight(w_torso))
    # pockets, pens, button
    for s in (1, -1): B += [S.patch(s * .82, .47, .085, .075, P['white'], .026, T / 2, 5, 20).weight(w_skirt(.4, .2)), S.patch(s * .82, .538, .092, .014, P['grey_light'], .034, T / 2, 4, 16).weight(w_skirt(.4, .2))]
    B.append(S.patch(.78, .86, .06, .055, P['white'], .02, T / 2, 5, 18).weight(w_torso))
    for dx, c in ((-.02, P['coral']), (.02, P['blue'])):
        a = S.at(.78 + dx / .3, .87, T / 2 + .022)[0]; b = S.at(.78 + dx / .3, .945, T / 2 + .03)[0]; B.append(tube([a, (a + b) / 2, b], .0135, 8, col=c).weight(w_torso))
    # stethoscope
    pt = lambda t, z, o=.05: S.at(t, z, o)[0]
    A = [pt(PI, 1.23, .035), pt(2.5, 1.225, .035), pt(1.9, 1.21, .036), pt(1.3, 1.17, .05), pt(.93, 1.08, .066), pt(.66, .97, .07), pt(.42, .86, .055), pt(.2, .78, .03), pt(0, .745, .028)]
    def dense(K, m=26):
        K = np.array(K); t = np.linspace(0, 1, len(K)); return spline(np.c_[t, K], np.linspace(0, 1, m))
    a = dense(A); B.append(tube(a, .0185, 8, col=P['navy']).weight(w_torso)); B.append(tube(a * [-1, 1, 1], .0185, 8, col=P['navy']).weight(w_torso))
    B.append(tube(dense([pt(0, .75, .03), pt(-.03, .70, .035), pt(-.08, .65, .036)], 8), .0185, 8, col=P['navy']).weight(w_torso))
    B.append(S.patch(-.1, .605, .06, .06, P['grey'], .034, .012, 2, 20).weight(w_torso)); B.append(S.patch(-.1, .605, .04, .04, P['aqua'], .012, .046, 2, 16).weight(w_torso))
    L = sleeve(P['white'], .745, .122, .098) + [hand(P['skin'])] + leg(P['navy'], .108, .11, .1) + shoe(P['wood_dark'], P['cream'])
    B += bothsides(L)
    # glasses
    for s in (1, -1):
        t = np.arange(24) / 24 * 2 * PI; X = s * .198 + np.cos(t) * .118; Z = 1.6 + np.sin(t) * .118
        yy = min(fc.y(s * .198 + dx, 1.6)[1] for dx in (-.08, 0, .08)) - .05
        H.append(tube(np.stack([X, yy + .10 * np.maximum(0, (np.abs(X) - .2)) / .11 * .4, Z], 1), .0155, 8, True, P['teal_dark']).bone('head'))
        H.append(tube([(s * .315, yy + .04, 1.615), (s * .40, yy + .12, 1.62), (s * .475, -.12, 1.62), (s * .492, .02, 1.615)], .0145, 8, col=P['teal_dark']).bone('head'))
    H.append(tube([(-.083, yy, 1.615), (-.04, yy - .022, 1.632), (.04, yy - .022, 1.632), (.083, yy, 1.615)], .0145, 8, col=P['teal_dark']).bone('head'))
    # head mirror on a band
    bv = fc.b; band = []
    for t in np.arange(36) / 36 * 2 * PI:
        d = Vector((math.sin(t), -math.cos(t), 0)); z = 1.94 + .02 * math.cos(t); h = bv.ray_cast(Vector((0, 0, z)) + d * 3, -d); band.append(np.array(h[0]) + np.array(d) * .008)
    H.append(tube(band, .034, 8, True, P['teal'], flat=1.0, up=(0, 0, 1)).bone('head'))
    y0 = fc.y(0, 1.96)[1]; q = Quaternion((1, 0, 0), -.22)
    for r, d, yy, c in ((.125, .03, -.05, P['grey']), (.1, .026, -.066, P['white']), (.03, .014, -.09, P['grey_dark'])):
        H.append(ball((0, y0 + yy, 1.975), (r, d, r), c, 24, 10, e=.7, rot=q).bone('head'))
    return H, B

def nurse(rig, head):
    hp = head_parts(head, P['skin'], P['hair_brown'], edit=smooth_mouth); skin_shade(hp[0]); hp[1].grad(1.15, 1.9, np.array([.72, .7, .78]))
    fc = Face(bvh_of(hp)); H = hp + face_set(fc, brow=P['hair_brown'] * .8, brow_z=1.73, brow_w=.05, brow_h=.013, mouth=MOUTH, blush=P['blush'], ea=.066, eb=.086)
    B = []; S = Surf([(.40, .378, .356, 0), (.5, .374, .353, -.002), (.66, .362, .345, -.006), (.86, .322, .306, -.004), (1.03, .264, .247, .004), (1.14, .204, .19, .012), (1.22, .145, .14, .018), (1.27, .10, .1, .02)])
    W = w_skirt(.5, .3, .54, .32)
    B.append(BODY.loft([(.3, -.06), (.31, -.02), (.34, 0), (.42, 0), (.5, 0)], P['coral']).weight(w_skirt(.4, .22)))
    B.append(S.loft([(.52, -.08), (.435, -.03), (.422, -.015), (.422, 0)] + [(z, 0) for z in np.linspace(.45, 1.24, 18)] + [(1.265, -.03)], P['pink'], 40).grad(.3, .8, np.array([.9, .8, .88])).weight(W))
    B.append(ring_tube(S, .438, .003, .021, P['coral'], 40).weight(W))
    # V-neck: skin wedge + coral piping
    th = np.arange(40) / 40 * 2 * PI; d = np.abs((th + PI) % (2 * PI) - PI); z = 1.185 - .17 * np.clip(1 - d / 1.0, 0, 1)
    B.append(tube(np.array([S.at(t, q, .006)[0] for t, q in zip(th, z)]), .022, 8, True, P['coral'], up=(0, 0, 1)).weight(w_torso))
    wedge = []
    for k in (0., .33, .66, 1.):
        zz = 1.03 + .19 * k; a = 1.0 * k * .97; wedge.append(np.array([S.at(t, zz, .006)[0] for t in np.linspace(-a - .01, a + .01, 9)]))
    V, F = sew(wedge, False, False, False); B.append(Part(V, F, P['skin']).weight(w_torso))
    for s in (1, -1): B += [S.patch(s * .72, .585, .082, .072, P['pink'], .024, 0, 5, 20).weight(W), S.patch(s * .72, .651, .088, .014, P['coral'], .03, 0, 4, 16).weight(W)]
    B.append(S.patch(.62, .885, .05, .05, P['white'], .02, n=24, fn=heart).weight(w_torso))
    L = sleeve(P['pink'], .46, .124, .12, P['coral']) + [forearm(P['skin'], .40), hand(P['skin'])] + leg(P['coral'], .108, .115, .104) + shoe(P['white'], P['grey_light'])
    B += bothsides(L)
    H += nurse_cap(fc)
    return H, B

HAIR_NIGHT = P['navy'] * [.62, .42, .52]      # blue-black, the only dark hair of the cast
SKIN_WARM = P['skin'] * .55 + P['skin_tan'] * .45

def receptionist(rig, head):
    """lilac dress, white round collar with a yellow bow, dark hair in a top bun, teal headset"""
    def updo(bm, lay):
        smooth_mouth(bm, lay)
        for v in bm.verts:   # the bob is pinned up: its lower half shrinks into a round nape
            if not v.link_faces or any(f[lay] == 0 for f in v.link_faces) or v.co.z > 1.62: continue
            t = (1.62 - v.co.z) / .46; g = float(smooth(-.2, .15, v.co.y)); v.co.z = 1.62 - (1.62 - v.co.z) * (1 - (.46 - .16 * g) * t)
            k = 1 - (.02 + .24 * g) * t * t; v.co.x *= k; v.co.y = .02 + (v.co.y - .02) * k
    hp = head_parts(head, SKIN_WARM, HAIR_NIGHT, edit=updo); skin_shade(hp[0]); hp[1].grad(1.25, 2.0, np.array([.72, .7, .82]))
    fc = Face(bvh_of(hp)); H = hp + face_set(fc, brow=HAIR_NIGHT * 1.1, brow_z=1.735, brow_w=.055, brow_h=.014, mouth=MOUTH, blush=P['blush'], ea=.066, eb=.088)
    # bun: a fat ball with a soft swirl, held by a yellow band
    n, m, c = 32, 17, np.array([0, .165, 2.31]); a = np.arange(n) / n * 2 * PI; R = []; q = np.array(Quaternion((1, 0, 0), -.24).to_matrix())
    for t in np.linspace(.06, PI - .1, m):
        r = math.sin(t) ** .9 * (1 + .045 * np.cos(3 * a + 3.2 * t) * math.sin(t)); R.append(np.stack([np.cos(a) * r * .245, np.sin(a) * r * .235, np.full(n, -math.cos(t) * .20)], 1) @ q.T + c)
    V, F = sew(R); H.append(Part(V, F, HAIR_NIGHT).grad(2.1, 2.5, np.array([.74, .72, .84])).bone('head'))
    H.append(tube(np.stack([np.cos(a) * .185, np.sin(a) * .18, np.full(n, -.158)], 1) @ q.T + c, .036, 8, True, P['yellow'], up=(0, 0, 1)).bone('head'))
    # headset: band over the crown in front of the bun, one cup on each ear, microphone at the cheek
    band = [[.55 * math.sin(t), -.03 - .10 * math.cos(t), 1.6 + .588 * math.cos(t)] for t in np.linspace(-1.5, 1.5, 25)]
    H.append(tube(band, .03, 8, col=P['teal'], flat=1.5, up=(0, 1, 0)).bone('head'))
    for s in (1, -1):
        for x, r, w, col in ((.535, .118, .05, P['teal']), (.575, .082, .036, P['white'])): H.append(ball((s * x, -.02, 1.55), (w, r, r * 1.1), col, 18, 9, e=.75).bone('head'))
    arm = spline([(0, .57, -.09, 1.50), (.35, .55, -.26, 1.39), (.7, .43, -.43, 1.325), (1, .285, -.515, 1.32)], np.linspace(0, 1, 9))
    H.append(tube(arm, .017, 8, col=P['teal']).bone('head')); H.append(ball(arm[-1], (.052, .036, .036), P['coral'], 12, 8).bone('head'))
    # dress
    S = Surf([(.33, .432, .402, 0), (.42, .405, .378, 0), (.54, .37, .35, -.002), (.68, .338, .322, -.006), (.86, .312, .298, -.004), (1.03, .262, .245, .004), (1.14, .204, .19, .012), (1.22, .145, .14, .018), (1.27, .10, .1, .02)])
    W = w_skirt(.45, .25, .56, .32); B = []
    B.append(S.loft([(.45, -.09), (.36, -.03), (.342, -.018), (.34, 0)] + [(z, 0) for z in np.linspace(.37, 1.24, 18)] + [(1.265, -.03)], P['lilac'], 40).grad(.2, .8, np.array([.84, .82, .92])).weight(W))
    B.append(ring_tube(S, .356, .003, .022, P['purple'], 40).weight(W))
    B.append(S.loft([(.655, -.01), (.66, .012), (.675, .02), (.70, .021), (.715, .013), (.72, -.01)], P['purple'], 40, False, False).weight(W))
    B.append(neck(S, SKIN_WARM, .02, z0=1.2))
    for s in (1, -1):        # two round collar halves
        R = []; ph = np.arange(12) / 12 * 2 * PI
        for u in np.linspace(0, 1, 17):
            k = max(.12, 1 - abs(2 * u - 1) ** 5) ** .5; t = s * (.10 + (PI - .14) * u); z = 1.158 - .03 * math.cos(t)
            R.append(np.array([S.at(t, z + .056 * k * math.cos(f), .012 + .017 * k * math.sin(f))[0] for f in ph]))
        V, F = sew(R); B.append(Part(V, F, P['white']).weight(w_torso))
    c = S.at(0, 1.085, .045)[0]
    for s in (1, -1): B.append(ball(c + [s * .078, .004, .006], (.074, .032, .054), P['yellow'], 14, 8, rot=Quaternion((0, 1, 0), s * -.22)).weight(w_torso))
    B.append(ball(c + [0, -.014, 0], (.032, .028, .034), P['orange'], 10, 7).weight(w_torso))
    for z in (.94, .82): B.append(S.patch(0, z, .03, .03, P['white'], .018, n=14).weight(w_torso))
    B.append(S.patch(.66, .885, .068, .046, P['white'], .02, 0, 4, 20).weight(w_torso)); B.append(S.patch(.66, .883, .03, .03, P['coral'], .012, .02, n=20, fn=heart).weight(w_torso))
    L = sleeve(P['lilac'], .50, .126, .12, P['white']) + [forearm(SKIN_WARM, .42), hand(SKIN_WARM), wristband(P['yellow'])] + leg(P['purple'], .092, .1, .08) + shoe(P['teal'], P['cream'], True)
    B += bothsides(L)
    return H, B

def nurse_cap(fc):
    """soft folded cap sitting on the crown, heart on the front"""
    n = 32; t = np.arange(n) / n * 2 * PI; R = []
    c = np.array([0, -.13, 2.075]); q = np.array(Quaternion((1, 0, 0), .30).to_matrix())
    def ring(z, a, b, e=2.8): return (np.stack([np.sign(np.cos(t)) * np.abs(np.cos(t)) ** (2 / e) * a, np.sign(np.sin(t)) * np.abs(np.sin(t)) ** (2 / e) * b, np.full(n, z)], 1)) @ q.T + c
    for z, a, b in ((-.10, .24, .17), (-.01, .27, .19), (.07, .295, .205), (.115, .30, .208), (.145, .29, .2), (.158, .26, .175), (.162, .15, .1)): R.append(ring(z, a, b))
    V, F = sew(R); ps = [Part(V, F, P['white'])]
    # heart
    hv = np.array([heart(a) for a in t]) * .066; R = []
    for k, d in ((1., 0), (1., -.018), (.92, -.034), (.75, -.042), (.35, -.046)): R.append(np.stack([hv[:, 0] * k, np.full(n, -.212 + d), hv[:, 1] * k + .092], 1) @ q.T + c)
    V, F = sew(R, cap0=False); ps.append(Part(V, F, P['coral']))
    return [p.bone('head') for p in ps]

def puff(bm, lay):
    ears = [v for v in bm.verts if v.link_faces and all(f[lay] == 0 for f in v.link_faces) and abs(v.co.x) > .366 and -.047 < v.co.y < .083 and 1.35 < v.co.z < 1.68]
    smooth_mouth(bm, lay, 5)
    for v in ears: v.co.x -= math.copysign(.068, v.co.x)
    for v in bm.verts:
        x, y, z = v.co
        if y > .3: continue
        for k in (1, -1):
            g = math.exp(-(((x - k * .32) / .19) ** 2 + ((y + .26) / .27) ** 2 + ((z - 1.41) / .17) ** 2)); v.co += Vector((k * .85, -.6, -.05)) * .31 * g
    c = [v for v in bm.verts if v.link_faces and v.co.z < 1.62 and v.co.y < .05 and abs(v.co.x) > .15 and all(f[lay] == 0 for f in v.link_faces) and not (abs(v.co.x) < .56 and abs(v.co.x) > .366 and v.co.y > -.06)]
    for _ in range(2): bmesh.ops.smooth_vert(bm, verts=c, factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)

def patient_balloon(rig, head):
    hp = head_parts(head, P['skin_pink'], P['hair_blond'], edit=puff); skin_shade(hp[0]); hp[1].grad(1.4, 2.1, np.array([.86, .74, .66]))
    fc = Face(bvh_of(hp))
    m = {'': (1.372, .052, -.012, -.05, .004), 'blink': (1.372, .052, -.012, -.05, .004), 'happy': (1.385, .1, -.01, -.1, .014), 'sad': (1.36, .05, .02, -.006, -.014)}
    H = hp + face_set(fc, brow=P['hair_blond'] * .72, brow_z=1.79, brow_w=.07, brow_h=.019, mouth=m, blush=P['blush'], brow_bend=.036, brow_tilt=-.12)
    # rosy inflated cheeks painted into the skin
    v = hp[0].V
    for s in (1, -1):
        g = np.exp(-(((v[:, 0] - s * .37) / .13) ** 2 + ((v[:, 2] - 1.43) / .11) ** 2)) * (v[:, 1] < -.05); hp[0].C = hp[0].C * (1 - .55 * g[:, None]) + P['blush'] * .55 * g[:, None]
    # ball body
    n = 44; a = np.linspace(.06, PI - .06, 24); c = .80; A, Bd, Cz = .635, .585, .505
    S = Surf([(c - Cz * math.cos(t), A * math.sin(t), Bd * math.sin(t), -.01) for t in np.linspace(.02, PI - .02, 25)], 2.)
    def W(x, y, z): return {'spine': 1 - .35 * float(smooth(.75, .35, z)) - .3 * float(smooth(.95, 1.25, z)), **({'hips': .35 * float(smooth(.75, .35, z))} if z < .74 else {}), **({'chest': .3 * float(smooth(.95, 1.25, z))} if z > .96 else {})}
    zz = [c - Cz * math.cos(t) for t in a]; hem = .435; B = []
    B.append(S.loft([(z, 0) for z in zz if z < .6], P['skin_pink'], n).weight(W))
    g = S.loft([(hem + .03, -.004), (hem, .012), (hem, .024)] + [(z, .026) for z in zz if z > hem + .015], P['sky'], n).grad(.35, .95, np.array([.74, .84, .95])); B.append(g.weight(W))
    B.append(ring_tube(S, hem + .008, .024, .024, P['blue'], n).weight(W))
    B.append(ring_tube(S, 1.232, .03, .03, P['blue'], 28).weight(W))
    B.append(S.loft([(z, .036) for z in (1.236, 1.26, 1.28, 1.295, 1.302)], P['skin_pink'] * [.93, .8, .8], 28, cap0=False).weight(W))
    dots = dot_grid([P['white']], ((.56, 9, 0), (.74, 10, .5), (.92, 9, 0), (1.08, 7, .5)))
    for (t, z, col) in dots: B.append(S.patch(t, z, .055, .055, col, .009, .025, n=16, lo=True).weight(W))
    # inflation valve on the tummy side + bows on the back
    B += [p.weight(W) for p in bow(S, 1.05, P['blue'], 1.25) + bow(S, .74, P['blue'], 1.25)]
    # belly button under the hem
    B.append(S.patch(0, .375, .026, .02, P['blush'], .008, 0, n=12).weight(W))
    L = sleeve(P['sky'], .635, .125, .108, P['blue']) + [forearm(P['skin_pink'], .56, r=.066), hand(P['skin_pink']), wristband(P['yellow'])] + leg(P['skin_pink'], .1, .1, .078) + shoe(P['coral'], P['cream'], True)
    B += bothsides(L)
    return H, B

def patient_spaghetti(rig, head):
    def ed(bm, lay):
        smooth_mouth(bm, lay)
        for v in bm.verts:   # tuck the ponytail and the fringe under the pasta
            if v.co.y > .43: v.co.y = .43 + (v.co.y - .43) * .02; v.co.z = max(v.co.z, 1.35)
    hp = head_parts(head, P['skin_tan'], P['yellow'] * [.95, .78, .6], edit=ed); skin_shade(hp[0])
    fc = Face(bvh_of(hp)); H = hp + face_set(fc, brow=P['wood_dark'], brow_z=1.726, brow_w=.052, brow_h=.014, eb=.084, mouth=MOUTH, blush=P['coral'] * .5 + P['skin_tan'] * .5)
    rng = np.random.default_rng(7); C0 = Vector((0, 0, 1.62)); pasta = [P['yellow'], P['yellow'] * [1, .93, .8], P['yellow'] * [1, .97, 1.35], P['sand'] * [1.06, 1.0, .72]]
    def surf(phi, el, off):
        d = Vector((math.sin(phi) * math.cos(el), -math.cos(phi) * math.cos(el), math.sin(el))); h = fc.b.ray_cast(C0 + d * 2, -d)
        return np.array(h[0] if h[0] is not None else C0 + d * .5) + np.array(d) * off
    def strand(phi, z_end, r, lay, sw, wob, ph):
        pts = []; el = 1.45
        while el > -1.0:
            e = 1.45 - el; f = phi + sw * e + wob * math.sin(e * 4.2 + ph) * min(1, e * 1.5)
            p = surf(f, el, r * .7 + lay)
            if el < .15:   # hang rather than follow the jaw
                d = np.array([math.sin(f), -math.cos(f), 0]); top = surf(f, .15, r * .7 + lay); p = np.array([0, 0, 0.]) + top + d * (.02 * math.sin((.15 - el) * 5 + ph) + .03 * (.15 - el)); p[2] = C0.z + .08 - (.15 - el) * .52
            pts.append(p)
            if p[2] < z_end: break
            el -= .15
        return tube(np.array(pts), r, 6, col=pasta[rng.integers(4)]).bone('head')
    N = 25
    for i in range(N):
        phi = -PI + (i + .5) / N * 2 * PI; f = abs(phi)
        ze = 1.80 + .035 * math.sin(i * 2.1) if f < .72 else (1.60 if f < .98 else 1.28 + .10 * rng.random())
        H.append(strand(phi, ze, .046, 0, .10 * math.sin(i * 1.7), .05, i * 1.3))
    for i in range(13):
        phi = -PI + (i + .3) / 13 * 2 * PI + .1 * rng.random(); f = abs(phi)
        ze = 1.88 + .05 * rng.random() if f < .8 else 1.42 + .3 * rng.random()
        H.append(strand(phi, ze, .043, .055, .3 * (rng.random() - .5), .10, i * 2.2))
    top = surf(0, 1.5, 0)[2]
    # sauce, meatballs, basil
    blobs = [ball((0, -.03, top + .115), (.255, .245, .075), (1, 1, 1), 24, 10)] + [ball((math.cos(a) * q, math.sin(a) * q - .02, top + .06), (.085, .085, .06), (1, 1, 1)) for a, q in ((-1.5, .29), (-2.35, .27), (-.7, .28), (.2, .26), (1.2, .25), (2.1, .26), (3.0, .27))]
    H.append(fuse(blobs, .018, 5, 620, P['red']).bone('head'))
    for c, r in (((-.085, -.05, top + .20), .112), ((.115, .035, top + .185), .1)):
        b = ball(c, r, P['wood_dark'] * [1.05, .85, .8], 18, 12); b.V += np.sin(b.V[:, [1, 2, 0]] * 47) * .0035; b.grad(top + .1, top + .28, np.array([.68, .6, .6])); H.append(b.bone('head'))
    for yaw, L, o in ((-.35, .27, (.03, -.10, top + .235)), (.95, .21, (.05, -.07, top + .24))):
        R = []; q = np.array((Quaternion((0, 0, 1), yaw) @ Quaternion((1, 0, 0), -.42)).to_matrix())
        for k in np.linspace(0, 1, 9):
            w = L * .40 * math.sin(PI * min(1, k * .93 + .05)) ** .75; y = -L * k; bend = .035 * math.sin(k * PI); u = np.linspace(-1, 1, 7)
            X = u * w; Z = np.abs(u) ** 1.5 * w * .38 + bend; up = np.stack([X, np.full(7, y), Z + .012 * (1 - u * u) ** .5], 1); lo = np.stack([X, np.full(7, y), Z - .012 * (1 - u * u) ** .5], 1)[::-1][1:-1]
            R.append(np.vstack([up, lo]) @ q.T + o)
        V, F = sew(R, flip=True); H.append(Part(V, F, P['green']).grad(-L, 0, np.array([.7, .9, .7]), 1).bone('head'))
    B = gown_body(GOWN, P['mint'], P['teal'], dot_grid([P['white'], P['yellow']])) + [neck(GOWN, P['skin_tan'])]
    L = sleeve(P['mint'], .47, .126, .124, P['teal']) + [forearm(P['skin_tan'], .40), hand(P['skin_tan']), wristband(P['white'])] + leg(P['skin_tan'], .088, .1, .07) + shoe(P['orange'], P['cream'], True)
    return H, B + bothsides(L)

RAIN = [P['red'], P['orange'], P['yellow'], P['green'], P['blue'], P['purple']]
def patient_rainbow(rig, head):
    pale = np.array([.95, .95, .95])
    hp = head_parts(head, pale, P['purple'], skin_mat='cycle', edit=smooth_mouth); hp[0].grad(1.15, 1.75, np.array([.84, .84, .88])); hp[1].grad(1.3, 2.1, np.array([.8, .8, .9]))
    k = smooth(1.98, 1.5, hp[1].V[:, 2])[:, None]; hp[1].C = hp[1].C * (1 - k) + k * lin('FF8FC0')   # purple to pink dip-dye
    fc = Face(bvh_of(hp)); H = hp + face_set(fc, brow=P['purple'] * .6, brow_z=1.728, brow_w=.052, brow_h=.014, eb=.084, mouth=MOUTH)
    for p in blush_only(fc): H.append(p)
    S = GOWN; B = gown_body(S, P['white'], P['lilac'], [], trim_mat='cycle') + [neck(S, pale, mat='cycle')]
    W = w_skirt()
    # rainbow hoops round the gown
    zs = np.linspace(.385, .385 + 6 * .08, 7)
    for i, c in enumerate(RAIN[::-1]):
        z0, z1 = zs[i], zs[i + 1]; B.append(S.loft([(z0 + .003, -.01), (z0 + .003, .006), (z0 + .014, .013), ((z0 + z1) / 2, .015), (z1 - .014, .013), (z1 - .003, .006), (z1 - .003, -.01)], c, 40, False, False).weight(W))
    def cyc(ps): ps[1].mat = 'cycle'; ps[1].C[:] = .8; return ps
    L = cyc(sleeve(P['white'], .47, .126, .124, P['lilac'])) + [forearm(pale, .40, 'cycle'), hand(pale, 'cycle'), wristband(P['yellow'])] + leg(pale, .088, .1, .07, 'cycle') + shoe(P['pink'], P['cream'], True)
    return H, B + bothsides(L)

def blush_only(fc):
    ps = []
    for sx in (1, -1):
        O = fc.oval; ps.append(fc.dome({'': O(sx * .315, 1.455, .062, .04, n=14), 'happy': O(sx * .315, 1.475, .07, .046, n=14)}, P['pink'], .006, 'vinyl', n=14))
    return ps

CHAR = dict(doctor=('Barbarian', doctor), nurse=('Rogue', nurse), receptionist=('Rogue', receptionist), patient_balloon=('Knight', patient_balloon), patient_spaghetti=('Mage', patient_spaghetti), patient_rainbow=('Mage', patient_rainbow))

# ------------------------------------------------------------------ assembly
def bake_ao(groups, rays=40, dist=.42, strength=.62, shade=()):
    """`shade`: parts that also cast occlusion but take no colour"""
    allp = [p for g in groups for p in g]; bv = bvh_of(allp + list(shade)); rng = np.random.default_rng(1)
    d = rng.normal(size=(rays, 3)); d /= np.linalg.norm(d, axis=1)[:, None]
    for p in allp:
        if p.mat == 'gloss': continue
        N = np.zeros_like(p.V)
        for f in p.F:
            q = p.V[list(f[:4])]; nn = np.cross(q[1] - q[0], q[2] - q[0]) if len(f) == 3 else np.cross(q[2] - q[0], q[3] - q[1])
            for i in f: N[i] += nn
        N /= np.linalg.norm(N, axis=1)[:, None] + 1e-12; ao = np.zeros(len(p.V))
        for i, (v, nn) in enumerate(zip(p.V, N)):
            o = Vector(v + nn * .012); s = 0
            for q in d:
                k = q if q.dot(nn) > 0 else -q
                k = k + nn * .6; h = bv.ray_cast(o, Vector(k), dist)
                if h[0] is not None: s += 1 - (h[3] / dist) ** .5 if h[1].dot(Vector(k)) < 0 else .8
            ao[i] = s / rays
        # neighbour blur to hide sampling noise
        for _ in range(2):
            a = ao.copy(); c = np.ones(len(ao))
            for f in p.F:
                m = ao[list(f)].mean()
                for i in f: a[i] += m; c[i] += 1
            ao = a / c
        k = np.clip(ao * strength * 1.5, 0, .75)[:, None]
        tint = np.array([.42, .34, .5]) if p.mat != 'cycle' else np.array([.45, .45, .5])
        p.C = p.C * (1 - k + k * tint)

def normals(p):
    N = np.zeros_like(p.V)
    for f in p.F:
        q = p.V[list(f[:4])]; nn = np.cross(q[1] - q[0], q[2] - q[0]) if len(f) == 3 else np.cross(q[2] - q[0], q[3] - q[1])
        for i in f: N[i] += nn
    return N / (np.linalg.norm(N, axis=1)[:, None] + 1e-12)

def orient(p):
    """materials are single sided: make every part face outwards"""
    c = p.V.mean(0); v = 0
    for f in p.F:
        q = p.V[list(f)] - c
        for i in range(1, len(f) - 1): v += q[0].dot(np.cross(q[i], q[i + 1]))
    if v < 0: p.F = [f[::-1] for f in p.F]

def cull_hidden(H):
    """the head is rigid, so faces that can never be seen (scalp under pasta, tube backs) are dropped"""
    bv = bvh_of([p for p in H if not p.morph]); rng = np.random.default_rng(3)   # not the eyes: they shrink when blinking
    d = rng.normal(size=(260, 3)); d /= np.linalg.norm(d, axis=1)[:, None]; D = [Vector(q) for q in d]
    for p in H:
        if p.morph: continue
        N = normals(p); vis = np.array([any(q.dot(Vector(n)) > .02 and bv.ray_cast(Vector(v + n * .004), q)[0] is None for q in D) for v, n in zip(p.V, N)])
        p.F = [f for f in p.F if any(vis[i] for i in f)]
        ids = sorted({i for f in p.F for i in f}); mp = {k: i for i, k in enumerate(ids)}
        p.V = p.V[ids]; p.C = p.C[ids]; p.W = [p.W[i] for i in ids]; p.F = [tuple(mp[i] for i in f) for f in p.F]
    return [p for p in H if p.F]

def make_mats():
    M = {}
    for n, r in (('vinyl', .62), ('gloss', .22), ('cycle', .62), ('cloth', .62), ('skin', .62), ('hair', .62)):
        m = bpy.data.materials.new(n); m.use_nodes = True; nt = m.node_tree; b = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED')
        b.inputs['Roughness'].default_value = r; b.inputs['Metallic'].default_value = 0
        a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Color'; nt.links.new(a.outputs[0], b.inputs['Base Color']); M[n] = m
    return M

def to_object(name, parts, rig, M):
    mats = [m for m in ('vinyl', 'gloss', 'cycle', 'cloth', 'skin', 'hair') if any(p.mat == m for p in parts)]
    q = merge(parts); me = bpy.data.meshes.new(name); me.from_pydata(q.V.tolist(), [], q.F)
    ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', np.c_[np.clip(q.C, 0, 1), np.ones(len(q.V))].ravel().astype('f')); me.color_attributes.active_color = ca
    for m in mats: me.materials.append(M[m])
    mi = [mats.index(p.mat) for p in parts for _ in p.F]; me.polygons.foreach_set('material_index', mi); me.polygons.foreach_set('use_smooth', [True] * len(mi))
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    G = {}
    for i, w in enumerate(q.W):
        t = sum(w.values()) or 1
        for b, x in w.items():
            if b not in G: G[b] = o.vertex_groups.new(name=b)
            G[b].add([i], x / t, 'REPLACE')
    ks = [k for k in ('blink', 'happy', 'sad') if any(k in p.morph for p in parts)]
    if ks:
        o.shape_key_add(name='Basis', from_mix=False)
        for k in ks:
            sk = o.shape_key_add(name=k, from_mix=False); V = np.concatenate([p.morph.get(k, p.V) for p in parts]); sk.data.foreach_set('co', V.ravel().astype('f')); sk.value = 0
    o.parent = rig; md = o.modifiers.new('Armature', 'ARMATURE'); md.object = rig
    return o

def raise_arms(rig, deg):
    """deg > 0 lifts hanging arms over the balloon belly; every Cheer opens outward so the hands clear the big head"""
    for s, sg in (('.l', 1), ('.r', -1)):
        n = 'upperarm' + s; b = rig.data.bones[n]; L = b.matrix_local.to_3x3()
        for a in bpy.data.actions:
            for fcs in fcurve_sets(a):
                c = [fcs.find(f'pose.bones["{n}"].rotation_quaternion', index=i) for i in range(4)]
                if None in c: continue
                for ks in zip(*[x.keyframe_points for x in c]):
                    q = Quaternion([k.co[1] for k in ks]); up = (L @ (q @ Vector((0, 1, 0)))).z   # only lift arms that hang
                    g = deg * float(smooth(.35, -.55, up)) - (24 * float(smooth(-.1, .5, up)) if a.name == 'Cheer' else 0)
                    D = Matrix.Rotation(math.radians(-g * sg), 3, 'Y'); q = (L.inverted() @ D @ L).to_quaternion() @ q
                    for k, v in zip(ks, q): k.co[1] = v
                for x in c: x.update()

def fcurve_sets(a):
    if hasattr(a, 'fcurves'): return [a.fcurves]
    return [cb.fcurves for l in a.layers for st in l.strips for cb in st.channelbags]

def build(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global _hand; _hand = None
    src, fn = CHAR[name]; rig, head = import_rig(src); rig.animation_data_clear()
    for b in rig.pose.bones: b.matrix_basis.identity()
    H, B, *S = fn(rig, head); S = S[0] if S else []
    for o in list(bpy.data.objects):
        if o is not rig: bpy.data.objects.remove(o)
    for a in list(bpy.data.actions):
        if a.name not in CLIPS: bpy.data.actions.remove(a)
        else: a.use_fake_user = True
    for p in H + B + S: orient(p)
    H = cull_hidden(H); bake_ao([H, B]); S and bake_ao([S], shade=H + B);   # no stain is left when the symptom goes
    M = make_mats()
    face = [p for p in H if p.morph]; rest = [p for p in H if not p.morph]
    objs = [to_object('body', B, rig, M), to_object('head', rest, rig, M), to_object('face', face, rig, M)]
    if S: objs.append(to_object('symptom', S, rig, M))
    raise_arms(rig, 44 if name in ('patient_balloon', 'patient_ice') else 0)
    rig.name = 'Rig'; os.makedirs(OUT, exist_ok=True); path = os.path.join(OUT, name + '.glb')
    # every kept action must be reachable from the armature for the exporter
    rig.animation_data_create()
    for c in CLIPS:
        a = bpy.data.actions[c]; t = rig.animation_data.nla_tracks.new(); t.name = c; st = t.strips.new(c, 0, a)
        if a.slots: st.action_slot = a.slots[0]
        t.mute = False
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_optimize_animation_size=True,
                              export_morph=True, export_morph_normal=False, export_skins=True, export_def_bones=False, export_texcoords=False, export_vertex_color='NAME', export_vertex_color_name='Color', export_all_vertex_colors=False,
                              export_yup=True, export_apply=False, export_image_format='NONE', export_all_influences=False)
    patch(path, name)

CYCLE_DEFAULT = P['aqua']
def patch(path, name):
    d = open(path, 'rb').read(); n = struct.unpack('<I', d[12:16])[0]; j = json.loads(d[20:20 + n]); rest = d[20 + n:]
    for m in j['materials']:
        m['doubleSided'] = False
        m['pbrMetallicRoughness']['baseColorFactor'] = [1., 1., 1., 1.]
        if m['name'] == 'cycle': m['pbrMetallicRoughness']['baseColorFactor'] = [*map(float, CYCLE_DEFAULT), 1.]
    s = json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode(); s += b' ' * (-len(s) % 4)
    open(path, 'wb').write(d[:8] + struct.pack('<I', 20 + len(s) + len(rest)) + struct.pack('<I', len(s)) + b'JSON' + s + rest)
    tri = {m['name']: sum(j['accessors'][p['indices']]['count'] // 3 for p in m['primitives']) for m in j['meshes']}
    print('BUILT', name, round((20 + len(s) + len(rest)) / 1e6, 3), 'MB', tri, sum(tri.values()), [a['name'] for a in j['animations']], [m['name'] for m in j['materials']], [m.get('extras') for m in j['meshes']], 'joints', len(j['skins'][0]['joints']))

# ------------------------------------------------------------------ shots (always from the exported GLBs)
DEBUG_BACK = False
WEAR = {}      # shots only: colours that crowd.ts would multiply cloth, skin and hair with
def load(name, clip=None, frame=0, loc=(0, 0, 0), yaw=0, morph=None):
    b4 = set(bpy.data.objects); ba = set(bpy.data.actions); s = bpy.context.scene; s.render.fps = 30
    bpy.ops.import_scene.gltf(filepath=os.path.join(OUT, name + '.glb')); new = set(bpy.data.objects) - b4
    rig = next(o for o in new if o.type == 'ARMATURE')
    acts = {a.name.split('.')[0].replace('_Rig', ''): a for a in bpy.data.actions if a not in ba}
    rig.animation_data_clear()
    for b in rig.pose.bones: b.matrix_basis.identity()
    if clip:
        a = acts[clip]; rig.animation_data_create(); rig.animation_data.action = a
        if a.slots: rig.animation_data.action_slot = a.slots[0]
        s.frame_set(frame); bpy.context.view_layer.update(); ms = {b.name: b.matrix_basis.copy() for b in rig.pose.bones}; rig.animation_data_clear()
        for b in rig.pose.bones: b.matrix_basis = ms[b.name]
    for a in list(bpy.data.actions):
        if a not in ba: bpy.data.actions.remove(a)
    for o in new:
        if o.type == 'MESH' and o.name.startswith('Ico'): o.hide_render = True
        if o.type == 'MESH' and o.data.shape_keys and morph:
            for k in morph.split('+'): o.data.shape_keys.key_blocks[k].value = 1
    for m in {m for o in new if o.type == 'MESH' for m in o.data.materials if m}:
        nt = m.node_tree; b = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED'); i = b.inputs['Base Color']; f = CYCLE_DEFAULT if m.name.startswith('cycle') else WEAR.get(m.name.split('.')[0], np.ones(3))
        a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = next(o for o in new if o.type == 'MESH' and o.data.color_attributes).data.color_attributes[0].name
        x = nt.nodes.new('ShaderNodeVectorMath'); x.operation = 'MULTIPLY'; x.inputs[1].default_value = f; nt.links.new(a.outputs[0], x.inputs[0])
        for l in list(i.links): nt.links.remove(l)
        nt.links.new(x.outputs[0], i)
        if DEBUG_BACK:
            g = nt.nodes.new('ShaderNodeNewGeometry'); nt.links.new(g.outputs['Backfacing'], b.inputs['Emission Strength']); b.inputs['Emission Color'].default_value = (1, 0, 0, 1)
    rig.rotation_mode = 'XYZ'; rig.rotation_euler = (0, 0, math.radians(yaw)); rig.location = loc
    return rig

def stage(res, scale, look, pitch=8, yaw=0, floor=True, samples=24, persp=None):
    s = bpy.context.scene; w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True
    bg = next(x for x in w.node_tree.nodes if x.type == 'BACKGROUND'); bg.inputs[0].default_value = (.78, .82, 1, 1); bg.inputs[1].default_value = .62
    for e, a, rot, col in ((2.5, .35, (.75, .25, -.6), (1, .95, .87)), (.7, 1., (1.0, 0, 2.6), (.75, .8, 1))):
        l = bpy.data.lights.new('s', 'SUN'); l.energy = e; l.angle = a; l.color = col; o = bpy.data.objects.new('s', l); o.rotation_euler = rot; s.collection.objects.link(o)
    if floor:
        me = bpy.data.meshes.new('fl'); me.from_pydata([(-60, -60, 0), (60, -60, 0), (60, 60, 0), (-60, 60, 0)], [], [(0, 1, 2, 3)]); o = bpy.data.objects.new('fl', me); s.collection.objects.link(o)
        m = bpy.data.materials.new('fl'); m.use_nodes = True; b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value = (*lin('CFE3EE'), 1); b.inputs['Roughness'].default_value = .8; me.materials.append(m)
    c = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', c); s.collection.objects.link(co); s.camera = co
    p, y = math.radians(pitch), math.radians(yaw); d = Vector((math.sin(y) * math.cos(p), -math.cos(y) * math.cos(p), math.sin(p)))
    if persp: c.lens = persp; D = scale
    else: c.type = 'ORTHO'; c.ortho_scale = scale; D = 30
    co.location = Vector(look) + d * D; co.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    s.render.engine = 'CYCLES'; s.cycles.samples = samples; s.cycles.use_denoising = True; s.render.resolution_x, s.render.resolution_y = res; s.view_settings.view_transform = 'Standard'

def snap(f): bpy.context.scene.render.filepath = f; bpy.ops.render.render(write_still=True)

def shot(kind, names):
    bpy.ops.wm.read_factory_settings(use_empty=True); n = len(names); o = os.path.join(TMP, kind + '.png')
    if kind == 'lineup':
        for i, c in enumerate(names): load(c, 'Idle', 8, ((i - (n - 1) / 2) * 1.75, 0, 0), 0)
        stage((320 * n, 620), 1.8 * n, (0, 0, 1.2), 9, samples=48); o = os.path.join(ROOT, 'art/shots/characters.png')
    elif kind == 'cast':     # everybody, in two rows: staff, visitor and the first patients behind, the rest in front
        k = (n + 1) // 2
        for i, c in enumerate(names): load(c, 'Idle', 8, ((i % k - (k - 1) / 2 + (.5 if i >= k and n % 2 else 0)) * 2.0, 0, 0 if i >= k else 3.3), 0)
        stage((230 * k, 780), 2.0 * k + .3, (0, 0, 3.0), 0, floor=False, samples=40); o = os.path.join(ROOT, 'art/shots/characters_all.png')
    elif kind == 'park':
        wear = dict(visitor_boy=('mint', 'coral', 'A85A3C'), visitor_girl=('pink', 'yellow', '352D3F'), visitor_dad=('sky', 'blue', 'E2803C'))
        for i, c in enumerate(names):
            WEAR.clear(); w = wear.get(c)
            if w: WEAR.update(cloth=P[w[1]] / P[w[0]], hair=lin(w[2]) / P['hair_blond'], skin=lin('B67C50') / P['skin'] if c == 'visitor_girl' else np.ones(3))
            load(c, 'Idle', 8, ((i - (n - 1) / 2) * 1.9, 0, 0), 0)
        stage((300 * n, 560), 1.9 * n + .2, (0, 0, 1.25), 4, floor=False, samples=40); o = os.path.join(ROOT, 'art/shots/visitors.png')
    elif kind == 'close':
        for i, c in enumerate(names): load(c, 'Idle', 8, ((i - (n - 1) / 2) * 1.9, 0, 0), 22)
        stage((520 * n, 760), 1.95 * n if n > 1 else 2.8, (0, 0, 1.17), 10)
    elif kind == 'head':
        for i, c in enumerate(names): load(c, 'Idle', 8, ((i - (n - 1) / 2) * 1.5, 0, 0), 18)
        stage((560 * n, 560), 1.5 * n, (0, 0, 1.72), 6)
    elif kind == 'turn':
        for r, c in enumerate(names):
            for i, y in enumerate((0, 50, 100, 180)): load(c, 'Idle', 8, (i * 1.75, 0, -r * 2.5), y)
        stage((1500, 520 * n), 7.2, (2.625, 0, 1.17 - (n - 1) * 1.25), 4, floor=False)
    elif kind == 'sheet':
        poses = [('Idle', 8, 25), ('Cheer', 10, 0), ('Walking_A', 0, 50), ('Walking_A', 8, 50), ('Sit_Chair_Idle', 10, 50), ('Sit_Chair_Idle', 10, 0), ('Interact', 14, 30), ('Cheer', 22, 0)]
        for r, c in enumerate(names):
            for i, (k, f, y) in enumerate(poses): load(c, k, f, (i * 2.0, 0, -r * 2.75), y)
        stage((1600, 340 * n), 17, (7, 0, 1.2 - (n - 1) * 1.375), 0, floor=False, samples=16)
    elif kind == 'morphs':
        for r, c in enumerate(names):
            for i, m in enumerate((None, 'blink', 'happy', 'sad', 'blink+happy')): load(c, None, 0, (i * 1.35, 0, -r * 1.5), 0, m)
        stage((1300, 290 * n), 6.75, (2.7, 0, 1.72 - (n - 1) * .75), 0, floor=False, samples=16)
    elif kind == 'game':
        P2 = [('Idle', 8), ('Walking_A', 8), ('Use_Item', 14), ('Sit_Chair_Idle', 10)]
        for r, (k, f) in enumerate(P2):
            for i, c in enumerate(names): load(c, k, f, (i * 2.0, -r * 2.4, 0), 35)
        stage((760, 480), 13.0, (n - 1, -3.6, .8), 35, samples=32)
    snap(o)

if __name__ == '__main__':
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True
    from patients import MORE; from visitors import PARK; from well import WELL; CHAR.update(MORE); CHAR.update(PARK); CHAR.update(WELL)
    A = sys.argv[sys.argv.index('--') + 1:]
    if A[-1] == 'backfaces': DEBUG_BACK = True; A.pop()
    if A[0] == 'build':
        for n in A[1:] or NAMES: build(n)
    else: shot(A[1], A[2:] or NAMES)
