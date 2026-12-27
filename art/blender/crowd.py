"""Lighter versions of the characters for the crowd renderer (src/render/crowd.ts).

blender -b --factory-startup --python art/blender/crowd.py -- [name ...]

Reads  public/models/characters/<name>.glb  (never written)
Writes public/models/crowd/<name>.glb with three meshes, `mid`, `far` and `tiny`, in the bind pose, without a skeleton of their own.
Each is one closed skin around the whole character with its colours painted into a small texture that also holds the
face seven times (FACES). _FACE = 1 marks the triangles that show the face tile, the shader shifts their uv.
_FACE = .5 marks a second skin round the symptom (mesh `symptom` of the original), which disappears when the patient is cured.
JOINTS_0 holds indices into extras.joints, extras.kinds says which vertices of the original model take a personal colour.

Everything here works in glTF space: Y up, front = +Z.
"""
import bpy, sys, os, math, json, struct, time
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
SRC = os.path.join(ROOT, 'public/models/characters')
OUT = os.path.join(ROOT, 'public/models/crowd')
TMP = os.path.join(ROOT, '.tmp/crowd')
STAFF, OLD = ['doctor', 'nurse', 'receptionist'], ['patient_balloon', 'patient_spaghetti', 'patient_rainbow']
NAMES = STAFF + OLD + ['patient_ice', 'patient_robot', 'patient_flower', 'patient_bunny', 'patient_spots', 'patient_nose', 'patient_magnet', 'patient_cloud', 'patient_jam', 'handyman', 'vip']
PARK = ['visitor_boy', 'visitor_girl', 'visitor_dad', 'visitor_grandma', 'cleaner', 'mascot']; NAMES += PARK
WELL = ['well_balloon', 'well_spaghetti', 'well_rainbow', 'well_ice', 'well_robot', 'well_spots', 'well_jam']; NAMES += WELL
LEVELS = ('mid', 'far', 'tiny')              # seen up to about 420, 190 and 95 pixels high
#                 body mid, far, tiny | symptom mid, far, tiny
TRIS = dict(doctor=(4600, 1500, 480), nurse=(4200, 1300, 420), receptionist=(4600, 1450, 480), patient_balloon=(4200, 1300, 420), patient_spaghetti=(5600, 1800, 560), patient_rainbow=(4200, 1250, 420),
            patient_ice=(4000, 1200, 440, 700, 260, 90), patient_robot=(4600, 1500, 480), patient_flower=(3900, 1150, 380, 2600, 900, 220), patient_bunny=(3900, 1150, 380, 1000, 330, 110), patient_spots=(4600, 1400, 440),
            patient_nose=(4000, 1200, 390, 260, 110, 44), patient_magnet=(3900, 1150, 380, 1300, 420, 130), patient_cloud=(4200, 1250, 400, 700, 260, 90), patient_jam=(4000, 1200, 380, 1500, 500, 150), handyman=(4800, 1500, 460), vip=(4700, 1500, 460),
            visitor_boy=(4000, 1200, 390), visitor_girl=(4100, 1250, 400), visitor_dad=(4300, 1300, 410), visitor_grandma=(4300, 1300, 420), cleaner=(4400, 1350, 430), mascot=(4000, 1200, 400), **{n: (4200, 1300, 420) for n in WELL})
VOXEL = dict(mid=.015, far=.02, tiny=.026)
KIND = dict(plain=0., tint=.5, gloss=1., skin=1.5, hair=2., cloth=2.5)     # kind of surface per vertex; tint, skin, hair and cloth = multiplied by the person's own colours
ALPHA = np.array([0, .5, 0, 2 / 3, 1, 1 / 3])     # 1 - alpha in the picture, by twice the kind. In the park plain, cloth, skin and hair lie in the order in which they meet on a body
FACES = [{}, dict(happy=.55), dict(sad=.8), dict(blink=1., happy=1.),    # calm, happy, sad, laughing: weights of src/characters.ts
         dict(blink=1.), dict(blink=1., happy=.55), dict(blink=1., sad=.8)]  # the first three with closed eyes
