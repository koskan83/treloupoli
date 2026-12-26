"""All props of the GP-room sample -> public/models/props.glb   (see docs/STYLE.md)

blender -b --factory-startup --python art/blender/props.py -- build [--only a,b]
blender -b --factory-startup --python art/blender/props.py -- render <out.png> <mode> [names,comma] [w] [h] [samples]
    mode: close | game | sheet | sit        (always renders the exported GLB, not the build scene)

Blender axes here: Z up, FRONT = -Y.  Inside `with facade():` x = right, y = up, z = towards the viewer.
"""
import bpy, bmesh, sys, os, math, random
from math import pi, sin, cos, radians, sqrt
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'models', 'props.glb')

# ---------------------------------------------------------------- palette
PAL = dict(cream='FFF4E0', peach='FFD9B8', sand='E8C9A0', wood='C98F5B', wood_dark='9A6440', mint='BFEBDD',
           aqua='7FD6CF', teal='2FA7A0', teal_dark='1F6F78', sky='BDE3FA', blue='5AA9E6', navy='34507A',
           white='FBFBF7', grey_light='DCE3EA', grey='A9B5C2', grey_dark='5D6B7C', pink='FFB3C1', coral='FF7F6B',
           red='E5484D', orange='FF9F45', yellow='FFD25E', green='7CC96B', green_dark='3F8F5B', lilac='C9B6F2',
           purple='8566C9')
GLOW = dict(glow_yellow='yellow', glow_green='green', glow_coral='coral', glow_aqua='aqua', glow_sky='sky', glow_white='white')
GLASS = dict(glass=('sky', .28), glass_water=('blue', .55))


def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c]


_m = {}


def mat(n):
    if n in _m: return _m[n]
    m = bpy.data.materials.new(n); m.use_nodes = True
    b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
    col, a, rough = n, 1, .62
    if n in GLOW: col = GLOW[n]; rough = .55
    if n in GLASS: col, a = GLASS[n]; rough = .12
    c = lin(PAL[col])
    b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = 0; b.inputs['Alpha'].default_value = a
    if n in GLOW:
        b.inputs['Emission Color'].default_value = (*c, 1); b.inputs['Emission Strength'].default_value = .4
    if a < 1: m.surface_render_method = 'BLENDED'
    m.use_backface_culling = True
    _m[n] = m
    return m


# ---------------------------------------------------------------- transform stack and part collection
STACK = [Matrix()]
PARTS = {}          # child name ('' = body) -> [objects]
PIVOT = {}
CUR = ['']


class T:
    def __init__(s, at=(0, 0, 0), rot=(0, 0, 0), sc=1):
        sc = (sc,) * 3 if not hasattr(sc, '__len__') else sc
        s.m = Matrix.Translation(at) @ Euler([radians(a) for a in rot]).to_matrix().to_4x4() @ Matrix.Diagonal((*sc, 1))

    def __enter__(s): STACK.append(STACK[-1] @ s.m)

    def __exit__(s, *a): STACK.pop()


class facade(T):
    def __init__(s, at=(0, 0, 0)): T.__init__(s, at, (90, 0, 0))

    def __enter__(s): FAC[0] += 1; T.__enter__(s)

    def __exit__(s, *a): FAC[0] -= 1; T.__exit__(s)


class child:
    """parts made inside belong to a separate child node whose origin is `pivot` (in the current local space)"""

    def __init__(s, name, pivot=(0, 0, 0)): s.n, s.p = name, pivot

    def __enter__(s):
        PIVOT[s.n] = STACK[-1] @ Matrix.Translation(s.p); s.old = CUR[0]; CUR[0] = s.n

    def __exit__(s, *a): CUR[0] = s.old


def emit(verts, faces, m, at=(0, 0, 0), rot=(0, 0, 0), deform=None):
    if deform: verts = [Vector(deform(Vector(v))) for v in verts]
    bm = bmesh.new(); vs = [bm.verts.new(v) for v in verts]
    for f in faces:
        try: bm.faces.new([vs[i] for i in f])
        except ValueError: pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces: f.smooth = True
    with T(at, rot): M = STACK[-1].copy()
    bm.transform(M)
    if M.determinant() < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
    me = bpy.data.meshes.new('p'); bm.to_mesh(me); bm.free()
    me.materials.append(mat(m))
    o = bpy.data.objects.new('p', me); bpy.context.scene.collection.objects.link(o)
    PARTS.setdefault(CUR[0], []).append(o)
    return o


# ---------------------------------------------------------------- modelling helpers
QL = [.7]           # detail factor, set per prop in QUALITY
FAC = [0]           # >0 while inside facade(): relief parts sit on something, so their hidden back edge is not rounded


def ql(n, lo=3, step=1): return n if n <= lo else max(lo, int(round(n * QL[0] / step)) * step)


def fillet(pts, seg=4, closed=True):
    """polyline whose last coordinate is a corner radius -> smooth polyline (any dimension)"""
    P = [Vector(p[:-1]) for p in pts]; R = [p[-1] for p in pts]; n = len(P); out = []
    for i in range(n):
        if (not closed and i in (0, n - 1)) or R[i] <= 0: out.append(P[i]); continue
        a, b = P[i - 1] - P[i], P[(i + 1) % n] - P[i]
        la, lb = a.length, b.length; a.normalize(); b.normalize()
        th = math.acos(max(-1, min(1, a.dot(b))))
        if th > pi - .02: out.append(P[i]); continue
        t = min(R[i] / math.tan(th / 2), la * .499, lb * .499); r = t * math.tan(th / 2)
        c = P[i] + (a + b).normalized() * (r / sin(th / 2)); s, e = P[i] + a * t - c, P[i] + b * t - c
        w = pi - th
        for k in range(seg + 1):
            f = k / seg; out.append(c + (s * sin((1 - f) * w) + e * sin(f * w)) / sin(w) if w > .02 else c + s.lerp(e, f))
    return out


def rr(w, d, r, seg=5):
    seg = ql(seg, 2)
    x, y = w / 2, d / 2
    return fillet([(x, -y, r), (x, y, r), (-x, y, r), (-x, -y, r)], seg)


def loft(rings, m, caps=(True, True), closed_v=False, **k):
    n = len(rings[0]); V = [v for r in rings for v in r]; F = []; R = len(rings)
    for i in range(R if closed_v else R - 1):
        a, b = i * n, ((i + 1) % R) * n
        for j in range(n): F.append((a + j, a + (j + 1) % n, b + (j + 1) % n, b + j))
    if not closed_v:
        if caps[0]: F.append(tuple(reversed(range(n))))
        if caps[1]: F.append(tuple(range((R - 1) * n, R * n)))
    return emit(V, F, m, **k)


def _norms(o, closed=True):
    """mitred outward normals of a CCW 2-D outline"""
    n = len(o); N = []
    for i in range(n):
        a = (o[i] - o[i - 1]) if (closed or i > 0) else (o[1] - o[0])
        b = (o[(i + 1) % n] - o[i]) if (closed or i < n - 1) else a
        a, b = a.normalized(), b.normalized(); na, nb = Vector((a.y, -a.x)), Vector((b.y, -b.x))
        m = na + nb; m = m.normalized() if m.length > 1e-6 else na
        N.append(m / max(.35, m.dot(na)))
    return N


def slab(outline, h, m, re=.04, rb=None, seg=3, mid=0, cap=None, **k):
    """extrude a CCW outline from z=0 to h with rounded top (re) and bottom (rb) edges"""
    o = [Vector(p) for p in outline]
    if sum(o[i - 1].x * o[i].y - o[i].x * o[i - 1].y for i in range(len(o))) < 0: o.reverse()
    N = _norms(o); rb = (0 if FAC[0] else re) if rb is None else rb; seg = min(seg, 3 if re >= .035 else 2)
    re = min(re, h * .5); rb = min(rb, h * .5); R = []
    if rb > 0: R += [(rb * (1 - sin(a * pi / 2 / seg)), rb * (1 - cos(a * pi / 2 / seg))) for a in range(seg + 1)]
    else: R.append((0, 0))
    R += [(0, rb + (h - rb - re) * (i + 1) / (mid + 1)) for i in range(mid)]
    if re > 0: R += [(re * (1 - cos(a * pi / 2 / seg)), h - re * (1 - sin(a * pi / 2 / seg))) for a in range(seg + 1)]
    else: R.append((0, h))
    rings = [[Vector((*(p - q * t), z)) for p, q in zip(o, N)] for t, z in R]
    X, Y = [p.x for p in o], [p.y for p in o]; hx, hy = (max(X) - min(X)) / 2, (max(Y) - min(Y)) / 2; c = Vector(((max(X) + min(X)) / 2, (max(Y) + min(Y)) / 2))
    if cap is None: cap = .12 if min(hx, hy) > .2 else 0
    if cap:                                       # extra rings keep the baked occlusion near the rim
        for t in (cap, cap * 2):
            if t < min(hx, hy) * .85: rings.append([Vector((c.x + (p.x - c.x) * (1 - t / hx), c.y + (p.y - c.y) * (1 - t / hy), h)) for p in rings[-1 if t == cap else -2]])
    return loft(rings, m, **k)


def box(w, d, h, m, r=.1, re=.04, seg=3, cs=4, **k): return slab(rr(w, d, min(r, w * .499, d * .499), cs), h, m, re, seg=seg, **k)


def sup(size, m, e1=3.2, e2=2.6, n=7, **k):
    """puffy cushion / ellipsoid (e1 = e2 = 2), origin at its centre"""
    n = max(ql(n, 3), 7 if max(size) > .9 else 5 if max(size) > .4 else 3); sx, sy, sz = [s / 2 for s in size]; V = []; F = []; idx = {}
    def vert(p):
        key = tuple(round(c, 5) for c in p)
        if key not in idx:
            q = [math.tan(c * pi / 4) for c in p]
            f = ((abs(q[0]) ** e1 + abs(q[1]) ** e1) ** (e2 / e1) + abs(q[2]) ** e2) ** (1 / e2)
            idx[key] = len(V); V.append((q[0] / f * sx, q[1] / f * sy, q[2] / f * sz))
        return idx[key]
    for ax in range(3):
        for s in (-1, 1):
            for i in range(n):
                for j in range(n):
                    q = []
                    for a, b in ((0, 0), (1, 0), (1, 1), (0, 1)):
                        u, v = -1 + 2 * (i + a) / n, -1 + 2 * (j + b) / n
                        p = [0, 0, 0]; p[ax] = s; p[(ax + 1) % 3] = u; p[(ax + 2) % 3] = v; q.append(vert(p))
                    F.append(q)
    return emit(V, F, m, **k)


def pad(size, m, r=.3, crown=.3, flat_back=False, cs=5, **k):
    """upholstered pad: rounded-rectangle plan, full round edge, domed faces; origin at its centre"""
    w, d, h = size; o = rr(w, d, min(r, w * .499, d * .499), max(9, round(cs / QL[0]))); N = _norms(o); H = h / 2; e = H * (1 - crown); R = []
    def lid(sg):
        out = []
        for f in (.38, .7, 1): out.append([Vector((p.x * (1 - f), p.y * (1 - f), sg * (e + (H - e) * (1 - (1 - f) ** 2)))) for p in top])
        return out
    side = [radians(a) for a in (-90, -58, -25, 25, 58, 90)]
    rg = [[Vector((*(p - q * (e * .95 * (1 - cos(a)))), e * sin(a))) for p, q in zip(o, N)] for a in side]
    top = [Vector((v.x, v.y)) for v in rg[-1]]
    return loft(lid(-1)[::-1] + rg + lid(1), m, caps=(False, False), **k)


def ball(r, m, at=(0, 0, 0), n=6, **k):
    s = (r * 2,) * 3 if not hasattr(r, '__len__') else [2 * x for x in r]
    return sup(s, m, 2, 2, n, at=at, **k)


def lathe(prof, m, n=24, seg=3, sc=(1, 1), step=0, **k):
    """profile of (radius, z[, fillet]) from bottom to top"""
    n = ql(n, 8, 2); seg = ql(seg, 2)
    P = fillet([(p[0], p[1], p[2] if len(p) > 2 else 0) for p in prof], seg, False)
    if step:
        Q = [P[0]]
        for a, b in zip(P, P[1:]): c = max(1, round((b - a).length / step)); Q += [a.lerp(b, i / c) for i in range(1, c + 1)]
        P = Q
    return loft([[Vector((max(p.x, 0) * cos(2 * pi * i / n) * sc[0], max(p.x, 0) * sin(2 * pi * i / n) * sc[1], p.y)) for i in range(n)]
                 for p in P], m, caps=(P[0].x > 1e-4, P[-1].x > 1e-4), **k)


def cyl(r, h, m, re=.04, n=20, r2=None, seg=3, **k):
    r2 = r if r2 is None else r2
    a = [(r2 - .13, h)] if r2 > .22 else []; a += [(r2 - .27, h)] if r2 > .4 else []
    b = [(r, 0)] if FAC[0] else [(0, 0), (r, 0, re)]
    return lathe(b + [(r2, h, re)] + a + [(0, h)], m, n, seg, **k)


def ring(R, r, m, n=28, k2=8, sc=1, **k):
    """torus in the xy plane, sc = squash of the tube along z"""
    n = ql(n, 10, 2); k2 = ql(k2, 6)
    return loft([[Vector(((R + r * cos(b)) * cos(a), (R + r * cos(b)) * sin(a), r * sc * sin(b)))
                  for b in [2 * pi * j / k2 for j in range(k2)]] for a in [2 * pi * i / n for i in range(n)]], m, closed_v=True, **k)


