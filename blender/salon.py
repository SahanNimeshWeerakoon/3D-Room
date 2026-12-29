"""Generate the salon asset library. Blender 5.3, metric, +Z up, -Y front.
Run npm run models. Pass -- --quick to skip rendering the item previews.
"""
import bpy, bmesh, math, os, sys, json, random
from math import cos, sin, pi, sqrt, radians, exp
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public')
C = bpy.context
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = C.scene
scene.unit_settings.system = 'METRIC'
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 18
scene.cycles.max_bounces = 4
scene.cycles.use_denoising = True
scene.render.resolution_percentage = 100
scene.render.resolution_x = 384
scene.render.resolution_y = 352
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
random.seed(77)

def col(h):
    return tuple((int(h[i:i+2],16)/255)**2.2 for i in (0,2,4))+(1.,)

def mat(name,h,rough=.48,metal=0):
    m = bpy.data.materials.new(name)
    m.use_nodes=True
    m.diffuse_color=col(h)
    n=m.node_tree.nodes.get('Principled BSDF')
    for k,v in [('Base Color', col(h)), ('Roughness',rough), ('Metallic',metal)]:
        n.inputs[k].default_value=v
    return m

gold=mat('Polished brass','ecb552',.19,.95)
chrome=mat('Chrome','c1c3c6',.18,.95)
white=mat('Porcelain','faf8f3',.36)
lacquer=mat('Satin lacquer','f7f5ef',.42)
black=mat('Powder coated steel','23242a',.39,.29)
rubber=mat('Rubber','19191b',.72)
leather=mat('Ivory leather','f4e7d3',.55)
welt=mat('Piping','d3c2aa',.5)
glass=mat('Frosted glass','cadada',.26,.16)
mirror=mat('Mirror','c6cdd2',.085,.94)
camel=mat('Cognac upholstery','b48b69',.54)
tan=mat('Saddle seam','90694a')
graphite=mat('Charcoal leather','37363c',.42)
taupe=mat('Taupe','927c6a',.5)
linen=mat('Suede','a48e7e',.73)
leafmats=[mat('Leaf '+str(i),h,.46) for i,h in enumerate(['426432','69893e','365926','7c9842','4e7437'])]
stem=mat('Stalk','664830')
earth=mat('Soil','38251e',.85)
clay=mat('Sand ceramic','eee4d4',.6)
rug=mat('Tufted linen','f5ecdf',.85)
pattern=mat('Woven sand','b2967f',.88)
wall=mat('Plaster','f3ede3',.82)
tile=mat('Limestone','e6ded2',.35)
grout=mat('Grout','c9bfb1',.6)
blind=mat('Roller blind','d6bfa1',.77)
daylight=mat('Daylight glass','e1ecee',.15)
sky=daylight.node_tree.nodes.get('Principled BSDF')
sky.inputs['Emission Color'].default_value=col('e6f3ff')
sky.inputs['Emission Strength'].default_value=1.7
light=mat('Soft LED','fffefb')
node=light.node_tree.nodes.get('Principled BSDF')
node.inputs['Emission Color'].default_value=col('fff9ef')
node.inputs['Emission Strength'].default_value=1.6
assets={}
dims={}
parts=[]

def obj(mesh,m,name=None):
    o=bpy.data.objects.new(name or m.name,mesh)
    coll.objects.link(o)
    o.data.materials.append(m)
    parts.append(o)
    return o

def mesh(v,f,m,bevel=0,sm=False,seg=4):
    data=bpy.data.meshes.new(m.name)
    data.from_pydata(v,[],f)
    data.update()
    bm=bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
    bm.to_mesh(data)
    bm.free()
    o=obj(data,m)
    if sm or bevel:
        for p in data.polygons: p.use_smooth=True
    if bevel:
        b=o.modifiers.new('Soft edge','BEVEL')
        b.width=bevel
        b.segments=seg
        b.harden_normals=True
        wn=o.modifiers.new('Face normals','WEIGHTED_NORMAL')
        wn.keep_sharp=True
    return o