TEXS = dict(mid=512, far=384, tiny=192); TEX = 512    # body square; the crowd renderer expects these sizes. Body, top left. Faces are half as wide: 2 x 2 to its right, the rest and one plain tile below
FACE_BOX = (-.43, 1.27, .43, 2.0)            # x0 y0 x1 y1 of the painted face, model units

def lin(h):
    c = np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
GOWN = dict(patient_balloon=lin('BDE3FA'), patient_spaghetti=lin('BFEBDD'), well_balloon=lin('BDE3FA'), well_spaghetti=lin('BFEBDD'))
GLASSES = dict(doctor=lin('1F6F78'), visitor_grandma=lin('8566C9'))

# ------------------------------------------------------------------ glb in
CT = {5120: np.int8, 5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4, MAT4=16)
class Mesh: pass

def read(name):
    d = open(os.path.join(SRC, name + '.glb'), 'rb').read(); n = struct.unpack('<I', d[12:16])[0]
    j = json.loads(d[20:20 + n]); b = d[28 + n:]
    def acc(i):
        a = j['accessors'][i]; c = NC[a['type']]; t = CT[a['componentType']]; r = np.zeros((a['count'], c), t)
        if 'bufferView' in a:
            v = j['bufferViews'][a['bufferView']]; r = np.frombuffer(b, t, a['count'] * c, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, c).copy()
        if 'sparse' in a:
            s = a['sparse']; iv, vv = j['bufferViews'][s['indices']['bufferView']], j['bufferViews'][s['values']['bufferView']]
            ix = np.frombuffer(b, CT[s['indices']['componentType']], s['count'], iv.get('byteOffset', 0) + s['indices'].get('byteOffset', 0))
            r[ix] = np.frombuffer(b, t, s['count'] * c, vv.get('byteOffset', 0) + s['values'].get('byteOffset', 0)).reshape(-1, c)
        return r
    joints = [j['nodes'][k]['name'] for k in j['skins'][0]['joints']]
    V, N, C, J, W, F, part = [], [], [], [], [], [], []; M = {'blink': [], 'happy': [], 'sad': []}; o = 0
    for me in j['meshes']:
        for p in me['primitives']:
            A = p['attributes']; v = acc(A['POSITION']).astype(float); c = acc(A['COLOR_0'])
            c = c[:, :3] / (np.iinfo(c.dtype).max if c.dtype != np.float32 else 1.); mat = j['materials'][p['material']]['name']
            k = {'vinyl': 'plain', 'cycle': 'tint'}.get(mat, mat)
            V.append(v); N.append(acc(A['NORMAL']).astype(float)); C.append(np.c_[c, np.full(len(v), KIND[k])])
            J.append(acc(A['JOINTS_0']).astype(int)); W.append(acc(A['WEIGHTS_0']).astype(float))
            f = acc(p['indices']).reshape(-1, 3).astype(int) + o; F.append(f); part += [me['name']] * len(v); o += len(v)
            for i, q in enumerate(M): M[q].append(acc(p['targets'][i]['POSITION']).astype(float) if 'targets' in p else np.zeros_like(v))
    m = Mesh(); m.name = name; m.V, m.N, m.C, m.J, m.W, m.F = map(np.concatenate, (V, N, C, J, W, F)); m.part = np.array(part)
    m.M = {k: np.concatenate(v) for k, v in M.items()}; m.joints = joints
    # connected parts (positions welded, so material seams do not split them)
    key = {}; par = list(range(len(m.V)))
    def find(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    for i, v in enumerate(np.round(m.V, 5)):
        t = (m.part[i], m.C[i, 3], *v); k = key.setdefault(t, i)
        if k != i: par[find(i)] = find(k)
    for a, b_, c in m.F: par[find(a)] = find(b_); par[find(b_)] = find(c)
    r = np.array([find(i) for i in range(len(m.V))]); _, m.comp = np.unique(r, return_inverse=True)
    # gowns that may be recoloured per person: whole parts whose colour is the gown colour under any shade
    m.thin = np.zeros(len(m.V), bool)
    for c in range(m.comp.max() + 1):
        q = m.comp == c; mean = np.median(m.C[q, :3], 0)
        near = lambda col: np.linalg.norm(mean / np.linalg.norm(mean) - col / np.linalg.norm(col)) < .09
        if name in GOWN and m.part[q][0] == 'body' and near(GOWN[name]) and (m.V[q].max(0) - m.V[q].min(0)).max() > .2:
            m.C[q, 3] = KIND['tint']; print('  gown part', q.sum(), np.round(mean, 2))
        if name in GLASSES and m.part[q][0] == 'head' and m.C[q, 3][0] == 0 and near(GLASSES[name]) and m.V[q][:, 1].max() < 1.75: m.thin |= q
    print(name, 'verts', len(m.V), 'tris', len(m.F), 'parts', m.comp.max() + 1, 'thin', m.thin.sum())
    return m

# ------------------------------------------------------------------ helpers
def sub(m, keep):
    """faces whose corners are all in `keep` -> (vertex ids, faces)"""
    f = m.F[keep[m.F].all(1)]; ids = np.unique(f); mp = np.full(len(keep), -1); mp[ids] = np.arange(len(ids)); return ids, mp[f]

def obj(V, F):
    me = bpy.data.meshes.new('m'); me.from_pydata(np.asarray(V).tolist(), [], np.asarray(F).tolist()); me.validate(); o = bpy.data.objects.new('m', me)
    bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o; o.select_set(True); return o

def evaluated(o):
    ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data; ev.calc_loop_triangles(); return ev

def arrays(me):
    V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', V)
    F = np.empty(len(me.loop_triangles) * 3, int); me.loop_triangles.foreach_get('vertices', F); return V.reshape(-1, 3), F.reshape(-1, 3)

def vnormals(V, F):
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); N = np.zeros_like(V)
    for i in range(3): np.add.at(N, F[:, i], n)
    return N / (np.linalg.norm(N, axis=1)[:, None] + 1e-12)

