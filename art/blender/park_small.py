"""Stalls, scenery, gate and litter of the fun park; built into park.glb by park.py. Customers stand in front of x = -1."""
from park import *
from park import base, blob, star, pol, canopy, bulbs, eyes, cut, Q, TAU


def shop_base(w, d, m='cream'):
    slab(rr(w - .2, d - .2, .55, 6), .2, m, .04, .03, seg=2, at=(0, 0, -.18), cap=.3)
    slab(rr(1.3, .5, .12, 3), .05, 'teal', .02, .01, at=(-1 if w < 6 else 0, -d / 2 + .42, .015), cap=0)


def hatch(at, w=1.25, h=.95, frame='white', shelf='wood'):
    """serving window with a counter, in the frame of a front wall"""
    with T(at):
        with facade():
            sweep(rr(w, h, .2, 5), rr(.16, .2, .06, 3), frame, at=(0, 0, .04)); slab(rr(w - .06, h - .06, .18, 5), .05, 'navy', .01, at=(0, 0, -.02), cap=0)
        box(w + .35, .56, .13, shelf, .12, .045, at=(0, -.24, -h / 2 - .13))
        for s in (-1, 1): ball((.07, .16, .14), shelf, (s * (w / 2 - .08), -.16, -h / 2 - .18), n=4)


def awning(x0, x1, y, z, cols, depth=.75, drop=.34, n=6):
    """striped, rounded cloth roof over a window"""
    w = (x1 - x0) / n
    for i in range(n):
        x = x0 + i * w; R = []
        for k in range(5):
            t = k / 4; yy = y - depth * t; zz = z - drop * (t * .35 + t * t * .65)
            R.append([Vector((x, yy, zz)), Vector((x + w, yy, zz)), Vector((x + w, yy, zz - .07)), Vector((x, yy, zz - .07))])
        loft(R, cols[i % 2]); ball((w / 2, .06, .15), cols[i % 2], (x + w / 2, y - depth + .02, z - drop - .05), n=4)


# ---------------------------------------------------------------- stalls
def kernel(r, at, seed):
    """one popped corn: a bunch of balls"""
    random.seed(seed); x, y, z = at; blob(r, 'cream', at)
    for i in range(3): a = i * 2.1 + seed; blob(r * .62, 'white' if i else 'yellow', (x + r * .7 * cos(a), y + r * .7 * sin(a), z + r * .45))


def popcorn():
    """A striped popcorn box as big as a house, laughing."""
    shop_base(4, 4)
    n = 24; H = 2.5
    def o(t): return rr(2.7 + .62 * t, 2.3 + .5 * t, .28, 4)
    with T((0, .25, 0)):
        for f in range(4):                     # four walls of upright stripes
            wide = f % 2 == 0; W0, W1, D0, D1 = (2.7, 3.35, 2.3, 2.85) if wide else (2.3, 2.85, 2.7, 3.35); k = 7 if wide else 5
            with T((0, 0, 0), (0, 0, 90 * f)):
                for i in range(k):
                    a, b = -.5 + i / k, -.5 + (i + 1) / k; R = []
                    for t in (0, .5, 1):
                        W = W0 + (W1 - W0) * t; D = -(D0 + (D1 - D0) * t) / 2; z = .02 + H * t
                        R.append([Vector((a * W, D, z)), Vector((b * W, D, z)), Vector((b * W, D + .3, z)), Vector((a * W, D + .3, z))])
                    c = 'red' if i % 2 == 0 else 'white'; loft(R, c)
                    with facade(((a + b) / 2 * W1, -D1 / 2 - .015, H)): lathe([(0, 0), (W1 / k / 2, 0, .02), (W1 / k / 2, .16, .06), (0, .16)], c, 14, 2, at=(0, 0, -.13))
        slab(rr(3.0, 2.5, .2, 4), .2, 'cream', .02, at=(0, 0, H - .25), cap=0)
        for i in range(4): x, y = [(1, 1), (-1, 1), (-1, -1), (1, -1)][i]; tube([(x * 1.32, y * 1.12, .05), (x * 1.65, y * 1.4, H)], .1, 'red' , n=8, res=1)
        with T((0, -1.15, 0), (6.3, 0, 0)):
            hatch((-.75, -.08, 1.42), 1.2, .9)
            with facade((.78, -.06, 1.42)): slab(circle(.62, 26), .1, 'yellow', .05, at=(0, 0, -.02)); eyes(.36, .115, (0, .06, .09), 'coral', mouth=.3)
        with child('mv_pop_heap', (0, 0, H - .1)):
            pts = [(1.25, 0, 0), (.95, 0, .28), (.5, 0, .62), (0, 0, .85)]; random.seed(4)
            ball((1.5, 1.22, .75), 'cream', (0, 0, H - .1), n=6)
            for r, m, z, q in ((1.32, 11, .1, .36), (.92, 8, .45, .38), (.42, 4, .72, .38)):
                for i in range(m): a = TAU * i / m + r; kernel(q, (r * cos(a), r * .8 * sin(a), H + z), i + m)
            kernel(.4, (0, 0, H + 1.0), 3)
    for i, (x, y) in enumerate(((1.45, -1.55), (1.2, -1.75), (-1.75, -1.3))): kernel(.12, (x, y, .1), i)


