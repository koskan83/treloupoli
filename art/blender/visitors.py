"""The people of the fun park, built from the same parts as characters.py and patients.py (characters.py registers them, see PARK at the end).

Visitors differ from one another: the materials `cloth`, `skin` and `hair` mark what src/render/crowd.ts recolours per person.
Their colours here are pale on purpose, because crowd.ts multiplies them: PAINTED and the first of SKINS, HAIRS and WHITES there must be the same.
"""
import math
import numpy as np
from mathutils import Vector, Quaternion
from characters import *
from patients import rot, moved, rbox, ground, spot, under_hat, short_hair, pinned, no_tail

SKIN, HAIR = P['skin'], P['hair_blond']
STRAW = P['sand'] * .5 + P['yellow'] * .5

# ------------------------------------------------------------------ small helpers
def mat(p, m): p.mat = m; return p
def visitor_head(head, hair, edit, shade=(1.3, 2.05), **face):
    hp = head_parts(head, SKIN, hair, 'skin', 'hair', edit=edit); skin_shade(hp[0]); hp[1].grad(*shade, np.array([.80, .74, .74])); bv = bvh_of(hp); fc = Face(bv)
    f = dict(brow=hair * .7, brow_z=1.735, brow_w=.055, brow_h=.015, mouth=MOUTH, blush=P['blush'], ea=.067, eb=.088); f.update(face); F = face_set(fc, **f)
    for p in F:
        if p.mat == 'vinyl' and np.allclose(p.C[0], f['brow']): p.mat = 'hair'
        elif p.mat == 'vinyl' and np.allclose(p.C[0], f['blush']): p.mat = 'skin'
    return hp + F, bv, fc
def limbs(cloth, trim, shoes, sole, end=.47, slipper=False, r_leg=.088, socks=None):
    """short sleeves, bare arms and legs"""
    s = sleeve(cloth, end, .128, .126, trim); s[0].mat = 'cloth'
    L = s + [mat(forearm(SKIN, .40), 'skin'), hand(SKIN, 'skin')] + leg(SKIN, r_leg, .1, .072, 'skin') + shoe(shoes, sole, slipper)
    if socks is not None: L += leg_tube(socks, .13, .235, r_leg * .9 + .012)
    return L
def leg_tube(col, z0, z1, r, r1=None, m='vinyl'):
    a = np.arange(16) / 8 * PI; r1 = r1 or r; R = [np.stack([.171 + np.cos(a) * q, .004 + np.sin(a) * q, np.full(16, z)], 1) for z, q in ((z0 + .02, r * .8), (z0, r * .96), (z0 + .012, r), ((z0 + z1) / 2, (r + r1) / 2), (z1 - .012, r1), (z1, r1 * .96), (z1 - .01, r1 * .8))]
    V, F = sew(R); return [Part(V, F, col, m).weight(w_leg)]
def shorts(col, z0=.27, r=.158, cuff=None):
    B = [BODY.loft([(.34, -.05), (.35, -.02), (.38, .002)] + [(z, .004) for z in (.42, .48, .54, .60, .64)], col, 34).grad(.2, .6, np.array([.8, .8, .88])).weight(w_skirt(.4, .22))]
    L = leg_tube(col, z0, .50, r, r * .98)
    if cuff is not None: a = np.arange(16) / 8 * PI; L.append(tube(np.stack([.171 + np.cos(a) * r, .004 + np.sin(a) * r, np.full(16, z0 + .018)], 1), .02, 6, True, cuff, up=(0, 0, 1)).weight(w_leg))
    return B, L
def shirt(col, z0=.555, S=BODY, off=.016, trim=None):
    ps = [mat(S.loft([(z0 + .05, -.05), (z0 + .006, off - .02), (z0, off)] + [(z, off) for z in np.linspace(z0 + .02, .95, 9)] + [(z, off * .6) for z in (1.02, 1.1, 1.17, 1.22, 1.25)], col, 36).grad(z0 - .25, .95, np.array([.84, .82, .9])).weight(w_skirt(.3, .16)), 'cloth')]
    if trim is not None: ps.append(ring_tube(S, z0 + .012, off + .002, .017, trim, 34).weight(w_skirt(.3, .16)))
    return ps
