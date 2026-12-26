"""The eleven characters of phase 3, built from the same parts as characters.py (which registers them, see MORE at the end).

Every function returns (head parts, body parts, symptom parts). Symptom parts become a mesh of their own, `symptom`,
which src/render/crowd.ts shrinks away once the patient is cured; the head and body below them are complete.
"""
import bmesh, math
import numpy as np
from mathutils import Vector, Quaternion
from characters import *

SKIN_DARK = P['wood_dark'] * [1.0, .9, .92]
SKIN_DEEP = P['wood_dark'] * .55 + P['wood'] * .45
SKIN_WARM = P['skin'] * .55 + P['skin_tan'] * .45
JAM = P['purple'] * [.62, .3, .42] + P['red'] * [.42, .55, .5]        # raspberry, on purpose nothing like blood
JAM_LIGHT = JAM * .7 + P['pink'] * .3
ICE = P['sky'] * .45 + P['blue'] * .55

# ------------------------------------------------------------------ small helpers
def rot(axis, a): return np.array(Quaternion(axis, a).to_matrix())
def moved(p, R=None, t=(0, 0, 0)):
    p.V = (p.V @ np.asarray(R).T if R is not None else p.V) + np.asarray(t); return p

def rrect(a, b, r, z, n=8):
    """rounded rectangle, 4 * n points"""
    r = min(r, a - 1e-3, b - 1e-3); P_ = []
    for i, (sx, sy) in enumerate(((1, -1), (1, 1), (-1, 1), (-1, -1))):
        for t in np.linspace(0, PI / 2, n):
            w = -PI / 2 + i * PI / 2 + t; P_.append((sx * (a - r) + math.cos(w) * r, sy * (b - r) + math.sin(w) * r, z))
    return np.array(P_)

def rbox(half, col, r=.1, edge=None, mat='vinyl', n=6, m=4, mid=3, taper=1.):
    """box with every edge rounded, centred on the origin; taper = width at the top"""
    a, b, h = half; e = edge or r; R = []
    zs = [(-h + e * (1 - math.sin(t)), e * (1 - math.cos(t))) for t in np.linspace(PI / 2, .0, m)] + [(z, 0) for z in np.linspace(-h + e, h - e, mid + 2)[1:-1]] + [(h - e * (1 - math.sin(t)), e * (1 - math.cos(t))) for t in np.linspace(0, PI / 2, m)]
    for z, i in zs:
        k = 1 + (taper - 1) * (z + h) / (2 * h); R.append(rrect((a - i) * k, (b - i) * k, max(.02, r - i * .5), z, n))
    V, F = sew(R); return Part(V, F, col, mat)

def spot(bv, x, z, r, col, h=.012, side=None, n=14, squash=1.):
    """round patch that hugs the head; side None = seen from the front, else a direction angle round the head (0 = front, + = left)"""
    a = side or 0.; d = np.array([math.sin(a), -math.cos(a), 0]); u = np.array([math.cos(a), math.sin(a), 0]); t = np.arange(n) / n * 2 * PI; R = []
    for k, q in ((1., -.012), (1., .4), (.86, 1.), (.4, 1.15)):
        ring = []
        for c in t:
            o = u * (x + math.cos(c) * r * k) + np.array([0, 0, z + math.sin(c) * r * squash * k]); hit = bv.ray_cast(Vector(o + d * 3), Vector(-d)); y = np.array(hit[0]) if hit[0] is not None else o + d * .3
            ring.append(y + d * (q * h if q > 0 else q))
        R.append(np.array(ring))
    V, F = sew(R, cap0=False); return Part(V, F, col).bone('head')

def ground(bv, x, y):
    h = bv.ray_cast(Vector((x, y, 4)), Vector((0, 0, -1))); return h[0].z if h[0] is not None else 2.1

def moustache(fc, col, w=.17, z=1.44, curl=0., r=.045):
    ps = []
    for s in (1, -1):
        K = np.array([(.012, z), (w * .42, z + .012), (w * .8, z - .02), (w, z - .015 + curl * .5), (w * 1.02 if curl else w * 1.08, z + curl)]); K = spline(np.c_[np.linspace(0, 1, 5), K], np.linspace(0, 1, 9))
        path = [(s * x, fc.y(s * min(x, .3), min(q, z + .03))[1] - .03, q) for x, q in K]; ps.append(tube(path, np.interp(np.linspace(0, 1, 9), [0, .35, 1], [r * .8, r, r * .3]), 8, col=col).bone('head'))
    return ps

def short_hair(bm, lay): smooth_mouth(bm, lay, 4)
def under_hat(bm, lay):
    """hair pressed flat above the ears, so that nothing pokes through"""
    smooth_mouth(bm, lay, 4)
    for v in bm.verts:
        if v.co.z > 1.86: k = 1 - .22 * min(1, (v.co.z - 1.86) / .2); v.co.x *= k; v.co.y *= k; v.co.z = 1.86 + (v.co.z - 1.86) * .3

def pinned(k_side=.02, k_back=.26, ztop=1.62, keep=.54):
    """the long bob pulled up into a round nape"""
    def ed(bm, lay):
        smooth_mouth(bm, lay)
        for v in bm.verts:
            if not v.link_faces or any(f[lay] == 0 for f in v.link_faces) or v.co.z > ztop: continue
            t = (ztop - v.co.z) / .46; g = float(smooth(-.2, .15, v.co.y)); v.co.z = ztop - (ztop - v.co.z) * (1 - (1 - keep - .16 * g) * t)
            k = 1 - (k_side + (k_back - k_side) * g) * t * t; v.co.x *= k; v.co.y = .02 + (v.co.y - .02) * k
    return ed

def no_tail(bm, lay):
    smooth_mouth(bm, lay)
    for v in bm.verts:
        if v.co.y > .43: v.co.y = .43 + (v.co.y - .43) * .02; v.co.z = max(v.co.z, 1.35)

def common(skin, sleeve_col, trim, shoes, band=None, leg_col=None, end=.47):
    return sleeve(sleeve_col, end, .126, .124, trim) + [forearm(skin, .40), hand(skin)] + ([wristband(band)] if band is not None else []) + leg(skin if leg_col is None else leg_col, .088, .1, .07) + shoe(shoes, P['cream'], True)

