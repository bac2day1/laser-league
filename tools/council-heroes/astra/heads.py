import math
from mesh import Section, band, circ, V, TAU, sin, cos, sgpow

H='head'


def face(m,key):
    mult={'titan':1.065,'pulse':.967,'shade':.96,'striker':1.,'blaze':.96,'volt':.978}[key]
    profile=[(1.249,.106,.107,-.038),(1.267,.149,.153,-.030),(1.307,.207,.19,-.017),
             (1.378,.256,.218,-.008),(1.455,.291,.235,-.004),(1.532,.305,.247,-.002),
             (1.616,.305,.25,.002),(1.688,.285,.221,.012),(1.746,.23,.186,.018),
             (1.788,.134,.112,.024),(1.802,.055,.052,.025)]
    if key=='titan':
        profile=[(z,rx*(1.105 if z<1.38 else 1),ry,cy) for z,rx,ry,cy in profile]
    f=Section(m,[(z,rx*mult,ry,cy) for z,rx,ry,cy in profile],H,'skin',24,.77)
    for s in (-1,1):
        x=.296*mult*s
        m.ell((x,.004,1.469),(.064,.062,.088),H,'skin',12,6)
        m.ell((x+s*.018,-.042,1.47),(.036,.024,.044),H,'shadow',12,6)
        if key in ('blaze','pulse','titan'):
            m.ell((x+s*.021,-.026,1.413),(.018,.014,.018),H,'glow' if key!='titan' else 'accent',10,5)
        h=1.537
        tilt={'shade':.015,'blaze':.009,'volt':-.006,'titan':.003,'pulse':.013,'striker':.003}[key]
        def coords(seq):
            depth={'volt':.77,'titan':.75,'striker':.90}.get(key,1.)
            return [(s*a*mult,h+b*depth+(a-.136)*tilt/.09) for a,b in seq]
        if key!='shade':
            # Graphic KayKit eyes: a warm corner of sclera, an inked upper
            # lash and a sculpted dark iris, rather than a full outlined lip.
            f.patch(coords([(.079,.001),(.10,.027),(.144,.040),(.182,.029),(.183,.004),(.161,-.022),(.115,-.024),(.085,-.013)]),'teeth',.006)
            f.patch(coords([(.071,-.003),(.083,.022),(.107,.042),(.148,.05),(.179,.042),(.201,.027),(.185,.021),(.157,.033),(.121,.033),(.088,.012)]),'root',.011)
            gaze={'pulse':.013,'striker':.004,'blaze':-.01,'volt':-.007}.get(key,0)
            ex=s*.132*mult+gaze
            eye_height=.031 if key in ('titan','volt') else .038
            f.patch(circ(ex,h+.006,.032,eye_height,16),'eye',.014)
            f.patch(circ(ex-.009,h+.020,.006,.007,8),'reflect',.018)
        else:
            f.patch(coords([(.058,-.004),(.092,.014),(.147,.030),(.206,.033),(.199,.023),(.146,.016),(.095,.003)]),'eye',.009)
        if key in ('pulse','shade','blaze'):
            f.patch(coords([(.174,.033),(.216,.048),(.20,.022),(.18,.017)]),'eye',.013)
        brow=[(.058,.063),(.104,.069),(.159,.086),(.199,.077),(.170,.099),(.107,.092),(.063,.082)]
        if key in ('pulse','blaze') and s==1:
            brow=[(a,b+.014) for a,b in brow]
        f.patch(coords(brow),'root',.007)
        if key in ('pulse','blaze','volt'):
            for j in range(3):
                f.patch(circ(s*(.161+j*.016),1.455+.006*(j%2),.004,.003,6),'shadow',.006)
    pts=[f.plane(-.036,1.465,.004),f.plane(-.006,1.531,.001),f.plane(.034,1.466,.005),
         f.plane(.021,1.449,.007),f.plane(-.021,1.448,.006)]
    ix=[m.vert(p,H) for p in pts]
    mid=m.vert((.004,-.276,1.463),H)
    for j in range(5):
        m.face([ix[j],mid,ix[(j+1)%5]],'shadow' if j==3 else 'skin')
    if key=='titan':
        f.patch([(-.222,1.445),(-.218,1.351),(-.15,1.291),(-.083,1.253),(.067,1.253),(.143,1.286),(.216,1.351),(.223,1.439),(.183,1.366),(.093,1.327),(.044,1.323),(.031,1.341),(-.033,1.34),(-.053,1.325),(-.105,1.332),(-.171,1.361)],'hair',.008)
        f.patch([(-.102,1.398),(-.024,1.418),(.002,1.41),(.024,1.418),(.094,1.405),(.078,1.39),(.004,1.399),(-.083,1.384)],'root',.008)
    mouths={
      'titan':[(-.077,1.374),(-.015,1.367),(.047,1.376),(.099,1.397),(.067,1.371),(.005,1.355),(-.044,1.356)],
      'striker':[(-.118,1.405),(-.054,1.391),(.032,1.393),(.122,1.417),(.101,1.383),(.047,1.358),(-.016,1.357),(-.078,1.379)],
      'pulse':[(-.092,1.389),(-.028,1.376),(.041,1.384),(.112,1.417),(.077,1.381),(.026,1.365),(-.036,1.365)],
      'blaze':[(-.121,1.412),(-.053,1.394),(.037,1.394),(.114,1.414),(.078,1.366),(.024,1.345),(-.039,1.348),(-.088,1.375)],
      'shade':[(-.071,1.386),(-.008,1.379),(.057,1.394),(.074,1.405),(.054,1.385),(.008,1.371),(-.036,1.372)],
      'volt':[(-.105,1.411),(-.032,1.389),(.041,1.39),(.099,1.405),(.067,1.377),(.014,1.367),(-.046,1.374)]}
    f.patch(mouths[key],'mouth',.014)
    if key in ('striker','blaze','volt','titan'):
        f.patch([(-.078,1.396 if key!='titan' else 1.372),(-.02,1.388 if key!='titan' else 1.365),
                 (.036,1.389 if key!='titan' else 1.375),(.083,1.401 if key!='titan' else 1.386),
                 (.049,1.381 if key!='titan' else 1.370),(-.001,1.377 if key!='titan' else 1.361),
                 (-.048,1.383 if key!='titan' else 1.365)],'teeth',.018)
    return f


