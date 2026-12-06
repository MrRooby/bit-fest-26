"""
Ultra-fast EEVEE Next transparent 2D sprite renderer for the Coffee Slip & Belly-Slide Rescue scene:
- Original Steampunk Duck (cap + goggles)
- happy_walk_0.png / happy_walk_1.png : laughing joyfully while carrying giant COFFE mug
- slip_panic.png : mid-air slip in sheer terror (legs kicked up, wings flailing, screaming beak)
- belly_slide_wide.png : flat belly slide with 2x WIDENED wings spread out like a mop!
"""
import math
import os
import bpy
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
BLEND_PATH = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "duck-model", "duck_steampunk.blend"))
OUT_DIR = os.path.join(SCRIPT_DIR, "assets", "duck_coffee")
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
        print(f"[COFFEE_SPRITE] {filename}")

    # Walking LEFT across screen (coming back from getting coffee on the right!)
    cam_left = (0.76, -0.56, 0.26)
    cam_left_wide = (0.86, -0.78, 0.36)

    # 1. Happy laughing stroll left (2 frames)
    for idx, (llx, lrx, bz, broll) in enumerate([(-26.0, 22.0, 0.010, -4.0), (22.0, -26.0, 0.008, 4.0)]):
        reset_pose(arm)
        set_world_rot(pb_ll, llx, 0.0, 0.0)
        set_world_rot(pb_lr, lrx, 0.0, 0.0)
        set_world_loc(pb_body, 0.0, 0.0, bz)
        set_world_rot(pb_body, 2.0, broll, 0.0)
        set_world_rot(pb_head, -10.0, -broll * 0.5, 6.0)
        set_world_rot(pb_bu, -8.0, 0.0, 0.0)
        set_world_rot(pb_bl, 26.0, 0.0, 0.0)  # joyful laughing open beak!
        set_world_rot(pb_wl, 18.0, -16.0, -34.0)
        set_world_rot(pb_wr, 18.0, +16.0, +34.0)
        render_pose(f"happy_walk_{idx}.png", cam_left)

    # 2. Slip & mid-air terror! (Body pitched back, legs flying forward/up, wings flailing, huge scream!)
    reset_pose(arm)
    set_world_loc(pb_body, 0.0, 0.0, 0.04)
    set_world_rot(pb_body, -42.0, 8.0, 0.0)
    set_world_rot(pb_head, 18.0, -10.0, 0.0)
    set_world_rot(pb_bu, -14.0, 0.0, 0.0)
    set_world_rot(pb_bl, 42.0, 0.0, 0.0)
    set_world_rot(pb_wl, 0.0, -72.0, -22.0)
    set_world_rot(pb_wr, 0.0, +72.0, +22.0)
    set_world_rot(pb_ll, 65.0, -10.0, 0.0)
    set_world_rot(pb_lr, 42.0, +14.0, 0.0)
    render_pose("slip_panic.png", cam_left, target=(0.0, 0.0, 0.24))

    # 3. Sleek aerodynamic belly slide: Body, Butt/rump ("kuper"), AND legs all HORIZONTAL!
    reset_pose(arm)
    set_world_loc(pb_body, 0.0, 0.0, -0.025)
    set_world_rot(pb_body, 86.0, 0.0, 0.0)   # completely horizontal belly facing screen-left (-Y)
    # Flatten the Butt/rump ("kuper") downward so it lies horizontally along the back instead of sticking up!
    set_world_rot(pb_butt, 132.0, 0.0, 0.0)
    pb_butt.scale = (0.95, 0.85, 0.72)
    set_world_rot(pb_head, -70.0, 0.0, 0.0)  # head lifted up looking forward!
    set_world_rot(pb_bu, -5.0, 0.0, 0.0)
    set_world_rot(pb_bl, 16.0, 0.0, 0.0)
    # Normal-sized wings swept smoothly out for aerodynamic belly-slide balance
    set_world_rot(pb_wl, -14.0, -12.0, -22.0)
    set_world_rot(pb_wr, -14.0, +12.0, +22.0)
    # HORIZONTAL legs trailing straight behind (Body is +86 deg, so local +8 deg makes them 94 deg = straight horizontal back!)
    set_world_rot(pb_ll, +10.0, 0.0, 0.0)
    set_world_rot(pb_lr, +4.0, 0.0, 0.0)
    cam.data.lens = 58.0
    render_pose("belly_slide_normal.png", cam_left_wide, target=(0.0, 0.02, 0.16))

    # 4. Flat on back after completing the slip! (Body pitched -88 deg onto back, feet sticking up in air!)
    reset_pose(arm)
    set_world_loc(pb_body, 0.0, 0.0, -0.03)
    set_world_rot(pb_body, -86.0, 0.0, 0.0)
    set_world_rot(pb_head, +32.0, 0.0, 0.0)
    set_world_rot(pb_bu, -10.0, 0.0, 0.0)
    set_world_rot(pb_bl, 34.0, 0.0, 0.0)
    set_world_rot(pb_wl, 0.0, -55.0, -18.0)
    set_world_rot(pb_wr, 0.0, +55.0, +18.0)
    set_world_rot(pb_ll, -72.0, -8.0, 0.0)
    set_world_rot(pb_lr, -54.0, +8.0, 0.0)
    cam.data.lens = 60.0
    render_pose("fall_on_back.png", cam_left, target=(0.0, 0.0, 0.16))

    print("[DONE] All 5 Coffee Duck sprites rendered!")


if __name__ == "__main__":
    main()
