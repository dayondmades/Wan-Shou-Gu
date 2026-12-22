import bpy, bmesh, math, os
from mathutils import Vector, Matrix

TEMPLATE_BLEND = "/Users/apple/Documents/wan-shou-gu/art/characters/hero-ronin/hero-ronin_v007.blend"
OUT_MODELS = "/Users/apple/Documents/wan-shou-gu/apps/web/public/models"
OUT_BLENDS = "/Users/apple/Documents/wan-shou-gu/art/characters"


def make_mat(name, base_rgba, roughness=0.78, metallic=0.05, emissive_rgba=None, emissive_strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = base_rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emissive_rgba and emissive_strength > 0:
        bsdf.inputs["Emission Color"].default_value = emissive_rgba
        bsdf.inputs["Emission Strength"].default_value = emissive_strength
    return mat


def make_vcol_mat(name, roughness=0.78, metallic=0.04):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "Col"
    nt.links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def add_bm_part(bm, geom_type, mat_xform, col, segs=12, rings=8, radius=0.1, depth=0.2, r1=0.1, r2=0.1):
    col_layer = bm.loops.layers.color.get("Col") or bm.loops.layers.color.new("Col")
    before = set(bm.verts)
    if geom_type == "sphere":
        bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius, matrix=mat_xform)
    elif geom_type == "cone":
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth, matrix=mat_xform)
    elif geom_type == "cube":
        bmesh.ops.create_cube(bm, size=1.0, matrix=mat_xform)
    new_verts = [v for v in bm.verts if v not in before]
    new_set = set(new_verts)
    for f in bm.faces:
        if all(v in new_set for v in f.verts):
            f.smooth = True
            for loop in f.loops:
                loop[col_layer] = col
    return new_verts


def bind_mesh_to_rig(mesh_obj, arm_obj, bone_weights_fn):
    """Assign smooth deterministic vertex weights to HeroRonin_Rig bone names so all 16 clips play cleanly."""
    mesh_obj.parent = arm_obj
    mod = mesh_obj.modifiers.new("Armature", 'ARMATURE')
    mod.object = arm_obj

    groups = {}
    for b in arm_obj.data.bones:
        groups[b.name] = mesh_obj.vertex_groups.new(name=b.name)

    for v in mesh_obj.data.vertices:
        wdict = bone_weights_fn(v.co)
        total = sum(wdict.values()) or 1.0
        for bname, w in wdict.items():
            if bname in groups and w > 0.001:
                groups[bname].add([v.index], w / total, 'REPLACE')


def default_humanoid_weights(co):
    x, y, z = co.x, co.y, co.z
    # In HeroRonin_Rig object space: Z is up (0..1.35), -Y is forward, +X is left, -X is right
    if z > 0.90:
        return {"Head": 1.0}
    if z > 0.80:
        t = (z - 0.80) / 0.10
        return {"Head": t, "Neck": 1.0 - t}
    # Arms (outward in X)
    if abs(x) > 0.17 and z > 0.44 and z < 0.88:
        side = "L" if x > 0 else "R"
        ax = abs(x)
        if ax < 0.28:
            return {f"Shoulder.{side}": 0.35, f"UpperArm.{side}": 0.65}
        elif ax < 0.42:
            return {f"UpperArm.{side}": 0.55, f"Forearm.{side}": 0.45}
        else:
            return {f"Forearm.{side}": 0.35, f"Hand.{side}": 0.65}
    # Torso
    if z > 0.64:
        return {"Chest": 0.8, "Spine.001": 0.2}
    if z > 0.48:
        return {"Spine.001": 0.6, "Spine": 0.4}
    if z > 0.34:
        return {"Hips": 0.65, "Spine": 0.35}
    # Legs
    side = "L" if x >= 0 else "R"
    if z > 0.18:
        return {f"Thigh.{side}": 0.85, "Hips": 0.15}
    if z > 0.07:
        return {f"Shin.{side}": 0.85, f"Thigh.{side}": 0.15}
    return {f"Foot.{side}": 0.85, f"Shin.{side}": 0.15}