def lens(m,f,key):
    xs=[-.295,-.274,-.236,-.172,-.087,-.049,0,.049,.087,.172,.236,.274,.295]
    rows=[[],[],[]]
    upper,lower=[],[]
    for x in xs:
        u=abs(x)/.295
        top=1.625-.018*u**2-.013*(u**10)
        low=1.487+.04*(1-min(1,abs(x)/.065))+.009*u**2+.023*u**12
        for i,z in enumerate([low,(top+low)/2,top]):
            p=f.plane(x,z,.034+.010*(1-u))
            rows[i].append(m.vert(p,H))
            if i==0:lower.append(p)
            if i==2:upper.append(p)
    for a,b in zip(rows,rows[1:]):
        for j in range(len(xs)-1):
            m.face([a[j],a[j+1],b[j+1],b[j]],'glass')
    m.track(upper,.0065,H,'glow')
    m.track(lower,.0042,H,'accent')
    for s in (-1,1):
        i=-1 if s==1 else 0
        p=upper[i]
        m.tube([p,(s*.309,p[1]+.045,1.59),(s*.325,.022,1.548)],
               [.012,.017,.021],[.013,.019,.016],H,'accent',(0,0,1))
        m.track([lower[i],(p[0],p[1]-.001,p[2]-.01),p],.006,H,'glow')
        # A short specular tick reads like hard-coated glass, not a second brow.
        m.track([f.plane(s*.234,1.598,.042),f.plane(s*.206,1.604,.044)],.0028,H,'reflect',5)