def scoop(r, m, at):
    ball((r, r, r * .92), m, at, n=8)
    for i in range(9): a = TAU * i / 9; ball(r * .24, m, (at[0] + r * .88 * cos(a), at[1] + r * .88 * sin(a), at[2] - r * .42), n=3)


def ice_cream():
    """A giant cone with three scoops; the pink one smiles."""
    shop_base(4, 4)
    with T((0, .3, 0)):
        lathe([(0, 0), (1.42, 0, .1), (1.42, 1.9, .06), (0, 1.9)], 'mint', 36, 3); lathe([(1.3, 0), (1.5, 0, .05), (1.5, .3, .06), (1.3, .3)], 'aqua', 36, 2)
        with T((-.52, -1.22, 1.22), (0, 0, -22)): hatch((0, -.12, 0), 1.2, .9, 'white', 'pink')
        with T((.86, -1.08, 1.0), (0, 0, 40)):
            with facade(): puff(heart(.62), .14, 'coral')
        canopy([(.5, 2.42), (1.2, 2.2), (1.86, 1.96)], 14, ('pink', 'white'), .07, 2, .16)
        with child('mv_ice_cone', (0, 0, 2.2)):
            lathe([(0, 2.1), (.34, 2.1, .05), (.86, 3.5, .06), (.9, 3.62, .05), (.7, 3.7), (0, 3.7)], 'wood', 28, 3)
            for i in range(3): z = 2.45 + i * .38; ring(.47 + .14 * i, .04, 'sand', 26, 5, at=(0, 0, z))
            for i in range(9): a = TAU * i / 9; tube([pol(.4, a, 2.2), pol(.92, a + .5, 3.55)], .032, 'sand', n=5, res=1)
            scoop(.86, 'cream', (0, 0, 3.95)); scoop(.76, 'pink', (0, 0, 4.85)); scoop(.58, 'mint', (0, .02, 5.62))
            with facade((0, -.72, 4.86)): eyes(.42, .14, (0, .04, .02), 'coral', mouth=.32)
            ball(.17, 'red', (0, 0, 6.28), n=5); tube([(0, 0, 6.4), (.06, 0, 6.6), (.18, 0, 6.72)], .028, 'green_dark', n=5, res=2)
            random.seed(2)
            for i in range(10): a = random.random() * TAU; ball((.05, .05, .11), RAINBOW[i % 6], (.72 * cos(a), .72 * sin(a), 4.4 + .1 * (i % 3)), n=3)
            tube([(.4, .2, 5.3), (.85, .45, 6.5)], .12, 'wood', n=8, res=1)