def add_blink_and_shout_keys(mesh_obj, head_z=1.04, mouth_y=-0.16):
    mesh_obj.shape_key_add(name="Basis", from_mix=False)
    sk_blink = mesh_obj.shape_key_add(name="blink", from_mix=False)
    sk_shout = mesh_obj.shape_key_add(name="shout", from_mix=False)
    for i, v in enumerate(mesh_obj.data.vertices):
        co = v.co
        # Subtle eye-squint on blink
        if co.z > head_z + 0.02 and co.y < -0.05 and abs(co.x) > 0.03:
            sk_blink.data[i].co = Vector((co.x, co.y, co.z - 0.015))
        # Open-mouth / brow flare on shout
        if co.z > head_z - 0.10 and co.z < head_z + 0.01 and co.y < mouth_y + 0.06:
            sk_shout.data[i].co = Vector((co.x, co.y - 0.015, co.z - 0.028))


def customize_select_pose(arm, pose_fn):
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='POSE')
    act = bpy.data.actions.get("select_pose")
    if act:
        bpy.data.actions.remove(act)
    act = bpy.data.actions.new(name="select_pose")
    arm.animation_data.action = act

    for f, ph in [(1, 0.0), (13, 0.25), (25, 0.5), (37, 0.75), (48, 1.0)]:
        for pb in arm.pose.bones:
            pb.rotation_mode = 'XYZ'
            pb.location = (0, 0, 0)
            pb.rotation_euler = (0, 0, 0)
            pb.scale = (1, 1, 1)
        pose_fn(arm, math.sin(ph * math.pi * 2.0))
        for pb in arm.pose.bones:
            pb.keyframe_insert(data_path="rotation_euler", frame=f)
            pb.keyframe_insert(data_path="location", frame=f)

    for tr in list(arm.animation_data.nla_tracks):
        if tr.name == "select_pose":
            arm.animation_data.nla_tracks.remove(tr)
    tr = arm.animation_data.nla_tracks.new()
    tr.name = "select_pose"
    st = tr.strips.new("select_pose", 1, act)
    st.name = "select_pose"
    tr.mute = True
    arm.animation_data.action = None
    bpy.ops.object.mode_set(mode='OBJECT')


def set_rot(arm, bname, rx, ry, rz):
    pb = arm.pose.bones.get(bname)
    if pb:
        pb.rotation_mode = 'XYZ'
        pb.rotation_euler = (math.radians(rx), math.radians(ry), math.radians(rz))


def export_char(arm, blend_name, glb_name):
    os.makedirs(os.path.join(OUT_BLENDS, blend_name), exist_ok=True)
    blend_path = os.path.join(OUT_BLENDS, blend_name, f"{blend_name}_v001.blend")
    glb_path = os.path.join(OUT_MODELS, glb_name)
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format='GLB',
        use_visible=True,
        export_animation_mode='NLA_TRACKS',
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_image_format='WEBP',
        export_image_quality=85,
    )
    tris = sum(len(o.data.loop_triangles) for o in bpy.data.objects if o.type == 'MESH' and o.visible_get() and (o.data.calc_loop_triangles() or True))
    kb = os.path.getsize(glb_path) / 1024.0
    print(f"BUILT {glb_name}: {tris} tris | {len(arm.animation_data.nla_tracks)} clips | {kb:.1f} KB")


def clear_ronin_meshes(keep_body=False):
    for obj in list(bpy.data.objects):
        if obj.type != 'MESH':
            continue
        if keep_body and obj.name in ("HeroRonin_Body", "HeroRonin_Eyelids", "HeroRonin_FurCards.001", "Eye_L", "Eye_R"):
            continue
        bpy.data.objects.remove(obj, do_unlink=True)


