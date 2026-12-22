import os
import math
import bpy
import bmesh
from mathutils import Vector, Euler, Matrix

OUT_DIR = "/Users/apple/Documents/wan-shou-gu/art/characters/night-crane"
TEX_DIR = os.path.join(OUT_DIR, "textures")
REV_DIR = "/Users/apple/Documents/wan-shou-gu/reviews/characters/night_crane"
BLEND_OUT = os.path.join(OUT_DIR, "night_crane_v002.blend")
GLB_OUT = "/Users/apple/Documents/wan-shou-gu/apps/web/public/models/night-crane.glb"
RIG_SRC = "/Users/apple/Documents/wan-shou-gu/art/characters/popcat/popcat_v002.blend"

os.makedirs(TEX_DIR, exist_ok=True)
os.makedirs(REV_DIR, exist_ok=True)

outfit_path = os.path.join(TEX_DIR, "night_crane_outfit_basecolor.png")
mask_path   = os.path.join(TEX_DIR, "night_crane_mask_basecolor.png")
gear_path   = os.path.join(TEX_DIR, "night_crane_gear_basecolor.png")

# Load proven HeroRonin_Rig & strip old meshes
bpy.ops.wm.open_mainfile(filepath=RIG_SRC)
arm = bpy.data.objects["HeroRonin_Rig"]
for obj in list(bpy.data.objects):
    if obj != arm:
        bpy.data.objects.remove(obj, do_unlink=True)
for m in list(bpy.data.materials):
    bpy.data.materials.remove(m, do_unlink=True)
for me in list(bpy.data.meshes):
    bpy.data.meshes.remove(me, do_unlink=True)

arm.animation_data.action = None
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='POSE')
for pb in arm.pose.bones:
    pb.location = (0, 0, 0)
    pb.rotation_euler = (0, 0, 0)
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.scale = (1, 1, 1)
bpy.ops.object.mode_set(mode='OBJECT')

