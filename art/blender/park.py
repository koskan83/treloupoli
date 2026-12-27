"""The fun park -> public/models/park.glb: rides here, stalls and scenery in park_small.py.

blender -b --factory-startup --python art/blender/park.py -- build [--only a,b] [--out x.glb]
blender -b --factory-startup --python art/blender/park.py -- join a.glb,b.glb           (parts built side by side -> park.glb)
blender -b --factory-startup --python art/blender/park.py -- sheet <out.png> names [w] [h] [samples] [--glb x.glb] [--az 26] [--elev 28]
Children named mv_* are placed by src/park/core/motion.ts (rides) or src/park/render/park-rides.ts (the rest). Blender: Z up, front = -Y.
Material names: var_a and var_b change colour per copy, glow_bulb is a warm light bulb. y = 0 is the path; models start a little under it.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import props
from machines import *
from machines import eyes, cut

props.PAL.update(var_a='FF7F6B', var_b='FFD9B8', water='5AA9E6')
props.GLOW.update(glow_bulb='yellow', glow_pink='pink')
TAU = 2 * pi


class Q:
    """coarser or finer modelling for a part"""
    def __init__(s, q): s.q = q
    def __enter__(s): s.o = QL[0]; QL[0] = s.q
    def __exit__(s, *a): QL[0] = s.o


def pol(r, a, z=0): return Vector((r * cos(a), r * sin(a), z))


def blob(r, m, at, n=8):
    """small light ball: 80 triangles instead of 300"""
    h = sqrt(.5) * r; loft([[Vector((q * cos(TAU * i / n), q * sin(TAU * i / n), z)) for i in range(n)] for q, z in ((.001, -r), (h * .92, -h), (r, 0), (h * .92, h), (.001, r))], m, at=at)


def base(w, d, m, rim='cream', r=.9):
    """ground slab of a ride: top at 0, with a soft kerb"""
    slab(rr(w - .16, d - .16, r, 7), .2, m, .03, .03, seg=1, at=(0, 0, -.19), cap=.3)
    sweep(rr(w - .42, d - .42, r - .12, 7), [(-.12, -.04), (.12, -.04), (.11, .05), (.05, .085), (-.05, .085), (-.11, .05)], rim)


def fence(w, d, gates, post='white', ball_='yellow', rail='aqua', h=.72, step=1.75, inset=.42):
    """low fence; gates = [(x, colour, arch?)] openings in the front"""
    x1, y1 = w / 2 - inset, d / 2 - inset; r = .75
    def run(a, b):
        a, b = Vector(a), Vector(b); L = (b - a).length; n = max(1, round(L / step))
        for z, q in ((h * .82, .055), (h * .42, .045)): tube([(*a, z), (*((a + b) / 2), z), (*b, z)], q, rail, n=7, res=1)
        for i in range(n + 1): p = a.lerp(b, i / n); post_(p)
    def post_(p):
        lathe([(0, 0), (.1, 0, .02), (.075, h * .9, .02), (0, h * .92)], post, 10, 2, at=(p.x, p.y, 0)); blob(.12, ball_, (p.x, p.y, h + .03))
    run((-x1, -y1 + r), (-x1, y1 - r)); run((x1, -y1 + r), (x1, y1 - r)); run((-x1 + r, y1), (x1 - r, y1))
    for sx in (-1, 1):
        for sy in (-1, 1):
            for z, q in ((h * .82, .055), (h * .42, .045)): tube([(sx * (x1 - r + r * sin(a)), sy * (y1 - r + r * cos(a)), z) for a in [pi / 2 * k / 4 for k in range(5)]], q, rail, n=7, res=1)
    xs = [-x1 + r]
    for g, *_ in sorted(gates): xs += [g - .78, g + .78]
    xs.append(x1 - r)
    for a, b in zip(xs[::2], xs[1::2]):
        if b - a > .3: run((a, -y1), (b, -y1))
    for g, col, arch_ in gates:
        for s in (-1, 1): lathe([(0, 0), (.17, 0, .03), (.12, .2, .05), (.12, (2.5 if arch_ else 1.15), .03), (0, (2.5 if arch_ else 1.15))], col, 12, 2, at=(g + s * .8, -y1, 0))
        if arch_:
            with facade((g, -y1, 2.42)):
                sweep([Vector((.8 * cos(pi * i / 12), .62 * sin(pi * i / 12))) for i in range(13)], rr(.2, .24, .08, 3), col, closed=False)
                for i in (1, 2.5, 4, 5.5): a = pi * (i + .0) / 6.5; blob(.085, 'glow_bulb', (.8 * cos(a), .62 * sin(a), .13))
                slab(star(.3), .1, 'yellow', .04, at=(0, .78, -.05))
        else:
            for s in (-1, 1): ball(.18, 'yellow', (g + s * .8, -y1, 1.22), n=5)
        slab(rr(1.36, .58, .12, 3), .06, col, .02, .01, at=(g, -d / 2 + .37, .05), cap=0)   # mat over the kerb


def star(r, k=.52, n=5, f=.12): return fillet([(q * sin(TAU * i / (2 * n)), q * cos(TAU * i / (2 * n)), r * f) for i in range(2 * n) for q in [r if i % 2 == 0 else r * k]], 2)


def canopy(prof, n, cols, th=.07, sub=3, lobes=.2, a0=0):
    """striped tent; prof = (r, z) from the top out to the rim, lobes = height of the scallops"""
    for i in range(n):
        A = [a0 + TAU * (i + k / sub) / n for k in range(sub + 1)]
        loft([[pol(r, a, z) for a in A] + [pol(r, a, z - th) for a in reversed(A)] for r, z in prof], cols[i % len(cols)])
        if lobes:
            r, z = prof[-1]; a = a0 + TAU * (i + .5) / n
            with T((0, 0, 0), (0, 0, math.degrees(a))): ball((.07, pi * r / n * 1.0, lobes), cols[i % len(cols)], (r - .02, 0, z - .06), n=5)


def bulbs(R, z, n, r=.09, a0=0):
    for i in range(n): blob(r, 'glow_bulb', pol(R, a0 + TAU * i / n, z))


# ---------------------------------------------------------------- carousel
def beast_common(body, legs, saddle='blue', trim='yellow', w=.86, l=1.55, h=.8, zc=.0):
    sup((w, l, h), body, 2.3, 2.2, 8, at=(0, .05, zc))
    for x in (-.27, .27):
        for y, k in ((-.46, -14), (.52, 14)):
            tube([(x, y, -.2), (x, y + k * .008, -.42), (x, y + k * .014, -.56)], lambda t: .125 - .02 * t, legs, n=8, res=2)
    pad((.72, .66, .16), saddle, .28, at=(0, .12, .375)); ring(.3, .035, trim, 18, 6, at=(0, .12, .45), sc=.8)
    with T((0, .42, .52), (-24, 0, 0)): sup((.62, .16, .36), saddle, 3, 2.6, 5)
    # pole: barley-sugar stripes
    for i, (a, b) in enumerate(((-.95, 1.2), (1.2, 3.55))): cyl(.055, b - a, 'yellow', .01, 9, at=(0, -.62, a))
    blob(.1, 'white', (0, -.62, 1.62))


def head(at, r, m, e=.12, w=.36, cheeks='pink', mouth=.22, tilt=-8):
    with T(at, (tilt, 0, 0)):
        ball(r, m, n=7)
        with facade((0, -r[1] * .82, .06)): eyes(w, e, (0, .02, .02), cheeks, mouth=mouth)


def unicorn():
    beast_common('white', 'lilac', 'purple')
    tube([(0, -.4, .1), (0, -.72, .45), (0, -.86, .8)], lambda t: .3 - .06 * t, 'white', n=12, res=3)
    head((0, -.98, .98), (.34, .4, .36), 'white', .105, .34)
    ball((.24, .16, .17), 'pink', (0, -1.34, .84), n=5)
    lathe([(0, 0), (.095, 0), (.075, .16, .02), (.045, .34, .02), (0, .52)], 'yellow', 9, 2, at=(0, -1.1, 1.27), rot=(18, 0, 0))
    for s in (-1, 1): sup((.14, .1, .26), 'white', 2, 2, 4, at=(s * .22, -.88, 1.32), rot=(0, s * 14, 0))
    for i, (y, z) in enumerate(((-.86, 1.36), (-.68, 1.2), (-.56, .98), (-.46, .74), (-.36, .52))): ball((.15, .2, .17), RAINBOW[i], (0, y, z), n=4)
    for i, (y, z) in enumerate(((.82, .22), (.98, .02), (1.02, -.2))): ball((.14, .17, .17), RAINBOW[i + 1], (0, y, z), n=4)


def duck():
    beast_common('yellow', 'orange', 'coral', 'white', .98, 1.6, .9)
    sup((.5, .6, .4), 'yellow', 2, 2, 5, at=(0, .86, .22), rot=(38, 0, 0))
    ball((.32, .3, .34), 'yellow', (0, -.62, .42), n=5); head((0, -.78, .92), (.44, .42, .42), 'yellow', .12, .42, mouth=None)
    ball((.24, .22, .075), 'orange', (0, -1.2, .84), n=5); ball((.2, .18, .06), 'orange', (0, -1.16, .76), n=4)
    for s in (-1, 1): sup((.16, .8, .46), 'cream', 2, 2, 5, at=(s * .5, .12, .1), rot=(10, 0, 0))
    for i in (-1, 0, 1): ball((.06, .06, .14), 'yellow', (i * .07, -.7, 1.36), n=3)


def pig():
    beast_common('pink', 'coral', 'teal', 'yellow', .98, 1.55, .9)
    head((0, -.88, .5), (.46, .42, .44), 'pink', .11, .42, 'coral', None, 0)
    with facade((0, -1.24, .44)): slab(circle(.18, 20, sx=1.25), .12, 'coral', .05, at=(0, -.02, 0)); [ball((.04, .06, .03), 'red', (s * .08, -.02, .115), n=3) for s in (-1, 1)]
    for s in (-1, 1): sup((.24, .12, .3), 'coral', 2, 2, 4, at=(s * .3, -.82, .92), rot=(-20, s * 24, 0))
    tube([(0, .8, .15), (.1, .92, .25), (0, 1.0, .32), (-.08, .92, .4), (0, .88, .46)], .045, 'coral', n=7, res=4)


def frog():
    beast_common('green', 'green_dark', 'yellow', 'coral', 1.02, 1.5, .84)
    ball((.56, .5, .4), 'green', (0, -.82, .4), n=7)
    for s in (-1, 1):
        ball(.21, 'green', (s * .3, -.88, .8), n=5)
        with facade((s * .3, -1.05, .82)): ball((.125, .14, .05), 'white', n=5); ball((.075, .095, .05), 'navy', (0, 0, .035), n=5); ball((.03, .03, .02), 'white', (.03, .04, .08), n=3); 
        ball((.15, .3, .13), 'green_dark', (s * .5, .62, -.2), n=4)
    with facade((0, -1.27, .4)): smile(.62, .2, 'navy', .035, (0, .08, -.03)); [ball((.1, .06, .03), 'pink', (s * .38, .1, -.1), n=4) for s in (-1, 1)]
    ball((.36, .3, .26), 'mint', (0, -.7, -.05), n=5)


def snail():
    sup((.8, 2.0, .46), 'peach', 2.4, 2.2, 7, at=(0, .0, -.22))
    pad((.72, .62, .3), 'aqua', .28, at=(0, .08, .28))
    # shell behind the rider
    with T((0, .72, .48), (0, 0, 0)):
        sup((.72, 1.12, 1.16), 'coral', 2.2, 2, 7)
        for s in (-1, 1):
            with T((s * .3, 0, 0), (0, 90 * s, 0)):
                P = [((.46 - .062 * k * .55) * cos(k * .62), (.46 - .062 * k * .55) * sin(k * .62), .06 + .008 * k) for k in range(13)]; tube(P, .055, 'cream', n=6, res=1)
    tube([(0, -.5, -.1), (0, -.86, .2), (0, -.96, .6)], .25, 'peach', n=10, res=3); head((0, -1.0, .74), (.33, .32, .32), 'peach', .0001, .2, None, .22)
    for s in (-1, 1):
        tube([(s * .14, -1.0, .95), (s * .2, -1.04, 1.2)], .045, 'peach', n=6, res=1); ball(.15, 'white', (s * .21, -1.06, 1.3), n=5)
        with facade((s * .21, -1.2, 1.3)): ball((.07, .085, .03), 'navy', n=4); ball((.026, .026, .015), 'white', (.02, .03, .03), n=3)
        with facade((s * .2, -1.3, .68)): ball((.07, .045, .02), 'pink', n=3)
    cyl(.055, 4.5, 'yellow', .01, 9, at=(0, -.55, -.95)); blob(.1, 'white', (0, -.55, 1.62))


def lion():
    beast_common('orange', 'orange', 'green', 'yellow', .9, 1.55, .84)
    with facade((0, -.72, .72)):
        for i in range(11): a = TAU * i / 11; ball((.2, .2, .17), 'wood' if i % 2 else 'coral', (.42 * cos(a), .42 * sin(a), 0), n=4)
    head((0, -.88, .74), (.42, .36, .4), 'yellow', .11, .38, 'pink', None, 0)
    with facade((0, -1.24, .66)): ball((.17, .11, .07), 'white', (0, -.04, 0), n=4); ball((.07, .05, .05), 'wood_dark', (0, .06, .05), n=4); smile(.2, .06, 'navy', .02, (0, -.05, .07))
    tube([(0, .78, .1), (.05, 1.0, .3), (0, 1.08, .6)], .05, 'orange', n=7, res=3); blob(.13, 'coral', (0, 1.08, .68))


def carousel():
    """Six sorts of funny animals under a striped tent."""
    base(10, 10, 'pink'); fence(10, 10, [(-2, 'teal', True), (2, 'orange', False)], ball_='coral', rail='white')
    with child('mv_car_deck', (0, 0, 0)):
        lathe([(0, .04), (4.22, .04), (4.3, .22, .05), (4.22, .42, .05), (0, .42)], 'cream', 60, 3)
        ring(4.24, .07, 'coral', fine(44), 6, at=(0, 0, .24))
        for r, m in ((3.6, 'peach'), (2.45, 'peach')): sweep(circle(r, 60), [(-.17, .41), (.17, .41), (.15, .435), (-.15, .435)], m)
        # middle: a drum with mirrors and friendly suns
        lathe([(0, .4), (1.25, .4), (1.2, .62, .06), (.82, .8, .08), (.78, 3.3, .1), (1.3, 4.1, .1), (1.3, 4.4), (0, 4.4)], 'yellow', 28, 4)
        for i in range(6):
            with T((0, 0, 0), (0, 0, i * 60)):
                with facade((0, -.79, 2.0)): slab(rr(.56, 1.7, .26, 5), .06, 'sky' if i % 2 else 'white', .025); 
                if i % 2 == 0:
                    with facade((0, -.85, 2.15)): slab(circle(.24, 18), .06, 'glow_yellow', .03); eyes(.17, .05, (0, .02, .06), 'coral', mouth=.12)
                blob(.12, 'coral', (.62, -.62, 3.35))
        U = .4; P = [(r, z + U) for r, z in ((.12, 6.0), (.7, 5.62), (1.7, 5.08), (2.9, 4.6), (4.0, 4.3), (4.55, 4.2))]
        canopy(P, 16, ('coral', 'cream'), .07, 2, .22)
        lathe([(0, 3.86 + U), (4.4, 3.98 + U), (4.4, 4.06 + U), (0, 4.02 + U)], 'peach', 32, 1, )
        bulbs(4.62, 4.24 + U, 16, .1, TAU / 32)
        ring(.3, .12, 'yellow', 18, 8, at=(0, 0, 5.98 + U)); ball(.34, 'yellow', (0, 0, 6.28 + U), n=6)
        with facade((0, .06, 6.95 + U)): slab(star(.48), .14, 'glow_yellow', .06)
    for i, f in enumerate((unicorn, duck, pig, frog, snail, lion)):
        a = TAU * i / 6
        with T(pol(3.4, a, .92), (0, 0, math.degrees(a) + 180)):
            with child('mv_car_' + f.__name__), Q(.34): f()


# ---------------------------------------------------------------- ferris wheel
def ferris_wheel():
    """A laughing sun is the hub; eight baskets with little umbrellas."""
    H, R = 7.5, 4.4
    base(12, 6, 'mint'); fence(12, 6, [(-3, 'teal', True), (3, 'orange', False)], ball_='yellow', rail='white')
    for s in (-1, 1):
        for x in (-1, 1):
            tube([(x * 3.3, s * 1.78, .1), (x * 1.65, s * 1.6, H / 2), (0, s * 1.42, H)], .2, 'white', n=12, res=1)
            box(1.0, .85, .42, 'coral', .22, .08, at=(x * 3.3, s * 1.78, 0))
            for k in (.25, .5, .75): p = Vector((x * 3.3, s * 1.78, .1)).lerp(Vector((0, s * 1.42, H)), k); ball((.27, .27, .13), 'coral' if k != .5 else 'yellow', p, n=4)
        with T((0, 0, H), (0, 0, 0 if s < 0 else 180)):
            with facade((0, -1.38, 0)):
                for i in range(12):
                    a = TAU * i / 12
                    with T((1.02 * cos(a), 1.02 * sin(a), .02), (0, 0, math.degrees(a))): sup((.52, .3, .2), 'orange', 2.2, 2, 4)
                lathe([(0, -.1), (.86, -.1), (.92, .08, .1), (.8, .3, .12), (0, .34)], 'glow_yellow', 36, 4)
                eyes(.52, .16, (0, .08, .32), 'coral', mouth=.36)
    # boarding steps
    for y, z in ((-1.55, .3), (-2.0, .15)): box(3.4 if z > .2 else 3.8, .55, z, 'wood' if z > .2 else 'sand', .1, .04, at=(0, y, 0))
    with child('mv_wheel_rim', (0, 0, H)):
        with T((0, 0, H)):
            for s in (-1, 1):
                with facade((0, s * 1.0, 0)):
                    for i in range(8):          # rainbow rim, one colour per basket
                        A = [TAU * (i + k / 6) / 8 for k in range(7)]
                        sweep([Vector((R * cos(a), R * sin(a))) for a in A], rr(.24, .2, .08, 3), RAINBOW[i % 6] if i < 6 else ('teal', 'pink')[i - 6], closed=False)
                        a = TAU * (i + .5) / 8; blob(.12, 'glow_bulb', (R * cos(a), R * sin(a), -s * .13))
                    ring(2.75, .07, 'white', 40, 6)
                for i in range(8):
                    a = TAU * i / 8 - pi / 2; c, z = cos(a), sin(a)
                    tube([(.3 * c, s * 1.0, .3 * z), (R * c, s * 1.0, R * z)], .075, 'white', n=7, res=1)
                    b = a + TAU / 16; blob(.1, 'glow_bulb', (2.75 * cos(b), s * 1.08, 2.75 * sin(b)))
            for i in range(8): a = TAU * i / 8 - pi / 2; tube([(R * cos(a), -1.08, R * sin(a)), (R * cos(a), 1.08, R * sin(a))], .1, 'yellow', n=8, res=1)
            tube([(0, -1.3, 0), (0, 1.3, 0)], .34, 'coral', n=14, res=1)
    with T((0, 0, H - R)):
        with child('mv_wheel_gondola'), Q(.3):
            Z = -2.6
            # tub: walls with a thick rim, lower at the front
            o = rr(2.46, 1.5, .5, 7); N = 0
            slab(o, .14, 'var_a', .05, .06, at=(0, 0, Z - .14)); w = [(0, Z - .06), (.07, Z + .3), (.09, Z + .58), (.03, Z + .66), (-.05, Z + .64), (-.07, Z + .5), (-.09, Z)]
            sweep(o, w, 'var_a'); sweep(o, [(-.09, Z + .58), (.12, Z + .58), (.13, Z + .68), (.06, Z + .74), (-.06, Z + .74), (-.11, Z + .68)], 'var_b')
            pad((2.16, .62, .22), 'cream', .24, at=(0, .22, Z + .32))
            with T((0, .56, Z + .78), (-6, 0, 0)): sup((2.2, .2, .72), 'cream', 4, 3, 7)
            with facade((0, -.82, Z + .3)): puff(heart(.42), .09, 'white')
            for s in (-1, 1):
                tube([(s * 1.16, .3, Z + .6), (s * 1.16, .22, -1.2), (s * .95, .1, -.42)], .06, 'white', n=8, res=3)
            canopy([(.05, .02), (.7, -.12), (1.32, -.46)], 8, ('var_a', 'var_b'), .06, 2, .13)
            ball(.17, 'yellow', (0, 0, .02), n=5)


# ---------------------------------------------------------------- teacups
def teacups():
    """Four cups dance round a teapot that enjoys it."""
    base(10, 10, 'lilac'); fence(10, 10, [(-2, 'teal', True), (2, 'orange', False)], ball_='pink', rail='white')
    with child('mv_cup_plate', (0, 0, 0)):
        lathe([(0, .02), (4.2, .02), (4.38, .2, .06), (4.25, .34, .05), (0, .34)], 'mint', 60, 3)
        ring(4.3, .075, 'white', fine(44), 6, at=(0, 0, .2)); bulbs(4.36, .3, 16, .085)
        for i in range(8):          # petals painted on the plate
            with T((0, 0, .335), (0, 0, i * 45)): slab([Vector((2.75 + 1.2 * cos(q), .62 * sin(q))) for q in [TAU * k / 18 for k in range(18)]], .02, 'pink' if i % 2 else 'cream', .008, 0, cap=0)
        with T((0, 0, .3)):
            lathe([(0, 0), (.72, 0, .05), (.72, .12, .04), (.94, .5, .2), (.95, .95, .3), (.62, 1.42, .2), (.5, 1.5), (0, 1.5)], 'coral', 36, 5)
            sweep(circle(.94, 36), [(-.1, .55), (.03, .52), (.05, .68), (.02, .84), (-.1, .8)], 'white')
            lathe([(0, 1.44), (.62, 1.44, .04), (.6, 1.56, .05), (.3, 1.78, .15), (0, 1.84)], 'white', 28, 3); ball(.17, 'yellow', (0, 0, 1.96), n=5)
            tube([(.75, 0, .45), (1.15, 0, .7), (1.2, 0, 1.15), (1.5, 0, 1.42)], lambda t: .24 - .1 * t, 'coral', n=12, res=4); ring(.15, .045, 'white', 14, 6, at=(1.55, 0, 1.45), rot=(0, 42, 0))
            tube([(-.8, 0, 1.15), (-1.25, 0, 1.3), (-1.5, 0, .95), (-1.3, 0, .55), (-.85, 0, .4)], .1, 'white', n=9, res=4)
            for s in (0, 180):
                with T((0, 0, 0), (0, 0, s)):
                    with facade((0, -.9, 1.0)): eyes(.42, .14, (0, .02, .03), mouth=.28)
            for i, (x, z, r) in enumerate(((1.62, 1.85, .17), (1.78, 2.15, .22), (1.6, 2.5, .27))): ball(r, 'white', (x, .1 * i, z), n=5)
    with T(pol(2.75, pi / 4)):
        with child('mv_cup_cup'), Q(.5):
            lathe([(0, .33), (.9, .33), (1.42, .47, .06), (1.5, .55, .03), (1.36, .55), (.8, .46), (0, .46)], 'white', 40, 3)
            lathe([(0, .44), (.72, .44, .04), (.8, .5, .04), (1.14, .82, .25), (1.27, 1.24, .1), (1.3, 1.4, .04), (1.22, 1.44, .03), (1.16, 1.36), (1.1, 1.05)], 'var_a', 40, 4)
            lathe([(0, .62), (.5, .62), (.52, 1.0), (.62, 1.06, .04), (1.12, 1.06)], 'var_b', 32, 2)
            ring(1.27, .055, 'white', 40, 6, at=(0, 0, 1.42))
            lathe([(.94, .52), (1.08, .74), (1.02, .72), (.9, .55)], 'white', 40, 1)
            tube([(1.18, 0, 1.22), (1.5, 0, 1.3), (1.62, 0, 1.02), (1.42, 0, .76), (1.06, 0, .78)], .1, 'var_a', n=9, res=4)
            cyl(.08, .8, 'grey_light', .02, 10, at=(0, 0, .5)); lathe([(0, 1.26), (.3, 1.26, .04), (.34, 1.31, .04), (.28, 1.38, .03), (0, 1.4)], 'yellow', 18, 3)
            for i in range(9):
                a = TAU * (i + .5) / 9
                with T(pol(1.2, a, 1.02), (0, 0, math.degrees(a) + 90)):
                    with facade((0, .0, 0)):
                        with T((0, 0, 0), (-14, 0, 0)): ball((.13, .13, .045), 'white', n=4) if i % 2 else puff(heart(.3), .05, 'white')


# ---------------------------------------------------------------- pirate ship
def hull_ring(x, top, L=4.95):
    """cross-section of the hull at x: points from the port rail down to the keel and up to starboard, z relative to the hub"""
    t = min(1, abs(x) / L); w = 1.36 * (1 - t ** 3.2) ** .5 + .05; rail = -4.32 + 1.0 * t ** 2.6; keel = -5.95 + 1.35 * t ** 3
    out = []
    for i in range(13):
        a = -pi / 2 + pi * i / 12; s = sin(a); c = max(0, cos(a)) ** .62
        out.append(Vector((x, w * (abs(s) ** .72) * (1 if s > 0 else -1), rail + (keel - rail) * c)))
    return out


def ship_part(lo, hi, m, grow=0., n=19, L=4.95):
    """band of the hull skin between two heights (0 = keel, 1 = rail) as a closed shell"""
    R = []
    for i in range(n):
        x = -L + 2 * L * i / (n - 1); o = hull_ring(x, 0)
        R.append(o)
    return R


def pirate_ship():
    """A dragon ship that swings over painted waves."""
    H = 7.0; L = 4.95
    base(14, 6, 'aqua'); fence(14, 6, [(-2, 'teal', True), (2, 'orange', False)], ball_='coral', rail='white')
    for s in (-1, 1):
        for x in (-1, 1):
            tube([(x * 3.5, s * 1.86, .1), (x * 1.75, s * 1.8, H / 2), (0, s * 1.72, H)], .21, 'wood', n=12, res=1)
            box(1.05, .8, .4, 'wood_dark', .22, .08, at=(x * 3.5, s * 1.86, 0))
            for k in (.3, .62): p = Vector((x * 3.5, s * 1.86, .1)).lerp(Vector((0, s * 1.72, H)), k); ring(.24, .06, 'yellow', 14, 6, at=p, rot=(0, -x * 26.6, 0))
        tube([(-1.75, s * 1.8, H / 2), (0, s * 1.8, H / 2), (1.75, s * 1.8, H / 2)], .13, 'wood_dark', n=9, res=1) if s > 0 else None
        with T((0, 0, H), (0, 0, 0 if s < 0 else 180)):
            with facade((0, -1.7, 0)): lathe([(0, 0), (.6, 0), (.62, .2, .08), (0, .24)], 'coral', 24, 3); slab(star(.46), .12, 'glow_yellow', .05, at=(0, 0, .22))
        # waves
        for k in range(9):
            with T((-5.2 + k * 1.3, s * 1.42 if s > 0 else s * 1.42, 0), (0, 0, 0)):
                with facade((0, .1, 0)): slab([Vector((.72 * cos(a), .1 + (.62 + .14 * (k % 2)) * sin(a))) for a in [pi * q / 10 for q in range(11)]], .2, 'blue' if k % 2 else 'sky', .05, .05, cap=0, at=(0, -.12, 0))
    # boarding platform with steps
    box(3.1, .85, .13, 'wood', .1, .04, at=(0, -2.12, 1.62))
    for x in (-1.35, 0, 1.35):
        for y in (-2.42, -1.84): tube([(x, y, 0), (x, y, 1.62)], .1, 'sand', n=9, res=1)
    for s in (-1, 1):
        for i in range(4): box(.4, .8, .11, 'wood' if i % 2 else 'sand', .08, .035, at=(s * (1.76 + i * .36), -2.12, 1.62 - .36 * (i + 1)))
        for y in (-2.46, -1.78): tube([(s * 1.55, y, 1.6), (s * 2.95, y, .1)], .06, 'wood_dark', n=7, res=1)
    with child('mv_ship_hull', (0, 0, H)):
        with T((0, 0, H)):
            X = [-L + 2 * L * i / 20 for i in range(21)]
            def shell(f0, f1, m, out=0.):          # strip of the skin with thickness
                R = []
                for x in X:
                    o = hull_ring(x, 0); n = len(o); c = Vector((x, 0, -4.6))
                    pick = [o[i] for i in range(n) if f0 <= abs(i - 6) / 6 <= f1]
                    R.append(pick)
                return R
            # outer skin closed by the deck
            R = [hull_ring(x, 0) for x in X]
            loft([[Vector((v.x, v.y, v.z)) for v in r] + [Vector((r[-1].x, r[-1].y * .86, r[-1].z)), Vector((r[-1].x, r[-1].y * .82, max(-4.95, r[6].z + .12))), Vector((r[0].x, r[0].y * .82, max(-4.95, r[6].z + .12))), Vector((r[0].x, r[0].y * .86, r[0].z))] for r in R], 'wood_dark')
            for s in (-1, 1):
                j = 12 if s > 0 else 0
                tube([(r[j].x, r[j].y, r[j].z + .03) for r in R], .1, 'yellow', n=8, res=1)
                k = 11 if s > 0 else 1
                tube([(r[k].x, r[k].y * 1.02, r[k].z) for r in R[1:-1]], .1, 'coral', n=8, res=1)
                k = 9 if s > 0 else 3
                tube([(r[k].x, r[k].y * 1.02, r[k].z) for r in R[2:-2]], .07, 'wood', n=6, res=1)
                for i in range(5):
                    x = -2.8 + i * 1.4; r = hull_ring(x, 0)[10 if s > 0 else 2]
                    with T((x, r.y, r.z + .08), (0, 0, 0 if s < 0 else 180)):
                        with facade((0, -.02, 0)): ring(.19, .06, 'yellow', 16, 6); ball((.17, .17, .05), 'sky', n=4)
            slab(rr(8.4, 2.05, .8, 6), .06, 'sand', .01, 0, at=(0, 0, -5.0), cap=0)
            for s in (-1, 1):
                for k in range(4):
                    x = s * (.95 + k * 1.02 + .08); m = ('coral', 'teal', 'orange', 'purple')[k]; w = 2.2 if k < 3 else 1.9
                    pad((.56, w, .2), m, .2, at=(x, 0, -4.62))
                    with T((x + s * .34, 0, -4.28), (0, s * 8, 0)): sup((.17, w, .7), m, 4, 3, 6)
            for s in (-1, 1):       # hangers
                for x in (-1, 1): tube([(x * .12, s * 1.38, 0), (x * 1.3, s * 1.4, -2.3), (x * 2.35, s * 1.32, -4.2)], .1, 'white', n=8, res=2)
            tube([(0, -1.55, 0), (0, 1.55, 0)], .26, 'yellow', n=12, res=1)
            # dragon at the bow, tail at the stern
            tube([(4.4, 0, -4.2), (5.0, 0, -3.7), (5.25, 0, -3.0), (5.35, 0, -2.45)], lambda t: .5 - .14 * t, 'green', n=14, res=3)
            with T((5.5, 0, -2.2), (0, 0, 90)):
                ball((.5, .55, .46), 'green', n=7); ball((.4, .36, .27), 'green', (0, -.52, -.12), n=6)
                for s in (-1, 1):
                    blob(.045, 'green_dark', (s * .14, -.86, -.02)); lathe([(0, 0), (.09, 0), (.05, .2, .03), (0, .3)], 'cream', 8, 2, at=(s * .26, .14, .36), rot=(-20, s * 12, 0))
                with facade((0, -.4, .2)): eyes(.5, .15, (0, .04, .02), None)
                with facade((0, -.84, -.16)): smile(.44, .12, 'navy', .03, (0, 0, -.02)); 
            for i, (x, z) in enumerate(((4.95, -2.0), (4.78, -2.5), (4.62, -3.0), (4.4, -3.45))): sup((.32, .12, .34), 'coral', 2, 2, 4, at=(x, 0, z), rot=(0, -30, 0))
            tube([(-4.4, 0, -4.2), (-5.05, 0, -3.8), (-5.5, 0, -3.1), (-5.35, 0, -2.4), (-5.6, 0, -1.9)], lambda t: .42 - .3 * t, 'green', n=12, res=3)
            with T((-5.66, 0, -1.72), (90, 0, 90)): puff(heart(.62), .12, 'coral'); 
            with T((-5.66, 0, -1.72), (90, 0, -90)): puff(heart(.62), .12, 'coral')


# ---------------------------------------------------------------- bumper cars
def bumper_cars():
    """Eight cars with big eyes in a ring with string lights."""
    base(14, 10, 'navy', 'grey_light'); fence(14, 10, [(-2, 'teal', True), (2, 'orange', False)], ball_='yellow', rail='aqua')
    cy = .25
    slab(rr(12.1, 7.9, .7, 6), .05, 'grey', .015, 0, at=(0, cy, 0), cap=0)
    for i in range(9):
        for j in range(6):
            if (i + j) % 2 == 0: slab(rr(1.24, 1.2, .16, 3), .02, 'grey_light', .006, 0, seg=1, cap=0, at=(-5.2 + i * 1.3, cy - 3.2 + j * 1.28, .045))
    # soft wall in two colours, open at the gates
    P = fillet([(6.15, -4.05, .8), (6.15, 4.05, .8), (-6.15, 4.05, .8), (-6.15, -4.05, .8)], 5); sec = [(-.16, 0), (.16, 0), (.2, .12), (.18, .34), (.08, .44), (-.08, .44), (-.18, .34), (-.2, .12)]
    def wall(a, b, m): sweep([Vector((x, y + cy)) for x, y in (a, b)], sec, m, closed=False)
    edges = [((-6.15 + .7 + i * 1.33, 4.05), (-6.15 + .7 + (i + 1) * 1.33, 4.05)) for i in range(8)] + [((x, -3.35 + i * 1.34), (x, -3.35 + (i + 1) * 1.34)) for x in (-6.15, 6.15) for i in range(5)]
    for i, (a, b) in enumerate(edges): wall(a, b, 'coral' if i % 2 else 'cream')
    for a, b in ((-5.45, -4.2), (-4.2, -2.95), (-1.05, 0), (0, 1.05), (2.95, 4.2), (4.2, 5.45)): wall((a, -4.05), (b, -4.05), 'coral' if int(a * 10) % 4 else 'cream')
    for x in (-1, 1):
        for y in (-1, 1): sweep([Vector((x * (6.15 - .7 + .7 * sin(q)), cy + y * (4.05 - .7 + .7 * cos(q)))) for q in [pi / 2 * k / 5 for k in range(6)]], sec, 'yellow', closed=False)
    # posts and string lights
    C = [(-6.45, -4.45), (6.45, -4.45), (6.45, 4.62), (-6.45, 4.62)]
    for x, y in C: lathe([(0, 0), (.24, 0, .04), (.13, .4, .08), (.12, 4.1, .02), (0, 4.1)], 'teal', 12, 3, at=(x, y, 0)); ball(.26, 'yellow', (x, y, 4.2), n=5)
    for a, b in zip(C, C[1:] + C[:1]):
        a, b = Vector((*a, 4.05)), Vector((*b, 4.05)); f = lambda t: a.lerp(b, t) - Vector((0, 0, .75 * 4 * t * (1 - t)))
        tube([f(k / 10) for k in range(11)], .03, 'navy', n=5, res=1)
        for k in range(1, 10): blob(.13, ('glow_bulb', 'glow_coral', 'glow_bulb', 'glow_aqua')[k % 4], f(k / 10) - Vector((0, 0, .12)))
    # crash star at the back
    with facade((0, 4.62, 3.1)):
        slab(star(1.75, .66, 9, .08), .22, 'purple', .08, .08, cap=0); slab(star(1.4, .66, 9, .08), .1, 'yellow', .05, 0, at=(0, 0, .2), cap=0); eyes(.72, .22, (0, .14, .3), 'coral', mouth=.55)
        with T((0, 0, 0), (0, 180, 0)): slab(star(1.4, .66, 9, .08), .1, 'yellow', .05, 0, at=(0, 0, 0), cap=0); eyes(.72, .22, (0, .14, .1), 'coral', mouth=.55)
    for s in (-1, 1): tube([(s * .9, 4.72, 0), (s * .8, 4.72, 2.2)], .13, 'teal', n=10, res=1)
    with child('mv_bump_car'), Q(.42):
        sweep(rr(1.44, 1.84, .5, 7), [(-.2, .08), (.05, .08), (.14, .16), (.16, .27), (.12, .38), (.02, .43), (-.2, .43)], 'grey_dark')
        slab(rr(1.5, 1.9, .5, 7), .2, 'var_a', .05, .04, at=(0, 0, .12), cap=0)
        # tub: front hood, sides, back
        o = rr(1.36, 1.76, .5, 7); sweep(o, [(-.16, .3), (.06, .3), (.07, .55), (.02, .74), (-.06, .78), (-.14, .74), (-.17, .6)], 'var_a')
        ball((.62, .52, .5), 'var_a', (0, -.5, .5), n=7)
        with facade((0, -.99, .62)): eyes(.5, .15, (0, .1, -.06), 'pink', mouth=None)
        with facade((0, -1.02, .34)): smile(.42, .1, 'white', .03, (0, .1, .02))
        pad((.96, .56, .24), 'cream', .22, at=(0, .2, .62)); 
        with T((0, .58, 1.0), (-10, 0, 0)): sup((1.0, .24, .86), 'cream', 4, 3, 6)
        with T((0, -.42, 1.06), (-52, 0, 0)): ring(.19, .04, 'navy', 16, 6)
        tube([(0, -.52, .9), (0, -.42, 1.05)], .035, 'navy', n=6, res=1)
        tube([(0, .8, .6), (0, .86, 1.4), (0, .9, 2.45)], .035, 'grey_light', n=6, res=1); blob(.12, 'glow_bulb', (0, .9, 2.52))
        with facade((0, .95, .5)): pass


RIDES = [carousel, ferris_wheel, teacups, pirate_ship, bumper_cars]
QUAL = dict(carousel=.42, ferris_wheel=.4, teacups=.5, pirate_ship=.42, bumper_cars=.4)


def sheet(out, names, w=1800, h=900, spp=24, path=None, az=26, elev=28):
    """things in a row on the lawn, parts where they rest; one picture per call"""
    bpy.ops.wm.read_factory_settings(use_empty=True); P = props.load(path or OUT_PARK); bpy.context.view_layer.update()
    PATTERN = {'mv_car_': lambda n: None}
    s = bpy.context.scene; x = 0; row = []
    for n, o in P.items():
        if n not in names:
            for k in props.kids(o): k.hide_render = True
    def inst(src, m, parent):
        c = bpy.data.objects.new(src.name + '_i', src.data); s.collection.objects.link(c); c.matrix_world = m; row.append(c); return c
    for n in names:
        o = P[n]; a, b = props.bounds(props.kids(o)); o.location.x = x - a.x; bpy.context.view_layer.update(); O = o.matrix_world.copy(); x += b.x - a.x + 1.2
        K = {c.name.split('.')[0]: c for c in o.children}; Z = Matrix.Rotation(-pi / 2, 4, 'Z')
        if n == 'carousel':
            A = ['unicorn', 'duck', 'pig', 'frog', 'snail', 'lion']
            for i in range(12):
                q = TAU * i / 12 - pi / 2; r = 2.45 if i % 2 else 3.6      # game angle: x = sin, z = cos -> blender y = -z
                M = O @ Matrix.Translation((r * cos(q), r * sin(q), .92)) @ Matrix.Rotation(q + pi, 4, 'Z'); inst(K['mv_car_' + A[i % 6]], M, o)
            for a_ in A: K['mv_car_' + a_].hide_render = True
        if n == 'ferris_wheel':
            g = K['mv_wheel_gondola']; g.hide_render = True
            for i in range(8): q = TAU * i / 8 - pi / 2; inst(g, O @ Matrix.Translation((4.4 * cos(q), 0, 7.5 + 4.4 * sin(q))), o)
        if n == 'teacups':
            g = K['mv_cup_cup']; g.hide_render = True
            for i in range(4): q = TAU * (i + .5) / 4; inst(g, O @ Matrix.Translation((2.75 * cos(q), 2.75 * sin(q), 0)) @ Matrix.Rotation(q * 2.2, 4, 'Z'), o)
        if n == 'coaster':
            for i, k in enumerate(('mv_train_lead', 'mv_train_car', 'mv_train_car')): inst(K[k], O @ Matrix.Translation((2.3 - 2.3 * i, 1, .75)) @ Matrix.Rotation(pi / 2, 4, 'Z'), o)
            for k in ('mv_train_lead', 'mv_train_car'): K[k].hide_render = True
        if n == 'bumper_cars':
            g = K['mv_bump_car']; g.hide_render = True
            for i in range(8): r_ = i >> 2; inst(g, O @ Matrix.Translation(((i % 4 - 1.5) * 2.75, (-1 if r_ else 1) * 2.45 + .25, 0)) @ Matrix.Rotation(pi if r_ else 0, 4, 'Z'), o)
    fl = props.flat('floor', '7dc279'); props.plane([(-90, -90, -.14), (90, -90, -.14), (90, 90, -.14), (-90, 90, -.14)], fl); bpy.context.view_layer.update()
    wd = bpy.data.worlds.new('w'); s.world = wd; wd.use_nodes = True; bg = next(q for q in wd.node_tree.nodes if q.type == 'BACKGROUND'); bg.inputs[0].default_value = (.80, .86, 1, 1); bg.inputs[1].default_value = .62
    l = bpy.data.lights.new('s', 'SUN'); l.energy = 2.35; l.angle = .22; l.color = (1, .95, .87); lo = bpy.data.objects.new('s', l); lo.rotation_euler = (radians(44), radians(-8), radians(-38)); s.collection.objects.link(lo)
    c = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', c); s.collection.objects.link(co); s.camera = co; c.type = 'ORTHO'; c.clip_end = 500
    q = Euler((radians(90 - elev), 0, radians(az))).to_quaternion(); R, U, B = q @ Vector((1, 0, 0)), q @ Vector((0, 1, 0)), q @ Vector((0, 0, 1))
    pts = [o.matrix_world @ v.co for o in bpy.data.objects if o.type == 'MESH' and not o.hide_render and o.name[0] != 'g' for v in o.data.vertices]
    u = [p.dot(R) for p in pts]; v = [p.dot(U) for p in pts]; ctr = R * (min(u) + max(u)) / 2 + U * (min(v) + max(v)) / 2; span = max(max(u) - min(u), (max(v) - min(v)) * w / h) * 1.05
    c.ortho_scale = span if w >= h else span * h / w; co.location = ctr + B * 100; co.rotation_mode = 'QUATERNION'; co.rotation_quaternion = q
    s.render.engine = 'CYCLES'
    cp = bpy.context.preferences.addons['cycles'].preferences
    try:
        cp.compute_device_type = 'OPTIX'; cp.get_devices()
        for d in cp.devices: d.use = d.type == 'OPTIX'
        s.cycles.device = 'GPU'
    except Exception as e: print('CPU', e)
    s.cycles.samples = spp; s.cycles.use_denoising = True; s.cycles.max_bounces = 5; s.render.threads_mode = 'FIXED'; s.render.threads = 6
    s.render.resolution_x = w; s.render.resolution_y = h; s.view_settings.view_transform = 'Standard'; s.render.filepath = os.path.abspath(out); bpy.ops.render.render(write_still=True)


def join_files(files):
    bpy.ops.wm.read_factory_settings(use_empty=True); mats = {}
    for f in files: bpy.ops.import_scene.gltf(filepath=f)
    for o in bpy.data.objects:
        if o.type != 'MESH': continue
        for s in o.material_slots:
            n = s.material.name.split('.')[0]; s.material = mats.setdefault(n, s.material)
        for a in o.data.color_attributes: o.data.color_attributes.active_color = a
    for n, m in mats.items(): m.name = n
    bpy.ops.export_scene.gltf(filepath=OUT_PARK, export_format='GLB', export_yup=True, export_texcoords=False, export_normals=True, export_animations=False, export_skins=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_apply=False)
    print('JOINED', [o.name for o in bpy.data.objects if not o.parent], sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == 'MESH' for p in o.data.polygons), 'tris', os.path.getsize(OUT_PARK) / 1e6, 'MB')


OUT_PARK = os.path.join(props.ROOT, 'public', 'models', 'park.glb')
if __name__ == '__main__':
    A = sys.argv[sys.argv.index('--') + 1:]
    def opt(k, d):
        if k in A: i = A.index(k); v = A[i + 1]; del A[i:i + 2]; return v
        return d
    if A[0] == 'build':
        try: import park_small as ps; props.PROPS[:] = RIDES + ps.SMALL; QUAL.update(ps.QUAL)
        except ImportError: props.PROPS[:] = RIDES
        import park_coaster as pc; props.PROPS[:] += pc.COASTER; QUAL.update(pc.QUAL)
        props.QUALITY.update(QUAL); props.OUT = OUT_PARK
        props.build(set(A[A.index('--only') + 1].split(',')) if '--only' in A else None)
    elif A[0] == 'join': join_files(A[1].split(','))
    elif A[0] == 'sheet':
        g = opt('--glb', None); az = float(opt('--az', 26)); el = float(opt('--elev', 28)); sheet(A[1], A[2].split(','), *(int(x) for x in A[3:6]), path=g, az=az, elev=el)
