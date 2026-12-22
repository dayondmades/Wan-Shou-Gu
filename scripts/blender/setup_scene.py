"""Starter scene setup for the Elder Shiba.

Run inside Blender (Scripting tab, or through the agent).
Written without testing on Blender 5.3: if an API call fails, fix it
and note the change in PROGRESS.md.
"""
import os
import bpy

ROOT = os.path.expanduser("~/Documents/wan-shou-gu")
CHAR = os.path.join(ROOT, "art", "characters", "elder-shiba")

scene = bpy.context.scene

# Units: 1 unit = 1 meter, 30 fps
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0
scene.render.fps = 30

# Collections used by the brief
for name in ("Body", "Clothing", "Props", "Fur", "Rig", "Reference"):
    if name not in bpy.data.collections:
        scene.collection.children.link(bpy.data.collections.new(name))

# Save the working file
os.makedirs(CHAR, exist_ok=True)
blend_path = os.path.join(CHAR, "elder-shiba.blend")
bpy.ops.wm.save_as_mainfile(filepath=blend_path)
print("Saved", blend_path)