def make_mat(name, tex_path, roughness=0.94, metallic=0.0, spec=0.06, emit_strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex_node = nt.nodes.new("ShaderNodeTexImage")
    tex_node.image = bpy.data.images.load(tex_path)
    nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = spec
    if emit_strength > 0 and "Emission Color" in bsdf.inputs:
        nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emit_strength
    return mat

mat_outfit = make_mat("Mat_NightCrane_Outfit", outfit_path, roughness=0.95, spec=0.05)
mat_mask   = make_mat("Mat_NightCrane_Mask",   mask_path,   roughness=0.58, spec=0.14, emit_strength=0.16)
mat_gear   = make_mat("Mat_NightCrane_Gear",   gear_path,   roughness=0.72, metallic=0.18, spec=0.16)

def set_smooth(obj):
    for p in obj.data.polygons:
        p.use_smooth = True

def assign_uv_box_band(me, v_min, v_max):
    uv_layer = me.uv_layers.new(name="UVMap") if not me.uv_layers else me.uv_layers.active
    verts = me.vertices
    zs = [v.co.z for v in verts]
    z0, z1 = (min(zs), max(zs)) if zs else (0.0, 1.0)
    dz = max(1e-4, z1 - z0)
    for poly in me.polygons:
        for li in poly.loop_indices:
            v = verts[me.loops[li].vertex_index].co
            ang = (math.atan2(v.x, -v.y) / (2.0 * math.pi)) + 0.5
            vt = v_min + ((v.z - z0) / dz) * (v_max - v_min)
            uv_layer.data[li].uv = (ang, vt)

def add_rig_mod(obj):
    obj.parent = arm
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm

def auto_weight_by_bones(obj, allowed_bones=None):
    bones = [b for b in arm.data.bones if b.use_deform and (allowed_bones is None or b.name in allowed_bones)]
    for b in bones:
        if b.name not in obj.vertex_groups:
            obj.vertex_groups.new(name=b.name)
    for v in obj.data.vertices:
        p = v.co
        scored = []
        for b in bones:
            a, c = b.head_local, b.tail_local
            ab = c - a
            ab_len2 = ab.length_squared
            t = max(0.0, min(1.0, (p - a).dot(ab) / ab_len2)) if ab_len2 > 1e-6 else 0.0
            closest = a + ab * t
            d = (p - closest).length
            if (b.name.endswith('.L') and p.x < -0.02) or (b.name.endswith('.R') and p.x > 0.02):
                d += 0.45
            scored.append((d, b.name))
        scored.sort(key=lambda x: x[0])
        top = scored[:3]
        d0 = top[0][0]
        ws = []
        for d, name in top:
            w = math.exp(-((d - d0) / 0.11) ** 2)
            if w > 0.04:
                ws.append((name, w))
        tot = sum(w for _, w in ws) or 1.0
        for name, w in ws:
            obj.vertex_groups[name].add([v.index], w / tot, 'REPLACE')

def add_limb_capsule(target_bm, p0, p1, r0, r1, segs=12, rings=5):
    axis = p1 - p0
    if axis.length < 1e-4:
        return
    z_dir = axis.normalized()
    ref = Vector((0, 1, 0)) if abs(z_dir.y) < 0.9 else Vector((1, 0, 0))
    x_dir = z_dir.cross(ref).normalized()
    y_dir = z_dir.cross(x_dir).normalized()
    ring_verts = []
    for ri in range(rings + 1):
        t = ri / rings
        r = r0 * (1 - t) + r1 * t
        c = p0.lerp(p1, t)
        rv = []
        for si in range(segs):
            a = (si / segs) * math.pi * 2
            rv.append(target_bm.verts.new(c + (x_dir * math.cos(a) + y_dir * math.sin(a)) * r))
        ring_verts.append(rv)
    for ri in range(rings):
        for si in range(segs):
            sn = (si + 1) % segs
            target_bm.faces.new((ring_verts[ri][si], ring_verts[ri][sn], ring_verts[ri+1][sn], ring_verts[ri+1][si]))
    target_bm.faces.new(list(reversed(ring_verts[0])))
    target_bm.faces.new(ring_verts[-1])

# --- A) BODY, THICKER ARMS/SHOULDERS, BIG READABLE FISTS & FLAT GROUNDED BOOTS (Z=0.0) ---
bm = bmesh.new()
# Sturdy warrior torso matching Doge/Pepe proportions (Z: 0.42..0.94)
bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=14, radius=1.0)
for v in bm.verts:
    nx, ny, nz = v.co.x, v.co.y, v.co.z
    w_scale = 0.24 if nz > 0 else 0.185
    d_scale = 0.165 if nz > 0 else 0.14
    v.co = Vector((nx * w_scale, ny * d_scale, 0.68 + nz * 0.26))

