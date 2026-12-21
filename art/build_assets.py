"""Generate the editable miniature set, GLB models, and physically lit card art in Blender."""
import bpy
import math
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / 'public' / 'assets'
SOURCE = ROOT / 'output' / 'blender'
ASSETS.mkdir(parents=True, exist_ok=True)
SOURCE.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
SCENE = bpy.context.scene
EXHIBIT = bpy.data.collections.new('Studio • lighting and cameras')
SCENE.collection.children.link(EXHIBIT)

def color(hex_code):
    def linear(c):
        return c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
    return tuple(linear(int(hex_code[i:i + 2], 16) / 255) for i in (0, 2, 4)) + (1,)

def mat(name, shade, roughness=.58, metal=0):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    material.diffuse_color = color(shade)
    bsdf = material.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = material.diffuse_color
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metal
    return material

INK = mat('Blue-black lacquer', '182329')
DARK = mat('Burnished ebony', '33251f')
WOOD = mat('Oiled rosewood', '75442e')
WOOD_EDGE = mat('Tapered teak', 'b28354')
CREAM = mat('Unbleached linen and paper', 'e8d4a8', .81)
STITCH = mat('Dark seam', '816644')
GOLD = mat('Cast brass', 'd5a054', .37, .53)
GILT = mat('Polished gilt', 'f6ca75', .39, .42)
JADE = mat('Glazed celadon', '6f9b8b', .31)
SAND = mat('Cut sandstone', 'c9ac7d')
BRICK = mat('Fired clay', 'a15c45')
ROOF = mat('Glazed green tiles', '315b51', .42)
RED = mat('Cinnabar lacquer', 'ae4b39', .47)
BONE = mat('Bone white', 'f5e5c6')
BROWN = mat('Dark red leather', '6d3730')
STONE = mat('Bluestone', '566a67')
PALE = mat('Linen highlight', 'f5e2b8', .63)
ROLE_COLORS = ['a43e2d', '4b7e68', '436b88', '7a5173', 'ad713c']
ROLE_TOP = [mat('Role • ' + name, tone, .73) for name, tone in zip(
    ('Commander', 'Merchant', 'Interpreter', 'Chronicler', 'Shipwright'), ROLE_COLORS)]
ROLE_NAME = ['Commander', 'Merchant', 'Interpreter', 'Chronicler', 'Shipwright']
SKIN = [mat('Face • ' + str(i+1), c, .61) for i, c in enumerate(['c58462','ba7d5e','c5906d','d1a480','a97153'])]
TUNIC = [mat('Trim • ' + str(i+1), c) for i, c in enumerate(['e7bb79','c4c19a','b5ccd0','cfb0b8','dbc099'])]
ACTIVE = EXHIBIT
COLLECTIONS = {}

def link(obj):
    for src in list(obj.users_collection):
        src.objects.unlink(obj)
    ACTIVE.objects.link(obj)
    return obj

def finish(obj, name, paint, bevel=0, smooth=False):
    obj.name = name
    if paint:
        obj.data.materials.append(paint)
    if smooth:
        for polygon in obj.data.polygons:
            polygon.use_smooth = True
    if bevel:
        modifier = obj.modifiers.new('Soft manufactured edges', 'BEVEL')
        modifier.width = bevel
        modifier.segments = 2
        modifier.affect = 'EDGES'
        normals = obj.modifiers.new('Weighted corner normals', 'WEIGHTED_NORMAL')
        normals.keep_sharp = True
    return link(obj)

def box(name, at, size, paint, bevel=.025, angle=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at)
    obj = bpy.context.object
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.rotation_euler.z = angle
    return finish(obj, name, paint, bevel)

def sphere(name, at, size, paint):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=1, location=at)
    obj = bpy.context.object
    obj.scale = size
    return finish(obj, name, paint, smooth=True)

def cylinder(name, at, bottom, top, depth, paint, sides=20, bevel=.015):
    bpy.ops.mesh.primitive_cone_add(vertices=sides, radius1=bottom, radius2=top, depth=depth, location=at)
    return finish(bpy.context.object, name, paint, bevel, smooth=True)

def torus(name, at, major, minor, paint):
    bpy.ops.mesh.primitive_torus_add(major_segments=24, minor_segments=8, location=at,
                                   major_radius=major, minor_radius=minor)
    return finish(bpy.context.object, name, paint, smooth=True)

def bar(name, a, b, radius, paint, top=None, sides=12):
    midpoint = (Vector(a) + Vector(b)) / 2
    vector = Vector(b) - Vector(a)
    obj = cylinder(name, midpoint, radius, radius if top is None else top, vector.length, paint, sides, .004)
    obj.rotation_euler = vector.to_track_quat('Z', 'Y').to_euler()
    return obj

def path(name, points, radius, paint, close=False):
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth = radius
    curve.bevel_resolution = 1
    line = curve.splines.new('POLY')
    line.points.add(len(points)-1)
    for node, co in zip(line.points, points):
        node.co = (*co, 1)
    line.use_cyclic_u = close
    obj = bpy.data.objects.new(name, curve)
    curve.materials.append(paint)
    ACTIVE.objects.link(obj)
    return obj

