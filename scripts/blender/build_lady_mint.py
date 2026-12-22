import os
import math
import bpy
import bmesh
from mathutils import Vector, Euler, Matrix

OUT_DIR = "/Users/apple/Documents/wan-shou-gu/art/characters/lady-mint"
TEX_DIR = os.path.join(OUT_DIR, "textures")
REV_DIR = "/Users/apple/Documents/wan-shou-gu/reviews/characters/lady_mint"
BLEND_OUT = os.path.join(OUT_DIR, "lady_mint_v002.blend")
GLB_OUT = "/Users/apple/Documents/wan-shou-gu/apps/web/public/models/lady-mint.glb"
RIG_SRC = "/Users/apple/Documents/wan-shou-gu/art/characters/popcat/popcat_v002.blend"

os.makedirs(TEX_DIR, exist_ok=True)
os.makedirs(REV_DIR, exist_ok=True)

robes_path = os.path.join(TEX_DIR, "lady_mint_robes_basecolor.png")
mask_path  = os.path.join(TEX_DIR, "lady_mint_mask_basecolor.png")
fan_path   = os.path.join(TEX_DIR, "lady_mint_fan_basecolor.png")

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

# Stretch HeroRonin_Rig subtly taller & slimmer (1.20x height, 0.86x width) for an elegant tall duelist silhouette!
arm.scale = (0.88, 0.88, 1.18)
bpy.context.view_layer.objects.active = arm
arm.select_set(True)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

def make_mat(name, tex_path, roughness=0.90, metallic=0.04, spec=0.08, emit_strength=0.0):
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

mat_robes = make_mat("Mat_LadyMint_Robes", robes_path, roughness=0.88, metallic=0.06, spec=0.10)
mat_mask  = make_mat("Mat_LadyMint_Mask",  mask_path,  roughness=0.36, metallic=0.68, spec=0.30, emit_strength=0.14)
mat_fan   = make_mat("Mat_LadyMint_Fan",   fan_path,   roughness=0.42, metallic=0.46, spec=0.24)

def set_smooth(obj):
    for p in obj.data.polygons:
        p.use_smooth = True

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
            w = math.exp(-((d - d0) / 0.12) ** 2)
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

# Read exact tall bone positions
hips_z  = arm.data.bones["Hips"].head_local.z
chest_z = arm.data.bones["Chest"].tail_local.z
head_c  = arm.data.bones["Head"].head_local.lerp(arm.data.bones["Head"].tail_local, 0.5)

# --- A) SLIM TALL DUELIST BODY, NARROW WAIST, LONG LEGS & POINTED SHOES (Z=0.0) ---
bm = bmesh.new()
# Sculpted hourglass/duelist torso (narrow waist, poised shoulders)
t_rings = 9
t_segs = 20
torso_verts = []
z_bot, z_top = hips_z - 0.04, chest_z + 0.04
for ri in range(t_rings):
    t = ri / (t_rings - 1)
    z = z_bot + t * (z_top - z_bot)
    # Narrow tapered waist around t = 0.35!
    waist_pinch = 1.0 - 0.34 * math.exp(-((t - 0.34) / 0.24) ** 2)
    rx = (0.165 + 0.03 * t) * waist_pinch
    ry = (0.125 + 0.015 * t) * waist_pinch
    rv = []
    for si in range(t_segs):
        a = (si / t_segs) * math.pi * 2
        rv.append(bm.verts.new((math.cos(a) * rx, math.sin(a) * ry, z)))
    torso_verts.append(rv)
for ri in range(t_rings - 1):
    for si in range(t_segs):
        sn = (si + 1) % t_segs
        bm.faces.new((torso_verts[ri][si], torso_verts[ri][sn], torso_verts[ri+1][sn], torso_verts[ri+1][si]))
bm.faces.new(list(reversed(torso_verts[0])))
bm.faces.new(torso_verts[-1])

# Slender neck & high imperial collar
bmesh.ops.create_cone(bm, cap_ends=False, cap_tris=False, segments=16, radius1=0.095, radius2=0.118, depth=0.13,
                      matrix=Matrix.Translation((0, 0.005, chest_z + 0.07)))