def scalp(m,front=1.663,back=1.426,rx=.315,ry=.266,top=1.883,sty='hair',n=20,offset=.025):
    rings=[]
    for i,(r,h) in enumerate([(1,0),(1.028,.24),(.943,.50),(.75,.74),(.446,.924),(.08,1.)]):
        a=[]
        for j in range(n):
            t=TAU*j/n
            base=back+(front-back)*(max(0,cos(t))**1.25)-.084*max(0,-cos(t))**1.4
            zz=base+(top-base)*h
            x,y=rx*r*sgpow(sin(t),.89),offset-ry*r*sgpow(cos(t),.89)
            # Keep short, pulled-back hair just outside the fitted skull from
            # every angle, including the near-horizontal rear temple facets.
            rows=m.head_surface.rows
            if zz<rows[-1][0]:
                for lo,hi in zip(rows,rows[1:]):
                    if zz<=hi[0]:break
                blend=max(0,min(1,(zz-lo[0])/(hi[0]-lo[0])))
                _,ex,ey,y0,_=[a+(b-a)*blend for a,b in zip(lo,hi)]
                e=2/m.head_surface.q
                norm=(abs(x/ex)**e+abs((y-y0)/ey)**e)**(1/e)
                k=max(1,1.058/max(norm,.01))
                x,y=x*k,y0+(y-y0)*k
            a.append(m.vert((x,y,zz),H))
        rings.append(a)
    m.join(rings,sty)


def lock(m,pts,width,depth,style='hair',broad=(1,0,0),tip=.003,block=False):
    count=len(pts)
    fac={3:[.65,1,tip],4:[.61,1,.69,tip],5:[.54,.9,1,.62,tip]}[count]
    if block:
        fac[-1]=.54
    m.tube(pts,[width*f for f in fac],[depth*f for f in fac],H,style,broad,6 if not block else 7)


def blade(m,pts,width,depth,style):
    """A creased, asymmetric lock with a readable swept tip in silhouette."""
    pts=list(map(V,pts))
    fac={3:[.53,.81,.008],4:[.61,1,.56,.008],5:[.54,.87,1,.56,.008]}[len(pts)]
    rings=[]
    for i,p in enumerate(pts):
        tangent=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized()
        u=V((tangent.z,0,-tangent.x)).normalized()
        v=tangent.cross(u)
        rings.append([m.vert(p+fac[i]*(u*(a*width)+v*(b*depth)),H) for a,b in
                      [(1,.04),(.58,.65),(-.55,.72),(-1,.03),(-.70,-.47),(.03,-1),(.72,-.54)]])
    m.join(rings,style)


def sideburns(m,key):
    for s in (-1,1):
        lock(m,[(s*.235,-.101,1.716),(s*.283,-.105,1.649),(s*.29,-.091,1.564),(s*.28,-.098,1.484)],
             .058,.06,'root',(0,1,0))


def bangs(m,seq):
    for pts,w,d,sty in seq:
        blade(m,pts,w,d,sty)


def striker(m):
    scalp(m,front=1.69,back=1.475,top=1.885)
    sideburns(m,'striker')
    bangs(m,[
      ([(.17,-.046,1.79),(.065,-.194,1.806),(-.07,-.243,1.723),(-.252,-.226,1.588)],.116,.068,'hair'),
      ([(.067,-.10,1.795),(-.086,-.17,1.803),(-.201,-.172,1.735),(-.329,-.116,1.646)],.102,.08,'root'),
      ([(.21,.036,1.826),(.177,-.141,1.817),(.119,-.216,1.766),(.052,-.261,1.663)],.093,.071,'hilite'),
      ([(.205,.052,1.799),(.246,-.059,1.802),(.263,-.119,1.746),(.302,-.146,1.654)],.089,.061,'hair'),
      ([(.021,.001,1.814),(-.088,.044,1.907),(-.192,.076,1.956),(-.271,.133,2.035)],.131,.084,'hair'),
      ([(.141,.036,1.823),(.067,.093,1.929),(-.011,.141,1.974),(-.099,.203,2.068)],.116,.09,'hilite'),
      ([(-.095,.071,1.783),(-.213,.101,1.845),(-.31,.154,1.87),(-.381,.196,1.903)],.096,.076,'hair'),
      ([(.17,.09,1.767),(.222,.137,1.852),(.226,.168,1.919),(.215,.201,1.984)],.106,.084,'hair'),
      ([(-.002,.154,1.765),(-.084,.222,1.831),(-.157,.287,1.847),(-.227,.348,1.871)],.118,.097,'root')])


