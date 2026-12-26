import bpy,sys,os,math
from mathutils import Vector
root=sys.argv[sys.argv.index('--')+1]
bpy.ops.wm.read_factory_settings(use_empty=True)
for i,n in enumerate(['Barbarian','Knight','Mage','Rogue','Rogue_Hooded']):
    before=set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(root,'art/vendor/kaykit-adventurers',n+'.glb'))
    new=set(bpy.data.objects)-before
    arm=next(o for o in new if o.type=='ARMATURE')
    if arm.animation_data: arm.animation_data_clear()
    for b in arm.pose.bones: b.matrix_basis.identity()
    keep=[]
    for o in new:
        if o.type!='MESH': continue
        if any(m.type=='ARMATURE' for m in o.modifiers): keep.append(o)
        else: o.hide_render=True
    bpy.context.view_layer.update()
    if i<5:
        for o in keep:
            c=[o.matrix_world@Vector(v) for v in o.bound_box]
            print('BB',n,o.name,len(o.data.polygons),[round(min(v[k] for v in c),2) for k in range(3)],[round(max(v[k] for v in c),2) for k in range(3)])
    arm.location.x+=i*2.6
s=bpy.context.scene
w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True
bg=next(x for x in w.node_tree.nodes if x.type=='BACKGROUND'); bg.inputs[0].default_value=(.8,.85,1,1); bg.inputs[1].default_value=.7
l=bpy.data.lights.new('s','SUN'); l.energy=3; l.angle=.3; lo=bpy.data.objects.new('s',l); lo.rotation_euler=(.8,.2,.5); s.collection.objects.link(lo)
c=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',c); s.collection.objects.link(co); s.camera=co
c.type='ORTHO'; c.ortho_scale=13.5; co.location=(5.2,-20,4.5); co.rotation_euler=(math.radians(81),0,0)
s.render.engine='CYCLES'; s.cycles.samples=24; s.render.resolution_x=1400; s.render.resolution_y=420
s.view_settings.view_transform='Standard'
s.render.filepath=os.path.join(root,'.tmp/lineup.png'); bpy.ops.render.render(write_still=True)
