import math
import os
import random
import bpy
import numpy as np

OUT_DIR = "/Users/apple/Documents/wan-shou-gu/art/environment/textures"
WEB_TEX_DIR = "/Users/apple/Documents/wan-shou-gu/apps/web/public/textures/env"
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(WEB_TEX_DIR, exist_ok=True)


def save_rgba(arr_rgba_01: np.ndarray, paths: list[str]):
    """Save a (H, W, 4) float32 array in [0, 1] (top-down image coords) as PNG via bpy.data.images."""
    h, w, _ = arr_rgba_01.shape
    # Blender images are bottom-to-top, so flip vertically
    flipped = np.flipud(np.clip(arr_rgba_01, 0.0, 1.0)).astype(np.float32)
    img = bpy.data.images.new("_tmp_env_tex", width=w, height=h, alpha=True)
    img.pixels.foreach_set(flipped.ravel())
    img.file_format = "PNG"
    for p in paths:
        img.filepath_raw = p
        img.save()
    bpy.data.images.remove(img)


def save_rgb(arr_rgb_01: np.ndarray, paths: list[str]):
    h, w, _ = arr_rgb_01.shape
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[..., :3] = arr_rgb_01
    save_rgba(rgba, paths)


def save_gray(arr_01: np.ndarray, paths: list[str]):
    h, w = arr_01.shape
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[..., 0] = arr_01
    rgba[..., 1] = arr_01
    rgba[..., 2] = arr_01
    save_rgba(rgba, paths)


def tileable_fbm(w: int, h: int, seed: int = 1, octaves: int = 5, base_freq: int = 4) -> np.ndarray:
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 0.5
    total_amp = 0.0
    for oct_i in range(octaves):
        fx = base_freq * (2 ** oct_i)
        fy = max(2, int(fx * h / w))
        grid = rng.random((fy, fx), dtype=np.float32)
        y_coords = np.linspace(0, fy, h, endpoint=False, dtype=np.float32)
        x_coords = np.linspace(0, fx, w, endpoint=False, dtype=np.float32)
        y0 = np.floor(y_coords).astype(np.int32) % fy
        x0 = np.floor(x_coords).astype(np.int32) % fx
        y1 = (y0 + 1) % fy
        x1 = (x0 + 1) % fx
        ty = y_coords - np.floor(y_coords)
        tx = x_coords - np.floor(x_coords)
        ty = ty * ty * (3.0 - 2.0 * ty)
        tx = tx * tx * (3.0 - 2.0 * tx)

        v00 = grid[y0[:, None], x0[None, :]]
        v10 = grid[y0[:, None], x1[None, :]]
        v01 = grid[y1[:, None], x0[None, :]]
        v11 = grid[y1[:, None], x1[None, :]]

        top = v00 * (1.0 - tx[None, :]) + v10 * tx[None, :]
        bot = v01 * (1.0 - tx[None, :]) + v11 * tx[None, :]
        val = top * (1.0 - ty[:, None]) + bot * ty[:, None]

        acc += val * amp
        total_amp += amp
        amp *= 0.5
    return np.clip(acc / total_amp, 0.0, 1.0)