def pony(m,key):
    pink=key=='pulse'
    scalp(m,1.69,1.461,rx=.304,ry=.264,top=1.843)
    sideburns(m,key)
    if pink:
        root=V((.082,.151,1.795))
        ends=[(.473,.19,1.951),(.338,.16,2.141),(.069,.164,2.153),(-.033,.22,2.033),(.434,.24,1.786),(.299,.30,1.722)]
    else:
        root=V((-.20,.15,1.79))
        ends=[(-.60,.19,1.994),(-.684,.22,1.854),(-.642,.20,1.623),(-.54,.205,1.439),
              (-.402,.218,1.37),(-.36,.265,1.603),(-.406,.24,2.051)]
    anchor=root+V((.066 if pink else -.093,.015,.087))
    for j,end in enumerate(ends):
        e=V(end)
        d=e-anchor
        lift=.030 if pink else .066
        pts=[root,anchor,anchor+d*.33+V((0,.014,lift)),anchor+d*.70+V((0,.007,lift*.8)),e]
        blade(m,pts,.082 if pink else .096,.068 if pink else .081,['hair','hilite','hair','root'][j%4])
    m.tube([root-.025*(anchor-root).normalized(),root+.037*(anchor-root).normalized(),root+.059*(anchor-root).normalized()],
           [.083,.087,.075],[.077,.081,.075],H,'ice' if pink else 'rubber',(1,0,0),12)
    bangs(m,[
      ([(.115,-.077,1.79),(.022,-.159,1.79),(-.122,-.225,1.703),(-.259,-.216,1.557 if pink else 1.602)],.112,.066,'hair'),
      ([(-.008,-.064,1.784),(-.128,-.129,1.778),(-.228,-.159,1.698),(-.345,-.15,1.607)],.095,.072,'hilite'),
      ([(.132,-.068,1.771),(.18,-.147,1.778),(.206,-.185,1.70),(.259,-.198,1.627)],.089,.067,'hair'),
      ([(.13,-.069,1.791),(.093,-.159,1.785),(.077,-.226,1.735),(.029,-.248,1.655)],.083,.058,'hilite')])
    if not pink:
        lock(m,[(.163,-.048,1.783),(.211,-.094,1.822),(.235,-.094,1.871)],.066,.051,'hilite')
        return
    # Headband runs over the scalp, with independent stacked concentric earcups.
    arc=[(.319*cos(math.pi*i/16),-.004,1.535+.318*sin(math.pi*i/16)) for i in range(17)]
    m.tube(arc,[.028]*17,[.027]*17,H,'ink',(0,1,0),8)
    m.track([(x,y-.012,z+.013) for x,y,z in arc],.011,H,'ice')
    for s in (-1,1):
        c=(s*.299,-.031,1.517); n=(s*.82,-.56,.014)
        for prof,sty in [
            ([(.015,-.03),(.114,-.027),(.128,-.009),(.126,.025),(.105,.037),(.012,.036)],'rubber'),
            ([(.109,.021),(.119,.031),(.118,.054),(.103,.061),(.084,.06),(.084,.038)],'white'),
            ([(.089,.051),(.097,.058),(.093,.066),(.072,.066),(.069,.058)],'glow'),
            ([(.009,.053),(.069,.053),(.068,.063),(.052,.073),(.005,.072)],'accent')]:
            band(m,c,n,prof,H,sty,24)


def titan(m):
    scalp(m,1.661,1.518,rx=.328,ry=.266,top=1.84,sty='root')
    sideburns(m,'titan')
    root=V((.034,.188,1.806))
    for j in range(9):
        t=TAU*j/9+.14
        e=root+V((.245*cos(t)+.072,.174+.046*cos(t+.7),.192*sin(t)+.128))
        d=e-root
        lock(m,[root,root+d*.35+V((0,0,.043)),root+d*.74+V((0,0,.038)),e],
             .074,.071,['hair','root','hair','hilite'][j%4],(1,0,0),block=True)
    m.tube([(.012,.143,1.79),(.025,.169,1.82),(.047,.194,1.844)],[.113,.119,.109],[.099,.105,.093],H,'accent',n=12)
    for j in range(5):
        x=(j-2)*.098
        m.track([(x,-.19+.02*abs(j-2),1.678),(x*.95,-.142,1.764),(x*.73,-.032,1.819),(x*.48,.093,1.829)],
                .013,H,'hair',6)


