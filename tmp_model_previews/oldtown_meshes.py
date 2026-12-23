import bpy,os
from mathutils import Vector
path=r'C:\Users\Hamza\Downloads\zen game\frontier\public\models\new-things\wild_west_old_town_scene.glb'
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=path)
for o in [x for x in bpy.context.scene.objects if x.type=='MESH']:
 pts=[o.matrix_world@Vector(c) for c in o.bound_box]; size=[max(p[i] for p in pts)-min(p[i] for p in pts) for i in range(3)]
 if max(size)>0.25:
  print(o.name,'dims=',tuple(round(v,3) for v in size),'faces=',len(o.data.polygons),'mats=',','.join(m.name for m in o.data.materials if m),flush=True)