def lemonade():
    """A lemon with a hatch, and a glass with a spinning slice."""
    shop_base(4, 4)
    with T((-.45, .3, 0)):
        lathe([(0, 0), (.95, 0, .06), (1.0, .28, .08), (0, .28)], 'green', 28, 2)
        with T((0, 0, 1.5)):
            ball((1.42, 1.3, 1.32), 'yellow', n=11)
            for s in (-1, 1): sup((.62, .56, .56), 'yellow', 2, 2, 5, at=(s * 1.42, 0, .02)); blob(.13, 'orange', (s * 1.72, 0, .02))
        tube([(0, 0, 2.7), (.04, 0, 3.0)], .08, 'wood_dark', n=7, res=1)
        for a, l in ((15, 1.15), (160, 1.0), (265, .75)):
            q = radians(a); leaf([(0, 0, 2.92), (l * .5 * cos(q), l * .5 * sin(q), 3.2), (l * cos(q), l * sin(q), 2.98)], .32, 'green', .05, .2, 5)
        hatch((-.5, -1.27, 1.42), 1.1, .85, 'white', 'green')
        with T((.72, -1.06, 1.62), (4, 0, 30)):
            with facade(): eyes(.34, .125, (0, .02, .02), 'orange', mouth=.28)
    with T((1.25, -.45, 0)):
        lathe([(0, .02), (.44, .02, .05), (.6, 1.6), (0, 1.6)], 'yellow', 24, 2); lathe([(.0, 1.6), (.59, 1.6), (.62, 1.72, .02), (0, 1.72)], 'white', 24, 2)
        lathe([(.6, 1.55), (.63, 1.55), (.7, 1.98, .02), (.67, 1.98)], 'glass', 24, 2); ring(.69, .035, 'white', 24, 6, at=(0, 0, 1.98))
        tube([(.12, .1, .5), (.3, .2, 2.3), (.34, .22, 2.7), (.62, .3, 2.95)], .075, 'coral', n=8, res=3)
        for i, (x, y) in enumerate(((-.2, -.2), (.2, -.25), (-.1, .25))): box(.3, .3, .28, 'sky', .06, .05, at=(x, y, 1.6 + .04 * i), rot=(12, 8 * i, 30 * i))
        with T((-.1, .3, 2.75), (0, 0, 20)):
            with child('mv_lem_press'):
                with facade((0, .08, 0)):
                    lathe([(0, 0), (.72, 0, .05), (.72, .16, .05), (0, .16)], 'yellow', 32, 2); lathe([(0, -.02), (.62, -.02, .02), (.62, .18, .02), (0, .18)], 'cream', 30, 2)
                    for s in (0, 1):
                        with T((0, 0, .17 if not s else -.01), (0, 180 * s, 0)):
                            for i in range(8): a = TAU * (i + .5) / 8; puff([Vector((.33 * cos(a), .33 * sin(a))) + Vector((x * cos(a) - y * sin(a), x * sin(a) + y * cos(a))) for x, y in fillet([(-.24, 0, .04), (.23, -.17, .06), (.23, .17, .06)], 3)], .05, 'yellow', 2, c=(.36 * cos(a), .36 * sin(a)))
    tube([(1.13, -.16, 1.4), (1.15, -.15, 2.2)], .05, 'white', n=6, res=1)


def balloon(m, r, at, foot=(0, 0, 1.55), shape=None):
    x, y, z = at
    if shape == 'heart':
        with facade((x, y - .02, z)): puff(heart(r * 2.1), .3, m)
        with T((x, y, z), (90, 0, 180)): puff(heart(r * 2.1), .3, m)
    elif shape == 'star':
        with facade((x, y, z)): puff(star(r * 1.25, .6), .28, m)
        with T((x, y, z), (90, 0, 180)): puff(star(r * 1.25, .6), .28, m)
    else: sup((r * 2, r * 2, r * 2.35), m, 2, 2, 7, at=at); lathe([(0, 0), (.09, 0), (.02, .1), (0, .1)], m, 7, 2, at=(x, y, z - r * 1.17 - .07))
    p = Vector(at) - Vector((0, 0, r * 1.15)); f = Vector(foot); tube([f, f.lerp(p, .5) + Vector((x * .08, y * .08, 0)), p], .016, 'white', n=4, res=2, cap=False)