def tree(V, F): return BVHTree.FromPolygons([tuple(v) for v in V], [tuple(map(int, f)) for f in F], all_triangles=True)

def bary(p, a, b, c):
    v0, v1, v2 = b - a, c - a, p - a; d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1; d = d00 * d11 - d01 * d01
    if abs(d) < 1e-18: return np.array([1., 0, 0])
    v, w = (d11 * d20 - d01 * d21) / d, (d00 * d21 - d01 * d20) / d; r = np.clip([1 - v - w, v, w], 0, 1); return r / r.sum()

def skin_weights(m, tri, w, count):
    """blend the three corners' influences, keep the strongest `count`"""
    acc = {}
    for i, k in zip(tri, w):
        for j, x in zip(m.J[i], m.W[i]):
            if x > 0: acc[int(j)] = acc.get(int(j), 0) + k * x
    top = sorted(acc.items(), key=lambda q: -q[1])[:count]; s = sum(x for _, x in top)
    return [j for j, _ in top] + [0] * (4 - len(top)), [x / s for _, x in top] + [0.] * (4 - len(top))

# ------------------------------------------------------------------ the skin
def shell(m, keep, level, tris):
    """one closed skin round the faces whose corners are all in `keep`"""
    ids, F = sub(m, keep)
    o = obj(m.V[ids], F); r = o.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = VOXEL[level]
    s = o.modifiers.new('s', 'SMOOTH'); s.iterations = 3 if level != 'tiny' else 2; s.factor = .5
    V, F = arrays(evaluated(o)); bpy.data.objects.remove(o)
    # drop what can never be seen: inner walls, insides of sleeves and gown
    N = vnormals(V, F); bv = tree(V, F); rng = np.random.default_rng(5); d = rng.normal(size=(700, 3)); d /= np.linalg.norm(d, axis=1)[:, None]; d = d[d[:, 1] > -.75][:260]; D = [Vector(q) for q in d]
    vis = np.zeros(len(V), bool)
    for i in range(len(V)):
        s = Vector(V[i] + N[i] * .006); c = d @ N[i]
        for k in np.argsort(-c)[:150]:
            if c[k] < .05: break
            if bv.ray_cast(s, D[k])[0] is None: vis[i] = True; break
    F = F[vis[F].any(1)]; ids = np.unique(F); mp = np.full(len(V), -1); mp[ids] = np.arange(len(ids)); V, N, F = V[ids], N[ids], mp[F]
    dense = tree(V, F); dF, dN = F, N
    o = obj(V, F); q = o.modifiers.new('d', 'DECIMATE'); q.ratio = tris / len(F); q.use_collapse_triangulate = True; q.use_symmetry = False
    ev = evaluated(o); V, F = arrays(ev); bpy.data.objects.remove(o)
    F = F[np.unique(np.sort(F, 1), axis=0, return_index=True)[1]]; F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
    R = Mesh(); R.V = V; n = len(V); R.N = np.zeros((n, 3)); R.J = np.zeros((n, 4), int); R.W = np.zeros((n, 4))
    sf = m.F[keep[m.F].all(1)]; st = tree(m.V, sf)
    for i, v in enumerate(V):
        h = dense.find_nearest(Vector(v)); R.N[i] = dN[dF[h[2]]].mean(0)
        h = st.find_nearest(Vector(v)); tri = sf[h[2]]; R.J[i], R.W[i] = skin_weights(m, tri, bary(np.array(h[0]), *m.V[tri]), 2)
    if level == 'tiny': R.N = R.N / (np.linalg.norm(R.N, axis=1)[:, None] + 1e-12) * .5 + vnormals(V, F)     # a corner on a small bump must not shade the big faces round it
    R.N /= np.linalg.norm(R.N, axis=1)[:, None] + 1e-12; R.F = F; return R

