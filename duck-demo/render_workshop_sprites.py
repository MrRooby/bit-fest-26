"""
Fast EEVEE Next transparent 512x512 sprite renderer for our 10 workshop/market animations.
Uses the real 3D wings of duck_steampunk.blend (no fake 2D drawn flippers!).
"""
import math
import os
import bpy
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
BLEND_PATH = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "duck-model", "duck_steampunk.blend"))
OUT_DIR = os.path.join(SCRIPT_DIR, "assets", "duck_workshop")
os.makedirs(OUT_DIR, exist_ok=True)


def set_world_rot(pbone, rx_deg, ry_deg, rz_deg):
    world_rot = Euler((math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), 'XYZ').to_matrix()
    rest_mat = pbone.bone.matrix_local.to_3x3()
    local_rot = rest_mat.inverted() @ world_rot @ rest_mat
    pbone.rotation_euler = local_rot.to_euler('XYZ')


def set_wing_pose(pbone, is_left, forward_deg, lift_deg):
    """Exact world-space wing aim: lift up/down first (Ry), then swing forward toward beak -Y (Rz)."""
    ry = -math.radians(lift_deg) if is_left else math.radians(lift_deg)
    rz = -math.radians(forward_deg) if is_left else math.radians(forward_deg)
    m_lift = Euler((0.0, ry, 0.0), 'XYZ').to_matrix()
    m_fwd = Euler((0.0, 0.0, rz), 'XYZ').to_matrix()
    world_rot = m_fwd @ m_lift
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


def point_cam(cam, loc, target=(0.0, 0.0, 0.22)):
    cam.location = loc
    direction = Vector(target) - Vector(loc)
    cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()