def balloons():
    """A little cart that almost flies away."""
    shop_base(4, 4)
    with T((-.1, .15, 0)):
        box(2.7, 1.5, 1.0, 'lilac', .3, .1, at=(0, 0, .35)); box(2.95, 1.75, .14, 'white', .32, .05, at=(0, 0, 1.33))
        for s in (-1, 1):
            for x in (-.8, .8):
                with facade((x, s * .8 - (.16 if s < 0 else -.02), .42)): lathe([(0, 0), (.42, 0, .04), (.42, .16, .04), (0, .16)], 'purple', 20, 2, at=(0, 0, -.02)); ball((.13, .13, .1), 'yellow', (0, 0, .15 if s < 0 else -.02), n=4)
        with facade((-.0, -.78, .92)): eyes(.5, .15, (0, .06, .04), 'coral', mouth=.36)
        tube([(1.35, 0, .9), (1.72, 0, 1.1), (1.78, 0, 1.12)], .07, 'white', n=7, res=2); tube([(1.78, -.55, 1.12), (1.78, .55, 1.12)], .08, 'coral', n=8, res=1)
        # balloon dog on the counter
        with T((-.85, -.2, 1.47), (0, 0, -25), 1.15):
            b = 'coral'
            tube([(-.22, 0, .36), (.22, 0, .36)], .115, b, n=9, res=1)
            for x in (-.26, .26):
                for y in (-.09, .09): tube([(x, y, .08), (x, y, .28)], .085, b, n=7, res=1)
            tube([(.3, 0, .42), (.36, 0, .62)], .08, b, n=7, res=1); tube([(.38, 0, .72), (.62, 0, .68)], .1, b, n=8, res=1); blob(.04, 'navy', (.74, 0, .69))
            for y in (-.1, .1): tube([(.36, y, .8), (.3, y * 1.4, .98)], .065, b, n=6, res=1)
            tube([(-.32, 0, .45), (-.42, 0, .72)], .05, b, n=6, res=1); ball(.08, b, (-.45, 0, .8), n=4)
        cyl(.13, .5, 'yellow', .03, 12, at=(.35, .1, 1.45)); ring(.14, .05, 'coral', 14, 6, at=(.35, .1, 1.9))
        with child('mv_ball_bunch', (.35, .1, 1.9)):
            f = (.35, .1, 1.95)
            B = [('red', .46, (-.75, -.1, 3.15)), ('yellow', .5, (.3, -.45, 3.3)), ('blue', .46, (1.35, -.05, 3.2)), ('green', .44, (.85, .55, 3.45)), ('orange', .44, (-.3, .6, 3.5)), ('purple', .48, (-.45, .05, 4.15)), ('aqua', .46, (1.05, .1, 4.2)), ('coral', .44, (.3, .5, 4.75))]
            for m, r, at in B: balloon(m, r, at, f)
            balloon('pink', .5, (.32, -.3, 4.25), f, 'heart'); balloon('glow_yellow', .42, (.35, 0, 5.5), f, 'star')
            for m, r, (x, y, z) in B[:3] + B[5:7]: ball((r * .16, .04, r * .22), 'white', (x - r * .42, y - r * .78, z + r * .5), n=3)


def toilets():
    """Three little doors under a giant roll of paper."""
    shop_base(6, 4, 'grey_light')
    box(5.3, 2.5, 2.55, 'aqua', .4, .12, at=(0, .4, 0)); box(5.6, 2.8, .26, 'white', .5, .1, at=(0, .4, 2.5))
    for i, (x, c) in enumerate(((-1.68, 'coral'), (0, 'yellow'), (1.68, 'purple'))):
        with facade((x, -.86, 1.12)):
            sweep(rr(1.24, 2.1, .38, 6)[:], rr(.18, .2, .06, 3), 'white', at=(0, 0, .02)); slab(rr(1.16, 2.02, .36, 6), .1, c, .04, cap=0)
            if i == 0: puff(heart(.46), .06, 'white', at=(0, .4, .1))
            elif i == 1: slab(star(.26), .07, 'white', .03, at=(0, .42, .09))
            else: puff(circle(.22, 20), .07, 'white', at=(0, .42, .09))
            blob(.08, 'white', (.42, -.12, .14))
        box(1.3, .4, .1, 'grey', .1, .03, at=(x, -1.0, 0))
    for s in (-1, 1):                          # potted bushes
        with T((s * 2.6, -1.35, 0)): lathe([(0, 0), (.22, 0, .03), (.3, .36, .04), (0, .36)], 'coral', 16, 2); ball(.34, 'green', (0, 0, .62), n=5)
    with child('mv_wc_paper', (0, .4, 2.75)):
        with T((0, .4, 3.62)):
            with facade((0, .95, 0)):
                lathe([(.3, 0), (.86, 0, .08), (.88, 1.9, .08), (.3, 1.9), (.3, 0)], 'white', 36, 3, step=.6)
                lathe([(.3, .02), (.34, .02), (.34, 1.93, .02), (.24, 1.93, .02), (.24, .02)], 'sand', 20, 2)
            for r in (.5, .68):
                with facade((0, -.96, 0)): ring(r, .018, 'grey_light', 28, 5)
            with facade((0, -.97, 0)):
                for s in (-1, 1): ball((.1, .125, .04), 'navy', (s * .46, .2, .0), n=5); ball((.035, .04, .02), 'white', (s * .46 + .03, .25, .035), n=3); ball((.1, .06, .02), 'pink', (s * .58, -.02, 0), n=3)
                smile(.5, .14, 'navy', .032, (0, -.4, .02))
            # loose end hanging over the edge
            R = []
            for k in range(10):
                t = k / 9; x = .86 + .05 * sin(t * 5); z = .1 - 1.45 * t
                R.append([Vector((x + .22 * t, -.93, z)), Vector((x + .22 * t, .9, z)), Vector((x + .05 + .22 * t, .9, z)), Vector((x + .05 + .22 * t, -.93, z))])
            loft(R, 'white')