def mesh(name, vertices, faces, paint, bevel=0, smooth=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    ACTIVE.objects.link(obj)
    if paint:
        data.materials.append(paint)
    if smooth:
        for polygon in data.polygons:
            polygon.use_smooth = True
    if bevel:
        modifier = obj.modifiers.new('Soft edges', 'BEVEL')
        modifier.width = bevel
        modifier.segments = 2
    return obj

def ring_loft(name, levels, paint, sectors=20, offset=0.0, pleat=0.0):
    verts = []
    for z, rx, ry, cx, cy in levels:
        for i in range(sectors):
            a = i * math.tau / sectors + offset
            r = 1 + pleat * math.cos(a * 5)
            verts.append((cx + r * rx * math.cos(a), cy + r * ry * math.sin(a), z))
    faces = [tuple(reversed(range(sectors)))]
    for i in range(len(levels)-1):
        for j in range(sectors):
            n = (j+1) % sectors
            faces.append((i*sectors+j, i*sectors+n, (i+1)*sectors+n, (i+1)*sectors+j))
    faces.append(tuple(range(len(verts)-sectors, len(verts))))
    return mesh(name, verts, faces, paint, smooth=True)

def collection(key, title):
    global ACTIVE
    ACTIVE = bpy.data.collections.new(title)
    SCENE.collection.children.link(ACTIVE)
    COLLECTIONS[key] = ACTIVE
    return ACTIVE

def joint(name, position, tag):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = 'SPHERE'
    obj.empty_display_size = .055
    obj.location = position
    obj['gesture'] = tag
    ACTIVE.objects.link(obj)
    return obj

def bind_objects(objects, parent):
    bpy.context.view_layer.update()
    inverse = parent.matrix_world.inverted()
    for obj in objects:
        if obj.parent is None:
            obj.parent = parent
            obj.matrix_parent_inverse = inverse

# Hand-painted fleet miniatures. Units and gesture anchors match the board rig.
DYES = [mat('Enamel '+name, tone, .39) for name,tone in zip(ROLE_NAME,
        ('bf241c','007553','1356b9','782e88','e08612'))]
SHADOWS = [mat('Brocade '+name, tone, .62) for name,tone in zip(ROLE_NAME,
           ('641528','023731','0e2553','381942','673217'))]
HAIR = mat('Ink wash', '211923', .45)
PEARL = mat('Moon white','fff0ce',.43)
SEA = mat('Kingfisher jade','14ae96',.31)
RUBY = mat('Coral beads','d92018',.3)
SILVER = mat('Grey silk','686372')
STEEL = mat('Lamellar steel','27344b',.38,.45)
LIP = mat('Painted smile','87302a')
FACES = [mat('Peach glaze '+str(i),h,.52) for i,h in enumerate(('dc8c5d','ecaa79','da905f','e8ad83','c27749'))]

def loop(name,p,r,paint,n=32):
    return path(name,[p(j*math.tau/n) for j in range(n)],r,paint,True)

def drop(x,y,z,col,scale=1):
    sphere('Silk knot',(x,y,z),(.043*scale,)*3,GILT)
    cylinder('Brush tassel',(x,y,z-.12*scale),.068*scale,.025*scale,.19*scale,col)
    torus('Silk cord',(x,y,z-.066*scale),.035*scale,.012*scale,GOLD)

def portrait(i):
    skin,robe,shade=FACES[i],DYES[i],SHADOWS[i]
    hair=SILVER if i==3 else HAIR
    # A continuous turned cheek and chin profile, with individually painted eyes.
    face=ring_loft('Carved cheek and chin',[
        (1.81,.125,.12,0,-.135),(1.86,.23,.20,0,-.097),
        (1.97,.309,.286,0,-.05),(2.10,.342,.321,0,-.026),
        (2.25,.35,.322,0,-.018),(2.43,.32,.29,0,-.003),
        (2.53,.18,.17,0,0),(2.55,.04,.04,0,0)],skin,36)
    sphere('Hair beneath hat',(0,.079,2.24),(.356,.316,.343),hair)
    sphere('Carved nose',(0,-.34,2.065),(.056,.05,.052),skin)
    path('Smile',[(-.08,-.331,1.998),(0,-.344,1.975),(.08,-.331,1.998)],.012,LIP)
    for s in (-1,1):
        sphere('Ear',(s*.333,-.009,2.074),(.085,.063,.102),skin)
        sphere('Side lock',(s*.32,-.078,2.243),(.047,.081,.145),hair)
        x=s*.138
        if i==1:
            path('Laughing eye',[(x+s*j*.012,-.324+j*.0048,2.15-.00165*j*j) for j in range(-5,6)],.017,HAIR)
        else:
            sphere('Eye line',(x,-.322,2.135),(.057,.021,.052),hair)
            sphere('Dark iris',(x,-.337,2.122),(.037,.017,.047),INK)
            sphere('Eye glint',(x-.011,-.353,2.14),(.013,.009,.014),PEARL)
        slope=(.061,-.014,.025,-.022,.043)[i]
        path('Calligraphic brow',[(s*.063,-.34,2.223-slope*.62),(s*.153,-.313,2.236+slope*.46),
                                 (s*.223,-.267,2.214+slope*.55)],.026 if i in (0,4) else .019,hair)
        if i!=2:
            path('Swept moustache',[(s*.01,-.358,2.023),(s*.077,-.35,2.012),
                (s*.138,-.313,1.978),(s*.177,-.294,1.993 if i==1 else 1.942)],.03,hair)
    if i in (0,3,4):
        end={0:1.61,3:1.53,4:1.82}[i]
        ring_loft('Comb carved beard',[(end,.032,.021,.035,-.38),(end+.09,.098,.047,.012,-.34),
            (1.92,.175,.082,0,-.265),(1.965,.119,.055,0,-.27)],hair,32,pleat=.14)
        for j in (-1,0,1):
            path('Beard engraving',[(.08*j,-.35,1.925),(.044*j,-.392,(1.92+end)/2),(.028+j*.024,-.402,end+.02)],.007,STONE if i==3 else DARK)
    # Five entirely different profiles, visible from the high board camera.
    if i==0:
        ring_loft('Command helmet',[(2.295,.405,.373,0,0),(2.36,.397,.382,0,0),(2.56,.317,.32,0,0),
            (2.696,.127,.144,0,0),(2.71,.035,.052,0,0)],STEEL,36)
        for j in range(8):
            a=j*math.pi/4
            path('Helmet ribs',[(r*math.sin(a),-r*math.cos(a),z) for r,z in ((.395,2.349),(.33,2.55),(.115,2.71))],.02,GOLD)
        torus('Helmet brim',(0,0,2.32),.397,.027,GILT)
        for s in (-1,1):
            for j in range(3):
                box('Segmented cheek armour',(s*.354,.103,2.222-j*.119),(.126,.411,.158),shade,.042)
                box('Gilt rim',(s*.354,.103,2.163-j*.119),(.13,.414,.03),GOLD,.012)
        sphere('Sun boss',(0,-.399,2.417),(.118,.04,.117),GILT)
        sphere('Ruby',(0,-.434,2.418),(.067,.032,.073),RUBY)
        cylinder('Plume socket',(0,0,2.727),.1,.072,.139,GOLD)
        for j in range(4):
            path('Red horsehair crest',[(0,0,2.78),(-.1,.047,2.888),(-.28,.094,2.914-j*.027),
                (-.48,.129,2.88-j*.051),(-.67+j*.029,.142,2.745-j*.046)],.039,robe if j<3 else shade)
    elif i==1:
        ring_loft('Six-panel melon cap',[(2.31,.373,.35,0,0),(2.395,.377,.348,0,0),
            (2.56,.293,.277,0,0),(2.643,.16,.15,0,0),(2.666,.047,.04,0,0)],shade,36)
        for j in range(6):
            a=math.pi*j/3
            path('Silk cap seam',[(r*math.sin(a),-r*.93*math.cos(a),z) for r,z in ((.377,2.385),(.298,2.56),(.166,2.644),(.05,2.67))],.012,GOLD)
        torus('Hat braid',(0,0,2.345),.35,.045,INK)
        sphere('Coral button',(0,0,2.68),(.078,)*3,RUBY)
        sphere('Coin clasp',(0,-.392,2.36),(.106,.035,.092),GILT)
        sphere('Jade inlay',(0,-.422,2.36),(.059,.023,.057),SEA)
    elif i==2:
        sphere('Folded cloth cap',(0,.03,2.469),(.412,.381,.239),robe)
        for j,(r,z,tilt,paint) in enumerate(((.35,2.397,-.19,PEARL),(.343,2.426,.22,robe),(.316,2.521,-.16,robe),(.256,2.595,.14,PEARL))):
            torus('Wrapped turban',(0,0,z),r,.075,paint).rotation_euler.y=tilt
            torus('Woven edge',(0,0,z+.049),r+.053,.012,GILT).rotation_euler.y=tilt
        for s in (-1,1):
            torus('Ambassador earring',(s*.38,-.056,1.986),.059,.015,GILT).rotation_euler.x=math.pi/2
        sphere('Turban brooch',(-.138,-.392,2.436),(.102,.026,.123),GILT)
        sphere('Sea glass',(-.138,-.414,2.436),(.068,.031,.088),SEA)
    elif i==3:
        box('Scholars square hat',(0,.026,2.556),(.717,.689,.456),INK,.084)
        box('Scholars cap band',(0,.015,2.373),(.767,.729,.131),shade,.044)
        box('Pale hat cord',(0,.015,2.324),(.767,.729,.032),GOLD,.013)
        for s in (-1,1):
            box('Folded scholar ribbon',(s*.383,.211,2.126),(.119,.082,.661),INK,.032).rotation_euler.y=-s*.21
            path('Hat rib',[(s*.28,-.33,2.4),(s*.278,-.317,2.733),(s*.251,-.24,2.787)],.012,SILVER)
        box('White jade clasp',(0,-.36,2.399),(.15,.045,.164),PEARL,.026).rotation_euler.y=.785
        sphere('Amethyst',(0,-.39,2.399),(.049,.025,.05),robe)
    else:
        torus('Red kerchief',(0,0,2.349),.333,.068,RED)
        ring_loft('Bamboo rain hat',[(2.354,.684,.616,0,.037),(2.39,.706,.625,0,.037),
            (2.68,.164,.149,0,.037),(2.702,.056,.056,0,.037)],WOOD_EDGE,44)
        for j in range(20):
            a=j*math.tau/20
            path('Split bamboo',[(r*math.sin(a),.037-r*.889*math.cos(a),z) for r,z in ((.697,2.39),(.157,2.69))],.01,GILT)
        for r in (.696,.555,.413,.277,.16):
            loop('Bamboo weave',lambda a:(r*math.sin(a),.037-r*.889*math.cos(a),2.771-r*.54),.015,WOOD if r>.6 else GOLD)
        cylinder('Hat tip',(0,.037,2.719),.105,.069,.085,shade)

def signature_prop(i):
    if i==0:
        bar('Command baton',(.525,-.409,1.06),(.659,-.409,2.188),.04,HAIR)
        bar('Gold grip',(.596,-.409,1.694),(.663,-.409,2.247),.061,GILT)
        for j in range(3):
            box('Command tablet',(.654,-.41,1.977),(.285-j*.039,.085+j*.01,.56-j*.049),
                [GOLD,DYES[0],SHADOWS[0]][j],.03).rotation_euler.y=.119
        for j in range(3):
            box('Raised chevron',(.636+.013*j,-.474,1.86+j*.108),(.089,.024,.089),GILT,.011).rotation_euler.y=.9
        drop(.53,-.409,1.066,RED)
        bar('Sheathed sword',(-.386,-.329,1.445),(-.737,-.146,.451),.056,INK)
        bar('Sword guard',(-.544,-.312,1.178),(-.408,-.312,1.123),.037,GOLD)
    elif i==1:
        abacus((.01,-.535,1.262),.536,True)
        box('Counting rail',(.01,-.639,1.33),(.716,.032,.028),GILT,.009)
        for s in (-1,1):
            for t in (-1,1):
                box('Abacus corner',(s*.35+.01,-.593,1.262+t*.195),(.092,.024,.061),GOLD,.009)
    elif i==2:
        bar('Treaty case',(-.374,-.418,1.063),(-.52,-.418,1.882),.095,PEARL)
        for t in (0,.12,.5,.88,1):
            pos=Vector((-.374,-.418,1.063)).lerp(Vector((-.52,-.418,1.882)),t)
            bar('Scroll binding',pos,pos+Vector((-.009,0,.05)),.108,RUBY if t==.5 else GOLD)
        drop(-.369,-.443,1.06,RED)
    elif i==3:
        for s in (-1,1):
            for j in (0,1):
                page=box('Bound open ledger',(s*.187-.159,-.54,1.339+j*.039),(.406,.346,.064),
                         (PEARL if j else SHADOWS[3]),.013)
                page.rotation_euler.x=.42
                page.rotation_euler.y=-s*.27
            for j in range(4):
                x=s*(.068+j*.075)
                bar('Ink columns',(x-.159,-.669,1.349+abs(x)*.273),(x-.159,-.419,1.457+abs(x)*.273),.008,STITCH)
        bar('Brush shaft',(.269,-.527,1.479),(.617,-.493,2.123),.027,WOOD_EDGE)
        bar('Brush ferrule',(.254,-.527,1.455),(.308,-.527,1.55),.038,GILT)
        bar('Brush hairs',(.205,-.537,1.369),(.254,-.527,1.455),.006,HAIR,.037)
    else:
        bar('Mallet shaft',(.262,-.453,1.17),(.745,-.404,2.068),.05,WOOD_EDGE)
        a,b=Vector((.442,-.41,2.147)),Vector((.956,-.41,1.883))
        bar('Ironwood mallet',a,b,.157,WOOD,sides=8)
        for t in (.06,.88):
            bar('Hammer ferrule',a.lerp(b,t),a.lerp(b,t+.06),.168,GOLD,sides=8)
        box('Try square',(-.463,-.435,1.128),(.075,.069,.518),WOOD_EDGE,.009)
        box('Right angle stock',(-.34,-.44,.885),(.32,.08,.08),GOLD,.012)

def miniature(i):
    collection(f'role-{i}', 'Crew • '+ROLE_NAME[i])
    robe,shade,skin=DYES[i],SHADOWS[i],FACES[i]
    trim=[GILT,GILT,PEARL,PEARL,PALE][i]
    for z,r,h,m in ((.063,.674,.125,INK),(.066,.683,.029,GOLD),(.138,.625,.048,robe),(.172,.612,.028,GILT),(.195,.578,.031,shade)):
        cylinder('Turned game base',(0,0,z),r,r-.006,h,m,36,.009)
    for s in (-1,1):
        x=s*(.281 if i==4 else .21)
        sphere('Felt boots',(x,-.115,.298),(.154,.26,.093),INK).rotation_euler.z=s*.26
        cylinder('Leg wraps',(x,0,.52),.119,.177,.421,shade)
        if i==4:
            for z in (.398,.479,.56):
                torus('Tied gaiter',(x,0,z),.133+(z-.4)*.14,.019,CREAM)
    width=[.524,.58,.46,.477,.51][i]
    z0=.639 if i==4 else .355
    robe_depth=width*.73
    ring_loft('Pleated robes',[(z0,width*.94,robe_depth*.96,0,0),(z0+.064,width,robe_depth,0,0),
        (.854,width*.863,robe_depth*.89,0,0),(1.19,width*.75,robe_depth*.733,0,0)],robe,40,pleat=.042)
    for dz,r in ((.035,.029),(.115,.012)):
        loop('Golden hem',lambda a:(width*math.sin(a)*(1+.04*math.sin(5*a)),robe_depth*math.cos(a)*(1+.04*math.sin(5*a)),z0+dz),r,trim,60)
    # Embroidered border repeats around the entire miniature.
    loop('Wave border',lambda a:(width*math.sin(a),robe_depth*math.cos(a),z0+.186+.052*math.cos(14*a)),.017,GOLD,112)
    if i in (0,3,4):
        box('Hanging tabard',(.004,-robe_depth+.018,.833 if i!=4 else .886),(.468,.095,.714 if i!=4 else .551),
            [STEEL,None,None,shade,WOOD][i],.044).rotation_euler.x=-.127
        for s in (-1,1):
            path('Tabard edge',[(s*.208,-robe_depth+.007,1.095),(s*.219,-robe_depth-.074,.633 if i==4 else .523)],.018,GILT)
        if i==0:
            for z in (.61,.757,.904):
                for j in (-1,0,1):
                    x=j*.129
                    path('Overlapping scales',[(x+v,-.438+(z-.61)*.137,z+abs(v)*.65) for v in (-.067,0,.067)],.015,GILT)
    torso=joint('Chest',(0,0,1.14),'torso')
    old=set(ACTIVE.objects)
    w=[.458,.507,.369,.39,.454][i]
    d=w*.745
    ring_loft('Silk coat',[(1.041,w*.836,d*.805,0,0),(1.285,w,d,0,0),(1.608,w*.981,d*.88,0,0),
        (1.723,w*.84,d*.766,0,0),(1.83,.21,.169,0,0)],STEEL if i==0 else robe,32)
    ring_loft('Silk sash',[(1.033,w*.89,d*.858,0,0),(1.182,w*.983,d*.967,0,0)],shade,32)
    box('Brooch',(0,-d*.963,1.095),(.229,.065,.119),GOLD,.023)
    box('Belt insert',(0,-d-.032,1.095),(.136,.033,.073),SEA,.015)
    for s in (-1,1):
        path('Folded collar',[(s*.216,-.127,1.777),(s*.163,-d*.881,1.65),
              (0,-d-.019,1.48),(-s*.229,-d*.907,1.163)],.042,trim)
    if i==0:
        ring_loft('Full red mantle',[(.323,.712,.327,0,.339),(.64,.655,.329,0,.324),
             (1.62,.513,.241,0,.149),(1.778,.375,.203,0,.056)],robe,44,pleat=.088)
        loop('Cape piping',lambda a:(.713*math.cos(a)*(1+.088*math.cos(5*a)),.339+.327*math.sin(a)*(1+.088*math.cos(5*a)),.333),.026,GILT,72)
        sphere('Breastplate',(0,-.349,1.396),(.22,.05,.216),GOLD)
        sphere('Heart mirror',(0,-.376,1.396),(.154,.05,.154),shade)
        torus('Heart mirror rim',(0,-.429,1.396),.131,.013,GILT).rotation_euler.x=math.pi/2
        sphere('Sun',(0,-.426,1.396),(.072,.031,.072),GILT)
    elif i==1:
        sphere('Purse',(.448,-.27,.935),(.16,.139,.189),shade)
        drop(.483,-.409,.986,GOLD,.75)
        for j in range(13):
            a=(j-6)*.205
            sphere('Pearl necklace',(.298*math.sin(a),-.376+.134*abs(a),1.846-.353*math.cos(a)),(.039,)*3,PEARL if j%3 else GOLD)
    elif i==2:
        for j in range(3):
            torus('Draped shawl',(0,0,1.756-j*.052),.29+j*.021,.067,PEARL if j!=1 else GOLD).rotation_euler.x=.37
        path('Silk stole',[(.253,-.245,1.683),(.255,-.286,1.12),(.343,-.303,.65)],.078,PEARL)
        drop(.343,-.303,.65,GOLD,.7)
        for j in range(5):
            sphere('Gilt buttons',(-.122,-.266,1.22+.076*j),(.032,)*3,GILT)
    elif i==3:
        for s in (-1,1):
            path('Purple stole',[(s*.337,-.136,1.726),(s*.246,-.259,1.521),(s*.259,-.313,.69)],.067,shade)
            drop(s*.259,-.313,.69,GILT,.78)
    else:
        box('Tool apron',(0,-.307,1.395),(.508,.076,.474),WOOD,.055)
        torus('Scarf',(0,0,1.751),.295,.096,RED).rotation_euler.x=.21
        for j in range(3):
            bar('Chisel',((j-1)*.105,-.36,1.22),((j-1)*.118,-.361,1.51),.032,GILT if j==1 else INK)
        box('Pocket',(0,-.398,1.289),(.401,.057,.207),WOOD_EDGE,.031)
    portrait(i)
    hands=[
        [(-.436,-.334,1.294),(.568,-.391,1.542)],
        [(-.411,-.498,1.279),(.411,-.498,1.279)],
        [(-.429,-.409,1.345),(.633,-.269,1.694)],
        [(-.427,-.481,1.255),(.374,-.491,1.705)],
        [(-.462,-.387,1.21),(.484,-.421,1.572)]][i]
    for side,hand in zip((-1,1),hands):
        name='left' if side<0 else 'right'
        shoulder=(side*w*.806,.012,1.614)
        elbow=(side*(w+.134),-.106,1.283 if hand[2]<1.4 else 1.387)
        arm=joint(name+' arm',shoulder,name+'Upper')
        start=set(ACTIVE.objects)
        sphere('Sleeve',shoulder,(.209,.231,.182),robe)
        bar('Wide sleeve',shoulder,elbow,.191,robe,.204)
        sphere('Sleeve fold',elbow,(.2,.2,.172),robe)
        if i==0:
            for j in range(3):
                x=side*(w+.056+j*.036)
                sphere('Pauldrons',(x,0,1.691-j*.098),(.236,.281,.127),STEEL)
                loop('Armour rim',lambda a:(x+.226*math.sin(a),.278*math.cos(a),1.67-j*.098),.022,GILT)
        lower=joint(name+' forearm',elbow,name+'Lower')
        bind_objects(set(ACTIVE.objects)-start,arm)
        start=set(ACTIVE.objects)
        v=Vector(elbow); h=Vector(hand)
        wrist=v.lerp(h,.713)
        bar('Raised arm',v,h,.126,skin,.083)
        end=v.lerp(h,.37) if i==4 else wrist
        bar('Outward cuff',v,end,.192,shade if i==0 else robe,.16)
        bar('Contrast lining',v.lerp(end,.73),end,.176,trim,.162)
        bar('Sleeve piping',v.lerp(end,.65),v.lerp(end,.729),.18,GOLD)
        sphere('Hand',h,(.106,.097,.114),skin)
        sphere('Thumb',h+Vector((-.067*side,-.065,.033)),(.055,.059,.062),skin)
        if i==2 and side>0:
            for k in range(4):
                bar('Open hand',h+Vector((k*.031-.038,0,.029)),h+Vector((k*.054-.054,0,.183-.027*abs(k-1))),.031,skin,.023)
        bind_objects(set(ACTIVE.objects)-start,lower)
    equipment=joint('Signature prop',(0,0,0),'equipment')
    start=set(ACTIVE.objects)
    signature_prop(i)
    bind_objects(set(ACTIVE.objects)-start,equipment)
    bind_objects(set(ACTIVE.objects)-old,torso)


def role_figure(index):
    if index<5:
        return miniature(index)
    leader = index >= 6
    imperial = index == 5
    suit, skin, trim = ROLE_TOP[index], SKIN[index], TUNIC[index]
    if leader:
        collection('leader-'+LEADERS[index-6][0], 'Embassy • '+LEADERS[index-6][0])
    elif imperial:
        collection('emperor', '06 • Yongle court portrait')
    cylinder('Octagonal ebony display base', (0,0,.078), .66, .62, .156, DARK, 12, .024)
    cylinder('Gilded base bead', (0,0,.16), .60, .60, .029, GOLD, 32, .009)
    cylinder('Inlaid color plinth', (0,0,.185), .584, .566, .035, suit, 32, .006)
    for x in (-.22,.22):
        shoe = sphere('Cloth boot', (x,-.09,.27), (.133,.24,.081), INK)
        shoe.rotation_euler.z = x * .20
        box('Felt sole', (x,-.11,.222), (.245,.36,.047), DARK, .022, x*.18)
    y = -.015
    hems = [
        (.33,.449,.313,0,y), (.39,.47,.32,0,y), (.64,.43,.286,0,0),
        (.98,.34,.23,.015,0), (1.27,.294,.195,.017,.009), (1.39,.31,.183,.01,.011)
    ]
    ring_loft('Pleated skirt of the long robe', hems, suit, sectors=32, pleat=.041)
    ring_loft('Weighted folded hem', [(.341,.455,.317,0,y),(.385,.471,.323,0,y)], trim, 32, pleat=.04)
    upper_body = joint('Body pivot', (0,.012,1.35), 'torso')
    before_body = set(ACTIVE.objects)
    ring_loft('Upper jacket', [(1.29,.307,.20,.01,.012),(1.5,.355,.213,0,.005),
        (1.73,.409,.221,0,.005),(1.88,.35,.197,0,.008),(1.99,.205,.14,0,.008)], suit, 28, pleat=.019)
    ring_loft('Padded belt', [(1.28,.302,.211,.01,0),(1.415,.318,.214,.01,0)], DARK, 24)
    box('Brass belt clasp', (.012,-.219,1.347), (.174,.061,.103), GOLD, .018)
    box('Carved belt center', (.012,-.253,1.347), (.074,.019,.057), JADE, .01)
    for side in (-1,1):
        for i in range(3):
            sphere('Belt stud', (side*(.11+i*.047), -.215 + i*.008, 1.35), (.023,.016,.023), GILT)
    path('Crossed cream collar', [(-.176,-.104,1.965),(-.15,-.17,1.902),(-.096,-.199,1.849),
          (.038,-.211,1.773),(.171,-.203,1.724),(.208,-.189,1.62)], .031, CREAM)
    path('Outer robe piping', [(.165,-.115,1.946),(.119,-.194,1.904),(.045,-.212,1.82),
         (-.097,-.214,1.722),(-.158,-.203,1.564),(-.21,-.197,1.4)], .019, trim)
    path('Seam below belt', [(-.12,-.189,1.286),(-.055,-.233,1.07),
          (.004,-.274,.85),(.06,-.303,.595),(.11,-.33,.37)], .012, trim)
    for side in (-1,1):
        brace = [(-.43,-.34,1.49),(.42,-.31,1.5)][side > 0]
        shoulder = (side*.304,.025,1.785)
        elbow = (side*.435,-.091,1.58)
        direction = 'left' if side < 0 else 'right'
        upper_arm = joint('Upper arm ' + direction, shoulder, direction + 'Upper')
        before_upper = set(ACTIVE.objects)
        sphere('Rounded shoulder fabric', shoulder, (.172,.168,.151), suit)
        sphere('Rounded sleeve elbow', elbow, (.165,.16,.153), suit)
        bar('Billowing upper sleeve', shoulder, elbow, .165, suit, .175)
        lower_arm = joint('Forearm ' + direction, elbow, direction + 'Lower')
        bind_objects(set(ACTIVE.objects) - before_upper, upper_arm)
        before_lower = set(ACTIVE.objects)
        bar('Folded forearm sleeve', elbow, brace, .177, suit, .126)
        bar('Trim on sleeve opening', Vector(brace)+(Vector(elbow)-Vector(brace))*.12, Vector(brace), .13, trim, .13)
        hand = (-.336,-.402,1.485) if side < 0 else (.323,-.389,1.52)
        sphere('Hand', hand, (.092,.079,.081), skin)
        sphere('Thumb', (hand[0] - side*.051,hand[1]-.042,hand[2]+.032), (.048,.057,.044), skin)
        bind_objects(set(ACTIVE.objects) - before_lower, lower_arm)

    cylinder('Neck', (0,.005,2.02), .122,.11,.20,skin)
    sphere('Head', (0,-.034,2.239), (.244,.21,.283),skin)
    sphere('Jaw', (0,-.104,2.122), (.176,.142,.13),skin)
    sphere('Nose bridge', (.011,-.226,2.231), (.044,.033,.071),skin)
    sphere('Nose tip', (.011,-.256,2.197), (.058,.046,.036),skin)
    for side in [-1,1]:
        sphere('Ear', (side*.233,-.01,2.235),(.064,.056,.086),skin)
        sphere('Painted eye', (side*.096,-.223,2.258), (.039,.012,.018),INK)
        path('Carved eyebrow', [(side*.052,-.215,2.299),(side*.096,-.226,2.313),(side*.145,-.208,2.297)],.013,INK)
    path('Mouth', [(-.058,-.238,2.132),(0,-.25,2.123),(.064,-.238,2.133)], .011,BROWN)
    if index!=7:
        for side in [-1,1]:
            path('Painted moustache', [(side*.013,-.253,2.16),(side*.058,-.252,2.164),(side*.104,-.233,2.151),
                   (side*.117,-.222,2.133)],.016,INK)
    hat = INK if imperial else DARK
    ring_loft('Cap with sewn brim', [(2.376,.244,.207,0,.008),(2.416,.269,.222,0,.009),
        (2.48,.247,.20,0,.036),(2.62,.179,.156,0,.07),(2.65,.066,.07,0,.08)],hat,24)
    ring_loft('Contrasting hat-band', [(2.395,.249,.211,0,.01),(2.423,.268,.221,0,.011)], trim,24)
    held = joint('Role equipment', (0,0,0), 'equipment')
    before_held = set(ACTIVE.objects)
    if leader:
        embassy(index-6, suit)
    elif imperial:
        # Static court figure holding a rolled commission.
        scroll((0,-.461,1.51),.55)
        for side in [-1,1]:
            path('Upright wing', [(side*.11,.16,2.52),(side*.17,.15,2.71),
                 (side*.14,.10,2.79),(side*.075,.08,2.72),(side*.13,.08,2.55)], .039, INK, True)
            path('Long whiskers', [(side*.106,-.235,2.15),(side*.151,-.24,2.04),
                 (side*.158,-.245,1.975)], .022, DARK)
            sphere('Gilt shoulder roundel',(side*.366,-.141,1.79),(.084,.021,.081),GILT)
            for i in range(4):
                sphere('Pearl embroidery',(side*(.26+i*.04),-.232, .472 + .044*i),(.035,.025,.036),GILT)
        ring_loft('Carved beard', [(1.879,.022,.02,0,-.287),(2.005,.101,.065,0,-.21),
                  (2.115,.131,.049,0,-.198)], INK, sectors=28,pleat=.08)
        sphere('Gold sun',(0,-.214,2.47),(.051,.025,.05),GILT)
        sphere('Chest medallion',(0,-.212,1.691),(.152,.026,.151),RED)
        path('Cloud brocade',[(.105*math.sin(i*.34),-.244,1.691+.106*math.cos(i*.34)) for i in range(19)],.012,GILT,True)
        path('Gold dragon',[(.041,-.25,1.754),(-.04,-.25,1.738),(-.053,-.25,1.7),(.041,-.25,1.67),(-.035,-.25,1.62)],.016,GILT)
    bind_objects(set(ACTIVE.objects) - before_held, held)
    bind_objects(set(ACTIVE.objects) - before_body, upper_body)

def scroll(at, scale=1):
    x,y,z = at
    cylinder_obj = bar('Rolled treaty with exposed edges',(x-.66*scale,y,z),(x+.66*scale,y,z),.16*scale,CREAM)
    for side in [-1,1]:
        bar('Rosewood scroll finial',(x+side*.65*scale,y,z),(x+side*.76*scale,y,z),.111*scale,WOOD)
        sphere('Gilt end cap',(x+side*.759*scale,y,z),(.04*scale,.09*scale,.09*scale),GOLD)
    box('Fold of the treaty',(x+.035*scale,y-.10*scale,z-.13*scale),(.88*scale,.081*scale,.16*scale),CREAM,.019*scale)
    bar('Silk ribbon',(x-.08*scale,y-.12*scale,z-.085*scale),(x-.08*scale,y-.12*scale,z+.09*scale),.035*scale,RED)
    return cylinder_obj

def abacus(at, scale, upright=False):
    x,y,z = at
    if upright:
        box('Abacus frame',(x,y,z),(1.48*scale,.18*scale,.85*scale),WOOD,.049*scale)
        box('Abacus ebony backing',(x,y-.11*scale,z),(1.18*scale,.04*scale,.56*scale),DARK,.01)
        for i in range(6):
            a = x + (i-2.5)*.18*scale
            bar('Abacus rod',(a,y-.141*scale,z-.29*scale),(a,y-.141*scale,z+.29*scale),.016*scale,GILT)
            for j in range(4):
                height = (j-1.6)*.135*scale
                sphere('Abacus bead',(a,y-.147*scale,z+height),(.063*scale,.052*scale,.045*scale),GOLD if j==3 else RED)

def chest(at, scale=1, angle=0):
    x,y,z = at
    box('Lacquered cargo chest',(x,y,z+.31*scale),(1.32*scale,.91*scale,.62*scale),WOOD,.067*scale,angle)
    box('Fitted cargo lid',(x,y,z+.647*scale),(1.40*scale,1.00*scale,.135*scale),RED,.039*scale,angle)
    for i in [-1,1]:
        dx = i*.47*scale
        box('Brass corner bar',(x+dx,y-.463*scale,z+.33*scale),(.103*scale,.05*scale,.61*scale),GOLD,.015*scale)
        box('Brass strap on lid',(x+dx,y,z+.72*scale),(.10*scale,.91*scale,.035*scale),GOLD,.012*scale)
        for j in [0,1,2]:
            sphere('Strap rivet',(x+dx,y-.495*scale,z+(.16+j*.17)*scale),(.024*scale,.014*scale,.024*scale),GILT)
    box('Lock plate',(x,y-.507*scale,z+.575*scale),(.223*scale,.06*scale,.196*scale),GOLD,.019*scale)
    box('Lock recess',(x,y-.543*scale,z+.57*scale),(.035*scale,.015*scale,.05*scale),DARK,.005*scale)
    for h in [.18,.37]:
        box('Lacquered slat',(x,y-.462*scale,z+h*scale),(1.22*scale,.035*scale,.027*scale),WOOD_EDGE,.006*scale)

def cash(at, scale=1, tilt=.0):
    x,y,z = at
    verts=[]
    count=24
    for height in (-.038,.038):
        for i in range(count):
            a = math.tau*i/count
            verts.append((.29*math.cos(a),.29*math.sin(a),height))
        for i in range(count):
            a = math.tau*i/count
            radius = .082/max(abs(math.sin(a)), abs(math.cos(a)))
            verts.append((radius*math.cos(a),radius*math.sin(a),height))
    faces=[]
    for i in range(count):
        j=(i+1)%count
        faces.extend([(i,j,j+2*count,i+2*count),(i,i+count,j+count,j),
                      (i+2*count,j+2*count,j+3*count,i+3*count),(i+count,i+3*count,j+3*count,j+count)])
    token=mesh('Cast cash coin, square hole',verts,faces,GOLD,.011)
    token.location = (x,y,z)
    token.scale = (scale,)*3
    token.rotation_euler.y = tilt
    lip=torus('Raised cast rim',(0,0,0),.251,.013,GILT)
    lip.parent=token
    lip.location=(0,0,.043)
    for i in [0,1,2,3]:
        a=i*math.tau/4
        glyph=box('Cast ideogram stroke',(0,0,0),(.044,.023,.013),DARK,.004)
        glyph.parent=token
        glyph.location=(.153*math.sin(a),.153*math.cos(a),.043)
        glyph.rotation_euler.z=a

def book(at, scale=1, tilt=0):
    x,y,z=at
    for side in [-1,1]:
        cover=box('Bound blue cover',(x+side*.42*scale,y,z),( .91*scale,1.31*scale,.078*scale),INK,.027*scale)
        cover.rotation_euler.y = side * -.17 + tilt
        leaves=box('Laid paper folio',(x+side*.424*scale,y,z+.077*scale),(.80*scale,1.2*scale,.101*scale),CREAM,.02*scale)
        leaves.rotation_euler.y = side * -.17 + tilt
        for j in range(5):
            level=z+(.113+.016*j)*scale
            box('Printed brush line',(x+side*.446*scale,y-(j-2)*.164*scale,level),(.51*scale,.017*scale,.012*scale),STITCH,.003*scale)
    bar('Spine binding',(x,y-.64*scale,z+.055*scale),(x,y+.64*scale,z+.055*scale),.047*scale,WOOD)

def mallet(at, scale=1):
    x,y,z = at
    bar('Carpenters mallet shaft',(x-.06*scale,y,z-.82*scale),(x,y,z+.073*scale),.09*scale,WOOD_EDGE,.069*scale)
    box('Heavy iron head',(x,y,z+.15*scale),(.82*scale,.47*scale,.46*scale),STONE,.091*scale)
    for side in [-1,1]:
        box('Reinforced striking face',(x+side*.401*scale,y,z+.15*scale),(.108*scale,.478*scale,.478*scale),GOLD,.047*scale)
    box('Carved grip band',(x-.044*scale,y,z-.53*scale),(.196*scale,.171*scale,.107*scale),BROWN,.025*scale)

def compass(at, scale=1):
    x,y,z = at
    cylinder('Compass lacquer bezel',(x,y,z),.37*scale,.37*scale,.16*scale,DARK,32)
    torus('Round brass rim',(x,y,z+.10*scale),.322*scale,.028*scale,GOLD)
    cylinder('Parchment compass card',(x,y,z+.081*scale),.307*scale,.307*scale,.045*scale,CREAM,32)
    for i in range(12):
        a=i*math.tau/12
        dx,dy=math.sin(a),math.cos(a)
        bar('Compass graduation',(x+.227*scale*dx,y+.227*scale*dy,z+.111*scale),
            (x+.282*scale*dx,y+.282*scale*dy,z+.111*scale),(.011 if i%3==0 else .006)*scale,INK)
    mesh('Cinnabar compass pointer',[(x,y+.26*scale,z+.13*scale),(x-.047*scale,y,z+.13*scale),
        (x+.047*scale,y,z+.13*scale)],[(0,1,2)],RED)
    mesh('Blued compass pointer',[(x,y-.24*scale,z+.129*scale),(x+.047*scale,y,z+.129*scale),
        (x-.047*scale,y,z+.129*scale)],[(0,1,2)],INK)
    sphere('Brass compass pivot',(x,y,z+.137*scale),(.037*scale,)*3,GOLD)

def props():
    collection('buy', '06 • Lacquered cargo')
    chest((-.32,.09,0), .92)
    chest((.54,.28,0), .59)
    chest((.04,-.30,.70), .55)
    collection('sell', '07 • String of Ming cash')
    for i in range(5):
        cash((-.43,.08,.05+.073*i),.94)
    for i in range(3):
        cash((.34,.15,.045+.075*i),.79)
    cash((.52,-.26,.063),.91,-.12)
    cash((-.01,-.35,.24),.82,-.84)
    path('Braided red string',[(-.52,.07,.43),(-.74,.11,.45),(-.91,.13,.39),(-.83,-.13,.27),
        (-.66,-.42,.19),(-.41,-.49,.17),(-.26,-.40,.24),(-.37,-.21,.38),(-.52,.07,.43)],.031,RED)
    collection('resupply', '08 • Celadon water and provision flask')
    ring_loft('Throwing rings in a glazed water flask',[(0,.31,.31,0,0),(.07,.44,.44,0,0),(.33,.54,.54,0,0),
        (.55,.50,.50,0,0),(.73,.33,.33,0,0),(.95,.15,.15,0,0),(1.03,.20,.20,0,0)],JADE,32)
    cylinder('Wooden stopper',(0,0,1.09),.154,.164,.14,WOOD)
    torus('Rim below stopper',(0,0,1.018),.165,.047,STONE)
    torus('Gold shoulder band',(0,0,.70),.365,.025,GOLD)
    torus('Dark base band',(0,0,.054),.391,.046,ROOF)
    path('Shoulder carrying cord',[(.33,-.10,.73),(.57,-.128,.8),(.71,-.195,.60),(.71,-.178,.32),
        (.56,-.151,.24),(.47,-.09,.29)],.042,STITCH)
    ring_loft('Dry ration sack',[(0,.22,.20,.57,-.14),(.07,.38,.34,.63,-.16),(.29,.36,.31,.64,-.16),
        (.43,.20,.19,.64,-.16),(.51,.12,.14,.64,-.16),(.63,.198,.157,.64,-.16)],CREAM,18,pleat=.035)
    torus('Ration sack tie',(.64,-.16,.522),.137,.023,STITCH)
    collection('diplomacy', '09 • Treaty and cinnabar seal')
    scroll((-.129,.052,.19),1.05)
    box('Square stone seal',( .36,-.366,.14),(.57,.48,.24),RED,.044)
    box('Sealing face',(.36,-.366,.051),(.557,.47,.075),BROWN,.009)
    ring_loft('Carved badge handle',[(.24,.19,.17,.36,-.366),(.35,.136,.127,.36,-.366),
              (.48,.143,.14,.36,-.366),(.62,.074,.075,.36,-.366)],RED,16)
    sphere('Carved seal finial',(.36,-.366,.592),(.19,.13,.095),RED)
    for i in [-1,0,1]:
        sphere('Gilt seal ornament',(.36+i*.095,-.481,.565),(.035,.017,.041),GOLD)
    collection('explore', '10 • Pilot journal and compass')
    book((-.19,.09,.11),1.01)
    compass((.56,-.39,.235),1.03)
    bar('Bamboo brush',(-.76,-.25,.40),(-.38,.68,.44),.026,WOOD_EDGE)
    bar('Ink-stained bristle',(-.76,-.25,.40),(-.85,-.51,.37),.038,INK,.01)
    collection('build', '11 • Shipwright mallet and square')
    mallet((-.13,.08,1.05),1.05)
    box('Carpenter framing square, arm',( .36,-.34,.07),(.19,1.21,.13),WOOD_EDGE,.027)
    box('Carpenter framing square, shoulder',(.66,-.83,.076),(.68,.19,.135),WOOD_EDGE,.025)
    for i in range(7):
        dx = -.63 + i*.118
        box('Measurement notch',(.365,dx,.147),(.079,.014,.011),DARK,.002)
    box('Shipwright plan',(-.42,-.26,.057),(.65,1.0,.074),CREAM,.022,-.15)

# Each tuple describes a mast (step, head, width, foot). The first bears the fleet seal.
RIGS=[
    [(0,2.655,1.116,.923),(-.974,2.109,.779,1.238),(.928,2.121,.785,.961)],
    [(-.46,2.325,1.376,1.095),(.743,1.98,1.018,1.025)],
    [(.024,2.68,1.991,.876),(-1.025,1.81,.632,.879)],
    [(.32,2.544,1.177,.944),(-.735,2.033,.781,1.32), (1.154,1.647,.41,.837)],
    [(-.582,2.258,1.39,1.073)]
]

def seal(i,point,r):
    # The devices sit on both faces. Follow the actual billow instead of a flat decal.
    for side in (-1,1):
        def p(x,z,h=0):
            a,b,c=point(x*r,z*r)
            return a,b+side*(.033+h),c
        def disc(name,rad,h,col):
            # Subdivide the disc so it cannot intersect battens as the sail curves.
            pts=[p(0,0,h)]
            faces=[]
            for band in range(1,5):
                start=len(pts)
                for a in range(40):
                    t=a*math.tau/40
                    pts.append(p(rad*band/4*math.sin(t),rad*band/4*math.cos(t),h))
                    j,k=start+a,start+(a+1)%40
                    faces.append((0,j,k) if band==1 else (j-40,j,k,k-40))
            mesh(name,pts,faces,col,smooth=True)
        disc('Painted seal',1,0,SHADOWS[i])
        loop('Gilt roundel',lambda a:p(math.sin(a),math.cos(a),.009),.021,GILT,40)
        loop('Fine ring',lambda a:p(.842*math.sin(a),.842*math.cos(a),.015),.008,GOLD,40)
        def mark(seq,thick=.022,closed=False):
            path('Fleet insignia',[p(x,z,.034) for x,z in seq],thick,PEARL,closed)
        if i==0:
            disc('Solar disc',.404,.035,GILT)
            for a in range(8):
                t=a*math.pi/4
                mark([(s*math.sin(t),s*math.cos(t)) for s in (.51,.714)],.021)
        elif i==1:
            disc('Square-hole cash',.648,.029,GILT)
            mesh('Square hole',[p(x,z,.054) for x,z in ((-.242,-.242),(.242,-.242),(.242,.242),(-.242,.242))],[(0,1,2,3)],SHADOWS[1])
        elif i==2:
            mark([(-.705,.319),(-.29,.234),(0,-.08),(.29,.234),(.705,.319)],.041)
            mark([(-.423,-.105),(0,-.426),(.423,-.105)],.023)
        elif i==3:
            mark([(math.cos(j*math.pi/4)*(.744 if j%2==0 else .21),math.sin(j*math.pi/4)*(.744 if j%2==0 else .21)) for j in range(8)],.027,True)
        else:
            mark([(-.318,-.534),(.204,.321)],.042)
            mark([(-.242,.56),(.588,.103)],.073)

def set_sail(i,k,rig):
    x,top,width,foot=rig
    cloth=DYES[i]
    fast=i==2
    slant=-.4 if fast else -.115 if i==3 else .045
    def panel(u,v):
        span=width*(1+.084*math.sin(v*math.pi)-(.792 if fast else .268)*v)
        return (x+(u-.456)*span+slant*v,
                -.057-.221*math.sin(math.pi*u)*(.734+.266*math.sin(v*math.pi))*width,
                foot+(top-foot)*v+(.254 if fast else .115)*(u-.5)*(1 if not fast else 1-v))
    bar('Tapered mast',(x,0,.58),(x+slant,0,top+.23),.051,WOOD,.029)
    bar('Mast step',(x,0,.568),(x,0,.789),.071,GOLD)
    cols,rows=16,16
    sheet=mesh('Battened silk', [panel(u/cols,v/rows) for v in range(rows+1) for u in range(cols+1)],
        [(v*(cols+1)+u,v*(cols+1)+u+1,(v+1)*(cols+1)+u+1,(v+1)*(cols+1)+u)
        for v in range(rows) for u in range(cols)],cloth,smooth=True)
    sheet.modifiers.new('Canvas thickness','SOLIDIFY').thickness=.009
    for v in [0,.125,.25,.375,.5,.625,.75,.875,1]:
        edge=v in [0,1]
        path('Bamboo batten',[panel(j/16,v) for j in range(17)],.021 if edge else .009,GILT if edge else SHADOWS[i])
    for u in [0,.053,.947,1]:
        path('Gilt selvedge',[panel(u,j/16) for j in range(17)],.014 if u in (0,1) else .007,PEARL if i==2 else GILT)
    for v in (.069,.937):
        path('Sail border',[panel(j/16,v) for j in range(17)],.01,GILT)
    mast=x+slant
    for s in [-1,1]:
        path('Backstay',[(mast,0,top+.089),(x-.225,.23*s,top*.66),(max(-1.326,x-.419),.303*s,.736)],.011,STITCH)
    sphere('Finial',(mast,0,top+.232),(.046,)*3,GILT)
    if k==0:
        seal(i,lambda a,b:panel(.51+a/width,.48+b/(top-foot)),.32 if i in (0,2,3) else .298)
        length=[.85,.602,1.204,.739,.675][i]
        for idx in range(2 if i in (0,2) else 1):
            def streamer(t,b):
                return (mast-length*t,.121*math.sin(t*math.tau),
                        top+.218-.119*idx+.062*math.sin(6*t)-.055*t-b*(.077 if i in (0,2) else .137)*(1-.58*t))
            flag=mesh('Silk pennants',[streamer(t/14,b) for t in range(15) for b in [0,1]],
                [(2*j,2*j+1,2*j+3,2*j+2) for j in range(14)],cloth if idx==0 else PEARL,smooth=True)
            flag.modifiers.new('Silk thickness','SOLIDIFY').thickness=.012
            path('Pennant piping',[streamer(t/14,0) for t in range(15)],.009,GILT)

def deck_fittings(i):
    paint=DYES[i]
    if i in (0,3,4):
        # Quarterdeck with swept eaves. The survey ship carries an armillary ring.
        x=-1.03
        top=1.04 if i!=3 else 1.198
        box('Stern gallery',(x,0,(top+.613)/2),(.671,.656,top-.613),SHADOWS[i],.036)
        for s in (-1,1):
            for j in range(4):
                xx=x-.247+j*.163
                box('Lattice frame',(xx,s*.338,top-.171),(.136,.031,.199),GOLD,.013)
                box('Lantern light',(xx,s*.361,top-.171),(.091,.019,.15),PEARL,.007)
                box('Lattice',(xx,s*.377,top-.171),(.021,.013,.163),WOOD,.004)
            path('Flying eaves',[(x+t*.104,s*.419,top+.006*t*t) for t in range(-4,5)],.037,GILT)
        for j in range(-4,5):
            xx=x+j*.094
            z=top+j*j*.006
            path('Glazed roof tiles',[(xx,-.431,z),(xx,0,z+.133),(xx,.431,z)],.057,ROOF if i!=3 else INK)
        if i==3:
            bar('Sight pole',(-1.305,0,1.176),(-1.305,0,1.589),.044,GOLD)
            for a in (0,.716,1.57):
                torus('Survey instrument',(-1.305,0,1.715),.225,.019,GILT).rotation_euler.x=a
            sphere('Star',(-1.305,0,1.715),(.079,)*3,GOLD)
    if i==0:
        path('Carved prow',[(1.234,0,.694),(1.55,0,.857),(1.592,0,1.091),(1.486,0,1.188),(1.386,0,1.095)],.056,GOLD)
        for s in (-1,1):
            sphere('Stern lantern',(-1.306,s*.404,.905),(.086,.085,.132),RUBY)
            drop(-1.306,s*.404,.803,GOLD,.62)
    elif i==1:
        for j in range(4):
            for side in [-1,1]:
                chest((-1.087+j*.64,side*.206,.638),.407)
        for s in [-1,1]:
            for j in range(4):
                x=-.922+j*.538
                sphere('Ceramic storage jar',(x,s*.486,.704),(.129,.129,.155),SEA)
                cylinder('Jar lid',(x,s*.486,.858),.097,.085,.048,GOLD)
    elif i==2:
        bar('Long beakhead',(1.008,0,.593),(1.869,0,.927),.068,WOOD,.031)
        path('Fore stay',[(1.846,0,.913),(-.374,0,2.783)],.013,GOLD)
        for s in [-1,1]:
            for j in range(5):
                x=-.921+j*.366
                bar('Sweeping oar',(x,s*.375,.737),(x-.34,s*.888,.176),.021,WOOD_EDGE)
                bar('Lacquered oar blade',(x-.23,s*.724,.358),(x-.369,s*.931,.139),.042,paint,.067)
    elif i==4:
        for s in [-1,1]:
            bar('Derrick stand',(.379,s*.39,.592),(.518,0,1.548),.045,WOOD_EDGE)
        bar('Lifting boom',(.209,0,.626),(1.363,0,1.983),.067,WOOD_EDGE,.049)
        path('Block tackle',[(-.508,0,2.29),(1.363,0,1.983),(1.363,0,1.334)],.018,STITCH)
        for j in (0,1):
            sphere('Pulley wheel',(1.364,0,1.954-j*.559),(.079,.066,.079),GOLD)
        chest((1.337,0,1.019),.424)
        for s in [-1,1]:
            for j in range(3):
                bar('Stacked timber',(-.696,s*.493,.669+.129*j),(.766,s*.493,.669+.129*j),.072,WOOD_EDGE)
            for x in (-.443,.48):
                torus('Timber lashing',(x,s*.493,.8),.153,.025,INK).rotation_euler.y=math.pi/2

def fleet_ship(i):
    collection('junk-'+str(i),'Ship • '+ROLE_NAME[i])
    hull_shape(i)
    deck_fittings(i)
    for k,rig in enumerate(RIGS[i]):
        set_sail(i,k,rig)


def hull_shape(index):
    stations = [-1.46,-1.31,-.96,-.57,-.16,.36,.82,1.14,1.45,1.57]
    widths = [.16,.36,.46,.52,.543,.51,.43,.33,.166,.035]
    mass=[1,1.19,.73,.966,1.11][index]
    widths=[v*mass for v in widths]
    levels = [(.14,.34),(.207,.66),(.30,.87),(.432,1),(.567,.982)]
    verts=[]
    for offset,f in levels:
        for sign in [-1,1]:
            for i,x in enumerate(stations):
                rake = .10 * (abs(x) / 1.55) ** 4
                verts.append((x, sign*widths[i]*f, offset+rake))
    n=len(stations)
    faces=[]
    for level in range(len(levels)-1):
        shift=level*2*n
        for side in [0,1]:
            off=shift+side*n
            for i in range(n-1):
                f=(off+i,off+i+1,off+i+1+2*n,off+i+2*n)
                faces.append(tuple(reversed(f)) if side==1 else f)
        faces.extend([(shift,shift+2*n,shift+3*n,shift+n),
                      (shift+n-1,shift+n*2-1,shift+4*n-1,shift+3*n-1)])
    faces.append(tuple(reversed(list(range(n)) + list(reversed(range(n,2*n))))))
    deck=2*n*(len(levels)-1)
    faces.append(tuple(list(range(deck,deck+n)) + list(reversed(range(deck+n,deck+2*n)))))
    hull=mesh('Raised wooden hull and transom',verts,faces,WOOD,.024,smooth=True)
    hull.data.materials.append(WOOD_EDGE)
    hull.data.materials.append(DARK)
    hull.data.polygons[-1].material_index=1
    for sign in [-1,1]:
        for h,w,col,r in [(.225,.72,DARK,.025),(.282,.84,WOOD_EDGE,.012),(.375,.965,DYES[index],.057),
                          (.424,.999,GOLD,.015),(.549,1.010,SHADOWS[index],.031),(.575,.982,GILT,.012)]:
            line=[(x,sign*widths[i]*w,h+.10*(abs(x)/1.55)**4) for i,x in enumerate(stations)]
            path('Continuous hull strake',line,r,col)
        for i in range(2,7):
            sphere('Brass rivet',(stations[i],sign*widths[i],.479),(.035,.026,.035),GILT)
        for r,material in ((.114,GOLD),(.078,PEARL),(.046,HAIR)):
            sphere('Painted bow eye',(1.348,sign*(.222*mass+.104-r*.56),.526),(r,.039,r),material)
        for i in range(2,8):
            x=stations[i]
            y=sign*(widths[i]*.971)
            bar('Deck rail stanchion',(x,y,.56),(x,y,.765),.027,WOOD_EDGE,.024)
        path('Carved rail molding',[(x,sign*w*.98,.75+.10*(abs(x)/1.55)**4) for x,w in zip(stations[1:-1],widths[1:-1])],.023,WOOD_EDGE)
    for i in range(7):
        y=(i-3)*.109
        box('Deck strakes',(.01,y,.578),(1.9-abs(i-3)*.14,.013,.009),STITCH,.002)

def junk():
    collection('treasure-ship', '12 • Three-masted treasure junk')
    hull_shape(0)
    box('Stern cabin',(-1.02,0,.79),(.66,.63,.38),RED,.045)
    box('Cabin roof',(-1.02,0,1.003),(.78,.75,.096),DARK,.047)
    box('Gilded stern panel',(-1.371,0,.845),(.023,.57,.271),GOLD,.015)
    for side in [-1,1]:
        for i in range(3):
            x=-1.225+.193*i
            box('Jade-inset cabin window',(x,side*.322,.822),(.146,.018,.139),GILT,.011)
            box('Window pane',(x,side*.334,.822),(.115,.014,.108),ROOF,.01)
            box('Window mullion',(x,side*.344,.823),(.017,.012,.103),GOLD,.004)
    box('Bow pinboard',(1.28,0,.669),(.31,.296,.135),WOOD_EDGE,.033)
    bar('Steering rudder and pivot',(-1.53,0,.17),(-1.53,0,.692),.034,WOOD)
    box('Steering rudder blade',(-1.59,0,.281),(.143,.053,.32),DARK,.025)
    for i,(x,top,wide) in enumerate([(-.86,1.85,.77),(-.004,2.59,1.08),(.81,2.13,.79)]):
        bar('Lower mast collar',(x,0,.576),(x,0,.719),.065,GOLD)
        bar('Tapered mast',(x,0,.568),(x-.06,0,top+.19),.044,WOOD,.023)
        bottom=.90 if i!=1 else .89
        def panel(u,v):
            profile=wide * (1+.08*math.sin(v*math.pi)-.32*v)
            xx=x+(u-.44)*profile+.055*v
            yy=-.016-.225*math.sin(u*math.pi)*math.sin((v*.78+.1)*math.pi)*wide
            zz=bottom+(top-bottom)*v+.09*(u-.5)*(v*.45+.52)
            return xx,yy,zz
        cols,rows=14,12
        sail_verts=[panel(u/cols,v/rows) for v in range(rows+1) for u in range(cols+1)]
        sail_faces=[(v*(cols+1)+u, v*(cols+1)+u+1, (v+1)*(cols+1)+u+1,(v+1)*(cols+1)+u)
                    for v in range(rows) for u in range(cols)]
        skin=mesh('Wind-filled linen sail',sail_verts,sail_faces,CREAM,smooth=True)
        solid=skin.modifiers.new('Stitched canvas thickness','SOLIDIFY')
        solid.thickness=.009
        for v in [0,.125,.25,.375,.5,.625,.75,.875,1]:
            path('Junk sail stitched bamboo battens',[panel(u/14,v) for u in range(15)],.017 if v in [0,1] else .012,STITCH)
        for u in [0,.31,.64,1]:
            path('Hems and seamed panels',[panel(u,v/12) for v in range(13)],.009,GOLD if u in [0,1] else PALE)
        for side in [-1,1]:
            path('Rigged hemp shrouds',[(x-.05,0,top+.12),(x-.36,side*.21,top*.75),(x-.52,side*.355,.715)],.013,STITCH)
        if i==1:
            flag=mesh('Pavilion vermilion signal flag',[(x-.06,0,top+.18),(x+.48,-.073,top+.16),
                 (x+.43,-.087,top-.01),(x+.11,-.034,top+.025),(x-.06,0,top+.011)],[(0,1,2,3,4)],RED)
            solid=flag.modifiers.new('Flag thickness','SOLIDIFY')
            solid.thickness=.009
            path('Woven gilt flag edging',[(x-.06,0,top+.18),(x+.48,-.073,top+.16),(x+.43,-.087,top-.01),
                 (x+.11,-.034,top+.025),(x-.06,0,top+.011)],.009,GOLD)
    for x in [-.5,.61]:
        for side in [-1,1]:
            torus('Brass mooring ring',(x,side*.46,.61),.041,.011,GOLD)
    chest((-.378,.186,.587),.253)

def roof_panel(loc,width,depth,height,paint):
    x,y,z = loc
    rows,cols=6,12
    for side in [-1,1]:
        def coordinate(v,u):
            along=width*((u-.5)*(1+.16*v))
            down=side*(.074+depth*.55*v)
            curve=height*(1-v)**1.57 + .075*v*abs(u-.5)**2*4
            return x+along,y+down,z+curve
        for i in range(cols):
            u=i/cols
            verts=[coordinate(j/rows,a) for j in range(rows+1) for a in [u,(i+1)/cols]]
            faces=[(2*j,2*j+1,2*j+3,2*j+2) for j in range(rows)]
            part=mesh('Curved ceramic roof panel',verts,faces,paint,smooth=True)
            thickness=part.modifiers.new('Ceramic thickness','SOLIDIFY')
            thickness.thickness=.034
            path('Overlapping pan tiles',[coordinate(j/rows,u) for j in range(rows+1)],.015,GOLD if i in [0,cols-1] else paint)
        path('Curved eave cap',[coordinate(1,i/18) for i in range(19)],.028,INK)
    path('Glazed ridge crest',[(x-.53*width,y,z+height+.06),(x-.43*width,y,z+height+.022),
         (x+.43*width,y,z+height+.022),(x+.53*width,y,z+height+.06)],.038,GOLD)
    for side in [-1,1]:
        sphere('Ridge finial',(x+side*.53*width,y,z+height+.09),(.045,.043,.073),GOLD)

def pavilion(loc,width, levels, paint):
    x,y,z=loc
    for level in range(levels):
        w=width * .74**level
        h=z+level*.51*width
        box('Foundation stone slab',(x,y,h+.075*w),(1.035*w,.71*w,.15*w),STONE,.034*w)
        box('Stucco infill',(x,y,h+.28*w),(.802*w,.538*w,.31*w),SAND,.03*w)
        for a in [-1,1]:
            for b in [-1,1]:
                cylinder('Lacquer pillar',(x+a*.36*w,y+b*.278*w,h+.284*w),.051*w,.044*w,.32*w,RED,10)
        box('Deep-set door',(x,y-.278*w,h+.253*w),(.207*w,.041*w,.259*w),DARK,.018*w)
        for side in [-1,1]:
            box('Decorated shutter',(x+side*.262*w,y-.281*w,h+.292*w),(.116*w,.036*w,.141*w),ROOF,.014*w)
        box('Gilded cornice',(x,y,h+.43*w),(.988*w,.66*w,.068*w),GOLD,.017*w)
        roof_panel((x,y,h+.447*w),1.02*w,.706*w,.29*w,paint)

def settlement(key):
    collection(key, {'malacca':'13 • Malacca customs wharf','east-port':'14 • Eastern tiled harbor',
         'west-port':'15 • Western domed harbor'}[key])
    cylinder('Limestone display-island edge',(0,0,.073),.788,.753,.146,STITCH,20)
    cylinder('Cut stone display-island',(0,0,.164),.752,.72,.068,SAND,20,.011)
    if key=='malacca':
        pavilion((0,.07,.175),1.05,2,RED)
        pavilion((-.558,-.258,.175),.47,1,ROOF)
        for i in range(7):
            box('Teak pier decking',(i*.094-.28,-.71,.163),(.09,.563,.08),WOOD_EDGE,.008)
        for x in [-.282,.282]:
            cylinder('Driven pier post',(x,-.942,.115),.042,.042,.25,WOOD)
        chest((.55,-.19,.215),.222)
    elif key=='east-port':
        pavilion((0,.02,.175),.98,1,ROOF)
        roof_panel((0,.02,.842),.64,.49,.222,ROOF)
        for x in [-.257,0,.257]:
            box('Cut entrance step',(x,-.48,.191),(.233,.137,.093),SAND,.019)
        for x in [-.565,.542]:
            cylinder('Jade harbor lamp pillar',(x,-.14,.34),.062,.045,.32,WOOD,8)
            sphere('Gilt harbor lamp',(x,-.14,.529),(.09,.083,.095),GOLD)
    else:
        box('Limestone arcaded inn',(0,.025,.407),(.921,.692,.431),SAND,.048)
        box('Terrace cornice',(0,.025,.644),(1.05,.76,.11),STONE,.03)
        for x in [-.29,0,.29]:
            box('Open arcade portal',(x,-.335,.368),(.138,.043,.263),DARK,.03)
            sphere('Arched opening',(x,-.353,.507),(.075,.026,.071),DARK)
            cylinder('Arcade column',(x+.118,-.384,.423),.036,.035,.39,SAND,10)
        ring_loft('Glazed onion dome',[(.676,.297,.279,0,.062),(.756,.337,.308,0,.061),
            (.849,.331,.305,0,.061),(.938,.255,.236,0,.066),(1.013,.103,.101,0,.067),
            (1.059,.019,.019,0,.067)],JADE,24)
        sphere('Dome gilt finial',(0,.067,1.095),(.045,.045,.071),GOLD)
        cylinder('Minaret',( .54,.281,.595),.127,.093,.846,SAND,12)
        cylinder('Minaret gallery',(.54,.281,.958),.141,.141,.081,GOLD,12)
        cylinder('Minaret dome',(.54,.281,1.091),.12,.022,.16,ROOF,12)

def palm(x, y, height):
    crown = (x+.09, y, height+.2)
    bar('Palm trunk', (x,y,.14), crown, .044, WOOD, .025)
    for i in range(9):
        a = i*math.tau/9
        length = .28 + .06*(i%3)
        def leaf(u, v, dz):
            return (crown[0]+length*u*math.cos(a)-v*math.sin(a),
                    y+length*u*math.sin(a)+v*math.cos(a), crown[2]+dz)
        mesh('Arching palm frond', [crown, leaf(.5,-.075,.062), leaf(.51,0,.111),
             leaf(.5,.075,.062), leaf(1,0,-.16+.08*(i%3))],
             [(0,1,2),(0,2,3),(2,1,4),(3,2,4)], ROOF if i%2 else JADE)

def ocean_harbor(key):
    collection(key, 'Ports • ' + key)
    box('Quay foundation', (0,0,.076), (1.78,1.05,.16), WOOD, .056)
    box('Brass waterline', (0,0,.13), (1.8,1.06,.034), GOLD, .012)
    for i in range(15):
        box('Quay plank', ((i-7)*.12,0,.17), (.117,1.08,.055), WOOD_EDGE, .007)
    for x in (-.84,-.46,.46,.84):
        cylinder('Bollard', (x,-.505,.158), .048,.048,.32, DARK, 10)
        cylinder('Rope binding', (x,-.505,.26), .054,.054,.045, GILT, 10)
    if key in ('hormuz','adan','mogadishu'):
        # Limewashed arcades, a stepped watchtower or paired domes.
        facades = {
            'hormuz': [(-.27,.08,.94,.63),(.44,-.14,.47,.43)],
            'adan': [(-.44,.07,.61,.84),(.2,.03,.79,.51)],
            'mogadishu': [(-.42,-.07,.6,.43),(.13,.14,.78,.72)]
        }
        for x,y,w,h in facades[key]:
            wall = SAND if key=='adan' else BONE
            box('Plaster facade',(x,y,.2+h/2),(w,w*.76,h),wall,.025)
            for i in (-1,0,1):
                ax = x+w*i*.29
                box('Arcade opening',(ax,y-w*.385,.2+h*.27),(w*.17,.027,h*.54),DARK,.01)
                sphere('Curved arch',(ax,y-w*.385,.2+h*.54),(w*.086,.017,w*.111),DARK)
            box('Moulded parapet',(x,y,.2+h),(w*1.07,w*.81,.069),WOOD_EDGE,.015)
            if key=='adan':
                for i in range(5):
                    box('Battlement',(x+w*(i-2)*.215,y-w*.35,h+.29),(.092,.091,.115),wall,.009)
            else:
                dome = ROOF if key=='hormuz' else JADE
                sphere('Ceramic cupola',(x,y,h+.24),(.353*w,.353*w,.41*w),dome)
                cylinder('Cupola finial',(x,y,h+.24+.46*w),.046,.011,.21,GILT,10)
        if key=='mogadishu':
            for z,r,b in ((.7,.118,1.04),(1.23,.153,.096),(1.39,.082,.27)):
                cylinder('Carved minaret',(.67,-.1,z),r,.89*r,b,BONE,10)
            cylinder('Tower cap',(.67,-.1,1.59),.114,.01,.19,GOLD,10)
            palm(-.69,.23,.87)
        else:
            palm(.73,.24,.97)
    elif key=='ceylon':
        for i in range(4):
            cylinder('Stupa terrace',(-.08,.08,.255+.096*i),.56-i*.062,.55-i*.062,.097,
                     BONE if i%2==0 else GILT,32)
        sphere('Bell dome',(-.08,.08,.552),(.379,.379,.44),BONE)
        box('Square crown',(-.08,.08,1.01),(.21,.21,.116),WOOD_EDGE)
        cylinder('Stepped gilt spire',(-.08,.08,1.32),.099,.008,.54,GILT,16)
        for i in range(5):
            torus('Spire moulding',(-.08,.08,1.1+i*.065),.099-i*.012,.018,GOLD)
        palm(.59,.13,.91)
        palm(-.68,.15,.67)
    elif key=='calicut':
        for x,y,w,n in ((-.22,.11,.99,3),(.47,-.166,.61,1)):
            for i in range(n):
                size=w*(.80**i)
                z=.2+i*.36
                box('Market hall',(x,y,z+.156),(size*.81,size*.61,.31),SAND,.01)
                for k in (-1,0,1):
                    box('Shaded veranda',(x+size*k*.23,y-size*.31,z+.125),(.104,.03,.252),DARK,.008)
                roof_panel((x,y,z+.254),size,size*.7,.31,BRICK)
        palm(.73,.25,1.13)
    elif key == 'liujiagang':
        pavilion((.17,.1,.19), 1.07, 2, ROOF)
        pavilion((-.565,-.085,.19), .53, 1, RED)
        for x in (-.25,.59):
            cylinder('Lacquer gate posts', (x,-.27,.47), .047,.047,.56, RED)
            sphere('Red lanterns', (x,-.34,.56), (.085,.081,.115), RED)
            cylinder('Lantern tassel', (x,-.34,.44), .017,.017,.10, GILT)
    elif key == 'champa':
        for x,y,w in ((-.48,-.14,.41),(.0,.12,.68),(.5,-.12,.36)):
            for i in range(4):
                side = w*(1-.164*i)
                h = (.92 if i == 0 else .34)*w
                z = .19 if i == 0 else .19+w*(1.04+(i-1)*.46)
                box('Temple tower', (x,y,z+h/2), (side*.79,side*.79,h), BRICK, .023)
                for sign in (-1,1):
                    box('Brick pilaster', (x+sign*side*.34,y-side*.41,z+h/2),
                        (.079*side,.08,h), WOOD_EDGE, .01)
                box('Carved lintel', (x,y,z+h), (side,side,.13*w), BRICK, .02)
                box('Cornice', (x,y,z+h+.064*w), (side,side,.038*w), GOLD, .005)
            box('Doorway', (x,y-w*.4,.19+w*.29), (.32*w,.03,w*.58), DARK, .016)
            cylinder('Sanctuary spire', (x,y,.19+2.54*w), w*.23,.008,.35*w, GILT, 8)
        palm(-.76,.18,.76)
    else:
        palace = key == 'melaka'
        for x,y,w in ((-.28,.135,.97),(.49,-.14,.61)) if palace else ((-.5,-.1,.56),(.06,.17,.72),(.57,-.22,.46)):
            for sign in (-1,1):
                for back in (-1,1):
                    bar('Timber stilt', (x+sign*w*.34,y+back*w*.23,.18),
                        (x+sign*w*.34,y+back*w*.23,.20+w*.64),.031,DARK)
            box('Stilt house', (x,y,.20+w*.44), (w*.73,w*.52,w*.37), WOOD, .01)
            for i in (-1,0,1):
                box('Shutter', (x+w*.203*i,y-w*.268,.2+w*.45), (w*.13,.026,w*.2), DARK,.006)
            for h in (.26,.62):
                box('Veranda', (x,y,.20+w*h), (w*.92,w*.72,w*.045), GILT if palace else WOOD_EDGE,.01)
            roof_panel((x,y,.20+w*.65),w,w*.72,w*.55,DARK if palace else WOOD_EDGE)
            if palace and w>.9:
                roof_panel((x,y,.20+w*.98),w*.77,w*.48,w*.43,ROOF)
        palm(.72,.31,1.05)
        palm(-.78,.22,.72)

HARBORS = ('liujiagang','champa','melaka','sumatra','calicut','ceylon','adan','hormuz','mogadishu')

def printed_harbors():
    lens = studio()
    with tempfile.TemporaryDirectory(prefix='seven-ports-') as temp:
        for key in HARBORS:
            ocean_harbor(key)
            shot(lens, key, (3.1,-9,5.6), (0,0,.77), 2.65, (620,570), Path(temp))

def chart_set():
    for key in HARBORS:
        ocean_harbor(key)
        export_glb(key)
    fleet_render('junk',save=False)

def board_props():
    collection('treaty', '16 • Scroll to present')
    scroll((0, 0, .20), .85)
    collection('stamp', '17 • Seal for diplomatic exchange')
    box('Stone seal base',(0,0,.13),(.46,.41,.25),RED,.042)
    box('Seal face',(0,0,.03),(.44,.40,.065),BROWN,.012)
    ring_loft('Carved seal grip',[(.23,.18,.16,0,0),(.34,.116,.108,0,0),
                                 (.46,.149,.137,0,0),(.51,.08,.079,0,0)],RED,22)
    sphere('Stone seal finial',(0,0,.53),(.174,.118,.086),RED)
    collection('mallet', '18 • Joinery mallet to swing')
    mallet((0,0,.72),.88)
    collection('timber', '19 • Timber and scaffolding')
    for i in range(4):
        x=(i-1.5)*.195
        box('Squared floor beam',(x,0,.105),(.155,1.02,.19),WOOD_EDGE,.023)
        box('Iron strap',(x,-.33,.207),(.153,.044,.029),GOLD,.006)
    for i in range(3):
        box('Stacked crosspiece',(0,.17*i-.20,.295),(.68,.13,.14),WOOD,.02)
    collection('workshop', '20 • Completed Malacca warehouse')
    box('Low stone warehouse platform',(0,0,.081),(1.25,.89,.162),STONE,.055)
    pavilion((0,.026,.133),1.06,1,RED)
    for x in (-.39,.15,.37):
        box('Wooden pier slats',(x,-.49,.112),(.185,.231,.073),WOOD_EDGE,.018)
    chest((.514,-.286,.15),.22)
    for x in [-.421,.421]:
        bar('Dock awning lattice',(x,-.25,.29),(x,-.38,.54),.021,WOOD_EDGE)

def studio():
    global ACTIVE
    ACTIVE=EXHIBIT
    SCENE.world.use_nodes=True
    backdrop=SCENE.world.node_tree.nodes.get('Background')
    backdrop.inputs['Color'].default_value=(.49,.57,.62,1)
    backdrop.inputs['Strength'].default_value=.29
    def light(name,pos,power,tone,diameter):
        data=bpy.data.lights.new(name,'AREA')
        data.energy=power
        data.color=tone
        data.shape='DISK'
        data.size=diameter
        lamp=bpy.data.objects.new(name,data)
        ACTIVE.objects.link(lamp)
        lamp.location=pos
        lamp.rotation_euler=(Vector((0,0,1))-lamp.location).to_track_quat('-Z','Y').to_euler()
    light('Warm photographic key',(-3.4,-4.5,6.2),595,(1,.83,.65),4.3)
    light('Bounce fill from table',(4.2,-2.8,4.1),410,(.74,.86,1),4)
    light('Golden edge light',(1.5,3.3,5.5),820,(1,.8,.52),3.1)
    data=bpy.data.cameras.new('Product camera')
    lens=bpy.data.objects.new('Product camera',data)
    ACTIVE.objects.link(lens)
    SCENE.camera=lens
    data.type='ORTHO'
    SCENE.render.engine='CYCLES'
    SCENE.cycles.samples=24
    SCENE.cycles.use_denoising=True
    SCENE.cycles.preview_samples=12
    SCENE.render.resolution_percentage=100
    SCENE.render.image_settings.file_format='PNG'
    SCENE.render.image_settings.color_mode='RGBA'
    SCENE.render.image_settings.compression=28
    SCENE.render.film_transparent=True
    SCENE.render.threads_mode='FIXED'
    SCENE.render.threads=min(10,os.cpu_count() or 8)
    SCENE.view_settings.view_transform='AgX'
    return lens

def aim(lens, at, look, scale):
    lens.location=at
    lens.rotation_euler=(Vector(look)-lens.location).to_track_quat('-Z','Y').to_euler()
    lens.data.ortho_scale=scale

def shot(lens,key,at,look,scale,size,directory,output=None):
    for selected,c in COLLECTIONS.items():
        c.hide_render=selected!=key
    aim(lens,at,look,scale)
    SCENE.render.resolution_x,SCENE.render.resolution_y=size
    raw=directory / (key+'.png')
    SCENE.render.filepath=str(raw)
    bpy.ops.render.render(write_still=True)
    subprocess.run(['magick',str(raw),'-trim','+repage','-bordercolor','none','-border','8',
                    '-quality','90',str(ASSETS / ((output or key)+'.webp'))],check=True)

def export_glb(key):
    stage=bpy.data.collections.new('Temporary export geometry')
    SCENE.collection.children.link(stage)
    originals=list(COLLECTIONS[key].objects)
    bpy.context.view_layer.update()
    depsgraph=bpy.context.evaluated_depsgraph_get()
    rig={}
    pieces={}
    for obj in originals:
        if 'gesture' in obj:
            anchor=bpy.data.objects.new(obj.name+' pivot',None)
            stage.objects.link(anchor)
            anchor.matrix_world=obj.matrix_world
            anchor['gesture']=obj['gesture']
            rig[obj]=anchor
    for obj,anchor in rig.items():
        if obj.parent in rig:
            world=obj.matrix_world.copy()
            anchor.parent=rig[obj.parent]
            anchor.matrix_world=world
        bpy.context.view_layer.update()

    try:
        for obj in originals:
            if obj.type not in {'MESH','CURVE'}:
                continue
            evaluated=obj.evaluated_get(depsgraph)
            geometry=bpy.data.meshes.new_from_object(evaluated, preserve_all_data_layers=True, depsgraph=depsgraph)
            duplicate=bpy.data.objects.new(obj.name+' baked',geometry)
            stage.objects.link(duplicate)
            duplicate.matrix_world=obj.matrix_world
            parent=obj.parent
            while parent is not None and parent not in rig:
                parent=parent.parent
            pieces.setdefault(parent,[]).append(duplicate)
        for origin,group in pieces.items():
            bpy.ops.object.select_all(action='DESELECT')
            for piece in group:
                piece.select_set(True)
            bpy.context.view_layer.objects.active=group[0]
            if len(group)>1:
                bpy.ops.object.join()
            joined=bpy.context.object
            joined.name=key if origin is None else key+' '+origin['gesture']
            if origin is not None:
                world=joined.matrix_world.copy()
                joined.parent=rig[origin]
                joined.matrix_world=world
        bpy.ops.object.select_all(action='DESELECT')
        for obj in stage.objects:
            obj.select_set(True)
        bpy.ops.export_scene.gltf(filepath=str(ASSETS / (key+'.glb')),export_format='GLB',
            use_selection=True,export_extras=True,export_texcoords=True,export_normals=True,
            export_yup=True,export_cameras=False,export_lights=False)
    finally:
        for obj in list(stage.objects):
            bpy.data.objects.remove(obj,do_unlink=True)
        bpy.data.collections.remove(stage)

def source_file(lens):
    for c in COLLECTIONS.values():
        c.hide_render=False
    slots={
        "emperor":(0,4.2,0),
        **{f'role-{i}':((i-2)*2.4,1.8,0) for i in range(5)},
        **{key:((i-2.5)*1.9,-.93,0) for i,key in enumerate(['buy','sell','resupply','diplomacy','explore','build'])},
        'treasure-ship':(-3.68,-3.15,0),'malacca':(-.67,-3.22,0),'east-port':(1.75,-3.22,0),'west-port':(4.16,-3.22,0),
        **{key:((i-2)*1.96,-5.12,0) for i,key in enumerate(['treaty','stamp','mallet','timber','workshop'])},
    }
    for key,offset in slots.items():
        for obj in COLLECTIONS[key].objects:
            if obj.parent is None:
                obj.location+=Vector(offset)
    aim(lens,(7.2,-14.8,12),(0,-1.24,1.01),16.2)
    SCENE.render.resolution_x=1536
    SCENE.render.resolution_y=1076
    bpy.ops.object.select_all(action='DESELECT')
    for window in bpy.data.screens:
        for area in window.areas:
            if area.type=='VIEW_3D':
                region=area.spaces.active.region_3d
                region.view_distance=17.8
                region.view_location=(0,-.4,.5)
                region.view_rotation=lens.rotation_euler.to_quaternion()
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/'seven-seas-studio.blend'),compress=True)
    for key,offset in slots.items():
        for obj in COLLECTIONS[key].objects:
            if obj.parent is None:
                obj.location-=Vector(offset)

