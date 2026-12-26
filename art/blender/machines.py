"""Phase 3 furniture: treatment machines and support rooms. Built into props.glb together with props.py.

blender -b --factory-startup --python art/blender/props.py -- build --only scanner,sofa --out .tmp/props/a.glb
Parts named mv_* move in the game (src/render/world-machines.ts). They are made outside facade(), so in glTF their own axes are
x = right, y = up, z = front. Footprints and the places of people: src/core/items.ts.
"""
import math
from math import pi, sin, cos, radians
from props import *
from props import fine, _norms
from mathutils.geometry import tessellate_polygon

RAINBOW = ['coral', 'orange', 'yellow', 'green', 'blue', 'purple']


def eyes(w, e, at, cheeks='pink', tilt=0, mouth=None):
    """big friendly eyes in facade space"""
    with T(at):
        for s in (-1, 1):
            ball((e * .8, e, .05), 'navy', (s * w / 2, 0, 0), n=6); ball((e * .3, e * .32, .025), 'white', (s * w / 2 + e * .25, e * .4, .038), n=4)
            if cheeks: ball((e * .7, e * .42, .03), cheeks, (s * (w / 2 + e * 1.15), -e * 1.15, 0), n=4)
        if mouth: smile(mouth, mouth * .36, 'navy', e * .22, (0, -e * .7, .02))


def cut(outline, h, m, re=.04, rb=0, seg=2, **k):
    """slab for outlines with notches: the flat faces are triangulated properly"""
    o = [Vector(p) for p in outline]
    if sum(o[i - 1].x * o[i].y - o[i].x * o[i - 1].y for i in range(len(o))) < 0: o.reverse()
    N = _norms(o); re = min(re, h * .49); rb = min(rb, h * .49); n = len(o)
    A = [radians(90 * i / seg) for i in range(seg + 1)]
    R = [(rb * (1 - sin(a)), rb * (1 - cos(a))) for a in A] if rb else [(0, 0)]
    R += [(re * (1 - cos(a)), h - re * (1 - sin(a))) for a in A]
    V = [Vector((*(p - q * t), z)) for t, z in R for p, q in zip(o, N)]; L = len(R)
    F = [(a * n + j, a * n + (j + 1) % n, (a + 1) * n + (j + 1) % n, (a + 1) * n + j) for a in range(L - 1) for j in range(n)]
    for a, f in ((0, 0), (L - 1, 1)): F += [tuple(a * n + i for i in t) for t in tessellate_polygon([[Vector((v.x, v.y, 0)) for v in V[a * n:a * n + n]]])]
    return emit(V, F, m, **k)


def gear(R, h, m, n=8, hub='cream', tooth=.2, **k):
    """chunky gear, axis = local z"""
    o = []
    for i in range(n):
        a = 2 * pi * i / n; d = pi / n
        for t, r in ((-.95, R * (1 - tooth)), (-.5, R * (1 - tooth)), (-.34, R), (.34, R), (.5, R * (1 - tooth))): o.append((r * cos(a + t * d), r * sin(a + t * d), R * .05))
    with T(**k):
        cut(fillet(o, 2), h, m, min(.022, h * .4))
        ring(R * .5, R * .07, hub, 24, 7, at=(0, 0, h)); ball((R * .24, R * .24, h * .5), hub, (0, 0, h), n=5)


def arch(path_w, path_h, r, n=8):
    w = path_w / 2; return fillet([(w, 0, 0), (w, path_h, r), (-w, path_h, r), (-w, 0, 0)], n, False)


# ---------------------------------------------------------------- scanner: patient (-.88, .1, .6)
def scanner():
    """An X-ray arch; the big screen next to it shows the visitor as a dancing cartoon skeleton."""
    slab(rr(3.7, 2.7, .5, 7), .1, 'navy', .04, .03, seg=3)
    px, py = -.88, -.6
    # arch
    with T((px, py, 0)):
        slab(circle(.74, 40), .035, 'blue', .015, 0, at=(0, 0, .095)); ring(.56, .035, 'glow_aqua', 36, 6, .7, at=(0, 0, .13))
        with facade((0, 0, .08)):
            P = arch(1.86, 2.88, .8, 10)
            sweep(P, rr(.3, .86, .13, 5), 'white', closed=False)
            for z in (-.27, .27): sweep(P, [v + Vector((.09, z)) for v in rr(.2, .13, .055, 3)], 'blue', closed=False)
            sweep([p for p in P], [v + Vector((-.14, 0)) for v in rr(.07, .2, .03, 2)], 'glow_aqua', closed=False)
        for s in (-1, 1): box(.52, 1.1, .3, 'blue', .16, .07, at=(s * .93, 0, .08))
        with facade((0, -.44, 2.9)): slab(rr(1.0, .52, .24, 6), .1, 'blue', .045, at=(0, .03, -.03)); eyes(.42, .13, (0, .07, .07), mouth=.2)
        for s, c in ((-1, 'coral'), (1, 'yellow')):
            with T((s * .42, 0, 3.08), (0, s * 14, 0)): cyl(.13, .1, 'navy', .03, 14); lathe([(0, .06), (.09, .06), (.13, .17, .08), (.09, .29, .07), (0, .3)], 'glow_' + c, 16, 3)
        with child('mv_scan_ring', (0, 0, 2.36)):
            ring(.72, .065, 'glow_aqua', fine(36), 9, at=(0, 0, 2.36)); ring(.735, .05, 'white', fine(36), 8, at=(0, 0, 2.45))
            for s in (-1, 1): box(.12, .34, .3, 'yellow', .05, .04, at=(s * .75, 0, 2.27))
    # console and screen
    cx = 1.0
    with T((cx, .42, 0)):
        box(1.62, 1.35, .95, 'blue', .28, .1, 4, 5, at=(0, 0, .08)); slab(rr(1.5, .9, .2, 5), .12, 'white', .05, .02, at=(0, .06, .98))
        with T((0, -.58, .82), (32, 0, 0)):
            box(1.35, .5, .14, 'white', .14, .05)
            for i, c in enumerate(('coral', 'yellow', 'green')): cyl(.085, .1, c, .035, 14, at=(-.42 + i * .24, 0, .1))
            with T((.42, 0, .13)): cyl(.13, .06, 'navy', .025, 16); tube([(0, 0, 0), (.05, 0, .2)], .035, 'grey_light', n=8, res=1); ball(.08, 'red', (.06, 0, .25), n=4)
        with facade((0, -.68, .42)):
            for x in (-.42, 0, .42): slab(rr(.12, .42, .058, 4), .02, 'navy', .01, at=(x, 0, 0))
    with T((cx, .3, 2.12), (-9, 0, 0)):
        for x in (-.4, .4): tube([(x, .2, -1.0), (x, .2, -.6)], .1, 'grey_light', n=10, res=1)
        sup((1.74, .5, 1.86), 'white', 7, 3.4, 11, at=(0, .2, 0))
        with facade((0, -.03, 0)):
            slab(rr(1.76, 1.86, .34, 7), .1, 'white', .045, at=(0, 0, -.06)); slab(rr(1.5, 1.6, .24, 6), .03, 'navy', .012, at=(0, 0, .035))
            for y in (-.5, -.17, .17, .5): slab(rr(1.42, .02, .009, 2), .006, 'blue', .002, seg=1, at=(0, y, .064))
        with child('mv_scan_skel', (0, -.12, -.05)):
            with facade((0, -.1, 0)):
                B = 'glow_white'
                ball((.35, .33, .07), B, (0, .4, .02), n=7); ball((.2, .13, .06), B, (0, .12, .02), n=5)
                for s in (-1, 1): ball((.1, .115, .035), 'navy', (s * .14, .39, .085), n=5); ball((.033, .035, .015), 'white', (s * .14 + .025, .43, .115), n=3)
                ball((.032, .025, .02), 'navy', (0, .27, .088), n=3); smile(.18, .06, 'navy', .018, (0, .16, .08))
                tube([(0, .02, .02), (0, -.42, .02)], .05, B, n=8, res=1)
                for y, w in ((-.09, .27), (-.21, .24), (-.33, .17)): tube([(-w, y - .04, .02), (-w * .5, y + .015, .035), (0, y + .02, .04), (w * .5, y + .015, .035), (w, y - .04, .02)], .037, B, n=7, res=3)
                ball((.19, .09, .05), B, (0, -.47, .02), n=5)
                for s in (-1, 1):
                    for a, b in (((s * .27, -.05), (s * .5, -.22)), ((s * .5, -.22), (s * .6, .1)) if s > 0 else ((s * .5, -.22), (s * .62, -.45)), ((s * .13, -.5), (s * .27, -.62))):
                        tube([(*a, .02), (*b, .02)], .042, B, n=7, res=1)
                        for q in (a, b): ball((.066, .066, .05), B, (*q, .02), n=4)