for sgn, side in ((1, 'L'), (-1, 'R')):
    sh = arm.data.bones[f"UpperArm.{side}"].head_local
    el = arm.data.bones[f"Forearm.{side}"].head_local
    wr = arm.data.bones[f"Hand.{side}"].head_local
    hd = arm.data.bones[f"Hand.{side}"].tail_local
    # Slim arms with graceful flared sleeve cuffs
    add_limb_capsule(bm, sh, el, 0.068, 0.076, 12, 5)
    add_limb_capsule(bm, el, wr, 0.058, 0.044, 12, 5)
    # Clenched duelist fist gripping the fan cleanly
    fist_c = wr.lerp(hd, 0.55)
    bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=1.0,
                              matrix=Matrix.Translation(fist_c) @ Matrix.Diagonal((0.052, 0.048, 0.058, 1.0)))
    thumb_c = fist_c + Vector((-sgn * 0.032, -0.028, 0.008))
    bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=6, radius=1.0,
                              matrix=Matrix.Translation(thumb_c) @ Matrix.Diagonal((0.022, 0.028, 0.022, 1.0)))

    th = arm.data.bones[f"Thigh.{side}"].head_local
    kn = arm.data.bones[f"Shin.{side}"].head_local
    ak = arm.data.bones[f"Foot.{side}"].head_local
    # Long, slender legs
    add_limb_capsule(bm, th, kn, 0.078, 0.058, 12, 5)
    add_limb_capsule(bm, kn, Vector((ak.x, ak.y, 0.07)), 0.052, 0.042, 12, 5)
    # Pointed wuxia shoes clearly visible under the robe hem, soles flat on Z = 0.00!
    shoe_len = 0.23
    shoe_pts = [
        (ak.x, ak.y + 0.05, 0.045, 0.048, 0.044),
        (ak.x, ak.y - 0.04, 0.042, 0.048, 0.040),
        (ak.x, ak.y - 0.13, 0.032, 0.032, 0.028),
        (ak.x, ak.y - 0.19, 0.024, 0.010, 0.014),  # sharp upturned pointed toe!
    ]
    s_rings = []
    for sx, sy_p, sz, rw, rh in shoe_pts:
        rv = []
        for si in range(10):
            a = (si / 10) * math.pi * 2
            vx = sx + math.cos(a) * rw
            vz = max(0.0, sz + math.sin(a) * rh)
            rv.append(bm.verts.new((vx, sy_p, vz)))
        s_rings.append(rv)
    for ri in range(len(s_rings) - 1):
        for si in range(10):
            sn = (si + 1) % 10
            bm.faces.new((s_rings[ri][si], s_rings[ri][sn], s_rings[ri+1][sn], s_rings[ri+1][si]))
    bm.faces.new(list(reversed(s_rings[0])))
    bm.faces.new(s_rings[-1])

me_body = bpy.data.meshes.new("LadyMint_Body")
bm.to_mesh(me_body)
bm.free()
obj_body = bpy.data.objects.new("LadyMint_Body", me_body)
bpy.context.collection.objects.link(obj_body)
obj_body.data.materials.append(mat_robes)

# --- B) ELEGANT LONG ROBE, PLEATED BLACK COLLAR MANTLE & GOLD OBI ---
bm_robe = bmesh.new()
# Structured black pleated shoulder collar with gold trim (refined width, not bulky)
m_rings = []
for ri in range(5):
    t = ri / 4.0
    z = (chest_z + 0.06) - t * 0.20
    rx = 0.125 + t * 0.19
    ry = 0.115 + t * 0.08
    rv = []
    for si in range(24):
        a = (si / 24) * math.pi * 2
        rv.append(bm_robe.verts.new((math.cos(a) * rx, math.sin(a) * ry, z - 0.05 * max(0, math.sin(a)) * t)))
    m_rings.append(rv)
for ri in range(4):
    for si in range(24):
        sn = (si + 1) % 24
        bm_robe.faces.new((m_rings[ri][si], m_rings[ri][sn], m_rings[ri+1][sn], m_rings[ri+1][si]))