def bridge(n,count,closed=False):
    return [(j*n+i,j*n+(i+1)%n,((j+1)%count)*n+(i+1)%n,((j+1)%count)*n+i)
            for j in range(count if closed else count-1) for i in range(n)]

def solid(rows,m,b=0,sm=False,seg=4):
    n=len(rows[0])
    return mesh(sum(rows,[]),bridge(n,len(rows))+[list(range(n)),list(range(n*(len(rows)-1),n*len(rows)))],m,b,sm,seg)

def box(pos,sz,m,b=.002,rot=(0,0,0),seg=4):
    w,d,h=[v/2 for v in sz]
    o=solid([[(x,y,z) for x,y in [(-w,-d),(w,-d),(w,d),(-w,d)]] for z in [-h,h]],m,b,seg=seg)
    o.location=pos
    o.rotation_euler=rot
    return o

def cyl(pos,r,h,m,b=.001,axis=(0,0,1),n=40,r2=None):
    o=solid([[(rr*cos(i*2*pi/n),rr*sin(i*2*pi/n),z) for i in range(n)] for z,rr in [(-h/2,r),(h/2,r if r2 is None else r2)]],m,b,True,3)
    o.location=pos
    o.rotation_mode='QUATERNION'
    o.rotation_quaternion=Vector(axis).to_track_quat('Z','Y')
    return o

def bar(p,q,r,m,n=16,b=0):
    p,q=Vector(p),Vector(q)
    return cyl((p+q)/2,r,(p-q).length,m,b,q-p,n)

def tube(path,r,m,n=12,loop=False):
    pts=[Vector(p) for p in path]
    v=[]
    for j,p in enumerate(pts):
        t=(pts[(j+1)%len(pts)]-pts[j-1] if loop or 0<j<len(pts)-1 else
           pts[1]-p if j==0 else p-pts[-2]).normalized()
        if j==0: u=t.orthogonal().normalized()
        u=(u-u.dot(t)*t).normalized()
        w=t.cross(u)
        rr=r[j] if type(r)==list else r
        v.extend([p+(cos(2*pi*i/n)*u+sin(2*pi*i/n)*w)*rr for i in range(n)])
    f=bridge(n,len(pts),loop)
    if not loop: f.extend([list(range(n)), list(range(len(v)-n,len(v)))])
    return mesh(v,f,m,sm=True)

def arc(a,b,n=16):
    return [a+(b-a)*i/n for i in range(n+1)]

def rr(w,d,r,n=9):
    return [(x+r*cos(t),y+r*sin(t)) for x,y,ang in [(w/2-r,d/2-r,0),(-w/2+r,d/2-r,pi/2),
            (-w/2+r,-d/2+r,pi),(w/2-r,-d/2+r,3*pi/2)] for t in arc(ang,ang+pi/2,n)]

def pad(center,w,d,h,r,m,seam,slope=0):
    x,y,z=center
    def pt(u,v,l): return (x+u,y+v*cos(slope)-l*sin(slope),z+v*sin(slope)+l*cos(slope))
    rows=[]
    for t in arc(-pi/2,pi/2,20):
        inset=(1-cos(t)**.69)*min(.046,w*.11,d*.11)
        rows.append([pt(u,v,sin(t)*h/2) for u,v in rr(w-2*inset,d-2*inset,r-inset*.55)])
    solid(rows,m,sm=True)
    tube([pt(u,v,.29*h) for u,v in rr(w-.011,d-.011,r-.003)],.00145,seam,8,True)

