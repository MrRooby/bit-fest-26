"""
Ultra-fast EEVEE Next transparent 2D sprite renderer for the Agent Duck:
- NO hat, NO goggles
- Snug black headband (duplicated from Duck_Body forehead + Armature skinned!) + back tails
- Tailored black suit jacket (duplicated from Duck_Body torso + smooth V-neck + sleeves)
- Bold crimson red tie & buttons flush on chest (Armature skinned to Body!)
Renders 7 poses (512x512 RGBA PNG) into duck-demo/assets/duck_agent/ in ~4 seconds.
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
BLEND_PATH = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "duck-model", "duck_steampunk.blend"))
OUT_DIR = os.path.join(SCRIPT_DIR, "assets", "duck_agent")
os.makedirs(OUT_DIR, exist_ok=True)


def make_mat(name, color, roughness=0.55, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return mat


def bind_to_bone_armature(obj, arm, bone_name):
    """Bind all vertices of obj with weight 1.0 to bone_name via Armature modifier (zero offset drift!)."""
    vg = obj.vertex_groups.new(name=bone_name)
    vg.add([v.index for v in obj.data.vertices], 1.0, 'REPLACE')
    mod = obj.modifiers.new(name="Armature", type='ARMATURE')
    mod.object = arm


def set_world_rot(pbone, rx_deg, ry_deg, rz_deg):
    world_rot = Euler((math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), 'XYZ').to_matrix()
    rest_mat = pbone.bone.matrix_local.to_3x3()
    local_rot = rest_mat.inverted() @ world_rot @ rest_mat
    pbone.rotation_euler = local_rot.to_euler('XYZ')


def set_world_loc(pbone, dx, dy, dz):
    rest_mat = pbone.bone.matrix_local.to_3x3()
    pbone.location = rest_mat.inverted() @ Vector((dx, dy, dz))


def reset_pose(arm):
    for pb in arm.pose.bones:
        pb.rotation_mode = 'XYZ'
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)


def point_cam(cam, loc, target=(0.0, 0.0, 0.21)):
    cam.location = loc
    direction = Vector(target) - Vector(loc)
    cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()


def build_agent_outfit(arm):
    mat_suit = make_mat("Agent_Black_Suit", (0.024, 0.024, 0.032), roughness=0.55)
    mat_band = make_mat("Agent_Black_Headband", (0.018, 0.018, 0.024), roughness=0.62)
    mat_tie = make_mat("Agent_Red_Tie", (0.72, 0.022, 0.022), roughness=0.30)
    mat_btn = make_mat("Agent_Button", (0.06, 0.06, 0.08), roughness=0.25, metallic=0.45)

    # 1. Hide hat, goggles, left eye (covered by eyepatch), and studio floor
    for obj in bpy.data.objects:
        if obj.name.startswith("Goggle_") or obj.name.startswith("Steampunk_Cap_") or obj.name in ("Studio_Floor", "Duck_Eye_L"):
            obj.hide_render = True
            obj.hide_viewport = True

    body_obj = bpy.data.objects["Duck_Body"]

    # 2. Tailored Black Suit Jacket (duplicated from Duck_Body -> 100% flush skinning!)
    suit_obj = body_obj.copy()
    suit_obj.data = body_obj.data.copy()
    suit_obj.name = "Agent_Suit_Jacket"
    bpy.context.collection.objects.link(suit_obj)

    bm = bmesh.new()
    bm.from_mesh(suit_obj.data)
    bm.faces.ensure_lookup_table()
    to_del = []
    for f in bm.faces:
        c = f.calc_center_median()
        if c.z < 0.092 or c.z > 0.236:
            to_del.append(f)
            continue
        # Crisp V-neck opening on the front chest (-Y)
        if c.y < -0.025 and c.z > 0.144:
            v_half_width = (c.z - 0.144) * 0.44 + 0.005
            if abs(c.x) < v_half_width:
                to_del.append(f)
    bmesh.ops.delete(bm, geom=to_del, context='FACES')
    bm.to_mesh(suit_obj.data)
    bm.free()

    suit_obj.data.materials.clear()
    suit_obj.data.materials.append(mat_suit)
    sol = suit_obj.modifiers.new(name="SuitThickness", type='SOLIDIFY')
    sol.thickness = 0.005
    sol.offset = 1.0

    # Black suit sleeves on wings
    for wname in ("Duck_Wing_L", "Duck_Wing_R"):
        wobj = bpy.data.objects.get(wname)
        if wobj:
            wobj.data.materials.clear()
            wobj.data.materials.append(mat_suit)

    # Find exact rest-pose center of Duck_Eye_L and Duck_Eye_R from their meshes
    def mesh_world_center(obj):
        pts = [obj.matrix_world @ v.co for v in obj.data.vertices]
        return sum(pts, Vector((0, 0, 0))) / max(1, len(pts))

    eye_l = mesh_world_center(bpy.data.objects["Duck_Eye_L"])
    eye_r = mesh_world_center(bpy.data.objects["Duck_Eye_R"])

    # Helper: make a high-res copy of Duck_Body's head (subdivided twice!) so diagonal cuts are razor-smooth
    def make_hires_head_copy(name):
        obj = body_obj.copy()
        obj.data = body_obj.data.copy()
        obj.name = name
        bpy.context.collection.objects.link(obj)
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        # Keep only head region before subdividing for speed
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z < 0.255], context='FACES')
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2, use_grid_fill=True)
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
        bm.to_mesh(obj.data)
        bm.free()
        return obj

    # 3a. Thin diagonal black eyepatch strap (continuous, smooth, angled across head over Duck_Eye_L and ABOVE Duck_Eye_R!)
    strap_obj = make_hires_head_copy("Agent_Eyepatch_Strap")
    bm = bmesh.new()
    bm.from_mesh(strap_obj.data)
    bm.faces.ensure_lookup_table()
    # Plane passing through eye_l (+X) and ~0.022 ABOVE eye_r (-X)
    slope_x = -0.44
    z0 = eye_l.z - slope_x * eye_l.x
    to_del = []
    for f in bm.faces:
        c = f.calc_center_median()
        z_strap = z0 + slope_x * c.x + 0.05 * (c.y - eye_l.y)
        if abs(c.z - z_strap) > 0.0042:
            to_del.append(f)
    bmesh.ops.delete(bm, geom=to_del, context='FACES')
    bm.to_mesh(strap_obj.data)
    bm.free()

    strap_obj.data.materials.clear()
    strap_obj.data.materials.append(mat_band)
    sm_s = strap_obj.modifiers.new(name="StrapSmooth", type='SMOOTH')
    sm_s.factor = 0.85
    sm_s.iterations = 8
    sol_s = strap_obj.modifiers.new(name="StrapThick", type='SOLIDIFY')
    sol_s.thickness = 0.0028
    sol_s.offset = 1.0

    # 3b. Thick black oval eyepatch shield directly covering Duck_Eye_L
    patch_obj = make_hires_head_copy("Agent_Eyepatch_Shield")
    bm = bmesh.new()
    bm.from_mesh(patch_obj.data)
    bm.faces.ensure_lookup_table()
    to_del = []
    for f in bm.faces:
        c = f.calc_center_median()
        if c.y > eye_l.y + 0.045:
            to_del.append(f)
            continue
        dx = (c.x - eye_l.x) / 0.0175
        dz = (c.z - eye_l.z) / 0.0155
        if dx * dx + dz * dz > 1.0:
            to_del.append(f)
    bmesh.ops.delete(bm, geom=to_del, context='FACES')
    bm.to_mesh(patch_obj.data)
    bm.free()

    patch_obj.data.materials.clear()
    patch_obj.data.materials.append(mat_band)
    sm_p = patch_obj.modifiers.new(name="PatchSmooth", type='SMOOTH')
    sm_p.factor = 0.85
    sm_p.iterations = 8
    sol_p = patch_obj.modifiers.new(name="PatchThick", type='SOLIDIFY')
    sol_p.thickness = 0.0105
    sol_p.offset = 1.0

    # 4. Bold Crimson Red Tie (duplicated directly from Duck_Body so it shares 100% identical bone weights!)
    tie_obj = body_obj.copy()
    tie_obj.data = body_obj.data.copy()
    tie_obj.name = "Agent_Red_Tie"
    bpy.context.collection.objects.link(tie_obj)

    bm = bmesh.new()
    bm.from_mesh(tie_obj.data)
    bm.faces.ensure_lookup_table()
    to_del = []
    for f in bm.faces:
        c = f.calc_center_median()
        if c.y >= -0.03 or c.z < 0.142 or c.z > 0.236:
            to_del.append(f)
            continue
        # Classic tie silhouette: knot at top, narrow neck, wider blade, pointed diamond tip at bottom
        if c.z > 0.220:
            hw = 0.0115
        elif c.z > 0.160:
            hw = 0.0085 + (0.220 - c.z) * 0.15
        else:
            hw = max(0.003, (c.z - 0.142) / 0.018 * 0.0175)
        if abs(c.x) > hw:
            to_del.append(f)
    bmesh.ops.delete(bm, geom=to_del, context='FACES')
    bm.to_mesh(tie_obj.data)
    bm.free()

    tie_obj.data.materials.clear()
    tie_obj.data.materials.append(mat_tie)
    sol_t = tie_obj.modifiers.new(name="TieThickness", type='SOLIDIFY')
    sol_t.thickness = 0.0065
    sol_t.offset = 1.0


def main():
    bpy.ops.wm.open_mainfile(filepath=BLEND_PATH)
    scene = bpy.context.scene

    engines = [e.identifier for e in scene.render.bl_rna.properties['engine'].enum_items]
    scene.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in engines else 'BLENDER_EEVEE'
    if hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 8
    scene.render.film_transparent = True
    scene.render.resolution_x = 512
    scene.render.resolution_y = 512
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.compression = 15

    if scene.world and scene.world.use_nodes:
        bg = scene.world.node_tree.nodes.get("Background")
        if bg:
            bg.inputs["Strength"].default_value = 0.72

    arm = bpy.data.objects["Duck_Rig"]
    cam = bpy.data.objects["Main_Camera"]
    cam.data.lens = 68.0

    if arm.animation_data:
        arm.animation_data.action = None
        for tr in arm.animation_data.nla_tracks:
            tr.mute = True

    build_agent_outfit(arm)

    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='POSE')

    pb_body = arm.pose.bones["Body"]
    pb_head = arm.pose.bones["Head"]
    pb_bu = arm.pose.bones["Beak_Upper"]
    pb_bl = arm.pose.bones["Beak_Lower"]
    pb_wl = arm.pose.bones["Wing_L"]
    pb_wr = arm.pose.bones["Wing_R"]
    pb_ll = arm.pose.bones["Leg_L"]
    pb_lr = arm.pose.bones["Leg_R"]

    def render_pose(filename, cam_loc, target=(0.0, 0.0, 0.21)):
        point_cam(cam, cam_loc, target=target)
        scene.render.filepath = os.path.join(OUT_DIR, filename)
        bpy.ops.render.render(write_still=True)
        print(f"[AGENT_SPRITE] {filename}")

    cam_walk = (0.78, -0.54, 0.26)
    cam_front = (0.00, -0.96, 0.25)

    # 1. Sprint left (4 frames)
    walk_poses = [
        ("walk_0.png",  0.0,   0.0,  0.000,  0.0,  0.0),
        ("walk_1.png", -34.0, +28.0, 0.012, -5.0, +18.0),
        ("walk_2.png",  0.0,   0.0, -0.003,  0.0,  0.0),
        ("walk_3.png", +28.0, -34.0, 0.012, +5.0, -18.0),
    ]
    for fname, llx, lrx, bz, broll, wswing in walk_poses:
        reset_pose(arm)
        set_world_rot(pb_ll, llx, 0.0, 0.0)
        set_world_rot(pb_lr, lrx, 0.0, 0.0)
        set_world_loc(pb_body, 0.0, 0.0, bz)
        set_world_rot(pb_body, 8.0, broll, 0.0)
        set_world_rot(pb_head, -6.0, -broll * 0.5, 0.0)
        set_world_rot(pb_wl, 0.0, -14.0, -wswing)
        set_world_rot(pb_wr, 0.0, +14.0, +wswing)
        render_pose(fname, cam_walk)

    # 2. Bracing with fire extinguisher (leaning forward-left)
    reset_pose(arm)
    set_world_rot(pb_body, 16.0, 0.0, 0.0)
    set_world_rot(pb_ll, -22.0, 0.0, 0.0)
    set_world_rot(pb_lr, +12.0, 0.0, 0.0)
    set_world_rot(pb_head, -12.0, 0.0, 0.0)
    set_world_rot(pb_wl, 0.0, -28.0, -48.0)
    set_world_rot(pb_wr, 0.0, +28.0, +48.0)
    set_world_rot(pb_bl, 12.0, 0.0, 0.0)
    render_pose("push.png", cam_walk)

    # 3. Front idle & talking (quacking proudly!)
    reset_pose(arm)
    set_world_rot(pb_wl, 0.0, -10.0, -6.0)
    set_world_rot(pb_wr, 0.0, +10.0, +6.0)
    render_pose("idle_closed.png", cam_front)

    reset_pose(arm)
    set_world_rot(pb_head, -5.0, 3.0, 0.0)
    set_world_rot(pb_bl, 32.0, 0.0, 0.0)
    set_world_rot(pb_bu, -8.0, 0.0, 0.0)
    set_world_rot(pb_wl, 0.0, -22.0, -12.0)
    set_world_rot(pb_wr, 0.0, +22.0, +12.0)
    render_pose("talk_open.png", cam_front)

    print("[DONE] All 7 Agent Duck sprites rendered!")


if __name__ == "__main__":
    main()