# Long flowing narrow-waisted crimson battle robe (Z: 0.11..hips+0.10) with high front slit revealing pointed shoes!
sk_rings = []
for ri in range(7):
    t = ri / 6.0
    z = (hips_z + 0.09) - t * (hips_z - 0.02)
    rx = 0.145 + t * 0.135
    ry = 0.118 + t * 0.105
    rv = []
    for si in range(26):
        a = (si / 26) * math.pi * 2
        # Clean arched front slit so her pointed shoes peek out clearly!
        slit = 0.24 * t if (math.sin(a) < -0.68 and t > 0.25) else 0.0
        px = math.cos(a) * rx
        py = math.sin(a) * ry + (0.07 * t if math.sin(a) > 0 else 0.0)
        rv.append(bm_robe.verts.new((px, py, z + slit)))
    sk_rings.append(rv)
for ri in range(6):
    for si in range(26):
        sn = (si + 1) % 26
        bm_robe.faces.new((sk_rings[ri][si], sk_rings[ri][sn], sk_rings[ri+1][sn], sk_rings[ri+1][si]))

# Slim cinching obi sash at narrow waist
bmesh.ops.create_cone(bm_robe, cap_ends=False, cap_tris=False, segments=20, radius1=0.148, radius2=0.140, depth=0.12,
                      matrix=Matrix.Translation((0, 0, hips_z + 0.09)))

me_robe = bpy.data.meshes.new("LadyMint_Robes")
bm_robe.to_mesh(me_robe)
bm_robe.free()
obj_robe = bpy.data.objects.new("LadyMint_Robes", me_robe)
bpy.context.collection.objects.link(obj_robe)
obj_robe.data.materials.append(mat_robes)

sol = obj_robe.modifiers.new("Solidify", "SOLIDIFY")
sol.thickness = 0.014
sub = obj_robe.modifiers.new("Subsurf", "SUBSURF")
sub.levels = 1
sub.render_levels = 1
bpy.context.view_layer.objects.active = obj_robe
bpy.ops.object.modifier_apply(modifier="Solidify")
bpy.ops.object.modifier_apply(modifier="Subsurf")

# --- C) SLIM HEAD, OBSIDIAN TOPKNOT & TWIN GOLDEN HAIRPINS ---
bm_head = bmesh.new()
bmesh.ops.create_uvsphere(bm_head, u_segments=20, v_segments=14, radius=1.0,
                          matrix=Matrix.Translation((0, 0.01, head_c.z)) @ Matrix.Diagonal((0.132, 0.142, 0.155, 1.0)))
bmesh.ops.create_uvsphere(bm_head, u_segments=14, v_segments=10, radius=1.0,
                          matrix=Matrix.Translation((0, 0.05, head_c.z + 0.18)) @ Matrix.Diagonal((0.074, 0.074, 0.072, 1.0)))
for sgn in (-1, 1):
    bmesh.ops.create_cone(bm_head, cap_ends=True, cap_tris=False, segments=8, radius1=0.009, radius2=0.007, depth=0.32,
                          matrix=Matrix.Translation((0, 0.05, head_c.z + 0.18)) @ Euler((0.0, math.radians(sgn * 60), 0.0), 'XYZ').to_matrix().to_4x4())
me_head = bpy.data.meshes.new("LadyMint_Head")
bm_head.to_mesh(me_head)
bm_head.free()
obj_head = bpy.data.objects.new("LadyMint_Head", me_head)
bpy.context.collection.objects.link(obj_head)
obj_head.data.materials.append(mat_robes)