def chair():
    cyl((0,0,.019),.268,.032,gold,.009,n=80,r2=.26)
    cyl((0,0,.049),.254,.038,gold,.007,n=80,r2=.074)
    cyl((0,0,.158),.072,.20,gold,.008)
    cyl((0,0,.285),.042,.126,chrome)
    cyl((0,0,.351),.176,.053,black,.012)
    box((0,.282,.518),(.078,.052,.32),black,.005,(-.14,0,0))
    pad((0,-.029,.429),.552,.56,.132,.073,leather,welt)
    pad((0,.247,.651),.526,.152,.168,.07,leather,welt)
    pad((0,.276,.829),.534,.257,.146,.099,leather,welt,radians(80))
    pad((0,.331,1.12),.236,.146,.106,.042,leather,welt,radians(80))
    for s in (-1,1):
        bar((s*.04,.297,.923),(s*.04,.328,1.089),.006,chrome)
        cyl((s*.04,.306,.955),.012,.012,chrome,.002)
        tube([(s*.048,y,z) for y,z in [(-.12,.364),(-.29,.341),(-.35,.228),(-.37,.216),(-.5,.216)]],.010,gold,20)
        x=s*.307
        # Side panels and the two separate curved brass arm rails
        cut=[(y,.702-.135*(1-(y/.233)**2)) for y in arc(-.233,.233,48)]
        edge=cut+[(.261,.702),(.276,.688),(.277,.49)]+[(.16+.117*cos(t),.49+.117*sin(t)) for t in arc(0,-pi/2,12)[1:]]+[(-.16,.373)]+[(-.16+.117*cos(t),.49+.117*sin(t)) for t in arc(-pi/2,-pi,12)[1:]]+[(-.277,.688),(-.26,.702)]
        solid([[(x+shift,y,z) for y,z in edge] for shift in (-.035,.035)],leather,.009)
        for top in (True,False):
            rows=[]
            for y,z in cut:
                k=1-(y/.233)**2
                h=.691+.046*k if top else z+.006
                rows.append([(x+dx,y,h+dz) for dx,dz in rr(.058,.023 if top else .014,.005,4)])
            solid(rows,gold,sm=True)
        for y in (-.18,0,.18):
            cyl((x,y,.585+.135*(y/.233)**2),.006,.01,gold)
        tube([(x+s*.031,y,z+.006) for y,z in edge[len(cut):]],.0018,welt,8)
        box((s*.343,-.091,.478),(.013,.112,.054),gold,.006)
        box((s*.351,-.092,.478),(.012,.066,.037),black,.005)
    box((0,-.504,.213),(.34,.045,.027),gold,.006)

def plant(x=0,y=0,z=0,scale=1):
    before=len(parts)
    cyl((0,0,.071),.067,.142,white,.004,n=48,r2=.076)
    cyl((0,0,.144),.068,.004,earth)
    for t in arc(0,2*pi,34)[:-1]:
        bar((.066*cos(t),.066*sin(t),.008),(.075*cos(t),.075*sin(t),.14),.0035,white,8)
    for j,(cx,cy,h) in enumerate([(-.021,0,.394),(.026,.009,.3),(.006,-.025,.226)]):
        bar((cx*.55,cy*.55,.122),(cx,cy,h),.009,stem)
        for k in range(12):
            a=k*2.4+j
            length=random.uniform(.098,.164)
            ht=random.uniform(.07,.14)
            rows=[]
            for t in arc(0,1,12):
                radius=length*t*(1-.67*(k/12)**2)
                broad=.021*sin(t*pi)**.83+.00025
                rise=h-.049+k*.005+ht*(sin(t*1.88)+t*(k/12-.5))
                rows.append([(cx+radius*cos(a)-b*sin(a),cy+radius*sin(a)+b*cos(a),rise+v)
                     for b,v in [(-broad,0),(0,-.006),(broad,0),(0,-.003)]])
            solid(rows,random.choice(leafmats),sm=True)
    for o in parts[before:]:
        o.scale*=scale
        o.location=Vector((x,y,z))+o.location*scale

def pull(x,y,z,vert=False):
    for s in [-1,1]:
        cyl((x+(0 if vert else s*.073),y-.017,z+(s*.073 if vert else 0)),.005,.035,chrome,axis=(0,1,0))
    cyl((x,y-.035,z),.007,.196,chrome,axis=(0,0,1) if vert else (1,0,0))

