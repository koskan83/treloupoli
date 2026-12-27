"""The cured. Seven illnesses change more than something that can be taken off, so these patients have a healthy twin:
the same head, face and clothes, with ordinary skin, hair and body. src/render/crowd.ts puts it in their place (WELL).
The other patients only lose their `symptom` mesh.
"""
from characters import *
from patients import SKIN_DEEP, common, pinned, short_hair, no_tail

def body(skin, col, trim, dots, shoes, band=None):
    return gown_body(GOWN, col, trim, dot_grid(dots) if dots else []) + [neck(GOWN, skin)] + bothsides(common(skin, col, trim, shoes, band))

def well_balloon(rig, head):
    hair = P['hair_blond']
    hp = head_parts(head, P['skin_pink'], hair, edit=puff); skin_shade(hp[0]); hp[1].grad(1.4, 2.1, np.array([.86, .74, .66]))
    H = hp + face_set(Face(bvh_of(hp)), brow=hair * .72, brow_z=1.79, brow_w=.07, brow_h=.019, mouth=MOUTH, blush=P['blush'], brow_bend=.036, brow_tilt=-.12)
    return H, body(P['skin_pink'], P['sky'], P['blue'], [P['white']], P['coral'], P['yellow'])

def well_spaghetti(rig, head):
    hair = P['yellow'] * [.95, .78, .6]
    hp = head_parts(head, P['skin_tan'], hair, edit=smooth_mouth); skin_shade(hp[0]); hp[1].grad(1.3, 2.0, np.array([.82, .72, .66]))
    H = hp + face_set(Face(bvh_of(hp)), brow=P['wood_dark'], brow_z=1.726, brow_w=.052, brow_h=.014, eb=.084, mouth=MOUTH, blush=P['coral'] * .5 + P['skin_tan'] * .5)
    return H, body(P['skin_tan'], P['mint'], P['teal'], [P['white'], P['yellow']], P['orange'], P['white'])

def well_rainbow(rig, head):
    skin, hair = P['skin'], P['hair_brown']
    hp = head_parts(head, skin, hair, edit=smooth_mouth); skin_shade(hp[0]); hp[1].grad(1.3, 2.1, np.array([.74, .72, .8]))
    H = hp + face_set(Face(bvh_of(hp)), brow=hair * .7, brow_z=1.728, brow_w=.052, brow_h=.014, eb=.084, mouth=MOUTH, blush=P['blush'])
    B = body(skin, P['white'], P['lilac'], None, P['pink'], P['yellow']); W = w_skirt(); zs = np.linspace(.385, .385 + 6 * .08, 7)
    for i, c in enumerate(RAIN[::-1]):      # the gown was like this all along
        z0, z1 = zs[i], zs[i + 1]; B.append(GOWN.loft([(z0 + .003, -.01), (z0 + .003, .006), (z0 + .014, .013), ((z0 + z1) / 2, .015), (z1 - .014, .013), (z1 - .003, .006), (z1 - .003, -.01)], c, 40, False, False).weight(W))
    return H, B

def well_ice(rig, head):
    skin, hair = P['skin_pink'], P['wood'] * .8
    hp = head_parts(head, skin, hair, edit=short_hair); skin_shade(hp[0]); hp[1].grad(1.5, 2.15, np.array([.8, .7, .66]))
    H = hp + face_set(Face(bvh_of(hp)), brow=hair * .7, brow_z=1.79, brow_w=.075, brow_h=.02, mouth=MOUTH, blush=P['blush'], brow_tilt=-.12)
    B = body(skin, P['lilac'], P['blue'], [P['white']], P['blue'], P['white'])
    B.append(ring_tube(GOWN, 1.17, .035, .062, P['coral'], 28).weight(w_torso))       # keeps the scarf, to be on the safe side
    c = GOWN.at(.5, 1.12, .06)[0]; B.append(tube([c, c + [.02, -.05, -.10], c + [.03, -.05, -.24]], .055, 8, col=P['coral'], flat=.6).weight(w_torso))
    return H, B

def well_robot(rig, head):
    skin, hair = P['skin'], P['hair_brown'] * [.7, .62, .62]
    hp = head_parts(head, skin, hair, edit=short_hair); skin_shade(hp[0]); hp[1].grad(1.4, 2.1, np.array([.78, .74, .78]))
    H = hp + face_set(Face(bvh_of(hp)), brow=hair, brow_z=1.79, brow_w=.075, brow_h=.02, mouth=MOUTH, blush=P['blush'], brow_tilt=-.1)
    return H, body(skin, P['grey_light'], P['orange'], [P['orange'], P['aqua']], P['orange'], P['orange'])

def well_spots(rig, head):
    skin, hair = SKIN_DEEP, P['navy'] * [.55, .36, .42]
    hp = head_parts(head, skin, hair, edit=pinned()); skin_shade(hp[0]); hp[1].grad(1.3, 2.0, np.array([.74, .72, .82]))
    H = hp + face_set(Face(bvh_of(hp)), brow=hair, brow_z=1.735, brow_w=.055, brow_h=.014, mouth=MOUTH, blush=None, ea=.068, eb=.088)
    rng = np.random.default_rng(4)
    for s in (1, -1):      # the two puffs of patient_spots
        c = np.array([s * .36, .06, 2.15]); H.append(fuse([ball(c, .19, (1, 1, 1))] + [ball(c + d / np.linalg.norm(d) * .15, .085, (1, 1, 1), 10, 7) for d in rng.normal(size=(26, 3))], .02, 3, 900, hair).grad(1.95, 2.35, np.array([.74, .72, .84])).bone('head'))
        H.append(ball(c + [-s * .11, -.01, -.13], (.10, .10, .05), P['yellow'] if s > 0 else P['coral'], 14, 7, rot=Quaternion((0, 1, 0), s * .7)).bone('head'))
    return H, body(skin, P['white'], P['coral'], None, P['purple'])

def well_jam(rig, head):
    hair = P['hair_blond'] * [.72, .5, .42]
    hp = head_parts(head, P['skin'], hair, edit=no_tail); skin_shade(hp[0]); hp[1].grad(1.3, 2.0, np.array([.8, .7, .7]))
    H = hp + face_set(Face(bvh_of(hp)), brow=hair * .75, brow_z=1.728, brow_w=.052, brow_h=.014, mouth=MOUTH, blush=P['blush'], eb=.086)
    return H, body(P['skin'], P['cream'], P['purple'], None, P['purple'])

WELL = dict(well_balloon=('Knight', well_balloon), well_spaghetti=('Mage', well_spaghetti), well_rainbow=('Mage', well_rainbow), well_ice=('Knight', well_ice),
            well_robot=('Knight', well_robot), well_spots=('Rogue', well_spots), well_jam=('Mage', well_jam))