# --- D) CONTOURED 3D GOLDEN MASK (CURVED FACE, CHEEKBONES, NOSE RIDGE, NARROW EYE SLITS, CHIN!) ---
bm_mask = bmesh.new()
bmesh.ops.create_uvsphere(bm_mask, u_segments=26, v_segments=18, radius=1.0)
for v in bm_mask.verts:
    x, y, z = v.co.x, v.co.y, v.co.z
    if y > 0.25:
        y = 0.25
    # Wrap mask around the face curve (higher curvature around temples & slender tapered chin!)
    jaw_taper = 1.0 - 0.38 * max(0.0, -z) ** 1.1
    px = x * 0.128 * jaw_taper
    # True curved face contour wrapping back along X^2
    wrap_back = 0.055 * (x * x)
    py = -0.145 + wrap_back + y * 0.048
    pz = head_c.z + z * 0.146
    # Sculpted aristocratic nose bridge & tip
    if y < -0.15 and abs(x) < 0.22 and -0.25 < z < 0.35:
        nose_w = 1.0 - abs(x) / 0.22
        nose_h = 1.0 - abs(z + 0.02) / 0.36
        py -= 0.032 * (nose_w ** 1.4) * max(0.0, nose_h)
    # Subtle cheekbone planes & brow overhang
    if y < -0.15 and 0.16 < z < 0.42:
        py -= 0.014 * (1.0 - abs(x) * 0.35)
    # Recessed eye socket indents so eye slits sit inside real facial depth!
    for sgn in (-1, 1):
        d_eye = math.hypot((x - sgn * 0.38) * 1.4, (z - 0.12) * 2.8)
        if y < -0.15 and d_eye < 0.34:
            py += 0.014 * (1.0 - d_eye / 0.34)
    # Subtle chin contour
    if y < -0.15 and z < -0.55 and abs(x) < 0.35:
        py -= 0.012 * (1.0 - abs(x) / 0.35)
    v.co = Vector((px, py, pz))

me_mask = bpy.data.meshes.new("LadyMint_Mask")
bm_mask.to_mesh(me_mask)
bm_mask.free()
obj_mask = bpy.data.objects.new("LadyMint_Mask", me_mask)
bpy.context.collection.objects.link(obj_mask)
obj_mask.data.materials.append(mat_mask)

uv_m = obj_mask.data.uv_layers.new(name="UVMap")
for poly in obj_mask.data.polygons:
    for li in poly.loop_indices:
        v = obj_mask.data.vertices[obj_mask.data.loops[li].vertex_index].co
        u = 0.5 + (v.x / 0.26)
        vv = 0.52 + ((v.z - head_c.z) / 0.28)
        uv_m.data[li].uv = (max(0.02, min(0.98, u)), max(0.02, min(0.98, vv)))

obj_mask.shape_key_add(name="Basis", from_mix=False)
sk_blink = obj_mask.shape_key_add(name="blink", from_mix=False)
sk_shout = obj_mask.shape_key_add(name="shout", from_mix=False)
for i, v in enumerate(obj_mask.data.vertices):
    if v.co.x < -0.01:
        sk_shout.data[i].co = v.co + Vector((-0.016, -0.010, -0.008))
    if head_c.z - 0.02 < v.co.z < head_c.z + 0.06:
        sk_blink.data[i].co = v.co + Vector((0, 0.003, -0.006))
sk_blink.value = 0.0
sk_shout.value = 0.0

# --- E) LARGER COIN-EDGED WAR FAN FIRMLY GRIPPED IN RIGHT FIST & VISIBLE FROM FRONT! ---
bm_fan = bmesh.new()
# Fan handle grip dead-center in fist (0,0,0)
bmesh.ops.create_cone(bm_fan, cap_ends=True, cap_tris=False, segments=8, radius1=0.017, radius2=0.022, depth=0.15,
                      matrix=Matrix.Translation((0, 0, 0.0)))
# Large dramatic 130-deg pleated silk fan arc (radius 0.52 m!) with raised dark ribs
ribs = 14
r_in, r_out = 0.06, 0.52
arc_rad = math.radians(130)
for i in range(ribs):
    a0 = -arc_rad * 0.5 + (i / ribs) * arc_rad
    a1 = -arc_rad * 0.5 + ((i + 1) / ribs) * arc_rad
    z_pleat = 0.016 if (i % 2 == 0) else -0.016
    v0 = bm_fan.verts.new((math.sin(a0) * r_in,  0.0,     math.cos(a0) * r_in + 0.05))
    v1 = bm_fan.verts.new((math.sin(a1) * r_in,  0.0,     math.cos(a1) * r_in + 0.05))
    v2 = bm_fan.verts.new((math.sin(a1) * r_out, z_pleat, math.cos(a1) * r_out + 0.05))
    v3 = bm_fan.verts.new((math.sin(a0) * r_out, -z_pleat, math.cos(a0) * r_out + 0.05))
    bm_fan.faces.new((v0, v1, v2, v3))