def curve(pts, res=6, closed=False):
    """Catmull-Rom through the points"""
    P = [Vector(p) for p in pts]; n = len(P); out = []
    for i in range(n if closed else n - 1):
        if closed: a, b, c, d = P[i - 1], P[i], P[(i + 1) % n], P[(i + 2) % n]
        else: b, c = P[i], P[i + 1]; a = P[i - 1] if i else b * 2 - c; d = P[i + 2] if i + 2 < n else c * 2 - b
        for k in range(res):
            t = k / res
            out.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    if not closed: out.append(P[-1])
    return out


def frames(P):
    n = len(P); Tn = [(P[min(i + 1, n - 1)] - P[max(i - 1, 0)]).normalized() for i in range(n)]
    u = Tn[0].orthogonal().normalized(); fr = []
    for i in range(n):
        if i: u = Tn[i - 1].rotation_difference(Tn[i]) @ u
        u = (u - Tn[i] * u.dot(Tn[i])).normalized(); fr.append((u, Tn[i].cross(u), Tn[i]))
    return fr


def tube(pts, r, m, n=10, res=5, cap=True, smooth=True, **k):
    """round-ended tube; r = number or function of 0..1"""
    n = ql(n, 5); res = ql(res, 2)
    P = curve(pts, res) if smooth else [Vector(p) for p in pts]; fr = frames(P); L = len(P) - 1
    rf = r if callable(r) else (lambda t: r); R = []
    def rg(c, u, v, q): return [c + (u * cos(2 * pi * j / n) + v * sin(2 * pi * j / n)) * q for j in range(n)]
    if cap:
        for a in (0, 45): R.append(rg(P[0] - fr[0][2] * rf(0) * cos(radians(a)), *fr[0][:2], rf(0) * sin(radians(a))))
    for i, p in enumerate(P): R.append(rg(p, *fr[i][:2], rf(i / L)))
    if cap:
        for a in (45, 0): R.append(rg(P[-1] + fr[-1][2] * rf(1) * cos(radians(a)), *fr[-1][:2], rf(1) * sin(radians(a))))
    return loft(R, m, caps=(not cap, not cap), **k)


def hose(pts, r, mats, n=12, turns=16, bulge=.18, sub=4):
    """corrugated striped hose"""
    P = curve(pts, 24); d = [0]
    for i in range(1, len(P)): d.append(d[-1] + (P[i] - P[i - 1]).length)
    tot = turns * sub; Q = []; j = 0
    for i in range(tot + 1):
        s = d[-1] * i / tot
        while j < len(d) - 2 and d[j + 1] < s: j += 1
        Q.append(P[j].lerp(P[j + 1], (s - d[j]) / max(1e-9, d[j + 1] - d[j])))
    fr = frames(Q)
    for t in range(turns):
        R = []
        for i in range(sub + 1):
            q = t * sub + i; rad = r * (1 - bulge + bulge * 1.6 * sin(pi * i / sub) ** .7); u, v, _ = fr[q]
            R.append([Q[q] + (u * cos(2 * pi * a / n) + v * sin(2 * pi * a / n)) * rad for a in range(n)])
        loft(R, mats[t % len(mats)], caps=(t == 0, t == turns - 1))


def sweep(path, section, m, closed=True, **k):
    """planar path (xy), section = CCW outline of (outward offset, z)"""
    P = [Vector(p) for p in path]
    if closed and sum(P[i - 1].x * P[i].y - P[i].x * P[i - 1].y for i in range(len(P))) < 0: P.reverse()
    N = _norms(P, closed)
    return loft([[Vector((*(p + q * s[0]), s[1])) for s in section] for p, q in zip(P, N)], m, closed_v=closed, **k)


def puff(outline, h, m, k=4, e=.75, c=(0, 0), flat=0, **kw):
    """pillow-like relief from a star-shaped outline, flat back at z=0"""
    c = Vector(c); R = [[Vector((*p, 0)) for p in outline]]
    for i in range(1, k + 1):
        a = i / k * pi / 2; s = max(cos(a), 0) ** e; s = flat + (1 - flat) * s; z = h * sin(a) ** e
        R.append([Vector((*(c + (Vector(p) - c) * s), z)) for p in outline])
    return loft(R, m, caps=(True, flat > 0), **kw)


def leaf(path, w, m, th=.02, fold=.25, res=4, shape=None, side=None, **k):
    P = curve(path, ql(res, 3)); L = len(P) - 1; R = []; fr = frames(P)
    shape = shape or (lambda t: sin(pi * min(1, t * .94 + .06) ** .75) ** .8)
    for i, p in enumerate(P):
        t = i / L; tn = fr[i][2]; s = Vector(side) if side else tn.cross(Vector((0, 0, 1)))
        s = (s - tn * s.dot(tn)); s = s.normalized() if s.length > 1e-4 else fr[i][0]; up = s.cross(tn)
        q = max(.004, w * shape(t)); f = fold * q; h = th * min(1, q / w * 3 + .1)
        R.append([p + s * x * q + up * z for x, z in ((-1, f), (-.5, f * .45 - h), (0, -h), (.5, f * .45 - h), (1, f), (.5, f * .45 + h), (0, h * .4), (-.5, f * .45 + h))])
    return loft(R, m, **k)


def heart(s=1):
    """evenly spaced outline, notch and tip kept"""
    n = 13 if s > .2 else 7; f = lambda t: Vector((16 * sin(t) ** 3, 13 * cos(t) - 5 * cos(2 * t) - 2 * cos(3 * t) - cos(4 * t) + 2)) * s / 32
    D = [f(pi * i / 300) for i in range(301)]; L = [0]
    for a, b in zip(D, D[1:]): L.append(L[-1] + (b - a).length)
    half = [D[min(range(301), key=lambda q: abs(L[q] - L[-1] * k / n))] for k in range(n + 1)]
    return half + [Vector((-p.x, p.y)) for p in half[-2:0:-1]]


def circle(r, n=24, a0=0, sx=1):
    n = ql(n, 8, 2); return [Vector((r * cos(a0 + 2 * pi * i / n) * sx, r * sin(a0 + 2 * pi * i / n))) for i in range(n)]


def smile(w, h, m, r=.03, at=(0, 0, 0), **k):
    """smile in facade space"""
    tube([(-w / 2, 0, 0), (-w * .27, -h * .78, 0), (0, -h, 0), (w * .27, -h * .78, 0), (w / 2, 0, 0)], r, m, n=8, res=4, at=at, **k)


def face(w, m='navy', at=(0, 0, 0), eye=.09, cheeks='pink', z=.02):
    """eyes, cheeks, smile in facade space; w = distance between the eyes"""
    with T(at):
        for s in (-1, 1):
            ball((eye * .78, eye, z + .02), m, (s * w / 2, 0, 0), n=5)
            ball((eye * .27, eye * .27, .015), 'white', (s * w / 2 + eye * .22, eye * .38, z + .017), n=3)
            if cheeks: ball((eye * .8, eye * .5, z), cheeks, (s * w * .86, -eye * 1.55, 0), n=4)
        smile(w * .62, eye * 1.05, m, eye * .22, (0, -eye * .9, z * .6))


def bone(a, b, r, m='cream', knob=1.55):
    a, b = Vector(a), Vector(b); tube([a, (a + b) / 2, b], lambda t: r * (1 + .35 * abs(2 * t - 1) ** 3), m, n=10, res=3)
    ax = (b - a).normalized(); s = ax.cross(Vector((0, 1, 0))).normalized()
    for p in (a, b):
        if r > .037:
            for q in (-1, 1): ball(r * knob * .82, m, p + s * r * .62 * q, n=3)
        else: ball(r * knob, m, p, n=4)


def caster(x, y, r=.09, m='grey_dark'):
    ball((r * .8, r, r), m, (x, y, r), n=5)


def apply_mods(o):
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    o.modifiers.clear(); o.data = me


# ---------------------------------------------------------------- props
SEAT = .43            # contact height of Sit_Chair_Idle with the character root on the floor
LIFT = .24            # chair_doctor: root is raised by this
SIT_Y = -.62          # root of a sitting character, in front of the chair centre (glTF: +0.62 along the chair's +Z)


def desk():
    top = 1.0
    slab(rr(3.2, 1.5, .34, 7), .15, 'wood', .065, .05, seg=4, at=(0, 0, top - .15))
    for s in (-1, 1):
        box(.92, 1.2, .76, 'sand', .13, .05, at=(s * 1.03, 0, .1))
        for y in (-.42, .42): cyl(.1, .14, 'wood_dark', .03, 12, at=(s * 1.03 - .28, y, 0)); cyl(.1, .14, 'wood_dark', .03, 12, at=(s * 1.03 + .28, y, 0))
        for f in (-1, 1):                       # drawers on both sides, so that the desk reads from any camera
            with T((s * 1.03, 0, 0), (0, 0, 0 if f < 0 else 180)):
                with facade((0, -.575, 0)):
                    for i, (z, h) in enumerate(((.16, .36), (.55, .27))):
                        with T((0, z + h / 2, 0)):
                            slab(rr(.76, h, .09), .075, 'cream', .035)
                            ball((.085, .06, .065), 'teal' if s < 0 else 'coral', (0, 0, .1), n=5)
    box(1.3, .1, .56, 'wood', .04, .03, at=(0, -.4, .26))
    with facade((0, -.44, .52)): puff(heart(.36), .06, 'coral')
    with T((0, 0, top)):
        box(1.25, .62, .025, 'aqua', .1, .012, at=(0, .32, -.004))
        # computer, screen towards the doctor (+Y)
        with T((-1.0, -.1, 0), (0, 0, 155)):
            slab(circle(.27, 24, sx=1.2), .06, 'grey_light', .025)
            tube([(0, .02, .04), (0, .06, .2), (0, .04, .36)], .075, 'grey_light', n=10)
            with T((0, 0, .56), (-8, 0, 0)):
                sup((1.02, .3, .74), 'white', 4, 3, 8, at=(0, .08, 0))
                with facade((0, -.03, 0)):
                    slab(rr(.98, .7, .14), .08, 'white', .04)
                    slab(rr(.82, .54, .08), .012, 'glow_sky', .008, at=(0, 0, .075))
                    puff(heart(.26), .03, 'coral', at=(-.2, .02, .084))
                    for i, w in enumerate((.26, .18, .24)): slab(rr(w, .05, .02, 2), .014, 'white', .006, seg=1, at=(.2 - (.26 - w) / 2, .12 - i * .11, .084))
                with T((0, .215, 0), (-90, 0, 0)): cyl(.13, .03, 'aqua', .012, 20, at=(0, 0, 0))
        with T((-.12, .33, .02), (0, 0, 4)):
            box(.72, .27, .05, 'white', .06, .02)
            for j in range(3):
                for i in range(4): slab(rr(.14, .06, .02, 2), .025, 'grey_light' if (i + j) % 3 else 'aqua', .01, 0, seg=1, at=(-.25 + i * .167, -.075 + j * .075, .045))
        ball((.07, .1, .05), 'white', (.42, .34, .04), n=5)
        mug('coral', (.62, -.3, 0), 200)
        # papers and pencil
        for i, (a, c) in enumerate(((8, 'white'), (-5, 'cream'), (3, 'white'))): box(.46, .6, .022, c, .03, .009, 2, 2, at=(1.12, .2, .022 * i), rot=(0, 0, a))
        for i in range(4): box(.3 if i % 3 else .2, .035, .008, 'sky' if i else 'pink', .015, .004, 1, 2, at=(1.12 - (0 if i % 3 else .05), .37 - .11 * i, .066), rot=(0, 0, 3))
        with T((1.32, .12, .1), (0, 90, 62)): pencil('yellow')
        # pencil pot
        with T((1.2, -.42, 0)):
            lathe([(0, 0), (.115, 0, .03), (.13, .24, .02), (.1, .24, .01), (.1, .1), (0, .1)], 'lilac', 18, 2)
            for a, c, r in ((20, 'orange', 12), (150, 'green', 14), (265, 'blue', 11)):
                with T((.045 * cos(radians(a)), .045 * sin(radians(a)), .3), (r * sin(radians(a)) * -1, r * cos(radians(a)), 0)): pencil(c, .34)
        apple((-.3, -.42, 0))


def mug(c, at, a=0):
    with T(at, (0, 0, a)):
        lathe([(0, 0), (.115, 0, .03), (.125, .24, .018), (.095, .24, .015), (.095, .17, 0), (0, .17)], c, 20, 2)
        cyl(.094, .012, 'wood_dark', .004, 16, seg=1, at=(0, 0, .17))
        tube([(.11, 0, .19), (.2, 0, .185), (.2, 0, .075), (.11, 0, .06)], .024, c, n=8, res=4)


def pencil(c, l=.42):
    lathe([(0, -l / 2), (.026, -l / 2, .01), (.026, l / 2 - .08), (0, l / 2)], c, 8, 1)
    lathe([(.0, l / 2 - .032), (.0105, l / 2 - .031), (0, l / 2 + .003)], 'navy', 6, 1)


def apple(at):
    with T(at):
        lathe([(0, .02), (.05, 0, .03), (.12, .06, .06), (.13, .16, .07), (.05, .2, .03), (0, .165)], 'red', 18, 4)
        tube([(0, 0, .16), (.01, 0, .22), (.03, 0, .26)], .012, 'wood_dark', n=6, res=2)
        leaf([(.02, 0, .22), (.09, 0, .26), (.15, 0, .24)], .04, 'green', .01, res=3)