# ------------------------------------------------------------------ patients
def patient_ice(rig, head):
    skin = P['skin_pink'] * .74 + P['sky'] * .26; hair = P['sky'] * .5 + P['white'] * .5
    hp = head_parts(head, skin, hair, edit=short_hair); skin_shade(hp[0]); hp[1].grad(1.5, 2.15, np.array([.62, .82, .96])); bv = bvh_of(hp); fc = Face(bv)
    m = {'': (1.365, .082, -.012, -.044, .014), 'blink': (1.365, .082, -.012, -.044, .014), 'happy': (1.385, .11, -.01, -.11, .012), 'sad': (1.35, .066, .024, .002, -.022)}
    H = hp + face_set(fc, brow=P['blue'], brow_z=1.79, brow_w=.075, brow_h=.02, mouth=m, blush=P['blue'] * .45 + P['pink'] * .55, brow_tilt=-.12)
    H.append(ball((0, fc.y(0, 1.53)[1] - .0, 1.53), (.058, .05, .05), P['pink'] * .5 + P['coral'] * .5, 12, 8).bone('head'))     # cold nose
    # frozen spikes of hair
    for x, y, L, lx, ly, r in ((0, -.18, .30, 0, -.10, .12), (-.24, -.08, .27, -.13, -.05, .11), (.24, -.08, .27, .13, -.05, .11), (-.12, .12, .28, -.07, .08, .115), (.14, .14, .28, .08, .10, .115), (-.36, .1, .2, -.16, .06, .095), (.36, .1, .2, .16, .06, .095), (0, .3, .22, 0, .16, .1)):
        z = ground(bv, x, y) - .05; b = np.array([x, y, z]); t = b + [lx, ly, L]
        H.append(tube([b, b * .65 + t * .35, b * .3 + t * .7, t], [r, r * .78, r * .46, r * .14], 8, col=hair).grad(z, z + L, np.array([.55, .8, .98])).bone('head'))
    B = gown_body(GOWN, P['lilac'], P['blue'], dot_grid([P['white']])) + [neck(GOWN, skin)]
    B += bothsides(common(skin, P['lilac'], P['blue'], P['blue'], P['white']))
    # scarf keeps the neck warm and marks the edge of the ice
    B.append(ring_tube(GOWN, 1.17, .035, .062, P['coral'], 28).weight(w_torso))
    c = GOWN.at(.5, 1.12, .06)[0]; B.append(tube([c, c + [.02, -.05, -.10], c + [.03, -.05, -.24]], .055, 8, col=P['coral'], flat=.6).weight(w_torso))
    hips = lambda x, y, z: {'hips': .6, 'spine': .4}
    S = [moved(rbox((.56, .5, .4), ICE, .13, .1, 'gloss', 7, 4, 4, .95), None, (0, -.01, .585)).weight(hips)]
    S[0].grad(.15, .9, np.array([.70, .84, .97]))
    snow = [ball((math.cos(a) * .40, math.sin(a) * .35 - .01, .975), (.17, .16, .055 + .02 * math.sin(a * 3)), (1, 1, 1), 12, 8) for a in np.arange(9) / 9 * 2 * PI] + [moved(rbox((.48, .43, .035), (1, 1, 1), .13, .03), None, (0, -.01, .965))]
    S.append(fuse(snow, .02, 4, 700, P['white']).weight(hips))
    for x, z, a, L in ((-.30, .72, .35, .17), (-.20, .62, .35, .08), (.30, .42, .35, .13)):     # light on the ice
        d = np.array([math.sin(a), 0, math.cos(a)]) * L; q = np.array([x, -.505, z]); S.append(tube([q - d / 2, q, q + d / 2], .022, 6, col=P['white'], flat=1.).weight(hips))
    return H, B, S

def patient_robot(rig, head):
    metal, dark = P['grey_light'] * .62 + P['grey'] * .38, P['grey_dark']
    skull = moved(rbox((.50, .43, .42), metal, .15, .13, n=7, m=5, mid=4, taper=.96), None, (0, .0, 1.68)).grad(1.2, 1.9, np.array([.74, .78, .88]))
    plate = moved(rbox((.40, .06, .29), P['white'] * .7 + P['sky'] * .3, .055, .05, n=5, m=3, mid=2), None, (0, -.40, 1.61))
    H = [skull.bone('head'), plate.bone('head')]; bv = bvh_of(H); fc = Face(bv)
    m = {'': (1.40, .10, -.014, -.046, .02), 'blink': (1.40, .10, -.014, -.046, .02), 'happy': (1.42, .13, -.01, -.12, .012), 'sad': (1.385, .075, .024, .002, -.022)}
    H += face_set(fc, eye_z=1.63, ea=.07, eb=.09, brow=dark, brow_z=1.80, brow_w=.07, brow_h=.018, mouth=m, blush=P['coral'])
    H.append(ball((0, -.465, 1.52), (.034, .03, .034), P['orange'], 12, 8).bone('head'))
    # ears are big bolts, a spring antenna on top
    for s in (1, -1):
        for x, r, w, c in ((.50, .15, .05, dark), (.55, .115, .06, P['orange'])): H.append(ball((s * x, -.0, 1.65), (w, r, r), c, 6 if c is not dark else 18, 7, e=.5).bone('head'))
        H.append(tube([(s * .612, 0, 1.59), (s * .612, 0, 1.65), (s * .612, 0, 1.71)], .02, 6, col=dark).bone('head'))
    H.append(ball((0, 0, 2.10), (.15, .15, .06), dark, 18, 8, e=.7).bone('head'))
    t = np.linspace(0, 1, 30); H.append(tube(np.stack([np.cos(t * 6 * PI) * .055, np.sin(t * 6 * PI) * .055, 2.13 + t * .22], 1), .02, 6, col=P['grey'] * .9).bone('head'))
    H.append(ball((0, 0, 2.45), .115, P['red'], 18, 12, mat='gloss').bone('head'))
    for x in (-.42, .42):
        for z in (1.36, 1.97): H.append(ball((x, -.36 if z < 1.5 else -.33, z), (.026, .02, .026), dark, 10, 6).bone('head'))
    # body: a rounded tin with a control panel
    sp = lambda x, y, z: {'spine': 1 - .45 * float(smooth(.9, 1.15, z)), 'chest': .45 * float(smooth(.9, 1.15, z))} if z > .6 else w2('hips', 'spine', smooth(.4, .6, z))
    B = [moved(rbox((.37, .31, .40), metal, .13, .1, n=6, m=4, mid=4, taper=.80), None, (0, 0, .82)).grad(.3, .95, np.array([.72, .77, .88])).weight(sp)]
    B.append(moved(rbox((.39, .33, .05), P['orange'], .13, .045, n=6, m=3, mid=1), None, (0, 0, .56)).weight(sp))
    B.append(tube(np.stack([np.cos(np.arange(16) / 8 * PI) * .15, np.sin(np.arange(16) / 8 * PI) * .15, np.full(16, 1.24)], 1), .045, 8, True, dark, up=(0, 0, 1)).weight(w_torso))
    pan = rot((1, 0, 0), -.12); at = lambda x, z, d=0.: np.array([x, -.283 - (1.02 - z) * .14 - d, z])
    B.append(moved(rbox((.21, .03, .15), P['navy'], .04, .025, n=4, m=3, mid=1), pan, at(0, .90)).weight(sp))
    for x, z, c, r in ((-.12, .97, 'coral', .038), (0, .97, 'yellow', .038), (.12, .97, 'green', .038)): B.append(ball(at(x, z, .035), (r, .025, r), P[c], 14, 7, mat='gloss').weight(sp))
    for i, (x, h) in enumerate(((-.12, .05), (-.06, .08), (0, .035), (.06, .07), (.12, .055))): B.append(tube([at(x, .81, .035), at(x, .81 + h * .5, .035), at(x, .81 + h, .035)], .02, 6, col=P['aqua']).weight(sp))
    # tin arms and legs with rubber rings
    L = [ball((.235, 0, 1.107), (.12, .125, .125), P['orange'], 16, 10).weight(w_arm)]
    x = np.linspace(.30, .72, 25); L.append(lathe_x([(q, .066 + .013 * math.cos(i * PI / 1.5)) for i, q in enumerate(x)], 12, P['grey'] * .92).weight(w_arm))
    L += [lathe_x([(.655, .05), (.66, .085), (.70, .098), (.745, .094), (.755, .05)], 14, P['orange']).weight(w_arm), hand(metal)]
    a = np.arange(14) / 7 * PI; R = [np.stack([.171 + np.cos(a) * (.082 + .012 * math.cos(i * PI / 1.5)), .004 + np.sin(a) * (.082 + .012 * math.cos(i * PI / 1.5)), np.full(14, z)], 1) for i, z in enumerate(np.linspace(.12, .52, 19))]
    V, F = sew(R); L.append(Part(V, F, P['grey'] * .92).weight(w_leg))
    L.append(moved(rbox((.125, .20, .075), P['orange'], .07, .055, n=5, m=4, mid=1, taper=.9), None, (.171, -.07, .076)).weight(w_foot))
    L.append(moved(rbox((.13, .205, .022), dark, .07, .018, n=5, m=2, mid=1), None, (.171, -.07, .022)).weight(w_foot))
    return H, B + bothsides(L), []