# Original, stylised tabletop emblems. These are not historical costume reconstructions.
LEADERS = [
    ('melaka','14675b','b7784d'), ('champa','ad4434','bc815c'),
    ('sumatra','29436e','ad7148'), ('ceylon','823451','9e5a36'),
    ('calicut','d8812e','804528'), ('hormuz','217596','ae6847'),
    ('adan','7d3927','965035'), ('mogadishu','368179','633926')
]

def embassy(i, suit):
    for j in range(15):
        a = j*math.pi/14
        sphere('Chain of office',(.244*math.cos(a),-.201-.05*math.sin(a),1.875-.225*math.sin(a)),(.027,)*3,GILT)
    sphere('Pendant',(0,-.254,1.638),(.066,.03,.072),JADE if i%2 else RED)
    if i in (1,3,4):
        for j in range(4):
            r=.27-j*.045
            cylinder('Stepped diadem',(0,.024,2.45+j*.09),r,r-.033,.096,GOLD if j%2==0 else suit,16)
            torus('Gilt edge',(0,.024,2.417+j*.09),r,.014,GILT)
        sphere('Finial',(0,.024,2.836),(.068,.068,.115),GILT)
        for side in [-1,1]:
            sphere('Pendant ear jewel',(side*.254,-.042,2.153),(.042,.04,.067),GILT)
    elif i==0:
        cylinder('Folded cap',(0,.022,2.53),.264,.225,.24,suit)
        bar('Silk peak',(-.203,-.178,2.43),(.175,.018,2.832),.101,suit,.008)
        bar('Gold fold',(-.203,-.242,2.43),(.175,-.038,2.793),.014,GILT)
    else:
        cloth = PALE if i in [5,7] else suit
        sphere('Wrapped headdress',(0,.022,2.524),(.312,.28,.202),cloth)
        for j in range(3):
            roll=torus('Silk fold',(0,.022,2.45+j*.052),.272-j*.014,.051,cloth)
            roll.rotation_euler.y=(1 if j%2 else -1)*.18
    sphere('Diadem clasp',(0,-.253,2.469),(.053,.04,.07),GILT)
    if i in (2,5,6,7):
        ring_loft('Carved beard',[(1.866+.036*(i%3),.03,.018,0,-.27),(2.045,.142,.055,0,-.199),(2.11,.151,.037,0,-.186)],DARK,22,pleat=.065)
    if i in (3,7):
        book((.012,-.454,1.495),.44,tilt=.27)
    elif i in (1,4,6):
        bar('Rod of office',(-.34,-.48,1.48),(.463,-.455,1.57),.033,GOLD)
        sphere('Regalia',(.47,-.451,1.575),(.077,.075,.095),GILT)
    else:
        scroll((0,-.46,1.49),.52)