# =====================================================================
# 1. PEPE — The Ghost Frog (char-pepe.glb)
# =====================================================================
def build_pepe():
    bpy.ops.wm.open_mainfile(filepath=TEMPLATE_BLEND)
    arm = bpy.data.objects["HeroRonin_Rig"]
    clear_ronin_meshes(keep_body=False)

    bm = bmesh.new()
    FROG = (0.24, 0.44, 0.16, 1.0)
    FROG_LIGHT = (0.34, 0.54, 0.21, 1.0)
    LIP_RED = (0.64, 0.19, 0.14, 1.0)
    EYE_W = (0.94, 0.93, 0.88, 1.0)
    PUPIL = (0.05, 0.05, 0.06, 1.0)
    COAT = (0.14, 0.13, 0.12, 1.0)
    PATCH = (0.26, 0.21, 0.16, 1.0)
    LEATHER = (0.22, 0.14, 0.09, 1.0)
    HOOD = (0.11, 0.10, 0.10, 1.0)
    BOOT = (0.16, 0.13, 0.10, 1.0)
    STAR = (0.86, 0.84, 0.78, 1.0)

    # Frog Head (wide, slightly flattened skull + iconic eye mounds + half-lidded eyelids + wide red lips)
    add_bm_part(bm, "sphere", Matrix.Translation((0, -0.02, 1.05)) @ Matrix.Diagonal((0.20, 0.17, 0.12, 1.0)), FROG, segs=18, rings=12, radius=1.0)
    # Cheeks / jaw
    add_bm_part(bm, "sphere", Matrix.Translation((0, -0.08, 1.01)) @ Matrix.Diagonal((0.18, 0.14, 0.07, 1.0)), FROG_LIGHT, segs=16, rings=10, radius=1.0)
    # Wide iconic red lips (upper + lower)
    add_bm_part(bm, "sphere", Matrix.Translation((0, -0.17, 0.99)) @ Matrix.Diagonal((0.155, 0.065, 0.026, 1.0)), LIP_RED, segs=16, rings=8, radius=1.0)
    add_bm_part(bm, "sphere", Matrix.Translation((0, -0.165, 0.968)) @ Matrix.Diagonal((0.145, 0.060, 0.022, 1.0)), LIP_RED, segs=16, rings=8, radius=1.0)
    # Two raised frog eye mounds + eyes + sleepy half-lids
    for sx in (-1, 1):
        add_bm_part(bm, "sphere", Matrix.Translation((sx * 0.075, -0.06, 1.145)) @ Matrix.Diagonal((0.078, 0.078, 0.064, 1.0)), FROG, segs=14, rings=10, radius=1.0)
        add_bm_part(bm, "sphere", Matrix.Translation((sx * 0.075, -0.122, 1.132)) @ Matrix.Diagonal((0.052, 0.036, 0.034, 1.0)), EYE_W, segs=12, rings=8, radius=1.0)
        add_bm_part(bm, "sphere", Matrix.Translation((sx * 0.075, -0.152, 1.126)) @ Matrix.Diagonal((0.026, 0.016, 0.024, 1.0)), PUPIL, segs=10, rings=8, radius=1.0)
        # Half-lidded sleepy upper eyelid
        add_bm_part(bm, "sphere", Matrix.Translation((sx * 0.075, -0.118, 1.158)) @ Matrix.Diagonal((0.062, 0.052, 0.028, 1.0)), FROG, segs=12, rings=8, radius=1.0)

    # Neck & draped hood collar
    add_bm_part(bm, "cone", Matrix.Translation((0, -0.01, 0.90)), FROG, segs=12, r1=0.09, r2=0.08, depth=0.14)
    add_bm_part(bm, "sphere", Matrix.Translation((0, 0.03, 0.86)) @ Matrix.Diagonal((0.22, 0.19, 0.11, 1.0)), HOOD, segs=16, rings=10, radius=1.0)
    add_bm_part(bm, "cone", Matrix.Translation((0, 0.14, 0.80)) @ Matrix.Rotation(math.radians(38), 4, 'X'), HOOD, segs=12, r1=0.14, r2=0.06, depth=0.26)

    # Patched dark travelling coat + tattered hem panels
    add_bm_part(bm, "cone", Matrix.Translation((0, 0, 0.62)), COAT, segs=16, r1=0.22, r2=0.18, depth=0.44)
    add_bm_part(bm, "cone", Matrix.Translation((0, 0, 0.34)), COAT, segs=16, r1=0.28, r2=0.21, depth=0.36)
    # Stitched cloth patches on coat
    add_bm_part(bm, "cube", Matrix.Translation((0.12, -0.14, 0.68)) @ Matrix.Diagonal((0.09, 0.03, 0.09, 1.0)), PATCH)
    add_bm_part(bm, "cube", Matrix.Translation((-0.14, -0.12, 0.42)) @ Matrix.Diagonal((0.10, 0.03, 0.11, 1.0)), PATCH)
    # Leather belt + satchel pouch + cross-chest strap + back gourd pack
    add_bm_part(bm, "cone", Matrix.Translation((0, 0, 0.47)), LEATHER, segs=16, r1=0.225, r2=0.225, depth=0.07)
    add_bm_part(bm, "cube", Matrix.Translation((-0.14, -0.16, 0.45)) @ Matrix.Diagonal((0.10, 0.08, 0.11, 1.0)), LEATHER)
    add_bm_part(bm, "sphere", Matrix.Translation((0.14, 0.18, 0.64)) @ Matrix.Diagonal((0.11, 0.10, 0.15, 1.0)), PATCH, segs=12, rings=8, radius=1.0)

    # Lanky Arms (sleeves + leather bracers + green frog hands)
    for sx in (-1, 1):
        add_bm_part(bm, "cone", Matrix.Translation((sx * 0.25, -0.02, 0.72)) @ Matrix.Rotation(math.radians(sx * -68), 4, 'Y'), COAT, segs=10, r1=0.075, r2=0.062, depth=0.22)
        add_bm_part(bm, "cone", Matrix.Translation((sx * 0.38, -0.05, 0.61)) @ Matrix.Rotation(math.radians(sx * -46), 4, 'Y'), LEATHER, segs=10, r1=0.055, r2=0.044, depth=0.18)
        add_bm_part(bm, "sphere", Matrix.Translation((sx * 0.46, -0.08, 0.53)) @ Matrix.Diagonal((0.055, 0.065, 0.045, 1.0)), FROG, segs=10, rings=8, radius=1.0)

    # Legs (dark trousers + wrapped boots)
    for sx in (-1, 1):
        add_bm_part(bm, "cone", Matrix.Translation((sx * 0.10, 0, 0.24)), COAT, segs=10, r1=0.075, r2=0.085, depth=0.24)
        add_bm_part(bm, "cone", Matrix.Translation((sx * 0.10, 0.01, 0.09)), BOOT, segs=10, r1=0.058, r2=0.066, depth=0.16)
        add_bm_part(bm, "sphere", Matrix.Translation((sx * 0.10, -0.05, 0.03)) @ Matrix.Diagonal((0.062, 0.10, 0.038, 1.0)), BOOT, segs=10, rings=6, radius=1.0)

    # Paper shuriken star in right hand
    add_bm_part(bm, "cube", Matrix.Translation((-0.47, -0.14, 0.49)) @ Matrix.Rotation(math.radians(45), 4, 'Y') @ Matrix.Diagonal((0.12, 0.015, 0.12, 1.0)), STAR)

    mesh = bpy.data.meshes.new("Pepe_Body")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Pepe_Body", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(make_vcol_mat("Pepe_Mat", roughness=0.76))
    bind_mesh_to_rig(obj, arm, default_humanoid_weights)
    add_blink_and_shout_keys(obj, head_z=1.06, mouth_y=-0.16)

    # Glowing belt lantern attached to Hips
    bm_l = bmesh.new()
    add_bm_part(bm_l, "cone", Matrix.Translation((0.23, -0.06, 0.36)), (1.0, 0.72, 0.28, 1.0), segs=8, r1=0.045, r2=0.052, depth=0.12)
    m_l = bpy.data.meshes.new("Pepe_Lantern")
    bm_l.to_mesh(m_l)
    bm_l.free()
    o_l = bpy.data.objects.new("Pepe_Lantern", m_l)
    bpy.context.collection.objects.link(o_l)
    o_l.data.materials.append(make_mat("Pepe_Lantern_Glow", (1.0, 0.76, 0.32, 1.0), roughness=0.25, emissive_rgba=(1.0, 0.65, 0.18, 1.0), emissive_strength=2.2))
    bind_mesh_to_rig(o_l, arm, lambda co: {"Hips": 1.0})

    # Custom Pepe hunched relaxed select pose
    def pepe_pose(a, s):
        set_rot(a, "Hips", 6, -18, 0)
        set_rot(a, "Spine", -14 + s * 2, 8, 0)
        set_rot(a, "Chest", -10, 12, 0)
        set_rot(a, "Head", 16, -6 + s * 5, s * 2)
        set_rot(a, "UpperArm.R", -20 + s * 3, -15, 22)
        set_rot(a, "Forearm.R", -32, 0, 0)
        set_rot(a, "UpperArm.L", 10, 18, -14)
        set_rot(a, "Thigh.L", -14, 0, 10)
        set_rot(a, "Thigh.R", 12, 0, -10)

    customize_select_pose(arm, pepe_pose)
    export_char(arm, "pepe", "char-pepe.glb")