def blossom(c, R, kind, r, col, eye, n=6):
    """flower head looking along +Z of R"""
    ps = []; c = np.asarray(c, float)
    if kind == 'tulip':
        for i in range(5):
            a = i / 5 * 2 * PI; ps.append(moved(ball((math.cos(a) * r * .34, math.sin(a) * r * .34, r * .55), (r * .42, r * .42, r * .78), col * (1 - .07 * (i % 2)), 10, 7), R, c))
        return ps
    for i in range(n):
        a = i / n * 2 * PI; p = ball((r * .62, 0, .012), (r * .47, r * (2.1 / n + .06), r * .15), col, 10, 6); ps.append(moved(moved(p, rot((0, 1, 0), -.16)), R @ rot((0, 0, 1), a), c))
    ps.append(moved(ball((0, 0, r * .12), (r * .34, r * .34, r * .24), eye, 12, 7), R, c)); return ps

def leaf(o, d, L, w, col):
    """flat pointed leaf from o along d"""
    o, d = np.asarray(o, float), np.asarray(d, float); d = d / np.linalg.norm(d); s = np.cross(d, [0, 0, 1]); s /= np.linalg.norm(s); up = np.cross(s, d); R = []
    for k in np.linspace(0, 1, 8):
        q = w * math.sin(PI * min(1, k * .92 + .06)) ** .8; u = np.linspace(-1, 1, 5); m = o + d * L * k - np.array([0, 0, 1]) * L * .35 * k * k
        t = [m + s * x * q + up * (abs(x) ** 1.5 * q * .35 + .012 * (1 - x * x) ** .5) for x in u]; b = [m + s * x * q + up * (abs(x) ** 1.5 * q * .35 - .012 * (1 - x * x) ** .5) for x in u][::-1][1:-1]; R.append(np.array(t + b))
    V, F = sew(R); return Part(V, F, col).grad(o[2] - L * .5, o[2] + L * .6, np.array([.75, .9, .75]))

def patient_flower(rig, head):
    hair = P['hair_brown'] * [.8, .68, .65]
    hp = head_parts(head, SKIN_WARM, hair, edit=pinned(.0, .12, 1.62, .8)); skin_shade(hp[0]); hp[1].grad(1.2, 1.95, np.array([.72, .7, .78])); bv = bvh_of(hp); fc = Face(bv)
    H = hp + face_set(fc, brow=hair * .8, brow_z=1.73, brow_w=.05, brow_h=.013, mouth=MOUTH, blush=P['blush'], ea=.066, eb=.086)
    S = []
    # a nest of leaves, then the bouquet
    for i in range(11):
        a = i / 11 * 2 * PI + .2; q = .26 + .03 * (i % 2); x, y = math.sin(a) * q, -math.cos(a) * q * .9; S.append(leaf((x * .6, y * .6, ground(bv, x * .6, y * .6) + .02), (math.sin(a), -math.cos(a), .42 if i % 2 else .1), .34, .105, P['green'] if i % 2 else P['green'] * .6 + P['green_dark'] * .4))
    F_ = [(0, -.10, .36, 'daisy', .215, 'yellow', 'wood_dark', 9), (-.27, -.13, .22, 'daisy', .185, 'pink', 'yellow', 6), (.27, -.12, .23, 'daisy', .18, 'white', 'yellow', 7),
          (-.16, .15, .37, 'tulip', .155, 'red', None, 5), (.17, .14, .39, 'tulip', .155, 'purple', None, 5), (.0, .30, .22, 'daisy', .18, 'coral', 'yellow', 6), (-.38, .10, .12, 'daisy', .13, 'lilac', 'yellow', 6), (.39, .10, .12, 'daisy', .13, 'coral', 'yellow', 6)]
    for x, y, h, k, r, c, e, n in F_:
        z = ground(bv, x * .6, y * .6); top = np.array([x, y, z + h]); b = np.array([x * .45, y * .45, z - .03]); S.append(tube([b, b * .5 + top * .5 + [0, 0, .03], top], .026, 6, col=P['green_dark'] * .5 + P['green'] * .5))
        d = Vector((x * 1.5, y * 1.2 - (.55 if k == 'daisy' and y < .2 else 0.), .62 if k == 'daisy' else 1.6)).normalized(); R = np.array(Vector((0, 0, 1)).rotation_difference(d).to_matrix())
        S += blossom(top, R, k, r, P[c], P[e] if e else None, n)
    S = [p.bone('head') for p in S]
    B = gown_body(GOWN, P['green'], P['green_dark'], []) + [neck(GOWN, SKIN_WARM)]
    for t, z in ((-.55, .52), (.55, .52), (0, .74), (1.6, .56), (-1.6, .56), (2.6, .5), (-2.6, .5), (-.75, .90), (.75, .90)):     # daisies on the gown
        for i in range(5): B.append(GOWN.patch(t + math.cos(i * 1.257) * .034 / .36, z + math.sin(i * 1.257) * .034, .026, .026, P['white'], .008, n=8, lo=True).weight(w_skirt()))
        B.append(GOWN.patch(t, z, .02, .02, P['yellow'], .014, n=8, lo=True).weight(w_skirt()))
    B += bothsides(common(SKIN_WARM, P['green'], P['green_dark'], P['pink'], P['pink']))
    return H, B, S