ROLE_TOP.append(mat('Imperial silk', 'edaa28', .46))
SKIN.append(mat('Portrait', 'ce9169'))
TUNIC.append(RED)
CREW_VIEW=((2.28,-10,3.79),(0,0,1.46),3.26,(764,964))
SHIP_VIEW=((3.16,-10,4.26),(0,0,1.48),4.25,(896,754))

def fleet_render(kind,save=True):
    if kind not in ('role','junk'):
        raise ValueError('SEVEN_SEAS_FLEET must be role or junk')
    lens=studio()
    SCENE.cycles.samples=20
    SCENE.view_settings.look='AgX - Medium High Contrast'
    with tempfile.TemporaryDirectory(prefix='seven-fleet-') as temp:
        for i in range(5):
            key=kind+'-'+str(i)
            if kind=='role':
                miniature(i)
                view=CREW_VIEW
            else:
                fleet_ship(i)
                view=SHIP_VIEW
            export_glb(key)
            shot(lens,key,*view,Path(temp))
    if not save:
        return
    for i in range(5):
        c=COLLECTIONS[kind+'-'+str(i)]
        c.hide_render=False
        for obj in c.objects:
            if obj.parent is None:
                obj.location.x+=(i-2)*(2.22 if kind=='role' else 3.91)
    aim(lens,(1,-14,5),(0,0,1.4),11.5 if kind=='role' else 20)
    SCENE.render.resolution_x=2750
    SCENE.render.resolution_y=890 if kind=='role' else 540
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/('fleet-'+kind+'.blend')),compress=True)