def collar(S, col, z=1.195, r=.026, dip=.03, m='vinyl'):
    return tube(np.array([S.at(a, z - dip * max(0, math.cos(a)), .008)[0] for a in np.arange(28) / 14 * PI]), r, 8, True, col, up=(0, 0, 1), mat=m).weight(w_torso)
def star(q): r = 1 + .30 * math.cos(5 * (q - PI / 2)); return r * math.cos(q), r * math.sin(q)
def flower(S, t, z, r, c, eye, off, W):
    ps = [S.patch(t + math.cos(i * 1.257 + .3) * r / .36, z + math.sin(i * 1.257 + .3) * r, r * .72, r * .72, c, .007, off, n=8, lo=True).weight(W) for i in range(5)]
    return ps + [S.patch(t, z, r * .55, r * .55, eye, .013, off, n=8, lo=True).weight(W)]
def cap(col, brim, m='vinyl', turn=0., tilt=.10, z=1.90, band=None, button=None, peak=.27):
    """baseball cap; turn = where the peak points, 0 = front"""
    n = 30; t = np.arange(n) / n * 2 * PI; Q = rot((1, 0, 0), tilt); c = np.array([0, 0, z]); ps = []
    ring = lambda a, b, z, y=0.: np.stack([np.cos(t) * a, np.sin(t) * b + y, np.full(n, z)], 1)
    V, F = sew([ring(.49, .43, -.03), ring(.535, .475, -.03), ring(.55, .49, .01), ring(.545, .485, .09), ring(.51, .45, .19), ring(.42, .37, .285), ring(.27, .24, .345), ring(.10, .09, .37)]); ps.append(moved(Part(V, F, col, m), Q, c).grad(z, z + .3, np.array([.86, .8, .82])))
    if band is not None: ps.append(moved(tube(ring(.545, .485, .0), .026, 8, True, band, up=(0, 0, 1)), Q, c))
    ps.append(moved(ball((0, 0, .372), (.045, .045, .028), button if button is not None else brim, 12, 6), Q, c))
    u = np.linspace(-.95, .95, 15); R = []
    for k, dz in ((0., 0), (.35, .012), (.7, .0), (1., -.03)): R.append(np.stack([np.sin(u) * (.52 + .02 * k), -np.cos(u) * (.455 + .02 * k) - np.cos(u * 1.5).clip(0) * peak * k, np.full(15, dz - .012)], 1))
    V, F = sew([np.vstack([a, (a - [0, 0, .036])[::-1]]) for a in R]); ps.append(moved(moved(Part(V, F, brim), rot((0, 0, 1), turn)), Q, c)); return [p.bone('head') for p in ps]
def strap(S, col, a0, a1, z0, z1, off=.03, r=.03, flat=.45):
    """from a shoulder to the other hip and round the back"""
    f = np.array([S.at(a, z, off)[0] for a, z in zip(np.linspace(a0, a1, 16), np.linspace(z0, z1, 16))]); s = math.copysign(1, a0)
    b = np.array([S.at(a, z, off)[0] for a, z in zip(np.linspace(a0, a0 + s * (2 * PI - abs(a0) - abs(a1)), 16), np.concatenate([[z0, z0 + .03], np.linspace(z0 + .02, z1, 14)]))])
    return [tube(q, r, 7, col=col, flat=flat, up=(0, -1, .3) if q is f else (0, 1, .3)).weight(w_torso) for q in (f, b)]

