import bpy, math, os

SRC = "/Users/apple/Documents/wan-shou-gu/art/characters/hero-ronin/hero-ronin_v006.blend"
DST_BLEND = "/Users/apple/Documents/wan-shou-gu/art/characters/hero-ronin/hero-ronin_v007.blend"
DST_GLB = "/Users/apple/Documents/wan-shou-gu/apps/web/public/models/hero-ronin.glb"
DST_CHAR_GLB = "/Users/apple/Documents/wan-shou-gu/apps/web/public/models/char-ronin.glb"

bpy.ops.wm.open_mainfile(filepath=SRC)
arm = bpy.data.objects.get("HeroRonin_Rig")
assert arm is not None, "HeroRonin_Rig not found!"
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='POSE')

def reset_pose():
    for pb in arm.pose.bones:
        pb.rotation_mode = 'XYZ'
        pb.location = (0, 0, 0)
        pb.rotation_euler = (0, 0, 0)
        pb.scale = (1, 1, 1)

def set_rot(bname, rx, ry, rz):
    pb = arm.pose.bones.get(bname)
    assert pb is not None, f"Missing bone {bname}"
    pb.rotation_mode = 'XYZ'
    pb.rotation_euler = (math.radians(rx), math.radians(ry), math.radians(rz))

def set_loc(bname, lx, ly, lz):
    pb = arm.pose.bones.get(bname)
    assert pb is not None, f"Missing bone {bname}"
    pb.location = (lx, ly, lz)

def key_all(frame):
    for pb in arm.pose.bones:
        pb.keyframe_insert(data_path="rotation_euler", frame=frame)
        pb.keyframe_insert(data_path="location", frame=frame)

def start_action(action_name):
    act = bpy.data.actions.get(action_name)
    if act:
        bpy.data.actions.remove(act)
    act = bpy.data.actions.new(name=action_name)
    if not arm.animation_data:
        arm.animation_data_create()
    arm.animation_data.action = act
    return act

def finish_nla(act, action_name):
    for tr in list(arm.animation_data.nla_tracks):
        if tr.name == action_name:
            arm.animation_data.nla_tracks.remove(tr)
    track = arm.animation_data.nla_tracks.new()
    track.name = action_name
    strip = track.strips.new(action_name, 1, act)
    strip.name = action_name
    track.mute = True
    arm.animation_data.action = None

# 1. KICK clip (16 frames @ 30 fps — unmistakable front push-kick with full right-leg lift & snap!)
act_kick = start_action("kick")
reset_pose()
key_all(1)

# Frame 4: chamber right knee high, pivot hips slightly, lean torso back, arms up in guard
reset_pose()
set_loc("Hips", 0, -0.02, 0.02)
set_rot("Hips", 8, 16, 0)
set_rot("Spine", 10, -8, 0)
set_rot("Chest", 10, -10, 0)
set_rot("Head", -12, 8, 0)
set_rot("Thigh.R", -78, 0, -6)
set_rot("Shin.R", 86, 0, 0)
set_rot("Foot.R", 22, 0, 0)
set_rot("Thigh.L", 12, 0, 6)
set_rot("Shin.L", 14, 0, 0)
set_rot("UpperArm.L", -38, 22, -24)
set_rot("Forearm.L", -48, 0, 0)
set_rot("UpperArm.R", -28, -24, 28)
set_rot("Forearm.R", -52, 0, 0)
key_all(4)

# Frame 8: full snap front push-kick extension (leg shoots forward & high in front of body!)
reset_pose()
set_loc("Hips", 0, 0.03, 0.05)
set_rot("Hips", 14, 24, -4)
set_rot("Spine", 16, -12, 0)
set_rot("Chest", 14, -14, 0)
set_rot("Head", -18, 10, 0)
set_rot("Thigh.R", -104, 0, -4)
set_rot("Shin.R", -4, 0, 0)
set_rot("Foot.R", -28, 0, 0)
set_rot("Thigh.L", 18, 0, 6)
set_rot("Shin.L", 10, 0, 0)
set_rot("UpperArm.L", -46, 26, -30)
set_rot("Forearm.L", -56, 0, 0)
set_rot("UpperArm.R", 26, -20, 34)
set_rot("Forearm.R", -32, 0, 0)
set_rot("Tail.001", 18, 0, 0)
key_all(8)