# ---------------------------------------------------------------- fork: seat (-.85, .1, .5), staff (1.1, 0, 2)
def fork_machine():
    """A giant fork twirls spaghetti hair next to a salon seat on a trattoria tablecloth."""
    slab(rr(3.7, 2.7, .42, 7), .09, 'cream', .035, .03, seg=3)
    for i in range(8):
        for j in range(6):
            if (i + j) % 2 == 0 and not (i in (0, 7) and j in (0, 5)): slab(rr(.4, .4, .06, 2), .02, 'red', .008, 0, seg=1, cap=0, at=(-1.47 + i * .42, -1.05 + j * .42, .083))
    # salon seat, straight in front of the visitor's back
    with T((-.85, .12, .09)):
        cyl(.5, .1, 'grey_light', .04, 28); cyl(.12, .3, 'grey', .03, 14)
        pad((1.08, .98, .24), 'red', .3, at=(0, 0, .32)); pad((1.2, 1.08, .1), 'cream', .32, at=(0, .01, .2))
        with T((0, .5, .95), (-8, 0, 0)):
            with facade(): pad((1.12, 1.3, .24), 'red', .34); pad((.72, .9, .26), 'coral', .24, at=(0, .02, .03))
        for s in (-1, 1):
            tube([(s * .6, .4, .34), (s * .62, .3, .68), (s * .62, -.22, .7)], .075, 'cream', n=10, res=4); ball((.1, .13, .1), 'cream', (s * .62, -.27, .7), n=5)
    # bowl = turntable
    with T((.98, .3, .09)):
        lathe([(0, 0), (.52, 0, .05), (.6, .12, .05), (.82, .5, .1), (.84, .58, .03), (.72, .58, .03), (.6, .3), (0, .3)], 'white', 40, 4)
        ring(.78, .05, 'red', 40, 8, at=(0, 0, .5)); lathe([(0, .3), (.7, .3), (.68, .46, .08), (0, .52)], 'coral', 32, 3)
        for a in (20, 95, 170, 250, 320): ball(.16, 'wood_dark', (.5 * cos(radians(a)), .5 * sin(radians(a)), .52), n=5)
        for a in (55, 210, 285): leaf([(0.2 * cos(radians(a)), .2 * sin(radians(a)), .54), (.42 * cos(radians(a)), .42 * sin(radians(a)), .66), (.62 * cos(radians(a)), .62 * sin(radians(a)), .6)], .12, 'green', .02)
        with child('mv_fork_spin', (0, 0, .5)):
            with facade((0, .08, 0)):
                t, g = .2, .16; X = [-.5 * (4 * t + 3 * g) + i * (t + g) for i in range(4)]; Y0, Y1 = 1.98, 2.92
                o = [(.1, .45, .04), (.12, 1.2, .2), (X[3] + t, 1.62, .32), (X[3] + t, Y1, .09)]
                for i in (3, 2, 1): o += [(X[i], Y1, .09), (X[i], Y0, .075), (X[i - 1] + t, Y0, .075), (X[i - 1] + t, Y1, .09)]
                o += [(X[0], Y1, .09), (X[0], 1.62, .32), (-.12, 1.2, .2), (-.1, .45, .04)]
                cut(fillet(o, 4), .19, 'grey_light', .06, .06, 3)
            tube([(0, 0, .5), (0, 0, .75), (0, 0, 1.0)], .19, 'red', n=14, res=2); ring(.17, .05, 'yellow', 18, 7, at=(0, 0, 1.02))
            for i in range(9):          # the twirl
                q = i / 8; R = .56 + .2 * sin(pi * min(1, q * .95 + .1))
                with T((0, 0, 1.68 + q * .6), (9 * sin(i * 2.1), 9 * cos(i * 1.7), i * 40), (1, .74, 1)): ring(R, .092, ('yellow', 'yellow', 'orange')[i % 3], 24, 7)
            with T((0, 0, 1.98), (0, 0, 0), (1, .74, 1)): ball((.6, .6, .34), 'yellow', n=7)
            for k in range(3): a = k * 2.1; tube([(.68 * cos(a), .5 * sin(a), 1.72), (.74 * cos(a + .3), .55 * sin(a + .3), 1.45), (.6 * cos(a + .5), .45 * sin(a + .5), 1.24)], .07, 'yellow', n=8, res=4)
            ball(.2, 'coral', (.1, -.52, 2.2), n=6)
    # hair on its way to the fork
    for i, (dy, h) in enumerate(((-.16, 3.05), (0, 3.2), (.16, 3.0))):
        tube([(.62, .25 + dy, 2.1), (.35, .18 + dy, 2.7), (.05, .06 + dy, h - .06), (-.35, -.1 + dy, h), (-.75, -.28 + dy, h - .35), (-.85, -.35 + dy, 2.28 - .1 * (i % 2))], .075, ('yellow', 'orange', 'yellow')[i], n=9, res=5)
    # steering column for the nurse
    with T((1.5, -1.0, .09)):
        cyl(.24, .1, 'red', .04, 20); cyl(.09, .85, 'cream', .03, 12)
        with T((0, 0, .9), (24, 0, 0)): sup((.42, .34, .3), 'red', 3.4, 3, 6); ball(.085, 'yellow', (-.09, 0, .16), n=5); ball(.085, 'green', (.1, 0, .16), n=5)


