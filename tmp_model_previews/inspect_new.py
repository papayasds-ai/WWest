import bpy, os
from mathutils import Vector
root=r'C:\Users\Hamza\Downloads\zen game\frontier'
src=os.path.join(root,'public','models','new-things')
out=os.path.join(root,'tmp_model_previews')
os.makedirs(out,exist_ok=True)
assets=['wild_west_old_town_scene.glb','wild_west.glb','badlands_with_erosion_and_desert_sand_landscape.glb','desert_western_village_town_modular_wall_pieces.glb']
for name in assets:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(src,name))
    meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
    pts=[o.matrix_world@Vector(c) for o in meshes for c in o.bound_box]
    lo=Vector(tuple(min(v[i] for v in pts) for i in range(3))); hi=Vector(tuple(max(v[i] for v in pts) for i in range(3)))
    center=(lo+hi)*.5; size=hi-lo; L=max(size)
    camera_data=bpy.data.cameras.new('Preview'); camera=bpy.data.objects.new('Preview',camera_data); bpy.context.scene.collection.objects.link(camera)
    camera.location=center+Vector((L*1.2,-L*1.5,L*.9)); camera.rotation_euler=(center-camera.location).to_track_quat('-Z','Y').to_euler(); camera_data.type='ORTHO';camera_data.ortho_scale=L*1.45;bpy.context.scene.camera=camera
    for nm,off in [('Key',(L,-L,L)),('Fill',(-L,-L*.4,L*.6)),('Rim',(0,L,L))]:
      lamp=bpy.data.lights.new(nm,'AREA');lamp.energy=L*L*900;lamp.size=L*.7;o=bpy.data.objects.new(nm,lamp);bpy.context.scene.collection.objects.link(o);o.location=center+Vector(off);o.rotation_euler=(center-o.location).to_track_quat('-Z','Y').to_euler()
    s=bpy.context.scene;s.render.engine='BLENDER_EEVEE';s.render.resolution_x=800;s.render.resolution_y=600;s.render.resolution_percentage=100;s.render.image_settings.file_format='PNG';s.render.filepath=os.path.join(out,name.replace('.glb','_inspect.png'))
    bpy.ops.render.render(write_still=True);print('PREVIEW',name,'size',tuple(round(float(v),2) for v in size),'meshes',len(meshes),flush=True)