# ------------------------------------------------------------------ visitors
def visitor_boy(rig, head):
    """cap turned round, striped shirt, shorts, trainers"""
    H, bv, fc = visitor_head(head, HAIR, under_hat, brow_z=1.79, brow_w=.07, brow_h=.02, brow_tilt=-.12)
    C = P['mint']; H += cap(C, P['white'], 'cloth', turn=1.95, tilt=.05, z=1.88, button=P['white'], peak=.36)
    H[-1].grad(1.7, 1.9, np.array([.9, .9, .95]))
    for x, y, a in ((-.16, -.425, -.5), (.0, -.445, .15), (.15, -.43, .6)):    # a tuft looks out from under it
        H.append(mat(tube([(x, y + .05, 1.90), (x + a * .04, y - .035, 1.885), (x + a * .13, y - .05, 1.80)], [.07, .062, .022], 8, col=HAIR).bone('head'), 'hair'))
    B, L = shorts(P['navy'] * .55 + P['blue'] * .45, cuff=P['sky'])
    B += shirt(C, trim=None); B += [collar(BODY, P['white']), mat(neck(BODY, SKIN, .03, z0=1.205), 'skin')]
    for z in (.62, .74): B.append(BODY.loft([(z, .006), (z + .002, .02), (z + .012, .026), (z + .04, .026), (z + .05, .02), (z + .052, .006)], P['white'], 34, False, False).weight(w_skirt(.3, .16)))
    B.append(BODY.patch(0, .94, .088, .088, P['yellow'], .022, .012, n=30, fn=star).weight(w_torso))
    L += limbs(C, P['white'], P['white'], P['blue'], socks=P['white'])
    return H, B + bothsides(L)

def visitor_girl(rig, head):
    """pigtails with bobbles, swinging sundress with dots"""
    H, bv, fc = visitor_head(head, HAIR, pinned(.02, .2), brow_z=1.732)
    for s in (1, -1):
        K = [(s * .36, .08, 1.90), (s * .60, .07, 1.99), (s * .75, .05, 1.86), (s * .79, .02, 1.66), (s * .74, -.01, 1.48)]; K = spline(np.c_[np.linspace(0, 1, 5), np.array(K)], np.linspace(0, 1, 12))
        H.append(mat(tube(K, np.interp(np.linspace(0, 1, 12), [0, .12, .4, .75, 1], [.10, .095, .135, .115, .035]), 12, col=HAIR).grad(1.45, 1.95, np.array([.78, .72, .72])).bone('head'), 'hair'))
        for d in (-1, 1): H.append(ball((s * .53, .06 + d * .065, 2.0), (.07, .07, .07), P['white'], 14, 9).bone('head'))
    C = P['pink']; S = Surf([(.36, .50, .47, 0), (.46, .455, .43, 0), (.58, .385, .365, -.002), (.70, .325, .312, -.006), (.86, .302, .29, -.004), (1.03, .258, .242, .004), (1.14, .20, .186, .012), (1.22, .142, .137, .018), (1.27, .10, .1, .02)])
    W = w_skirt(.42, .25, .58, .36); B = [BODY.loft([(.31, -.05), (.32, -.02), (.35, 0), (.42, 0), (.5, -.02)], P['white']).weight(w_skirt(.4, .22))]
    B.append(mat(S.loft([(.50, -.10), (.40, -.03), (.382, -.018), (.38, 0)] + [(z, 0) for z in np.linspace(.41, 1.13, 17)] + [(1.17, -.01), (1.2, -.03)], C, 40).grad(.22, .75, np.array([.86, .80, .88])).weight(W), 'cloth'))
    a = np.arange(54) / 54 * 2 * PI; B.append(tube(np.array([S.at(t, .392 + .012 * math.sin(9 * t), .006)[0] for t in a]), .026, 7, True, P['white'], up=(0, 0, 1)).weight(W))     # frill
    B.append(S.loft([(.69, -.01), (.693, .012), (.71, .018), (.735, .018), (.752, .012), (.755, -.01)], P['white'], 36, False, False).weight(W))
    for t, z, k in dot_grid([1], ((.47, 9, 0), (.60, 8, .5), (.86, 6, 0))): B.append(S.patch(t, z, .036, .036, P['white'], .008, n=10, lo=True).weight(W))
    B.append(mat(neck(BODY, SKIN, .085, z0=1.165), 'skin')); B += [p.weight(W) for p in bow(S, .73, P['white'], 1.6)]
    L = limbs(C, P['white'], P['yellow'], P['cream'], end=.40, slipper=True); B += bothsides(L)
    return H, B