for sgn, side in ((1, 'L'), (-1, 'R')):
    sh = arm.data.bones[f"UpperArm.{side}"].head_local
    el = arm.data.bones[f"Forearm.{side}"].head_local
    wr = arm.data.bones[f"Hand.{side}"].head_local
    hd = arm.data.bones[f"Hand.{side}"].tail_local
    # Thicker shoulders & sturdy wrapped forearms
    add_limb_capsule(bm, sh + Vector((-sgn * 0.02, 0, 0.01)), el, 0.088, 0.072, 12, 5)
    add_limb_capsule(bm, el, wr, 0.070, 0.058, 12, 5)
    # Bigger, readable clenched fist with thumb & curled finger block!
    fist_c = wr.lerp(hd, 0.55)
    bmesh.ops.create_uvsphere(
        bm, u_segments=12, v_segments=8, radius=1.0,
        matrix=Matrix.Translation(fist_c) @ Matrix.Diagonal((0.068, 0.064, 0.074, 1.0))
    )
    # Sculpted thumb wrapping inward over grip
    thumb_c = fist_c + Vector((-sgn * 0.042, -0.036, 0.012))
    bmesh.ops.create_uvsphere(
        bm, u_segments=8, v_segments=6, radius=1.0,
        matrix=Matrix.Translation(thumb_c) @ Matrix.Diagonal((0.030, 0.036, 0.028, 1.0))
    )

    th = arm.data.bones[f"Thigh.{side}"].head_local
    kn = arm.data.bones[f"Shin.{side}"].head_local
    ak = arm.data.bones[f"Foot.{side}"].head_local
    # Grounded stance: thighs & shins carry full weight cleanly down to Z = 0.0!
    add_limb_capsule(bm, th, kn, 0.105, 0.078, 12, 5)
    add_limb_capsule(bm, kn, Vector((ak.x, ak.y, 0.08)), 0.068, 0.056, 12, 5)
    # Flat-soled tabi boot resting firmly on Z = 0.00!
    boot_m = Matrix.Translation((ak.x, ak.y - 0.045, 0.045)) @ Matrix.Diagonal((0.112, 0.195, 0.090, 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=boot_m)
    for bv in ret["verts"]:
        if bv.co.z < 0.02:
            bv.co.z = 0.00  # perfectly flat sole on floor line!
        elif bv.co.y < ak.y - 0.08:
            bv.co.z -= 0.022  # tapered toe box

me_body = bpy.data.meshes.new("NightCrane_Body")
bm.to_mesh(me_body)
bm.free()
obj_body = bpy.data.objects.new("NightCrane_Body", me_body)
bpy.context.collection.objects.link(obj_body)
obj_body.data.materials.append(mat_outfit)

# --- B) SMALLER HOOD (0.84x scale matching Doge/Pepe!) ---
bm_hood = bmesh.new()
bmesh.ops.create_uvsphere(bm_hood, u_segments=20, v_segments=14, radius=1.0)
for v in bm_hood.verts:
    x, y, z = v.co.x, v.co.y, v.co.z
    rx = 0.178 * (1.0 - 0.14 * max(0, z))
    ry = 0.188
    rz = 0.172
    px = x * rx
    py = y * ry + (0.075 * max(0, z) if y > 0 else -0.015 * max(0, z))
    pz = 1.075 + z * rz + (0.04 * max(0, y) * max(0, z))
    if y < -0.52 and abs(x) < 0.62 and -0.45 < z < 0.45:
        py += 0.035
    v.co = Vector((px, py, pz))
me_hood = bpy.data.meshes.new("NightCrane_Hood")
bm_hood.to_mesh(me_hood)
bm_hood.free()
obj_hood = bpy.data.objects.new("NightCrane_Hood", me_hood)
bpy.context.collection.objects.link(obj_hood)
obj_hood.data.materials.append(mat_outfit)

# --- C) 2-LAYER RAGGED FEATHERED CAPE & SPLIT LOWER CLOAK (<= 10k tris!) ---
bm_cloak = bmesh.new()
def add_feather_cape_layer(z_top, z_bot, rx0, rx1, ry0, ry1, jag_amp, phase_off, segs=26):
    rings = 5
    rlist = []
    for ri in range(rings):
        t = ri / (rings - 1)
        z = z_top - t * (z_top - z_bot)
        rx = rx0 + t * (rx1 - rx0)
        ry = ry0 + t * (ry1 - ry0)
        rv = []
        for si in range(segs):
            a = (si / segs) * math.pi * 2
            # Sharp ragged feather-tip hem on bottom 2 rings
            jag = (-jag_amp * abs(math.sin(a * 7 + phase_off)) * (t ** 1.6))
            back_dip = -0.10 * max(0.0, math.sin(a)) * t
            px = math.cos(a) * rx
            py = math.sin(a) * ry + (0.045 * t if math.sin(a) > 0 else 0.0)
            rv.append(bm_cloak.verts.new((px, py, z + jag + back_dip)))
        rlist.append(rv)
    for ri in range(rings - 1):
        for si in range(segs):
            sn = (si + 1) % segs
            bm_cloak.faces.new((rlist[ri][si], rlist[ri][sn], rlist[ri+1][sn], rlist[ri+1][si]))

# Layer 1 (upper shorter feathered capelet) + Layer 2 (lower longer ragged feather cape)
add_feather_cape_layer(0.95, 0.72, 0.16, 0.40, 0.15, 0.28, 0.055, 0.0, 26)
add_feather_cape_layer(0.91, 0.60, 0.17, 0.37, 0.16, 0.27, 0.068, 0.85, 26)

# Split tattered lower assassin coat flaps (Z: 0.22..0.58)
flap_rings = []
for ri in range(5):
    t = ri / 4.0
    z = 0.58 - t * 0.36
    rx = 0.21 + t * 0.11
    ry = 0.17 + t * 0.10
    rv = []
    for si in range(22):
        a = (si / 22) * math.pi * 2
        jag = (-0.045 * abs(math.sin(a * 5)) if ri == 4 else 0.0)
        z_off = 0.14 * t if (math.sin(a) < -0.74 and t > 0.35) else 0.0
        px = math.cos(a) * rx
        py = math.sin(a) * ry + (0.05 * t if math.sin(a) > 0 else 0.0)
        rv.append(bm_cloak.verts.new((px, py, z + jag + z_off)))
    flap_rings.append(rv)
for ri in range(4):
    for si in range(22):
        sn = (si + 1) % 22
        bm_cloak.faces.new((flap_rings[ri][si], flap_rings[ri][sn], flap_rings[ri+1][sn], flap_rings[ri+1][si]))

me_cloak = bpy.data.meshes.new("NightCrane_Cloak")
bm_cloak.to_mesh(me_cloak)
bm_cloak.free()
obj_cloak = bpy.data.objects.new("NightCrane_Cloak", me_cloak)
bpy.context.collection.objects.link(obj_cloak)
obj_cloak.data.materials.append(mat_outfit)

sol = obj_cloak.modifiers.new("Solidify", "SOLIDIFY")
sol.thickness = 0.015
sub = obj_cloak.modifiers.new("Subsurf", "SUBSURF")
sub.levels = 1
sub.render_levels = 1
bpy.context.view_layer.objects.active = obj_cloak
bpy.ops.object.modifier_apply(modifier="Solidify")
bpy.ops.object.modifier_apply(modifier="Subsurf")

# --- D) 1.8x LONGER, SHARPER, CURVED-DOWN IVORY CRANE BEAK MASK ---
bm_mask = bmesh.new()
bmesh.ops.create_uvsphere(bm_mask, u_segments=22, v_segments=14, radius=1.0)
for v in bm_mask.verts:
    x, y, z = v.co.x, v.co.y, v.co.z
    if y > 0.16:
        y = 0.16
    # Reduced head/mask width to match smaller hood
    px = x * 0.132 * (1.0 - 0.18 * max(0, -z))
    py = -0.125 + y * 0.072
    pz = 1.07 + z * 0.126
    # 1.8x longer, razor-sharp, gently downward-curved crane beak!
    if y < -0.12 and z < 0.24:
        beak_w = max(0.0, 1.0 - abs(x) / 0.56)
        beak_h = max(0.0, 1.0 - abs(z + 0.24) / 0.64)
        beak_pull = (beak_w ** 1.35) * (beak_h ** 1.15)
        py -= beak_pull * 0.285          # ~1.8x longer projection!
        pz -= (beak_pull ** 1.4) * 0.095 # subtle predatory downward hook!
        px *= (1.0 - beak_pull * 0.66)   # sharp tapered crane bill!
    if y < -0.22 and 0.18 < z < 0.48:
        py -= 0.020 * (1.0 - abs(x) * 0.5)
    v.co = Vector((px, py, pz))

me_mask = bpy.data.meshes.new("NightCrane_Mask")
bm_mask.to_mesh(me_mask)
bm_mask.free()
obj_mask = bpy.data.objects.new("NightCrane_Mask", me_mask)
bpy.context.collection.objects.link(obj_mask)
obj_mask.data.materials.append(mat_mask)

uv_m = obj_mask.data.uv_layers.new(name="UVMap")
for poly in obj_mask.data.polygons:
    for li in poly.loop_indices:
        v = obj_mask.data.vertices[obj_mask.data.loops[li].vertex_index].co
        u = 0.5 + (v.x / 0.28)
        vv = 0.52 + ((v.z - 1.05) / 0.28)
        uv_m.data[li].uv = (max(0.02, min(0.98, u)), max(0.02, min(0.98, vv)))

obj_mask.shape_key_add(name="Basis", from_mix=False)
sk_blink = obj_mask.shape_key_add(name="blink", from_mix=False)
sk_shout = obj_mask.shape_key_add(name="shout", from_mix=False)
for i, v in enumerate(obj_mask.data.vertices):
    if v.co.z < 1.03 and v.co.y < -0.18:
        sk_shout.data[i].co = v.co + Vector((0, -0.014, -0.016))
    if 1.05 < v.co.z < 1.13 and abs(v.co.x) > 0.03:
        sk_blink.data[i].co = v.co + Vector((0, 0.004, -0.007))
sk_blink.value = 0.0
sk_shout.value = 0.0

# --- E) SHINOBI GEAR (Belt, cross-strap, pouches) ---
bm_gear = bmesh.new()
bmesh.ops.create_cone(bm_gear, cap_ends=False, cap_tris=False, segments=18, radius1=0.215, radius2=0.205, depth=0.075, matrix=Matrix.Translation((0, 0, 0.57)))
bmesh.ops.create_cube(bm_gear, size=1.0, matrix=Matrix.Translation((0, -0.155, 0.74)) @ Euler((0.08, 0.62, 0), 'XYZ').to_matrix().to_4x4() @ Matrix.Diagonal((0.05, 0.025, 0.42, 1.0)))
for sx in (-0.20, 0.20):
    bmesh.ops.create_cube(bm_gear, size=1.0, matrix=Matrix.Translation((sx, -0.04, 0.54)) @ Matrix.Diagonal((0.075, 0.06, 0.11, 1.0)))
me_gear = bpy.data.meshes.new("NightCrane_Gear")
bm_gear.to_mesh(me_gear)
bm_gear.free()
obj_gear = bpy.data.objects.new("NightCrane_Gear", me_gear)
bpy.context.collection.objects.link(obj_gear)
obj_gear.data.materials.append(mat_gear)
assign_uv_box_band(obj_gear.data, 0.55, 0.95)

# --- F) REVERSE-GRIP CURVED BLADES FIRMLY INSIDE BOTH FISTS (ZERO FLOATING!) ---
def make_reverse_blade(name, side):
    sgn = 1 if side == 'L' else -1
    bm_w = bmesh.new()
    # Leather-wrapped grip centered at (0,0,0) right inside the clenched fist!
    bmesh.ops.create_cone(bm_w, cap_ends=True, cap_tris=False, segments=10, radius1=0.021, radius2=0.023, depth=0.18, matrix=Matrix.Translation((0, 0, 0.0)))
    # Crossguard ring at bottom of fist (reverse grip!)
    bmesh.ops.create_cube(bm_w, size=1.0, matrix=Matrix.Translation((0, 0, -0.095)) @ Matrix.Diagonal((0.052, 0.068, 0.018, 1.0)))
    # Curved razor talon blade sweeping BACKWARD & OUTWARD from bottom of fist in reverse grip!
    pts = [
        Vector((0.0, 0.0, -0.10)),
        Vector((sgn * 0.02, 0.04, -0.22)),
        Vector((sgn * 0.05, 0.11, -0.34)),
        Vector((sgn * 0.07, 0.20, -0.43)),
    ]
    for i in range(len(pts) - 1):
        p0, p1 = pts[i], pts[i + 1]
        mid = (p0 + p1) * 0.5
        d = p1 - p0
        rot = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        w_thick = 0.052 * (1.0 - i * 0.26)
        bmesh.ops.create_cube(bm_w, size=1.0, matrix=Matrix.Translation(mid) @ rot @ Matrix.Diagonal((0.011, w_thick, d.length * 1.08, 1.0)))

    me_w = bpy.data.meshes.new(name)
    bm_w.to_mesh(me_w)
    bm_w.free()
    obj_w = bpy.data.objects.new(name, me_w)
    bpy.context.collection.objects.link(obj_w)
    obj_w.data.materials.append(mat_gear)
    uv_w = obj_w.data.uv_layers.new(name="UVMap")
    for poly in obj_w.data.polygons:
        for li in poly.loop_indices:
            v = obj_w.data.vertices[obj_w.data.loops[li].vertex_index].co
            is_blade = v.z < -0.10
            uv_w.data[li].uv = (0.5, 0.14 if is_blade else 0.78)
    set_smooth(obj_w)

    # Parent directly to Hand bone so grip sits dead-center inside the fist!
    hb = arm.data.bones[f"Hand.{side}"]
    hand_len = (hb.tail_local - hb.head_local).length
    obj_w.parent = arm
    obj_w.parent_type = 'BONE'
    obj_w.parent_bone = f"Hand.{side}"
    # Bone-parent space origin is at bone TAIL; shift -0.45*hand_len back along bone Y to center of fist!
    obj_w.location = Vector((0.0, -hand_len * 0.45, 0.0))
    obj_w.rotation_euler = Euler((math.radians(84), 0.0, math.radians(sgn * 14)), 'XYZ')
    return obj_w

make_reverse_blade("NightCrane_Blade_L", "L")
make_reverse_blade("NightCrane_Blade_R", "R")

# Clean UVs
uv_b = obj_body.data.uv_layers.new(name="UVMap")
for poly in obj_body.data.polygons:
    for li in poly.loop_indices:
        v = obj_body.data.vertices[obj_body.data.loops[li].vertex_index].co
        ang = (math.atan2(v.x, -v.y) / (2.0 * math.pi)) + 0.5
        if v.z < 0.10:
            vt = 0.42
        elif v.z < 0.34:
            vt = 0.04 + ((v.z - 0.10) / 0.24) * 0.22
        else:
            vt = 0.34 + min(1.0, max(0.0, (v.z - 0.34) / 0.60)) * 0.28
        uv_b.data[li].uv = (ang, vt)
assign_uv_box_band(obj_hood.data, 0.34, 0.60)

uv_c = obj_cloak.data.uv_layers.new(name="UVMap")
for poly in obj_cloak.data.polygons:
    for li in poly.loop_indices:
        v = obj_cloak.data.vertices[obj_cloak.data.loops[li].vertex_index].co
        ang = (math.atan2(v.x, -v.y) / (2.0 * math.pi)) + 0.5
        if v.z >= 0.58:
            vt = 0.68 + min(1.0, max(0.0, (v.z - 0.58) / 0.38)) * 0.30
        else:
            vt = 0.30 + min(1.0, max(0.0, (v.z - 0.16) / 0.44)) * 0.34
        uv_c.data[li].uv = (ang, vt)

for o in (obj_body, obj_hood, obj_cloak, obj_mask, obj_gear):
    set_smooth(o)
    add_rig_mod(o)

auto_weight_by_bones(obj_body)
auto_weight_by_bones(obj_cloak, {"Hips", "Spine", "Spine.001", "Chest", "Shoulder.L", "Shoulder.R", "UpperArm.L", "UpperArm.R", "Thigh.L", "Thigh.R"})
auto_weight_by_bones(obj_gear, {"Hips", "Spine", "Spine.001", "Chest"})
for o in (obj_mask, obj_hood):
    vg = o.vertex_groups.new(name="Head")
    vg.add([v.index for v in o.data.vertices], 1.0, 'REPLACE')

# --- G) TRUE LOW `stealth_crouch` CLIP (knees bent, torso low, right hand forward with blade, head down) ---
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='POSE')
for tr in list(arm.animation_data.nla_tracks):
    if tr.name == "stealth_crouch":
        arm.animation_data.nla_tracks.remove(tr)