# Gleaming golden coin-blade discs rimming the outer arc!
for i in range(9):
    a = -arc_rad * 0.46 + (i / 8.0) * (arc_rad * 0.92)
    cx = math.sin(a) * (r_out + 0.022)
    cz = math.cos(a) * (r_out + 0.022) + 0.05
    bmesh.ops.create_cone(bm_fan, cap_ends=True, cap_tris=False, segments=10, radius1=0.050, radius2=0.050, depth=0.012,
                          matrix=Matrix.Translation((cx, 0.0, cz)) @ Euler((math.pi / 2, 0, 0), 'XYZ').to_matrix().to_4x4())

me_fan = bpy.data.meshes.new("LadyMint_Fan_R")
bm_fan.to_mesh(me_fan)
bm_fan.free()
obj_fan = bpy.data.objects.new("LadyMint_Fan_R", me_fan)
bpy.context.collection.objects.link(obj_fan)
obj_fan.data.materials.append(mat_fan)

sol_f = obj_fan.modifiers.new("Solidify", "SOLIDIFY")
sol_f.thickness = 0.008
bpy.context.view_layer.objects.active = obj_fan
bpy.ops.object.modifier_apply(modifier="Solidify")

uv_f = obj_fan.data.uv_layers.new(name="UVMap")
for poly in obj_fan.data.polygons:
    for li in poly.loop_indices:
        v = obj_fan.data.vertices[obj_fan.data.loops[li].vertex_index].co
        rad = math.hypot(v.x, v.z - 0.05)
        u = 0.5 + (v.x / 1.12)
        vv = min(0.98, max(0.02, rad / 0.58))
        uv_f.data[li].uv = (u, vv)
set_smooth(obj_fan)

hb = arm.data.bones["Hand.R"]
hand_len = (hb.tail_local - hb.head_local).length
obj_fan.parent = arm
obj_fan.parent_type = 'BONE'
obj_fan.parent_bone = "Hand.R"
# Grip sits dead-center inside right fist; fan opens forward & upward clearly visible from front!
obj_fan.location = Vector((0.0, -hand_len * 0.45, 0.0))
obj_fan.rotation_euler = Euler((math.radians(-18), math.radians(-12), math.radians(16)), 'XYZ')

# UVs
def uv_cyl_band(me, z0, z1, v0, v1):
    uv_l = me.uv_layers.new(name="UVMap") if not me.uv_layers else me.uv_layers.active
    dz = max(1e-4, z1 - z0)
    for poly in me.polygons:
        for li in poly.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            ang = (math.atan2(v.x, -v.y) / (2.0 * math.pi)) + 0.5
            t = min(1.0, max(0.0, (v.z - z0) / dz))
            uv_l.data[li].uv = (ang, v0 + t * (v1 - v0))

uv_cyl_band(obj_body.data, 0.0, chest_z + 0.14, 0.02, 0.58)
uv_cyl_band(obj_robe.data, 0.10, chest_z + 0.08, 0.34, 0.96)
uv_cyl_band(obj_head.data, head_c.z - 0.18, head_c.z + 0.28, 0.04, 0.22)

for o in (obj_body, obj_robe, obj_head, obj_mask):
    set_smooth(o)
    add_rig_mod(o)

auto_weight_by_bones(obj_body)
auto_weight_by_bones(obj_robe, {"Hips", "Spine", "Spine.001", "Chest", "Shoulder.L", "Shoulder.R", "UpperArm.L", "UpperArm.R", "Thigh.L", "Thigh.R"})
for o in (obj_head, obj_mask):
    vg = o.vertex_groups.new(name="Head")
    vg.add([v.index for v in o.data.vertices], 1.0, 'REPLACE')