def visitor_dad(rig, head):
    """beard, sunglasses pushed up, holiday shirt over a round tummy, camera, socks in sandals"""
    H, bv, fc = visitor_head(head, HAIR, None, shade=(1.1, 1.6), brow_z=1.80, brow_w=.09, brow_h=.03, brow_bend=.03, mouth={'': (1.34, .078, -.014, -.042, .016), 'blink': (1.34, .078, -.014, -.042, .016), 'happy': (1.345, .085, -.012, -.11, .008), 'sad': (1.32, .05, .02, -.004, -.018)})
    y = fc.y(0, 1.98)[1]                                       # sunglasses on the forehead
    for s in (1, -1):
        c = np.array([s * .165, fc.y(s * .165, 1.985)[1] - .012, 1.985]); q = Quaternion((0, 0, 1), s * .28) @ Quaternion((1, 0, 0), -.5)
        H.append(ball(c, (.145, .045, .10), P['white'], 20, 9, e=.7, rot=q).bone('head')); H.append(ball(c + np.array(q @ Vector((0, -.022, 0))), (.112, .036, .072), P['navy'] * .7, 18, 9, e=.7, mat='gloss', rot=q).bone('head'))
        H.append(tube([c + [s * .13, .02, .0], (s * .40, -.17, 1.95), (s * .475, .02, 1.84)], .02, 7, col=P['white']).bone('head'))
    for x, L, a in ((-.05, .13, -.3), (.05, .15, .35)): z = ground(bv, x, .02) - .03; H.append(mat(tube([(x, .02, z), (x + a * .1, .0, z + L * .6), (x + a * .45, -.03, z + L)], [.045, .036, .014], 7, col=HAIR).bone('head'), 'hair'))
    C = P['sky']; T = Surf([(.40, .40, .385, -.02), (.52, .43, .425, -.035), (.66, .43, .43, -.04), (.80, .39, .385, -.03), (.92, .335, .32, -.012), (1.03, .277, .26, .002), (1.14, .21, .196, .012), (1.22, .148, .143, .018), (1.27, .10, .1, .02)])
    B, L = shorts(P['sand'], z0=.25, r=.162); W = w_skirt(.3, .16)
    B.append(mat(T.loft([(.50, -.09), (.462, -.02), (.455, 0)] + [(z, 0) for z in np.linspace(.48, 1.22, 17)] + [(1.25, -.02)], C, 40).grad(.25, .85, np.array([.86, .82, .9])).weight(W), 'cloth'))
    for t, z, r in ((-.55, .60, .042), (.62, .66, .042), (-.80, .86, .038), (.98, .93, .034), (1.5, .56, .042), (-1.5, .64, .042), (2.3, .62, .042), (-2.3, .60, .042), (3.1, .74, .042), (2.6, .94, .036), (-2.5, .92, .036)): B += flower(T, t, z, r, P['white'], P['yellow'], .0, W)
    B.append(tube(np.array([T.at(0, z, .004)[0] for z in np.linspace(.48, 1.12, 12)]), .014, 6, col=P['white']).weight(W))
    for s in (1, -1):        # open collar
        K = [(1.215, 1.7, .03), (1.20, 1.0, .042), (1.15, .55, .05), (1.075, .30, .03)]; B.append(tube(np.array([T.at(s * t, z, .016)[0] for z, t, _ in K]), np.array([w for *_, w in K]), 8, col=P['white']).weight(w_torso))
    B.append(mat(neck(T, SKIN, .07, z0=1.17), 'skin'))
    for s in (1, -1): K = spline(np.c_[np.linspace(0, 1, 5), np.array([(s * 1.9, 1.20, .035), (s * 1.15, 1.17, .048), (s * .72, 1.03, .04), (s * .42, .90, .03), (s * .28, .80, .045)])], np.linspace(0, 1, 14)); B.append(tube(np.array([T.at(a, z, o)[0] for a, z, o in K]), .02, 7, col=P['navy']).weight(w_torso))
    c = T.at(0, .75, .06)[0]; cam = lambda x, y, z: {'spine': 1.}
    B += [moved(rbox((.135, .055, .085), P['grey_dark'], .035, .03, n=4, m=3, mid=1), None, c).weight(cam), moved(rbox((.06, .04, .03), P['grey_dark'] * .8, .02, .015, n=4, m=3, mid=1), None, c + [0, 0, .095]).weight(cam)]
    q = Quaternion((1, 0, 0), PI / 2); B += [ball(c + [0, -.07, -.005], (.068, .068, .045), P['grey_light'], 18, 7, e=.5, rot=q).weight(cam), ball(c + [0, -.098, -.005], (.045, .045, .03), P['navy'] * .8, 14, 7, e=.7, rot=q, mat='gloss').weight(cam), ball(c + [.095, -.045, .055], (.02, .02, .02), P['red'], 8, 6).weight(cam)]
    L += limbs(C, P['white'], P['wood'], P['wood_dark'], end=.50, slipper=True, r_leg=.092, socks=P['white'])
    return H, B + bothsides(L)