if "stealth_crouch" in bpy.data.actions:
    bpy.data.actions.remove(bpy.data.actions["stealth_crouch"])

act_sc = bpy.data.actions.new("stealth_crouch")
arm.animation_data.action = act_sc
for pb in arm.pose.bones:
    pb.location = (0, 0, 0)
    pb.rotation_mode = 'XYZ'
    pb.rotation_euler = (0, 0, 0)
    pb.scale = (1, 1, 1)

def pose_stealth_crouch(phase=0.0):
    pb = arm.pose.bones
    bob = math.sin(phase) * 0.02
    pb["Hips"].location = (0.0, -0.26 + bob, 0.0)
    pb["Hips"].rotation_euler = (math.radians(32), 0.0, 0.0)
    pb["Spine"].rotation_euler = (math.radians(22), 0.0, 0.0)
    pb["Chest"].rotation_euler = (math.radians(14), math.radians(-12), 0.0)
    pb["Head"].rotation_euler = (math.radians(-46), math.radians(10 + math.sin(phase) * 5), 0.0)
    # Deep stalker crouch legs (left leg forward, right leg braced back)
    pb["Thigh.L"].rotation_euler = (math.radians(-86), math.radians(14), math.radians(8))
    pb["Shin.L"].rotation_euler  = (math.radians(108), 0.0, 0.0)
    pb["Foot.L"].rotation_euler  = (math.radians(-22), 0.0, 0.0)
    pb["Thigh.R"].rotation_euler = (math.radians(-58), math.radians(-16), math.radians(-10))
    pb["Shin.R"].rotation_euler  = (math.radians(96), 0.0, 0.0)
    pb["Foot.R"].rotation_euler  = (math.radians(-32), 0.0, 0.0)
    # Right arm thrust FORWARD poised with reverse-grip blade, left arm pulled back for balance!
    pb["UpperArm.R"].rotation_euler = (math.radians(-62), math.radians(-18), math.radians(26))
    pb["Forearm.R"].rotation_euler  = (math.radians(-48), 0.0, math.radians(-20))
    pb["UpperArm.L"].rotation_euler = (math.radians(22), math.radians(16), math.radians(-42))
    pb["Forearm.L"].rotation_euler  = (math.radians(-52), 0.0, math.radians(18))