def vanity():
    for x in [-.46,.46]:
        box((x,0,.383),(.022,.424,.766),lacquer)
    box((0,.208,.497),(.909,.015,.534),lacquer)
    box((0,0,.786),(.946,.436,.036),lacquer,.004)
    box((0,-.012,.693),(.888,.386,.134),lacquer)
    box((0,-.213,.693),(.892,.022,.138),lacquer)
    pull(0,-.221,.696)
    box((0,.21,1.39),(.94,.018,1.18),lacquer)
    box((-.105,.194,1.39),(.65,.015,1.033),mirror,.003)
    for x in [-.443,.234]:
        box((x,.185,1.391),(.052,.039,1.179),white)
    for h in [.845,1.936]:
        box((-.104,.185,h),(.626,.039,.078),white)
    box((.462,.113,1.39),(.022,.194,1.18),lacquer)
    for h in [1.041,1.343,1.646,1.97]:
        box((.352,.114,h),(.207,.185,.021),lacquer)
    plant(.245,.045,.805,.864)

def cabinet():
    box((0,0,.37),(.476,.425,.686),lacquer,.004)
    box((0,0,.031),(.451,.406,.062),lacquer)
    box((0,0,.721),(.503,.458,.027),white,.003)
    for z,h in [(.615,.187),(.275,.482)]:
        box((0,-.216,z),(.473,.023,h-.006),lacquer,.003)
        cyl((.178 if h>.2 else 0,-.23,z+.047),.012,.008,chrome,axis=(0,1,0))
        cyl((.178 if h>.2 else 0,-.235,z+.047),.005,.004,rubber,axis=(0,1,0))
    pull(0,-.226,.59)
    pull(.174,-.226,.409,True)

def stool():
    cyl((0,0,.43),.176,.038,taupe,.012,n=80)
    cyl((0,0,.448),.165,.019,linen,.009,n=80)
    for j in range(4):
        rows=[]
        for f in arc(0,1,35):
            a=pi/4+j*pi/2
            w=.14+.23*f+.42*(1-sqrt(1-f**10))
            r=.212-.037*f
            rows.append([(rad*cos(t+a),rad*sin(t+a),.004+f*.42)
                       for rad,t in [(r,-w),(r-.014,-w),(r-.014,w),(r,w)]])
        solid(rows,taupe,.003,True)

def ottoman():
    for x in (-.128,.128):
        for y in (-.128,.128): cyl((x,y,.012),.014,.024,rubber)
    box((0,0,.205),(.338,.338,.384),graphite,.024,seg=6)
    box((0,0,.388),(.348,.348,.06),graphite,.023,seg=7)
    tube([(x,y,.386) for x,y in rr(.348,.348,.023)],.0025,black,8,True)
    n=56
    verts=[]
    for x in arc(-.16,.16,n):
        for y in arc(-.16,.16,n):
            d=(abs(x)-.055)**2
            z=.417+.018*(1-(x/.16)**6)*(1-(y/.16)**6)-.007*exp(-d/.000025)-.013*exp(-(d+(abs(y)-.05)**2)/.00047)
            verts.append((x,y,z))
    mesh(verts,[(i,i+n+1,i+n+2,i+1) for i in range(n*(n+1)) if i%(n+1)<n],graphite,sm=True)

def couch():
    for x in (-.286,.286):
        for y in (-.683,.683):
            box((x,y,.317),(.043,.043,.63),black,.004)
            box((x,y,.014),(.051,.051,.028),rubber)
        for z in (.158,.608):
            box((x,0,z),(.03,1.361,.041),black)
    for y in [-.68,.68,0,.305]:
        box((0,y,.615),(.61,.032,.037),black)
    for y in arc(-.68,.68,10): bar((-.29,y,.153),(.29,y,.153),.005,black,10)
    pad((0,-.295,.701),.706,1.33,.151,.092,camel,tan)
    pad((0,.66,.77),.706,.558,.148,.098,camel,tan,.242)
    bar((-.3,.367,.66),(.3,.367,.66),.025,black)
    for x in [-.244,.244]:bar((x,.546,.6),(x,.718,.765),.012,black)