GRAN_HAIR = lin('EFEFEF')
def visitor_grandma(rig, head):
    """sun hat with a ribbon, bun, round glasses, long flowery dress, handbag"""
    def ed(bm, lay):
        pinned(.02, .26)(bm, lay)
        for v in bm.verts:
            if v.co.z > 1.90: k = 1 - .16 * min(1, (v.co.z - 1.90) / .2); v.co.x *= k; v.co.y *= k; v.co.z = 1.90 + (v.co.z - 1.90) * .45
    H, bv, fc = visitor_head(head, GRAN_HAIR, ed, brow=P['grey'], brow_z=1.745, brow_w=.05)
    H.append(mat(fuse([ball((0, .46, 1.66), (.19, .17, .18), (1, 1, 1), 18, 12)] + [ball((math.cos(a) * .10, .55, 1.66 + math.sin(a) * .10), .085, (1, 1, 1), 10, 7) for a in np.arange(5) * 1.257], .02, 3, 500, GRAN_HAIR).bone('head'), 'hair'))
    n = 40; t = np.arange(n) / n * 2 * PI; Q = rot((1, 0, 0), -.12); c = np.array([0, .03, 1.99]); wave = 1 + .018 * np.sin(5 * t)
    ring = lambda a, z, w=0.: np.stack([np.cos(t) * a * (1 + w * .03 * np.sin(5 * t)), np.sin(t) * a * .95, np.full(n, z) + w * .022 * np.sin(5 * t + .6)], 1)
    V, F = sew([ring(.40, -.02), ring(.60, -.035, .5), ring(.80, -.065, 1), ring(.835, -.052, 1), ring(.80, -.028, 1), ring(.60, .005, .5), ring(.455, .03), ring(.435, .09), ring(.41, .20), ring(.34, .285), ring(.22, .325), ring(.08, .34)]); H.append(moved(Part(V, F, STRAW), Q, c).grad(1.9, 2.25, np.array([.90, .80, .72])).bone('head'))
    C = P['lilac']; V, F = sew([ring(.42, .025), ring(.468, .03), ring(.472, .05), ring(.455, .115), ring(.44, .13), ring(.40, .13)], cap0=False, cap1=False); H.append(moved(Part(V, F, C, 'cloth'), Q, c).bone('head'))
    for i in range(6): a = i / 6 * 2 * PI; H.append(moved(ball((.30 + math.cos(a) * .062, -.36, .10 + math.sin(a) * .062), (.045, .03, .045), P['white'], 9, 6), Q, c).bone('head'))
    H.append(moved(ball((.30, -.385, .10), (.036, .03, .036), P['yellow'], 9, 6), Q, c).bone('head'))
    G = P['purple']; t = np.arange(24) / 24 * 2 * PI               # glasses: crowd.py keeps them as real geometry up close
    for s in (1, -1):
        X = s * .198 + np.cos(t) * .118; yy = min(fc.y(s * .198 + d, 1.6)[1] for d in (-.08, 0, .08)) - .05
        H.append(tube(np.stack([X, yy + .10 * np.maximum(0, np.abs(X) - .2) / .11 * .4, 1.6 + np.sin(t) * .118], 1), .0165, 8, True, G).bone('head'))
        H.append(tube([(s * .315, yy + .04, 1.615), (s * .40, yy + .12, 1.62), (s * .475, -.12, 1.62), (s * .492, .02, 1.615)], .0145, 8, col=G).bone('head'))
    H.append(tube([(-.083, yy, 1.615), (-.04, yy - .022, 1.632), (.04, yy - .022, 1.632), (.083, yy, 1.615)], .0145, 8, col=G).bone('head'))
    S = Surf([(.17, .46, .43, 0), (.32, .43, .405, 0), (.48, .395, .375, -.004), (.64, .375, .36, -.012), (.84, .34, .33, -.012), (1.03, .272, .256, .002), (1.14, .208, .194, .012), (1.22, .146, .141, .018), (1.27, .10, .1, .02)]); W = w_skirt(.5, .28, .56, .24)
    B = [mat(S.loft([(.30, -.10), (.21, -.03), (.192, -.018), (.19, 0)] + [(z, 0) for z in np.linspace(.22, 1.22, 20)] + [(1.255, -.03)], C, 40).grad(.05, .7, np.array([.84, .82, .9])).weight(W), 'cloth'), ring_tube(S, .205, .003, .022, P['white'], 40).weight(W)]
    for i, (tt, z) in enumerate([((j + ph) / m * 2 * PI, z) for z, m, ph in ((.33, 7, 0), (.52, 7, .5), (.92, 5, .5)) for j in range(m)]): B += flower(S, tt, z, .036, P['white'], P['yellow'] if i % 2 else P['coral'], 0., W)
    B.append(S.loft([(.70, -.01), (.704, .012), (.72, .02), (.75, .02), (.766, .012), (.77, -.01)], P['white'], 36, False, False).weight(W))
    B.append(mat(neck(S, SKIN, .03, z0=1.20), 'skin'))
    for a in np.linspace(-1.5, 1.5, 11): B.append(ball(S.at(a, 1.185 - .07 * math.cos(a), .02)[0], .028, P['white'], 9, 6, mat='gloss').weight(w_torso))      # pearls
    B += strap(S, P['wood'], .95, -1.25, 1.17, .66, r=.028)
    b = S.at(-1.25, .56, .085)[0]; R = rot((0, 0, 1), -1.25); hip = lambda x, y, z: w2('hips', 'spine', .5)
    B += [moved(rbox((.13, .065, .11), P['wood'], .05, .045, n=5, m=3, mid=1, taper=.85), R, b).weight(hip), moved(ball((0, -.07, .03), (.035, .02, .035), P['yellow'], 10, 6, mat='gloss'), R, b).weight(hip)]
    return H, B + bothsides(limbs(C, P['white'], P['white'], P['grey_light'], end=.52, slipper=True))