if os.environ.get('SEVEN_SEAS_FLEET'):
    fleet_render(os.environ['SEVEN_SEAS_FLEET'])
    raise SystemExit(0)

if os.environ.get('SEVEN_SEAS_PRINT_PORTS'):
    printed_harbors()
    raise SystemExit(0)

if os.environ.get('SEVEN_SEAS_CHART_ONLY'):
    chart_set()
    raise SystemExit(0)

if os.environ.get('SEVEN_SEAS_LEADERS_ONLY'):
    lens = studio()
    with tempfile.TemporaryDirectory(prefix='seven-seas-envoys-') as temp:
        for i,(port,suit,face) in enumerate(LEADERS):
            ROLE_TOP.append(mat(port+' robe',suit))
            SKIN.append(mat(port+' face',face))
            TUNIC.append(GOLD)
            role_figure(i+6)
            shot(lens,'leader-'+port,(2.25*(-1 if i%2 else 1),-10,3.24),(0,0,1.51),3.18,(410,552),Path(temp))
    for i,c in enumerate(COLLECTIONS.values()):
        c.hide_render=False
        for obj in c.objects:
            if obj.parent is None:
                obj.location+=Vector(((i%4-1.5)*2,1.5 if i<4 else -1.5,0))
    aim(lens,(3,-14,9),(0,0,1.4),10.8)
    SCENE.render.resolution_x,SCENE.render.resolution_y=1500,1080
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/'embassies.blend'),compress=True)
    raise SystemExit(0)

