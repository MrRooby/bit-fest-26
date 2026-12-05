"""
Procedural Steampunk White Duck (Anas platyrhynchos domesticus - Pekin duck)
Built for BIT Festival 2026 (Elektroswiadomosc) - branch 'konrad'

Scientific morphometric basis (domestic Pekin duck, ~7-20 wks):
  - Kokoszynski et al. (2019), Steczny et al. (2017), Yakubu et al., Ahmad et al. (2021)
  - Body/Total Length:     43.0 - 46.3 cm  -> stylized upright total height ~0.40 m
  - Trunk Length (TL):     25.0 - 27.6 cm  -> torso + tail length ~0.24 m
  - Chest Circumference:   36.0 - 37.0 cm  -> chest diameter ~0.12 - 0.15 m (plump stylization)
  - Keel (Sternum) Length: 13.0 - 13.6 cm  -> lower chest/belly keel curve ~0.135 m
  - Neck Length (NL):      14.0 - 17.0 cm  -> relaxed upright neck + head transition
  - Head Length:            6.5 -  7.5 cm  -> stylized smooth head ~0.096 m (with feather volume)
  - Bill Length / Width:    5.0 -  6.5 cm / 2.2 - 2.6 cm -> ~0.058 m long, ~0.036 m stylized spoon
  - Shank (Tarsus) Length:  6.3 -  6.9 cm  -> ~0.065 m orange legs
  - Wing Length:           24.0 - 28.0 cm (full feather) -> ~0.125 m stylized cute paddle wings

Design synthesis:
  - Simple, clean, smooth white cartoon silhouette inspired by the white reference sketches
  - Oversized round brass/copper steampunk goggles with teal-green lenses + leather strap
  - Tilted cylindrical patinated steampunk captain/engineer cap with brass rims & side cogwheel
  - Full Armature rig (Root, Body, Head, Wing_L, Wing_R) + looping 60-frame wing-waving animation
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler


# ---------------------------------------------------------------------------
# Morphometric Constants (meters, grounded in Pekin duck literature)
# ---------------------------------------------------------------------------
SHANK_LEN = 0.065       # Real Pekin tarsus: 6.3 - 6.9 cm
FOOT_LEN = 0.064        # Webbed foot length
FOOT_WIDTH = 0.054      # Webbed foot spread
BODY_BOTTOM_Z = 0.068   # Where legs meet lower belly
HEAD_CENTER_Z = 0.328   # Cranium center height
HEAD_CENTER_Y = -0.014  # Slight forward neck carriage (duck faces -Y)
BILL_LEN = 0.058        # Real Pekin bill length: 4.9 - 6.5 cm
BILL_WIDTH = 0.038      # Stylized slightly wider cute duck bill (real: 2.2-2.6 cm)
WING_LEN = 0.125        # Stylized paddle wing length (smooth cute silhouette)
WING_PIVOT_X = 0.068    # Shoulder lateral offset
WING_PIVOT_Y = 0.008    # Shoulder front-back offset
WING_PIVOT_Z = 0.210    # Shoulder height


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def ensure_collection(name, parent=None):
    col = bpy.data.collections.new(name)
    if parent is None:
        bpy.context.scene.collection.children.link(col)
    else:
        parent.children.link(col)
    return col


def link_obj(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def set_smooth(obj):
    if obj.type != 'MESH':
        return
    mesh = obj.data
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()


def add_subsurf(obj, levels=2, render_levels=2):
    mod = obj.modifiers.new(name="Subsurf", type='SUBSURF')
    mod.levels = levels
    mod.render_levels = render_levels
    return mod


# ---------------------------------------------------------------------------
# Materials
# ---------------------------------------------------------------------------
def create_materials():
    mats = {}

    def make_pbr(name, base_color, roughness=0.45, metallic=0.0, coat=0.0,
                 transmission=0.0, emission=None, emission_strength=0.0,
                 subsurface=0.0, noise_bump=0.0, noise_scale=25.0):
        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()

        out = nt.nodes.new("ShaderNodeOutputMaterial")
        out.location = (400, 0)

        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (100, 0)
        bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic

        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = coat
        if "Transmission Weight" in bsdf.inputs:
            bsdf.inputs["Transmission Weight"].default_value = transmission
        if "Subsurface Weight" in bsdf.inputs and subsurface > 0.0:
            bsdf.inputs["Subsurface Weight"].default_value = subsurface
            if "Subsurface Scale" in bsdf.inputs:
                bsdf.inputs["Subsurface Scale"].default_value = 0.015
        if emission is not None and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission_strength

        if noise_bump > 0.0:
            tex_coord = nt.nodes.new("ShaderNodeTexCoord")
            tex_coord.location = (-550, -180)
            noise = nt.nodes.new("ShaderNodeTexNoise")
            noise.location = (-350, -180)
            noise.inputs["Scale"].default_value = noise_scale
            noise.inputs["Detail"].default_value = 6.0
            noise.inputs["Roughness"].default_value = 0.6
            bump = nt.nodes.new("ShaderNodeBump")
            bump.location = (-120, -180)
            bump.inputs["Strength"].default_value = noise_bump
            bump.inputs["Distance"].default_value = 0.002
            nt.links.new(tex_coord.outputs["Object"], noise.inputs["Vector"])
            nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
            nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        return mat

    # Soft warm-white stylized duck plumage (clean white concept from ref 2 & 3)
    mats["white_duck"] = make_pbr(
        "Duck_White_Feathers",
        base_color=(0.94, 0.935, 0.915),
        roughness=0.56,
        metallic=0.0,
        subsurface=0.06,
        noise_bump=0.02,
        noise_scale=95.0,
    )

    # Rich vibrant duck orange bill & webbed feet (matches cartoon ref 2 & ref 1 amber-orange)
    mats["orange_beak"] = make_pbr(
        "Duck_Orange_Bill",
        base_color=(0.92, 0.30, 0.015),
        roughness=0.30,
        metallic=0.0,
        coat=0.18,
        subsurface=0.03,
    )

    mats["orange_feet"] = make_pbr(
        "Duck_Orange_Feet",
        base_color=(0.88, 0.27, 0.012),
        roughness=0.42,
        metallic=0.0,
        subsurface=0.02,
    )

    # Glossy jet-black cartoon eyes
    mats["eye_black"] = make_pbr(
        "Duck_Eye_Black",
        base_color=(0.01, 0.01, 0.015),
        roughness=0.05,
        metallic=0.0,
        coat=1.0,
    )

    # Inner mouth / tongue pink-red (visible when beak opens to talk)
    mats["mouth_inner"] = make_pbr(
        "Duck_Mouth_Inner",
        base_color=(0.62, 0.14, 0.16),
        roughness=0.38,
        metallic=0.0,
    )

    # Rich aged copper / brass (goggles housing, bezels, hat rim, gear)
    mats["brass"] = make_pbr(
        "Steampunk_Brass",
        base_color=(0.56, 0.30, 0.09),
        roughness=0.28,
        metallic=0.92,
        noise_bump=0.055,
        noise_scale=55.0,
    )

    # Deep weathered bronze / dark copper accents (inner rims, rivets, gear hub)
    mats["bronze_dark"] = make_pbr(
        "Steampunk_Bronze_Dark",
        base_color=(0.24, 0.12, 0.045),
        roughness=0.38,
        metallic=0.88,
        noise_bump=0.065,
        noise_scale=65.0,
    )

    # Rich dark espresso worn leather (goggle strap, cap base band)
    mats["leather"] = make_pbr(
        "Steampunk_Leather",
        base_color=(0.09, 0.042, 0.02),
        roughness=0.62,
        metallic=0.04,
        noise_bump=0.08,
        noise_scale=80.0,
    )

    # Patinated verdigris teal-copper cap fabric/metal (from ref 1)
    cap_mat = bpy.data.materials.new(name="Steampunk_Cap_Patina")
    cap_mat.use_nodes = True
    nt = cap_mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (500, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (180, 0)
    bsdf.inputs["Roughness"].default_value = 0.50
    bsdf.inputs["Metallic"].default_value = 0.48

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    tex_coord.location = (-600, 0)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.location = (-380, 80)
    noise.inputs["Scale"].default_value = 22.0
    noise.inputs["Detail"].default_value = 8.0
    noise.inputs["Roughness"].default_value = 0.68

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.location = (-130, 120)
    ramp.color_ramp.elements[0].position = 0.30
    ramp.color_ramp.elements[0].color = (0.07, 0.20, 0.19, 1.0)  # Deep verdigris teal
    el_mid = ramp.color_ramp.elements.new(0.56)
    el_mid.color = (0.14, 0.33, 0.29, 1.0)                       # Patina turquoise
    ramp.color_ramp.elements[2].position = 0.74
    ramp.color_ramp.elements[2].color = (0.34, 0.18, 0.07, 1.0)  # Weathered copper-rust patches

    bump = nt.nodes.new("ShaderNodeBump")
    bump.location = (-100, -140)
    bump.inputs["Strength"].default_value = 0.09
    bump.inputs["Distance"].default_value = 0.002

    nt.links.new(tex_coord.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    mats["cap_patina"] = cap_mat

    # Deep emerald-teal steampunk goggle glass lens (rich depth like ref 1)
    lens_mat = bpy.data.materials.new(name="Steampunk_Goggle_Lens")
    lens_mat.use_nodes = True
    nt = lens_mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (520, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (200, 0)
    bsdf.inputs["Roughness"].default_value = 0.07
    bsdf.inputs["Metallic"].default_value = 0.22
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 1.0
    if "Coat Roughness" in bsdf.inputs:
        bsdf.inputs["Coat Roughness"].default_value = 0.02
    if "IOR" in bsdf.inputs:
        bsdf.inputs["IOR"].default_value = 1.52

    layer_weight = nt.nodes.new("ShaderNodeLayerWeight")
    layer_weight.location = (-360, 120)
    layer_weight.inputs["Blend"].default_value = 0.42

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.location = (-120, 120)
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.09, 0.36, 0.31, 1.0)  # Rich emerald-teal center
    ramp.color_ramp.elements[1].position = 0.80
    ramp.color_ramp.elements[1].color = (0.015, 0.08, 0.09, 1.0) # Deep dark abyss teal edge

    nt.links.new(layer_weight.outputs["Facing"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    if "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (0.06, 0.32, 0.28, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 0.14
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    mats["goggle_lens"] = lens_mat

    return mats


# ---------------------------------------------------------------------------
# Geometry Builders
# ---------------------------------------------------------------------------
def build_duck_body(col, mat):
    """
    Build a single continuous, seamless white duck body + neck + head + tail nub
    by lofting custom anatomical cross-sections along Z.
    Duck faces -Y (standard Blender front view).
    """
    # Each slice: (z, y_center, rx_width, ry_front, ry_back, tail_bump)
    # Derived from Pekin duck proportions (chest girth ~36-44cm stylized plump,
    # smooth tapered neck, rounded head ~9.6cm dia, cute posterior tail nub).
    slices = [
        # Bottom belly (resting nicely above orange legs)
        (0.068,  0.008, 0.032, 0.032, 0.035, 0.000),
        (0.078,  0.010, 0.056, 0.055, 0.064, 0.000),
        (0.095,  0.012, 0.074, 0.070, 0.088, 0.006),
        (0.118,  0.015, 0.084, 0.076, 0.104, 0.016),  # Plumpest lower belly + rump start
        (0.145,  0.014, 0.085, 0.075, 0.110, 0.028),  # Cute duck tail peak
        (0.172,  0.008, 0.080, 0.072, 0.092, 0.012),  # Mid chest / back slope
        (0.198,  0.002, 0.072, 0.066, 0.072, 0.000),  # Upper chest / shoulder level
        (0.224, -0.004, 0.060, 0.056, 0.058, 0.000),  # Collar / base of neck
        (0.250, -0.009, 0.045, 0.043, 0.044, 0.000),  # Lower neck
        (0.275, -0.012, 0.040, 0.039, 0.040, 0.000),  # Slender neck pinch (defines cute round head!)
        (0.298, -0.014, 0.048, 0.049, 0.048, 0.000),  # Cute chubby cheeks / jaw
        (0.322, -0.015, 0.053, 0.054, 0.052, 0.000),  # Round head equator
        (0.346, -0.014, 0.050, 0.051, 0.050, 0.000),  # Forehead / temples
        (0.367, -0.012, 0.039, 0.040, 0.040, 0.000),  # Upper crown
        (0.381, -0.010, 0.020, 0.020, 0.020, 0.000),  # Crown cap
    ]

    n_seg = 32
    bm = bmesh.new()
    rings = []

    for z, yc, rx, ry_f, ry_b, tail_b in slices:
        ring = []
        for i in range(n_seg):
            ang = 2.0 * math.pi * i / n_seg
            ca = math.cos(ang)  # X direction
            sa = math.sin(ang)  # Y direction (+Y is back, -Y is front)

            x = rx * ca
            if sa < 0:
                y = yc + ry_f * sa
            else:
                # Smooth localized upturned tail nub on the +Y rear spine
                tail_factor = max(0.0, sa) ** 5
                y = yc + (ry_b + tail_b * tail_factor) * sa

            # Slight upward lift on the very tip of the cute duck tail
            z_mod = z
            if tail_b > 0.0 and sa > 0.5:
                z_mod += tail_b * 0.55 * ((sa - 0.5) * 2.0) ** 2

            ring.append(bm.verts.new((x, y, z_mod)))
        rings.append(ring)

    # Bottom cap center & top cap center
    v_bot = bm.verts.new((0.0, 0.008, 0.062))
    v_top = bm.verts.new((0.0, -0.010, 0.386))

    # Connect rings with quads
    for r in range(len(rings) - 1):
        r0 = rings[r]
        r1 = rings[r + 1]
        for i in range(n_seg):
            ni = (i + 1) % n_seg
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))

    # Cap bottom and top
    for i in range(n_seg):
        ni = (i + 1) % n_seg
        bm.faces.new((v_bot, rings[0][ni], rings[0][i]))
        bm.faces.new((rings[-1][i], rings[-1][ni], v_top))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new("Duck_Body_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("Duck_Body", mesh)
    link_obj(obj, col)
    obj.data.materials.append(mat)
    set_smooth(obj)
    add_subsurf(obj, levels=2, render_levels=2)
    return obj


def _build_bill_half(col, name, mat, profile, tip_z, is_upper=True):
    """Helper to loft either upper or lower mandible cleanly from jaw hinge."""
    n_seg = 24
    bm = bmesh.new()
    rings = []

    for y, zc, hw, th, bd in profile:
        ring = []
        for i in range(n_seg):
            ang = 2.0 * math.pi * i / n_seg
            ca = math.cos(ang)
            sa = math.sin(ang)
            x = hw * ca
            if sa >= 0:
                z = zc + th * (sa ** (0.85 if is_upper else 0.65))
            else:
                z = zc - bd * ((-sa) ** (0.65 if is_upper else 0.85))
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    v_back = bm.verts.new((0.0, profile[0][0] + 0.004, profile[0][1]))
    v_tip = bm.verts.new((0.0, profile[-1][0] - 0.002, tip_z))

    for r in range(len(rings) - 1):
        r0, r1 = rings[r], rings[r + 1]
        for i in range(n_seg):
            ni = (i + 1) % n_seg
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))

    for i in range(n_seg):
        ni = (i + 1) % n_seg
        bm.faces.new((v_back, rings[0][i], rings[0][ni]))
        bm.faces.new((rings[-1][i], v_tip, rings[-1][ni]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = (0.0, -0.056, 0.312)
    link_obj(obj, col)
    obj.data.materials.append(mat)
    set_smooth(obj)
    add_subsurf(obj, levels=2, render_levels=2)
    return obj


def build_duck_bill(col, mat_beak, mat_inner):
    """
    Build a 2-part articulated orange duck bill (Upper + Lower jaw + cute tongue)
    so the duck can open/close its beak smoothly to talk/quack!
    Matches Pekin ~5.8-6.4 cm bill length.
    """
    # Upper mandible (slightly broader, arched top, flatter underside)
    upper_profile = [
        ( 0.014,  0.006, 0.024, 0.013, 0.0045),
        ( 0.000,  0.005, 0.023, 0.012, 0.0040),
        (-0.015,  0.002, 0.021, 0.010, 0.0032),
        (-0.032,  0.000, 0.022, 0.0085, 0.0028),
        (-0.049,  0.002, 0.024, 0.0075, 0.0025),
        (-0.060,  0.005, 0.019, 0.0055, 0.0020),
        (-0.066,  0.006, 0.009, 0.0032, 0.0014),
    ]
    bill_upper = _build_bill_half(
        col, "Duck_Bill_Upper", mat_beak, upper_profile, tip_z=0.0065, is_upper=True
    )

    # Lower mandible (slightly narrower & tucked right underneath upper mandible)
    lower_profile = [
        ( 0.014, -0.001, 0.021, 0.0035, 0.0095),
        ( 0.000, -0.002, 0.020, 0.0032, 0.0090),
        (-0.015, -0.004, 0.0185, 0.0028, 0.0075),
        (-0.032, -0.005, 0.0195, 0.0024, 0.0065),
        (-0.047, -0.003, 0.0205, 0.0022, 0.0055),
        (-0.056, -0.0005, 0.015, 0.0018, 0.0042),
        (-0.061,  0.001, 0.007, 0.0012, 0.0022),
    ]
    bill_lower = _build_bill_half(
        col, "Duck_Bill_Lower", mat_beak, lower_profile, tip_z=0.0015, is_upper=False
    )

    # Cute inner tongue resting on lower mandible (visible when talking!)
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=16, ring_count=10, radius=0.014,
        location=(0.0, -0.078, 0.3085)
    )
    tongue = bpy.context.active_object
    tongue.name = "Duck_Tongue"
    tongue.scale = (0.85, 1.55, 0.32)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    link_obj(tongue, col)
    tongue.data.materials.append(mat_inner)
    set_smooth(tongue)

    return bill_upper, bill_lower, tongue


def build_eyes(col, mat):
    """Cute glossy black eyes nestled behind the big steampunk goggles."""
    eyes = []
    for side, sx in [("L", 1.0), ("R", -1.0)]:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=0.0075)
        eye = bpy.context.active_object
        eye.name = f"Duck_Eye_{side}"
        eye.location = (sx * 0.025, -0.057, 0.337)
        eye.scale = (1.0, 0.75, 1.1)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        link_obj(eye, col)
        eye.data.materials.append(mat)
        set_smooth(eye)
        eyes.append(eye)
    return eyes


def build_wing(col, mat, side="L"):
    """
    Build a smooth, cute paddle/flipper wing matching the white duck reference.
    Local origin is at the shoulder joint (0, 0, 0) so rotation is clean!
    Side 'L' extends toward +X, side 'R' extends toward -X.
    """
    sx = 1.0 if side == "L" else -1.0

    # Slices along wing span (local X from shoulder outward to tip)
    # Cute plump rounded duck flipper/paddle wings matching the white reference sketches!
    # (u_along_span, z_drop, y_sweep, half_chord_y, half_thick_z)
    slices = [
        (-0.014,  0.004,  0.000, 0.028, 0.017),  # Embedded shoulder ball (prevents gap on flap)
        ( 0.000,  0.001,  0.002, 0.035, 0.020),  # Plump shoulder hinge
        ( 0.022, -0.011,  0.005, 0.039, 0.019),  # Broad chubby mid-wing
        ( 0.048, -0.026,  0.009, 0.037, 0.017),  # Full mid-outer wing
        ( 0.072, -0.040,  0.011, 0.031, 0.014),  # Soft rounded paddle lobe
        ( 0.090, -0.048,  0.011, 0.022, 0.011),  # Chubby blunt tip approach
        ( 0.100, -0.052,  0.010, 0.011, 0.006),  # Soft rounded mitten tip
    ]

    n_seg = 20
    bm = bmesh.new()
    rings = []

    for u, zd, ys, hc, ht in slices:
        ring = []
        for i in range(n_seg):
            ang = 2.0 * math.pi * i / n_seg
            ca = math.cos(ang)  # along chord (Y)
            sa = math.sin(ang)  # thickness (Z)
            y = ys + hc * ca
            z = zd + ht * sa
            x = sx * u
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    v_root = bm.verts.new((sx * -0.019, 0.0, 0.005))
    v_tip = bm.verts.new((sx * 0.105, 0.010, -0.053))

    for r in range(len(rings) - 1):
        r0, r1 = rings[r], rings[r + 1]
        for i in range(n_seg):
            ni = (i + 1) % n_seg
            if sx > 0:
                bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
            else:
                bm.faces.new((r0[ni], r0[i], r1[i], r1[ni]))

    for i in range(n_seg):
        ni = (i + 1) % n_seg
        if sx > 0:
            bm.faces.new((v_root, rings[0][ni], rings[0][i]))
            bm.faces.new((rings[-1][i], rings[-1][ni], v_tip))
        else:
            bm.faces.new((v_root, rings[0][i], rings[0][ni]))
            bm.faces.new((rings[-1][ni], rings[-1][i], v_tip))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(f"Duck_Wing_{side}_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(f"Duck_Wing_{side}", mesh)
    obj.location = (sx * WING_PIVOT_X, WING_PIVOT_Y, WING_PIVOT_Z)
    link_obj(obj, col)
    obj.data.materials.append(mat)
    set_smooth(obj)
    add_subsurf(obj, levels=2, render_levels=2)
    return obj


def build_leg_and_foot(col, mat, side="L"):
    """
    Build cute Pekin-proportioned orange shank (~6.5 cm) + 3-toed webbed foot.
    """
    sx = 1.0 if side == "L" else -1.0
    leg_x = sx * 0.036

    # 1. Shank (extended deep into lower belly to z~0.105 so legs NEVER detach during walk/twerk!)
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=16, radius=0.0102, depth=SHANK_LEN + 0.042,
        location=(leg_x, 0.006, 0.056)
    )
    shank = bpy.context.active_object
    shank.name = f"Duck_Shank_{side}"
    shank.rotation_euler = (math.radians(-4.0), math.radians(sx * -3.0), 0.0)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    set_smooth(shank)

    # 2. Cute webbed foot (3 toes connected by smooth webbing fan)
    bm = bmesh.new()
    # Outline of webbed duck foot in XY (facing -Y, centered on ankle at (0,0))
    foot_pts_2d = [
        ( 0.000,  0.014),  # Heel back
        ( 0.010,  0.008),  # Ankle right
        ( 0.028, -0.036),  # Outer toe tip
        ( 0.022, -0.044),  # Outer toe rounded end
        ( 0.014, -0.038),  # Webbing notch 1
        ( 0.006, -0.052),  # Middle toe right
        ( 0.000, -0.055),  # Middle toe tip
        (-0.006, -0.052),  # Middle toe left
        (-0.014, -0.038),  # Webbing notch 2
        (-0.022, -0.044),  # Inner toe rounded end
        (-0.028, -0.036),  # Inner toe tip
        (-0.010,  0.008),  # Ankle left
    ]

    z_bot = 0.000
    z_top = 0.011
    bot_verts = [bm.verts.new((x, y, z_bot)) for (x, y) in foot_pts_2d]
    top_verts = [bm.verts.new((x, y, z_top)) for (x, y) in foot_pts_2d]

    n = len(foot_pts_2d)
    for i in range(n):
        ni = (i + 1) % n
        bm.faces.new((bot_verts[i], bot_verts[ni], top_verts[ni], top_verts[i]))

    bm.faces.new(list(reversed(bot_verts)))
    bm.faces.new(top_verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # Slight bevel on top/bottom edges for smooth pillowy cartoon look
    bmesh.ops.bevel(
        bm,
        geom=bm.edges[:],
        offset=0.0025,
        segments=2,
        affect='EDGES',
        clamp_overlap=True,
    )

    foot_mesh = bpy.data.meshes.new(f"Duck_Foot_{side}_Mesh")
    bm.to_mesh(foot_mesh)
    bm.free()

    foot = bpy.data.objects.new(f"Duck_Foot_{side}", foot_mesh)
    foot.location = (leg_x * 1.08, 0.004, 0.001)
    foot.rotation_euler = (0.0, 0.0, math.radians(sx * -12.0))
    link_obj(foot, col)

    # Join shank + foot into single clean leg object
    link_obj(shank, col)
    bpy.ops.object.select_all(action='DESELECT')
    foot.select_set(True)
    shank.select_set(True)
    bpy.context.view_layer.objects.active = foot
    bpy.ops.object.join()
    foot.name = f"Duck_Leg_{side}"
    foot.data.materials.append(mat)
    set_smooth(foot)
    add_subsurf(foot, levels=1, render_levels=2)
    return foot


def build_steampunk_goggles(col, mats):
    """
    Build the oversized round brass/copper steampunk aviation goggles with
    teal-green domed lenses, bridge, rivets, side buckles, and leather strap
    (inspired directly by Reference Image 1).
    Returns a list of created objects (all will be rigged to Head bone).
    """
    created = []
    # Goggles sit right above the duck bill, slightly tilted up & outward
    goggle_z = 0.344
    goggle_y = -0.056
    lens_r = 0.0255          # Big dramatic round goggles!
    sep_x = 0.0285           # Slight close spacing for bold iconic look

    for side, sx in [("L", 1.0), ("R", -1.0)]:
        # Local transform for each goggle cup (angled slightly outward & slightly up)
        cup_loc = Vector((sx * sep_x, goggle_y, goggle_z))
        # Facing -Y: cylinder default axis is Z, so rotate X by 90 deg -> points along -Y
        rot_x = math.radians(90.0 + 10.0)   # Tilt slightly upward like ref 1
        rot_z = math.radians(sx * -16.0)    # Wrap around face curve
        cup_rot = Euler((rot_x, 0.0, rot_z), 'XYZ')

        # 1. Outer brass barrel/housing (tapered cone/cylinder)
        bpy.ops.mesh.primitive_cone_add(
            vertices=36,
            radius1=lens_r * 1.14,  # Front rim radius
            radius2=lens_r * 1.05,  # Back against face
            depth=0.028,
            location=cup_loc,
            rotation=cup_rot,
        )
        cup = bpy.context.active_object
        cup.name = f"Goggle_Cup_{side}"
        # Hollow out front slightly by adding solid front bezel torus
        link_obj(cup, col)
        cup.data.materials.append(mats["brass"])
        set_smooth(cup)
        created.append(cup)

        # Forward unit vector of this cup (local -Z after +90 X rotation points to -Y!)
        # Wait: rotate (0,0,1) by +90 deg around X -> (0,-1,0) = -Y (front)!
        fwd = cup_rot.to_matrix() @ Vector((0.0, 0.0, 1.0))

        # 2. Front stepped copper/brass bezel ring (torus)
        bpy.ops.mesh.primitive_torus_add(
            major_segments=36,
            minor_segments=14,
            major_radius=lens_r * 1.06,
            minor_radius=0.0046,
            location=cup_loc + fwd * 0.013,
            rotation=cup_rot,
        )
        bezel = bpy.context.active_object
        bezel.name = f"Goggle_Bezel_{side}"
        link_obj(bezel, col)
        bezel.data.materials.append(mats["brass"])
        set_smooth(bezel)
        created.append(bezel)

        # 3. Inner dark bronze retaining ring
        bpy.ops.mesh.primitive_torus_add(
            major_segments=32,
            minor_segments=12,
            major_radius=lens_r * 0.92,
            minor_radius=0.0028,
            location=cup_loc + fwd * 0.0155,
            rotation=cup_rot,
        )
        inner_ring = bpy.context.active_object
        inner_ring.name = f"Goggle_InnerRing_{side}"
        link_obj(inner_ring, col)
        inner_ring.data.materials.append(mats["bronze_dark"])
        set_smooth(inner_ring)
        created.append(inner_ring)

        # 4. Dark leather face cushion ring at the back of the cup
        bpy.ops.mesh.primitive_torus_add(
            major_segments=32,
            minor_segments=12,
            major_radius=lens_r * 1.04,
            minor_radius=0.0048,
            location=cup_loc - fwd * 0.012,
            rotation=cup_rot,
        )
        cushion = bpy.context.active_object
        cushion.name = f"Goggle_Cushion_{side}"
        link_obj(cushion, col)
        cushion.data.materials.append(mats["leather"])
        set_smooth(cushion)
        created.append(cushion)

        # 5. Domed teal-green glass lens
        bpy.ops.mesh.primitive_uv_sphere_add(
            segments=32,
            ring_count=16,
            radius=lens_r * 0.94,
            location=cup_loc + fwd * 0.0085,
            rotation=cup_rot,
        )
        lens = bpy.context.active_object
        lens.name = f"Goggle_Lens_{side}"
        lens.scale = (1.0, 1.0, 0.42)  # Nice convex domed glass
        link_obj(lens, col)
        lens.data.materials.append(mats["goggle_lens"])
        set_smooth(lens)
        created.append(lens)

        # 6. Tiny brass rivets around the front bezel (8 rivets per goggle)
        mat_rot = cup_rot.to_matrix()
        for r_i in range(8):
            ang = 2.0 * math.pi * r_i / 8.0
            local_off = Vector((math.cos(ang) * lens_r * 1.07,
                                math.sin(ang) * lens_r * 1.07,
                                0.0175))
            rivet_pos = cup_loc + mat_rot @ local_off
            bpy.ops.mesh.primitive_uv_sphere_add(
                segments=10, ring_count=6, radius=0.0018, location=rivet_pos
            )
            riv = bpy.context.active_object
            riv.name = f"Goggle_Rivet_{side}_{r_i}"
            link_obj(riv, col)
            riv.data.materials.append(mats["bronze_dark"])
            set_smooth(riv)
            created.append(riv)

        # 7. Side brass strap-hinge clasp
        clasp_loc = Vector((sx * 0.052, goggle_y + 0.022, goggle_z - 0.003))
        bpy.ops.mesh.primitive_cube_add(
            size=1.0,
            location=clasp_loc,
            rotation=(math.radians(-16.0), 0.0, math.radians(sx * -12.0)),
        )
        clasp = bpy.context.active_object
        clasp.name = f"Goggle_Clasp_{side}"
        clasp.scale = (0.008, 0.016, 0.018)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        link_obj(clasp, col)
        clasp.data.materials.append(mats["bronze_dark"])
        created.append(clasp)

    # 8. Nose bridge connecting the two goggle cups (leather strap + brass stud)
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=16,
        radius=0.0055,
        depth=0.022,
        location=(0.0, goggle_y - 0.010, goggle_z + 0.003),
        rotation=(0.0, math.radians(90.0), 0.0),
    )
    bridge = bpy.context.active_object
    bridge.name = "Goggle_Bridge"
    bridge.scale = (1.0, 0.65, 1.15)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    link_obj(bridge, col)
    bridge.data.materials.append(mats["bronze_dark"])
    set_smooth(bridge)
    created.append(bridge)

    # 9. Leather head strap wrapping cleanly around the head from left to right clasp
    # Built as a smooth curved band around the head (tilted slightly down at the back like ref 1)
    strap_bm = bmesh.new()
    n_strap = 32
    strap_half_h = 0.0095
    strap_thick = 0.0045
    strap_rings = []

    # Wrap from right side (-X, slightly forward) around back (+Y) to left side (+X)
    for i in range(n_strap + 1):
        t = i / n_strap
        # Angle from -15 deg (right temple) through +90 deg (back) to +195 deg (left temple)
        ang = math.radians(-12.0 + t * 204.0)
        rx = 0.0525
        ry = 0.0545
        cx = rx * math.cos(ang)
        cy = -0.015 + ry * math.sin(ang)
        # Slope down slightly toward the back of the head (just like Reference Image 1!)
        cz = 0.340 - 0.022 * max(0.0, math.sin(ang))

        nx = math.cos(ang)
        ny = math.sin(ang)
        # 4-vertex rectangular cross-section
        v0 = strap_bm.verts.new((cx, cy, cz - strap_half_h))
        v1 = strap_bm.verts.new((cx + nx * strap_thick, cy + ny * strap_thick, cz - strap_half_h))
        v2 = strap_bm.verts.new((cx + nx * strap_thick, cy + ny * strap_thick, cz + strap_half_h))
        v3 = strap_bm.verts.new((cx, cy, cz + strap_half_h))
        strap_rings.append((v0, v1, v2, v3))

    for i in range(n_strap):
        a = strap_rings[i]
        b = strap_rings[i + 1]
        for k in range(4):
            nk = (k + 1) % 4
            strap_bm.faces.new((a[k], a[nk], b[nk], b[k]))

    strap_bm.faces.new(list(reversed(strap_rings[0])))
    strap_bm.faces.new(strap_rings[-1])
    bmesh.ops.recalc_face_normals(strap_bm, faces=strap_bm.faces)

    strap_mesh = bpy.data.meshes.new("Goggle_Strap_Mesh")
    strap_bm.to_mesh(strap_mesh)
    strap_bm.free()

    strap = bpy.data.objects.new("Goggle_Strap", strap_mesh)
    link_obj(strap, col)
    strap.data.materials.append(mats["leather"])
    set_smooth(strap)
    add_subsurf(strap, levels=1, render_levels=2)
    created.append(strap)

    return created


def build_cogwheel(col, name, radius, thickness, n_teeth, mat, hub_mat):
    """Build a crisp procedural steampunk gear/cogwheel with recessed hub."""
    bm = bmesh.new()
    inner_r = radius * 0.78
    outer_r = radius
    hole_r = radius * 0.34

    n_pts = n_teeth * 4
    top_outer = []
    bot_outer = []
    top_inner = []
    bot_inner = []

    half_t = thickness * 0.5
    for i in range(n_pts):
        ang = 2.0 * math.pi * i / n_pts
        phase = i % 4
        r = outer_r if phase in (1, 2) else inner_r
        # Slight bevel on tooth flanks
        if phase == 1:
            ang -= 0.02
        elif phase == 2:
            ang += 0.02
        ca, sa = math.cos(ang), math.sin(ang)
        top_outer.append(bm.verts.new((r * ca, r * sa,  half_t)))
        bot_outer.append(bm.verts.new((r * ca, r * sa, -half_t)))
        top_inner.append(bm.verts.new((hole_r * ca, hole_r * sa,  half_t)))
        bot_inner.append(bm.verts.new((hole_r * ca, hole_r * sa, -half_t)))

    for i in range(n_pts):
        ni = (i + 1) % n_pts
        # Outer rim
        bm.faces.new((bot_outer[i], bot_outer[ni], top_outer[ni], top_outer[i]))
        # Top face ring
        bm.faces.new((top_inner[i], top_outer[i], top_outer[ni], top_inner[ni]))
        # Bottom face ring
        bm.faces.new((bot_outer[i], bot_inner[i], bot_inner[ni], bot_outer[ni]))
        # Inner bore
        bm.faces.new((top_inner[i], top_inner[ni], bot_inner[ni], bot_inner[i]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    gear = bpy.data.objects.new(name, mesh)
    link_obj(gear, col)
    gear.data.materials.append(mat)

    # Central brass bolt / cap inside gear hole
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=hole_r * 0.95, depth=thickness * 1.35)
    hub = bpy.context.active_object
    hub.name = f"{name}_Hub"
    link_obj(hub, col)
    hub.data.materials.append(hub_mat)
    set_smooth(hub)

    # Join hub into gear so it's one neat object
    bpy.ops.object.select_all(action='DESELECT')
    gear.select_set(True)
    hub.select_set(True)
    bpy.context.view_layer.objects.active = gear
    bpy.ops.object.join()
    return gear


def build_steampunk_cap(col, mats):
    """
    Build the tilted cylindrical steampunk engineer/captain cap from Reference Image 1:
    - Patinated teal-copper body flaring slightly toward the flat crown
    - Rolled brass top rim + dark leather/brass headband
    - Iconic large steampunk cogwheel mounted on the side of the cap
    - Decorative vertical stitched brass-riveted seam ribs
    """
    created = []

    # Cap sits tilted backward (~28 deg) on the top-rear of the duck's head,
    # directly behind the big goggles (exact iconic silhouette from Ref 1!)
    cap_origin = Vector((0.0, 0.008, 0.376))
    cap_rot = Euler((math.radians(-30.0), 0.0, 0.0), 'XYZ')
    cap_mat_rot = cap_rot.to_matrix()

    cap_h = 0.062
    r_bot = 0.049
    r_top = 0.056

    # 1. Main patinated cylindrical/slightly-flared cap body
    bpy.ops.mesh.primitive_cone_add(
        vertices=40,
        radius1=r_bot,
        radius2=r_top,
        depth=cap_h,
        location=cap_origin,
        rotation=cap_rot,
    )
    cap_body = bpy.context.active_object
    cap_body.name = "Steampunk_Cap_Body"
    link_obj(cap_body, col)
    cap_body.data.materials.append(mats["cap_patina"])
    set_smooth(cap_body)
    created.append(cap_body)

    up_vec = cap_mat_rot @ Vector((0.0, 0.0, 1.0))

    # 2. Slightly domed crown plate inset on top
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=32, ring_count=14, radius=r_top * 0.96,
        location=cap_origin + up_vec * (cap_h * 0.44),
        rotation=cap_rot,
    )
    crown = bpy.context.active_object
    crown.name = "Steampunk_Cap_Crown"
    crown.scale = (1.0, 1.0, 0.16)
    link_obj(crown, col)
    crown.data.materials.append(mats["cap_patina"])
    set_smooth(crown)
    created.append(crown)

    # 3. Thick rolled brass top rim (very prominent in Ref 1)
    bpy.ops.mesh.primitive_torus_add(
        major_segments=40,
        minor_segments=14,
        major_radius=r_top * 1.01,
        minor_radius=0.0048,
        location=cap_origin + up_vec * (cap_h * 0.49),
        rotation=cap_rot,
    )
    top_rim = bpy.context.active_object
    top_rim.name = "Steampunk_Cap_TopRim"
    link_obj(top_rim, col)
    top_rim.data.materials.append(mats["brass"])
    set_smooth(top_rim)
    created.append(top_rim)

    # 4. Bottom leather + brass trim band hugging the duck's skull
    bpy.ops.mesh.primitive_torus_add(
        major_segments=40,
        minor_segments=14,
        major_radius=r_bot * 1.02,
        minor_radius=0.0060,
        location=cap_origin - up_vec * (cap_h * 0.45),
        rotation=cap_rot,
    )
    bot_band = bpy.context.active_object
    bot_band.name = "Steampunk_Cap_BottomBand"
    link_obj(bot_band, col)
    bot_band.data.materials.append(mats["leather"])
    set_smooth(bot_band)
    created.append(bot_band)

    bpy.ops.mesh.primitive_torus_add(
        major_segments=40,
        minor_segments=12,
        major_radius=r_bot * 1.04,
        minor_radius=0.0026,
        location=cap_origin - up_vec * (cap_h * 0.34),
        rotation=cap_rot,
    )
    bot_brass_ring = bpy.context.active_object
    bot_brass_ring.name = "Steampunk_Cap_BrassTrim"
    link_obj(bot_brass_ring, col)
    bot_brass_ring.data.materials.append(mats["brass"])
    set_smooth(bot_brass_ring)
    created.append(bot_brass_ring)

    # 5. Decorative side cogwheels (large gear on Left side + slightly smaller on Right for 360 appeal)
    for side, sx, g_rad, g_teeth in [("L", 1.0, 0.0175, 12), ("R", -1.0, 0.0155, 10)]:
        gear = build_cogwheel(
            col,
            name=f"Steampunk_Cap_Gear_{side}",
            radius=g_rad,
            thickness=0.0075,
            n_teeth=g_teeth,
            mat=mats["brass"],
            hub_mat=mats["bronze_dark"],
        )
        # Place flush on the side wall of the tilted cap
        local_pos = Vector((sx * (r_bot + 0.006), 0.004, 0.004))
        gear.location = cap_origin + cap_mat_rot @ local_pos
        # Rotate gear so its axis points along +/-X in cap local space
        local_rot = Euler((0.0, math.radians(sx * 90.0), 0.0), 'XYZ').to_matrix()
        gear.rotation_euler = (cap_mat_rot @ local_rot).to_euler('XYZ')
        created.append(gear)

    # 6. Flush vertical stitched seam strips + brass studs hugging the exact cap cone slope!
    slope_rad = math.atan2(r_top - r_bot, cap_h)  # Outward flare angle of the cone wall
    for k in range(6):
        ang = math.radians(k * 60.0 + 30.0)
        ca, sa = math.cos(ang), math.sin(ang)
        r_mid = (r_bot + r_top) * 0.5 + 0.0006
        seam_pos = cap_origin + cap_mat_rot @ Vector((r_mid * ca, r_mid * sa, 0.0))
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=10, radius=0.0016, depth=cap_h * 0.78,
            location=seam_pos,
        )
        seam = bpy.context.active_object
        seam.name = f"Steampunk_Cap_Seam_{k}"
        # Positive rotation around local Y tilts +Z outward along +X, matching the cone flare!
        tilt_out = Euler((0.0, slope_rad, 0.0), 'XYZ').to_matrix()
        z_spin = Euler((0.0, 0.0, ang), 'XYZ').to_matrix()
        seam.rotation_euler = (cap_mat_rot @ z_spin @ tilt_out).to_euler('XYZ')
        link_obj(seam, col)
        seam.data.materials.append(mats["bronze_dark"])
        set_smooth(seam)
        created.append(seam)

    return created


# ---------------------------------------------------------------------------
# Rigging & Animation
# ---------------------------------------------------------------------------
def build_armature_and_bind(
    col, body_obj, leg_objs, wing_l, wing_r,
    bill_upper, bill_lower, tongue, head_parts
):
    """
    Create a clean, glTF-compatible Armature ('Duck_Rig') with:
      - Root (ground origin)
      - Body (torso & twerk lean/bounce)
      - Butt (child of Body; drives plump rump & tail twerking bounce!)
      - Head (child of Body; drives head + eyes + goggles + cap)
      - Beak_Upper (child of Head; upper bill talking motion)
      - Beak_Lower (child of Head; lower jaw + tongue talking/quacking motion)
      - Wing_L / Wing_R (children of Body; shoulder hinges for flapping/waving)
    """
    arm_data = bpy.data.armatures.new("Duck_Armature")
    arm_obj = bpy.data.objects.new("Duck_Rig", arm_data)
    link_obj(arm_obj, col)

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='EDIT')

    eb = arm_data.edit_bones

    b_root = eb.new("Root")
    b_root.head = (0.0, 0.0, 0.0)
    b_root.tail = (0.0, 0.0, 0.05)

    b_body = eb.new("Body")
    b_body.head = (0.0, 0.008, 0.075)
    b_body.tail = (0.0, -0.008, 0.255)
    b_body.parent = b_root

    # Dedicated Butt/Tail bone for smooth juicy twerking!
    b_butt = eb.new("Butt")
    b_butt.head = (0.0, 0.015, 0.132)
    b_butt.tail = (0.0, 0.115, 0.155)
    b_butt.parent = b_body

    b_head = eb.new("Head")
    b_head.head = (0.0, -0.011, 0.268)
    b_head.tail = (0.0, -0.014, 0.388)
    b_head.parent = b_body

    # Articulated beak bones hinged cleanly at jaw base
    b_beak_u = eb.new("Beak_Upper")
    b_beak_u.head = (0.0, -0.050, 0.314)
    b_beak_u.tail = (0.0, -0.115, 0.317)
    b_beak_u.parent = b_head

    b_beak_l = eb.new("Beak_Lower")
    b_beak_l.head = (0.0, -0.050, 0.310)
    b_beak_l.tail = (0.0, -0.112, 0.309)
    b_beak_l.parent = b_head

    b_wing_l = eb.new("Wing_L")
    b_wing_l.head = (WING_PIVOT_X, WING_PIVOT_Y, WING_PIVOT_Z)
    b_wing_l.tail = (WING_PIVOT_X + 0.100, WING_PIVOT_Y + 0.010, WING_PIVOT_Z - 0.052)
    b_wing_l.parent = b_body

    b_wing_r = eb.new("Wing_R")
    b_wing_r.head = (-WING_PIVOT_X, WING_PIVOT_Y, WING_PIVOT_Z)
    b_wing_r.tail = (-WING_PIVOT_X - 0.100, WING_PIVOT_Y + 0.010, WING_PIVOT_Z - 0.052)
    b_wing_r.parent = b_body

    # Animated hip-jointed legs (children of Body so they NEVER fly out of the belly!)
    b_leg_l = eb.new("Leg_L")
    b_leg_l.head = (0.036, 0.007, 0.088)
    b_leg_l.tail = (0.039, 0.004, 0.008)
    b_leg_l.parent = b_body

    b_leg_r = eb.new("Leg_R")
    b_leg_r.head = (-0.036, 0.007, 0.088)
    b_leg_r.tail = (-0.039, 0.004, 0.008)
    b_leg_r.parent = b_body

    bpy.ops.object.mode_set(mode='OBJECT')
    arm_obj.show_in_front = True

    def bind_rigid(obj, bone_name):
        obj.parent = arm_obj
        vg = obj.vertex_groups.new(name=bone_name)
        all_idx = [v.index for v in obj.data.vertices]
        if all_idx:
            vg.add(all_idx, 1.0, 'REPLACE')
        mod = obj.modifiers.new(name="Armature", type='ARMATURE')
        mod.object = arm_obj

    # 1. Body mesh: smooth weights between Body, Head (neck blend), and Butt (rear rump/tail)
    body_obj.parent = arm_obj
    vg_body = body_obj.vertex_groups.new(name="Body")
    vg_head = body_obj.vertex_groups.new(name="Head")
    vg_butt = body_obj.vertex_groups.new(name="Butt")

    z_neck_bot = 0.235
    z_neck_top = 0.295

    for v in body_obj.data.vertices:
        z = v.co.z
        y = v.co.y

        # Head/neck weight
        if z <= z_neck_bot:
            w_head = 0.0
        elif z >= z_neck_top:
            w_head = 1.0
        else:
            t = (z - z_neck_bot) / (z_neck_top - z_neck_bot)
            w_head = t * t * (3.0 - 2.0 * t)

        # Butt/rump weight (smooth Gaussian-like falloff focused on lower back & tail nub)
        if z < 0.215 and y > -0.010:
            ty = min(1.0, max(0.0, (y - 0.005) / 0.095))
            ty = ty * ty * (3.0 - 2.0 * ty)
            tz = max(0.0, 1.0 - abs(z - 0.140) / 0.075)
            tz = tz * tz * (3.0 - 2.0 * tz)
            w_butt = min(0.95, ty * tz * 1.15) * (1.0 - w_head)
        else:
            w_butt = 0.0

        w_body = max(0.0, 1.0 - w_head - w_butt)
        total = w_body + w_head + w_butt
        if total > 0.0:
            w_body /= total
            w_head /= total
            w_butt /= total

        if w_body > 0.0:
            vg_body.add([v.index], w_body, 'REPLACE')
        if w_head > 0.0:
            vg_head.add([v.index], w_head, 'REPLACE')
        if w_butt > 0.0:
            vg_butt.add([v.index], w_butt, 'REPLACE')

    mod_b = body_obj.modifiers.new(name="Armature", type='ARMATURE')
    mod_b.object = arm_obj
    bpy.context.view_layer.objects.active = body_obj
    bpy.ops.object.modifier_move_to_index(modifier="Armature", index=0)

    # 2. Legs bound to hip-jointed Leg_L / Leg_R (children of Body -> never detach!)
    bind_rigid(leg_objs[0], "Leg_L")
    bind_rigid(leg_objs[1], "Leg_R")

    # 3. Movable wings bound 100% to Wing_L / Wing_R
    bind_rigid(wing_l, "Wing_L")
    bind_rigid(wing_r, "Wing_R")

    # 4. Articulated beak + tongue
    bind_rigid(bill_upper, "Beak_Upper")
    bind_rigid(bill_lower, "Beak_Lower")
    bind_rigid(tongue, "Beak_Lower")

    # 5. Head parts (eyes, goggles, cap) bound 100% to Head
    for part in head_parts:
        bind_rigid(part, "Head")

    return arm_obj


def _make_pose_helper(arm_obj):
    def set_world_rot_delta(pbone, rx_deg, ry_deg, rz_deg):
        world_rot = Euler(
            (math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), 'XYZ'
        ).to_matrix()
        rest_mat = pbone.bone.matrix_local.to_3x3()
        local_rot = rest_mat.inverted() @ world_rot @ rest_mat
        pbone.rotation_euler = local_rot.to_euler('XYZ')

    def set_world_loc_delta(pbone, dx, dy, dz):
        rest_mat = pbone.bone.matrix_local.to_3x3()
        local_loc = rest_mat.inverted() @ Vector((dx, dy, dz))
        pbone.location = local_loc

    return set_world_rot_delta, set_world_loc_delta


def _smooth_action(act):
    for fc in act.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = 'BEZIER'
            kp.handle_left_type = 'AUTO_CLAMPED'
            kp.handle_right_type = 'AUTO_CLAMPED'


def _reset_pose(arm_obj):
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = 'XYZ'
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)


def create_animations(arm_obj):
    """
    Create 4 clean, glTF-ready looping animations (all pushed to NLA tracks so they
    export into duck_steampunk.glb; 'Twerk_Talk_Wave' is set active by default):
      1. Twerk_Talk_Wave (60f @ 30fps) - Twerking + talking beak + waving wings combo!
      2. Twerk_Loop      (32f @ 30fps) - Pure rapid twerking bounce & cheeky tail shake
      3. Talk_Loop       (40f @ 30fps) - Talking / quacking beak + subtle head/wing gestures
      4. Wing_Wave_Loop  (60f @ 30fps) - Friendly wing waving loop
    """
    scene = bpy.context.scene
    scene.render.fps = 30

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='POSE')

    pb_body = arm_obj.pose.bones["Body"]
    pb_butt = arm_obj.pose.bones["Butt"]
    pb_head = arm_obj.pose.bones["Head"]
    pb_bu = arm_obj.pose.bones["Beak_Upper"]
    pb_bl = arm_obj.pose.bones["Beak_Lower"]
    pb_wl = arm_obj.pose.bones["Wing_L"]
    pb_wr = arm_obj.pose.bones["Wing_R"]
    pb_ll = arm_obj.pose.bones["Leg_L"]
    pb_lr = arm_obj.pose.bones["Leg_R"]

    set_rot, set_loc = _make_pose_helper(arm_obj)

    if not arm_obj.animation_data:
        arm_obj.animation_data_create()

    actions_created = {}

    def start_action(name):
        _reset_pose(arm_obj)
        act = bpy.data.actions.new(name=name)
        act.use_fake_user = True
        arm_obj.animation_data.action = act
        return act

    # ------------------------------------------------------------------
    # 1. Wing_Wave_Loop (60 frames)
    # ------------------------------------------------------------------
    act_wave = start_action("Wing_Wave_Loop")
    wave_kf = [
        # fr, l_up, r_up, l_fwd, r_fwd, bz, h_roll, h_nod
        ( 1,   0.0,   0.0,   0.0,   0.0,  0.000,   0.0,   0.0),
        ( 9,  56.0,  52.0,  14.0,  12.0,  0.008,   6.0,  -4.0),
        (17, -14.0, -12.0,  -6.0,  -5.0, -0.004,   3.0,   3.0),
        (26,  62.0,  58.0,  16.0,  14.0,  0.009,  -5.0,  -5.0),
        (35, -12.0, -14.0,  -5.0,  -6.0, -0.004,  -6.0,   2.0),
        (45,  48.0,  56.0,  12.0,  15.0,  0.007,   4.0,  -3.0),
        (53, -10.0, -10.0,  -4.0,  -4.0, -0.003,   2.0,   2.0),
        (61,   0.0,   0.0,   0.0,   0.0,  0.000,   0.0,   0.0),
    ]
    for fr, l_up, r_up, l_fwd, r_fwd, bz, h_roll, h_nod in wave_kf:
        set_rot(pb_wl, 0.0, -l_up, -l_fwd)
        set_rot(pb_wr, 0.0, +r_up, +r_fwd)
        set_loc(pb_body, 0.0, 0.0, bz)
        set_rot(pb_body, h_nod * 0.35, 0.0, 0.0)
        set_rot(pb_head, h_nod, h_roll, h_roll * 0.4)
        for pb in (pb_wl, pb_wr, pb_body, pb_head):
            pb.keyframe_insert(data_path="rotation_euler", frame=fr)
        pb_body.keyframe_insert(data_path="location", frame=fr)
    _smooth_action(act_wave)
    actions_created["Wing_Wave_Loop"] = (act_wave, 1, 60)

    # ------------------------------------------------------------------
    # 2. Talk_Loop (40 frames) - Cute expressive quacking / talking beak
    # ------------------------------------------------------------------
    act_talk = start_action("Talk_Loop")
    # Note: +X rot opens lower beak DOWN; -X rot lifts upper beak slightly UP
    talk_kf = [
        # fr, jaw_open_deg, upper_lift_deg, head_nod, head_roll, wing_gesture
        ( 1,   0.0,  0.0,   0.0,  0.0,   0.0),
        ( 5,  26.0, -6.0,  -5.0,  4.0,  18.0),  # "Kwa-"
        ( 9,   4.0, -1.0,   2.0,  2.0,   6.0),
        (13,  32.0, -8.0,  -6.0, -3.0,  26.0),  # "-KWA!"
        (18,   2.0,  0.0,   3.0, -5.0,   4.0),
        (22,  22.0, -5.0,  -4.0,  5.0,  16.0),  # "kwa"
        (26,   5.0, -1.0,   1.0,  3.0,   5.0),
        (30,  30.0, -7.0,  -5.0, -4.0,  22.0),  # "kwaa!"
        (35,   8.0, -2.0,   2.0, -2.0,   4.0),
        (41,   0.0,  0.0,   0.0,  0.0,   0.0),
    ]
    for fr, jaw, up_l, h_nod, h_roll, wg in talk_kf:
        set_rot(pb_bl, jaw, 0.0, 0.0)
        set_rot(pb_bu, up_l, 0.0, 0.0)
        set_rot(pb_head, h_nod, h_roll, h_roll * 0.5)
        set_rot(pb_wl, 0.0, -wg, -wg * 0.35)
        set_rot(pb_wr, 0.0, +wg * 0.85, +wg * 0.3)
        for pb in (pb_bl, pb_bu, pb_head, pb_wl, pb_wr):
            pb.keyframe_insert(data_path="rotation_euler", frame=fr)
    _smooth_action(act_talk)
    actions_created["Talk_Loop"] = (act_talk, 1, 40)

    # ------------------------------------------------------------------
    # 3. Twerk_Loop (32 frames) - Rapid hilarious duck twerking!
    # ------------------------------------------------------------------
    act_twerk = start_action("Twerk_Loop")
    # Body leans forward (+X rot = +22 deg) so the rear sticks out,
    # Head counter-tilts (-X rot = -20 deg) to keep staring straight ahead,
    # Butt pops rapidly up (+X negative rot on rear -> wait: for rear +Y point,
    # +X rot moves +Y UP! Let's verify: z' = y*sin(theta) -> y>0, theta>0 => z'>0 UP!
    # Yes! +X rot pops the butt UP, -X rot drops the butt DOWN!)
    twerk_kf = [
        # fr, body_lean_x, body_sway_z, body_bob_z, butt_pop_x, butt_shake_z, butt_z, wl_up, wr_up
        ( 1,  20.0,   0.0, -0.008,  -8.0,   0.0, -0.004,  18.0,  18.0),
        ( 5,  26.0,   8.0,  0.004,  34.0,  16.0,  0.014,  36.0,  22.0),  # POP UP + RIGHT
        ( 9,  19.0,   0.0, -0.012, -16.0,  -4.0, -0.008,  10.0,  12.0),  # DROP LOW
        (13,  27.0,  -8.0,  0.005,  36.0, -16.0,  0.015,  22.0,  36.0),  # POP UP + LEFT
        (17,  18.0,   0.0, -0.012, -18.0,   4.0, -0.008,  12.0,  10.0),  # DROP LOW
        (21,  26.0,   9.0,  0.005,  34.0,  18.0,  0.014,  38.0,  24.0),  # POP UP + RIGHT
        (25,  19.0,   0.0, -0.011, -15.0,  -4.0, -0.007,  10.0,  12.0),  # DROP LOW
        (29,  25.0,  -9.0,  0.004,  32.0, -18.0,  0.013,  24.0,  38.0),  # POP UP + LEFT
        (33,  20.0,   0.0, -0.008,  -8.0,   0.0, -0.004,  18.0,  18.0),  # Seamless loop
    ]
    for fr, b_x, b_z, b_dz, butt_x, butt_z, butt_dz, wl_u, wr_u in twerk_kf:
        set_rot(pb_body, b_x, 0.0, b_z)
        set_loc(pb_body, 0.0, 0.0, b_dz)
        # Counter-rotate legs so feet stay planted firmly while hips stay inside belly!
        set_rot(pb_ll, -b_x * 0.92, 0.0, -b_z * 0.6)
        set_rot(pb_lr, -b_x * 0.92, 0.0, -b_z * 0.6)
        # Counter-rotate head so duck looks proudly forward while twerking
        set_rot(pb_head, -b_x * 0.85, -b_z * 0.5, -b_z * 0.4)
        set_rot(pb_butt, butt_x, 0.0, butt_z)
        set_loc(pb_butt, 0.0, 0.006 if butt_x > 0 else -0.004, butt_dz)
        set_rot(pb_wl, 0.0, -wl_u, -10.0)
        set_rot(pb_wr, 0.0, +wr_u, +10.0)
        for pb in (pb_body, pb_ll, pb_lr, pb_head, pb_butt, pb_wl, pb_wr):
            pb.keyframe_insert(data_path="rotation_euler", frame=fr)
        pb_body.keyframe_insert(data_path="location", frame=fr)
        pb_butt.keyframe_insert(data_path="location", frame=fr)
    _smooth_action(act_twerk)
    actions_created["Twerk_Loop"] = (act_twerk, 1, 32)

    # ------------------------------------------------------------------
    # 4. Twerk_Talk_Wave (60 frames) - FULL SHOWCASE (Default active!)
    #    Duck twerks + flaps wings + talks/quacks simultaneously!
    # ------------------------------------------------------------------
    act_combo = start_action("Twerk_Talk_Wave")
    # 16 evenly spaced beats across 60 frames (frame 1 -> 61 seamless)
    n_beats = 15
    for i in range(n_beats + 1):
        fr = 1 + i * 4  # 1, 5, 9, 13, ..., 61
        phase = i / n_beats  # 0.0 -> 1.0
        twerk_up = (i % 2 == 1)
        sway_sign = 1.0 if ((i // 2) % 2 == 0) else -1.0

        # Twerk torso + rapid butt pops
        b_lean = 26.0 if twerk_up else 17.0
        b_sway = sway_sign * (8.5 if twerk_up else 2.5)
        b_bob = 0.006 if twerk_up else -0.011

        butt_pop = 36.0 if twerk_up else -18.0
        butt_sway = sway_sign * (18.0 if twerk_up else -5.0)
        butt_dz = 0.016 if twerk_up else -0.008

        # Cheerful big wing flaps synced to the beat
        flap_wave = math.sin(phase * 2.0 * math.pi * 3.0)  # 3 big flaps per 2s loop
        wl_up = 26.0 + 30.0 * flap_wave
        wr_up = 26.0 + 30.0 * math.sin(phase * 2.0 * math.pi * 3.0 + 0.5)

        # Talking/quacking beak rhythm (varied syllables!)
        jaw_pattern = [0.0, 28.0, 5.0, 34.0, 3.0, 22.0, 6.0, 32.0,
                       4.0, 26.0, 2.0, 35.0, 6.0, 20.0, 4.0, 0.0]
        jaw_open = jaw_pattern[i % len(jaw_pattern)]
        upper_lift = -jaw_open * 0.24

        set_rot(pb_body, b_lean, 0.0, b_sway)
        set_loc(pb_body, 0.0, 0.0, b_bob)
        set_rot(pb_ll, -b_lean * 0.92, 0.0, -b_sway * 0.6)
        set_rot(pb_lr, -b_lean * 0.92, 0.0, -b_sway * 0.6)
        set_rot(pb_butt, butt_pop, 0.0, butt_sway)
        set_loc(pb_butt, 0.0, 0.007 if twerk_up else -0.004, butt_dz)
        set_rot(pb_head, -b_lean * 0.82 - jaw_open * 0.12, -b_sway * 0.6, -b_sway * 0.35)
        set_rot(pb_bl, jaw_open, 0.0, 0.0)
        set_rot(pb_bu, upper_lift, 0.0, 0.0)
        set_rot(pb_wl, 0.0, -wl_up, -12.0 - 6.0 * flap_wave)
        set_rot(pb_wr, 0.0, +wr_up, +12.0 + 6.0 * flap_wave)

        for pb in (pb_body, pb_ll, pb_lr, pb_butt, pb_head, pb_bl, pb_bu, pb_wl, pb_wr):
            pb.keyframe_insert(data_path="rotation_euler", frame=fr)
        pb_body.keyframe_insert(data_path="location", frame=fr)
        pb_butt.keyframe_insert(data_path="location", frame=fr)

    _smooth_action(act_combo)
    actions_created["Twerk_Talk_Wave"] = (act_combo, 1, 60)

    # ------------------------------------------------------------------
    # 5. Walk_Robotic (24 frames) - Crisp slightly-robotic duck march
    # ------------------------------------------------------------------
    act_walk = start_action("Walk_Robotic")
    walk_kf = [
        # fr, leg_l_rx, leg_r_rx, body_bob_z, body_roll_y, wl_fwd, wr_fwd
        ( 1,   0.0,   0.0,  0.000,   0.0,   0.0,   0.0),
        ( 7, -28.0, +24.0,  0.009,  -4.5, +14.0, -14.0),  # Left leg forward, right back
        (13,   0.0,   0.0, -0.003,   0.0,   0.0,   0.0),
        (19, +24.0, -28.0,  0.009,  +4.5, -14.0, +14.0),  # Right leg forward, left back
        (25,   0.0,   0.0,  0.000,   0.0,   0.0,   0.0),
    ]
    for fr, ll_x, lr_x, bz, b_roll, wl_f, wr_f in walk_kf:
        set_rot(pb_ll, ll_x, 0.0, 0.0)
        set_rot(pb_lr, lr_x, 0.0, 0.0)
        set_loc(pb_body, 0.0, 0.0, bz)
        set_rot(pb_body, 4.0, b_roll, 0.0)
        set_rot(pb_head, -3.0, -b_roll * 0.5, 0.0)
        set_rot(pb_wl, 0.0, -10.0, -wl_f)
        set_rot(pb_wr, 0.0, +10.0, +wr_f)
        for pb in (pb_ll, pb_lr, pb_body, pb_head, pb_wl, pb_wr):
            pb.keyframe_insert(data_path="rotation_euler", frame=fr)
        pb_body.keyframe_insert(data_path="location", frame=fr)
    _smooth_action(act_walk)
    actions_created["Walk_Robotic"] = (act_walk, 1, 24)

    # Push all 4 actions onto muted NLA tracks so glTF exports EVERY clip cleanly!
    for name, (act, f_start, f_end) in actions_created.items():
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name=name, start=f_start, action=act)
        strip.action_frame_start = f_start
        strip.action_frame_end = f_end
        track.mute = True

    # Leave 'Twerk_Talk_Wave' as active Action in Blender so pressing Space plays it immediately!
    arm_obj.animation_data.action = act_combo
    scene.frame_start = 1
    scene.frame_end = 60

    bpy.ops.object.mode_set(mode='OBJECT')
    scene.frame_set(1)


# ---------------------------------------------------------------------------
# Studio Lighting, Ground & Cameras for Previews
# ---------------------------------------------------------------------------
def setup_studio(col):
    # Clean neutral studio background (balanced exposure so colors & metals pop)
    world = bpy.data.worlds.new("Studio_World")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.76, 0.80, 0.85, 1.0)
        bg.inputs["Strength"].default_value = 0.42

    # Soft studio floor disk
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.95, depth=0.01, location=(0.0, 0.0, -0.005))
    floor = bpy.context.active_object
    floor.name = "Studio_Floor"
    link_obj(floor, col)
    floor_mat = bpy.data.materials.new("Studio_Floor_Mat")
    floor_mat.use_nodes = True
    bsdf = floor_mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.80, 0.82, 0.85, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.72
    floor.data.materials.append(floor_mat)

    # 3-Point studio lighting (Key, Fill, Rim) with clean sculptural contrast
    def add_area_light(name, loc, target, energy, size, color):
        ldata = bpy.data.lights.new(name=name, type='AREA')
        ldata.energy = energy
        ldata.size = size
        ldata.color = color
        lobj = bpy.data.objects.new(name, ldata)
        lobj.location = loc
        direction = Vector(target) - Vector(loc)
        lobj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        link_obj(lobj, col)
        return lobj

    target = (0.0, 0.0, 0.22)
    add_area_light("Key_Light",  (-0.85, -1.05, 0.95), target, 28.0, 0.55, (1.00, 0.95, 0.88))
    add_area_light("Fill_Light", ( 0.95, -0.75, 0.55), target, 10.0, 0.85, (0.82, 0.90, 1.00))
    add_area_light("Rim_Light",  ( 0.25,  1.05, 0.85), target, 22.0, 0.48, (1.00, 0.90, 0.78))

    # Main camera
    cam_data = bpy.data.cameras.new("Main_Camera")
    cam_data.lens = 65.0
    cam_obj = bpy.data.objects.new("Main_Camera", cam_data)
    link_obj(cam_obj, col)
    bpy.context.scene.camera = cam_obj
    return cam_obj, floor


def point_camera(cam_obj, loc, target=(0.0, 0.0, 0.22)):
    cam_obj.location = loc
    direction = Vector(target) - Vector(loc)
    cam_obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()


def configure_render():
    scene = bpy.context.scene
    # Use CYCLES on CPU with low noise + denoising OR EEVEE Next for fast crisp renders
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 900
    scene.render.resolution_y = 900
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = 'AgX'
    if hasattr(scene.view_settings, "look"):
        try:
            scene.view_settings.look = 'AgX - Medium High Contrast'
        except Exception:
            pass


# ---------------------------------------------------------------------------
# Main Pipeline
# ---------------------------------------------------------------------------
def main():
    script_dir = os.path.dirname(os.path.abspath(__file__))

    clear_scene()

    col_duck = ensure_collection("Duck_Character")
    col_acc = ensure_collection("Steampunk_Accessories")
    col_studio = ensure_collection("Studio")

    mats = create_materials()

    # Build character meshes
    body = build_duck_body(col_duck, mats["white_duck"])
    bill_upper, bill_lower, tongue = build_duck_bill(
        col_duck, mats["orange_beak"], mats["mouth_inner"]
    )
    eyes = build_eyes(col_duck, mats["eye_black"])
    wing_l = build_wing(col_duck, mats["white_duck"], side="L")
    wing_r = build_wing(col_duck, mats["white_duck"], side="R")
    leg_l = build_leg_and_foot(col_duck, mats["orange_feet"], side="L")
    leg_r = build_leg_and_foot(col_duck, mats["orange_feet"], side="R")

    # Build steampunk goggles & cap
    goggles_parts = build_steampunk_goggles(col_acc, mats)
    cap_parts = build_steampunk_cap(col_acc, mats)

    head_parts = eyes + goggles_parts + cap_parts

    # Build Armature rig & bind everything cleanly
    arm_obj = build_armature_and_bind(
        col_duck, body, [leg_l, leg_r], wing_l, wing_r,
        bill_upper, bill_lower, tongue, head_parts
    )

    # Create animations (Twerk_Talk_Wave, Twerk_Loop, Talk_Loop, Wing_Wave_Loop)
    create_animations(arm_obj)

    # Setup studio lights & camera
    cam_obj, floor_obj = setup_studio(col_studio)
    point_camera(cam_obj, (-0.52, -0.78, 0.36), target=(0.0, 0.0, 0.22))
    configure_render()

    # Save the .blend file
    blend_path = os.path.join(script_dir, "duck_steampunk.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"[OK] Saved Blender file: {blend_path}")

    # Export clean animated .glb (excluding Studio floor/lights/camera)
    glb_path = os.path.join(script_dir, "duck_steampunk.glb")
    bpy.ops.object.select_all(action='DESELECT')
    for col in (col_duck, col_acc):
        for o in col.objects:
            o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format='GLB',
        use_selection=True,
        export_apply=False,
        export_animations=True,
        export_animation_mode='ACTIONS',
        export_skins=True,
        export_materials='EXPORT',
    )
    print(f"[OK] Exported GLB file: {glb_path}")
    print("[DONE] Model, rig, animation, .blend and .glb built!")


if __name__ == "__main__":
    main()