# ------------------------------------------------------------------ staff
def cleaner(rig, head):
    """yellow cap, teal overalls with a bright band, yellow gloves, ponytail. The broom belongs to crowd.ts"""
    hair = P['wood_dark'] * [.62, .45, .42]; G, D, Y = P['aqua'], P['teal'], P['yellow']
    def ed(bm, lay): no_tail(bm, lay); under_hat(bm, lay)
    hp = head_parts(head, SKIN_WARM, hair, edit=ed); skin_shade(hp[0]); hp[1].grad(1.3, 2., np.array([.78, .74, .78])); fc = Face(bvh_of(hp))
    H = hp + face_set(fc, brow=hair, brow_z=1.735, brow_w=.055, brow_h=.016, mouth=MOUTH, blush=P['blush'], ea=.067, eb=.088)
    H += cap(Y, D, band=D, button=D, peak=.36)
    y = fc.y(0, 2.0)[1]; H.append(ball((0, -.49, 2.03), (.085, .03, .085), P['white'], 16, 8).bone('head'))
    for a in (0, 2.09, 4.19): H.append(ball((math.sin(a) * .036, -.52, 2.03 + math.cos(a) * .036), (.03, .014, .03), P['blue'], 9, 6).bone('head'))
    K = spline(np.c_[np.linspace(0, 1, 4), np.array([(0, .42, 1.80), (0, .60, 1.82), (0, .66, 1.62), (0, .58, 1.40)])], np.linspace(0, 1, 10)); H.append(tube(K, np.interp(np.linspace(0, 1, 10), [0, .3, .7, 1], [.07, .12, .115, .03]), 10, col=hair).bone('head')); H.append(ball((0, .50, 1.83), (.09, .05, .09), Y, 12, 7).bone('head'))
    B = [BODY.loft([(.3, -.06), (.31, -.02), (.34, 0)] + [(z, .006) for z in (.42, .5, .58, .66, .74, .82, .9)] + [(.955, .004), (.96, -.01)], D, 36).grad(.2, .7, np.array([.82, .82, .9])).weight(w_skirt(.4, .22))]
    B.append(BODY.loft([(z, -.004) for z in (.86, .94, 1.02, 1.1, 1.17, 1.22, 1.25)], P['cream']).weight(w_torso)); B += [neck(BODY, SKIN_WARM, .03, z0=1.205), collar(BODY, P['cream'] * [.95, .93, .9])]
    B.append(BODY.loft([(.655, -.01), (.66, .014), (.68, .02), (.725, .02), (.745, .014), (.75, -.01)], Y, 36, False, False).weight(w_torso))
    for s in (1, -1):
        K = spline(np.c_[np.linspace(0, 1, 5), np.array([(s * .55, .93, .018), (s * .62, 1.08, .022), (s * 1.0, 1.195, .03), (s * 1.9, 1.205, .03), (s * 2.6, .93, .018)])], np.linspace(0, 1, 16)); B.append(tube(np.array([BODY.at(a, z, o)[0] for a, z, o in K]), .036, 8, col=D, flat=.7).weight(w_torso)); B.append(BODY.patch(s * .55, .925, .034, .034, Y, .03, .006, 2, 14, mat='gloss').weight(w_torso))
    B.append(BODY.patch(0, .84, .10, .06, G, .024, .006, 5, 20).weight(w_torso)); B.append(BODY.patch(.75, .55, .08, .09, G, .03, .01, 5, 18).weight(w_skirt(.4, .22)))
    B.append(tube([BODY.at(.75, .61, .05)[0], BODY.at(.80, .55, .09)[0], BODY.at(.72, .45, .08)[0]], [.05, .055, .03], 8, col=P['pink'], flat=.6).weight(w_skirt(.4, .22)))         # duster
    glove = lathe_x([(.60, .05), (.605, .078), (.63, .088), (.67, .08), (.74, .072), (.75, .05)], 14, Y * [1, .93, .85]).weight(w_arm)
    L = sleeve(P['cream'], .50, .128, .124, G) + [forearm(SKIN_WARM, .42), hand(Y), glove] + leg(D, .11, .118, .112, cuff=G) + shoe(Y, P['wood_dark'])
    return H, B + bothsides(L)