# ---------------------------------------------------------------- scenery
def park_bench():
    for s in (-1, 1):
        tube([(s * 1.2, -.38, .02), (s * 1.2, -.34, .34), (s * 1.2, .3, .36)], .075, 'teal', n=8, res=3); tube([(s * 1.2, .36, .02), (s * 1.2, .34, .4), (s * 1.2, .46, 1.0)], .075, 'teal', n=8, res=3)
        blob(.12, 'yellow', (s * 1.2, .47, 1.05))
    for y in (-.28, .0, .28): box(2.75, .25, .1, 'wood', .06, .04, at=(0, y, .33))
    for z in (.58, .86):
        with T((0, .4 + (z - .5) * .2, z), (78, 0, 0)): box(2.75, .23, .09, 'wood', .06, .035, at=(0, 0, 0))


def park_bin():
    """A hungry frog; what it has eaten shows."""
    lathe([(0, 0), (.3, 0, .05), (.38, .5, .1), (.4, .78, .04), (.33, .82, .03), (.3, .7), (.28, .3), (0, .3)], 'green', 24, 3)
    ring(.365, .055, 'mint', 22, 7, at=(0, 0, .8))
    for s in (-1, 1): ball(.13, 'green', (s * .2, -.26, .92), n=5); 
    with facade((0, -.36, .93)):
        for s in (-1, 1): ball((.085, .095, .035), 'white', (s * .2, 0, 0), n=4); ball((.05, .065, .03), 'navy', (s * .2, 0, .03), n=4)
    with facade((0, -.375, .55)): smile(.4, .12, 'navy', .025, (0, .06, .0))
    with child('mv_bin_fill', (0, 0, .78)):
        ball((.29, .29, .16), 'grey_light', (0, 0, .7), n=5)
        box(.2, .24, .06, 'coral', .04, .02, at=(-.1, -.06, .82), rot=(18, 10, 30)); lathe([(0, 0), (.07, 0), (.1, .22, .01), (0, .22)], 'white', 10, 1, at=(.1, .08, .8), rot=(24, 20, 0)); blob(.09, 'yellow', (.06, -.14, .84)); box(.16, .2, .05, 'blue', .04, .02, at=(-.08, .14, .82), rot=(-16, 14, 60))


def park_lamp():
    lathe([(0, 0), (.24, 0, .04), (.2, .14, .05), (.09, .34, .08), (.065, 2.5, .02), (.12, 2.6, .03), (.12, 2.72), (0, 2.72)], 'teal', 14, 3); ring(.1, .04, 'yellow', 14, 6, at=(0, 0, .95))
    ball(.3, 'glow_bulb', (0, 0, 2.98), n=6)
    lathe([(0, 3.16), (.36, 3.14, .03), (.3, 3.24, .06), (.08, 3.42, .05), (.05, 3.5, .03), (0, 3.52)], 'coral', 18, 3); blob(.07, 'yellow', (0, 0, 3.55))
    for s in (-1, 1): tube([(s * .08, 0, 2.3), (s * .36, 0, 2.28), (s * .42, 0, 2.05)], .035, 'teal', n=6, res=3); ball((.17, .17, .1), ('pink', 'lilac')[s > 0], (s * .42, 0, 1.95), n=4); ball((.13, .13, .09), 'green', (s * .42, 0, 1.86), n=3)


def flower(m, r, at, eye='yellow', stem=.42):
    x, y, z = at; tube([(x, y, z - stem), (x, y, z)], .03, 'green_dark', n=4, res=1, cap=False)
    for i in range(5): a = TAU * i / 5; blob(r * .52, m, (x + r * .6 * cos(a), y + r * .6 * sin(a), z), 6)
    blob(r * .42, eye, (x, y, z + r * .26), 6)