# =====================================================================
# 2. BONK — The Bat of Doom (char-bonk.glb)
# =====================================================================
def build_bonk():
    bpy.ops.wm.open_mainfile(filepath=TEMPLATE_BLEND)
    arm = bpy.data.objects["HeroRonin_Rig"]
    clear_ronin_meshes(keep_body=True)

    # Nick Bonk's right ear slightly & broaden shoulders/stance on HeroRonin_Body
    body = bpy.data.objects.get("HeroRonin_Body")
    if body:
        for v in body.data.vertices:
            # Slight scar / nick notch on right ear tip
            if v.co.x < -0.10 and v.co.z > 1.15:
                v.co.z -= 0.025
                v.co.x += 0.012

    bm = bmesh.new()
    ARMOUR = (0.14, 0.12, 0.11, 1.0)
    ARMOUR_TRIM = (0.24, 0.21, 0.18, 1.0)
    CRIMSON = (0.56, 0.12, 0.11, 1.0)
    CRIMSON_DARK = (0.38, 0.08, 0.08, 1.0)
    TROUSER = (0.12, 0.11, 0.11, 1.0)
    GOURD = (0.42, 0.24, 0.11, 1.0)

    # Dark samurai leather chestplate + shoulder pauldrons
    add_bm_part(bm, "cone", Matrix.Translation((0, 0, 0.62)), ARMOUR, segs=16, r1=0.21, r2=0.23, depth=0.38)
    add_bm_part(bm, "cone", Matrix.Translation((0, 0, 0.41)), ARMOUR_TRIM, segs=16, r1=0.25, r2=0.21, depth=0.16)
    for sx in (-1, 1):
        add_bm_part(bm, "sphere", Matrix.Translation((sx * 0.23, 0, 0.77)) @ Matrix.Diagonal((0.12, 0.11, 0.09, 1.0)), ARMOUR_TRIM, segs=12, rings=8, radius=1.0)
        # Wrapped dark gauntlets & leg wraps
        add_bm_part(bm, "cone", Matrix.Translation((sx * 0.34, -0.02, 0.62)) @ Matrix.Rotation(math.radians(sx * -45), 4, 'Y'), ARMOUR, segs=10, r1=0.068, r2=0.056, depth=0.18)
        add_bm_part(bm, "cone", Matrix.Translation((sx * 0.11, 0, 0.23)), TROUSER, segs=10, r1=0.082, r2=0.092, depth=0.24)
        add_bm_part(bm, "cone", Matrix.Translation((sx * 0.11, 0, 0.09)), ARMOUR, segs=10, r1=0.064, r2=0.072, depth=0.15)

    # Torn crimson neck scarf + waist sash + flowing trailing sash tails + hip gourd
    add_bm_part(bm, "sphere", Matrix.Translation((0, -0.01, 0.84)) @ Matrix.Diagonal((0.20, 0.18, 0.075, 1.0)), CRIMSON, segs=16, rings=8, radius=1.0)
    add_bm_part(bm, "cone", Matrix.Translation((0, 0, 0.49)), CRIMSON, segs=16, r1=0.228, r2=0.228, depth=0.085)
    add_bm_part(bm, "cube", Matrix.Translation((-0.14, 0.17, 0.34)) @ Matrix.Rotation(math.radians(24), 4, 'X') @ Matrix.Diagonal((0.12, 0.025, 0.36, 1.0)), CRIMSON_DARK)
    add_bm_part(bm, "cube", Matrix.Translation((0.10, -0.19, 0.31)) @ Matrix.Rotation(math.radians(-16), 4, 'X') @ Matrix.Diagonal((0.10, 0.022, 0.30, 1.0)), CRIMSON)
    add_bm_part(bm, "sphere", Matrix.Translation((-0.19, -0.11, 0.44)) @ Matrix.Diagonal((0.06, 0.06, 0.085, 1.0)), GOURD, segs=10, rings=8, radius=1.0)

    mesh = bpy.data.meshes.new("Bonk_Armour")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Bonk_Armour", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(make_vcol_mat("Bonk_Armour_Mat", roughness=0.72, metallic=0.14))
    bind_mesh_to_rig(obj, arm, default_humanoid_weights)

    # Huge chipped iron-banded wooden club-bat (parented to Staff bone!)
    bm_c = bmesh.new()
    WOOD = (0.30, 0.18, 0.10, 1.0)
    IRON = (0.24, 0.24, 0.26, 1.0)
    WRAP = (0.18, 0.14, 0.11, 1.0)
    add_bm_part(bm_c, "cone", Matrix.Translation((0, 0, 0.0)), WRAP, segs=10, r1=0.032, r2=0.038, depth=0.38)
    add_bm_part(bm_c, "cone", Matrix.Translation((0, 0, 0.52)), WOOD, segs=12, r1=0.042, r2=0.115, depth=0.72)
    add_bm_part(bm_c, "cone", Matrix.Translation((0, 0, 0.62)), IRON, segs=12, r1=0.102, r2=0.108, depth=0.07)
    add_bm_part(bm_c, "cone", Matrix.Translation((0, 0, 0.80)), IRON, segs=12, r1=0.116, r2=0.120, depth=0.07)
    # Iron studs around club head
    for i in range(6):
        ang = i * math.pi / 3.0
        mx = Matrix.Translation((math.cos(ang) * 0.115, math.sin(ang) * 0.115, 0.72)) @ Matrix.Rotation(ang, 4, 'Z') @ Matrix.Rotation(math.radians(90), 4, 'Y')
        add_bm_part(bm_c, "cone", mx, IRON, segs=6, r1=0.022, r2=0.005, depth=0.05)

    m_c = bpy.data.meshes.new("Bonk_Club")
    bm_c.to_mesh(m_c)
    bm_c.free()
    o_c = bpy.data.objects.new("Bonk_Club", m_c)
    bpy.context.collection.objects.link(o_c)
    o_c.data.materials.append(make_vcol_mat("Bonk_Club_Mat", roughness=0.68, metallic=0.22))
    o_c.parent = arm
    o_c.parent_type = 'BONE'
    o_c.parent_bone = 'Staff'
    o_c.location = (0, 0.08, 0)
    o_c.rotation_euler = (math.radians(-10), 0, 0)

    def bonk_pose(a, s):
        set_rot(a, "Hips", -4, 16, 0)
        set_rot(a, "Spine", 6 + s * 2, -10, 0)
        set_rot(a, "Chest", 4, -12, 0)
        set_rot(a, "Head", -6, 8 + s * 4, -4)
        set_rot(a, "UpperArm.R", -52 + s * 3, -34, 24)
        set_rot(a, "Forearm.R", -64, 0, 0)
        set_rot(a, "UpperArm.L", 14, 16, -24)
        set_rot(a, "Forearm.L", -36, 0, 0)
        set_rot(a, "Thigh.L", -16, 0, 12)
        set_rot(a, "Thigh.R", 14, 0, -12)

    customize_select_pose(arm, bonk_pose)
    export_char(arm, "bonk", "char-bonk.glb")