def trolley(dark):
    w,d=(.431,.315) if dark else (.49,.327)
    m=black if dark else white
    for s in (-1,1):
        x=s*(w/2+.011)
        for l in (-1,1):
            y=l*(.093 if dark else .138)
            cyl((x,y,.066),.011,.07,m)
            cyl((x,y,.051),.016,.026,chrome)
            cyl((x,y-.01,.023),.023,.018,rubber if dark else white,.004,(1,0,0),24)
            box((x+.012,y-.006,.035),(.006,.029,.035),chrome,.002)
        if dark:
            tube([(x,-.093,.068)]+[(x,.093*cos(t),.767+.093*sin(t)) for t in arc(pi,0,24)]+[(x,.093,.068)],.011,m)
            bar((x,-.094,.084),(x,.094,.084),.009,m)
        else:
            bar((x,.138,.052),(x,.138,.783),.012,m)
            bar((x,-.138,.052),(x,-.138,.159),.012,m)
            for level in [.134,.456,.778]:
                path=[(x,.138,level-.01)]+[(x,.055+.083*cos(t),level+.019+.083*sin(t)) for t in arc(0,pi/2,10)]+[(x,-.055+.083*cos(t),level+.019+.083*sin(t)) for t in arc(pi/2,pi,10)]+[(x,-.138,level-.014)]
                tube(path,.012,m)
                cyl((x,-.138,level-.013),.012,.007,black)
    for z in ([.137,.429,.72] if dark else [.134,.456,.778]):
        if dark:
            rows=[[(x,y,z+k) for x,y in rr(w-a,d-a,.032-a/2,7)] for a,k in [(0,0),(0,.063),(.007,.063),(.007,0)]]
            mesh(sum(rows,[]),bridge(len(rows[0]),4,True),m,.0013)
            # Expanded steel mesh on each shelf
            for s in (-1,1):
                for t in arc(-(w+d)/2,(w+d)/2,50)[1:-1]:
                    x1=max(-w/2,t-d/2)
                    x2=min(w/2,t+d/2)
                    bar((x1,s*(t-x1),z+.004),(x2,s*(t-x2),z+.004),.00092,m,5)
        else:
            for s in (-1,1):
                box((s*(w-.016)/2,0,z),(.016,d,.021),m)
                box((0,s*(d-.016)/2,z),(w,.016,.021),m)
            box((0,0,z-.004),(w-.021,d-.021,.008),glass)
            bar((-w/2,.138,z+.067),(w/2,.138,z+.067),.004,m)
        for s in (-1,1):
            for l in (-1,1):
                cyl((s*(w/2+.022),l*(.093 if dark else .138),z+(.032 if dark else 0)),.005,.009,chrome,.001,(1,0,0),12)
def dryer():
    cyl((0,0,.017),.123,.026,chrome,.006,n=64,r2=.113)
    cyl((0,0,.042),.112,.028,chrome,.004,n=64,r2=.031)
    cyl((0,0,.082),.024,.066,chrome,.003,r2=.009)
    cyl((0,0,.482),.009,.808,chrome)
    cyl((0,0,.843),.129,.007,chrome,.003,n=64)
    tube([(.123*cos(t),.123*sin(t),.854) for t in arc(0,2*pi,64)[:-1]],.009,chrome,12,True)
    for t in arc(0,2*pi,12)[:-1]:
        cyl((.095*cos(t),.095*sin(t),.847),.012,.0015,rubber,0,n=16)
    tube([(0,0,.869)]+[(.063*cos(t),.063*sin(t),.88+.215*t/(10*pi)) for t in arc(0,10*pi,162)],.009,chrome)