def flower_bed():
    sweep(circle(.82, 30), rr(.2, .34, .08, 3), 'cream', at=(0, 0, .15)); lathe([(0, .0), (.76, .0), (.72, .3, .05), (0, .42)], 'wood_dark', 20, 2)
    for i in range(6): a = TAU * i / 6 + .3; ball((.27, .27, .18), "green", pol(.48, a, .36), n=3)
    for i in range(7): a = TAU * i / 7; flower(('pink', 'yellow', 'coral', 'lilac', 'white', 'orange', 'pink')[i], .19, pol(.55, a, .62 + .06 * (i % 2)), 'yellow' if i != 1 else 'orange')
    flower('red', .25, (0, 0, .92))


def park_tree():
    tube([(0, 0, -.1), (.04, 0, .7), (0, 0, 1.6)], lambda t: .26 - .09 * t, 'wood', n=10, res=3)
    for x, y, z, r in ((0, 0, 2.75, .92), (.6, -.2, 2.2, .62), (-.6, -.12, 2.3, .64), (.05, .55, 2.25, .62), (0, -.5, 2.15, .52), (.1, 0, 3.4, .6)): ball((r, r, r * .9), 'green', (x, y, z), n=5)
    for x, y, z in ((.55, -.72, 2.35), (-.5, -.68, 2.55), (.35, -.7, 3.05), (-.85, .3, 2.2), (.9, .2, 2.5), (-.3, .7, 2.9), (.3, .95, 2.3)): blob(.13, 'red', (x, y, z))


def fountain():
    """Water jumps from a happy whale."""
    lathe([(0, 0), (2.62, 0, .06), (2.7, .3, .06), (2.78, .5, .08), (2.72, .62, .06), (2.42, .62, .06), (2.36, .3), (0, .3)], 'cream', 44, 3)
    for i in range(12): a = TAU * i / 12; ball((.17, .17, .1), ('pink', 'aqua')[i % 2], pol(2.6, a, .6), n=4)
    with child('mv_fount_pool', (0, 0, .46)):
        lathe([(0, .3), (2.38, .3), (2.38, .46), (0, .46)], 'water', 32, 1)
        for i in range(5): a = TAU * i / 5; tube([pol(1.7 + .12 * (k % 2), a + k * .2, .465) for k in range(4)], .045, 'sky', n=5, res=2)
        for i in range(3): ball((.2, .2, .03), 'white', pol(1.2 + .3 * i, i * 2.3, .47), n=3)
    lathe([(0, .3), (.75, .3), (.55, .8, .2), (.4, 1.1, .1), (1.05, 1.4, .1), (1.12, 1.52, .04), (.98, 1.52, .04), (.8, 1.42), (0, 1.42)], 'white', 28, 3); lathe([(0, 1.36), (.95, 1.36), (.95, 1.46), (0, 1.46)], 'water', 24, 1)
    # the whale
    with T((0, 0, 2.05), (0, 0, 20)):
        sup((1.35, 1.6, 1.1), 'blue', 2.3, 2, 8); sup((1.1, 1.35, .7), 'white', 2.3, 2, 6, at=(0, -.12, -.24))
        for s in (-1, 1): sup((.55, .3, .12), 'blue', 2, 2, 4, at=(s * .78, .05, -.15), rot=(0, s * 28, s * 20))
        tube([(0, .6, .1), (0, .95, .4), (0, 1.0, .75)], lambda t: .3 - .14 * t, 'blue', n=8, res=3)
        for s in (-1, 1): sup((.6, .3, .13), 'blue', 2, 2, 4, at=(s * .24, 1.0, .85), rot=(-20, s * -24, s * 25))
        with facade((0, -.74, .16)): eyes(.78, .13, (0, .06, -.06), 'pink', mouth=.4)
    with child('mv_fount_top', (0, 0, 2.6)):
        lathe([(0, 2.55), (.1, 2.55), (.13, 3.0, .1), (.3, 3.3, .08), (.38, 3.28, .05), (.2, 3.42, .1), (0, 3.5)], 'sky', 12, 2)