# ---------------------------------------------------------------- washer: tub (-.95, .12, .5)
def color_washer():
    """A giant round washing machine with a tub full of rainbow foam."""
    slab(rr(3.7, 2.7, .5, 7), .1, 'teal', .04, .03, seg=3)
    C = Vector((.8, .3, 1.32)); R = 1.02
    for s in (-1, 1): box(.42, 1.15, .5, 'teal', .15, .08, at=(C.x + s * .55, C.y, .08))
    with T(C):
        with facade((0, .75, 0)):
            lathe([(0, 0), (R - .15, 0, .1), (R, .2, .16), (R, 1.15, .16), (R - .13, 1.38, .1), (0, 1.38)], 'aqua', 52, 5, step=.35)
            for z in (.32, 1.02): ring(R, .05, 'white', 48, 8, at=(0, 0, z))
        with facade((0, -.63, 0)):
            sweep(circle(.79, fine(44)), rr(.22, .24, .09, 5), 'white', at=(0, 0, .06)); slab(circle(.72, 40), .03, 'teal_dark', .01, 0)
            sweep(circle(.67, fine(44)), rr(.07, .3, .03, 3), 'yellow', at=(0, 0, .06))
            lathe([(.68, .1), (.6, .24, .12), (.32, .34, .1), (0, .37)], 'glass', 36, 4)
            box(.13, .34, .13, 'yellow', .06, .04, at=(.9, 0, .12)); ball((.07, .07, .05), 'white', (.9, .0, .26), n=4)
        with child('mv_wash_drum', (0, -.67, 0)):
            with facade((0, -.67, 0)):
                for i, c in enumerate(RAINBOW):
                    o = []
                    for k in range(8): q = k / 7; a = radians(60 * i + 70 * q); r = .1 + .55 * q; o.append(Vector((r * cos(a), r * sin(a))))
                    for k in range(8): q = 1 - k / 7; a = radians(60 * (i + 1) + 70 * q); r = .1 + .55 * q; o.append(Vector((r * cos(a), r * sin(a))))
                    A = radians(60 * i + 70); arc = [Vector((.65 * cos(A + radians(60) * k / 5), .65 * sin(A + radians(60) * k / 5))) for k in range(1, 5)]
                    slab(o[:8] + arc + o[8:], .07, c, .025, 0, seg=2, cap=0)
                ball((.13, .13, .1), 'white', (0, 0, .05), n=5)
                for a, r, s in ((30, .4, .09), (150, .45, .11), (265, .36, .1)): ball((s, s, .08), 'white', (r * cos(radians(a)), r * sin(radians(a)), .07), n=4)
        # face on top, control knobs
        with T((0, -.12, R - .06)):
            box(1.15, .8, .36, 'white', .2, .1, 4, 5)
            with facade((0, -.4, .2)): eyes(.44, .12, (0, .0, .0))
            for x, c in ((-.32, 'coral'), (0, 'yellow'), (.32, 'purple')): cyl(.12, .12, c, .045, 16, at=(x, .05, .34))
    # tub, open to the front
    tx, ty = -.95, -.5; r = .78
    with T((tx, ty, .08)):
        slab(circle(.74, 36), .05, 'sky', .02, 0); arc = [(r * cos(radians(270 + a)), r * sin(radians(270 + a))) for a in range(40, 321, 10)]
        sweep(arc, [v + Vector((0, .27)) for v in rr(.17, .54, .07, 4)], 'white', closed=False); sweep(arc, [v + Vector((.02, .3)) for v in rr(.2, .12, .05, 3)], 'coral', closed=False)
        for a in (40, 320): ball((.13, .13, .13), 'yellow', (r * cos(radians(270 + a)), r * sin(radians(270 + a)), .56), n=5)
        N = 13
        for i in range(N):
            a = radians(270 + 56 + (248) * i / (N - 1)); s = .2 + .05 * ((i * 7) % 3 - 1)
            with child('mv_wash_foam', (0, 0, .4)):
                ball(s, RAINBOW[min(5, i * 6 // N)], (r * .96 * cos(a), r * .96 * sin(a), .56 + .05 * (i % 2)), n=4)
        with child('mv_wash_foam', (0, 0, .4)):
            for i, (a, q, z, s) in enumerate(((330, .62, .1, .15), (30, .6, .1, .14), (75, .55, .2, .17), (110, .55, .24, .18), (160, .56, .2, .16), (205, .62, .12, .15))): ball(s, 'white', (q * cos(radians(a)), q * sin(radians(a)), z), n=4)
        for x, y, s, c in ((.74, -.72, .13, 'white'), (.88, -.6, .09, 'pink'), (-.68, -.62, .12, 'white')): ball(s, c, (x, y, .1), n=4)
    # shower over the tub
    tube([(.5, .55, 2.2), (.35, .55, 2.75), (-.1, .3, 3.12), (-.6, -.15, 3.14), (tx, ty, 3.09), (tx, ty, 2.96)], .085, 'yellow', n=12, res=6)
    with T((tx, ty, 2.74)):
        lathe([(0, 0), (.38, 0, .05), (.4, .1, .05), (.14, .24, .06), (.1, .3), (0, .3)], 'coral', 28, 4); ring(.37, .035, 'white', 28, 7, at=(0, 0, .04))
        for i in range(6): ball((.045, .045, .03), 'sky', (.22 * cos(i * pi / 3), .22 * sin(i * pi / 3), -.01), n=3)


# ---------------------------------------------------------------- dryer: patient (-1.22, .11, .5), looking at it
def giant_dryer():
    """A hairdryer as big as a cannon."""
    slab(rr(3.7, 2.7, .55, 7), .07, 'lilac', .03, .02, seg=3)
    ay = -.42
    with T((1.05, ay + .25, .06)):
        lathe([(0, 0), (.74, 0, .05), (.72, .14, .06), (.42, .3, .1), (.3, .34), (0, .34)], 'purple', 40, 4); ring(.735, .045, 'yellow', fine(36), 7, at=(0, 0, .075))
    # handle
    H = [(1.05, ay + .25, .35), (1.06, ay + .2, .85), (1.1, ay + .06, 1.35), (1.12, ay, 1.75)]
    tube(H, lambda q: .27 + .06 * (1 - q) ** 2, 'purple', n=22, res=5)
    for q in (.62, .84, 1.06): ring(.285, .045, 'lilac', 24, 7, at=(1.06, ay + .2 - (q - .85) * .28, q), rot=(16, 0, 0))
    with T((.8, ay + .08, 1.36), (0, -82, 0)): sup((.4, .24, .16), 'yellow', 3, 2.6, 6)
    # head, along -x and a little down to the visitor's tummy
    with T((1.12, ay, 2.12), (0, -99, 0)):
        lathe([(0, -.62), (.42, -.62, .08), (.6, -.42, .16), (.68, -.02, .3), (.58, .42, .2), (.38, .78, .12), (.36, 1.1, .2), (.47, 1.38, .03), (.39, 1.38, .03), (.31, 1.12), (0, 1.1)], 'pink', 48, 6, step=.25)
        ring(.4, .055, 'coral', 40, 8, at=(0, 0, .8)); ring(.45, .075, 'cream', 36, 9, at=(0, 0, 1.37))
        ring(.53, .06, 'purple', 40, 8, at=(0, 0, -.52)); cyl(.46, .03, 'navy', .01, 32, seg=1, at=(0, 0, -.66))
        with child('mv_dry_coil', (0, 0, 1.2)):
            for q in (.27, .165, .06): ring(q, .042, 'glow_coral', 26, 7, at=(0, 0, 1.22))
        for x in (-.26, 0, .26): slab(rr(.07, 1.0 if x == 0 else .78, .03, 2), .05, 'lilac', .015, at=(0, x, -.72), rot=(0, 0, 90))
        with child('mv_dry_fan', (0, 0, -.68)):
            for k in range(4):
                with T((0, 0, -.7), (0, 0, k * 90)): slab(fillet([(.05, -.05, .02), (.4, -.17, .09), (.42, .1, .09), (.05, .06, .02)], 3), .04, 'yellow', .015, seg=2, cap=0)
            ball((.1, .1, .07), 'coral', (0, 0, -.72), n=5)
    with T((1.12, ay, 2.12), (0, -9, 0)):           # friendly side, both sides
        for f in (0, 180):
            with T(rot=(0, 0, f)):
                with facade((0, -.655, .02)): eyes(.42, .13, (0, .05, 0), 'coral', mouth=.22)
        puff(star(.17, .095), .05, 'yellow', at=(-.05, 0, .66))
    # puddle, duck and drain
    with T((-1.08, -.5, .068)):
        o = [Vector((r * cos(a) * 1.02, r * sin(a) * .98)) for a, r in [(2 * pi * i / 64, .7 + .055 * sin(3 * 2 * pi * i / 64 + 1) + .04 * sin(5 * 2 * pi * i / 64)) for i in range(64)]]
        slab(o, .035, 'blue', .016, 0); slab([p * .82 for p in o], .012, 'sky', .005, 0, seg=1, at=(0, 0, .034))
        for x, y, s in ((.8, -.6, .1), (-.6, .72, .08)): slab(circle(s, 18), .03, 'blue', .012, 0, at=(x, y, 0))
    with T((-.2, -1.0, .07), (0, 0, 35), .95):
        sup((.34, .42, .26), 'yellow', 2.3, 2.2, 6, at=(0, 0, .13)); ball(.14, 'yellow', (0, -.12, .34), n=5); sup((.1, .1, .05), 'orange', 2.4, 2.4, 4, at=(0, -.27, .32)); ball((.05, .05, .05), 'yellow', (0, .23, .22), n=3)
        for s in (-1, 1): ball((.02, .02, .028), 'navy', (s * .07, -.225, .39), n=3)
    # thermometer and towels at the back
    with T((-1.45, .95, .06)):
        cyl(.32, .12, 'coral', .05, 24); sup((.42, .22, 2.0), 'white', 4, 4, 8, at=(0, 0, 1.12)); ball((.34, .24, .34), 'white', (0, 0, .42), n=7)
        with facade((0, -.06, 0)):
            ball((.22, .22, .16), 'glow_coral', (0, .42, .08), n=6); slab(rr(.13, 1.3, .06, 4), .1, 'glow_coral', .04, at=(0, 1.05, .0))
            for y in (.95, 1.25, 1.55, 1.85): slab(rr(.12, .05, .02, 2), .03, 'navy', .01, seg=1, at=(.13, y, .04))
    with T((-.55, 1.0, .06)):
        for i, c in enumerate(('aqua', 'cream', 'yellow')): box(.72 - .05 * i, .5, .2, c, .1, .09, 3, 3, at=(0, 0, .195 * i), rot=(0, 0, (-4, 5, -7)[i]))
    # cable and plug
    tube([(1.5, .25, .12), (1.62, .75, .1), (1.2, 1.1, .1), (.6, .95, .1), (.35, .6, .1)], .05, 'purple', n=8, res=6); sup((.24, .18, .16), 'yellow', 3, 2.6, 5, at=(.31, .53, .12), rot=(0, 0, 60))


# ---------------------------------------------------------------- workshop: lift (-.95, .2, .5)
def robot_bench():
    """Workshop wall with giant tools, an oil can and a screwdriver arm."""
    slab(rr(3.7, 2.7, .3, 6), .09, 'grey_dark', .035, .03, seg=3)
    # tool wall
    for s in (-1, 1): box(.22, .3, 2.75, 'orange', .08, .06, at=(s * 1.68, 1.1, .06))
    box(3.4, .16, 1.85, 'grey_light', .08, .05, at=(0, 1.12, .85)); box(3.7, .36, .24, 'orange', .11, .08, at=(0, 1.1, 2.66)); box(3.4, .26, .16, 'orange', .08, .05, at=(0, 1.1, .74))
    with facade((0, 1.04, 0)):
        for i in range(12):
            for y in (1.12, 1.45, 1.78, 2.11, 2.44): slab(circle(.03, 9), .008, 'grey', .002, 0, seg=1, cap=0, at=(-1.43 + i * .26, y, 0))
        with T((-1.25, 1.75, .02), (0, 0, 14)):        # spanner
            slab(rr(.17, .85, .06, 3), .1, 'coral', .04, 0); a = [(.3 * cos(radians(t)), .3 * sin(radians(t)), .03) for t in range(125, 416, 29)]
            cut(fillet(a + [(.11, .1, .03), (0, .0, .05), (-.11, .1, .03)], 2), .11, 'coral', .04, at=(0, .5, 0)); ring(.17, .07, 'coral', 20, 8, at=(0, -.5, .05))
        with T((.62, 2.0, .02), (0, 0, -18)): slab(rr(.13, .85, .06, 3), .1, 'wood', .04, 0, at=(0, -.1, 0)); sup((.52, .26, .2), 'red', 3.4, 3, 6, at=(0, .34, .07))
        with T((1.28, 2.0, .02), (0, 0, 10)):
            sup((.2, .42, .2), 'yellow', 3, 3, 6, at=(0, .25, .07)); slab(rr(.09, .5, .03, 3), .08, 'grey', .03, 0, at=(0, -.2, 0))
    with child('mv_rob_gear', (0.0, 1.03, 2.78)):
        with facade((0.0, .92, 2.78)): gear(.44, .16, 'yellow', 9, 'coral', at=(0, 0, 0))
    # tool chest
    with T((1.0, .38, .08)):
        box(1.6, 1.15, .84, 'orange', .16, .08, 4, 4); box(1.72, 1.25, .12, 'white', .16, .05, at=(0, 0, .83))
        with facade((0, -.575, 0)):
            for y in (.24, .57): slab(rr(1.36, .27, .08, 4), .05, 'yellow', .022, at=(0, y, 0)); tube([(-.2, y, .04), (-.18, y, .1), (.18, y, .1), (.2, y, .04)], .035, 'grey_dark', n=8, res=3)
        with child('mv_rob_can', (.18, -.05, .95)):    # oil can, spout to the visitor
            with T((.18, -.05, .95)):
                lathe([(0, 0), (.42, 0, .05), (.44, .3, .06), (.36, .5, .08), (.13, .82, .06), (.12, .9), (0, .9)], 'red', 36, 4); ring(.435, .045, 'cream', 34, 8, at=(0, 0, .32)); ring(.14, .045, 'yellow', 18, 7, at=(0, 0, .86))
                tube([(0, 0, .86), (-.03, 0, 1.08), (-.32, -.05, 1.35), (-.78, -.1, 1.5)], lambda q: .085 - .045 * q, 'yellow', n=10, res=5)
                tube([(.3, 0, .62), (.62, 0, .74), (.68, 0, .42), (.42, 0, .2)], .06, 'cream', n=9, res=5)
                with facade((0, -.40, .13)): eyes(.25, .075, (0, .04, 0), 'pink', mouth=.12)
    # robot arm with the screwdriver
    lx, ly = -.95, -.5
    tube([(-1.68, 1.0, 2.3), (-1.7, .75, 2.9)], .13, 'grey', n=12, res=2); ball(.2, 'orange', (-1.7, .72, 2.97), n=6)
    tube([(-1.7, .72, 2.97), (-1.45, .2, 3.36)], .11, 'grey_light', n=12, res=1); ball(.18, 'orange', (-1.45, .2, 3.36), n=6)
    tube([(-1.45, .2, 3.36), (lx, ly, 3.28)], .1, 'grey_light', n=12, res=1); ball(.19, 'orange', (lx, ly, 3.28), n=6)
    with child('mv_rob_driver', (lx, ly, 3.0)):
        with T((lx, ly, .14)):
            lathe([(0, 2.62), (.1, 2.62, .03), (.16, 2.74, .05), (.17, 2.98, .06), (.1, 3.08, .03), (0, 3.08)], 'yellow', 18, 3)
            for k in range(4): a = k * pi / 2; slab(rr(.05, .3, .02, 2), .03, 'coral', .012, seg=1, cap=0, at=(.15 * cos(a), .15 * sin(a), 2.85), rot=(90, 0, math.degrees(a) + 90))
            cyl(.045, .24, 'grey', .015, 10, at=(0, 0, 2.4)); box(.13, .045, .12, 'grey', .02, .015, 2, 2, at=(0, 0, 2.32))
    # lift with warning stripes
    with T((lx, ly, .08)):
        cyl(.76, .13, 'grey', .04, 44)
        for i in range(14):
            a0, a1 = 2 * pi * i / 14, 2 * pi * (i + .5) / 14; pr = [(.775, 0), (.775, .1), (.74, .142), (.6, .142), (.6, .05)]
            loft([[Vector((q * cos(a), q * sin(a), z)) for q, z in pr] for a in [a0 + (a1 - a0) * k / 3 for k in range(4)]], 'yellow')
    for x, y, r in ((.05, -1.05, .1), (.32, -.92, .075)):   # lost nuts
        with T((x, y, .088)): ring(r, .045, 'aqua', 8, 6)


# ---------------------------------------------------------------- research: staff (0, 0, 2)
def idea_machine():
    """Thoughts go in, light bulbs go on."""
    slab(rr(3.7, 2.6, .5, 7), .12, 'navy', .045, .03, seg=3)
    with T((-.3, .15, .1)):
        lathe([(0, 0), (1.12, 0, .1), (1.16, .5, .3), (.98, .98, .25), (.62, 1.16, .1), (0, 1.16)], 'purple', 48, 6, sc=(1, .82), step=.3)
        with T((0, 0, 1.12)): lathe([(0, 0), (.5, 0, .04), (.52, .1, .04), (.46, .14, .03), (.5, .24, .04), (.44, .3, .03), (.46, .38, .04), (.38, .44, .03), (0, .44)], 'grey_light', 32, 3)
        with child('mv_idea_bulb', (0, 0, 1.52)):
            lathe([(0, 1.5), (.33, 1.5, .02), (.38, 1.72, .15), (.6, 2.0, .3)] + [(.74 * cos(radians(a)), 2.36 + .74 * sin(radians(a))) for a in range(-12, 90, 11)] + [(0, 3.1)], 'glow_yellow', fine(40), 5)
            with facade((0, -.70, 2.38)): eyes(.42, .12, (0, .02, -.02), 'coral'); smile(.24, .09, 'navy', .028, (0, -.08, .05))
    for a in (-62, -31, 0, 31, 62):      # rays
        with T((-.3, .3, 2.48), (0, a, 0)): tube([(0, 0, .92), (0, 0, 1.05)] if a else [(0, 0, .74), (0, 0, .84)], .055, 'orange', n=8, res=1)
    # gears on the belly, big enough to see over the scientist
    for i, (x, z, R, c, y, n) in enumerate(((-1.12, .74, .46, 'coral', -.93, 9), (-.36, .52, .36, 'aqua', -.98, 7), (.3, .82, .42, 'yellow', -.92, 8))):
        with child('mv_idea_gear%d' % (i + 1), (x, y, z)):
            with facade((x, y, z)): gear(R, .15, c, n, 'cream')
        with facade((x, y + .3, z)): cyl(.09, .32, 'grey', .02, 10)
    # bubble column
    with T((1.28, .1, .1)):
        lathe([(0, 0), (.48, 0, .06), (.46, .3, .08), (.38, .42, .04), (0, .42)], 'teal', 32, 4); ring(.42, .05, 'yellow', 28, 7, at=(0, 0, .38))
        lathe([(.34, .4), (.34, 2.1), (.3, 2.1)], 'glass', 32, 1); lathe([(0, .4), (.3, .4), (.3, 1.75), (0, 1.75)], 'glass_water', 28, 1)
        lathe([(0, 2.06), (.4, 2.06, .04), (.38, 2.22, .06), (.16, 2.36, .06), (0, 2.38)], 'teal', 28, 3); ball(.13, 'coral', (0, 0, 2.46), n=5)
        with child('mv_idea_bubble', (0, 0, .45)):
            for i, (x, y, z, r, c) in enumerate(((-.1, -.1, .62, .13, 'green'), (.11, -.07, .92, .1, 'pink'), (-.05, -.12, 1.2, .15, 'yellow'), (.1, .05, 1.42, .11, 'aqua'))): ball(r, c, (x, y, z), n=4)
        tube([(0, .1, 2.2), (-.35, .45, 2.35), (-.75, .5, 2.0), (-1.0, .3, 1.55), (-1.08, .2, 1.0)], .085, 'coral', n=10, res=6)
    # ideas basket
    with T((-1.5, .72, .1)):
        lathe([(0, 0), (.24, 0, .04), (.32, .5, .03), (.27, .5, .02), (.2, .1), (0, .1)], 'lilac', 24, 2)
        for x, y, z, r in ((0, 0, .5, .17), (.13, .08, .58, .13), (-.12, .06, .6, .14)): ball(r, 'cream', (x, y, z), n=3)


# ---------------------------------------------------------------- support rooms
def toilet_stall():
    """Cubicle, 2 x 2 cells. Sitting place (0, .05, .28)."""
    W, D, H = 1.84, 1.78, 1.98; y0 = -.87; yb = .86
    slab(rr(W, 1.72, .1, 3), .05, 'white', .015, 0, at=(0, 0, 0))
    for s in (-1, 1): box(.12, 1.6, H - .16, 'blue', .05, .04, at=(s * .84, .03, .16)); box(.17, .17, H, 'white', .07, .05, at=(s * .82, y0 + .08, 0)); box(.17, .17, H, 'white', .07, .05, at=(s * .82, yb - .08, 0))
    box(1.6, .12, H - .16, 'blue', .05, .04, at=(0, yb - .08, .16))
    box(1.84, .22, .22, 'white', .1, .07, at=(0, y0 + .08, H - .08))
    # door with a moon
    dw, hx = 1.4, -.7
    with child('mv_stall_door', (hx, y0 + .08, 0)):
        with facade((0, y0 + .13, 0)): slab([p + Vector((0, 1.02)) for p in rr(dw, 1.5, .16, 5)], .1, 'yellow', .04, .04)
        for f in (0, 180):
            with T((0, y0 + .08, 0), (0, 0, f)):
                with facade((0, -.05, 1.25)):
                    a = [(.27 * cos(radians(t)), .27 * sin(radians(t)), .02) for t in range(60, 301, 24)]; b = [(.1 + .21 * cos(radians(t)), .21 * sin(radians(t)), .02) for t in range(285, 74, -30)]
                    cut(fillet(a + b, 2), .035, 'white', .014)
                with facade((0, -.05, 0)): ball((.07, .07, .07), 'coral', (.55 if f == 0 else -.55, .95, .03), n=4); slab(rr(1.1, .2, .08, 4), .025, 'orange', .012, at=(0, .5, 0))
    # lamp: free or taken
    for s, n, c in ((-1, 'free', 'glow_green'), (1, 'busy', 'glow_coral')):
        with T((s * .7, y0 + .08, H + .13)):
            cyl(.13, .06, 'navy', .02, 14)
            with child('mv_stall_' + n, (0, 0, .05)): ball((.11, .11, .12), c, (0, 0, .1), n=5)
    # giant paper roll on top
    with T((-.38, y0 + .08, H + .46), (0, 90, 0)):
        lathe([(.12, 0), (.36, 0, .05), (.36, .76, .05), (.12, .76, .02), (.12, 0)], 'white', 32, 3); cyl(.13, .74, 'sand', .01, 16, at=(0, 0, .01))
    for s in (-1, 1): tube([(s * .5, y0 + .08, H + .1), (s * .5, y0 + .08, H + .46)], .06, 'coral', n=8, res=1); ball(.09, 'coral', (s * .46, y0 + .08, H + .46), n=4)
    leaf([(0, y0 - .3, H + .46), (0, y0 - .31, H + .2), (0, y0 - .2, H - .1), (0, y0 - .28, H - .32)], .36, 'white', .012, 0, 5, shape=lambda t: 1, side=(1, 0, 0))
    # the throne
    with T((0, .37, .05)):
        lathe([(0, 0), (.26, 0, .05), (.2, .18, .08), (.36, .37, .06), (0, .37)], 'white', 28, 3, sc=(1, 1.1)); slab(circle(.41, 28), .08, 'coral', .035, at=(0, -.03, .35))
        box(.74, .24, .5, 'white', .1, .06, at=(0, .3, .46)); box(.8, .28, .09, 'aqua', .1, .035, at=(0, .3, .94)); ball((.07, .07, .05), 'yellow', (0, .3, 1.04), n=4)


def sofa():
    """4 x 2 cells, two people. Roots at (+-.72, 0, .57)."""
    for x in (-1.5, 1.5):
        for y in (-.5, .62): ball((.13, .13, .1), 'wood_dark', (x, y, .09), n=4)
    sup((3.3, 1.2, .3), 'green_dark', 5, 3.4, 11, at=(0, .14, .2))
    sup((3.1, .34, 1.0), 'green', 5, 3, 9, at=(0, .7, .62))
    for s in (-1, 1): pad((1.44, 1.2, .26), 'green', .24, .35, at=(s * .72, -.04, .325))
    for s in (-1, 1):
        with T((s * .72, .6, .88), (-10, 0, 0)):
            with facade(): pad((1.46, .98, .36), 'green', .32, .4)
        sup((.46, 1.4, .86), 'green', 3.4, 2.5, 9, at=(s * 1.6, .08, .5))
        with facade((s * 1.6, -.6, .56)): puff(circle(.15, 18), .05, 'yellow', 3)
    with T((-1.18, .3, .78), (-16, 14, -14)):
        with facade(): pad((.56, .56, .22), 'yellow', .16, .6); puff(heart(.24), .06, 'coral', at=(0, 0, .1))
    with T((0, .34, .76), (-18, -8, 6)):
        with facade(): pad((.52, .52, .22), 'coral', .16, .6); puff(star(.14, .075), .05, 'cream', at=(0, 0, .1))
    # knitted throw over one arm
    P = [(-.34, .28), (-.3, .62), (-.2, .92), (0, .985), (.2, .92), (.3, .62), (.33, .3)]
    for i, c in enumerate(('cream', 'coral', 'yellow', 'coral', 'cream')):
        y = -.32 + i * .17; leaf([(1.6 + a, y, b) for a, b in P], .088, c, .03, 0, 4, shape=lambda t: 1, side=(0, 1, 0))


def coffee_corner():
    """Cocoa counter, 2 x 1 cells, with a mug as a signboard."""
    box(1.78, .66, .82, 'wood', .12, .05, at=(0, .03, .02)); box(1.88, .76, .11, 'cream', .14, .045, at=(0, .02, .83))
    with facade((0, -.3, .42)):
        for s in (-1, 1): slab(rr(.76, .58, .12, 5), .05, 'sand', .022, at=(s * .42, 0, 0)); ball((.05, .05, .05), 'coral', (s * .11, .08, .07), n=4)
    top = .94
    # the giant mug
    with T((-.42, .06, top)):
        lathe([(0, 0), (.32, 0, .06), (.4, .35, .2), (.41, .8, .05), (.35, .8, .03), (.33, .68), (0, .68)], 'red', 36, 4); ring(.405, .035, 'cream', 34, 7, at=(0, 0, .16))
        tube([(-.36, 0, .62), (-.62, 0, .62), (-.64, 0, .3), (-.36, 0, .2)], .07, 'red', n=10, res=5)
        cyl(.35, .04, 'wood_dark', .01, 28, at=(0, 0, .67))
        for x, y, a in ((-.12, -.08, 10), (.13, .02, 40), (-.02, .15, 70)): sup((.2, .2, .15), 'white', 4, 3, 4, at=(x, y, .75), rot=(8, 5, a))
        with facade((0, -.39, .46)): eyes(.26, .075, (0, .03, 0), 'pink', mouth=.14)
    # cocoa kettle and small mugs
    with T((.42, .12, top)):
        cyl(.27, .06, 'navy', .025, 24)
        lathe([(0, .06), (.23, .06, .04), (.27, .28, .15), (.18, .5, .08), (0, .54)], 'aqua', 28, 4); ball(.055, 'coral', (0, 0, .57), n=4)
        tube([(.22, 0, .22), (.36, 0, .3), (.42, 0, .44)], lambda q: .055 - .02 * q, 'aqua', n=8, res=4); tube([(-.15, 0, .48), (-.1, 0, .74), (.1, 0, .74), (.15, 0, .48)], .035, 'wood_dark', n=8, res=4)
    for x, y, c in ((.02, -.24, 'yellow'), (.3, -.26, 'lilac'), (.72, -.2, 'green')):
        with T((x, y, top)): lathe([(0, 0), (.08, 0, .02), (.09, .16, .015), (.07, .16, .01), (.065, .13), (0, .13)], c, 16, 2); tube([(.08, 0, .13), (.14, 0, .1), (.08, 0, .04)], .018, c, n=6, res=3)


def blackboard():
    """4 x 1 cells. Chalk drawings only."""
    for s in (-1, 1):
        box(.14, .2, 2.5, 'wood', .06, .04, at=(s * 1.68, .05, .06)); box(.2, .74, .12, 'wood_dark', .08, .045, at=(s * 1.68, .03, 0)); ball(.12, 'yellow', (s * 1.68, .05, 2.6), n=4)
    with T((0, .03, 1.55), (-4, 0, 0)):
        with facade((0, .05, 0)):
            slab(rr(3.3, 1.72, .12, 5), .09, 'green_dark', .02, .02, seg=2); sweep(rr(3.32, 1.74, .16, 5), rr(.17, .2, .065, 4), 'wood', at=(0, 0, .05))
            C = lambda pts, c='white', r=.024, **k: tube([(x, y, .095) for x, y in pts], r, c, n=6, res=3, **k)
            circ = lambda x, y, r, a0=0, a1=360, n=14: [(x + r * cos(radians(a0 + (a1 - a0) * i / n)), y + r * sin(radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]
            # person with a balloon head -> pin -> happy person
            C(circ(-1.12, .2, .37)); C([(-1.12, -.17), (-1.12, -.5)]); C([(-1.4, -.3), (-1.12, -.24), (-.84, -.3)]); C([(-1.32, -.72), (-1.12, -.5), (-.92, -.72)])
            for x in (-.13, .13): ball((.035, .05, .02), 'white', (-1.12 + x, .26, .095), n=3)
            C([(-1.24, .06), (-1.12, .0), (-1.0, .06)])
            C([(-.62, 0), (-.12, 0)], 'yellow', .03, smooth=False); C([(-.28, .15), (-.12, 0), (-.28, -.15)], 'yellow', .03, smooth=False)
            C([(p.x + .42, p.y + .28) for p in heart(.5)] + [(heart(.5)[0].x + .42, heart(.5)[0].y + .28)], 'pink', .03, smooth=False)
            C(circ(.42, -.42, .15), 'yellow', .026)
            for a in range(0, 360, 60): C([(.42 + .2 * cos(radians(a)), -.42 + .2 * sin(radians(a))), (.42 + .28 * cos(radians(a)), -.42 + .28 * sin(radians(a)))], 'yellow', .024, smooth=False)
            C(circ(1.15, .26, .23)); C([(1.15, .03), (1.15, -.42)]); C([(.86, .14), (1.15, -.1), (1.44, .14)]); C([(.97, -.7), (1.15, -.42), (1.33, -.7)])
            for x in (-.08, .08): ball((.03, .04, .02), 'white', (1.15 + x, .3, .095), n=3)
            C([(1.03, .2), (1.15, .13), (1.27, .2)])
            box(2.6, .1, .22, 'wood', .04, .03, at=(0, -.95, 0), rot=(0, 0, 0))
            for x, c in ((-.7, 'white'), (-.45, 'pink'), (.2, 'yellow')): tube([(x, -.88, .16), (x + .18, -.88, .16)], .032, c, n=8, res=1)
            sup((.34, .13, .16), 'blue', 3.4, 3, 5, at=(.8, -.85, .14))


def school_desk():
    """2 x 2 cells. The pupil sits on the stool at (0, 0, .02) and looks to the back, where the desk stands."""
    with T((0, -.62, 0)):            # stool
        for i in range(4): a = pi / 4 + i * pi / 2; tube([(cos(a) * .32, sin(a) * .32, .04), (cos(a) * .24, sin(a) * .24, .3)], .05, 'wood', n=8, res=1)
        cyl(.4, .1, 'wood', .04, 26, at=(0, 0, .25)); lathe([(0, .3), (.38, .3, .05), (.39, .4, .06), (.2, .435, .05), (0, .44)], 'yellow', 26, 3)
    with T((0, .52, 0)):
        for s in (-1, 1):
            tube([(s * .72, -.25, .06), (s * .72, .25, .06)], .06, 'coral', n=8, res=1); tube([(s * .72, 0, .06), (s * .72, 0, .6)], .065, 'coral', n=10, res=1)
        box(1.62, .72, .2, 'sand', .1, .05, at=(0, 0, .56))
        with T((0, 0, .75), (4, 0, 0)): box(1.78, .84, .1, 'wood', .14, .045)
        # open book, apple, jar with pencils
        with T((-.12, -.08, .86), (4, 0, 0)):
            for s in (-1, 1): slab(rr(.38, .46, .04, 3), .05, 'white', .02, at=(s * .19, 0, .02), rot=(0, s * -7, 0)); slab(rr(.42, .5, .05, 3), .025, 'blue', .01, at=(s * .2, 0, .0), rot=(0, s * -7, 0))
            with T((-.2, 0, .085), (0, 7, 0)): puff(heart(.17), .02, 'coral', 3)
            with T((.2, 0, .085), (0, -7, 0)): puff(star(.1, .055), .02, 'yellow', 3)
        with T((.6, .12, .86)):
            lathe([(0, 0), (.12, 0, .03), (.13, .24, .02), (.1, .24, .02), (.09, .05), (0, .05)], 'aqua', 20, 2)
            for x, y, c, l in ((-.03, -.02, 'red', 12), (.04, .02, 'yellow', -10), (0, .05, 'purple', 3)):
                with T((x, y, .1), (6, l, 0)): cyl(.032, .3, c, .008, 8, seg=1); lathe([(.032, .3), (.012, .37), (0, .38)], 'cream', 8, 1)
        ball((.13, .13, .12), 'red', (-.66, .12, .96), n=5); tube([(-.66, .12, 1.05), (-.64, .12, 1.14)], .014, 'wood_dark', n=5, res=1); leaf([(-.65, .12, 1.1), (-.56, .12, 1.17), (-.5, .12, 1.13)], .045, 'green', .01)


def closed_sign():
    """Sits on a door frame (y = 0 is its top) while the machine inside is broken; the same from both sides."""
    for s in (-1, 1): tube([(s * .55, 0, -.06), (s * .55, 0, .3)], .06, 'grey', n=8, res=1)
    with facade((0, .17, .42)):
        o = rr(1.75, .44, .14, 5); slab(o, .34, 'white', .05, .05)
    for f in (0, 180):
        with T(rot=(0, 0, f)):
            with facade((0, -.17, .42)):
                for i in (-3, -2, -1, 1, 2, 3):
                    x = i * .235; slab(fillet([(x - .13, -.17, .02), (x - .01, -.17, .02), (x + .13, .17, .02), (x + .01, .17, .02)], 2), .025, 'orange', .01, 0, seg=1, cap=0)
                cyl(.42, .1, 'white', .035, 36, at=(0, .06, 0)); cyl(.36, .14, 'red', .035, 34, at=(0, .06, 0)); slab(rr(.46, .15, .06, 4), .05, 'white', .02, at=(0, .06, .135))


def fx_star():
    """comic spark, one unit wide"""
    cut(star(.5, .22, 4), .16, 'glow_yellow', .06, .06, at=(0, 0, -.08))


MACHINES = [scanner, fork_machine, color_washer, giant_dryer, robot_bench, idea_machine, toilet_stall, sofa, coffee_corner, blackboard, school_desk, closed_sign, fx_star]
QUALITIES = dict(scanner=.72, fork_machine=.7, color_washer=.72, giant_dryer=.72, robot_bench=.68, idea_machine=.7, toilet_stall=.62, sofa=.62, coffee_corner=.6, blackboard=.7, school_desk=.6, closed_sign=.6, fx_star=.7)