def main():
    bpy.ops.wm.open_mainfile(filepath=BLEND_PATH)
    scene = bpy.context.scene

    floor = bpy.data.objects.get("Studio_Floor")
    if floor:
        floor.hide_render = True
        floor.hide_viewport = True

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
            bg.inputs["Strength"].default_value = 0.68

    arm = bpy.data.objects["Duck_Rig"]
    cam = bpy.data.objects["Main_Camera"]
    cam.data.lens = 68.0

    if arm.animation_data:
        arm.animation_data.action = None
        for tr in arm.animation_data.nla_tracks:
            tr.mute = True

    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='POSE')

    pb_body = arm.pose.bones["Body"]
    pb_head = arm.pose.bones["Head"]
    pb_bu = arm.pose.bones["Beak_Upper"]
    pb_bl = arm.pose.bones["Beak_Lower"]
    pb_wl = arm.pose.bones["Wing_L"]
    pb_wr = arm.pose.bones["Wing_R"]

    def render_pose(filename, cam_loc, target=(0.0, 0.0, 0.22)):
        point_cam(cam, cam_loc, target=target)
        scene.render.filepath = os.path.join(OUT_DIR, filename)
        bpy.ops.render.render(write_still=True)
        print(f"[WORKSHOP_SPRITE] {filename}")

    # Cameras matching exact angles of duck_coffee & duck_basket
    cam_left = (0.76, -0.56, 0.26)   # duck faces screen-LEFT
    cam_right = (-0.76, -0.56, 0.26) # duck faces screen-RIGHT
    cam_front = (0.0, -0.92, 0.26)   # duck faces viewer (for juggling)

    # 1. Tablet Hold (facing screen-RIGHT): Wing_L cradles laptop below, Wing_R touches mid-screen
    reset_pose(arm)
    set_world_rot(pb_body, 3.0, 0.0, 0.0)
    set_world_rot(pb_head, 6.0, 0.0, -4.0)
    set_wing_pose(pb_wl, True,  forward_deg=62.0, lift_deg=-8.0)   # far wing supporting laptop base
    set_wing_pose(pb_wr, False, forward_deg=68.0, lift_deg=14.0)   # near wing touching screen mid
    render_pose("tablet_hold.png", cam_right)

    # 2. Tablet Swipe Up (near wing raised forward-HIGH, head looking up)
    reset_pose(arm)
    set_world_rot(pb_body, 1.0, 0.0, 0.0)
    set_world_rot(pb_head, -10.0, 0.0, -4.0)
    set_wing_pose(pb_wl, True,  forward_deg=62.0, lift_deg=-8.0)
    set_wing_pose(pb_wr, False, forward_deg=66.0, lift_deg=42.0)   # swiping UP!
    render_pose("tablet_swipe_up.png", cam_right)

    # 3. Tablet Swipe Down (near wing swiping forward-LOW, head looking down)
    reset_pose(arm)
    set_world_rot(pb_body, 5.0, 0.0, 0.0)
    set_world_rot(pb_head, 15.0, 0.0, -5.0)
    set_wing_pose(pb_wl, True,  forward_deg=62.0, lift_deg=-8.0)
    set_wing_pose(pb_wr, False, forward_deg=68.0, lift_deg=-18.0)  # swiping DOWN!
    render_pose("tablet_swipe_dn.png", cam_right)

    # 4. Tablet Ponder (both wings cradling, head tilted thoughtfully looking down)
    reset_pose(arm)
    set_world_rot(pb_body, 4.0, -3.0, 0.0)
    set_world_rot(pb_head, 12.0, 14.0, -8.0)
    set_wing_pose(pb_wl, True,  forward_deg=62.0, lift_deg=-6.0)
    set_wing_pose(pb_wr, False, forward_deg=62.0, lift_deg=2.0)
    render_pose("tablet_ponder.png", cam_right)

    # 5. Reach Right (holding magnifying glass / screwdriver forward-right)
    reset_pose(arm)
    set_world_rot(pb_body, 8.0, 0.0, 0.0)
    set_world_rot(pb_head, 8.0, 0.0, -6.0)
    set_wing_pose(pb_wl, True,  forward_deg=18.0, lift_deg=-12.0)
    set_wing_pose(pb_wr, False, forward_deg=72.0, lift_deg=16.0)
    render_pose("reach_right.png", cam_right)

    # 6. Reach Left (holding magnet / radar dish / blueprint / oscilloscope knob forward-left)
    reset_pose(arm)
    set_world_rot(pb_body, 5.0, 0.0, 0.0)
    set_world_rot(pb_head, 2.0, 0.0, 6.0)
    set_wing_pose(pb_wl, True,  forward_deg=72.0, lift_deg=16.0)
    set_wing_pose(pb_wr, False, forward_deg=18.0, lift_deg=-12.0)
    render_pose("reach_left.png", cam_left)

    # 7. Reach Left Low (leaning forward sweeping magnet / probing battery)
    reset_pose(arm)
    set_world_rot(pb_body, 14.0, 0.0, 0.0)
    set_world_rot(pb_head, 10.0, 0.0, 8.0)
    set_wing_pose(pb_wl, True,  forward_deg=70.0, lift_deg=-16.0)
    set_wing_pose(pb_wr, False, forward_deg=24.0, lift_deg=-14.0)
    render_pose("reach_left_low.png", cam_left)

    # 8. Juggle Left-Up (facing viewer, left wing tossing up, right catching low, happy grin!)
    reset_pose(arm)
    set_world_rot(pb_body, 0.0, -5.0, 0.0)
    set_world_rot(pb_head, -12.0, -6.0, 12.0)
    set_world_rot(pb_bu, -5.0, 0.0, 0.0)
    set_world_rot(pb_bl, 14.0, 0.0, 0.0)
    set_world_rot(pb_wl, 26.0, -58.0, -28.0)
    set_world_rot(pb_wr, 18.0, +24.0, +20.0)
    render_pose("juggle_l.png", cam_front)

    # 9. Juggle Right-Up (facing viewer, right wing tossing up, left catching low, happy grin!)
    reset_pose(arm)
    set_world_rot(pb_body, 0.0, 5.0, 0.0)
    set_world_rot(pb_head, -12.0, 6.0, -12.0)
    set_world_rot(pb_bu, -5.0, 0.0, 0.0)
    set_world_rot(pb_bl, 14.0, 0.0, 0.0)
    set_world_rot(pb_wl, 18.0, -24.0, -20.0)
    set_world_rot(pb_wr, 26.0, +58.0, +28.0)
    render_pose("juggle_r.png", cam_front)

    print("[WORKSHOP_SPRITE] ALL 9 DONE!")


if __name__ == "__main__":
    main()