def patient_bunny(rig, head):
    hair = P['white'] * .6 + P['cream'] * .4
    hp = head_parts(head, P['skin_pink'], hair, edit=no_tail); skin_shade(hp[0]); hp[1].grad(1.3, 2.0, np.array([.86, .82, .88])); bv = bvh_of(hp); fc = Face(bv)
    m = {'': (1.385, .10, -.016, -.05, .02), 'blink': (1.385, .10, -.016, -.05, .02), 'happy': (1.40, .125, -.01, -.12, .012), 'sad': (1.37, .07, .024, .002, -.022)}
    H = hp + face_set(fc, brow=P['sand'] * .8, brow_z=1.73, brow_w=.052, brow_h=.014, mouth=m, blush=P['pink'] * [1, .75, .8], ea=.066, eb=.088)
    S = []
    # long ears, one of them folds over
    def ear(K, w):
        K = spline(np.c_[np.linspace(0, 1, len(K)), np.array(K, float)], np.linspace(0, 1, 13)); t = np.linspace(0, 1, 13); r = w * (np.sin(PI * (t * .84 + .13)) ** .6)
        out = tube(K, r, 12, col=hair, flat=.42, up=(0, -1, 0)); D = np.gradient(K, axis=0); D /= np.linalg.norm(D, axis=1)[:, None]; f = np.cross(np.cross(D, [0, -1, 0]), D); f = f / np.linalg.norm(f, axis=1)[:, None]
        inn = tube((K + f * r[:, None] * .30)[2:-2], r[2:-2] * .62, 10, col=P['pink'], flat=.34, up=(0, -1, 0)); return [out.grad(2.0, 2.4, np.array([.86, .8, .86])), inn]
    S += ear([(-.20, -.02, 2.05), (-.25, -.03, 2.30), (-.31, -.02, 2.58), (-.32, .0, 2.86)], .135)
    S += ear([(.20, -.02, 2.05), (.25, -.04, 2.28), (.32, -.05, 2.50), (.50, -.10, 2.60), (.66, -.14, 2.44)], .135)
    # teeth and whiskers
    y = fc.y(0, 1.36)[1]
    for s in (1, -1): S.append(moved(rbox((.034, .02, .048), P['white'], .014, .012, n=4, m=3, mid=1), None, (s * .036, y - .012, 1.325)))
    S.append(ball((0, fc.y(0, 1.53)[1] - .004, 1.545), (.052, .036, .038), P['coral'] * .5 + P['pink'] * .5, 12, 8))
    S = [p.bone('head') for p in S]
    B = gown_body(GOWN, P['orange'], P['coral'], []) + [neck(GOWN, P['skin_pink'])]
    for t, z, a in ((-.5, .50, .3), (.5, .50, -.3), (0, .73, .2), (1.55, .55, .3), (-1.55, .55, -.3), (-.72, .90, -.2), (.72, .90, .2)): # little clouds of fur
        B.append(GOWN.patch(t, z, .05, .05, P['cream'], .010, n=12, lo=True).weight(w_skirt()))
    S.append(fuse([ball(np.array([math.cos(i * 1.9) * .05, .43 + .02 * (i % 3), .62 + math.sin(i * 1.9) * .05]), .085, (1, 1, 1)) for i in range(7)], .018, 4, 260, hair).bone('hips'))
    B += bothsides(common(P['skin_pink'], P['orange'], P['coral'], hair, None))
    return H, B, S

SPOT = ['coral', 'blue', 'yellow', 'green', 'purple', 'orange', 'pink']
def patient_spots(rig, head):
    skin, hair = SKIN_DEEP, P['navy'] * [.55, .36, .42]
    hp = head_parts(head, skin, hair, edit=pinned()); skin_shade(hp[0]); hp[1].grad(1.3, 2.0, np.array([.74, .72, .82])); bv = bvh_of(hp); fc = Face(bv)
    H = hp + face_set(fc, brow=hair, brow_z=1.735, brow_w=.055, brow_h=.014, mouth=MOUTH, blush=None, ea=.068, eb=.088)
    rng = np.random.default_rng(4)
    for s in (1, -1):      # two curly puffs with ties
        c = np.array([s * .36, .06, 2.15]); H.append(fuse([ball(c, .19, (1, 1, 1))] + [ball(c + d / np.linalg.norm(d) * .15, .085, (1, 1, 1), 10, 7) for d in rng.normal(size=(26, 3))], .02, 3, 900, hair).grad(1.95, 2.35, np.array([.74, .72, .84])).bone('head'))
        H.append(ball(c + [-s * .11, -.01, -.13], (.10, .10, .05), P['yellow'] if s > 0 else P['coral'], 14, 7, rot=Quaternion((0, 1, 0), s * .7)).bone('head'))
    for x, z, r, c in ((-.32, 1.47, .082, 'coral'), (.33, 1.48, .074, 'yellow'), (.20, 1.365, .046, 'blue'), (-.185, 1.36, .042, 'green')): H.append(spot(bv, x, z, r, P[c], .014))
    B = gown_body(GOWN, P['white'], P['coral'], []) + [neck(GOWN, skin)]; W = w_skirt(); i = 0
    for z, n, ph in ((.44, 7, 0), (.66, 7, .5), (.88, 6, 0), (1.05, 5, .5)):
        for j in range(n):
            t = ((j + ph) / n * 2 * PI + PI) % (2 * PI) - PI; i += 1
            if abs(t) > 2.7 and z > .6: continue
            r = .092 - .018 * (i % 3) - (.02 if z > 1 else 0); B.append(GOWN.patch(t, z, r, r, P[SPOT[(i * 5) % 7]], .011, n=16, lo=True).weight(W))
    L = common(skin, P['white'], P['coral'], P['purple'], None); B += bothsides(L)
    for s in (1, -1):    # arms and legs
        for x, y, z, r, c in ((.55, -.05, 1.14, .036, 'yellow'), (.64, -.045, 1.085, .034, 'blue'), (.52, .03, 1.155, .034, 'coral'), (.87, 0, 1.158, .034, 'green')):
            B.append(ball((s * x, y, z), (r, r * .75, r * .75), P[c], 10, 6).weight(w_arm))
        for x, y, z, r, c in ((.12, -.066, .235, .034, 'green'), (.21, -.075, .19, .03, 'coral')): B.append(ball((s * x, y, z), (r, r * .8, r), P[c], 10, 6).weight(w_leg))
        for t, r, c in ((0, .06, 'blue'), (1.6, .05, 'green'), (-1.6, .05, 'purple')): B.append(ball((s * .36, math.sin(t) * -.105, 1.107 + math.cos(t) * .105), (r, .03 + .03 * abs(math.cos(t)), .03 + .03 * abs(math.sin(t))), P[c], 10, 6).weight(w_arm))
    return H, B, []