role_figure(5)
if os.environ.get('SEVEN_SEAS_COURT_ONLY'):
    lens = studio()
    with tempfile.TemporaryDirectory(prefix='seven-seas-court-') as temp:
        shot(lens,'emperor',(1.9,-9.3,3.05),(0,0,1.42),3.04,(620,820),Path(temp))
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/'yongle.blend'),compress=True)
    raise SystemExit(0)

for i in range(5):
    role_figure(i)
props()
junk()
for key in ['malacca','east-port','west-port']:
    settlement(key)
board_props()
lens=studio()
for key in ['treasure-ship','malacca','east-port','west-port','buy','sell','treaty','stamp','mallet','timber','workshop']+[f'role-{i}' for i in range(5)]:
    export_glb(key)
source_file(lens)
for i in range(5):
    fleet_ship(i)
    export_glb('junk-'+str(i))

if not os.environ.get('SEVEN_SEAS_MODELS_ONLY'):
    if not shutil.which('magick'):
        raise RuntimeError('ImageMagick is required to trim and encode the Blender renders as WebP')
    with tempfile.TemporaryDirectory(prefix='seven-seas-studio-') as temp:
        directory=Path(temp)
        shot(lens,"emperor",(1.9,-9.3,3.05),(0,0,1.42),3.04,(620,820),directory)
        original_look=SCENE.view_settings.look
        SCENE.view_settings.look='AgX - Medium High Contrast'
        for i in range(5):
            shot(lens,f'role-{i}',*CREW_VIEW,directory)
            shot(lens,f'junk-{i}',*SHIP_VIEW,directory)
        SCENE.view_settings.look=original_look
        for key in ['buy','sell','resupply','diplomacy','explore','build']:
            shot(lens,key,(4.4,-6.6,4.72),(0,0,.59 if key not in ['sell','explore'] else .26),2.34,(420,365),directory)
        shot(lens,'treasure-ship',(4.75,-8.8,4.8),(0,0,1.29),4.1,(620,485),directory)
        for key in ['malacca','east-port','west-port']:
            shot(lens,key,(4.1,-7.3,5.3),(0,0,.63),2.31,(370,330),directory)