def make_skin(m, level, tris):
    global TEX
    TEX = TEXS[level]; k = LEVELS.index(level); ill = m.part == 'symptom'
    R = shell(m, ~((m.part == 'face') | m.thin | ill), level, tris[k]); R.sym = np.zeros(len(R.F), bool)
    if ill.any():
        S = shell(m, ill, level, tris[k + 3]); R.F = np.vstack([R.F, S.F + len(R.V)]); R.sym = np.r_[R.sym, np.ones(len(S.F), bool)]
        for a in 'VNJW': setattr(R, a, np.vstack([getattr(R, a), getattr(S, a)]))
    unwrap(m, R, level); paint(m, R, level); return R

def unwrap(m, R, level):
    V, F = R.V, R.F; fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); fn /= np.linalg.norm(fn, axis=1)[:, None] + 1e-12
    # big triangles reach over the edge of the face: they count when their middle is on it, on a wider picture
    x0, y0, x1, y1 = FACE_BOX; P = V[F]; mid = P.mean(1); w = dict(mid=0, far=.09, tiny=.3)[level]; inside = (mid[:, 0] > x0) & (mid[:, 0] < x1) & (mid[:, 1] > y0) & (mid[:, 1] < y1)
    x0, y0, x1, y1 = x0 - w, y0 - w, x1 + w, y1 + w; inside &= ((P[:, :, 0] > x0) & (P[:, :, 0] < x1) & (P[:, :, 1] > y0) & (P[:, :, 1] < y1)).all(1)
    head = m.joints.index('head'); rigid = (R.J[:, 0] == head)[F].all(1)
    R.face = inside & rigid & ~R.sym & (fn[:, 2] > (.3 if w < .1 else .2)) & (P[:, :, 2].min(1) > (.05 if w < .1 else -.05))
    UV = np.zeros((len(F), 3, 2)); rest = np.where(~R.face)[0]
    o = obj(V, F[rest]); o.data.uv_layers.new(name='u'); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(78), island_margin=3 / TEX, scale_to_bounds=False)
    try: bpy.ops.uv.pack_islands(margin=3 / TEX, rotate=True, scale=True)
    except Exception as e: print('pack', e)
    bpy.ops.object.mode_set(mode='OBJECT'); u = np.empty(len(o.data.loops) * 2); o.data.uv_layers.active.data.foreach_get('uv', u); u = u.reshape(-1, 2)
    assert len(o.data.polygons) == len(rest), 'validate() dropped faces'
    for p in o.data.polygons: UV[rest[p.index]] = u[list(p.loop_indices)]
    bpy.data.objects.remove(o)
    UV[~R.face] = np.clip(UV[~R.face], .002, .998)
    f = P[R.face][:, :, :2]; pad = .04; UV[R.face] = pad + (f - [x0, y0]) / [x1 - x0, y1 - y0] * (1 - 2 * pad)
    R.UV = UV
    print('  faces painted on the face tile', int(R.face.sum()), 'of', len(F))