def shade(m):
    scalp(m,1.689,1.352,rx=.30,ry=.26,top=1.816,sty='root')
    for s in (-1,1):
        blade(m,[(s*.181,-.11,1.706),(s*.244,-.176,1.633),(s*.247,-.204,1.505),
                 (s*.229,-.208,1.397),(s*.172,-.210,1.294)],.059,.045,'hair')
        blade(m,[(s*.249,-.196,1.598),(s*.256,-.237,1.516),(s*.232,-.242,1.416),(s*.196,-.225,1.351)],.018,.012,'accent')
    bangs(m,[
      ([(.157,-.049,1.767),(.072,-.171,1.761),(-.076,-.222,1.67),(-.229,-.215,1.563)],.094,.056,'hair'),
      ([(.135,-.073,1.764),(.156,-.162,1.744),(.194,-.196,1.692),(.252,-.177,1.601)],.081,.043,'hilite')])
    # Seam ridges grow backwards from an actual hollow aperture, not a painted hole.
    outline=[(0,1.923),(.137,1.882),(.259,1.796),(.347,1.652),(.379,1.502),(.334,1.363),
             (.192,1.251),(0,1.228),(-.185,1.251),(-.328,1.357),(-.371,1.513),(-.337,1.664),
             (-.243,1.809),(-.114,1.892)]
    settings=[(.30,.27,.363),(.73,.73,.304),(1.00,1.01,.108),(1.035,1.,-.052),(.973,.969,-.182),
              (.876,.892,-.226),(.839,.866,-.211),(.839,.861,-.157),(.82,.84,-.092)]
    rings=[]
    for sx,sz,y in settings:
        rings.append([m.vert((x*sx,y-.015*(z-1.54),1.57+(z-1.57)*sz),H) for x,z in outline])
    styles=['ice','white','white','white','ice','glow','hair','root']
    for k in range(len(rings)-1):
        r,t=rings[k],rings[k+1]
        for j in range(len(r)):
            jj=(j+1)%len(r)
            m.face([r[j],t[j],t[jj],r[jj]],styles[k])
    m.face(rings[0], 'ice')
    top=[V(m.v[r[0]]) for r in rings[:5]]
    bottom=[V(m.v[r[7]]) for r in rings[:3]]
    seam=top[::-1]+[V((0,.369,1.572))]+bottom
    m.track([p+V((0,.003,0)) for p in seam],.005,H,'steel',5)
    m.track([(-.037,.366,1.589),(0,.372,1.567),(.037,.366,1.589)],.006,H,'glow',5)


def volt(m):
    scalp(m,1.667,1.487,rx=.303,ry=.26,top=1.80)
    for s in (-1,1):
        for j in range(3):
            y=-.131+j*.099
            lock(m,[(s*.236,y+.045,1.675),(s*.296,y,1.616),(s*(.355+.018*j),y-.01,1.566),
                    (s*(.389+.015*j),y+.009,1.53+.031*j)],.078,.048,'hair' if j%2 else 'hilite',(0,1,0))
        lock(m,[(s*.278,-.009,1.599),(s*.305,-.044,1.522),(s*.313,-.05,1.433)],.046,.043,'root',(0,1,0))
    bangs(m,[([(.08,-.132,1.705),(-.037,-.219,1.708),(-.121,-.236,1.664),(-.197,-.239,1.603)],.082,.041,'hilite')])
    cap=Section(m,[(1.655,.307,.261,.008),(1.681,.324,.282,.008),(1.771,.319,.276,.023),
                   (1.855,.273,.236,.036),(1.918,.183,.16,.043),(1.945,.061,.071,.04)],
                H,lambda i,j:'ink' if i==0 else ('white' if 3<=j<=8 else 'cloth'),20,.88)
    cap.patch([(-.114,1.824),(-.068,1.833),(.007,1.789),(.104,1.86),(.113,1.818),(.007,1.734)],'glow',.008)
    cap.line([(-.138,1.842),(-.071,1.856),(.001,1.815)],.012,'accent',.011)
    m.ell((.004,.041,1.943),(.037,.035,.019),H,'accent',12,5)
    # Curved sandwich brim with a dropped outer lip.
    rings=[]
    for depth in (0,-.021):
        row=[]
        for i in range(13):
            a=-math.pi/2+math.pi*i/12
            row.append(m.vert((.337*sin(a),-.04-.391*cos(a),1.676+.014*cos(a)-.036*abs(sin(a))**2+depth),H))
        row+= [m.vert((.23,-.025,1.69+depth),H),m.vert((0,-.161,1.706+depth),H),m.vert((-.23,-.025,1.69+depth),H)]
        rings.append(row)
    m.face(rings[0],'ice')
    m.face(rings[1][::-1],'ink')
    for j in range(len(row)):
        k=(j+1)%len(row)
        m.face([rings[0][j],rings[0][k],rings[1][k],rings[1][j]],'white' if j<12 else 'ice')