def chair_doctor():
    top = SEAT + LIFT
    for i in range(5):
        a = 2 * pi * i / 5 + pi / 2; c, s = cos(a), sin(a)
        tube([(0, 0, .21), (c * .25, s * .25, .185), (c * .46, s * .46, .15)], lambda t: .062 - .018 * t, 'grey_light', n=8, res=3)
        caster(c * .48, s * .48, .085)
    lathe([(0, .14), (.12, .14, .03), (.11, .28, .04), (.065, .3, .02), (.065, top - .15), (.2, top - .12, .03), (.2, top - .08), (0, top - .08)], 'grey', 16)
    pad((1.12, .84, .24), 'teal', .32, at=(0, 0, top - .105))
    pad((1.0, .72, .12), 'teal_dark', .28, 0, at=(0, 0, top - .19))
    tube([(0, .2, top - .16), (0, .47, top - .1), (0, .51, top + .1), (0, .48, top + .3)], .062, 'grey_light', n=8)
    with T((0, .375, top + .39), (-6, 0, 0)):
        with facade(): pad((1.06, .7, .24), 'teal', .27)
        with facade((0, .06, 0)): pad((.94, .58, .16), 'teal_dark', .24, .1)


def chair_patient():
    top = SEAT + .01
    for sx in (-1, 1):
        for sy in (-1, 1):
            tube([(sx * .4, sy * .26, top - .14), (sx * .47, sy * .35, .05)], lambda t: .072 - .02 * t, 'wood', n=10, res=1)
        tube([(sx * .42, .3, top - .16), (sx * .45, .4, top + .15), (sx * .42, .46, top + .5)], .06, 'wood', n=10, res=4)
    slab(rr(1.12, .82, .25), .1, 'wood', .045, at=(0, 0, top - .2))
    pad((1.12, .82, .21), 'coral', .27, at=(0, 0, top - .095))
    with T((0, .385, top + .42), (-7, 0, 0)):
        with facade():
            pad((1.14, .58, .25), 'coral', .25)
            
            for x in (-.26, 0, .26): ball((.045, .045, .03), 'yellow', (x, 0, .125 - abs(x) * .06), n=4)


def bench():
    top = SEAT + .01
    for x in (-1.27, 1.27):
        tube([(x, -.42, .055), (x, -.3, .06), (x, 0, .1), (x, .3, .06), (x, .5, .055)], .06, 'grey_light', n=10, res=3)
        tube([(x, 0, .1), (x, .02, top - .2)], .07, 'grey_light', n=10, res=1)
        tube([(x, .1, top - .2), (x, .36, top - .12), (x, .48, top + .15), (x, .5, top + .45)], .055, 'grey_light', n=10)
        for y in (-.42, .5): ball((.09, .09, .05), 'grey_dark', (x, y, .045), n=4)
    with T((0, .02, top - .2), (0, 90, 0)): box(.13, .3, 3.62, 'grey_light', .055, .05, at=(0, 0, -1.81))
    for x, c in ((-1.27, 'aqua'), (0, 'yellow'), (1.27, 'coral')):
        pad((1.23, .84, .22), c, .27, at=(x, 0, top - .1))
        with T((x, .38, top + .42), (-7, 0, 0)):
            with facade(): pad((1.23, .64, .23), c, .27)
    with T((0, .48, top + .4), (0, 90, 0)): cyl(.05, 3.2, 'grey_light', .03, 10, at=(0, 0, -1.6))


def exam_bed():
    # head at the back (+Y), step at the foot (front)
    with T((0, .25, 0)):
        for y in (-1.0, 1.0):
            box(1.3, 1.0, .5, 'mint', .16, .05, at=(0, y, .1))
            box(1.12, .84, .12, 'grey_dark', .12, .03, at=(0, y, 0))
            for s in (-1, 1):
                with T((0, y, 0), (0, 0, 90 * s)):
                    with facade((0, -.63, .35)):
                        slab(rr(.8, .34, .09), .06, 'white', .03); ball((.13, .035, .045), 'teal', (0, .06, .07), n=5)
        with facade((0, -1.49, .35)): slab(rr(.98, .34, .09), .06, 'white', .03); ball((.16, .035, .045), 'teal', (0, .06, .07), n=5)
        slab(rr(1.92, 3.4, .28, 6), .14, 'white', .06, at=(0, 0, .58))
        pad((1.88, 2.3, .33), 'teal', .26, .12, at=(0, -.54, .83))
        with T((0, .56, .8), (17, 0, 0)):
            pad((1.88, 1.2, .31), 'teal', .26, .12, at=(0, .56, .05))
            box(1.02, 1.1, .03, 'cream', .03, .012, 2, 2, at=(0, .55, .185))
            pad((1.2, .62, .3), 'pink', .26, .4, at=(0, .72, .3))
        # paper sheet, draped over the foot end
        P = curve([(0, .62, .99), (0, .1, 1.0), (0, -1.2, .995), (0, -1.58, .975), (0, -1.735, .87), (0, -1.75, .64)], 5)
        loft([[Vector((x * .51, p.y, p.z + z)) for x, z in ((-1, -.012), (1, -.012), (1, .012), (-1, .012))] for p in P], 'cream')
        # paper roll on brackets
        with T((0, 1.76, 1.02), (0, 90, 0)):
            cyl(.17, 1.24, 'white', .035, 24, at=(0, 0, -.62)); cyl(.07, 1.42, 'grey', .03, 12, at=(0, 0, -.71))
        for s in (-1, 1): tube([(s * .72, 1.62, .66), (s * .72, 1.76, .72), (s * .72, 1.76, 1.02)], .055, 'coral', n=8, res=3)
    with T((0, -1.68, 0)):
        box(1.2, .6, .1, 'yellow', .13, .045, at=(0, 0, .24)); box(1.0, .42, .035, 'grey_dark', .09, .015, 2, 3, at=(0, 0, .33))
        for x in (-.46, .46): box(.13, .48, .27, 'orange', .05, .03, 2, 3, at=(x, 0, 0))


def bottle(kind, c, at, cap='white', s=1):
    with T(at, sc=s):
        if kind == 0:   # round flask
            lathe([(0, 0), (.1, 0, .06), (.15, .13, .1), (.05, .25, .04), (.05, .33)], c, 14, 3); cyl(.065, .07, cap, .02, 10, seg=2, at=(0, 0, .32))
        elif kind == 1:  # tall bottle with label
            lathe([(0, 0), (.095, 0, .03), (.095, .3, .06), (.045, .36, .02), (.045, .4)], c, 14, 3); cyl(.06, .08, cap, .02, 10, seg=2, at=(0, 0, .39))
            cyl(.1, .12, 'cream', .01, 14, seg=1, at=(0, 0, .09))
        elif kind == 2:  # squat jar
            cyl(.125, .2, c, .04, 14); cyl(.135, .07, cap, .025, 14, seg=2, at=(0, 0, .19)); cyl(.13, .085, 'cream', .01, 14, seg=1, at=(0, 0, .06))
        elif kind == 3:  # pill box
            box(.24, .16, .24, c, .04, .025, 2, 3); box(.25, .17, .06, cap, .04, .015, 1, 3, at=(0, 0, .08))


def cabinet():
    W, D, H = 1.9, .74, 2.4
    for x in (-.72, .72):
        for y in (-.22, .22): cyl(.085, .14, 'wood', .03, 12, r2=.1, at=(x, y, 0))
    box(W, D, .84, 'mint', .14, .06, at=(0, 0, .1))
    box(W + .08, D + .07, .1, 'white', .16, .04, at=(0, 0, .9))
    with facade((0, -D / 2 + .01, 0)):
        for s in (-1, 1):
            slab(rr(.84, .68, .12), .06, 'white', .03, at=(s * .455, .52, 0))
            ball((.06, .06, .06), 'coral', (s * .13, .6, .09), n=5)
    # glazed upper part
    y0, y1 = 1.0, H - .06
    with facade((0, D / 2, 0)):
        slab(rr(W - .08, y1 - y0, .2), .08, 'sky', .02, at=(0, (y0 + y1) / 2, 0))
        slab(rr(W - .26, y1 - y0 - .14, .14), .012, 'glow_sky', 0, at=(0, (y0 + y1) / 2, .08))
        sec = rr(.12, D - .02, .045, 3)
        sweep([p + Vector((0, (y0 + y1) / 2)) for p in rr(W - .14, y1 - y0 - .06, .2, 5)], [s + Vector((0, D / 2)) for s in sec], 'mint')
    box(W + .06, D + .05, .12, 'teal', .15, .05, at=(0, 0, H - .1))
    z = [1.09, 1.68]
    box(W - .24, D - .22, .06, 'white', .04, .02, 2, 2, at=(0, .06, 1.62))
    row = [[(0, 'coral', 'white', 1.15), (1, 'teal', 'yellow', 1.05), (2, 'yellow', 'coral', 1.1), (1, 'purple', 'white', 1), (0, 'green', 'cream', 1.1)],
           [(2, 'lilac', 'purple', 1.1), (0, 'blue', 'white', 1.05), (3, 'orange', 'white', 1.2), (0, 'pink', 'coral', 1.15), (1, 'green', 'white', .98)]]
    for r, zz in zip(row, z):
        for i, (k, c, cp, s) in enumerate(r): bottle(k, c, (-.66 + i * .33, -.08 + (.05 if i % 2 else 0), zz), cp, s * 1.12)
    with facade((0, -D / 2 + .035, 0)):
        for s in (-1, 1):
            c = (s * .425, (y0 + y1) / 2 - .005, 0)
            sweep([p + Vector(c[:2]) for p in rr(.74, 1.12, .14, 5)], rr(.085, .07, .03, 3), 'white')
            for x, y, l, w in ((-.1, .16, .5, .085), (.05, .1, .5, .035)): slab(rr(w, l, w * .45, 3), .012, 'glass', .004, 0, seg=1, at=(c[0] + x, c[1] + y, .0), rot=(0, 0, -32))
            tube([(s * .1, 1.5, .03), (s * .1, 1.53, .075), (s * .1, 1.77, .075), (s * .1, 1.8, .03)], .026, 'coral', n=8, res=3)
        with T((0, H - .04, .02)): pass


def sink():
    W, D = 1.5, .95
    box(1.24, .72, .7, 'mint', .16, .05, at=(0, .06, .1)); box(1.08, .58, .14, 'grey_dark', .1, .03, at=(0, .06, 0))
    with facade((0, -.295, .46)):
        for s in (-1, 1): slab(rr(.52, .54, .11), .055, 'white', .028, at=(s * .29, 0, 0)); ball((.045, .045, .045), 'teal', (s * .09, .1, .08), n=5)
    # basin: one continuous porcelain skin, outside -> rim -> bowl
    def r_(w, d, r, z, dy=0): return [Vector((p.x, p.y + dy, z)) for p in rr(w, d, r, 6)]
    loft([r_(1.2, .7, .18, .72), r_(1.36, .84, .24, .75), r_(1.47, .92, .28, .82), r_(W, D, .3, .9), r_(W, D, .3, .97), r_(1.48, .93, .29, 1.005), r_(1.43, .88, .27, 1.02),
          r_(1.14, .58, .2, 1.02, -.09), r_(1.09, .53, .19, 1.005, -.09), r_(1.05, .49, .18, .96, -.09), r_(.92, .4, .16, .87, -.09), r_(.5, .2, .09, .84, -.09)], 'white')
    slab(rr(1.02, .47, .17, 5), .01, 'sky', .004, seg=1, at=(0, -.09, .925))
    tube([(0, .33, 1.0), (0, .33, 1.24), (0, .26, 1.36), (0, .1, 1.36), (0, .03, 1.27)], .06, 'grey', n=12, res=5)
    cyl(.1, .05, 'grey', .02, 16, at=(0, .33, 1.01))
    for s, c in ((-1, 'coral'), (1, 'blue')):
        cyl(.05, .1, 'grey', .02, 10, at=(s * .24, .33, 1.01)); sup((.17, .17, .09), c, 2.6, 2.4, 5, at=(s * .24, .33, 1.14))
    # splash-back and mirror
    with facade((0, .475, 0)):
        slab(fillet([(-.7, .2, .05), (.7, .2, .05), (.7, 1.62, .3), (-.7, 1.62, .3)], 6), .07, 'aqua', .03)
        with T((0, 1.88, .02)):
            sweep(circle(.56, 36), rr(.13, .13, .055, 3), 'coral', at=(0, 0, .06)); cyl(.55, .06, 'sky', .02, 36)
            for x, w in ((-.13, .1), (.05, .045)): slab(rr(w, .62, .02, 2), .012, 'white', .005, seg=1, at=(x, .03, .056), rot=(0, 0, -32))
    with T((.56, .28, 1.02)):       # soap
        sup((.2, .16, .26), 'pink', 3, 3, 5, at=(0, 0, .125)); cyl(.035, .09, 'white', .01, 10, seg=1, at=(0, 0, .24)); tube([(.01, 0, .34), (-.02, -.05, .345), (-.03, -.1, .325)], .03, 'white', n=8, res=2)
    ball((.12, .08, .045), 'yellow', (-.58, .24, 1.055), n=5)
    tube([(.75, -.22, .8), (.85, -.22, .8), (.85, .22, .8), (.75, .22, .8)], .028, 'grey', n=8, res=3)   # towel rail
    slab(rr(.09, .32, .04, 3), .46, 'yellow', .035, at=(.85, 0, .4)); slab(rr(.1, .33, .045, 3), .07, 'white', .01, seg=1, at=(.85, 0, .5))


def wavy(w, waves, amp, th, n=6, taper=.25):
    f = lambda t: amp * sin(t * waves * 2 * pi)
    N = int(waves * n) + 1; a = [Vector((-w / 2 + w * i / (N - 1), f(i / (N - 1)) - th / 2)) for i in range(N)]
    return a + [Vector((p.x, p.y + th)) for p in reversed(a)]