def raster(UV, res):
    """texel centre -> (triangle, barycentric)"""
    T = np.full((res, res), -1); B = np.zeros((res, res, 3))
    for t, q in enumerate(UV * res):
        lo = np.maximum(np.floor(q.min(0) - 1), 0).astype(int); hi = np.minimum(np.ceil(q.max(0) + 1), res).astype(int)
        if (hi <= lo).any(): continue
        X, Y = np.meshgrid(np.arange(lo[0], hi[0]) + .5, np.arange(lo[1], hi[1]) + .5); a, b, c = q
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9: continue
        v = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / d; w = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / d; u = 1 - v - w
        e = -.02; ok = (u >= e) & (v >= e) & (w >= e); s = np.s_[lo[1]:hi[1], lo[0]:hi[0]]
        ok &= (T[s] < 0) | ((u >= 0) & (v >= 0) & (w >= 0)); T[s] = np.where(ok, t, T[s]); B[s] = np.where(ok[..., None], np.stack([u, v, w], -1), B[s])
    return T, B

def fill(img, mask, grow=0):
    """give every empty texel the average colour of its neighbourhood (pull-push), so mipmaps never pick up background"""
    for _ in range(grow):     # first straight outwards, so that no other island's colour touches an edge
        a = np.zeros_like(img); c = np.zeros(mask.shape)
        for d in ((0, 1), (0, -1), (1, 0), (-1, 0)): q = np.roll(mask, d, (0, 1)); a += np.roll(img, d, (0, 1)) * q[..., None]; c += q
        g = ~mask & (c > 0); img = np.where(g[..., None], a / np.maximum(c, 1)[..., None], img); mask = mask | g
    h, w = mask.shape; k = mask[..., None].astype(float); img = img * k
    if h % 2 or w % 2 or h < 4: return np.where(k > 0, img, img.sum((0, 1)) / max(1, k.sum()))
    q = lambda a: a.reshape(h // 2, 2, w // 2, 2, -1).sum((1, 3)); n = q(k); low = fill(np.where(n > 0, q(img) / np.maximum(n, 1), 0), n[..., 0] > 0)
    return np.where(k > 0, img, low.repeat(2, 0).repeat(2, 1))

def add_thin(m, R, uv):
    """glasses as real geometry, all their corners on one plain texel"""
    ids, F = sub(m, m.thin); key = {}; rep = np.array([key.setdefault(tuple(np.round(m.V[g], 5)), len(key)) for g in ids]); first = np.array([ids[np.where(rep == k)[0][0]] for k in range(len(key))])
    F = rep[F]; F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]; o = obj(m.V[first], F); d = o.modifiers.new('d', 'DECIMATE'); d.ratio = 420 / len(F); d.use_collapse_triangulate = True
    V, F = arrays(evaluated(o)); bpy.data.objects.remove(o); n = len(R.V); k = len(V); h = m.joints.index('head')
    R.V = np.vstack([R.V, V]); R.N = np.vstack([R.N, vnormals(V, F)]); R.F = np.vstack([R.F, F + n]); R.J = np.vstack([R.J, np.full((k, 4), h)]); R.W = np.vstack([R.W, np.tile([1., 0, 0, 0], (k, 1))])
    R.uv = np.vstack([R.uv, np.tile(uv, (k, 1))]); R.flag = np.r_[R.flag, np.zeros(k)]