# --- F) POSE `select_pose` WITH FAN HELD PROUDLY VISIBLE FROM FRONT + 3 FAN-ATTACK CLIPS (19 TOTAL) ---
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='POSE')

def add_or_replace_clip(name, keyframes):
    for tr in list(arm.animation_data.nla_tracks):
        if tr.name == name:
            arm.animation_data.nla_tracks.remove(tr)
    if name in bpy.data.actions:
        bpy.data.actions.remove(bpy.data.actions[name])
    act = bpy.data.actions.new(name)
    arm.animation_data.action = act
    for frame, pose_fn in keyframes:
        bpy.context.scene.frame_set(frame)
        for pb in arm.pose.bones:
            pb.location = (0, 0, 0)
            pb.rotation_mode = 'XYZ'
            pb.rotation_euler = (0, 0, 0)
            pb.scale = (1, 1, 1)
        pose_fn(arm.pose.bones)
        for pb in arm.pose.bones:
            pb.keyframe_insert(data_path="location", frame=frame)
            pb.keyframe_insert(data_path="rotation_euler", frame=frame)
    tr = arm.animation_data.nla_tracks.new()
    tr.name = name
    tr.strips.new(name, 1, act)

# Regal duelist select_pose: right arm raised forward-right presenting the open coin fan clearly!
def mint_select(pb, breath=0.0):
    pb["Chest"].rotation_euler = (math.radians(-2 + breath * 1.5), math.radians(-10), 0)
    pb["Head"].rotation_euler  = (math.radians(3), math.radians(10), 0)
    pb["UpperArm.R"].rotation_euler = (math.radians(-58), math.radians(-16), math.radians(24))
    pb["Forearm.R"].rotation_euler  = (math.radians(-52), 0, math.radians(-16))
    pb["Hand.R"].rotation_euler     = (math.radians(12), math.radians(10), 0)
    pb["UpperArm.L"].rotation_euler = (math.radians(10), math.radians(12), math.radians(-18))
    pb["Forearm.L"].rotation_euler  = (math.radians(-32), 0, math.radians(16))

add_or_replace_clip("select_pose", [
    (1,  lambda pb: mint_select(pb, 0.0)),
    (25, lambda pb: mint_select(pb, 1.0)),
    (50, lambda pb: mint_select(pb, 0.0)),
])

def fsh_wind(pb):
    pb["Chest"].rotation_euler = (0, math.radians(-32), 0)
    pb["UpperArm.R"].rotation_euler = (math.radians(-48), math.radians(-38), math.radians(52))
    pb["Forearm.R"].rotation_euler  = (math.radians(-35), 0, 0)
    pb["UpperArm.L"].rotation_euler = (math.radians(-22), math.radians(18), math.radians(-28))
def fsh_slash(pb):
    pb["Hips"].location = (0, -0.05, 0)
    pb["Chest"].rotation_euler = (math.radians(12), math.radians(44), 0)
    pb["UpperArm.R"].rotation_euler = (math.radians(-82), math.radians(36), math.radians(-42))
    pb["Forearm.R"].rotation_euler  = (math.radians(-18), 0, math.radians(-22))
    pb["UpperArm.L"].rotation_euler = (math.radians(24), math.radians(20), math.radians(-45))
add_or_replace_clip("fan_slash_high", [(1, fsh_wind), (12, fsh_slash), (24, fsh_wind)])

def fsl_low(pb):
    pb["Hips"].location = (0, -0.22, 0)
    pb["Hips"].rotation_euler = (math.radians(22), math.radians(36), 0)
    pb["Thigh.L"].rotation_euler = (math.radians(-72), 0, 0)
    pb["Shin.L"].rotation_euler  = (math.radians(92), 0, 0)
    pb["Thigh.R"].rotation_euler = (math.radians(-58), 0, 0)
    pb["Shin.R"].rotation_euler  = (math.radians(82), 0, 0)
    pb["UpperArm.R"].rotation_euler = (math.radians(-34), math.radians(42), math.radians(-32))
    pb["Forearm.R"].rotation_euler  = (math.radians(-20), 0, 0)