def patient_nose(rig, head):
    hair = P['orange'] * [.95, .62, .5]
    hp = head_parts(head, P['skin'], hair, edit=short_hair); skin_shade(hp[0]); hp[1].grad(1.4, 2.1, np.array([.84, .7, .66])); bv = bvh_of(hp); fc = Face(bv)
    m = {'': (1.315, .085, -.016, -.045, .018), 'blink': (1.315, .085, -.016, -.045, .018), 'happy': (1.325, .105, -.01, -.09, .012), 'sad': (1.30, .06, .02, .0, -.02)}
    H = hp + face_set(fc, eye_x=.245, eye_z=1.665, brow=hair * .75, brow_z=1.835, brow_w=.075, brow_h=.02, mouth=m, blush=P['blush'], brow_tilt=-.12)
    y = fc.y(0, 1.53)[1]; S = [ball((0, y - .10, 1.525), (.205, .19, .185), P['red'], 26, 17, mat='gloss').bone('head')]
    S.append(ball((-.075, y - .245, 1.605), (.042, .02, .03), P['pink'], 10, 6, rot=Quaternion((0, 0, 1), .4)).bone('head'))
    for x, y_, L, a in ((-.05, -.05, .16, -.35), (.04, -.06, .19, .3), (0, .06, .17, 0.)):       # a cheeky tuft
        z = ground(bv, x, y_) - .03; H.append(tube([(x, y_, z), (x + a * .08, y_ - .03, z + L * .55), (x + a * .32, y_ - .05, z + L)], [.06, .05, .018], 8, col=hair).bone('head'))
    B = gown_body(GOWN, P['aqua'], P['red'], dot_grid([P['white'], P['red']])) + [neck(GOWN, P['skin'])]
    B += bothsides(common(P['skin'], P['aqua'], P['red'], P['navy'], P['yellow']))
    return H, B, S

def spoon(o, d, L, col, face=(0, -1, 0)):
    o, d = np.asarray(o, float), np.asarray(d, float) / np.linalg.norm(d); e = o + d * L; R = np.array(Vector((0, 0, 1)).rotation_difference(Vector(d)).to_matrix())
    return [tube([o, o + d * L * .5, e], [.026, .018, .02], 8, col=col), moved(ball((0, 0, 0), (.062, .024, .088), col, 14, 8), R, e + d * .06), moved(ball((0, 0, 0), (.040, .014, .06), P['grey'], 12, 6), R, e + d * .06 + np.asarray(face, float) * .016)]

def patient_magnet(rig, head):
    hair = P['ink'] * 1.3 + P['wood_dark'] * .15
    hp = head_parts(head, P['skin_tan'], hair, edit=short_hair); skin_shade(hp[0]); hp[1].grad(1.4, 2.1, np.array([.74, .72, .8])); bv = bvh_of(hp); fc = Face(bv)
    H = hp + face_set(fc, brow=hair, brow_z=1.79, brow_w=.08, brow_h=.022, mouth=MOUTH, blush=P['coral'] * .6 + P['skin_tan'] * .4, brow_tilt=-.1)
    z0 = ground(bv, 0, 0) + .30; r = .30; tilt = rot((0, 1, 0), .10); o = np.array([0, 0, z0])
    a = np.linspace(PI, 2 * PI, 15); U = np.concatenate([[(-r, 0, .16)], np.stack([np.cos(a) * r, np.zeros(15), np.sin(a) * r], 1), [(r, 0, .16)]])
    S = [moved(tube(U, .115, 12, col=P['red'], up=(0, 1, 0)), tilt, o)]
    for s in (1, -1): S.append(moved(tube([(s * r, 0, .17), (s * r, 0, .23), (s * r, 0, .29)], .121, 12, col=P['grey_light'], up=(0, 1, 0)), tilt, o))
    # what it has caught
    sil = P['grey_light'] * .8 + P['grey'] * .2
    for q in (spoon((-.43, -.05, z0 + .10), (-.55, -.1, .62), .20, sil), spoon((.44, -.05, z0 + .20), (.75, -.1, .28), .20, sil), spoon((-.24, -.13, z0 + .33), (.35, -.12, .75), .17, P['yellow'])): S += q
    n = np.arange(6) / 3 * PI; nut = np.stack([np.cos(n) * .085, np.zeros(6), np.sin(n) * .085], 1); S.append(moved(tube(nut, .038, 8, True, P['orange'], up=(0, 1, 0)), rot((0, 0, 1), .15), (.14, -.13, z0 - .24)))
    S = [p.bone('head') for p in S]
    B = gown_body(GOWN, P['blue'], P['navy'], []) + [neck(GOWN, P['skin_tan'])]
    for z in (.42, .60, .78): B.append(GOWN.loft([(z, -.01), (z + .002, .006), (z + .014, .012), (z + .036, .012), (z + .048, .006), (z + .05, -.01)], P['sky'], 34, False, False).weight(w_skirt()))
    B += bothsides(common(P['skin_tan'], P['blue'], P['navy'], P['red'], P['white']))
    return H, B, S

def patient_cloud(rig, head):
    hair = P['navy'] * [.95, .7, .75]
    hp = head_parts(head, P['skin'], hair, edit=lambda b, l: smooth_mouth(b, l)); skin_shade(hp[0]); hp[1].grad(1.15, 1.95, np.array([.68, .72, .86])); bv = bvh_of(hp); fc = Face(bv)
    H = hp + face_set(fc, brow=hair * .8, brow_z=1.73, brow_w=.05, brow_h=.013, mouth=MOUTH, blush=P['blush'], ea=.066, eb=.086)
    c = np.array([0, -.02, 2.66]); C = [((0, 0, 0), .27), ((-.30, -.02, -.05), .20), ((.31, .0, -.04), .21), ((-.13, -.04, .15), .22), ((.16, .02, .14), .20), ((0, -.16, -.03), .2), ((0, .17, -.03), .2), ((-.49, 0, -.09), .125), ((.50, 0, -.09), .13)]
    S = [fuse([ball(c + d, (r, r * .92, r * .86), (1, 1, 1), 16, 10) for d, r in C], .024, 4, 1700, P['grey_light'] * .6 + P['white'] * .4).grad(2.38, 2.74, np.array([.52, .60, .78])).bone('head')]
    # yellow raincoat with a hood on the back, wellies
    K = Surf([(.25, .428, .40, 0), (.38, .405, .38, 0), (.5, .388, .366, -.002), (.66, .366, .349, -.006), (.86, .326, .31, -.004), (1.03, .27, .253, .004), (1.14, .212, .198, .012), (1.22, .16, .155, .018), (1.27, .11, .11, .02)]); W = w_skirt(.45, .25, .56, .3)
    B = [K.loft([(.36, -.09), (.28, -.03), (.262, -.016), (.26, 0)] + [(z, 0) for z in np.linspace(.29, 1.24, 18)] + [(1.265, -.03)], P['yellow'], 38).grad(.1, .8, np.array([.88, .78, .62])).weight(W), ring_tube(K, .275, .004, .022, P['orange'], 38).weight(W)]
    B.append(tube(np.array([K.at(0, z, .012)[0] for z in np.linspace(.30, 1.12, 14)]), .02, 6, col=P['orange']).weight(W))
    for z in (.98, .80, .62, .44): B.append(K.patch(.16, z, .034, .034, P['blue'], .022, n=14).weight(W))
    for s in (1, -1): B += [K.patch(s * .78, .50, .085, .07, P['yellow'] * [1, .95, .85], .024, 0, 5, 18).weight(W), K.patch(s * .78, .565, .092, .016, P['orange'], .03, 0, 4, 14).weight(W)]
    B.append(tube(np.array([K.at(t, 1.18 + .02 * math.cos(t), .035)[0] for t in np.linspace(.35, 2 * PI - .35, 24)]), .05, 9, col=P['yellow']).weight(w_torso))
    B.append(ball((0, .27, 1.10), (.19, .10, .15), P['yellow'] * [1, .93, .8], 16, 10).weight(w_torso))
    L = sleeve(P['yellow'], .66, .128, .112, P['orange']) + [forearm(P['skin'], .58), hand(P['skin'])] + leg(P['blue'], .105, .118, .118, cuff=P['navy'] * .5 + P['blue'] * .5) + shoe(P['blue'], P['navy'])
    return H, B + bothsides(L), S

