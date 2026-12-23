import bpy
import os
import sys
from mathutils import Vector

SOURCE = r'C:\Users\Hamza\Documents\clothes and characters'
OUTPUT = r'C:\Users\Hamza\Downloads\zen game\frontier\public\models\imported'
os.makedirs(OUTPUT, exist_ok=True)
ASSETS = [
    ('dusty_cowboy_portrait.glb', 'dusty-cowboy.glb', 0.62, 1024, False),
    ('dusty_trail_cowboy.glb', 'trail-cowboy.glb', 0.62, 1024, False),
    ('cowboy_confidence.glb', 'cowboy-confidence.glb', 0.60, 1024, False),
    ('cream-suited_gentleman_in_a_cowboy_hat.glb', 'cream-gentleman.glb', 0.60, 1024, False),
    ('rugged_cowboy_in_distressed_jeans.glb', 'rugged-cowboy.glb', 0.60, 1024, False),
    ('paisley_cowboy.glb', 'paisley-cowboy.glb', 0.58, 1024, False),
    ('cowboy_with_winchester_carbine_-_3d-printable.glb', 'winchester-cowboy.glb', 0.58, 1024, False),
    ('midnight_black_horse_3d_model_free.glb', 'black-horse.glb', 0.35, 1024, False),
    ('west_street.glb', 'pinecreek-west-street.glb', 0.62, 1024, False),
    ('slum_area_village_lowpoly.glb', 'pinecreek-miners-row.glb', 0.82, 1024, False),
    ('wild_west_small_wooden_house_scene.glb', 'pinecreek-ranch-house.glb', 0.62, 1024, True),
]

def clear_scene():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for datablocks in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.cameras, bpy.data.lights):
        for datablock in list(datablocks):
            if datablock.users == 0:
                datablocks.remove(datablock)

def obj_bounds_dims(obj):
    points = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
    dims = [max(p[i] for p in points) - min(p[i] for p in points) for i in range(3)]
    return dims

for src_name, dst_name, ratio, max_texture, remove_display in ASSETS:
    clear_scene()
    src = os.path.join(SOURCE, src_name)
    dst = os.path.join(OUTPUT, dst_name)
    if not os.path.exists(src):
        print('MISSING', src, flush=True)
        continue
    print('IMPORT', src_name, flush=True)
    bpy.ops.import_scene.gltf(filepath=src)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    if remove_display:
        for obj in list(meshes):
            dims = obj_bounds_dims(obj)
            ordered = sorted(dims)
            if ordered[0] < 0.12 and ordered[1] > 30 and ordered[2] > 30:
                print('REMOVE DISPLAY BASE', obj.name, [round(d, 2) for d in dims], flush=True)
                bpy.data.objects.remove(obj, do_unlink=True)
        meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for obj in meshes:
        poly_count = len(obj.data.polygons)
        if poly_count > 5000:
            bpy.context.view_layer.objects.active = obj
            obj.select_set(True)
            modifier = obj.modifiers.new(name='Frontier scan optimization', type='DECIMATE')
            modifier.ratio = ratio
            bpy.ops.object.modifier_apply(modifier=modifier.name)
            obj.select_set(False)
    for image in list(bpy.data.images):
        if image.source != 'FILE' or image.size[0] < 1 or image.size[1] < 1:
            continue
        scale = max_texture / max(image.size)
        if scale < 1:
            image.scale(max(1, round(image.size[0] * scale)), max(1, round(image.size[1] * scale)))
        image.pack()
    bpy.ops.export_scene.gltf(
        filepath=dst,
        export_format='GLB',
        export_apply=True,
        export_yup=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_cameras=False,
        export_lights=False,
    )
    print('EXPORTED', dst_name, os.path.getsize(dst), 'bytes', flush=True)


