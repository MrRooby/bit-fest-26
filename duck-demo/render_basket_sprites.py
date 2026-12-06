"""
Ultra-fast EEVEE Next transparent 2D sprite renderer for the Shopping Basket Duck animation.
Renders 11 poses (512x512 RGBA PNG) from duck_steampunk.blend in ~10 seconds.
"""
import math
import os
import bpy
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
BLEND_PATH = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "duck-model", "duck_steampunk.blend"))
OUT_DIR = os.path.join(SCRIPT_DIR, "assets", "duck_basket")
os.makedirs(OUT_DIR, exist_ok=True)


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
            bg.inputs["Strength"].default_value = 0.65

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
    pb_ll = arm.pose.bones["Leg_L"]
    pb_lr = arm.pose.bones["Leg_R"]

    def render_pose(filename, cam_loc, target=(0.0, 0.0, 0.22)):
        point_cam(cam, cam_loc, target=target)
        scene.render.filepath = os.path.join(OUT_DIR, filename)
        bpy.ops.render.render(write_still=True)
        print(f"[BASKET_SPRITE] {filename}")

    # Duck faces -Y. Camera at (-0.68, -0.68, 0.27) views duck in 3/4 facing screen-RIGHT!
    cam_stroll_r = (-0.68, -0.68, 0.27)
    cam_front = (0.00, -0.98, 0.26)

    # 1. Strolling right while holding basket & looking around (4 frames)
    # (filename, legL_x, legR_x, body_z, body_roll, head_yaw_z, head_tilt_y)
    stroll_frames = [
        ("stroll_0_c.png", -26.0, +22.0, 0.009, -4.0,   0.0,  0.0),
        ("stroll_1_l.png",   0.0,   0.0, -0.002, 0.0, +32.0, -6.0),
        ("stroll_2_c.png", +22.0, -26.0, 0.009, +4.0,   0.0,  0.0),
        ("stroll_3_r.png",   0.0,   0.0, -0.002, 0.0, -28.0, +6.0),
    ]
    for fname, llx, lrx, bz, broll, hyaw, htilt in stroll_frames:
        reset_pose(arm)
        set_world_rot(pb_ll, llx, 0.0, 0.0)
        set_world_rot(pb_lr, lrx, 0.0, 0.0)
        set_world_loc(pb_body, 0.0, 0.0, bz)
        set_world_rot(pb_body, 4.0, broll, 0.0)
        set_world_rot(pb_head, -3.0, htilt, hyaw)
        # Wings angled forward-down to hold the shopping basket handle
        set_world_rot(pb_wl, 18.0, -14.0, -34.0)
        set_world_rot(pb_wr, 18.0, +14.0, +34.0)
        render_pose(fname, cam_stroll_r)

    # 2. Front looking left & right
    reset_pose(arm)
    set_world_rot(pb_head, -2.0, -7.0, +32.0)
    set_world_rot(pb_wl, 14.0, -14.0, -24.0)
    set_world_rot(pb_wr, 14.0, +14.0, +24.0)
    render_pose("look_left.png", cam_front)

    reset_pose(arm)
    set_world_rot(pb_head, -2.0, +7.0, -32.0)
    set_world_rot(pb_wl, 14.0, -14.0, -24.0)
    set_world_rot(pb_wr, 14.0, +14.0, +24.0)
    render_pose("look_right.png", cam_front)

    # 3. Bending gently to set down / pick up basket
    reset_pose(arm)
    set_world_rot(pb_body, 16.0, 0.0, 0.0)
    set_world_loc(pb_body, 0.0, 0.0, -0.015)
    set_world_rot(pb_head, -10.0, 0.0, 0.0)
    set_world_rot(pb_wl, 26.0, -10.0, -40.0)
    set_world_rot(pb_wr, 26.0, +10.0, +40.0)
    render_pose("set_down.png", cam_front)

    # 4. Clumsy upward flutter (2 flapping frames with awkward dangling legs!)
    reset_pose(arm)
    set_world_rot(pb_body, -8.0, -5.0, 0.0)
    set_world_rot(pb_head, 6.0, 5.0, 0.0)
    set_world_rot(pb_wl, 0.0, -68.0, -12.0)
    set_world_rot(pb_wr, 0.0, +68.0, +12.0)
    set_world_rot(pb_ll, -22.0, -8.0, 0.0)
    set_world_rot(pb_lr, +18.0, +8.0, 0.0)
    set_world_rot(pb_bl, 14.0, 0.0, 0.0)
    render_pose("flap_up.png", cam_front)

    reset_pose(arm)
    set_world_rot(pb_body, -4.0, +5.0, 0.0)
    set_world_rot(pb_head, 4.0, -5.0, 0.0)
    set_world_rot(pb_wl, 0.0, +22.0, -10.0)
    set_world_rot(pb_wr, 0.0, -22.0, +10.0)
    set_world_rot(pb_ll, +20.0, +6.0, 0.0)
    set_world_rot(pb_lr, -22.0, -6.0, 0.0)
    set_world_rot(pb_bl, 10.0, 0.0, 0.0)
    render_pose("flap_down.png", cam_front)

    # 5. Sitting snugly in basket & quacking!
    reset_pose(arm)
    set_world_rot(pb_body, 4.0, 0.0, 0.0)
    set_world_rot(pb_head, -4.0, 3.0, 0.0)
    set_world_rot(pb_wl, 0.0, -6.0, -4.0)
    set_world_rot(pb_wr, 0.0, +6.0, +4.0)
    render_pose("sit_closed.png", cam_front)

    reset_pose(arm)
    set_world_rot(pb_body, 2.0, -2.0, 0.0)
    set_world_rot(pb_head, -10.0, -4.0, 6.0)
    set_world_rot(pb_bl, 34.0, 0.0, 0.0)
    set_world_rot(pb_bu, -9.0, 0.0, 0.0)
    set_world_rot(pb_wl, 0.0, -18.0, -8.0)
    set_world_rot(pb_wr, 0.0, +18.0, +8.0)
    render_pose("sit_quack.png", cam_front)

    print("[DONE] All 11 basket duck sprites rendered!")


if __name__ == "__main__":
    main()
