"""Budget check and GLB export for the Elder Shiba.

Run inside Blender after applying modifiers by hand (modifiers cannot be
applied on export when shape keys are present).
Written without testing on Blender 5.3: if an API call fails, fix it
and note the change in PROGRESS.md.
"""
import os
import bpy

ROOT = os.path.expanduser("~/Documents/wan-shou-gu")
CHAR = os.path.join(ROOT, "art", "characters", "elder-shiba")
BACKUP = os.path.join(CHAR, "exports", "elder-shiba.glb")
FINAL = os.path.join(ROOT, "apps", "web", "public", "models", "elder-shiba.glb")

MAX_TRIS = 15000
MAX_MB = 3.0

# Triangle count over all visible meshes
tris = 0
for obj in bpy.context.scene.objects:
    if obj.type == "MESH" and obj.visible_get():
        mesh = obj.data
        mesh.calc_loop_triangles()
        tris += len(mesh.loop_triangles)
print("Triangles:", tris)
if tris > MAX_TRIS:
    print("WARNING: over the %d triangle budget" % MAX_TRIS)

for path in (BACKUP, FINAL):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_visible=True,
        export_yup=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_skins=True,
        export_morph=True,
        export_image_format="WEBP",
        export_image_quality=85,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    size_mb = os.path.getsize(path) / (1024 * 1024)
    print("Exported %s (%.2f MB)" % (path, size_mb))
    if size_mb > MAX_MB:
        print("WARNING: over the %.0f MB file budget" % MAX_MB)
