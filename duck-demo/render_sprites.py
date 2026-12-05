"""
Ultra-fast EEVEE Next transparent 2D sprite renderer for the Steampunk Duck.
Renders 12 key 2D poses (512x512 RGBA PNG, ~0.2-0.4s per frame) so the HTML 2D
showcase works 100% locally with zero CORS issues and crisp 3D-to-2D look!
"""
import math
import os
import bpy
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
BLEND_PATH = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "duck-model", "duck_steampunk.blend"))
OUT_DIR = os.path.join(SCRIPT_DIR, "assets", "duck")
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

    # Hide studio floor so background is 100% transparent!
    floor = bpy.data.objects.get("Studio_Floor")
    if floor:
        floor.hide_render = True
        floor.hide_viewport = True

    # Configure ULTRA-FAST EEVEE Next with transparent RGBA background
    scene.render.engine = 'BLENDER_EEVEE_NEXT'
    if hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 8
    scene.render.film_transparent = True
    scene.render.resolution_x = 512
    scene.render.resolution_y = 512
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.compression = 15

    # Slightly brighten fill for punchy 2D sprite clarity on dark background
    if scene.world and scene.world.use_nodes:
        bg = scene.world.node_tree.nodes.get("Background")
        if bg:
            bg.inputs["Strength"].default_value = 0.65

    arm = bpy.data.objects["Duck_Rig"]
    cam = bpy.data.objects["Main_Camera"]
    cam.data.lens = 68.0

    # Clear active action so we can pose directly without keyframe interference
    if arm.animation_data:
        arm.animation_data.action = None
        for tr in arm.animation_data.nla_tracks:
            tr.mute = True

    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='POSE')

    pb_body = arm.pose.bones["Body"]
    pb_butt = arm.pose.bones["Butt"]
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
        print(f"[SPRITE] {filename}")

    # Camera angles:
    # Duck faces -Y. From camera at (0, -0.96, 0.26), duck's LEFT (+X) is screen RIGHT,
    # and duck's RIGHT (-X) is screen LEFT!
    # For walking LEFT across screen: view duck from 3/4 left-profile at (+0.78, -0.56, 0.26)
    # so duck faces screen-LEFT!
    cam_walk = (0.80, -0.50, 0.27)
    cam_front = (0.00, -0.98, 0.26)

    # 1. Robotic Walk cycle (4 frames, facing screen-left!)
    walk_poses = [
        ("walk_0.png",  0.0,   0.0,  0.000,  0.0,  0.0),
        ("walk_1.png", -30.0, +24.0, 0.010, -4.0, +16.0),
        ("walk_2.png",  0.0,   0.0, -0.003,  0.0,  0.0),
        ("walk_3.png", +24.0, -30.0, 0.010, +4.0, -16.0),
    ]
    for fname, llx, lrx, bz, broll, wswing in walk_poses:
        reset_pose(arm)
        set_world_rot(pb_ll, llx, 0.0, 0.0)
        set_world_rot(pb_lr, lrx, 0.0, 0.0)
        set_world_loc(pb_body, 0.0, 0.0, bz)
        set_world_rot(pb_body, 5.0, broll, 0.0)
        set_world_rot(pb_head, -4.0, -broll * 0.5, 0.0)
        set_world_rot(pb_wl, 0.0, -12.0, -wswing)
        set_world_rot(pb_wr, 0.0, +12.0, +wswing)
        render_pose(fname, cam_walk)

    # 2. Pushing photo to the left (facing screen-left, leaning forward with wings out!)
    reset_pose(arm)
    set_world_rot(pb_body, 18.0, 0.0, 0.0)
    set_world_rot(pb_ll, -22.0, 0.0, 0.0)
    set_world_rot(pb_lr, +10.0, 0.0, 0.0)
    set_world_rot(pb_head, -14.0, 0.0, 0.0)
    set_world_rot(pb_wl, 0.0, -35.0, -52.0)
    set_world_rot(pb_wr, 0.0, +35.0, +52.0)
    set_world_rot(pb_bl, 14.0, 0.0, 0.0)
    render_pose("push.png", cam_walk)

    # 3. Front idle (beak closed) & front talking (beak open!)
    reset_pose(arm)
    set_world_rot(pb_wl, 0.0, -12.0, -6.0)
    set_world_rot(pb_wr, 0.0, +12.0, +6.0)
    render_pose("idle_closed.png", cam_front)

    reset_pose(arm)
    set_world_rot(pb_head, -4.0, 4.0, 0.0)
    set_world_rot(pb_bl, 30.0, 0.0, 0.0)
    set_world_rot(pb_bu, -7.0, 0.0, 0.0)
    set_world_rot(pb_wl, 0.0, -28.0, -14.0)
    set_world_rot(pb_wr, 0.0, +28.0, +14.0)
    render_pose("talk_open.png", cam_front)

    # 4. Pointing at 4 corners!
    # Remember: from cam_front (0, -0.98, 0.26):
    #   Screen LEFT  = duck's RIGHT (-X) -> Wing_R
    #   Screen RIGHT = duck's LEFT  (+X) -> Wing_L

    # Top-Left corner (Wing_R points high up-left!)
    reset_pose(arm)
    set_world_rot(pb_body, 0.0, -6.0, 6.0)
    set_world_rot(pb_ll, 0.0, 6.0, -6.0)
    set_world_rot(pb_lr, 0.0, 6.0, -6.0)
    set_world_rot(pb_head, -8.0, -8.0, 14.0)
    set_world_rot(pb_wr, 0.0, +64.0, +10.0)
    set_world_rot(pb_wl, 0.0, -8.0, -6.0)
    set_world_rot(pb_bl, 26.0, 0.0, 0.0)
    set_world_rot(pb_bu, -6.0, 0.0, 0.0)
    render_pose("point_tl.png", cam_front)

    # Top-Right corner (Wing_L points high up-right!)
    reset_pose(arm)
    set_world_rot(pb_body, 0.0, 6.0, -6.0)
    set_world_rot(pb_ll, 0.0, -6.0, 6.0)
    set_world_rot(pb_lr, 0.0, -6.0, 6.0)
    set_world_rot(pb_head, -8.0, 8.0, -14.0)
    set_world_rot(pb_wl, 0.0, -64.0, -10.0)
    set_world_rot(pb_wr, 0.0, +8.0, +6.0)
    set_world_rot(pb_bl, 26.0, 0.0, 0.0)
    set_world_rot(pb_bu, -6.0, 0.0, 0.0)
    render_pose("point_tr.png", cam_front)

    # Bottom-Left corner (Wing_R points out-down-left!)
    reset_pose(arm)
    set_world_rot(pb_body, 4.0, -7.0, 8.0)
    set_world_rot(pb_ll, -4.0, 7.0, -8.0)
    set_world_rot(pb_lr, -4.0, 7.0, -8.0)
    set_world_rot(pb_head, 6.0, -6.0, 16.0)
    set_world_rot(pb_wr, 0.0, +16.0, +24.0)
    set_world_rot(pb_wl, 0.0, -18.0, -6.0)
    set_world_rot(pb_bl, 24.0, 0.0, 0.0)
    set_world_rot(pb_bu, -5.0, 0.0, 0.0)
    render_pose("point_bl.png", cam_front)

    # Bottom-Right corner (Wing_L points out-down-right!)
    reset_pose(arm)
    set_world_rot(pb_body, 4.0, 7.0, -8.0)
    set_world_rot(pb_ll, -4.0, -7.0, 8.0)
    set_world_rot(pb_lr, -4.0, -7.0, 8.0)
    set_world_rot(pb_head, 6.0, 6.0, -16.0)
    set_world_rot(pb_wl, 0.0, -16.0, -24.0)
    set_world_rot(pb_wr, 0.0, +18.0, +6.0)
    set_world_rot(pb_bl, 24.0, 0.0, 0.0)
    set_world_rot(pb_bu, -5.0, 0.0, 0.0)
    render_pose("point_br.png", cam_front)

    # 5. Gather / squawk / toss into sack! (Big excited open beak + wings scooping!)
    reset_pose(arm)
    set_world_rot(pb_body, -4.0, 4.0, -10.0)
    set_world_rot(pb_ll, 4.0, -4.0, 10.0)
    set_world_rot(pb_lr, 4.0, -4.0, 10.0)
    set_world_rot(pb_head, -10.0, 6.0, -12.0)
    set_world_rot(pb_bl, 36.0, 0.0, 0.0)
    set_world_rot(pb_bu, -10.0, 0.0, 0.0)
    set_world_rot(pb_wl, 0.0, -52.0, -34.0)
    set_world_rot(pb_wr, 0.0, +46.0, +28.0)
    render_pose("gather.png", cam_front)

    print("[DONE] All 12 transparent EEVEE 2D sprites rendered!")


if __name__ == "__main__":
    main()
