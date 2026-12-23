import bpy, os
from mathutils import Vector
files=[r'C:\Users\Hamza\Downloads\zen game\frontier\public\models\imported\pinecreek-west-street.glb',r'C:\Users\Hamza\Downloads\zen game\frontier\public\models\new-things\wild_west_old_town_scene.glb',r'C:\Users\Hamza\Downloads\zen game\frontier\public\models\new-things\wild_west.glb']
for path in files:
 print('\nFILE',os.path.basename(path),flush=True);bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=path)
 meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
 for o in meshes:
  pts=[o.matrix_world@Vector(c) for c in o.bound_box]
  size=[max(p[i] for p in pts)-min(p[i] for p in pts) for i in range(3)]
  mats=','.join(m.name for m in o.data.materials if m)
  print(o.name,'size',tuple(round(v,2) for v in size),'faces',len(o.data.polygons),'mats',mats,flush=True)