def wave():
    def pt(x,z,u=0): return (x,-.175+z*.106+u,z)
    shape=[(.156,.004)]+[(.156+.092*cos(t),.096+.092*sin(t)) for t in arc(-pi/2+.08,0,14)]
    shape+=[(.225+.023*cos((z-.096)*6*pi/1.373),z) for z in arc(.096,1.469,128)[1:]]
    shape+=[(.248*cos(t),1.469+.236*sin(t)) for t in arc(.06,pi/2-.035,24)]
    shape+= [(-x,z) for x,z in reversed(shape)]
    solid([[pt(x,z,u) for x,z in shape] for u in [0,.016]],mirror)
    tube([pt(x,z,.004) for x,z in shape],.009,gold,12,True)
    tube([pt(x,z,.018) for x,z in shape],.008,gold,12,True)
    for x in [-.158,.158]:
        bar((x,.175,.003),(x,-.039,1.025),.009,black)
        bar((x,-.104,.406),(x,.077,.406),.005,chrome)
    bar((-.16,.161,.063),(.16,.161,.063),.009,black)

def ring():
    for t in arc(0,2*pi,3)[:-1]:
        bar((.24*cos(t),.24*sin(t),.005),(0,0,.488),.009,black)
        bar((.164*cos(t),.164*sin(t),.164),(0,0,.207),.005,black)
    cyl((0,0,.757),.014,1.1,black)
    cyl((0,0,1.24),.009,.43,black)
    for z in (.218,.474,1.187,1.309,1.43):
        cyl((0,0,z),.022,.038,rubber)
        bar((0,0,z),(.034,0,z),.006,rubber)
    for y,m,r in [(0,black,.021),(-.012,light,.017)]:
        tube([(.151*cos(t),y,1.609+.151*sin(t)) for t in arc(0,2*pi,72)[:-1]],r,m,16,True)
    bar((0,0,1.455),(0,0,1.61),.006,black)
    box((0,-.006,1.61),(.09,.023,.036),black,.006)

def mat_rug():
    box((0,0,.004),(.838,.493,.008),pattern,.003)
    for s in (-1,1):
        x0,y0=(-.357,-.22) if s==-1 else (.365,.217)
        for k in range(9):
            x1=s*(.38-k*.093)
            y1=s*(-.207+.027*k)
            path=[]
            for t in arc(.002,.999,28):
                x=x0*(1-t)+x1*t-s*.043*sin(pi*t)
                y=y0*(1-t)+y1*t
                w=.039*sin(pi*t)**.84
                path.append([(x-w,y,.008),(x,y,.013),(x+w,y,.008),(x,y,.007)])
            solid(path,rug,sm=True)
    tube([(x,y,.008) for x,y in rr(.83,.485,.011)],.004,rug,8,True)

# A complete envelope for standalone use. The app builds the same shell parametrically
# to permit dimension, finish and cutaway edits without distorting the furniture.
def shell():
    length,width,height=5.1816,3.2004,3.048
    l,w=length/2,width/2
    box((0,0,-.069),(length+.18,width+.18,.122),grout)
    for i in range(9):
        for j in range(5):
            box(((i-4)*length/9,(j-2)*width/5,-.006),(length/9-.002,width/5-.002,.012),tile,.0006)
    box((-l-.045,0,height/2),(.09,width,height),wall)
    box((-l+.007,0,.05),(.014,width,.1),grout)
    def window_wall(y,x,sz):
        box((0,y-math.copysign(.052,y),.05),(length,.014,.1),grout)
        box((x,y+math.copysign(.036,y),1.687),(sz,.008,1.472),daylight)
        box((x,y,.947),(sz+.056,.15,.029),white)
        box((x,y-math.copysign(.066,y),2.49),(sz+.092,.066,.046),blind)
        for a,b in [(-l-.09,x-sz/2),(x+sz/2,l+.09)]:
            box(((a+b)/2,y,height/2),(b-a,.09,height),wall)
        for a,b in [(0,.951),(2.424,height)]:
            box((x,y,(a+b)/2),(sz,.09,b-a),wall)
        for xx in [x-sz/2+.02,x,x+sz/2-.02]:box((xx,y,1.686),(.042,.058,1.472),black)
        for z in [.972,2.402]: box((x,y,z),(sz,.058,.042),black)
        for k in range(8): box((x,y-math.copysign(.068,y),2.445-k*.086),(sz+.08,.014,.061),blind)
    window_wall(w+.045,-.582,2.11)
    cut_start=len(parts)
    window_wall(-w-.045,-1.062,1.48)
    for a,b in [(-w,-1.33),(-.42,w)]: box((l+.045,(a+b)/2,height/2),(.09,b-a,height),wall)
    box((l+.045,-.875,(height+2.16)/2),(.09,.91,height-2.16),wall)
    box((l+.052,-.875,1.08),(.046,.906,2.15),black)
    bar((l-.017,-.55,.97),(l-.017,-.716,.97),.014,chrome)
    for o in parts[cut_start:]: o["cutaway"]=True