def phantom(m):
    helm=Section(m,[(1.25,.098,.126,-.002),(1.291,.173,.172,-.004),(1.366,.249,.222,.006),
                    (1.494,.308,.259,.012),(1.638,.316,.269,.018),(1.736,.287,.248,.025),
                    (1.833,.209,.191,.043),(1.891,.093,.104,.047),(1.90,.029,.036,.048)],H,
                 lambda i,j:('ice' if i in (0,1,6) else 'white') if 4<=j<=11 else ('optic' if i>1 else 'black'),16,.72)
    for s in (-1,1):
        helm.patch([(s*x,z) for x,z in [(.015,1.89),(.133,1.852),(.221,1.792),(.281,1.694),(.292,1.624),(.232,1.696),(.18,1.784)]],'ice',.005)
        helm.patch([(s*x,z) for x,z in [(.138,1.329),(.235,1.376),(.291,1.477),(.304,1.545),(.27,1.589),(.233,1.487),(.173,1.429)]],'white',.006)
        helm.line([(s*.24,1.535),(s*.219,1.476),(s*.171,1.434)],.014,'violet',.011)
        helm.patch([(s*x,z) for x,z in [(.254,1.65),(.219,1.585),(.116,1.556),(.028,1.459),(0,1.387),(0,1.472),(.09,1.597),(.19,1.642),(.216,1.706)]],'violet',.012)
        helm.line([(s*.217,1.687),(s*.196,1.623),(s*.095,1.578),(0,1.435)],.029,'glow',.019)
        helm.line([(s*.245,1.672),(s*.229,1.636)],.012,'accent',.014)
        # A floating white perimeter shell would reveal the head through its
        # edges; these stepped side plates actually close around the ear and jaw.
        contours=[(.251,-.158,1.623),(.285,-.091,1.686),(.291,.064,1.689),(.251,.171,1.606),
                  (.219,.169,1.469),(.206,.079,1.366),(.195,-.04,1.335),(.226,-.122,1.411),(.269,-.147,1.503)]
        cy,cz=.014,1.528
        rings=[]
        for dx,sh in [(-.015,1),(.025,1),(.043,.84)]:
            rings.append([m.vert((s*(x+dx),cy+(y-cy)*sh,cz+(z-cz)*sh),H) for x,y,z in contours])
        m.join(rings,lambda i,j:'white' if i==1 else 'violet')
        c=(s*.291,.05,1.545)
        band(m,c,(s,0,0),[(.045,-.012),(.084,-.01),(.091,.001),(.082,.022),(.054,.028),(.047,.02)],H,'ice',12)
        band(m,c,(s,0,0),[(.046,.014),(.049,.024),(.041,.032),(.019,.032),(.017,.018)],H,'accent',12)
    helm.line([(0,1.884),(0,1.864),(.032,1.848)],.009,'accent',.009)
    helm.patch([(-.139,1.538),(-.104,1.562),(.104,1.562),(.139,1.538),(.083,1.431),
                (0,1.405),(-.083,1.431)],'black',.009,True)
    for z,rx in [(1.533,.09),(1.51,.079),(1.487,.067),(1.464,.055)]:
        helm.line([(-rx,z),(0,z-.009),(rx,z)],.009,'glow' if z==1.51 else 'violet',.015,True)
    for s in (-1,1):
        helm.line([(s*.03,1.881),(s*.073,1.823),(s*.102,1.739),(s*.162,1.654)],.016,'violet',.008,True)


def build(m,key):
    if key=='phantom':
        phantom(m)
        return
    f=face(m,key)
    m.head_surface=f
    if key!='shade':
        lens(m,f,key)
    if key=='titan':titan(m)
    elif key in ('pulse','blaze'):pony(m,key)
    elif key=='striker':striker(m)
    elif key=='shade':shade(m)
    else:volt(m)