def topiary():
    """An elephant clipped from a bush."""
    G = 'green'
    lathe([(0, 0), (.8, 0, .05), (.92, .4, .06), (.84, .46, .04), (0, .46)], 'coral', 28, 3); ring(.9, .06, 'cream', 28, 6, at=(0, 0, .4))
    for x in (-.27, .27):
        for y in (-.32, .36): tube([(x, y, .4), (x, y, .85)], .2, G, n=8, res=1)
    sup((1.05, 1.25, .95), G, 2.2, 2.1, 8, at=(0, .08, 1.3)); ball((.48, .46, .46), G, (0, -.68, 1.72), n=7)
    for s in (-1, 1): sup((.66, .18, .8), 'green_dark', 2.2, 2, 6, at=(s * .6, -.5, 1.78), rot=(0, 0, s * -28)); sup((.44, .12, .54), 'mint', 2.2, 2, 4, at=(s * .6, -.585, 1.78), rot=(0, 0, s * -28))
    tube([(0, -1.0, 1.62), (0, -1.28, 1.4), (0, -1.45, 1.62), (0, -1.42, 2.05)], lambda t: .19 - .07 * t, G, n=9, res=4)
    with facade((0, -1.08, 1.86)): eyes(.42, .1, (0, 0, -.03), 'pink')
    tube([(0, .68, 1.45), (0, .85, 1.35), (0, .88, 1.15)], .045, G, n=6, res=2)
    for i, (x, z, c) in enumerate(((-.35, 1.75, 'pink'), (.35, 1.7, 'yellow'), (0, 1.84, 'white'), (-.2, 1.8, 'coral'))): ball(.09, c, (x, .15 + .12 * i, z), n=3)
    flower('pink', .2, (0, -.62, 2.24), stem=.1); flower('red', .19, (0, -1.42, 2.16), stem=.1)


def flag_pole():
    lathe([(0, 0), (.3, 0, .05), (.26, .2, .06), (.09, .3, .05), (.06, 4.7), (0, 4.7)], 'white', 14, 2); ball(.15, 'yellow', (0, 0, 4.8), n=5)
    with child('mv_flag_cloth', (0, 0, 4.0)):
        N = 12
        def sheet_(x0, x1, z0, z1, m, th):
            R = []
            for k in range(N + 1):
                t = k / N; x = x0 + (x1 - x0) * t; u = (x - .06) / 1.7; y = .16 * sin(u * 6.2) * min(1, u * 2.5); s = 1 - .06 * u
                R.append([Vector((x, y - th, 4.0 + z0 * s)), Vector((x, y - th, 4.0 + z1 * s)), Vector((x, y + th, 4.0 + z1 * s)), Vector((x, y + th, 4.0 + z0 * s))])
            loft(R, m)
        sheet_(.06, 1.74, -.56, .54, 'yellow', .018); sheet_(.05, 1.75, .18, .56, 'coral', .032); sheet_(.05, 1.75, -.58, -.2, 'aqua', .032)
        for s in (0, 180):
            with T((.8, -.0, 3.98), (90, 0, s)): slab(star(.3), .1, 'white', .03, at=(0, 0, .0))


def park_gate():
    """Two candy towers and a laughing arch."""
    slab(rr(6.2, 1.7, .5, 6), .14, 'cream', .04, .03, seg=2, at=(0, 0, -.13), cap=.2)
    for s in (-1, 1):
        with T((s * 2.25, 0, 0)):
            for i in range(6): lathe([(0, 0), (.62 - .012 * i, 0, .03), (.61 - .012 * i, .62, .03), (0, .62)], 'coral' if i % 2 == 0 else 'white', 26, 2, at=(0, 0, .02 + .62 * i))
            lathe([(0, 3.7), (.78, 3.7, .05), (.78, 3.95, .06), (0, 3.95)], 'yellow', 26, 2)
            canopy([(.05, 5.35), (.35, 4.8), (.7, 4.25), (.98, 3.92)], 10, ('teal', 'aqua'), .07, 2, .13); ball(.18, 'glow_bulb', (0, 0, 5.45), n=5)
            for f in (0, 180):
                with T((0, 0, 0), (0, 0, f)):
                    with facade((0, -.56, 2.2)): puff(heart(.6), .14, 'pink')
    with facade((0, 0, 3.0)):
        for k, c in enumerate(('coral', 'yellow', 'aqua')): sweep([Vector(((1.72 + .27 * k) * cos(pi * i / 24), (1.15 + .27 * k) * sin(pi * i / 24))) for i in range(25)], rr(.3, .66 - .08 * k, .09, 3), c, closed=False)
        for f in (-1, 1):
            for i in range(1, 14):
                a = pi * i / 14
                if abs(i - 7) > 2: blob(.1, 'glow_bulb', (1.99 * cos(a), 1.42 * sin(a), f * .32))
    for f in (0, 180):
        with T((0, 0, 4.72), (0, 0, f), .92):
            with facade((0, -.32, 0)):
                for i in range(12):
                    a = TAU * i / 12
                    with T((1.0 * cos(a), 1.0 * sin(a), 0), (0, 0, math.degrees(a))): sup((.5, .32, .2), ('orange', 'coral')[i % 2], 2.2, 2, 4)
                lathe([(0, -.1), (.86, -.1), (.93, .1, .12), (.78, .34, .14), (0, .4)], 'glow_yellow', 36, 4); eyes(.56, .17, (0, .1, .36), 'coral', mouth=.46)