# Frame 12: recoil chamber
reset_pose()
set_rot("Hips", 6, 10, 0)
set_rot("Spine", 8, -6, 0)
set_rot("Thigh.R", -52, 0, 0)
set_rot("Shin.R", 68, 0, 0)
set_rot("UpperArm.L", -26, 14, -16)
set_rot("UpperArm.R", -16, -14, 16)
key_all(12)

# Frame 16: return to neutral stance
reset_pose()
key_all(16)
finish_nla(act_kick, "kick")

# 2. SWIM clip (32 frames @ 30 fps loop — horizontal breaststroke / doggy paddle with real leg kicks!)
act_swim = start_action("swim")
for f, ph in [(1, 0.0), (9, 0.25), (17, 0.5), (25, 0.75), (32, 1.0)]:
    reset_pose()
    s = math.sin(ph * math.pi * 2.0)
    c = math.cos(ph * math.pi * 2.0)
    set_loc("Hips", 0, -0.14 + s * 0.03, 0)
    set_rot("Hips", -62, s * 7, 0)
    set_rot("Spine", 12, -s * 5, 0)
    set_rot("Chest", 14, 0, 0)
    set_rot("Head", 42, 0, 0)
    # Alternating paddle arms
    set_rot("UpperArm.L", -58 + s * 40, 22 + c * 16, -18)
    set_rot("Forearm.L", -38 - c * 22, 0, 0)
    set_rot("UpperArm.R", -58 - s * 40, -22 - c * 16, 18)
    set_rot("Forearm.R", -38 + c * 22, 0, 0)
    # Flutter kick legs (real Thigh/Shin names!)
    set_rot("Thigh.L", 16 - s * 32, 0, 0)
    set_rot("Shin.L", 20 + max(0, s) * 34, 0, 0)
    set_rot("Thigh.R", 16 + s * 32, 0, 0)
    set_rot("Shin.R", 20 + max(0, -s) * 34, 0, 0)
    # Tail rudder wag
    set_rot("Tail.001", 12, s * 20, 0)
    set_rot("Tail.002", 8, s * 16, 0)
    key_all(f)
finish_nla(act_swim, "swim")

# 3. SELECT_POSE clip (48 frames @ 30 fps loop — confident hero stance for Character Select!)
act_sel = start_action("select_pose")
for f, ph in [(1, 0.0), (13, 0.25), (25, 0.5), (37, 0.75), (48, 1.0)]:
    reset_pose()
    s = math.sin(ph * math.pi * 2.0)
    set_loc("Hips", 0, s * 0.015, 0)
    set_rot("Hips", 0, -14, 0)
    set_rot("Spine", -4 + s * 2, 6, 0)
    set_rot("Chest", -3 + s * 2, 10, 0)
    set_rot("Head", 2, -6 + s * 4, s * 2)
    set_rot("Thigh.L", -12, 0, 8)
    set_rot("Shin.L", 14, 0, 0)
    set_rot("Thigh.R", 14, 0, -8)
    set_rot("Shin.R", 12, 0, 0)
    set_rot("UpperArm.R", -28 + s * 4, -22, 16)
    set_rot("Forearm.R", -46, 0, 0)
    set_rot("UpperArm.L", 8, 14, -18 + s * 3)
    set_rot("Forearm.L", -24, 0, 0)
    set_rot("Tail.001", 6, s * 14, 0)
    set_rot("Tail.002", 4, s * 12, 0)
    key_all(f)
finish_nla(act_sel, "select_pose")

bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.wm.save_as_mainfile(filepath=DST_BLEND)

for out_path in (DST_GLB, DST_CHAR_GLB):
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        use_visible=True,
        export_animation_mode='NLA_TRACKS',
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_image_format='WEBP',
        export_image_quality=85,
    )
kb = os.path.getsize(DST_GLB) / 1024.0
print(f"HERO_RONIN_UPDATED: {len(arm.animation_data.nla_tracks)} clips | {kb:.1f} KB")