def screen_fold():
    pw, h = .98, 2.05; a = radians(24)
    cx = [(-pw / 2 - cos(a) * pw / 2 - .02, -sin(a) * pw / 2, 24), (0, 0, 0), (pw / 2 + cos(a) * pw / 2 + .02, -sin(a) * pw / 2, -24)]
    for i, (x, y, r) in enumerate(cx):
        with T((x, y + .1, 0), (0, 0, r)):
            path = rr(pw - .1, h - .24, .2, 6)
            with facade((0, 0, .18 + (h - .24) / 2)): sweep(path, circle(.052, 10), 'white')
            slab(wavy(pw - .17, 4, .028, .035), h - .48, 'aqua' if i != 1 else 'cream', .012, seg=1, at=(0, 0, .3))
            c = 'yellow' if i != 1 else 'coral'
            for f in (-1, 1):
                with T(rot=(0, 0, 0 if f < 0 else 180)):
                    with facade((0, -.02, 1.35)):
                        if i == 1: puff(heart(.46), .07, c)
                        else: puff(star(.24, .14), .07, c)
            for s in (-1, 1):
                if (i == 1) or (s == (-1 if i == 0 else 1)):
                    q = s * (pw / 2 - .05)
                    tube([(q, -.2, .13), (q, 0, .18), (q, .2, .13)], .042, 'grey_light', n=8, res=3)
                    for y in (-.2, .2): caster(q, y, .075, 'teal')
            for z in (.6, 1.5):
                if i < 2: cyl(.045, .14, 'grey', .02, 10, seg=2, at=(pw / 2 + .005, 0, z))


def star(R, r, n=5, seg=3):
    k = pi / n
    return fillet([((R if i % 2 == 0 else r) * cos(pi / 2 + i * k), (R if i % 2 == 0 else r) * sin(pi / 2 + i * k), R * .16) for i in range(2 * n)], seg)


def fine(n): return int(round(n / QL[0]))


def deflator():
    """The hero: a smiling boiler that lets the air out of balloon-heads."""
    # base with chunky feet
    for x in (-.95, .95):
        for y in (-.68, .68): ball((.2, .2, .13), 'navy', (x, y, .12), n=6)
    slab(rr(2.5, 1.95, .55, 7), .2, 'teal_dark', .085, .07, seg=4, at=(0, 0, .14))
    slab(rr(2.26, 1.72, .46, 7), .1, 'teal', .045, .0, seg=3, at=(0, 0, .32))
    tk = Vector((-.2, .12, 0))
    with T(tk):
        # boiler
        lathe([(0, .4), (.7, .4, .08), (.84, .56, .1), (.93, 1.05, .5), (.9, 1.62, .45), (.62, 2.02, .3), (.3, 2.16, .1), (0, 2.18)], 'yellow', 44, 6, step=.27)
        with T((0, 0, 1.12), (0, 0, 62)):         # sticking plaster on its flank
            with facade((0, -.925, 0)):
                with T(rot=(0, 0, 28)):
                    bend = lambda v: (v.x, v.y, v.z - (v.x * v.x) * .5)
                    for a in (0, 90): slab(rr(.62, .2, .098, 5), .05, 'peach', .022, at=(0, 0, .006 * (a > 0)), rot=(0, 0, a), deform=lambda v: (v.x, v.y, v.z - v.x * v.x * .4), cap=.1)
                    slab(rr(.2, .2, .04, 3), .03, 'cream', .012, at=(0, 0, .046))
                    for x, y in ((.2, 0), (-.2, 0), (0, .2), (0, -.2)): ball((.022, .022, .012), 'sand', (x, y, .036), n=3)
        lathe([(.6, .38), (.84, .4, .06), (.9, .6, .04), (.92, .72, .03), (.6, .72)], 'orange', 40, 3)
        for i in range(12):
            a = 2 * pi * (i + .5) / 12; ball(.052, 'cream', (.9 * cos(a), .9 * sin(a), .58), n=4)
        lathe([(.3, 2.06), (.44, 2.08, .04), (.4, 2.2, .04), (.2, 2.2)], 'coral', 28, 3)
        # gauge = its face
        with T((0, -.93, 1.3), (-9, 0, 0)):
            with facade((0, .12, 0)):
                cyl(.68, .2, 'coral', .06, 40, r2=.72)
                sweep(circle(.66, fine(44)), rr(.17, .2, .075, fine(3)), 'coral', at=(0, 0, .2))
                cyl(.61, .23, 'cream', .01, 40, seg=1)
                cols = ['green', 'green', 'yellow', 'yellow', 'orange', 'orange', 'red']
                for i, c in enumerate(cols):
                    a0, a1 = radians(200 - i * 220 / 7 - 1.8), radians(200 - (i + 1) * 220 / 7 + 1.8)
                    o = [Vector((.555 * cos(a0 + (a1 - a0) * k / 5), .555 * sin(a0 + (a1 - a0) * k / 5))) for k in range(6)] + \
                        [Vector((.405 * cos(a1 + (a0 - a1) * k / 5), .405 * sin(a1 + (a0 - a1) * k / 5))) for k in range(6)]
                    slab(o, .035, c, .014, 0, seg=2, at=(0, 0, .22))
                # eyes, cheeks and grin
                for s in (-1, 1):
                    ball((.092, .125, .04), 'navy', (s * .22, .05, .235), n=6); ball((.033, .038, .02), 'white', (s * .22 + .03, .105, .268), n=4)
                    ball((.075, .05, .025), 'pink', (s * .35, -.13, .23), n=5)
                o = fillet([(-.2, -.17, .035), (-.12, -.35, .1), (.12, -.35, .1), (.2, -.17, .035)], 4)
                slab(o, .03, 'navy', .012, 0, seg=2, at=(0, 0, .222)); ball((.085, .05, .02), 'coral', (0, -.295, .25), n=5)
            pv = (0, -.13, -.0)
            with child('deflator_needle', pv):
                with facade(pv):
                    with T(rot=(0, 0, 38)):
                        slab(fillet([(-.055, 0, .03), (.055, 0, .03), (.022, .5, .02), (-.022, .5, .02)], 3), .045, 'red', .018, seg=2, at=(0, 0, .02))
                    ball((.095, .095, .085), 'red', (0, 0, .03), n=6)
        # three bulbs on the crown
        for i, (a, c) in enumerate(((-34, 'coral'), (0, 'yellow'), (34, 'green'))):
            with T((0, -.32, 1.72)):
                x, z = .86 * sin(radians(a)), .86 * cos(radians(a)) - .29
                with T((x, 0, z), (14, a * .75, 0)):
                    cyl(.15, .13, 'teal_dark', .035, fine(16), at=(0, 0, -.12))
                    ring(.115, .03, 'cream', fine(16), 7, at=(0, 0, .015))
                    with child('deflator_bulb_%d' % (i + 1), (0, 0, 0)):
                        lathe([(0, 0), (.09, 0, .02), (.105, .07, .05), (.15, .19, .1), (.1, .32, .08), (0, .34)], 'glow_' + c, fine(16), 4)
        # side valve wheel
        with T((-.86, -.38, .98), (0, -90, 24)):
            cyl(.06, .16, 'grey', .02, 12, at=(0, 0, 0))
            with T((0, 0, .15)):
                ring(.17, .042, 'red', 24, 8); ball((.06, .06, .05), 'yellow', n=4)
                for k in range(3): tube([(cos(k * 2.094) * .03, sin(k * 2.094) * .03, 0), (cos(k * 2.094) * .16, sin(k * 2.094) * .16, 0)], .028, 'red', n=6, res=1, cap=False)
    # gramophone horn at the back right
    tube([(.35, .35, 1.7), (.55, .42, 1.95), (.6, .45, 2.2)], .1, 'orange', n=14, res=4)
    with T((.6, .45, 2.2), (32, 20, 0)):
        lathe([(0, -.06), (.1, -.06), (.115, .12), (.17, .32), (.29, .5), (.47, .62), (.535, .635, .02), (.52, .67, .02), (.44, .655), (.25, .54), (.12, .34), (.07, .16), (0, .14)], 'orange', fine(36), 4)
        ring(.525, .042, 'cream', fine(36), 8, at=(0, 0, .65)); ring(.125, .04, 'coral', 18, 8, at=(0, 0, 0))
        ball(.115, 'navy', (0, 0, .36), n=5)
    # accordion bellows, pumping vertically
    bx, by, bz = .92, .38, .42
    with T((bx, by, bz)):
        cyl(.36, .12, 'purple', .045, 26)
        with child('deflator_bellows', (0, 0, .12)):
            pr = [(0, .1)]; N = 5; hh = .78
            for i in range(N): pr += [(.235, .1 + hh * i / N, .02), (.36, .1 + hh * (i + .5) / N, .045)]
            pr += [(.235, .1 + hh, .02), (0, .1 + hh)]
            lathe(pr, 'lilac', fine(26), 2)
            cyl(.36, .12, 'purple', .045, fine(26), at=(0, 0, .1 + hh - .02))
            with facade((0, -.33, 0)): pass
            tube([(0, 0, hh + .16), (0, 0, hh + .3)], .06, 'grey_light', n=10, res=1); ball(.12, 'coral', (0, 0, hh + .37), n=6)
    # lever in a slotted console
    with T((.93, -.5, .4)):
        sup((.5, .62, .56), 'coral', 4, 3.2, 12, at=(0, 0, .2))
        with T((0, 0, .4)):
            slab(rr(.13, .4, .06, 4), .05, 'navy', .02, at=(0, 0, .05))
            with child('deflator_lever', (0, 0, -.08)):
                with T((0, 0, -.08), (-24, 0, 0)):
                    tube([(0, 0, 0), (0, 0, .62)], .05, 'grey_light', n=10, res=1); ball(.145, 'red', (0, 0, .7), n=7); ring(.06, .03, 'cream', 14, 6, at=(0, 0, .56))
        with facade((0, -.29, .2)): puff(star(.15, .085), .045, 'yellow')
    # striped hose with the soft suction cup
    hose([(-.62, .3, 1.75), (-.8, .34, 2.15), (-1.0, .2, 2.5), (-1.16, -.1, 2.35), (-1.17, -.36, 1.9), (-1.12, -.62, 1.35), (-1.1, -.72, 1.02)], .125, ['coral', 'cream'], 12, 18)
    with T((-.62, .3, 1.72), (0, -20, 0)): ring(.14, .055, 'teal', 20, 8, at=(0, 0, .06))
    with T((-1.1, -.72, 1.06), (16, 14, 0), 1.22):
        lathe([(0, .06), (.12, .06, .03), (.135, -.08, .03), (.1, -.14, .02), (.13, -.24, .05), (.235, -.36, .02), (.2, -.375, .01), (.09, -.26), (0, -.24)][::-1], 'purple', fine(26), 3)
        ring(.135, .04, 'yellow', 20, 8, at=(0, 0, .03))
    tube([(-.98, -.62, .4), (-1.0, -.64, .62), (-1.02, -.6, .82), (-1.03, -.62, .95)], .05, 'grey_light', n=8, res=3)


def deflator_pad():
    slab(circle(1.1, 48), .16, 'teal_dark', .06, .05, seg=4)
    lathe([(.7, .1), (1.02, .1, .03), (1.0, .25, .07), (.8, .25, .05), (.7, .15)], 'yellow', 48, 4)
    for i in range(8):          # candy stripes
        a0, a1 = 2 * pi * i / 8, 2 * pi * (i + .5) / 8; R = []
        prof = [(1.027, .1), (1.026, .17), (1.0, .235), (.96, .262), (.85, .262), (.8, .235), (.775, .19)]
        R = [[Vector((r * cos(a), r * sin(a), z)) for r, z in prof + [(.85, .1)]] for a in [a0 + (a1 - a0) * k / 5 for k in range(6)]]
        loft(R, 'coral')
    cyl(.74, .19, 'navy', .02, 40, seg=1)
    ring(.6, .055, 'glow_aqua', 40, 8, .7, at=(0, 0, .19))
    lathe([(0, .16), (.47, .16), (.46, .215, .03), (0, .27)], 'aqua', 36, 3)
    for i in range(6):
        a = pi * i / 3 + pi / 6; slab(rr(.2, .085, .042, 4), .03, 'teal_dark', .01, seg=1, at=(.29 * cos(a), .29 * sin(a), .225), rot=(0, 0, math.degrees(a)))
    ball((.12, .12, .05), 'yellow', (0, 0, .262), n=6)


def pot(r, h, m, band):
    lathe([(0, 0), (r * .68, 0, .05), (r * .92, h * .8, .03), (r, h * .8, .03), (r, h, .035), (r * .84, h, .025), (r * .8, h * .86), (0, h * .88)], m, 28, 3)
    cyl(r * .82, .03, 'wood_dark', .01, 20, seg=1, at=(0, 0, h * .85))
    if band: lathe([(r * .7, h * .3), (r * .787 + .012, h * .3, .012), (r * .86 + .012, h * .56, .012), (r * .7, h * .56)], band, 28, 2)


def plant_big():
    pot(.44, .58, 'coral', 'cream'); rnd = random.Random(4)
    for i in range(15):
        ring_ = 0 if i < 7 else (1 if i < 12 else 2); k = [7, 5, 3][ring_]; a = 2 * pi * (i + ring_ * .4) / k + rnd.uniform(-.12, .12)
        out = [.42, .32, .14][ring_]; h = [.98, 1.38, 1.7][ring_] + rnd.uniform(-.05, .05); L = [.62, .58, .5][ring_]
        c, s = cos(a), sin(a); r0 = .09
        p1 = Vector((c * out, s * out, h)); tube([(c * r0, s * r0, .48), (c * out * .55, s * out * .55, h * .68), p1], lambda t: .034 - .012 * t, 'green_dark', n=6, res=3)
        dr = [.42, .2, -.12][ring_]
        leaf([p1 - Vector((c * .02, s * .02, 0)), p1 + Vector((c * L * .4, s * L * .4, .1)), p1 + Vector((c * L * .8, s * L * .8, .02 - dr * .25)), p1 + Vector((c * L, s * L, -dr * .6))],
             .235 - ring_ * .015, 'green' if (i + ring_) % 3 else 'green_dark', .022, .3, 4, lambda t: max(0, sin(pi * (t * .97 + .03) ** .62)) ** .62)


