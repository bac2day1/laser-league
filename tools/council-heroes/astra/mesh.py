"""Low-poly tailoring tools. Coordinates are Blender metres, front is -Y."""
import math
import bpy
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

TAU = math.tau
sin, cos = math.sin, math.cos
V = Vector


def lin(h):
    s = h.lstrip('#')
    vals = [int(s[i:i+2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in vals)


def mixweights(seq, v):
    if v <= seq[0][0]:
        return {seq[0][1]: 1}
    for (a, bone), (b, nxt) in zip(seq, seq[1:]):
        if v <= b:
            t = (v-a)/(b-a)
            if bone == nxt:
                return {bone: 1}
            return {k: w for k, w in ((bone, 1-t), (nxt,t)) if w > 1e-8}
    return {seq[-1][1]: 1}


class Atelier:
    def __init__(self, rig, palette, key):
        self.rig, self.pal, self.key = rig, palette, key
        self.v, self.w, self.f, self.style = [], [], [], []
        self.mats = {}

    def vert(self, p, w):
        self.v.append(tuple(p))
        value = w(p) if callable(w) else w
        self.w.append({value: 1} if isinstance(value, str) else value)
        return len(self.v)-1

    def face(self, ids, style):
        self.f.append(tuple(ids))
        self.style.append(style)

    def join(self, rings, style, cap=True):
        if cap:
            self.face(rings[0][::-1], style if isinstance(style,str) else style(0,0))
        for i,(r,s) in enumerate(zip(rings,rings[1:])):
            for j in range(len(r)):
                k=(j+1)%len(r)
                self.face([r[j],r[k],s[k],s[j]], style if isinstance(style,str) else style(i,j))
        if cap:
            self.face(rings[-1], style if isinstance(style,str) else style(len(rings)-2,0))

    def mat(self, family):
        if family in self.mats:
            return self.mats[family]
        m=bpy.data.materials.new(f'{self.key} · {family}')
        m.use_nodes=True
        bs=m.node_tree.nodes.get('Principled BSDF')
        metal,rough={'weave':(.1,.8),'skin':(0,.68),'shell':(.22,.39),
                     'alloy':(.62,.31),'light':(.12,.30),'lens':(.12,.19),
                     'hair':(.08,.51)}[family]
        bs.inputs['Metallic'].default_value=metal
        bs.inputs['Roughness'].default_value=rough
        if family in ('light','lens'):
            c=lin(self.pal['glow' if family=='light' else 'glass'][1])
            bs.inputs['Base Color'].default_value=(*c,1)
            bs.inputs['Emission Color'].default_value=(*c,1)
            bs.inputs['Emission Strength'].default_value=1.65 if family=='light' else .23
            if family=='lens':
                bs.inputs['Alpha'].default_value=.31
                m.surface_render_method='BLENDED'
                m.use_backface_culling=True
        else:
            c=m.node_tree.nodes.new('ShaderNodeVertexColor')
            c.layer_name='Pigment'
            m.node_tree.links.new(c.outputs['Color'],bs.inputs['Base Color'])
        self.mats[family]=m
        return m

    def finish(self):
        me=bpy.data.meshes.new(f'{self.key} • field uniform')
        me.from_pydata(self.v,[],self.f)
        me.update()
        obj=bpy.data.objects.new(self.key.title(),me)
        bpy.context.collection.objects.link(obj)
        obj.parent=self.rig
        groups={b.name:obj.vertex_groups.new(name=b.name) for b in self.rig.data.bones}
        for i,weights in enumerate(self.w):
            assert 0<len(weights)<=4 and abs(sum(weights.values())-1)<1e-5, weights
            for name,wt in weights.items():
                groups[name].add([i],wt,'REPLACE')
        attr=me.color_attributes.new(name='Pigment',type='BYTE_COLOR',domain='CORNER')
        slots={}
        colors={k:(*lin(h),1) for k,(fam,h) in self.pal.items()}
        for poly,style in zip(me.polygons,self.style):
            fam=self.pal[style][0]
            if fam not in slots:
                slots[fam]=len(me.materials)
                me.materials.append(self.mat(fam))
            poly.material_index=slots[fam]
            poly.use_smooth=style in ('skin','shadow','cheek')
            for i in poly.loop_indices:
                attr.data[i].color=colors[style]
        mod=obj.modifiers.new('Rig_Medium • native bind','ARMATURE')
        mod.object=self.rig
        return obj

    def tube(self, centers, widths, depths, w, style, broad=(1,0,0), n=8):
        pts=list(map(V,centers))
        rings=[]
        for i,p in enumerate(pts):
            t=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized()
            if i==0:
                axis=V(broad)
                if abs(axis.dot(t))> .92:
                    axis=min((V((1,0,0)),V((0,1,0)),V((0,0,1))),key=lambda a:abs(t.dot(a)))
                u=(axis-t*t.dot(axis)).normalized()
            else:
                u=(previous.rotation_difference(t) @ u).normalized()
            v=t.cross(u)
            rings.append([self.vert(p+u*(widths[i]*cos(TAU*j/n))+v*(depths[i]*sin(TAU*j/n)),w) for j in range(n)])
            previous=t
        self.join(rings,style)

    def ell(self,p,scale,w,style,n=12,lats=7):
        x,y,z=p
        rx,ry,rz=scale
        prof=[]
        for i in range(lats+1):
            a=math.pi*(i/lats-.5)
            r=max(.018,cos(a))
            prof.append((z+rz*sin(a),rx*r,ry*r,y,x))
        return Section(self,prof,w,style,n,1.)

    def track(self,xyz,rad,w,style,n=7):
        self.tube(xyz,[rad]*len(xyz),[rad]*len(xyz),w,style,n=n)

    def patch(self, points, style, w, project, offset=.003):
        # Conform appliqués to the underlying faceted surface; a single broad
        # polygon/chord cuts straight through cheeks and convex jersey panels.
        xy=[V((x,z,0)) for x,z in points]
        facing=project(*points[0],offset+.01)[1]-project(*points[0],offset)[1]
        cache={}
        def vert(p):
            key=tuple(round(q,6) for q in p[:2])
            if key not in cache:cache[key]=self.vert(project(*key,offset),w)
            return cache[key]
        def tri(a,b,c):
            # Bisect the longest edge so long, narrow uniform stripes stay inexpensive.
            a,b,c=max(((a,b,c),(b,c,a),(c,a,b)),key=lambda t:(t[0]-t[1]).length_squared)
            if (a-b).length>.032:
                mid=(a+b)*.5
                tri(a,mid,c);tri(mid,b,c)
            else:
                face=[vert(a),vert(b),vert(c)]
                if len(set(face))<3:return
                normal=(V(self.v[face[1]])-V(self.v[face[0]])).cross(V(self.v[face[2]])-V(self.v[face[0]]))
                self.face(face if normal.y*facing>=0 else face[::-1],style)
        for i,j,k in tessellate_polygon([xy]):tri(xy[i],xy[j],xy[k])

    def line(self, pts, width, style, w, project, offset=.004):
        detailed=[]
        for a,b in zip(pts,pts[1:]):
            n=max(1,math.ceil(math.dist(a,b)/.025))
            detailed.extend([(a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n) for i in range(n)])
        pts=detailed+[pts[-1]]
        rows=[]
        for i,(x,z) in enumerate(pts):
            a,b=pts[max(0,i-1)],pts[min(i+1,len(pts)-1)]
            dx,dz=b[0]-a[0],b[1]-a[1]
            mag=math.hypot(dx,dz) or 1
            ux,uz=dz*width/mag/2,-dx*width/mag/2
            rows.append([self.vert(project(x+e*ux,z+e*uz,offset),w) for e in (-1,0,1)])
        for a,b in zip(rows,rows[1:]):
            for i in (0,1):
                face=[a[i],a[i+1],b[i+1],b[i]]
                x,_,z=self.v[a[i]]
                direction=project(x,z,.01)[1]-project(x,z,0)[1]
                normal=(V(self.v[face[1]])-V(self.v[face[0]])).cross(V(self.v[face[2]])-V(self.v[face[0]]))
                self.face(face if direction*normal.y>=0 else face[::-1],style)


def sgpow(v,p):
    return math.copysign(abs(v)**p,v)


class Section:
    """Horizontal fitted sections with a projector using their actual faceted surface."""
    def __init__(self,m,rows,w,style,n=16,q=.8):
        self.m,self.w,self.n,self.q=m,w,n,q
        self.rows=[tuple(r)+(0,)*(5-len(r)) for r in rows]
        self.rings=[]
        for z,rx,ry,y,x in self.rows:
            self.rings.append([m.vert((x+rx*sgpow(sin(TAU*j/n),q),y-ry*sgpow(cos(TAU*j/n),q),z),w) for j in range(n)])
        m.join(self.rings,style)

    def plane(self, x, z, offset, back=False):
        rows=self.rows
        for i in range(len(rows)-1):
            if z<=rows[i+1][0]:
                break
        t=max(0,min(1,(z-rows[i][0])/(rows[i+1][0]-rows[i][0] or 1)))
        _,rx,ry,cy,cx=[a+(b-a)*t for a,b in zip(rows[i],rows[i+1])]
        p=min(1.,abs(x-cx)/max(rx,.0001))
        for j in range(1,self.n//4+1):
            a,b=TAU*(j-1)/self.n,TAU*j/self.n
            lo,hi=sin(a)**self.q,sin(b)**self.q
            if p<=hi+1e-6:
                f=(p-lo)/(hi-lo)
                d=max(0,cos(a))**self.q*(1-f)+max(0,cos(b))**self.q*f
                break
        return x,cy+(1 if back else -1)*(ry*d+offset),z

    def patch(self,pts,sty,off=.004,back=False):
        self.m.patch(pts,sty,self.w,lambda x,z,d:self.plane(x,z,d,back),off)

    def line(self,pts,width,sty,off=.006,back=False):
        self.m.line(pts,width,sty,self.w,lambda x,z,d:self.plane(x,z,d,back),off)


def circ(cx,cz,rx,rz,n=12):
    return [(cx+rx*cos(TAU*j/n),cz+rz*sin(TAU*j/n)) for j in range(n)]


def band(m,center,normal,profile,w,style,n=32,start=0,end=TAU):
    """Axially lathed, bevelled annular hard-surface part; profiles are (r, depth)."""
    axis=V(normal).normalized()
    u=V((1,0,0))
    if abs(axis.dot(u))>.92:
        u=V((0,0,1))
    u=(u-axis*u.dot(axis)).normalized()
    v=axis.cross(u)
    closed=abs(end-start-TAU)<1e-6
    c=V(center)
    rings=[]
    for rad,dist in profile:
        rings.append([m.vert(c+axis*dist+(u*cos(start+(end-start)*j/n)+v*sin(start+(end-start)*j/n))*rad,w) for j in range(n if closed else n+1)])
    for i,r in enumerate(rings):
        s=rings[(i+1)%len(rings)]
        for j in range(n):
            k=(j+1)%len(r)
            m.face([r[j],r[k],s[k],s[j]],style)
    if not closed:
        m.face([r[0] for r in rings],style)
        m.face([r[-1] for r in rings][::-1],style)