def paint_lance_leaf(rgba, cx, cy, angle_deg, length, width, col_rgb):
    """Vectorized painterly lance leaf into (H, W, 4) float32 array (top-down coords)."""
    H, W, _ = rgba.shape
    rad = math.radians(angle_deg)
    dx, dy = math.cos(rad), math.sin(rad)
    px, py = -dy, dx

    # Bounding box for speed
    x_min = max(0, int(min(cx, cx + dx * length) - width - 6))
    x_max = min(W, int(max(cx, cx + dx * length) + width + 6))
    y_min = max(0, int(min(cy, cy + dy * length) - width - 6))
    y_max = min(H, int(max(cy, cy + dy * length) + width + 6))
    if x_max <= x_min or y_max <= y_min:
        return

    yy, xx = np.mgrid[y_min:y_max, x_min:x_max].astype(np.float32)
    rx = xx - cx
    ry = yy - cy
    along = (rx * dx + ry * dy) / max(1.0, length)
    across = np.abs(rx * px + ry * py)

    valid = (along >= 0.0) & (along <= 1.0)
    half_w = np.sin(np.clip(along, 0.0, 1.0) * math.pi) * (1.0 - 0.28 * np.clip(along, 0.0, 1.0)) * width
    mask = valid & (across <= half_w)
    if not np.any(mask):
        return

    # Subtle midrib highlight + tip brightening
    midrib = np.clip(1.0 - across / 2.2, 0.0, 1.0) * 0.14
    tip_glow = np.clip(along, 0.0, 1.0) * 0.10
    sub = rgba[y_min:y_max, x_min:x_max]
    sub[mask, 0] = np.clip(col_rgb[0] + midrib[mask] + tip_glow[mask], 0.0, 1.0)
    sub[mask, 1] = np.clip(col_rgb[1] + midrib[mask] + tip_glow[mask], 0.0, 1.0)
    sub[mask, 2] = np.clip(col_rgb[2] + midrib[mask] * 0.5, 0.0, 1.0)
    sub[mask, 3] = 1.0


def paint_line(rgba, x0, y0, x1, y1, radius, col_rgb, alpha=1.0):
    H, W, _ = rgba.shape
    x_min = max(0, int(min(x0, x1) - radius - 2))
    x_max = min(W, int(max(x0, x1) + radius + 2))
    y_min = max(0, int(min(y0, y1) - radius - 2))
    y_max = min(H, int(max(y0, y1) + radius + 2))
    if x_max <= x_min or y_max <= y_min:
        return
    yy, xx = np.mgrid[y_min:y_max, x_min:x_max].astype(np.float32)
    vx, vy = x1 - x0, y1 - y0
    l2 = max(1e-5, vx * vx + vy * vy)
    t = np.clip(((xx - x0) * vx + (yy - y0) * vy) / l2, 0.0, 1.0)
    dist = np.hypot(xx - (x0 + t * vx), yy - (y0 + t * vy))
    mask = dist <= radius
    if not np.any(mask):
        return
    sub = rgba[y_min:y_max, x_min:x_max]
    sub[mask, 0] = col_rgb[0]
    sub[mask, 1] = col_rgb[1]
    sub[mask, 2] = col_rgb[2]
    sub[mask, 3] = np.maximum(sub[mask, 3], alpha)


def paint_disk(rgba, cx, cy, rx, ry, col_rgb, alpha=1.0):
    H, W, _ = rgba.shape
    x_min = max(0, int(cx - rx - 2))
    x_max = min(W, int(cx + rx + 2))
    y_min = max(0, int(cy - ry - 2))
    y_max = min(H, int(cy + ry + 2))
    if x_max <= x_min or y_max <= y_min:
        return
    yy, xx = np.mgrid[y_min:y_max, x_min:x_max].astype(np.float32)
    d = ((xx - cx) / max(1.0, rx)) ** 2 + ((yy - cy) / max(1.0, ry)) ** 2
    mask = d <= 1.0
    if not np.any(mask):
        return
    sub = rgba[y_min:y_max, x_min:x_max]
    sub[mask, 0] = col_rgb[0]
    sub[mask, 1] = col_rgb[1]
    sub[mask, 2] = col_rgb[2]
    sub[mask, 3] = np.maximum(sub[mask, 3], alpha)