catalog=[
    ('styling-chair',chair,-37,18),
    ('vanity-station',vanity,26,12),
    ('treatment-bed',couch,-56,22),
    ('wave-mirror',wave,22,9),
    ('mesh-trolley',lambda:trolley(True),-32,21),
    ('glass-trolley',lambda:trolley(False),-32,21),
    ('stool',stool,20,23),
    ('side-cabinet',cabinet,34,21),
    ('ring-light',ring,-24,9),
    ('ottoman',ottoman,32,24),
    ('dryer-stand',dryer,30,14),
    ('plant',plant,36,12),
    ('botanical-rug',mat_rug,-30,51),
    ('salon-room',shell,35,34)
]

world=bpy.data.worlds.new('Studio')
scene.world=world
world.use_nodes=True
env=world.node_tree.nodes.new('ShaderNodeTexEnvironment')
env.image=bpy.data.images.load(os.path.join(OUT,'studio.exr'))
env.image.pack()
bg=world.node_tree.nodes.get('Background')
world.node_tree.links.new(env.outputs[0],bg.inputs[0])
bg.inputs['Strength'].default_value=.63
camera=bpy.data.cameras.new('Product camera')
cam=bpy.data.objects.new('Product camera',camera)
scene.collection.objects.link(cam)
scene.camera=cam
camera.type='ORTHO'
lamps=[]
for pos,power,size in [((-3,-4,6),550,4),((3,3,4),300,3)]:
    bulb=bpy.data.lights.new('Softbox','AREA')
    bulb.energy=power
    bulb.shape='DISK'
    bulb.size=size
    lamp=bpy.data.objects.new('Softbox',bulb)
    scene.collection.objects.link(lamp)
    lamp.location=pos
    lamp.rotation_euler=(-Vector(pos)).to_track_quat('-Z','Y').to_euler()
    lamps.append(lamp)


def preview(key,a,e,points):
    a,e=radians(a),radians(e)
    direction=Vector((sin(a)*cos(e),-cos(a)*cos(e),sin(e)))
    q=(-direction).to_track_quat('-Z','Y')
    cam.rotation_euler=q.to_euler()
    pts=[q.inverted()@v for v in points]
    lo,hi=bounds(pts)
    cam.location=q@((lo+hi)/2)+direction*12
    camera.ortho_scale=max((hi.x-lo.x)*1.16,(hi.y-lo.y)*1.23)
    scene.render.filepath=os.path.join(OUT,'previews',key+'.png')
    # Use matte backing for the product images to keep mirrors legible against transparent film.
    silver=mirror.node_tree.nodes.get('Principled BSDF')
    silver.inputs['Metallic'].default_value=.37
    bpy.ops.render.render(write_still=True)
    silver.inputs['Metallic'].default_value=.94

def bounds(points):
    return [Vector([fn(p[i] for p in points) for i in range(3)]) for fn in (min,max)]

# The web exports use a single mesh per item and share repeated geometry.
def merged(key,parts,deps):
    bpy.ops.object.select_all(action='DESELECT')
    copies=[]
    for p in parts:
        cp=bpy.data.objects.new(key,bpy.data.meshes.new_from_object(p.evaluated_get(deps)))
        scene.collection.objects.link(cp)
        cp.matrix_world=p.matrix_world
        cp.select_set(True)
        copies.append(cp)
    C.view_layer.objects.active=copies[0]
    bpy.ops.object.join()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return copies[0]