def plant_small():
    """a smiling cactus"""
    with T(sc=1.0):
        pot(.27, .3, 'aqua', 'white')
        def cac(rx, h, at, n=9, m='green'):
            R = []; H = 8
            for i in range(H + 1):
                a = -pi / 2 + pi * i / H; q = max(cos(a), 0) ** .72; z = h / 2 + h / 2 * math.copysign(abs(sin(a)) ** .85, sin(a))
                R.append([Vector((cos(b) * rx * q * (1 + .055 * cos(n * b)), sin(b) * rx * q * (1 + .055 * cos(n * b)), z)) for b in [2 * pi * j / (n * 3) for j in range(n * 3)]])
            loft(R, m, at=at)
        cac(.21, .56, (0, 0, .2))
        with T((.17, 0, .44), (0, 38, 0)): cac(.085, .24, (0, 0, 0), 6)
        with T((-.17, .02, .5), (0, -42, 0)): cac(.075, .19, (0, 0, 0), 6)
        with facade((0, -.2, .5)): face(.16, eye=.036, z=.012)
        with T((.03, 0, .755), (0, 12, 0)):
            for i in range(6): a = i * pi / 3; ball((.062, .042, .024), 'pink', (cos(a) * .062, sin(a) * .062, .012), n=4, rot=(0, -20, math.degrees(a)))
            ball(.038, 'yellow', (0, 0, .025), n=4)


def water_cooler():
    box(.84, .8, .1, 'grey_dark', .16, .03)
    box(.88, .84, 1.08, 'white', .2, .07, 4, 5, at=(0, 0, .06))
    with facade((0, -.4, 0)):
        slab(rr(.68, .5, .12), .04, 'aqua', .02, at=(0, .82, 0)); slab(rr(.68, .36, .12), .045, 'mint', .022, at=(0, .32, 0))
        puff([Vector(p) for p in curve([(0, .15), (.05, .05), (.09, -.03), (.055, -.1), (0, -.12), (-.055, -.1), (-.09, -.03), (-.05, .05)], 3, True)], .035, 'blue', at=(0, .32, .04))
        for s, c in ((-1, 'coral'), (1, 'blue')):
            box(.1, .1, .14, 'grey', .04, .025, 2, 3, at=(s * .17, .9, .02)); box(.13, .06, .12, c, .028, .02, 2, 3, at=(s * .17, .975, .07)); cyl(.032, .1, 'grey', .015, 8, seg=1, at=(s * .17, .87, .11), rot=(90, 0, 0))
        box(.56, .07, .2, 'grey_dark', .03, .02, 2, 3, at=(0, .62, .0))
    cup((-.17, -.52, .655)); lathe([(.2, 1.1), (.3, 1.1, .03), (.27, 1.22, .03), (.15, 1.22)], 'aqua', 28, 3)
    lathe([(0, 1.17), (.13, 1.17, .02), (.15, 1.24, .04), (.345, 1.34, .1), (.355, 1.56, .03), (.335, 1.6, .02), (.355, 1.64, .03), (.35, 1.96, .12), (0, 1.99)], 'glass', 32, 4)
    lathe([(0, 1.18), (.11, 1.18, .02), (.13, 1.26, .04), (.315, 1.355, .09), (.32, 1.56, .03), (.305, 1.6, .02), (.32, 1.64, .02), (.32, 1.76), (0, 1.76)], 'glass_water', 28, 3)
    for x, y, z, r in ((.1, -.12, 1.5, .045), (-.08, -.16, 1.64, .035), (.02, -.1, 1.38, .03), (-.16, -.05, 1.46, .04)): ball(r, 'white', (x, y, z), n=4)
    with T((.47, .05, .62)):       # cup tube
        cyl(.1, .42, 'yellow', .03, 16); box(.1, .1, .1, 'grey', .03, .02, 2, 2, at=(-.05, 0, .15)); cyl(.075, .05, 'white', .015, 14, r2=.09, seg=2, at=(0, 0, -.05))


def cup(at):
    with T(at): lathe([(0, 0), (.055, 0, .012), (.075, .15, .01), (.06, .15), (.05, .03), (0, .03)], 'yellow', 14, 2)


def trash_bin():
    lathe([(0, 0), (.3, 0, .04), (.335, .1, .02), (0, .1)], 'grey_dark', 28, 2)
    lathe([(0, .05), (.3, .05, .04), (.385, .72, .03), (0, .72)], 'mint', 32, 3)
    lathe([(.2, .3), (.3345, .3, .01), (.352, .45, .01), (.2, .45)], 'white', 32, 2)
    ring(.385, .042, 'teal', 32, 8, at=(0, 0, .72)); lathe([(0, .72), (.37, .72), (.35, .84, .1), (.16, .93, .08), (0, .94)], 'teal', 32, 4)
    tube([(-.09, 0, .92), (-.07, 0, .99), (.07, 0, .99), (.09, 0, .92)], .03, 'yellow', n=8, res=3)
    box(.2, .2, .055, 'yellow', .06, .025, at=(0, -.36, .035))
    with facade((0, -.335, .375)): face(.2, eye=.05, cheeks=None, z=.02)


def wall_clock():
    with facade():
        cyl(.5, .1, 'teal', .035, 40); sweep(circle(.48, 44), rr(.12, .15, .055, 4), 'teal', at=(0, 0, .085)); cyl(.45, .11, 'white', .01, 36, seg=1)
        for i in range(12):
            a = i * pi / 6; big = i % 3 == 0
            ball((.045, .045, .02) if big else (.022, .022, .014), 'coral' if big else 'grey', (.36 * sin(a), .36 * cos(a), .11), n=4 if big else 3)
        for a, l, w, c, z in ((-58, .22, .05, 'navy', .115), (62, .31, .038, 'navy', .135)): slab(rr(w, l, w * .49, 3), .022, c, .009, seg=1, at=(sin(radians(a)) * l * .42, cos(radians(a)) * l * .42, z), rot=(0, 0, -a))
        ball((.05, .05, .03), 'yellow', (0, 0, .155), n=5)
        for s in (-1, 1): ball((.13, .13, .08), 'coral', (s * .33, .47, .07), n=5)   # alarm-clock ears


def poster(bg, frame):
    slab(rr(1.24, 1.54, .14, 5), .05, bg, .02); sweep(rr(1.22, 1.52, .15, 6), rr(.11, .11, .045, 3), frame, at=(0, 0, .055))


def wall_poster_a():
    with facade():
        poster('sky', 'white')
        o = [Vector(p) for p in curve([(0, .3), (.17, .37), (.34, .3), (.39, .1), (.33, -.1), (.28, -.33), (.19, -.42), (.1, -.33), (0, -.14), (-.1, -.33), (-.19, -.42), (-.28, -.33), (-.33, -.1), (-.39, .1), (-.34, .3), (-.17, .37)], 3, True)]
        puff(o, .13, 'white', 5, .55, (0, .06), at=(0, -.02, .05)); 
        face(.28, at=(0, .06, .17), eye=.06, z=.02)
        for x, y, r in ((-.42, .52, .09), (.44, .42, .07), (.4, -.5, .08), (-.44, -.42, .06)): puff(star(r, r * .5), .025, 'yellow', 3, at=(x, y, .05))


def wall_poster_b():
    with facade():
        poster('yellow', 'teal'); puff(heart(.92), .16, 'coral', 6, .6, at=(0, .0, .05)); face(.28, at=(0, .06, .205), eye=.06, z=.02)
        for x, y, r in ((-.42, .56, .15), (.45, -.54, .16), (.46, .57, .1), (-.45, -.56, .12)): puff(heart(r), .025, 'white', 3, at=(x, y, .05))


def wall_lamp():
  with T(sc=1.3):
    with facade():
        cyl(.19, .07, 'grey_light', .03, 24); ring(.19, .025, 'yellow', 24, 6, at=(0, 0, .035)); 
        tube([(0, 0, .05), (0, -.02, .2), (0, .05, .3), (0, .14, .31)], .045, 'grey_light', n=10)
    with T((0, -.31, .1)):
        lathe([(0, 0), (.1, 0, .03), (.13, .08, .02), (0, .08)], 'teal', 22, 3)
        lathe([(0, .07), (.11, .07, .03), (.24, .2, .12), (.2, .42, .12), (.1, .47, .04), (0, .47)], 'glow_yellow', 28, 4)


def door():
    W, H = 1.8, 2.7
    path = fillet([(W / 2, 0, 0), (W / 2, H, .42), (-W / 2, H, .42), (-W / 2, 0, 0)], 8, False)
    with facade():
        sweep(path, rr(.24, .46, .08, 4), 'teal', closed=False)
        sweep([Vector((p.x * 1.0, p.y)) for p in path], [v + Vector((.05, 0)) for v in rr(.07, .5, .03, 3)], 'aqua', closed=False)
    with facade(): sweep(path, [v + Vector((-.13, -.1)) for v in rr(.07, .05, .02, 2)], 'teal_dark', closed=False)
    w, h, th = 1.53, 2.55, .13; hx = -w / 2
    with child('door_leaf', (hx, 0, 0)):
        with facade((0, th / 2, 0)):
            o = fillet([(-w / 2, .03, .04), (w / 2, .03, .04), (w / 2, h, .28), (-w / 2, h, .28)], 4); O = []
            for a, b in zip(o, o[1:] + o[:1]): c = max(1, round((b - a).length / .2)); O += [a.lerp(b, t / c) for t in range(c)]
            N = _norms(O); C = Vector((0, 1.78)); re = .04; hole = [(p - C).normalized() * .33 + C for p in O]
            def rg(q, z): return [Vector((*p, z)) for p in q]
            ins = lambda t: [p - n_ * t for p, n_ in zip(O, N)]; mix = [a.lerp(b, .3) for a, b in zip(hole, ins(re))]; m2 = [a.lerp(b, .88) for a, b in zip(hole, ins(re))]
            loft([rg(hole, 0), rg(mix, 0), rg(m2, 0), rg(ins(re), 0), rg(ins(re * .3), re * .3), rg(O, re), rg(O, th - re), rg(ins(re * .3), th - re * .3), rg(ins(re), th), rg(m2, th), rg(mix, th), rg(hole, th)], 'cream', closed_v=True)
        for f in (-1, 1):
            with T(rot=(0, 0, 0 if f < 0 else 180)):
                with facade((0, -th / 2, 0)):
                    sweep([p + Vector((0, 1.78)) for p in circle(.35, 36)], rr(.11, .09, .038, 3), 'coral', at=(0, 0, .015))
                    slab(rr(1.24, .4, .12, 5), .035, 'aqua', .016, at=(0, .36, -.01)); slab(rr(1.24, .36, .12, 5), .035, 'mint', .016, at=(0, .98, -.01))
                    hxx = .62 * -f
                    tube([(hxx, 1.12, 0), (hxx, 1.15, .1), (hxx, 1.42, .1), (hxx, 1.45, 0)], .042, 'grey', n=10, res=4)
        with facade((0, .01, 1.78)): cyl(.33, .02, 'glass', 0, 32, seg=1)
        for z in (.45, 2.1): cyl(.045, .2, 'grey', .02, 10, seg=2, at=(hx - .005, -.06, z))


def window():
    W, H = 2.1, 1.4
    with facade():
        slab(rr(W, H, .2), .05, 'glow_sky', .02)
        # little landscape in relief
        hill = lambda x0, x1, y: fillet([(-W / 2 + .05, -H / 2 + .04, .12), (W / 2 - .05, -H / 2 + .04, .12)] + [(x1, y, .1), ((x0 + x1) / 2, y + .22, .5), (x0, y, .1)], 4)
        slab(hill(-W / 2 + .05, W / 2 - .05, -.42), .05, 'green', .03, 0, at=(0, 0, .04)); ball((.55, .3, .05), 'green_dark', (.62, -.6, .08), n=6)
        ball((.2, .2, .03), 'yellow', (.62, .3, .05), n=6)
        for x, y, r in ((-.42, .28, .13), (-.24, .33, .17), (-.05, .27, .12)): ball((r, r, .035), 'white', (x, y, .06), n=5)
        sweep(rr(W, H, .22, 6), rr(.17, .2, .06, 4), 'white', at=(0, 0, .1))
        slab(rr(.09, H, .04, 3), .1, 'white', .035, at=(0, 0, .07)); slab(rr(W, .08, .035, 3), .09, 'white', .03, at=(0, .06, .07))
        box(2.36, .12, .3, 'white', .05, .04, at=(0, -.77, 0))
        with T((0, .82, .24), (0, 90, 0)): cyl(.045, 2.5, 'wood', .03, 12, at=(0, 0, -1.25))
        for s in (-1, 1): ball(.085, 'wood', (s * 1.27, .82, .24), n=5); tube([(s * 1.1, .82, 0), (s * 1.1, .82, .24)], .035, 'wood', n=8, res=1)
    for s in (-1, 1):
        tie = -.3
        def pinch(v, s=s):
            t = (v.z - tie); g = math.exp(-(t / .3) ** 2); k = 1 - .5 * g if v.z > tie else 1 - .5 * g + 0
            return (s * 1.24 + (v.x - s * .32) * k * s * s if s < 0 else 1.24 + (v.x - .32) * k, v.y * (1 - .15 * g), v.z)
        slab(wavy(.64, 4, .045, .05, 5), 1.58, 'coral', .014, seg=1, mid=9, at=(0, -.24, 0), deform=lambda v, s=s: pinch(Vector((v.x, v.y, v.z - .8)), s))
        with facade((s * 1.08, -.24, tie)): ring(.17, .035, 'yellow', 20, 6, sc=1, rot=(90, 0, 0), deform=lambda v: (v.x, v.y * .55, v.z))