def patient_jam(rig, head):
    hair = P['hair_blond'] * [.72, .5, .42]
    hp = head_parts(head, P['skin'], hair, edit=no_tail); skin_shade(hp[0]); hp[1].grad(1.3, 2.0, np.array([.8, .7, .7])); bv = bvh_of(hp); fc = Face(bv)
    H = hp + face_set(fc, brow=hair * .75, brow_z=1.728, brow_w=.052, brow_h=.014, mouth=MOUTH, blush=P['blush'], eb=.086)
    # smears: cheek, chin, forehead
    for x, z, r, k in ((-.34, 1.475, .085, .85), (-.24, 1.41, .045, 1.), (.17, 1.335, .06, .7), (.09, 1.31, .035, .9), (.36, 1.60, .05, 1.3)): H.append(spot(bv, x, z, r, JAM, .02, squash=k))
    S = []; top = ground(bv, 0, -.05)
    blobs = [ball((0, 0, top + .01), (.36, .34, .085), (1, 1, 1), 24, 10)]
    for a, q, L in ((-1.57, .40, .30), (-2.2, .42, .20), (-.95, .42, .36), (-.3, .44, .28), (.4, .42, .4), (1.2, .42, .34), (2.0, .42, .4), (2.9, .44, .32), (3.5, .43, .24)):      # drips down the hair
        d = Vector((math.cos(a), math.sin(a), 0)); pts = [(math.cos(a) * .26, math.sin(a) * .25, top + .0)]
        for z in np.linspace(top - .07, top - .07 - L, 5):
            h = bv.ray_cast(Vector((0, 0, z)) + d * 3, -d); q_ = np.array(h[0]) if h[0] is not None else np.array([d.x * .45, d.y * .45, z]); pts.append(tuple(q_ + np.array(d) * .022))
        blobs.append(tube(pts, [.10, .075, .06, .052, .056, .068], 8))
    S.append(fuse(blobs, .02, 3, 1500, JAM)); S[0].mat = 'gloss'; S[0].grad(top - .4, top + .05, np.array([.72, .6, .72]))
    # the slice of toast that started it
    n = 40; t = np.arange(n) / n * 2 * PI; sg = lambda v, e: np.sign(v) * np.abs(v) ** e
    def slice_(k, y): X = sg(np.cos(t), .55) * .27 * k; Z = sg(np.sin(t), .55) * .25 * k; X = X * np.where(Z > .08 * k, 1.13, 1); return np.stack([X, np.full(n, y), Z], 1)
    T, at = rot((0, 1, 0), .20) @ rot((1, 0, 0), -.22), (.02, -.02, top + .27)
    V, F = sew([slice_(.93, -.062), slice_(1., -.045), slice_(1., .045), slice_(.93, .062)]); S.append(moved(Part(V, F, P['wood']), T, at))
    V, F = sew([slice_(.88, -.05), slice_(.88, -.068), slice_(.82, -.076)]); S.append(moved(Part(V, F, P['cream'] * .6 + P['sand'] * .4), T, at))
    def smear(k, y): r = (.175 + .022 * np.sin(5 * t) + .012 * np.sin(3 * t + 1)) * k; return np.stack([np.cos(t) * r * 1.05, np.full(n, y), np.sin(t) * r - .01], 1)
    V, F = sew([smear(1., -.06), smear(1., -.086), smear(.85, -.10), smear(.4, -.106)]); S.append(moved(Part(V, F, JAM_LIGHT * .5 + JAM * .5, 'gloss'), T, at))
    S = [p.bone('head') for p in S]
    B = gown_body(GOWN, P['cream'], P['purple'], []) + [neck(GOWN, P['skin'])]; W = w_skirt()
    def splat(k): return lambda q: ((1 + .16 * math.sin(3 * q + k) + .12 * math.sin(5 * q + 2 * k)) * math.cos(q), (1 + .16 * math.sin(3 * q + k) + .12 * math.sin(5 * q + 2 * k)) * math.sin(q))
    for i, (t_, z, r) in enumerate(((-.35, .86, .12), (.55, .60, .135), (-.75, .52, .10), (.05, .40, .07), (1.7, .72, .12), (-1.8, .80, .11), (2.7, .55, .13), (.42, .99, .05), (-.15, .66, .045))): B.append(GOWN.patch(t_, z, r, r, JAM, .02, n=22, fn=splat(i * 1.7), mat='gloss').weight(W))
    L = common(P['skin'], P['cream'], P['purple'], P['purple'], None); L[3] = hand(JAM, 'gloss')      # sticky mittens
    L.append(lathe_x([(.60, .05), (.605, .066), (.64, .073), (.70, .068), (.75, .068), (.76, .05)], 12, JAM).weight(w_arm)); L[-1].mat = 'gloss'
    return H, B + bothsides(L), S

