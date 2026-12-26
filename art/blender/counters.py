"""Shots of the reception and the pharmacy with their people, as src/core/catalog.ts places them.

blender -b --factory-startup --python art/blender/counters.py -- <out.png> [close|game] [reception|pharmacy|both] [part.glb]
"""
import bpy, sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import props, characters as C
from mathutils import Vector, Matrix

# [prop, x, z, quarter turns], [look, clip, frame, x, y, z, degrees], in glTF axes of the item (front = +Z)
SETS = dict(
    reception=([('reception_desk', 0, 0, 0), ('chair_doctor', 0, -.54, 0)], [('receptionist', 'Sit_Chair_Idle', 10, 0, .24, .08, 0), ('patient_balloon', 'Idle', 8, 0, 0, 2.0, 180)]),
    pharmacy=([('pharmacy_counter', 0, 0, 0)], [('nurse', 'Interact', 14, 0, 0, -.25, 0), ('patient_spaghetti', 'Idle', 8, 0, 0, 2.0, 180)]))


def main(out, mode='close', what='both', path=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    P = props.load(path or props.OUT)
    if path: P.update({k: o for k, o in props.load(props.OUT).items() if k not in P})
    bpy.context.view_layer.update()
    for o in P.values():
        for k in props.kids(o): k.hide_render = True
    sets = [what] if what != 'both' else list(SETS); turns = (25, 115, 205)
    for r, s in enumerate(sets):
        for i, t in enumerate(turns):
            at = Vector((i * 5.6, -r * 6.4, 0)); M = Matrix.Translation(at) @ Matrix.Rotation(math.radians(t), 4, 'Z')
            for n, x, z, q in SETS[s][0]:
                o = P[n].copy(); bpy.context.scene.collection.objects.link(o); o.hide_render = False; o.matrix_world = M @ Matrix.Translation((x, -z, 0)) @ Matrix.Rotation(math.radians(90 * q), 4, 'Z')
            for n, c, f, x, y, z, d in SETS[s][1]:
                p = M @ Vector((x, -z, y)); C.load(n, c, f, p, t + d)
    n = len(sets); g = mode == 'game'
    C.stage((740, 210 * n) if g else (1740, 500 * n), 18.0 if g else 17.2, (5.6, -(n - 1) * 3.2, .9), 38 if g else 28, samples=32)
    C.snap(os.path.abspath(out))


if __name__ == '__main__': main(*sys.argv[sys.argv.index('--') + 1:])