def paint(m, R, level):
    V = R.V; SS = 2; real_glasses = level == 'mid'; reach = dict(mid=.045, far=.045, tiny=.07)[level]; own = lambda c: ALPHA[np.round(c * 2).astype(int)]
    ill = (m.part == 'symptom')[m.F].any(1); well = ~ill & ~(m.thin[m.F].any(1)) if real_glasses else ~ill
    def look(bv, p, n, reach):
        s = Vector(p + n * reach); d = Vector(-n); left = reach * 2.2
        for _ in range(6):
            h = bv.ray_cast(s, d, left)
            if h[0] is None: break
            if h[1].dot(d) < 0: return h[0], h[2]
            left -= h[3] + 1e-4; s = h[0] + d * 1e-4
        h = bv.find_nearest(Vector(p)); return h[0], h[2]
    def bake(tile, res, MV, front):
        """the symptom is painted from its own faces, everything else from all others"""
        srcs = [m.F[well], m.F[ill]]; bvs = [tree(MV, q) if len(q) else None for q in srcs]
        T, B = raster(R.UV[tile], res * SS); fi = np.where(tile)[0]; img = np.zeros((res * SS, res * SS, 4)); ys, xs = np.where(T >= 0)
        t = fi[T[ys, xs]]; b = B[ys, xs][:, :, None]; f = R.F[t]; P = (b * V[f]).sum(1); N = (b * R.N[f]).sum(1); N /= np.linalg.norm(N, axis=1)[:, None] + 1e-12; Q = np.empty_like(P); K = np.empty(len(P), int); G = R.sym[t].astype(int)
        for i, (p, n, g) in enumerate(zip(P, N, G)):
            bv = bvs[g]
            if front:
                h = bv.ray_cast(Vector((p[0], p[1], 3)), Vector((0, 0, -1))); q, k = (h[0], h[2]) if h[0] is not None else look(bv, p, n, .05)
            else: q, k = look(bv, p, n, .13 if p[1] > 1.45 and p[1] < 1.75 and m.thin.any() else reach)
            Q[i] = q; K[i] = k
        for g in (0, 1):     # colours of all texels at once
            o = np.where(G == g)[0]
            if not len(o): continue
            tr = srcs[g][K[o]]; A = MV[tr]; v0, v1, v2 = A[:, 1] - A[:, 0], A[:, 2] - A[:, 0], Q[o] - A[:, 0]; dot = lambda x, y: (x * y).sum(1)
            d00, d01, d11, d20, d21 = dot(v0, v0), dot(v0, v1), dot(v1, v1), dot(v2, v0), dot(v2, v1); d = d00 * d11 - d01 * d01; ok = np.abs(d) > 1e-18; d = np.where(ok, d, 1)
            v, w = np.where(ok, (d11 * d20 - d01 * d21) / d, 0), np.where(ok, (d00 * d21 - d01 * d20) / d, 0); W = np.clip(np.stack([1 - v - w, v, w], 1), 0, 1); W /= W.sum(1)[:, None]
            c = (W[:, :, None] * m.C[tr]).sum(1); c[:, 3] = own(m.C[tr[:, 0], 3]); img[ys[o], xs[o]] = c
        k = T >= 0; img = fill(img, k, 6); return img.reshape(res, SS, res, SS, 4).mean((1, 3))
    body = bake(~R.face, TEX, m.V, False); H = TEX // 2; tiles = []
    for w in FACES: tiles.append(bake(R.face, H, m.V + sum((m.M[k] * x for k, x in w.items()), np.zeros_like(m.V)), True))
    aw, ah = TEX * 2, TEX + H; atlas = np.zeros((ah, aw, 4)); atlas[:TEX, :TEX] = body; place = lambda i: ((i // 2) * H, TEX + (i % 2) * H) if i < 4 else (TEX, (i - 4) * H)
    for i, t in enumerate(tiles): y, x = place(i); atlas[y:y + H, x:x + H] = t
    y, x = place(7); atlas[y:y + H, x:x + H, :3] = GLASSES.get(m.name, GLASSES['doctor']) * .93
    a = np.clip(atlas, 0, 1); c = a[..., :3]; a[..., :3] = np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055); a[..., 3] = np.maximum(1 - a[..., 3], 2 / 255)  # alpha 1 = plain, .5 = tinted; never 0 (hair), there WebP throws the colour away
    R.image = np.round(a * 255).astype(np.uint8)
    # final uv in the whole atlas; row 0 of the image is v = 0 in glTF
    U = R.UV.copy(); U[~R.face] *= [TEX / aw, TEX / ah]; U[R.face] = [TEX / aw, 0] + U[R.face] * [H / aw, H / ah]
    # split vertices along seams; faces on the face tile carry a flag so the shader can switch faces
    seen = {}; o = []; uv = []; fl = []; F = np.empty_like(R.F)
    for i, f in enumerate(R.F):
        for k in range(3):
            t = (int(f[k]), bool(R.face[i]), *np.round(U[i, k], 5)); j = seen.setdefault(t, len(o))
            if j == len(o): o.append(f[k]); uv.append(U[i, k]); fl.append(1. if R.face[i] else .5 if R.sym[i] else 0.)
            F[i, k] = j
    o = np.array(o); R.V, R.N, R.J, R.W, R.F, R.uv, R.flag = R.V[o], R.N[o], R.J[o], R.W[o], F, np.array(uv), np.array(fl)
    if real_glasses and m.thin.any(): add_thin(m, R, [(x + H / 2) / aw, (y + H / 2) / ah])

# ------------------------------------------------------------------ glb out
def picture(img, f):
    """WebP, colours nearly lossless, alpha exact"""
    h, w, _ = img.shape; i = bpy.data.images.new('p', w, h, alpha=True); i.alpha_mode = 'CHANNEL_PACKED'; i.pixels.foreach_set((img[::-1] / 255).astype(np.float32).ravel())
    i.file_format = 'WEBP'; i.save(filepath=f, quality=94); bpy.data.images.remove(i); return open(f, 'rb').read()

def cache_order(F, n):
    """reorder triangles for the GPU's vertex cache (greedy, small LRU), then vertices by first use"""
    F = [tuple(map(int, f)) for f in F]; by = [[] for _ in range(n)]
    for i, f in enumerate(F):
        for v in f: by[v].append(i)
    left = [len(b) for b in by]; done = [False] * len(F); lru = []; out = []; nxt = 0
    def score(v):
        s = 2 / math.sqrt(left[v]) if left[v] else 0
        if v in lru: p = lru.index(v); s += .75 if p < 3 else (1 - (p - 3) / 13) ** 1.5
        return s
    while len(out) < len(F):
        c = {i for v in lru for i in by[v] if not done[i]}
        if c: b = max(c, key=lambda i: sum(score(v) for v in F[i]))
        else:
            while done[nxt]: nxt += 1
            b = nxt
        done[b] = True; out.append(F[b])
        for v in F[b]: left[v] -= 1
        lru = (list(F[b]) + [v for v in lru if v not in F[b]])[:16]
    F = np.array(out); order = []; mp = {}
    for v in F.ravel():
        if v not in mp: mp[v] = len(order); order.append(v)
    return np.vectorize(mp.get)(F), np.array(order)

def runs(a):
    """surface kind of every vertex of the original model, as [count, kind * 2, ...] in file order"""
    a = np.round(a * 2).astype(int); cut = np.r_[0, np.where(np.diff(a))[0] + 1, len(a)]
    return [int(x) for i in range(len(cut) - 1) for x in (cut[i + 1] - cut[i], a[cut[i]])]

def write(name, m, skins):
    used = sorted({int(j) for R in skins for j in R.J[R.W > 0]} | {int(j) for j in m.J[m.W > 0]}); mp = {j: i for i, j in enumerate(used)}
    bin_ = bytearray(); views = []; accs = []
    def view(d, target=None):
        while len(bin_) % 4: bin_.append(0)
        v = dict(buffer=0, byteOffset=len(bin_), byteLength=len(d)); views.append({**v, 'target': target} if target else v); bin_.extend(d); return len(views) - 1
    def acc(a, ty, norm=False, target=34962, mm=False, stride=None):
        ct = next(k for k, t in CT.items() if a.dtype == t); r = dict(bufferView=view(a.tobytes(), target), componentType=ct, count=len(a), type=ty)
        if norm: r['normalized'] = True
        if stride: views[r['bufferView']]['byteStride'] = stride
        if mm: r['min'], r['max'] = a.min(0).tolist(), a.max(0).tolist()
        accs.append(r); return len(accs) - 1
    meshes = []
    for nm, R in zip(LEVELS, skins):
        F, o = cache_order(R.F, len(R.V)); f4 = lambda a: a[o].astype(np.float32)
        J = np.vectorize(lambda j, w: mp[j] if w > 0 else 0)(R.J, R.W)
        at = dict(POSITION=acc(f4(R.V), 'VEC3', mm=True), NORMAL=acc(np.c_[np.round(R.N[o] * 127), np.zeros(len(o))].astype(np.int8), 'VEC3', True, stride=4), JOINTS_0=acc(J[o].astype(np.uint8), 'VEC4'), WEIGHTS_0=acc(np.c_[255 - np.round(R.W[o, 1] * 255), np.round(R.W[o, 1:] * 255)].astype(np.uint8), 'VEC4', True))
        at['TEXCOORD_0'] = acc(np.round(np.clip(R.uv[o], 0, 1) * 65535).astype(np.uint16), 'VEC2', True); at['_FACE'] = acc(f4(R.flag), 'SCALAR')
        prim = dict(attributes=at, indices=acc(F.ravel().astype(np.uint16), 'SCALAR', target=34963), material=len(meshes)); meshes.append(dict(name=nm, primitives=[prim]))
        print('  ', nm, 'tris', len(F), 'verts', len(o))
    os.makedirs(TMP, exist_ok=True); P = [picture(R.image, os.path.join(TMP, f'{name}_{nm}.webp')) for nm, R in zip(LEVELS, skins)]
    pbr = dict(metallicFactor=0, roughnessFactor=.62)
    j = dict(asset=dict(version='2.0', generator='crowd.py'), extras=dict(joints=[m.joints[k] for k in used], kinds=runs(m.C[:, 3])), scene=0, scenes=[dict(nodes=[0, 1, 2])], nodes=[dict(name=n, mesh=i) for i, n in enumerate(LEVELS)],
             meshes=meshes, materials=[dict(name=n, pbrMetallicRoughness={**pbr, 'baseColorTexture': dict(index=i)}) for i, n in enumerate(LEVELS)],
             extensionsUsed=['EXT_texture_webp', 'KHR_mesh_quantization'], extensionsRequired=['EXT_texture_webp', 'KHR_mesh_quantization'], textures=[dict(sampler=0, extensions=dict(EXT_texture_webp=dict(source=i))) for i in range(3)], samplers=[dict(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=33071)], images=[dict(mimeType='image/webp', bufferView=view(q)) for q in P], accessors=accs, bufferViews=views, buffers=[dict(byteLength=len(bin_))])
    while len(bin_) % 4: bin_.append(0)
    j['buffers'][0]['byteLength'] = len(bin_); s = json.dumps(j, separators=(',', ':')).encode(); s += b' ' * (-len(s) % 4); os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, name + '.glb'), 'wb') as f:
        f.write(b'glTF' + struct.pack('<II', 2, 28 + len(s) + len(bin_)) + struct.pack('<I', len(s)) + b'JSON' + s + struct.pack('<I', len(bin_)) + b'BIN\0' + bytes(bin_))
    print('BUILT', name, round((28 + len(s) + len(bin_)) / 1024), 'KB, pictures', [round(len(q) / 1024) for q in P], 'KB')

if __name__ == '__main__':
    for n in (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []) or NAMES:
        t = time.time(); bpy.ops.wm.read_factory_settings(use_empty=True); m = read(n)
        write(n, m, [make_skin(m, l, TRIS[n]) for l in LEVELS]); print('  ', round(time.time() - t, 1), 's', flush=True)