def export_selected(key):
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,key+'.glb'),export_format='GLB',
        use_selection=True,export_animations=False,export_cameras=False,export_yup=True,export_texcoords=False)

models={}

for key,build,a,e in catalog:
    print('Building',key,flush=True)
    coll=bpy.data.collections.new(key)
    scene.collection.children.link(coll)
    parts=[]
    build()
    C.view_layer.update()
    deps=C.evaluated_depsgraph_get()
    points=[o.matrix_world@v.co for p in parts for o in [p.evaluated_get(deps)] for v in o.data.vertices]
    lo,hi=bounds(points)
    origin=Vector(((lo.x+hi.x)*.5,(lo.y+hi.y)*.5,lo.z)) if key!='salon-room' else Vector()
    for o in parts: o.location-=origin
    dims[key]=[round(v,5) for v in (hi-lo)]
    assets[key]=coll
    C.view_layer.update()
    # Export one mesh with separate PBR primitives, keeping native parts editable in the .blend
    merged_object=merged(key,parts,deps)
    export_selected(key)
    if key=='salon-room':
        bpy.data.objects.remove(merged_object,do_unlink=True)
        merged_object=merged(key,[p for p in parts if not p.get('cutaway')],deps)
    models[key]=merged_object.data
    bpy.data.objects.remove(merged_object,do_unlink=True)
    if '--quick' not in sys.argv and key!='salon-room':
        preview(key,a,e,[p-origin for p in points])
    coll.hide_render=True
    scene.collection.children.unlink(coll)

with open(os.path.join(ROOT,'src','dimensions.json'),'w') as file:
    json.dump(dims,file,indent=2)

for coll in assets.values(): coll.hide_render=False
# Leave two close walls in a separate collection for the opening cutaway view.
room=assets['salon-room']
near=bpy.data.collections.new('Near walls and entry')
room.children.link(near)
for o in list(room.objects):
    if o.get('cutaway'):
        near.objects.link(o)
        room.objects.unlink(o)
near.hide_viewport=True
near.hide_render=True
with open(os.path.join(ROOT,'blender','placement.json')) as file:
    places=json.load(file)
assembled=[]
bpy.ops.object.select_all(action='DESELECT')
for v in [{'type':'salon-room','x':0,'z':0}]+places:
    key=v['type']
    o=bpy.data.objects.new(key,None)
    scene.collection.objects.link(o)
    o.instance_type='COLLECTION'
    o.instance_collection=assets[key]
    o.empty_display_size=.12
    o.location=(v['x'],-v['z'],0)
    o.scale*=v.get('scale',1.)
    if v.get('flip'): o.scale.x*=-1
    o.rotation_euler.z=radians(v.get('angle',0))
    mesh_obj=bpy.data.objects.new(key+' mesh',models[key])
    scene.collection.objects.link(mesh_obj)
    mesh_obj.location=o.location
    mesh_obj.rotation_euler=o.rotation_euler
    mesh_obj.scale=o.scale
    mesh_obj.select_set(True)
    assembled.append(mesh_obj)
C.view_layer.update()
export_selected('salon-layout')
for o in assembled: bpy.data.objects.remove(o,do_unlink=True)
cam.name='Salon overview'
cam.location=(5.5,-9,8.4)
target=Vector((0,0,1.44))
cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
camera.ortho_scale=7.9
scene.render.resolution_x=1720
scene.render.resolution_y=1440
scene.render.filepath='//Salon.png'
scene.cycles.samples=48
scene.render.film_transparent=True
for lamp in lamps: lamp.location.z+=3
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type!='VIEW_3D': continue
        space=area.spaces.active
        space.overlay.show_overlays=False
        space.shading.color_type='MATERIAL'
        space.shading.show_cavity=True
        space.shading.cavity_type='BOTH'
        view=space.region_3d
        view.view_rotation=cam.rotation_euler.to_quaternion()
        view.view_location=target
        view.view_distance=5.2
        view.view_perspective='ORTHO'
C.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT,'blender','Salon.blend'))