# =====================================================================
# 3. PENGU — The Cold Monk (char-pengu.glb)
# =====================================================================
def build_pengu():
    bpy.ops.wm.open_mainfile(filepath=TEMPLATE_BLEND)
    arm = bpy.data.objects["HeroRonin_Rig"]
    clear_ronin_meshes(keep_body=False)

    bm = bmesh.new()
    HEAD_BLK = (0.07, 0.08, 0.10, 1.0)
    BIB_WHT = (0.90, 0.89, 0.84, 1.0)
    GOLD_EAR = (0.92, 0.66, 0.16, 1.0)
    BEAK_DARK = (0.14, 0.13, 0.14, 1.0)
    BEAK_ORG = (0.76, 0.44, 0.24, 1.0)
    ROBE = (0.16, 0.17, 0.19, 1.0)
    ROBE_DARK = (0.10, 0.11, 0.13, 1.0)
    BEAD = (0.34, 0.22, 0.13, 1.0)
    BRASS = (0.64, 0.50, 0.24, 1.0)
    FLIPPER = (0.14, 0.15, 0.17, 1.0)

    # Emperor Penguin Head + golden ear patches + sharp beak
    add_bm_part(bm, "sphere", Matrix.Translation((0, -0.02, 1.08)) @ Matrix.Diagonal((0.155, 0.165, 0.155, 1.0)), HEAD_BLK, segs=18, rings=12, radius=1.0)
    # Creamy white chest bib & throat
    add_bm_part(bm, "sphere", Matrix.Translation((0, -0.07, 0.90)) @ Matrix.Diagonal((0.145, 0.13, 0.15, 1.0)), BIB_WHT, segs=16, rings=10, radius=1.0)
    # Golden-amber Emperor Penguin ear patches
    for sx in (-1, 1):
        add_bm_part(bm, "sphere", Matrix.Translation((sx * 0.125, -0.02, 1.03)) @ Matrix.Diagonal((0.045, 0.068, 0.075, 1.0)), GOLD_EAR, segs=10, rings=8, radius=1.0)
        # Calm dark eye + subtle glint
        add_bm_part(bm, "sphere", Matrix.Translation((sx * 0.075, -0.155, 1.11)) @ Matrix.Diagonal((0.022, 0.018, 0.022, 1.0)), (0.02, 0.02, 0.03, 1.0), segs=10, rings=8, radius=1.0)
    # Curved sharp emperor penguin beak (upper black + lower warm-orange)
    add_bm_part(bm, "cone", Matrix.Translation((0, -0.22, 1.085)) @ Matrix.Rotation(math.radians(-98), 4, 'X'), BEAK_DARK, segs=10, r1=0.042, r2=0.008, depth=0.17)
    add_bm_part(bm, "cone", Matrix.Translation((0, -0.205, 1.062)) @ Matrix.Rotation(math.radians(-92), 4, 'X'), BEAK_ORG, segs=10, r1=0.034, r2=0.008, depth=0.14)

    # Cowled monk hood framing the back & crown of the head
    add_bm_part(bm, "sphere", Matrix.Translation((0, 0.045, 1.10)) @ Matrix.Diagonal((0.20, 0.19, 0.19, 1.0)), ROBE_DARK, segs=16, rings=12, radius=1.0)
    add_bm_part(bm, "sphere", Matrix.Translation((0, 0.01, 0.84)) @ Matrix.Diagonal((0.24, 0.21, 0.11, 1.0)), ROBE_DARK, segs=16, rings=10, radius=1.0)

    # Layered heavy monk travelling robe (stout upright silhouette)
    add_bm_part(bm, "cone", Matrix.Translation((0, 0, 0.62)), ROBE, segs=18, r1=0.26, r2=0.22, depth=0.46)
    add_bm_part(bm, "cone", Matrix.Translation((0, 0, 0.28)), ROBE_DARK, segs=18, r1=0.32, r2=0.25, depth=0.40)
    # Waist rope sash + brass medallion
    add_bm_part(bm, "cone", Matrix.Translation((0, 0, 0.48)), BEAD, segs=16, r1=0.265, r2=0.265, depth=0.075)
    add_bm_part(bm, "sphere", Matrix.Translation((0, -0.255, 0.48)) @ Matrix.Diagonal((0.045, 0.025, 0.045, 1.0)), BRASS, segs=10, rings=8, radius=1.0)
    # Monk prayer bead bandolier across chest
    for i in range(7):
        t = i / 6.0
        bx = -0.14 + t * 0.28
        bz = 0.80 - t * 0.28
        add_bm_part(bm, "sphere", Matrix.Translation((bx, -0.21, bz)), BEAD, segs=8, rings=6, radius=0.026)

    # Wide monk sleeves + grey feathered flipper-hands
    for sx in (-1, 1):
        add_bm_part(bm, "cone", Matrix.Translation((sx * 0.26, -0.02, 0.70)) @ Matrix.Rotation(math.radians(sx * -62), 4, 'Y'), ROBE, segs=12, r1=0.10, r2=0.085, depth=0.24)
        add_bm_part(bm, "sphere", Matrix.Translation((sx * 0.42, -0.06, 0.56)) @ Matrix.Diagonal((0.075, 0.055, 0.055, 1.0)), FLIPPER, segs=10, rings=8, radius=1.0)

    # Sturdy webbed feet peeking beneath robe
    for sx in (-1, 1):
        add_bm_part(bm, "cone", Matrix.Translation((sx * 0.11, 0, 0.12)), ROBE_DARK, segs=10, r1=0.068, r2=0.078, depth=0.18)
        add_bm_part(bm, "sphere", Matrix.Translation((sx * 0.11, -0.06, 0.03)) @ Matrix.Diagonal((0.072, 0.11, 0.034, 1.0)), FLIPPER, segs=10, rings=6, radius=1.0)

    mesh = bpy.data.meshes.new("Pengu_Body")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Pengu_Body", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(make_vcol_mat("Pengu_Mat", roughness=0.74, metallic=0.06))
    bind_mesh_to_rig(obj, arm, default_humanoid_weights)
    add_blink_and_shout_keys(obj, head_z=1.08, mouth_y=-0.20)

    # Iron-tipped Frost Walking Staff (parented to Staff bone!)
    bm_s = bmesh.new()
    WOOD = (0.26, 0.22, 0.18, 1.0)
    IRON = (0.48, 0.56, 0.62, 1.0)
    add_bm_part(bm_s, "cone", Matrix.Translation((0, 0, 0.25)), WOOD, segs=10, r1=0.028, r2=0.032, depth=1.35)
    add_bm_part(bm_s, "cone", Matrix.Translation((0, 0, -0.46)), IRON, segs=10, r1=0.008, r2=0.034, depth=0.14)
    add_bm_part(bm_s, "cone", Matrix.Translation((0, 0, 0.94)), IRON, segs=10, r1=0.036, r2=0.044, depth=0.12)
    m_s = bpy.data.meshes.new("Pengu_Staff")
    bm_s.to_mesh(m_s)
    bm_s.free()
    o_s = bpy.data.objects.new("Pengu_Staff", m_s)
    bpy.context.collection.objects.link(o_s)
    o_s.data.materials.append(make_vcol_mat("Pengu_Staff_Mat", roughness=0.52, metallic=0.35))
    o_s.parent = arm
    o_s.parent_type = 'BONE'
    o_s.parent_bone = 'Staff'

    def pengu_pose(a, s):
        set_rot(a, "Hips", 0, -8, 0)
        set_rot(a, "Spine", 2 + s * 1.5, 4, 0)
        set_rot(a, "Chest", 2, 6, 0)
        set_rot(a, "Head", 0, -4 + s * 3, 0)
        set_rot(a, "UpperArm.R", -26 + s * 2, -12, 10)
        set_rot(a, "Forearm.R", -38, 0, 0)
        set_rot(a, "UpperArm.L", 4, 10, -10)
        set_rot(a, "Thigh.L", -6, 0, 4)
        set_rot(a, "Thigh.R", 6, 0, -4)

    customize_select_pose(arm, pengu_pose)
    export_char(arm, "pengu", "char-pengu.glb")


if __name__ == "__main__":
    build_pepe()
    build_bonk()
    build_pengu()