for f, ph in ((1, 0.0), (20, math.pi), (40, math.pi * 2)):
    bpy.context.scene.frame_set(f)
    pose_stealth_crouch(ph)
    for pb in arm.pose.bones:
        pb.keyframe_insert(data_path="location", frame=f)
        pb.keyframe_insert(data_path="rotation_euler", frame=f)

tr = arm.animation_data.nla_tracks.new()
tr.name = "stealth_crouch"
tr.strips.new("stealth_crouch", 1, act_sc)
arm.animation_data.action = None
bpy.ops.object.mode_set(mode='OBJECT')

total_tris = 0
for o in bpy.data.objects:
    if o.type == 'MESH':
        o.data.calc_loop_triangles()
        total_tris += len(o.data.loop_triangles)

bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
for o in bpy.data.objects:
    o.select_set(o.type in {'ARMATURE', 'MESH'})
bpy.ops.export_scene.gltf(
    filepath=GLB_OUT,
    export_format='GLB',
    use_selection=True,
    export_image_format='JPEG',
    export_image_quality=86,
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
    export_animations=True,
    export_nla_strips=True,
    export_morph=True,
    export_apply=False,
)
print(f"NIGHT CRANE V2 | tris={total_tris} | size={os.path.getsize(GLB_OUT)/1024:.1f} KB | clips={len(arm.animation_data.nla_tracks)}")

