"""Station and cars of the roller coaster; built into park.glb by park.py. The rails are made in the game (src/park/render/park-coaster.ts).
Rails run along x at y = +1 (behind the platform), their top at z = .75. A car stands on its origin: rail top, middle of the car, front = -Y."""
from park import *
from park import base, blob, star, pol, canopy, bulbs, eyes, cut, Q, TAU

RAIL, DECK = .75, .6


def roof(x0, x1, ya, yb, z, rise, cols, n, th=.1):
    """striped barrel roof along x"""
    w = (x1 - x0) / n; ym, h = (ya + yb) / 2, (yb - ya) / 2
    for i in range(n):
        a, b = x0 + i * w, x0 + (i + 1) * w; R = []
        for k in range(11):
            q = pi * k / 10; y, zz = ym - h * cos(q), z + rise * sin(q); ny, nz = -cos(q) * th, sin(q) * th
            R.append([Vector((a, y, zz)), Vector((b, y, zz)), Vector((b, y + ny, zz + nz)), Vector((a, y + ny, zz + nz))])
        loft(R, cols[i % len(cols)])
        for y in (ya, yb): ball((w / 2, .07, .17), cols[i % len(cols)], (a + w / 2, y, z - .02), n=5)


def coaster():
    """Open station: platform with steps, striped roof on posts, a star with a smile over it."""
    base(10, 4, 'mint', 'cream')
    slab(rr(9.5, 1.1, .16, 4), DECK, 'cream', .05, .02, at=(0, -.46, 0), cap=0)
    box(9.5, .13, .06, 'yellow', .03, .02, at=(0, .02, DECK - .01))              # line at the edge of the platform
    for x, m in ((-2, 'teal'), (2, 'orange')):
        for k in range(2): slab(rr(1.5, .34 + .34 * (1 - k), .1, 3), .2 * (k + 1), m, .035, .01, at=(x, -1.02 - (.34 + .34 * (1 - k)) / 2, 0), cap=0)
        for s in (-1, 1):
            lathe([(0, 0), (.15, 0, .03), (.1, .2, .05), (.1, 1.5, .03), (0, 1.5)], m, 12, 2, at=(x + s * .84, -1.62, 0)); ball(.17, 'yellow', (x + s * .84, -1.62, 1.58), n=5)
            tube([(x + s * .84, -1.62, 1.12), (x + s * .84, -1.3, 1.3), (x + s * .84, -.98, 1.42)], .05, 'white', n=7, res=2)
    # low rail between the steps
    for a, b in ((-4.6, -2.86), (-1.14, 1.14), (2.86, 4.6)):
        for z, q in ((DECK + .72, .055), (DECK + .4, .045)): tube([(a, -.93, z), ((a + b) / 2, -.93, z), (b, -.93, z)], q, 'aqua', n=7, res=1)
        for k in range(4): lathe([(0, 0), (.09, 0, .02), (.07, .74, .02), (0, .76)], 'white', 9, 2, at=(a + (b - a) * k / 3, -.93, DECK - .02)); blob(.1, 'yellow', (a + (b - a) * k / 3, -.93, DECK + .78))
    # posts and roof
    for x in (-4.55, 0, 4.55):
        lathe([(0, 0), (.2, 0, .04), (.11, .35, .06), (.1, 3.72, .02), (0, 3.72)], 'coral', 12, 3, at=(x, -.94, 0))
        lathe([(0, 0), (.1, 0, .02), (.07, .3, .03), (.07, 3.72, .02), (0, 3.72)], 'coral', 10, 3, at=(x, 1.92, 0))
    roof(-4.95, 4.95, -1.25, 2.02, 3.72, .82, ('coral', 'cream'), 10)
    for k in range(9): blob(.1, ('glow_bulb', 'glow_aqua', 'glow_bulb', 'glow_coral')[k % 4], (-4.4 + k * 1.1, -1.33, 3.52))
    with facade((0, -1.3, 4.3)):
        slab(star(.98, .62, 5, .16), .2, 'purple', .07, .07, cap=0); slab(star(.78, .62, 5, .16), .1, 'yellow', .05, 0, at=(0, 0, .19), cap=0); eyes(.42, .13, (0, .06, .28), 'coral', mouth=.34)
    for s in (-1, 1): lathe([(0, 0), (.06, 0), (.045, 1.0), (0, 1.0)], 'white', 8, 1, at=(s * 4.55, .4, 4.42)); blob(.1, 'yellow', (s * 4.55, .4, 5.45)); slab([(0, 0), (.72, .2), (0, .42)], .05, 'teal' if s < 0 else 'purple', .02, .01, at=(s * 4.55 + .04, .42, 4.98), rot=(90, 0, 0), cap=0)
    for lead in (1, 0):
        with child('mv_train_lead' if lead else 'mv_train_car'), Q(.42): car(lead)


def car(lead):
    # chassis and wheels
    slab(rr(1.15, 1.95, .2, 4), .12, 'grey_dark', .03, .02, at=(0, 0, .06), cap=0)
    for x in (-.5, .5):
        for y in (-.66, .66): cyl(.17, .14, 'navy', .03, 12, at=(x - .07, y, .08), rot=(0, 90, 0))
    # tub, open at the top
    o = rr(1.62, 2.1, .42, 7)
    slab(rr(1.5, 1.98, .38, 7), .14, 'var_a', .05, .03, at=(0, 0, .17), cap=0)
    sweep(o, [(-.13, .18), (.02, .18), (.05, .36), (.05, .62), (.0, .74), (-.07, .76), (-.13, .7), (-.14, .4)], 'var_a')
    sweep(rr(1.66, 2.14, .43, 7), [(-.03, .4), (.05, .4), (.06, .46), (.05, .52), (-.03, .52)], 'var_b')
    for y in (-.38, .62):   # two benches: seat top at .73 above the rails
        pad((1.2, .46, .2), 'cream', .14, at=(0, y, .6))
        with T((0, y + .3, .98), (-8, 0, 0)): sup((1.22, .17, .74), 'cream', 4, 3, 5)
        tube([(-.62, y - .42, .72), (-.6, y - .4, 1.02), (0, y - .4, 1.06), (.6, y - .4, 1.02), (.62, y - .42, .72)], .045, 'yellow', n=7, res=3)
    if lead:
        sup((1.36, .72, .7), 'var_a', 2.6, 2.4, 7, at=(0, -1.12, .5)); ball((.24, .15, .14), 'var_b', (0, -1.5, .5), n=5)
        with facade((0, -1.42, .72)): eyes(.62, .19, (0, .07, 0), 'pink', mouth=None)
        with facade((0, -1.47, .3)): smile(.4, .1, 'white', .03, (0, 0, .0))
        for s in (-1, 1): lathe([(0, 0), (.1, 0), (.07, .16, .02), (.035, .3, .02), (0, .42)], 'yellow', 8, 2, at=(s * .36, -1.05, .82), rot=(14, s * 16, 0))
    else:
        sup((.5, .5, .3), 'var_b', 3, 2.4, 5, at=(0, -1.06, .36))
        with facade((0, 0, 0)): pass


COASTER = [coaster]
QUAL = dict(coaster=.42)
