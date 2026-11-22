# Gemelo digital de la taza PixelCup P1 (pantalla 32×16) — misión 7658.
# Uso:  Blender -b -P tools/playertaza-console/blender/build_taza.py -- tools/playertaza-console/cloudflare/web/taza.glb [salida.blend]
# Genera la malla desde cero (sin ventana) y exporta glTF binario para la web.
# Nodos con nombre que usa taza-twin.mjs: Taza, Asa, Cafe, Pantalla, Base,
# Punto_Tactil, Punto_Wifi, Punto_Base.
import bpy, bmesh, math, sys
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "taza.glb"
BLEND = argv[1] if len(argv) > 1 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# Medidas en metros (taza de 175 ml, doble pared de porcelana).
R_BASE, R_TOP, H = 0.0365, 0.0415, 0.096
WALL, FLOOR = 0.0045, 0.012
SEG = 128


def material(name, color, rough=0.5, metal=0.0, emission=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emission:
        b.inputs["Emission Color"].default_value = (*emission, 1)
        b.inputs["Emission Strength"].default_value = strength
    return m


CERAMIC = material("Porcelana", (0.93, 0.93, 0.91), rough=0.22)
COFFEE = material("Cafe", (0.10, 0.05, 0.025), rough=0.12)
SCREEN = material("PantallaLED", (0.03, 0.035, 0.045), rough=0.35, emission=(1, 1, 1), strength=1.0)
BASE = material("BaseCarga", (0.07, 0.075, 0.085), rough=0.55)
RING = material("AroBase", (0.75, 0.77, 0.80), rough=0.3, metal=0.9)
POINT = material("PuntoInteraccion", (0.25, 0.85, 0.62), rough=0.4, emission=(0.25, 0.85, 0.62), strength=0.6)


def radius_at(z):
    return R_BASE + (R_TOP - R_BASE) * max(0.0, min(1.0, z / H))


def lathe(name, profile, mat, steps=SEG):
    """Sólido de revolución alrededor de Z a partir de un perfil (r, z)."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    verts = [bm.verts.new((r, 0, z)) for r, z in profile]
    edges = [bm.edges.new((verts[i], verts[i + 1])) for i in range(len(verts) - 1)]
    bmesh.ops.spin(bm, geom=verts + edges, axis=(0, 0, 1), cent=(0, 0, 0),
                   angle=math.tau, steps=steps, use_duplicate=False)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    mesh.materials.append(mat)
    return obj


def arc(cx, cz, r, a0, a1, n=8):
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)),
             cz + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


# ── Cuerpo: pared exterior, labio redondeado, cavidad interior ───────────────
f = 0.004  # radio del chaflán del pie
lip = WALL / 2
profile = [(0.0, 0.0), (R_BASE - f, 0.0)]
profile += arc(R_BASE - f, f, f, -90, 0)[1:]
profile += [(radius_at(z), z) for z in (0.02, 0.04, 0.06, 0.08, H - lip)]
profile += arc(R_TOP - lip, H - lip, lip, 0, 180)[1:]
profile += [(radius_at(z) - WALL, z) for z in (0.08, 0.06, 0.04, 0.02)]
ri = radius_at(FLOOR) - WALL
profile += arc(ri - 0.006, FLOOR + 0.006, 0.006, 0, -90)[1:]
profile += [(0.0, FLOOR)]
taza = lathe("Taza", profile, CERAMIC)

# ── Café ─────────────────────────────────────────────────────────────────────
zc = H - 0.014
cafe = lathe("Cafe", [(0.0, zc), (radius_at(zc) - WALL - 0.0002, zc)], COFFEE, steps=64)

# ── Asa: curva en el plano XZ, en +X ─────────────────────────────────────────
curve = bpy.data.curves.new("AsaCurva", "CURVE")
curve.dimensions = "3D"
curve.bevel_depth = 0.0052
curve.bevel_resolution = 8
curve.resolution_u = 24
sp = curve.splines.new("BEZIER")
pts = [  # (punto, tirador izq, tirador der)
    ((radius_at(0.078) - 0.002, 0, 0.078), (0.030, 0, 0.078), (0.058, 0, 0.082)),
    ((0.071, 0, 0.052), (0.074, 0, 0.068), (0.068, 0, 0.036)),
    ((radius_at(0.024) - 0.002, 0, 0.024), (0.054, 0, 0.022), (0.030, 0, 0.024)),
]
sp.bezier_points.add(len(pts) - 1)
for bp, (co, hl, hr) in zip(sp.bezier_points, pts):
    bp.co, bp.handle_left, bp.handle_right = co, hl, hr
asa = bpy.data.objects.new("Asa", curve)
scene.collection.objects.link(asa)
asa.scale = (1, 0.72, 1)  # sección ovalada
bpy.context.view_layer.objects.active = asa
asa.select_set(True)
bpy.ops.object.convert(target="MESH")
bpy.ops.object.transform_apply(scale=True)
asa.data.materials.append(CERAMIC)
for p in asa.data.polygons:
    p.use_smooth = True
asa.select_set(False)

# ── Pantalla 32×16: parche cilíndrico en el frente (−Y de Blender = +Z en glTF)
# Proporción 2:1 medida sobre el arco, con UV 0..1 para pintar el fotograma.
SCREEN_H = 0.030
SCREEN_Z0 = 0.034
SCREEN_W = SCREEN_H * 2
COLS, ROWS = 48, 4
mesh = bpy.data.meshes.new("Pantalla")
bm = bmesh.new()
uv = bm.loops.layers.uv.new("UVMap")
grid = []
for j in range(ROWS + 1):
    z = SCREEN_Z0 + SCREEN_H * j / ROWS
    r = radius_at(z) + 0.00035
    row = []
    for i in range(COLS + 1):
        s = (i / COLS - 0.5) * SCREEN_W          # longitud de arco con signo
        a = s / radius_at(SCREEN_Z0 + SCREEN_H / 2)
        row.append(bm.verts.new((r * math.sin(a), -r * math.cos(a), z)))
    grid.append(row)
for j in range(ROWS):
    for i in range(COLS):
        face = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
        face.smooth = True
        for loop, (du, dv) in zip(face.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
            loop[uv].uv = ((i + du) / COLS, (j + dv) / ROWS)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(mesh)
bm.free()
pantalla = bpy.data.objects.new("Pantalla", mesh)
scene.collection.objects.link(pantalla)
mesh.materials.append(SCREEN)

# ── Base de carga (posavasos) ────────────────────────────────────────────────
base = lathe("Base", [(0.0, -0.011), (0.046, -0.011)] + arc(0.046, -0.008, 0.003, -90, 0)[1:]
             + arc(0.046, -0.004, 0.003, 0, 90)[1:] + [(0.038, -0.001), (0.0, -0.001)], BASE, steps=96)
aro = lathe("Base_Aro", [(0.0372, -0.0012), (0.0405, -0.0012), (0.0405, -0.0002), (0.0372, -0.0002), (0.0372, -0.0012)],
            RING, steps=96)
aro.parent = base


# ── Puntos de interacción (zonas pulsables; el gemelo las resalta) ───────────
def disc(name, center, normal, radius, parent):
    m = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=True, segments=40, radius=radius)
    bm.to_mesh(m)
    bm.free()
    o = bpy.data.objects.new(name, m)
    scene.collection.objects.link(o)
    o.matrix_world = Matrix.Translation(center) @ Vector(normal).normalized().to_track_quat("Z", "Y").to_matrix().to_4x4()
    m.materials.append(POINT)
    o.parent = parent
    o.matrix_parent_inverse = parent.matrix_world.inverted()
    return o


# 1 · pantalla táctil: la superficie táctil es la propia cara LED (toque / deslizar);
#     el testigo queda justo debajo para no tapar píxeles.
slope = math.atan2(R_TOP - R_BASE, H)
def on_wall(s_arc, z, lift=0.0005):
    r = radius_at(z) + lift
    a = s_arc / radius_at(z)
    n = Vector((math.sin(a) * math.cos(slope), -math.cos(a) * math.cos(slope), -math.sin(slope)))
    return (r * math.sin(a), -r * math.cos(a), z), n
c, n = on_wall(0.0, SCREEN_Z0 - 0.0065)
disc("Punto_Tactil", c, n, 0.0040, taza)
# 2 · icono Wi-Fi: pulsación larga de 1–2 s para emparejar (esquina superior derecha de la cara LED)
c, n = on_wall(SCREEN_W / 2 + 0.0065, SCREEN_Z0 + SCREEN_H - 0.0045)
disc("Punto_Wifi", c, n, 0.0040, taza)
# 3 · base de carga USB-C (posar / levantar)
disc("Punto_Base", (0, -0.0432, -0.0038), (0, -1, 0.35), 0.0036, base)

asa.parent = taza
cafe.parent = taza
pantalla.parent = taza

if BLEND:
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_apply=True, export_yup=True,
                          use_selection=True, export_materials="EXPORT")
print("GLB", OUT, {o.name: len(o.data.vertices) for o in scene.objects if o.type == "MESH"})