def make_stone_moss_textures():
    """Clean warm light-grey stone with subtle hairline cracks and fine grain; soft moss ONLY on the top edge band (v > 0.85) so stones & cliffs NEVER look like camouflage."""
    W = H = 1024
    rng = np.random.default_rng(777)
    n_coarse = tileable_fbm(W, H, seed=111, octaves=4, base_freq=4)
    n_med = tileable_fbm(W, H, seed=222, octaves=4, base_freq=10)
    n_fine = tileable_fbm(W, H, seed=333, octaves=3, base_freq=28)
    grit = rng.normal(0.0, 0.018, (H, W)).astype(np.float32)

    # Subtle hairline stone cracks (much thinner & gentler than before)
    num_pts = 28
    pts_x = rng.random(num_pts, dtype=np.float32)
    pts_y = rng.random(num_pts, dtype=np.float32)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    u = xx / W
    v = yy / H
    d1 = np.full((H, W), 10.0, dtype=np.float32)
    d2 = np.full((H, W), 10.0, dtype=np.float32)
    for i in range(num_pts):
        dx = np.abs(u - pts_x[i])
        dx = np.minimum(dx, 1.0 - dx)
        dy = np.abs(v - pts_y[i])
        dy = np.minimum(dy, 1.0 - dy)
        dist = np.hypot(dx, dy)
        swap = dist < d1
        d2 = np.where(swap, d1, np.minimum(d2, dist))
        d1 = np.where(swap, dist, d1)

    edge_dist = d2 - d1
    crack_mask = np.clip(1.0 - (edge_dist + (n_med - 0.5) * 0.006) * 95.0, 0.0, 1.0)

    # Clean, cohesive warm light-grey stone palette (zero blotchy high-contrast spots!)
    stone_dark = np.array([154, 150, 142], dtype=np.float32) / 255.0
    stone_mid = np.array([178, 173, 164], dtype=np.float32) / 255.0
    stone_light = np.array([198, 193, 184], dtype=np.float32) / 255.0

    t = np.clip(n_coarse * 0.35 + n_med * 0.35 + n_fine * 0.30 + grit, 0.0, 1.0)
    rgb = np.where(
        t[..., None] < 0.5,
        stone_dark + (stone_mid - stone_dark) * (t[..., None] * 2.0),
        stone_mid + (stone_light - stone_mid) * ((t[..., None] - 0.5) * 2.0),
    )
    # Gentle hairline crack shading
    rgb *= 1.0 - crack_mask[..., None] * 0.22

    # Soft moss ONLY in the top edge strip (image top y < 145 -> UV v > 0.86), ZERO blotches in stone body!
    v_top = np.linspace(1.0, 0.0, H, dtype=np.float32)[:, None]
    edge_moss = np.clip((v_top - 0.86 + (n_med - 0.5) * 0.06) * 10.0, 0.0, 1.0)

    moss_dark = np.array([78, 108, 52], dtype=np.float32) / 255.0
    moss_bright = np.array([112, 138, 68], dtype=np.float32) / 255.0
    moss_col = moss_dark + (moss_bright - moss_dark) * np.clip(n_fine + grit * 0.5, 0.0, 1.0)[..., None]

    rgb = rgb * (1.0 - edge_moss[..., None]) + moss_col * edge_moss[..., None]
    save_rgb(rgb, [os.path.join(OUT_DIR, "env_stone_moss_albedo.png")])

    rough = np.clip(0.86 + n_fine * 0.10 + edge_moss * 0.05, 0.0, 1.0)
    save_gray(rough, [os.path.join(OUT_DIR, "env_stone_moss_rough.png")])

    bump = np.clip(n_coarse * 0.20 + n_med * 0.35 + n_fine * 0.45 + grit - crack_mask * 0.30, 0.0, 1.0)
    save_gray(bump, [os.path.join(OUT_DIR, "env_stone_moss_bump.png")])