# ------------------------------------------------------------------ staff and visitor
def handyman(rig, head):
    hair = P['wood_dark'] * [.7, .55, .5]
    hp = head_parts(head, SKIN_WARM, hair, edit=under_hat); skin_shade(hp[0]); hp[1].grad(1.4, 2.1, np.array([.8, .74, .78])); bv = bvh_of(hp); fc = Face(bv)
    m = {'': (1.345, .07, -.014, -.04, .014), 'blink': (1.345, .07, -.014, -.04, .014), 'happy': (1.35, .09, -.01, -.1, .01), 'sad': (1.33, .05, .02, -.004, -.018)}
    H = hp + face_set(fc, brow=hair, brow_z=1.775, brow_w=.08, brow_h=.024, mouth=m, blush=P['blush'], brow_tilt=-.08) + moustache(fc, hair, .175, 1.425)
    # cap: crown, band, peak
    n = 32; t = np.arange(n) / n * 2 * PI; Q = rot((1, 0, 0), .10); c = np.array([0, .0, 1.90])
    ring = lambda a, b, z, y=0.: np.stack([np.cos(t) * a, np.sin(t) * b + y, np.full(n, z)], 1)
    V, F = sew([ring(.50, .44, -.03), ring(.575, .505, -.03), ring(.585, .515, .02), ring(.575, .505, .10), ring(.53, .465, .20), ring(.42, .37, .285), ring(.25, .22, .335), ring(.09, .08, .352)]); H.append(moved(Part(V, F, P['orange']), Q, c).grad(1.9, 2.2, np.array([.9, .76, .7])).bone('head'))
    H.append(moved(tube(ring(.578, .508, .0), .032, 8, True, P['navy'], up=(0, 0, 1)), Q, c).bone('head')); H.append(moved(ball((0, 0, .355), (.045, .045, .03), P['navy'], 12, 6), Q, c).bone('head'))
    u = np.linspace(-1.05, 1.05, 17); R = []
    for k, dz in ((0., 0), (.35, .012), (.7, .0), (1., -.03)): R.append(np.stack([np.sin(u) * (.545 + .02 * k), -np.cos(u) * (.475 + .02 * k) - np.cos(u * 1.35).clip(0) * .27 * k, np.full(17, dz - .012)], 1))
    top = R; V, F = sew([np.vstack([a, (a - [0, 0, .035])[::-1]]) for a in top]); H.append(moved(Part(V, F, P['orange'] * [1, .88, .8]), Q, c).bone('head'))
    H.append(moved(ball((0, -.53, .13), (.085, .035, .08), P['white'], 16, 8), Q, c).bone('head')); H.append(moved(ball((0, -.558, .13), (.05, .02, .048), P['navy'], 6, 6), Q, c).bone('head'))   # badge with a nut on it
    # orange shirt under navy dungarees
    B = [BODY.loft([(.3, -.06), (.31, -.02), (.34, 0)] + [(z, .004) for z in (.42, .5, .58, .66, .72)] + [(.735, .0)], P['navy'], 36).grad(.2, .7, np.array([.8, .8, .9])).weight(w_skirt(.4, .22))]
    B.append(BODY.loft([(z, -.004) for z in (.66, .70, .78, .86, .94, 1.02, 1.1, 1.17, 1.22, 1.25)], P['orange']).weight(w_torso)); B.append(neck(BODY, SKIN_WARM, .03, z0=1.205))
    B.append(tube(np.array([BODY.at(a, 1.20 - .03 * max(0, math.cos(a)), .006)[0] for a in np.arange(28) / 14 * PI]), .03, 8, True, P['orange'] * [1, .88, .8], up=(0, 0, 1)).weight(w_torso))
    B.append(BODY.patch(0, .865, .20, .165, P['navy'], .03, 0, 5, 28).weight(w_torso)); B.append(BODY.patch(0, .85, .105, .075, P['navy'] * .75 + P['blue'] * .25, .022, .022, 5, 20).weight(w_torso))
    B.append(tube([BODY.at(.06, .90, .05)[0], BODY.at(.06, .95, .055)[0], BODY.at(.06, 1.0, .055)[0]], .016, 7, col=P['yellow']).weight(w_torso))
    for s in (1, -1):
        K = spline(np.c_[np.linspace(0, 1, 6), np.array([(s * .50, 1.0, .022), (s * .62, 1.1, .024), (s * 1.0, 1.195, .03), (s * 1.9, 1.205, .03), (s * 2.55, 1.1, .02), (s * 2.9, .72, .016)])], np.linspace(0, 1, 18))
        B.append(tube(np.array([BODY.at(a, z, o)[0] for a, z, o in K]), .034, 8, col=P['navy'], flat=.7).weight(w_torso)); B.append(BODY.patch(s * .50, .995, .036, .036, P['yellow'], .044, 0, 2, 14, mat='gloss').weight(w_torso))
    # tool belt: hammer, wrench, pouch
    W = lambda x, y, z: w2('hips', 'spine', .45); G = lambda a, z, o: BODY.at(a, z, o)[0]
    B.append(BODY.loft([(.60, .0), (.605, .03), (.625, .042), (.675, .042), (.695, .03), (.70, .0)], P['wood_dark'], 36, False, False).weight(W)); B.append(BODY.patch(0, .65, .06, .05, P['yellow'], .03, .035, 5, 18, mat='gloss').weight(W))
    for s in (1, -1): B += [BODY.patch(s * .95, .555, .085, .095, P['wood'], .055, .03, 5, 18).weight(W), BODY.patch(s * .95, .60, .09, .03, P['wood_dark'] * 1.15, .07, .03, 4, 16).weight(W)]
    a = G(-.95, .60, .075); B.append(tube([a, a + [0, 0, .10], a + [0, 0, .20]], .021, 8, col=P['yellow']).weight(W)); B.append(tube([a + [-.0, .06, .21], a + [0, 0, .215], a + [0, -.075, .21]], .036, 8, col=P['grey_dark']).weight(W))
    a = G(.95, .60, .075); B.append(tube([a, a + [0, 0, .09], a + [0, 0, .15]], .021, 8, col=P['grey']).weight(W)); u = np.linspace(-.7, PI + .7, 11)
    B.append(tube(a + [0, 0, .20] + np.outer(np.cos(u), [.050, -.030, 0]) * 1. - np.outer(np.sin(u), [0, 0, .052]), .022, 7, col=P['grey']).weight(W))
    L = sleeve(P['orange'], .50, .128, .124, P['orange'] * [1, .85, .75]) + [forearm(SKIN_WARM, .42), hand(P['yellow'])] + [lathe_x([(.665, .05), (.67, .072), (.70, .082), (.735, .076), (.745, .05)], 14, P['yellow'] * [1, .93, .85]).weight(w_arm)] + leg(P['navy'], .11, .118, .112, cuff=P['navy'] * .6 + P['blue'] * .4) + shoe(P['wood'], P['wood_dark'])
    return H, B + bothsides(L), []