add_or_replace_clip("fan_sweep_low", [(1, fsh_wind), (12, fsl_low), (24, fsh_wind)])

def fcs_raise(pb):
    pb["Hips"].location = (0, -0.05, 0)
    pb["Chest"].rotation_euler = (math.radians(-12), math.radians(-18), 0)
    pb["Head"].rotation_euler  = (math.radians(-8), math.radians(14), 0)
    pb["UpperArm.R"].rotation_euler = (math.radians(-116), math.radians(-18), math.radians(26))
    pb["Forearm.R"].rotation_euler  = (math.radians(-34), 0, math.radians(-18))
    pb["UpperArm.L"].rotation_euler = (math.radians(-54), math.radians(28), math.radians(-38))
    pb["Forearm.L"].rotation_euler  = (math.radians(-42), 0, 0)
def fcs_burst(pb):
    pb["Hips"].location = (0, -0.09, 0)
    pb["Chest"].rotation_euler = (math.radians(16), math.radians(28), 0)
    pb["UpperArm.R"].rotation_euler = (math.radians(-68), math.radians(48), math.radians(-52))
    pb["Forearm.R"].rotation_euler  = (math.radians(-14), 0, 0)
    pb["UpperArm.L"].rotation_euler = (math.radians(-42), math.radians(-24), math.radians(-56))
add_or_replace_clip("fan_coin_storm", [(1, fcs_raise), (14, fcs_burst), (28, fcs_raise)])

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
print(f"LADY MINT V2 | tris={total_tris} | size={os.path.getsize(GLB_OUT)/1024:.1f} KB | clips={len(arm.animation_data.nla_tracks)}")

# Render front, 3/4 & fan_coin_storm with ground floor!
scene = bpy.context.scene
scene.render.engine = 'BLENDER_EEVEE'
scene.render.resolution_x = 640
scene.render.resolution_y = 640
world = bpy.data.worlds.new("ReviewWorld")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.16, 0.17, 0.21, 1.0)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.85
scene.world = world

bpy.ops.mesh.primitive_plane_add(size=4.5, location=(0, 0, 0.0))
floor = bpy.context.active_object
fmat = bpy.data.materials.new("FloorMat")
fmat.use_nodes = True
fmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.24, 0.25, 0.28, 1.0)
fmat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.95
floor.data.materials.append(fmat)

sun_d = bpy.data.lights.new("KeySun", "SUN")
sun_d.energy = 3.2
sun = bpy.data.objects.new("KeySun", sun_d)
sun.rotation_euler = (0.72, 0.25, -0.45)
scene.collection.objects.link(sun)
rim_d = bpy.data.lights.new("RimPt", "POINT")
rim_d.energy = 115.0
rim = bpy.data.objects.new("RimPt", rim_d)
rim.location = (1.6, 2.2, 2.2)
scene.collection.objects.link(rim)

cam_d = bpy.data.cameras.new("RevCam")
cam = bpy.data.objects.new("RevCam", cam_d)
scene.collection.objects.link(cam)
scene.camera = cam
cam_d.lens = 50

def look_at(cam_obj, target):
    cam_obj.rotation_euler = (target - cam_obj.location).to_track_quat('-Z', 'Y').to_euler()

for vname, loc, clip_name, fr in [
    ("v2_front",     (0.0, -2.65, 0.92),   "select_pose",    10),
    ("v2_3quarter",  (1.85, -1.95, 0.98),  "select_pose",    10),
    ("v2_fan_storm", (1.65, -2.05, 1.02),  "fan_coin_storm", 2),
]:
    arm.animation_data.action = bpy.data.actions.get(clip_name)
    bpy.context.scene.frame_set(fr)
    bpy.context.view_layer.update()
    cam.location = Vector(loc)
    look_at(cam, Vector((0.0, 0.0, 0.80)))
    scene.render.filepath = os.path.join(REV_DIR, f"lady_mint_{vname}.png")
    bpy.ops.render.render(write_still=True)

print("LADY MINT V2 RENDERS DONE")