def make_wood_roof_atlas():
    W = H = 1024
    half = 512
    albedo = np.zeros((H, W, 3), dtype=np.float32)
    rough = np.full((H, W), 0.78, dtype=np.float32)
    bump = np.full((H, W), 0.5, dtype=np.float32)

    # 1. Bottom-left (UV u: 0..0.5, v: 0..0.5): Cedar Wood Planks
    grain = tileable_fbm(half, half, seed=401, octaves=5, base_freq=4)
    grain_v = tileable_fbm(half, half // 4, seed=405, octaves=4, base_freq=8)
    grain_v = np.repeat(grain_v, 4, axis=0)
    xs = np.arange(half, dtype=np.float32)[None, :]
    ys = np.arange(half, dtype=np.float32)[:, None]
    plank_idx = np.floor(xs / 64.0)
    plank_seam = np.clip(1.0 - np.abs((xs % 64.0) - 2.0) * 0.45, 0.0, 1.0)
    plank_tint = ((plank_idx * 37.0) % 7.0) / 7.0 * 0.14 - 0.07

    wood_dark = np.array([72, 48, 32], dtype=np.float32) / 255.0
    wood_light = np.array([128, 88, 56], dtype=np.float32) / 255.0
    wt = np.clip(grain_v * 0.70 + grain * 0.30 + plank_tint, 0.0, 1.0)
    wood_rgb = wood_dark + (wood_light - wood_dark) * wt[..., None]
    wood_rgb *= 1.0 - plank_seam[..., None] * 0.45

    albedo[half:, :half] = wood_rgb
    rough[half:, :half] = 0.72 + grain_v * 0.16
    bump[half:, :half] = 0.55 + (grain_v - 0.5) * 0.35 - plank_seam * 0.38

    # 2. Bottom-right (UV u: 0.5..1, v: 0..0.5): Curved Dark-Slate Chinese Roof Tiles
    tn = tileable_fbm(half, half, seed=502, octaves=4, base_freq=6)
    rib = 0.5 + 0.5 * np.cos((xs / half) * 16.0 * 2.0 * math.pi)
    row_phase = (ys / half * 12.0) % 1.0
    row_shadow = np.clip((row_phase - 0.82) / 0.18, 0.0, 1.0)

    tile_dark = np.array([44, 52, 60], dtype=np.float32) / 255.0
    tile_light = np.array([96, 106, 118], dtype=np.float32) / 255.0
    tt = np.clip(rib * 0.65 + tn * 0.35, 0.0, 1.0)
    tile_rgb = tile_dark + (tile_light - tile_dark) * tt[..., None]
    tile_rgb *= 1.0 - row_shadow[..., None] * 0.48
    tile_moss = np.clip((1.0 - rib) * (tn - 0.45) * 2.2, 0.0, 0.55)
    tile_rgb = tile_rgb * (1.0 - tile_moss[..., None]) + (np.array([86, 108, 56], dtype=np.float32) / 255.0) * tile_moss[..., None]

    albedo[half:, half:] = tile_rgb
    rough[half:, half:] = 0.58 + (1.0 - rib) * 0.22
    bump[half:, half:] = 0.25 + rib * 0.65 - row_shadow * 0.28

    # 3. Top-left (UV u: 0..0.5, v: 0.5..1): Warm Shoji Lattice Window
    paper_n = tileable_fbm(half, half, seed=603, octaves=4, base_freq=8)
    shoji_rgb = (np.array([250, 208, 128], dtype=np.float32) / 255.0) * (0.88 + paper_n[..., None] * 0.16)
    frame_col = np.array([66, 44, 28], dtype=np.float32) / 255.0
    grid_mask = np.zeros((half, half), dtype=np.float32)
    grid_mask[:24, :] = 1.0
    grid_mask[-24:, :] = 1.0
    grid_mask[:, :24] = 1.0
    grid_mask[:, -24:] = 1.0
    for gx in range(1, 4):
        cx = int(gx * half / 4)
        grid_mask[:, cx - 7 : cx + 7] = 1.0
    for gy in range(1, 6):
        cy = int(gy * half / 6)
        grid_mask[cy - 6 : cy + 6, :] = 1.0

    shoji_rgb = shoji_rgb * (1.0 - grid_mask[..., None]) + frame_col * grid_mask[..., None]
    albedo[:half, :half] = shoji_rgb
    rough[:half, :half] = 0.45 + grid_mask * 0.35
    bump[:half, :half] = 0.45 + grid_mask * 0.35

    # 4. Top-right (UV u: 0.5..1, v: 0.5..1): Sage-Cream Banner Linen (no text or logos)
    fn = tileable_fbm(half, half, seed=704, octaves=4, base_freq=10)
    weave = 0.5 + 0.5 * np.sin(xs * 0.9) * np.sin(ys * 0.9)
    linen_base = (np.array([188, 176, 148], dtype=np.float32) / 255.0) * (0.86 + fn[..., None] * 0.18 + weave[..., None] * 0.06)
    border_m = ((ys < 48) | (ys > half - 48) | (xs < 28) | (xs > half - 28)).astype(np.float32)
    teal_trim = (np.array([58, 98, 86], dtype=np.float32) / 255.0) * (0.9 + fn[..., None] * 0.15)
    linen_rgb = linen_base * (1.0 - border_m[..., None]) + teal_trim * border_m[..., None]

    albedo[:half, half:] = linen_rgb
    rough[:half, half:] = 0.88
    bump[:half, half:] = 0.48 + weave * 0.12

    save_rgb(albedo, [os.path.join(OUT_DIR, "env_wood_roof_albedo.png")])
    save_gray(rough, [os.path.join(OUT_DIR, "env_wood_roof_rough.png")])
    save_gray(bump, [os.path.join(OUT_DIR, "env_wood_roof_bump.png")])


def make_foliage_atlas():
    W = H = 1024
    rgba = np.zeros((H, W, 4), dtype=np.float32)
    rgba[..., 0] = 0.28
    rgba[..., 1] = 0.44
    rgba[..., 2] = 0.18
    rgba[..., 3] = 0.0

    # 1. Left strip (x: 0..340): Opaque Segmented Bamboo Culm
    bn = tileable_fbm(340, H, seed=801, octaves=4, base_freq=6)
    ys = np.arange(H, dtype=np.float32)[:, None]
    xs = np.arange(340, dtype=np.float32)[None, :]
    horiz = 0.82 + 0.18 * np.sin((xs / 340.0) * math.pi)
    node_y = ys % 256.0
    node_ring = np.exp(-((node_y - 128.0) ** 2) / 18.0)
    node_pale = np.exp(-((node_y - 136.0) ** 2) / 22.0)

    rgba[:, :340, 0] = (84 * horiz + bn * 26 - node_ring * 32 + node_pale * 36) / 255.0
    rgba[:, :340, 1] = (128 * horiz + bn * 30 - node_ring * 40 + node_pale * 32) / 255.0
    rgba[:, :340, 2] = (52 * horiz + bn * 16 - node_ring * 20 + node_pale * 24) / 255.0
    rgba[:, :340, 3] = 1.0

    rng = random.Random(909)
    # 2. Top-right (x: 365..1005, y: 18..495): Bamboo Leaf Spray
    twig_col = (84 / 255.0, 114 / 255.0, 46 / 255.0)
    paint_line(rgba, 390, 460, 540, 340, 3.5, twig_col)
    paint_line(rgba, 540, 340, 710, 220, 3.0, twig_col)
    paint_line(rgba, 710, 220, 880, 110, 2.5, twig_col)
    paint_line(rgba, 540, 340, 490, 180, 2.2, twig_col)
    paint_line(rgba, 680, 240, 840, 310, 2.2, twig_col)

    clusters = [
        (440, 415, [-110, -82, -55, -25, 8]),
        (520, 260, [-135, -108, -80, -48, -18, 12]),
        (640, 260, [-125, -92, -62, -30, 5, 34]),
        (760, 175, [-115, -80, -46, -15, 18, 45]),
        (850, 125, [-95, -60, -25, 12, 42]),
        (790, 295, [-45, -12, 18, 48, 76]),
    ]
    for cx, cy, angles in clusters:
        for ang in angles:
            l = rng.uniform(115, 175)
            w = rng.uniform(14, 21)
            gv = rng.uniform(-0.06, 0.10)
            col = (0.38 + gv, 0.58 + gv, 0.20 + gv * 0.4)
            paint_lance_leaf(rgba, cx, cy, ang + rng.uniform(-6, 6), l, w, col)

    # 3. Bot-mid (x: 365..685, y: 530..1005): Fern & Wild Grass Tuft
    base_x, base_y = 525, 995
    for i in range(17):
        ang = -150 + i * (120 / 16) + rng.uniform(-4, 4)
        l = rng.uniform(220, 385)
        w = rng.uniform(10, 17)
        gv = rng.uniform(-0.06, 0.08)
        col = (0.31 + gv, 0.51 + gv, 0.18 + gv * 0.4)
        paint_lance_leaf(rgba, base_x + rng.uniform(-36, 36), base_y, ang, l, w, col)

    # 4. Bot-right (x: 705..1005, y: 530..1005): Grass + Wildflower Patch
    f_bx, f_by = 855, 995
    flower_tips = []
    for i in range(15):
        ang = -146 + i * (112 / 14) + rng.uniform(-5, 5)
        l = rng.uniform(190, 340)
        w = rng.uniform(9, 14)
        gv = rng.uniform(-0.05, 0.07)
        col = (0.34 + gv, 0.54 + gv, 0.19 + gv * 0.4)
        ox = f_bx + rng.uniform(-42, 42)
        paint_lance_leaf(rgba, ox, f_by, ang, l, w, col)
        if i % 2 == 0:
            rad = math.radians(ang)
            flower_tips.append((ox + math.cos(rad) * l * 0.88, f_by + math.sin(rad) * l * 0.88))

    for fx, fy in flower_tips:
        is_gold = rng.random() < 0.45
        petal = (1.0, 0.88, 0.46) if is_gold else (1.0, 0.97, 0.91)
        center = (0.91, 0.60, 0.16)
        for p in range(5):
            pa = p * (2 * math.pi / 5)
            paint_disk(rgba, fx + math.cos(pa) * 9, fy + math.sin(pa) * 9, 7, 7, petal)
        paint_disk(rgba, fx, fy, 5, 5, center)

    save_rgba(rgba, [os.path.join(OUT_DIR, "env_foliage_atlas.png")])


def make_waterfall_texture():
    """Bright, clearly visible cascading white-turquoise waterfall with soft feathered side edges."""
    W, H = 512, 1024
    n1 = tileable_fbm(W, H // 4, seed=911, octaves=5, base_freq=8)
    streaks = np.repeat(n1, 4, axis=0)
    xs = np.linspace(-1.0, 1.0, W, dtype=np.float32)[None, :]
    edge_fade = np.clip(1.0 - np.abs(xs) ** 1.85, 0.0, 1.0) ** 1.3
    foam = np.clip((streaks - 0.18) * 2.4, 0.0, 1.0)

    rgba = np.zeros((H, W, 4), dtype=np.float32)
    rgba[..., 0] = (182 + foam * 73) / 255.0
    rgba[..., 1] = (238 + foam * 17) / 255.0
    rgba[..., 2] = (244 + foam * 11) / 255.0
    rgba[..., 3] = edge_fade * (0.58 + foam * 0.40)
    save_rgba(
        rgba,
        [
            os.path.join(OUT_DIR, "env_waterfall_albedo.png"),
            os.path.join(WEB_TEX_DIR, "env_waterfall_albedo.png"),
        ],
    )


def make_karst_backdrop_layers():
    W, H = 1024, 512
    configs = [
        (
            "karst_layer_1.png",
            1101,
            (116 / 255.0, 128 / 255.0, 106 / 255.0),
            (166 / 255.0, 162 / 255.0, 134 / 255.0),
            [(0.12, 0.62, 0.14, False), (0.34, 0.78, 0.16, True), (0.62, 0.68, 0.15, False), (0.86, 0.74, 0.16, False)],
        ),
        (
            "karst_layer_2.png",
            1202,
            (152 / 255.0, 152 / 255.0, 138 / 255.0),
            (196 / 255.0, 184 / 255.0, 156 / 255.0),
            [(0.06, 0.70, 0.14, False), (0.24, 0.86, 0.15, False), (0.50, 0.92, 0.18, True), (0.76, 0.80, 0.15, False), (0.94, 0.66, 0.13, False)],
        ),
        (
            "karst_layer_3.png",
            1303,
            (194 / 255.0, 182 / 255.0, 162 / 255.0),
            (228 / 255.0, 208 / 255.0, 178 / 255.0),
            [(0.16, 0.76, 0.18, False), (0.42, 0.88, 0.17, False), (0.68, 0.95, 0.20, True), (0.90, 0.78, 0.16, False)],
        ),
    ]

    xs = np.arange(W, dtype=np.float32)
    yy = np.arange(H, dtype=np.float32)[:, None]

    for fname, seed, base_rgb, top_rgb, peaks in configs:
        rng = random.Random(seed)
        profile = np.full(W, H * 0.94, dtype=np.float32)
        for px, ph, pw, _ in peaks:
            cx = px * W
            rx = pw * W * 0.5
            d = np.abs(xs - cx) / rx
            spire = np.where(d < 1.35, np.exp(-(d ** 2.6) * 2.2) * (ph * H * 0.86), 0.0)
            crag = (np.sin(xs * 0.08 + seed) * 13.0 + np.sin(xs * 0.21) * 6.5) * np.clip(1.0 - d, 0.0, 1.0)
            y_val = np.maximum(16.0, H * 0.96 - spire + crag)
            profile = np.minimum(profile, y_val)

        n = tileable_fbm(W, H, seed=seed + 50, octaves=4, base_freq=8)
        rgba = np.zeros((H, W, 4), dtype=np.float32)
        top_2d = profile[None, :]
        inside = yy >= top_2d
        t = np.clip((yy - top_2d) / np.maximum(1.0, H - top_2d), 0.0, 1.0)
        mist = np.clip((t - 0.58) / 0.42, 0.0, 1.0)
        tex = (n - 0.5) * 0.11

        mist_rgb = (232 / 255.0, 201 / 255.0, 160 / 255.0)
        for c in range(3):
            col = top_rgb[c] * (1.0 - t) + base_rgb[c] * t + tex
            col = col * (1.0 - mist * 0.78) + mist_rgb[c] * (mist * 0.78)
            rgba[..., c] = np.where(inside, col, 0.0)
        rgba[..., 3] = np.where(inside, 1.0 - mist * 0.88, 0.0)

        pine_col = (base_rgb[0] * 0.72, base_rgb[1] * 0.82, base_rgb[2] * 0.68)
        for px, ph, pw, has_wf in peaks:
            cx = int(px * W)
            top_y = int(profile[max(0, min(W - 1, cx))])
            for dx in (-26, -12, 0, 14, 28):
                tx = max(8, min(W - 8, cx + dx))
                ty = int(profile[tx])
                tr = rng.randint(6, 13)
                paint_disk(rgba, tx, ty - tr * 0.2, tr * 1.4, tr * 0.75, pine_col, alpha=0.92)
            if has_wf:
                wf_x = cx + rng.randint(-10, 10)
                wf_top = top_y + 26
                wf_bot = min(H - 64, top_y + int(ph * H * 0.54))
                paint_line(rgba, wf_x, wf_top, wf_x, wf_bot, 3.2, (0.94, 0.97, 0.98), alpha=0.82)
                paint_line(rgba, wf_x, wf_top, wf_x, wf_bot, 1.3, (1.0, 1.0, 1.0), alpha=0.95)

        save_rgba(rgba, [os.path.join(OUT_DIR, fname), os.path.join(WEB_TEX_DIR, fname)])


make_stone_moss_textures()
make_wood_roof_atlas()
make_foliage_atlas()
make_waterfall_texture()
make_karst_backdrop_layers()
print("All environment textures generated cleanly!")