def vip(rig, head):
    hair = P['white'] * .75 + P['grey_light'] * .25; coat = P['purple'] * [.8, .72, .82]; gold = P['yellow'] * [1, .9, .75]
    hp = head_parts(head, P['skin'], hair, edit=under_hat); skin_shade(hp[0]); hp[1].grad(1.4, 2.1, np.array([.78, .8, .9])); bv = bvh_of(hp); fc = Face(bv)
    m = {'': (1.33, .065, -.014, -.04, .014), 'blink': (1.33, .065, -.014, -.04, .014), 'happy': (1.335, .085, -.01, -.095, .01), 'sad': (1.315, .05, .02, -.004, -.018)}
    H = hp + face_set(fc, brow=hair * .9, brow_z=1.79, brow_w=.085, brow_h=.024, mouth=m, blush=P['blush'], brow_tilt=-.1) + moustache(fc, hair, .20, 1.415, .07, .036)
    # top hat, a little askew
    n = 34; t = np.arange(n) / n * 2 * PI; Q = rot((0, 1, 0), .10) @ rot((1, 0, 0), .06); c = np.array([.0, -.01, 1.985]); ring = lambda a, z: np.stack([np.cos(t) * a, np.sin(t) * a * .92, np.full(n, z)], 1)
    V, F = sew([ring(.40, -.02), ring(.66, .0), ring(.69, .028), ring(.66, .05), ring(.45, .06), ring(.415, .10), ring(.40, .25), ring(.415, .42), ring(.45, .555), ring(.44, .59), ring(.40, .605), ring(.2, .61)]); H.append(moved(Part(V, F, coat), Q, c).grad(2.0, 2.4, np.array([.78, .74, .84])).bone('head'))
    V, F = sew([ring(.40, .068), ring(.435, .07), ring(.44, .09), ring(.425, .175), ring(.415, .19), ring(.39, .19)], cap0=False, cap1=False); H.append(moved(Part(V, F, gold), Q, c).bone('head'))
    # monocle with a chain
    y = min(fc.y(.198 + d, 1.6)[1] for d in (-.08, 0, .08)) - .05; X = .198 + np.cos(t) * .125; H.append(tube(np.stack([X, y + .02 * np.maximum(0, X - .2) / .11, 1.6 + np.sin(t) * .125], 1), .019, 8, True, gold, mat='gloss').bone('head'))
    H.append(tube(spline([(0, .30, y + .03, 1.53), (.33, .35, y + .05, 1.42), (.7, .34, y + .10, 1.31), (1, .27, y + .19, 1.25)], np.linspace(0, 1, 9)), .011, 6, col=gold).bone('head'))
    # tailcoat, white shirt, sash and medal
    B = [BODY.loft([(.3, -.06), (.31, -.02), (.34, 0)] + [(z, 0) for z in (.42, .5, .58, .62)], P['grey_dark'] * .8).weight(w_skirt(.4, .22)), BODY.loft([(z, .010) for z in (.56, .565, .6, .68, .76, .84, .92, 1., 1.06, 1.12, 1.17, 1.21, 1.25)], P['white']).weight(w_torso)]
    S = Surf([(.24, .42, .40, .02), (.36, .405, .385, .01), (.5, .39, .368, 0), (.66, .376, .357, -.006), (.86, .336, .321, -.004), (1.03, .28, .263, .004), (1.14, .224, .208, .012), (1.22, .172, .165, .018)])
    gap = lambda z: float(spline([(.22, 1.5), (.42, 1.15), (.58, .62), (.72, .28), (.9, .30), (1.05, .5), (1.24, .9)], z)[0][0]); n = 30; R = []; T = .034
    for z, k in [(.255, .25), (.262, .8), (.28, 1.)] + [(z, 1.) for z in np.linspace(.32, 1.18, 15)] + [(1.2, .8), (1.208, .3)]:
        g = gap(z); th = np.linspace(g, 2 * PI - g, n); o = T / 2 * k; dt = .03
        R.append(np.vstack([S.at(th, z, o), S.at(np.array([2 * PI - g + dt * .7, 2 * PI - g + dt, 2 * PI - g + dt * .7]), z, np.array([o * .7, 0, -o * .7])), S.at(th[::-1], z, -o), S.at(np.array([g - dt * .7, g - dt, g - dt * .7]), z, np.array([-o * .7, 0, o * .7]))]))
    V, F = sew(R, cap0=False, cap1=False); m_ = 2 * n + 6
    for r, rev in ((0, True), (len(R) - 1, False)):
        o = r * m_
        for j in range(n - 1): q = (o + j, o + j + 1, o + n + 3 + n - 2 - j, o + n + 3 + n - 1 - j); F.append(q[::-1] if rev else q)
    B.append(Part(V, F, coat).grad(.1, .8, np.array([.78, .74, .86])).weight(w_skirt(.35, .2)))
    for s in (1, -1): B.append(tube(np.array([S.at(s * a, z, T / 2 + .01)[0] for z, a in ((1.19, .95), (1.11, .78), (1.02, .60), (.92, .43), (.82, .32))]), np.array([.045, .058, .056, .04, .014]), 10, col=P['lilac']).weight(w_torso))
    # sash from the left shoulder to the right hip
    K = [(a, z) for a, z in zip(np.linspace(.95, -1.15, 20), np.linspace(1.17, .60, 20))]; B.append(tube(np.array([S.at(a, z, .032 if abs(a) > .3 else .026)[0] for a, z in K]), .062, 8, col=P['coral'], flat=.38, up=(0, -1, .3)).weight(w_torso))
    a, z = -.93, .66; B.append(S.patch(a, z, .085, .085, gold, .04, .035, n=20, fn=lambda q: ((1 + .13 * math.cos(8 * q)) * math.cos(q), (1 + .13 * math.cos(8 * q)) * math.sin(q)), mat='gloss').weight(w_torso)); B.append(S.patch(a, z, .04, .04, P['red'], .02, .075, n=14, mat='gloss').weight(w_torso))
    c = BODY.at(0, 1.15, .05)[0]
    for s in (1, -1): B.append(ball(c + [s * .078, .004, 0], (.076, .034, .056), gold, 14, 8, rot=Quaternion((0, 1, 0), s * -.22)).weight(w_torso))
    B.append(ball(c + [0, -.014, 0], (.032, .03, .034), gold * .85, 10, 7).weight(w_torso))
    for z in (1.02, .92, .82): B.append(BODY.patch(0, z, .02, .02, gold, .022, .01, n=10).weight(w_torso))
    L = sleeve(coat, .70, .124, .104, gold) + [lathe_x([(.69, .05), (.695, .07), (.72, .074), (.745, .07), (.75, .05)], 14, P['white']).weight(w_arm), hand(P['white'])] + leg(P['grey_dark'] * .8, .108, .11, .1) + shoe(P['ink'] * 1.6, P['white'])
    return H, B + bothsides(L), []

MORE = dict(patient_ice=('Knight', patient_ice), patient_robot=('Knight', patient_robot), patient_flower=('Rogue', patient_flower), patient_bunny=('Mage', patient_bunny), patient_spots=('Rogue', patient_spots), patient_nose=('Knight', patient_nose),
            patient_magnet=('Knight', patient_magnet), patient_cloud=('Rogue', patient_cloud), patient_jam=('Mage', patient_jam), handyman=('Knight', handyman), vip=('Knight', vip))