def park_sign():
    """Closed for a moment: a sleepy spanner."""
    for s in (-1, 1):
        with T((0, s * .24, 0), (s * 14, 0, 0)):
            slab([Vector((p.x, p.y)) for p in rr(1.15, 1.25, .2, 5)], .1, 'yellow', .035, at=(0, 0, .78), rot=(90, 0, 0)) if s < 0 else slab(rr(1.15, 1.25, .2, 5), .1, 'orange', .035, at=(0, .1, .78), rot=(90, 0, 0))
    with T((0, -.24, 0), (-14, 0, 0)):
        with facade((0, -.1, .8)):
            for i in range(5): 
                with T((-.46 + i * .23, .5, 0), (0, 0, -24)): slab(rr(.1, .2, .03, 2), .02, 'navy', .006, seg=1, cap=0)
            tube([(-.16, -.36, .06), (.1, .1, .06)], .085, 'grey', n=8, res=1); ring(.17, .075, 'grey', 14, 7, at=(.17, .2, .06)); ring(.13, .065, 'grey', 12, 7, at=(-.2, -.44, .06))
            for s in (-1, 1): smile(.15, .05, 'navy', .02, (s * .3, -.1, .03))
            ball((.05, .07, .03), 'navy', (.0, -.3, .03), n=3) if False else None
    ball(.13, 'glow_coral', (0, 0, 1.52), n=5)


def litter_wrapper():
    sup((.34, .2, .09), 'coral', 3, 2, 4, at=(0, 0, .06), rot=(0, 0, 20)); sup((.12, .2, .04), 'yellow', 4, 2, 3, at=(.2, .07, .05), rot=(8, 0, 20)); sup((.12, .2, .04), 'yellow', 4, 2, 3, at=(-.2, -.07, .05), rot=(-8, 0, 20))


def litter_cup():
    with T((0, 0, .12), (0, 88, 25)): lathe([(0, -.16), (.09, -.16, .01), (.13, .16, .01), (.1, .16), (.07, -.12), (0, -.12)], 'white', 12, 1); ring(.11, .025, 'coral', 12, 5, at=(0, 0, .02)); tube([(0, .02, 0), (.03, .04, .34)], .02, 'coral', n=5, res=1)
    slab(circle(.2, 14, sx=1.4), .025, 'orange', .01, 0, seg=1, cap=0, at=(.28, .1, .0))


def litter_puddle():
    o = [Vector((.55 + .1 * sin(3 * a + 1) + .05 * sin(5 * a), 0)) for a in [TAU * i / 26 for i in range(26)]]; o = [Vector((v.x * cos(TAU * i / 26), v.x * .85 * sin(TAU * i / 26))) for i, v in enumerate(o)]
    slab(o, .05, 'green', .03, 0, cap=0); slab([v * .7 for v in o], .02, 'mint', .012, 0, cap=0, at=(-.04, .03, .045)); ball((.12, .1, .03), 'green', (.62, .34, .01), n=3)
    with child('mv_puddle_stars', (0, 0, .5)):
        for i in range(3):
            with T(pol(.36, TAU * i / 3, .42 + .09 * i), (90, 0, 60 * i)): slab(star(.17), .06, 'glow_yellow', .02, .02)


SMALL = [popcorn, ice_cream, lemonade, balloons, toilets, park_bench, park_bin, park_lamp, flower_bed, park_tree, fountain, topiary, flag_pole, park_gate, park_sign, litter_wrapper, litter_cup, litter_puddle]
QUAL = dict(popcorn=.36, ice_cream=.38, lemonade=.45, balloons=.36, toilets=.42, park_bench=.45, park_bin=.5, park_lamp=.5, flower_bed=.3, park_tree=.45, fountain=.45, topiary=.45, flag_pole=.6, park_gate=.36, park_sign=.5, litter_wrapper=.4, litter_cup=.5, litter_puddle=.5)