def scale_height():
    slab(rr(1.0, 1.15, .24, 6), .16, 'teal', .06, .04, seg=4, at=(0, 0, .03)); slab(rr(.78, .78, .18, 5), .05, 'grey_dark', .02, at=(0, -.1, .17))
    for x in (-.32, .32):
        for y in (-.4, .4): ball((.1, .1, .05), 'grey_dark', (x, y, .045), n=4)
    for s in (-1, 1):
        with T((s * .17, -.12, .215), (0, 0, s * -8)): puff([Vector(p) for p in curve([(0, .22), (.085, .17), (.075, .03), (.06, -.12), (0, -.18), (-.06, -.12), (-.075, .03), (-.085, .17)], 2, True)], .025, 'yellow', 3)
    with T((0, .43, 0)):
        box(.4, .16, 2.28, 'white', .08, .05, at=(0, 0, .12))
        with facade((0, -.075, 0)):
            for i in range(9):
                z = .62 + i * .2; big = i % 2 == 0; slab(rr(.27 if big else .15, .07, .033, 3), .022, ('coral', 'orange', 'yellow', 'green', 'blue')[i // 2] if big else 'grey', .008, seg=1, at=(-.03 if big else .03, z, 0))
        # sliding head bar
        box(.54, .27, .17, 'coral', .08, .04, at=(0, -.01, 2.16)); box(.42, .62, .08, 'coral', .12, .035, at=(0, -.36, 2.16))
        # dial on top
        with facade((0, .1, 2.74)):
            cyl(.33, .16, 'teal', .05, 32); sweep(circle(.31, 32), rr(.09, .1, .04, 3), 'teal', at=(0, 0, .15)); cyl(.29, .165, 'cream', .01, 28, seg=1)
            for i in range(7): a = radians(210 - i * 40); ball((.027, .027, .014), 'coral' if i > 4 else 'navy', (.22 * cos(a), .22 * sin(a), .165), n=3)
            slab(rr(.04, .24, .018, 3), .02, 'red', .008, seg=1, at=(-.045, .06, .17), rot=(0, 0, 35)); ball((.045, .045, .03), 'red', (0, 0, .18), n=4)


def rug_round():
    n = 16; o = [Vector((r * cos(a), r * sin(a))) for a, r in [(2 * pi * i / 240, 1.6 + .12 * abs(sin(2 * pi * i / 240 * n / 2)) ** .7) for i in range(240)]]
    slab(o, .05, 'coral', .022, .01, seg=2)
    for r, z, c in ((1.5, .062, 'cream'), (1.2, .072, 'aqua'), (.86, .082, 'cream'), (.52, .092, 'yellow')): slab(circle(r, 96), .03, c, .015, 0, seg=2, at=(0, 0, z - .03))


def skeleton_model():
    # stand
    for i in range(4): a = pi / 4 + i * pi / 2; tube([(0, .12, .13), (cos(a) * .3, .12 + sin(a) * .3, .1)], .045, 'grey', n=8, res=1); caster(cos(a) * .36, .12 + sin(a) * .36, .075, 'teal')
    tube([(0, .2, .1), (0, .24, .6), (0, .24, 1.4), (0, .22, 1.62)], .035, 'grey', n=8, res=3)
    B = 'cream'
    # legs
    for s in (-1, 1):
        bone((s * .14, 0, .78), (s * .17, -.02, .5), .042); bone((s * .17, -.02, .46), (s * .18, 0, .2), .038)
        sup((.18, .3, .12), B, 2.6, 2.3, 6, at=(s * .2, -.06, .13), rot=(0, 0, s * 14))
    # pelvis: two wings
    for s in (-1, 1): ball((.13, .075, .1), B, (s * .1, .01, .84), n=6, rot=(0, s * -28, 0))
    ball((.07, .07, .06), B, (0, 0, .82), n=5)
    for i in range(6): sup((.13, .13, .085), B, 2.4, 2.4, 4, at=(0, .05, .91 + i * .083))
    # ribs
    for z, w, d in ((1.06, .2, .13), (1.17, .245, .155), (1.28, .22, .14)):
        for s in (-1, 1): tube([(0, .06, z + .03), (s * w * .8, .05, z + .035), (s * w, -.05, z), (s * w * .62, -d, z - .035), (s * .04, -d - .015, z - .02)], .034, B, n=8, res=4)
    sup((.1, .06, .32), B, 2.6, 2.4, 5, at=(0, -.155, 1.17))
    # arms: one waves
    for s in (-1, 1): tube([(0, -.06, 1.375), (s * .15, -.03, 1.39), (s * .28, 0, 1.36)], .034, B, n=8, res=3)
    bone((.3, 0, 1.34), (.36, -.02, 1.07), .036); bone((.37, -.02, 1.03), (.39, -.08, .8), .032); hand((.4, -.1, .72), 180)
    bone((-.3, 0, 1.34), (-.5, -.02, 1.16), .036); bone((-.53, -.02, 1.17), (-.63, -.06, 1.39), .032); hand((-.66, -.07, 1.48), 12)
    # skull
    with T((0, -.02, 1.82), (0, -5, 0)):
        sup((.86, .78, .72), B, 2.3, 2.2, 9, at=(0, 0, .06)); sup((.52, .5, .32), B, 3, 2.6, 7, at=(0, -.09, -.27))
        with facade((0, -.33, 0)):
            for s in (-1, 1): ball((.125, .15, .07), 'navy', (s * .19, .02, .02), n=7); ball((.042, .046, .02), 'white', (s * .19 + .035, .09, .083), n=4); ball((.07, .045, .03), 'pink', (s * .31, -.15, -.02), n=4)
            puff([Vector((p.x, -p.y)) for p in heart(.09)], .02, 'navy', 3, at=(0, -.12, .045))
            smile(.3, .1, 'navy', .024, (0, -.2, .025))
    # bow tie
    with facade((0, -.2, 1.4)):
        for s in (-1, 1): sup((.19, .17, .08), 'coral', 2.4, 2.2, 5, at=(s * .1, 0, 0), deform=lambda v, s=s: (v.x, v.y * (.62 + .55 * (v.x * s / .095)), v.z))
        ball(.048, 'red', (0, 0, .03), n=4)


def hand(at, r):
    with T(at, (0, r, 0)):
        sup((.12, .08, .12), 'cream', 2.6, 2.4, 5)
        for x, a, l in ((-.045, -16, .1), (0, 0, .12), (.045, 16, .1)):
            with T((x, 0, .04), (0, a, 0)): tube([(0, 0, 0), (0, 0, l)], .023, 'cream', n=6, res=1)
        with T((-.05, 0, -.01), (0, -65, 0)): tube([(0, 0, 0), (0, 0, .085)], .023, 'cream', n=6, res=1)


# ---- reception and pharmacy: both 4 x 3 cells, model origin = footprint centre, staff side at the back (+Y)
class Arc:
    """elliptic counter line, bulging to the front; t in degrees, 0 = front centre"""
    def __init__(s, a, b, c): s.a, s.b, s.c = a, b, c
    def n(s, t): t = radians(t); return Vector((sin(t) * s.b, -cos(t) * s.a)).normalized()
    def p(s, t, off=0): r = radians(t); return Vector((s.a * sin(r), s.c - s.b * cos(r))) + s.n(t) * off
    def yaw(s, t): n = s.n(t); return math.degrees(math.atan2(n.x, -n.y))
    def at(s, t, off, z, turn=0): p = s.p(t, off); return T((p.x, p.y, z), (0, 0, s.yaw(t) + turn))     # local -Y looks outwards


def bar(arc, t0, t1, o0, o1, z, h, m, r=.05, end=.09, n=20, step=.3):
    """curved board between the offsets o0..o1 of the arc, every edge and both ends rounded"""
    P = [arc.p(t0 + (t1 - t0) * i / 200) for i in range(201)]; L = [0]
    for a, b in zip(P, P[1:]): L.append(L[-1] + (b - a).length)
    tot = L[-1]; E = [end * (1 - cos(radians(a))) for a in (0, 30, 60, 90)]
    o = rr(o1 - o0, h, r, fine(2)); S = [max(1, round((b - a).length / step)) for a, b in zip(o, o[1:] + o[:1])]; R = []
    for d in E + [end + (tot - 2 * end) * i / n for i in range(1, n)] + [tot - e for e in reversed(E)]:
        e = min(d, tot - d); q = end - sqrt(max(0, end ** 2 - max(0, end - e) ** 2)); u = min(q, (o1 - o0) * .42); w = q / end * min(end, h * .42)
        k = min(range(201), key=lambda i: abs(L[i] - d)); k = min(max(k, 1), 199) if 0 < k < 200 else k; t = t0 + (t1 - t0) * k / 200
        o = rr(o1 - o0 - 2 * u, h - 2 * w, max(.004, min(r, h * .49) - w), fine(2)); O = []
        for a, b, c in zip(o, o[1:] + o[:1], S): O += [a.lerp(b, i / c) for i in range(c)]
        N = arc.n(t); B = arc.p(t); R.append([Vector((*(B + N * ((o0 + o1) / 2 + v.x)), z + h / 2 + v.y)) for v in O])
    return loft(R, m)


def daisy(at, c, h, lean=(0, 0), turn=0):
    top = Vector((lean[0], lean[1], h))
    with T(at):
        tube([(0, 0, 0), (lean[0] * .3, lean[1] * .3, h * .5), top], .022, 'green_dark', n=6, res=2)
        with T(top, (52, 0, turn)):
            for i in range(6): a = i * pi / 3; puff([Vector((.092 * cos(b), .062 * sin(b))) for b in [2 * pi * j / 10 for j in range(10)]], .035, c, 2, at=(cos(a) * .1, sin(a) * .1, -.01), rot=(0, 0, math.degrees(a)))
            ball((.07, .07, .05), 'yellow' if c != 'yellow' else 'orange', (0, 0, .025), n=4)


def reception_desk():
    A = Arc(1.5, 1.0, .06); e = 97
    bar(A, -e + 2, e - 2, -.17, .13, 0, .16, 'purple', .04)
    bar(A, -e, e, -.2, .17, .1, .82, 'lilac', .07, .1)
    for t in (-78, -62, -46, -30, 30, 46, 62, 78):      # soft white ribs round the outside
        with A.at(t, .155, .52):
            with facade(): slab(rr(.2, .58, .088, fine(4)), .05, 'white', .025, seg=2)
    with A.at(0, .16, .53):                             # the welcome: a smiling sun
        with facade():
            puff([Vector((r * cos(a), r * sin(a))) for a, r in [(2 * pi * i / 72, .365 + .045 * cos(12 * 2 * pi * i / 72)) for i in range(72)]], .07, 'orange', 3, flat=.6)
            slab(circle(.29, fine(36)), .1, 'yellow', .035); face(.2, at=(0, .035, .1), eye=.052, z=.018)
    # work top for the staff, raised shelf for the visitors
    bar(A, -e - 2, e + 2, -.42, .2, .9, .1, 'white', .045, .1)
    bar(A, -e + 6, e - 6, .0, .15, .97, .16, 'lilac', .03, .05, step=9)
    bar(A, -e + 3, e - 3, -.07, .235, 1.1, .085, 'teal', .04, .1)
    top, up = 1.0, 1.185
    for s in (-1, 1):                                   # drawers on the staff side
        with A.at(s * 64, -.19, .52, 180):
            with facade():
                for i, y in enumerate((-.2, .13)):
                    slab(rr(.6, .28, .08), .06, 'cream', .03, at=(0, y, 0)); ball((.08, .05, .055), ('coral', 'yellow')[(i + (s > 0)) % 2], (0, y, .08), n=5)
    # screen, turned to the chair; its back greets the visitors
    with T((-.86, -.36, top), (0, 0, 123)):
        slab(circle(.2, 20, sx=1.15), .05, 'grey_light', .02); tube([(0, .02, .03), (0, .05, .14), (0, .04, .26)], .06, 'grey_light', n=8, res=3)
        with T((0, 0, .42), (-8, 0, 0)):
            sup((.8, .24, .56), 'white', 4, 3, 8, at=(0, .06, 0))
            with facade((0, -.03, 0)):
                slab(rr(.77, .54, .12), .07, 'white', .035); slab(rr(.63, .4, .07), .012, 'glow_sky', .006, at=(0, 0, .065))
                puff(heart(.2), .025, 'coral', 3, at=(-.15, .01, .073))
                for i, w in enumerate((.2, .14, .18)): slab(rr(w, .042, .018, 2), .012, 'white', .005, seg=1, at=(.15 - (.2 - w) / 2, .09 - i * .085, .073))
            with T((0, .166, 0), (-90, 0, 0)): puff(heart(.24), .035, 'lilac', 3, rot=(0, 0, 180))
    with T((-.12, -.62, top)):
        box(.62, .24, .045, 'grey_light', .06, .018)
        for j in range(2):
            for i in range(4): slab(rr(.12, .07, .02, 2), .022, 'white' if (i + j) % 3 else 'aqua', .009, 0, seg=1, at=(-.215 + i * .143, -.045 + j * .09, .04))
    # papers and pencil
    with T((.78, -.44, top), (0, 0, 52)):
        for i, (a, c) in enumerate(((7, 'sky'), (-4, 'white'))): box(.36, .46, .022, c, .03, .009, 2, 2, at=(0, 0, .022 * i), rot=(0, 0, a))
        for i in range(3): box(.22, .035, .008, 'lilac', .015, .004, 1, 2, at=(0, .12 - .1 * i, .043), rot=(0, 0, -4))
        with T((.12, -.02, .07), (0, 90, 60)): pencil('coral', .36)
    # bell on the shelf
    with A.at(27, .085, up):
        lathe([(0, 0), (.165, 0, .02), (.165, .045, .02), (0, .045)], 'purple', fine(20), 2)
        lathe([(0, .04), (.135, .04, .015), (.13, .1, .05), (.06, .165, .05), (0, .175)], 'yellow', fine(20), 5); cyl(.03, .05, 'grey_light', .01, 10, seg=1, at=(0, 0, .165)); ball((.05, .05, .035), 'coral', (0, 0, .225), n=5)
    # flowers at one end, a bowl of sweets at the other
    with A.at(-52, .085, up):
        lathe([(0, 0), (.09, 0, .03), (.125, .1, .08), (.075, .23, .05), (.095, .28, .015), (.06, .28), (0, .2)], 'coral', fine(16), 3)
        ring(.12, .018, 'cream', fine(16), 6, at=(0, 0, .1))
        for at, c, h, l, r in (((0, -.01, .2), 'pink', .42, (.02, -.07), 0), ((-.03, .02, .2), 'white', .33, (-.17, 0), -50), ((.03, .02, .2), 'yellow', .3, (.17, .02), 60)): daisy(at, c, h, l, r)
        for a in (40, 160, 280): leaf([(0, 0, .22), (.1 * cos(radians(a)), .1 * sin(radians(a)), .36), (.22 * cos(radians(a)), .22 * sin(radians(a)), .36)], .06, 'green', .012, res=3)
    with A.at(62, .085, up):
        lathe([(0, 0), (.07, 0, .02), (.15, .09, .05), (.155, .11, .012), (.125, .1), (0, .07)], 'white', fine(18), 2)
        for x, y, z, c in ((-.06, -.03, .1, 'coral'), (.05, -.05, .1, 'aqua'), (.0, .06, .1, 'yellow'), (.07, .04, .095, 'green'), (-.05, .06, .09, 'purple'), (0, 0, .135, 'pink')): ball(.047, c, (x, y, z), n=3)


def capsule(l, r, a, b):
    """two-coloured pill along x, centred"""
    n = 6 if r > .1 else 3; N = fine(26 if r > .1 else 10); pr = [(r * cos(pi / 2 * i / n), l / 2 - r + r * sin(pi / 2 * i / n)) for i in range(n + 1)]
    with T(rot=(0, 90, 0)):
        lathe([(0, 0), (r, 0)] + pr, a, N); lathe(([(0, 0), (r * 1.035, 0)] + [(p * 1.035, z * 1.01) for p, z in pr]), b, N, rot=(180, 0, 0))


def jar(c, at, caps):
    """big glass jar of sweets-like pills"""
    with T(at):
        lathe([(0, .012), (.155, .012, .04), (.155, .25, .03), (0, .27)], c, fine(14), 2)
        for i in range(4): a = i * pi / 2 + .4; ball((.07, .062, .05), caps[i % len(caps)], (.08 * cos(a), .08 * sin(a), .275), n=3, rot=(0, 20, math.degrees(a)))
        lathe([(0, 0), (.185, 0, .05), (.185, .4, .06), (.14, .44)], 'glass', fine(16), 4)
        cyl(.165, .07, 'green_dark', .03, fine(16), at=(0, 0, .42)); ball(.05, 'yellow', (0, 0, .52), n=4)


def pharmacy_counter():
    W, D, y0 = 3.5, .66, -.96
    with T((0, y0, 0)):
        box(W - .26, D - .2, .16, 'green_dark', .2, .03, 2, fine(4), rb=0, caps=(False, True), cap=0); box(W - .1, D - .1, .84, 'mint', .26, .06, 4, fine(5), rb=0, caps=(False, True), cap=0, at=(0, 0, .09))
        box(W, D, .11, 'white', .3, .05, 4, fine(6), at=(0, 0, .91))
        with facade((0, -.27, .51)):
            for s in (-1, 1):
                slab(rr(.92, .56, .15, fine(4)), .05, 'green', .025, seg=2, cap=0, at=(s * 1.05, 0, 0))
                for x in (-.24, .24): ball((.1, .1, .035), 'yellow' if x * s < 0 else 'coral', (s * 1.05 + x, 0, .045), n=fine(4))
                slab(rr(.3, .14, .058, fine(4)), .035, 'white', .016, at=(s * 1.05, 0, .04), rot=(0, 0, 32 * s))
            slab(circle(.35, fine(32)), .07, 'white', .03, seg=2, cap=0); puff(heart(.54), .075, 'coral', 5, .6, at=(0, .0, .06))
        with T(rot=(0, 0, 180)):                        # drawers on the nurse's side
            with facade((0, -.27, .51)):
                for x in (-1.08, 0, 1.08): slab(rr(.94, .56, .12, 5), .05, 'white', .025, seg=2, cap=0, at=(x, 0, 0)); ball((.12, .04, .05), 'green_dark', (x, .14, .06), n=4)
        jar('coral', (-1.42, -.04, 1.02), ('coral', 'yellow', 'white')); jar('aqua', (-1.0, .06, 1.02), ('aqua', 'purple', 'white'))
        # mortar and pestle
        with T((.98, -.02, 1.02)):
            lathe([(0, 0), (.12, 0, .03), (.09, .06, .03), (.18, .15, .06), (.205, .27, .02), (.165, .27, .015), (.12, .14, .05), (0, .12)], 'cream', fine(18), 2); ring(.187, .02, 'green', fine(18), 6, at=(0, 0, .19))
            with T((.02, 0, .15), (0, 34, 20)): lathe([(0, 0), (.055, 0, .04), (.03, .14, .04), (.032, .36), (.05, .4, .03), (0, .44)], 'wood', 10, 2)
        with T((1.42, .04, 1.02), (0, 0, -14)): bottle(2, 'purple', (0, 0, 0), 'yellow', 1.15)
        with T((.52, .02, 1.02), (0, 0, 12)):           # tray with two capsules
            box(.44, .32, .035, 'aqua', .08, .014)
            for x, y, a, c in ((-.08, .04, 30, 'yellow'), (.08, -.05, -20, 'coral')):
                with T((x, y, .075), (0, 0, a)): capsule(.19, .043, 'white', c)
    # shelves against the back edge
    W, D, H = 3.5, .42, 1.98
    with T((0, 1.01, 0)):
        box(W - .16, D - .1, .1, 'green_dark', .1, .02, rb=0, caps=(False, True), cap=0); box(W, D, .72, 'mint', .14, .05, cs=fine(3), rb=0, caps=(False, True), cap=0, at=(0, 0, .07)); box(W + .04, D + .04, .09, 'white', .15, .035, cs=fine(3), at=(0, 0, .77))
        with facade((0, -D / 2 + .01, .43)):
            for i in range(4): x = -1.26 + i * .84; slab(rr(.76, .54, .11, fine(3)), .05, 'white', .025, seg=2, cap=0, at=(x, 0, 0)); ball(.045, 'green_dark', (x + (.27 if i % 2 == 0 else -.27), .1, .06), n=4)
        with facade((0, D / 2, 0)):
            slab(rr(W - .08, H - .9, .14), .07, 'cream', .02, at=(0, (H + .84) / 2, 0)); slab(rr(W - .2, H - 1.0, .03), .012, 'glow_sky', 0, cap=0, at=(0, (H + .84) / 2, .066))
        for x in (-W / 2 + .08, 0, W / 2 - .08): box(.12, D - .02, H - .84, 'mint', .05, .03, 2, 3, at=(x, 0, .84))
        box(W - .2, D - .09, .06, 'white', .04, .02, 2, 2, at=(0, .02, 1.36)); box(W + .06, D + .05, .13, 'green', .17, .05, cs=fine(3), cap=0, at=(0, 0, H - .09))
        row = [[(2, 'coral', 'white', 1.3), (1, 'aqua', 'yellow', 1.05), (0, 'purple', 'white', 1.2), (3, 'yellow', 'coral', 1.4), (0, 'green', 'cream', 1.2), (2, 'teal', 'yellow', 1.3), (0, 'pink', 'coral', 1.2)],
               [(0, 'blue', 'white', 1.2), (2, 'yellow', 'orange', 1.3), (1, 'coral', 'white', 1.0), (0, 'teal', 'yellow', 1.15), (2, 'lilac', 'purple', 1.35), (0, 'orange', 'cream', 1.2), (2, 'pink', 'coral', 1.3)]]
        for r, z in zip(row, (.86, 1.42)):
            for i, (k, c, cp, q) in enumerate(r):
                QL[0] = .72 if k == 2 else QUALITY['pharmacy_counter']      # wide jars need the rounder outline
                bottle(k, c, (-1.42 + i * .4 if i < 4 else .33 + (i - 4) * .53, -.03, z), cp, q)
        QL[0] = QUALITY['pharmacy_counter']
        with T(rot=(0, 0, 180)):                        # the back is worth looking at too
            with facade((0, -D / 2 - .06, 0)):
                for s in (-1, 1): slab(rr(1.5, .84, .14, fine(4)), .04, 'aqua', .018, seg=2, cap=0, at=(s * .82, 1.39, 0)); puff(heart(.46), .045, 'coral' if s < 0 else 'yellow', 3, at=(s * .82, 1.39, .03))
        # the sign: a smiling capsule, the same from both sides
        for x in (-.26, .26): cyl(.045, .2, 'green_dark', .015, 10, seg=1, at=(x, 0, H + .02))
        with T((0, 0, H + .42)):
            with T(rot=(0, -9, 0)):
                capsule(1.3, .3, 'white', 'green')
                for a in (0, 180):
                    with T(rot=(0, 0, a)):
                        with facade((0, -.285, 0)): face(.3, at=(0, .03, 0), eye=.062, z=.035)


PROPS = [desk, chair_doctor, chair_patient, bench, exam_bed, cabinet, sink, screen_fold, deflator, deflator_pad, plant_big, plant_small,
         water_cooler, trash_bin, wall_clock, wall_poster_a, wall_poster_b, wall_lamp, door, window, scale_height, rug_round, skeleton_model, reception_desk, pharmacy_counter]
QUALITY = dict(deflator=.7, deflator_pad=1., skeleton_model=.55, desk=.85, plant_big=.72, cabinet=.52, plant_small=.55, bench=1.3, chair_doctor=1.2, chair_patient=1.2, rug_round=2., reception_desk=.55, pharmacy_counter=.42)
WALL = {'wall_clock', 'wall_poster_a', 'wall_poster_b', 'wall_lamp', 'window'}


# ---------------------------------------------------------------- finishing: normals, baked occlusion, export
def hemi(n=40):
    g = pi * (3 - sqrt(5)); return [Vector((sqrt((i + .5) / n) * cos(i * g), sqrt((i + .5) / n) * sin(i * g), sqrt(1 - (i + .5) / n))) for i in range(n)]


def cull_buried(objs):
    """delete faces that lie completely inside other (closed, opaque) parts of the same node"""
    S = []
    for o in objs:
        V = [v.co.copy() for v in o.data.vertices]
        if o.data.materials[0].name.startswith('glass'): continue
        S.append((o, BVHTree.FromPolygons(V, [p.vertices[:] for p in o.data.polygons]), [min(v[k] for v in V) for k in range(3)], [max(v[k] for v in V) for k in range(3)]))
    ray = Vector((.2113, .3571, .9099)).normalized()

    def inside(p, C):
        for _, t, a, b in C:
            if any(p[k] < a[k] or p[k] > b[k] for k in range(3)): continue
            n = 0; q = p
            while n < 64:
                h = t.ray_cast(q, ray)
                if h[0] is None: break
                n += 1; q = h[0] + ray * 1e-4
            if n % 2: return True
        return False

    dead = {}
    for o in objs:
        me = o.data; V = [v.co for v in me.vertices]; lo = [min(v[k] for v in V) for k in range(3)]; hi = [max(v[k] for v in V) for k in range(3)]
        C = [s_ for s_ in S if s_[0] is not o and all(s_[2][k] < hi[k] + .01 and s_[3][k] > lo[k] - .01 for k in range(3))]
        if not C: continue
        def spots(p):
            c = p.center; yield c
            P = [V[i] for i in p.vertices]
            for v in P: yield v.lerp(c, .02)
            for k in range(1, len(P) - 1):
                a, b, e = P[0], P[k], P[k + 1]; m = min(40, max(1, int(max((b - a).length, (e - a).length, (e - b).length) / .02)))
                for u in range(m):
                    for v in range(m - u): yield a + (b - a) * ((u + .33) / m) + (e - a) * ((v + .33) / m)
        dead[o] = [p.index for p in me.polygons if all(inside(q + p.normal * .003, C) for q in spots(p))]
    out = []
    for o in objs:
        if dead.get(o):
            bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table()
            bmesh.ops.delete(bm, geom=[bm.faces[i] for i in dead[o]], context='FACES'); bm.to_mesh(o.data); bm.free()
        if len(o.data.polygons): out.append(o)
        else: bpy.data.objects.remove(o)
    return out


def weighted(o):
    md = o.modifiers.new('w', 'WEIGHTED_NORMAL'); md.weight = 60; md.mode = 'FACE_AREA'; md.keep_sharp = False; n = o.name; apply_mods(o); o.data.name = n


def bake_ao(objs, floor=True, dist=.45):
    """soft blue-violet occlusion painted into vertex colours; three.js multiplies COLOR_0 automatically"""
    V, F = [], []
    for o in objs:
        for m in (o.data,):
            b = len(V); V += [o.matrix_world @ v.co for v in m.vertices]
            for p in m.polygons:
                n = m.materials[p.material_index].name
                if n.startswith('glass'): continue
                F.append([b + i for i in p.vertices])
    if floor: b = len(V); V += [Vector(v) for v in ((-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0))]; F.append([b, b + 1, b + 2, b + 3])
    bvh = BVHTree.FromPolygons(V, F); H = hemi(); tint = Vector((.62, .56, .74))
    for o in objs:
        me = o.data; skip = set()
        for p in me.polygons:
            if me.materials[p.material_index].name.startswith('gl'): skip.update(p.vertices)
        cd = me.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER'); nrm = [Vector() for _ in me.vertices]
        for l, cn in zip(me.loops, me.corner_normals): nrm[l.vertex_index] += cn.vector
        base = {}
        for p in me.polygons:
            nm = me.materials[p.material_index].name; c_ = lin(PAL[nm]) if nm in PAL else (1, 1, 1)
            for li in p.loop_indices: base[li] = c_
        occ = [0] * len(me.vertices); R3 = o.matrix_world.to_3x3()
        for i, v in enumerate(me.vertices):
            if i in skip: continue
            n = (R3 @ nrm[i]).normalized(); q = n.to_track_quat('Z', 'Y').to_matrix(); p = o.matrix_world @ v.co + n * .012; s = 0
            for h in H:
                hit = bvh.ray_cast(p, q @ h, dist)
                if hit[0] is not None: s += 1 - hit[3] / dist
            occ[i] = min(.85, max(0, s / len(H) - .04) * 1.35) * (.3 if o.name == 'door_leaf' else 1)
        for l, c in zip(me.loops, cd.data):
            k = occ[l.vertex_index]; a = base[l.index]        # colours get richer, not greyer, in the shade
            c.color = (*[(1 - k * (1 - tint[j])) * max(a[j], .04) ** (.45 * k) for j in range(3)], 1)
        me.color_attributes.active_color = cd


def join(objs, name, pivot=None):
    objs = cull_buried(objs); bm = bmesh.new(); mats = []
    for o in objs:
        m = o.data.materials[0]
        if m not in mats: mats.append(m)
        k = len(bm.faces); bm.from_mesh(o.data); bm.faces.ensure_lookup_table()
        for f in bm.faces[k:]: f.material_index = mats.index(m)
        bpy.data.objects.remove(o)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    if pivot: bm.transform(pivot.inverted())
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    weighted(o)
    return o


def build(only=None):
    bpy.ops.wm.read_factory_settings(use_empty=True); _m.clear(); random.seed(1); tot = 0
    for fn in PROPS:
        if only and fn.__name__ not in only: continue
        PARTS.clear(); PIVOT.clear(); CUR[0] = ''; QL[0] = QUALITY.get(fn.__name__, .6); fn(); name = fn.__name__
        if '--parts' in sys.argv:
            for o in sorted([o for q in PARTS.values() for o in q], key=lambda o: -len(o.data.polygons))[:9]: print('    tris', sum(len(q.vertices) - 2 for q in o.data.polygons), o.data.materials[0].name, [round(d, 2) for d in o.dimensions])
        body = join(PARTS.pop(''), name); objs = [body]
        for c, ps in PARTS.items():
            pv = PIVOT[c].to_quaternion().to_matrix().to_4x4(); pv.translation = PIVOT[c].translation
            o = join(ps, c, pv); o.parent = body; o.matrix_local = pv; objs.append(o)
        bpy.context.view_layer.update(); bake_ao(objs, name not in WALL)
        t = sum(len(p.vertices) - 2 for o in objs for p in o.data.polygons); tot += t; print('%-16s %6d tris' % (name, t))
    out = os.path.join(ROOT, sys.argv[sys.argv.index('--out') + 1]) if '--out' in sys.argv else OUT if not only else os.path.join(ROOT, '.tmp', 'props', 'part.glb'); os.makedirs(os.path.dirname(out), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_texcoords=False, export_normals=True, export_animations=False, export_skins=False,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_apply=False)
    print('TOTAL', tot, 'tris', round(os.path.getsize(out) / 1e6, 2), 'MB', out)


# ---------------------------------------------------------------- render the exported GLB
def load(path):
    bpy.ops.import_scene.gltf(filepath=path)
    for m in bpy.data.materials:            # show COLOR_0 * base colour, as three.js does
        if not m.use_nodes: continue
        b = next((x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'), None)
        if not b or b.inputs['Base Color'].is_linked: continue
        c = tuple(b.inputs['Base Color'].default_value); nt = m.node_tree
        a = nt.nodes.new('ShaderNodeVertexColor'); x = nt.nodes.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'
        s = [i for i in x.inputs if i.type == 'RGBA']; x.inputs[0].default_value = 1; s[0].default_value = c
        nt.links.new(a.outputs[0], s[1]); nt.links.new([o for o in x.outputs if o.type == 'RGBA'][0], b.inputs['Base Color'])
    return {o.name: o for o in bpy.data.objects if o.parent is None and o.type == 'MESH'}


def kids(o): return [o] + [c for k in o.children for c in kids(k)]


def bounds(objs):
    P = [o.matrix_world @ v.co for o in objs for v in o.data.vertices]; return [Vector([f(p[i] for p in P) for i in range(3)]) for f in (min, max)]


def flat(name, hexc, r=.9):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value = (*lin(hexc), 1); b.inputs['Roughness'].default_value = r; return m


def plane(co, m):
    me = bpy.data.meshes.new('g'); me.from_pydata(co, [], [(0, 1, 2, 3)]); me.materials.append(m); o = bpy.data.objects.new('g', me); bpy.context.scene.collection.objects.link(o)


def render(out, mode, names, w, h, spp, path=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    part = os.path.join(ROOT, '.tmp', 'props', 'part.glb'); P = load(path or OUT); bpy.context.view_layer.update()
    s = bpy.context.scene; elev = 16 if mode in ('close', 'sit') else 35; az = 26
    show = [n for n in (names or P)]
    for n, o in P.items():
        if n not in show:
            for k in kids(o): k.hide_render = True
    fl = flat('floor', 'CFE3EA'); wl = flat('wall', 'FFE9CF')
    if mode == 'sheet':
        rows = [['window', 'wall_poster_a', 'wall_clock', 'wall_poster_b', 'wall_lamp'], ['door', 'cabinet', 'sink', 'scale_height', 'screen_fold', 'skeleton_model', 'plant_big'],
                ['desk', 'chair_doctor', 'deflator', 'deflator_pad', 'water_cooler', 'trash_bin'], ['exam_bed', 'bench', 'chair_patient', 'plant_small', 'rug_round']]
        y = 0; gap = .65; Yb = {0: 4.0, 1: 3.0, 2: -.6, 3: -5.6}
        for r, row in enumerate(rows):
            B = {n: bounds(kids(P[n])) for n in row}; W = sum(b[1].x - b[0].x for b in B.values()); tot = 15.6; g = (tot - W) / (len(row) - 1); x = -tot / 2
            for n in row:
                a, b = B[n]; P[n].location.x = x - a.x; x += b.x - a.x + g
                if r == 0: P[n].location.y = 4.0; P[n].location.z = 4.35
                else: P[n].location.y = Yb[r]
        plane([(-30, -30, 0), (30, -30, 0), (30, 4.02, 0), (-30, 4.02, 0)], fl); plane([(-30, 4.01, 0), (30, 4.01, 0), (30, 4.01, 20), (-30, 4.01, 20)], wl); elev = 27; az = 0
    else:
        x = 0
        for n in show:
            a, b = bounds(kids(P[n])); wall = n in WALL
            P[n].location.x = x - a.x; x += b.x - a.x + (.5 if mode != 'sit' else 1.2)
            if wall: P[n].location.y = 1.0; P[n].location.z = 1.5
            elif mode == 'game': pass
        plane([(-30, -30, 0), (30, -30, 0), (30, 30, 0), (-30, 30, 0)], fl)
        if any(n in WALL for n in show): plane([(-30, 1.01, 0), (30, 1.01, 0), (30, 1.01, 20), (-30, 1.01, 20)], wl)
    bpy.context.view_layer.update()
    if mode == 'sit':
        SPOT = dict(chair_doctor=[(0, SIT_Y, LIFT)], chair_patient=[(0, SIT_Y, 0)], bench=[(-1.27, SIT_Y, 0), (1.27, SIT_Y, 0)])
        if 'desk' in show: P['chair_doctor'].location = P['desk'].location + Vector((0, 1.37, 0)); bpy.context.view_layer.update()
        for n in show:
            for p in SPOT.get(n, []): sitter(P[n].location + Vector(p))
        if 'desk' in show and 'chair_doctor' in show: pass
    wd = bpy.data.worlds.new('w'); s.world = wd; wd.use_nodes = True; bg = next(x for x in wd.node_tree.nodes if x.type == 'BACKGROUND'); bg.inputs[0].default_value = (.80, .86, 1, 1); bg.inputs[1].default_value = .62
    l = bpy.data.lights.new('s', 'SUN'); l.energy = 2.35; l.angle = .22; l.color = (1, .95, .87); lo = bpy.data.objects.new('s', l); lo.rotation_euler = (radians(44), radians(-8), radians(-38)); s.collection.objects.link(lo)
    c = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', c); s.collection.objects.link(co); s.camera = co; c.type = 'ORTHO'; c.clip_end = 500
    q = Euler((radians(90 - elev), 0, radians(az))).to_quaternion(); R, U, B = q @ Vector((1, 0, 0)), q @ Vector((0, 1, 0)), q @ Vector((0, 0, 1))
    pts = [o.matrix_world @ v.co for o in bpy.data.objects if o.type == 'MESH' and not o.hide_render and o.name[0] != 'g' or o.name in P and not o.hide_render for v in o.data.vertices]
    u = [p.dot(R) for p in pts]; v = [p.dot(U) for p in pts]; ctr = R * (min(u) + max(u)) / 2 + U * (min(v) + max(v)) / 2
    span = max(max(u) - min(u), (max(v) - min(v)) * w / h) * 1.08
    if mode == 'game': span = max(w, h) / 41 if w >= h else h / 41         # 41 px per unit: the character is 90 px tall
    c.ortho_scale = span if w >= h else span * h / w; co.location = ctr + B * 60; co.rotation_mode = 'QUATERNION'; co.rotation_quaternion = q
    s.render.engine = 'CYCLES'
    cp = bpy.context.preferences.addons['cycles'].preferences
    try:
        cp.compute_device_type = 'OPTIX'; cp.get_devices()
        for d in cp.devices: d.use = d.type == 'OPTIX'
        s.cycles.device = 'GPU'
    except Exception as e: print('CPU', e)
    pass; s.cycles.samples = spp; s.cycles.use_denoising = True; s.cycles.max_bounces = 5; s.render.threads_mode = 'FIXED'; s.render.threads = 8
    s.render.resolution_x = w; s.render.resolution_y = h; s.view_settings.view_transform = 'Standard'; s.render.filepath = out if os.path.isabs(out) else os.path.join(ROOT, out)
    bpy.ops.render.render(write_still=True)


def sitter(at):
    old = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'art/vendor/kaykit-adventurers/Mage.glb')); new = set(bpy.data.objects) - old
    arm = next(o for o in new if o.type == 'ARMATURE'); act = next(a for a in bpy.data.actions if a.name.startswith('Sit_Chair_Idle'))
    for t in arm.animation_data.nla_tracks: t.mute = True
    arm.animation_data.action = act; arm.animation_data.action_slot = act.slots[0]; bpy.context.scene.frame_set(0)
    for o in new:
        if o.type == 'MESH' and not any(m.type == 'ARMATURE' for m in o.modifiers): o.hide_render = True
    arm.location = at; bpy.context.view_layer.update()


def verify():
    bpy.ops.wm.read_factory_settings(use_empty=True); P = load(OUT); bpy.context.view_layer.update(); tot = 0; dc = 0
    for f in PROPS:
        o = P[f.__name__]; k = kids(o); a, b = bounds(k); t = sum(len(p.vertices) - 2 for x in k for p in x.data.polygons); tot += t; d = sum(len(x.data.materials) for x in k); dc += d
        idn = (o.matrix_world - Matrix()).median_scale if False else max(abs(o.matrix_world[i][j] - (i == j)) for i in range(4) for j in range(4))
        print('%-15s WxDxH %.2f x %.2f x %.2f | x %.2f..%.2f y %.2f..%.2f z(gltf) %.2f..%.2f | %d tris %d prims id_err %.0e %s' % (
            o.name, b.x - a.x, b.y - a.y, b.z - a.z, a.x, b.x, a.z, b.z, -b.y, -a.y, t, d, idn,
            ['%s@(%.2f,%.2f,%.2f)' % (c.name, c.matrix_world.translation.x, c.matrix_world.translation.z, -c.matrix_world.translation.y) for c in o.children] or ''))
    print('missing', set(f.__name__ for f in PROPS) ^ set(P), 'TOTAL', tot, 'tris', dc, 'prims', len(bpy.data.materials), 'mats', os.path.getsize(OUT) / 1e6, 'MB')


def main():
    A = sys.argv[sys.argv.index('--') + 1:]
    if A[0] == 'build': build(set(A[2].split(',')) if len(A) > 2 and A[1] == "--only" else None)
    elif A[0] == 'verify': verify()
    else:
        pth = OUT
        if '--part' in A: A.remove('--part'); pth = os.path.join(ROOT, '.tmp', 'props', 'part.glb')
        if '--glb' in A: i = A.index('--glb'); pth = os.path.join(ROOT, A[i + 1]); del A[i:i + 2]
        n = A[3].split(',') if len(A) > 3 and A[3] not in ('', 'all') else None
        render(A[1], A[2], n, *(int(x) for x in (A[4:7] + ['900', '700', '16'][len(A[4:7]):])), path=pth)


if __name__ == '__main__':          # as modules, so that machines.py shares this file's state
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import props, machines
    props.PROPS += machines.MACHINES; props.QUALITY.update(machines.QUALITIES); props.main()