# Render front, 3/4, crouch with ground plane so we confirm grounded feet!
scene = bpy.context.scene
scene.render.engine = 'BLENDER_EEVEE'
scene.render.resolution_x = 640
scene.render.resolution_y = 640
world = bpy.data.worlds.new("ReviewWorld")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.16, 0.18, 0.22, 1.0)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.85
scene.world = world

bpy.ops.mesh.primitive_plane_add(size=4.0, location=(0, 0, 0.0))
floor = bpy.context.active_object
fmat = bpy.data.materials.new("FloorMat")
fmat.use_nodes = True
fmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.24, 0.26, 0.30, 1.0)
fmat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.95
floor.data.materials.append(fmat)

sun_d = bpy.data.lights.new("KeySun", "SUN")
sun_d.energy = 3.2
sun = bpy.data.objects.new("KeySun", sun_d)
sun.rotation_euler = (0.72, 0.25, -0.45)
scene.collection.objects.link(sun)
rim_d = bpy.data.lights.new("RimPt", "POINT")
rim_d.energy = 110.0
rim = bpy.data.objects.new("RimPt", rim_d)
rim.location = (1.6, 2.2, 1.9)
scene.collection.objects.link(rim)

cam_d = bpy.data.cameras.new("RevCam")
cam = bpy.data.objects.new("RevCam", cam_d)
scene.collection.objects.link(cam)
scene.camera = cam
cam_d.lens = 50

def look_at(cam_obj, target):
    cam_obj.rotation_euler = (target - cam_obj.location).to_track_quat('-Z', 'Y').to_euler()

for vname, loc, clip_name in [
    ("v2_front",    (0.0, -2.35, 0.78),   "select_pose"),
    ("v2_3quarter", (1.65, -1.75, 0.84),  "select_pose"),
    ("v2_crouch",   (1.55, -1.75, 0.65),  "stealth_crouch"),
]:
    arm.animation_data.action = bpy.data.actions.get(clip_name)
    bpy.context.scene.frame_set(10)
    bpy.context.view_layer.update()
    cam.location = Vector(loc)
    look_at(cam, Vector((0.0, 0.0, 0.66 if vname != "v2_crouch" else 0.50)))
    scene.render.filepath = os.path.join(REV_DIR, f"night_crane_{vname}.png")
    bpy.ops.render.render(write_still=True)
print("NIGHT CRANE V2 RENDERS DONE")