def mascot(rig, head):
    """a big friendly plush bear with a party hat and a bow tie: everybody can see it is a costume"""
    F_, LIGHT, IN = P['orange'] * .55 + P['yellow'] * .45, P['cream'], P['peach']
    skull = fuse([ball((0, .0, 1.70), (.60, .53, .50), (1, 1, 1), 34, 20), ball((.30, -.16, 1.50), (.27, .25, .22), (1, 1, 1), 18, 12), ball((-.30, -.16, 1.50), (.27, .25, .22), (1, 1, 1), 18, 12)] + [ball((s * .46, .03, 2.13), (.215, .12, .215), (1, 1, 1), 20, 12) for s in (1, -1)], .022, 5, 3600, F_)
    snout = ball((0, -.47, 1.47), (.235, .17, .165), LIGHT, 26, 14, e=.92)
    H = [skull.grad(1.2, 1.9, np.array([.86, .74, .66])).bone('head'), snout.bone('head')]; fc = Face(bvh_of(H))
    m = {'': (1.405, .10, -.014, -.045, .03), 'blink': (1.405, .10, -.014, -.045, .03), 'happy': (1.415, .125, -.01, -.115, .02), 'sad': (1.39, .075, .024, .002, -.022)}
    H += face_set(fc, eye_x=.225, eye_z=1.70, ea=.075, eb=.10, brow=P['wood'], brow_z=1.885, brow_w=.07, brow_h=.022, mouth=m, blush=None)
    for s in (1, -1): H += [spot(fc.b, s * .40, 1.50, .085, P['coral'] * .7 + P['pink'] * .3, .012), ball((s * .46, -.075, 2.135), (.13, .035, .13), IN, 16, 8).bone('head')]
    H.append(ball((0, -.625, 1.565), (.085, .05, .058), P['wood_dark'] * .6, 16, 10, mat='gloss').bone('head'))
    # party hat
    n = 24; t = np.arange(n) / 12 * PI; Q, c = rot((0, 1, 0), .12), np.array([.02, -.03, 2.155]); ring = lambda r, z: np.stack([np.cos(t) * r, np.sin(t) * r, np.full(n, z)], 1); K = np.linspace(0, 1, 6); col = [P['teal'], P['white'], P['teal'], P['white'], P['teal']]
    for i in range(5): V, F = sew([ring(.20 * (1 - k * .88), k * .40) for k in np.linspace(K[i], K[i + 1], 3)]); H.append(moved(Part(V, F, col[i]), Q, c).bone('head'))
    H += [moved(tube(ring(.20, .0), .032, 8, True, P['coral'], up=(0, 0, 1)), Q, c).bone('head'), moved(ball((0, 0, .42), .062, P['yellow'], 12, 8), Q, c).bone('head')]
    # soft round body, light tummy, a seam with a zip on the back
    S = Surf([(.26, .28, .27, 0), (.36, .40, .385, -.01), (.52, .465, .45, -.025), (.70, .46, .445, -.03), (.88, .40, .385, -.02), (1.03, .31, .295, 0), (1.14, .235, .22, .012), (1.24, .17, .165, .018)], 2.05); W = w_skirt(.3, .2, .5, .28)
    B = [S.loft([(z, 0) for z in np.linspace(.27, 1.24, 18)], F_, 38).grad(.2, .8, np.array([.86, .74, .66])).weight(W), S.patch(0, .62, .30, .29, LIGHT, .022, n=30).weight(W)]
    B.append(tube(np.array([S.at(PI, z, .004)[0] for z in np.linspace(.42, 1.12, 10)]), .018, 6, col=P['grey']).weight(W)); B.append(ball(S.at(PI, 1.08, .03)[0], (.03, .02, .045), P['grey_light'], 8, 6).weight(W)); B.append(ball((0, .46, .52), (.13, .12, .12), LIGHT, 14, 9).weight(W))
    c = S.at(0, 1.10, .085)[0]
    for s in (1, -1): B.append(ball(c + [s * .125, .01, .0], (.125, .05, .09), P['teal'], 16, 9, rot=Quaternion((0, 1, 0), s * -.22)).weight(w_torso))
    B.append(ball(c + [0, -.02, 0], (.05, .04, .052), P['aqua'], 12, 8).weight(w_torso))
    arm = lathe_x([(.14, .06), (.17, .115), (.22, .14), (.32, .142), (.45, .132), (.58, .122), (.70, .112), (.76, .08)], 18, F_).weight(w_arm)
    a = [ball((.83, 0, 1.105), (.125, .125, .10), (1, 1, 1), 18, 12)] + [ball((.925, y, 1.10), (.05, .045, .05), (1, 1, 1), 10, 8) for y in (-.07, 0, .07)] + [ball((.80, -.115, 1.105), (.05, .06, .05), (1, 1, 1), 10, 8)]
    L = [arm, fuse(a, .016, 4, 520, LIGHT).weight(w_arm)] + leg(F_, .145, .10, .15) + [moved(ball((0, 0, 0), (.15, .215, .115), LIGHT, 22, 12, e=.8), None, (.178, -.085, .088)).weight(w_foot)]
    V = L[-1].V; V[:, 2] = np.maximum(V[:, 2], .002)
    return H, B + bothsides(L)

PARK = dict(visitor_boy=('Knight', visitor_boy), visitor_girl=('Rogue', visitor_girl), visitor_dad=('Barbarian', visitor_dad), visitor_grandma=('Rogue', visitor_grandma), cleaner=('Mage', cleaner), mascot=('Knight', mascot))
