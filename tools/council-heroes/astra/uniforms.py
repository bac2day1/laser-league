import math
from mesh import Section, band, mixweights, TAU, sin, cos, V


IDS=('titan','pulse','shade','striker','blaze','volt','phantom')
DATA={
    'titan':('FFC33F','FFA528','95523B','69372F','292536','493347','372939','D48A61','Pivot','Bulldozer'),
    'pulse':('FF59B8','FF258F','DB9478','A45C5C','CA297A','F85CA8','871F69','FFC19D','Flanker','Hi-Fi'),
    'shade':('3DE9FC','02CBE8','EDB69F','C38782','103C65','19648A','172942','FFD9BC','Interceptor','Cold Front'),
    'striker':('53F5FF','0FD2F8','EA9B6F','BB7053','713A31','9C5140','442C32','FFC598','Captain','First Light'),
    'blaze':('FF9835','FF6925','DF926E','AC664D','E95422','FF8736','9E3628','FFBC89','Sprinter','Flare'),
    'volt':('BBFA37','96E900','EBB193','C18573','D4DFDF','F5F5E9','A5B4C0','FFCFAC','Scout','Switchback'),
    'phantom':('D18AFF','A653FF','9882B1','574967','302C48','524260','232038','A6A1C1','Sentinel','Night Signal'),
}


def palette(key):
    a,b,sk,sd,h,hh,hd,sl,*_=DATA[key]
    return {
        'ink':('weave','252437'),'dark':('weave','303044'),'cloth':('weave','42465B'),
        'slate':('weave','566176'),'rib':('weave','718093'),'white':('shell','E8EBF0'),
        'ice':('shell','B6C5D5'),'steel':('alloy','8294AA'),'metal':('alloy','53647B'),
        'rubber':('shell','302F43'),'black':('shell','272538'),'sole':('shell','69778C'),
        'accent':('shell',b),'glow':('light',a),'glass':('lens',b),'reflect':('shell','F5FCFF'),
        'skin':('skin',sk),'shadow':('skin',sd),'cheek':('skin',sl),
        'hair':('hair',h),'hilite':('hair',hh),'root':('hair',hd),
        'eye':('shell','2A2536'),'teeth':('skin','FFF4E4'),'mouth':('skin','713A45'),
        'optic':('shell','3A2958'),'violet':('alloy','64547F'),
    }


def torso_w(p):
    return mixweights([(.53,'hips'),(.74,'spine'),(.85,'spine'),(1.055,'chest')],p[2])


def arm_w(s):
    suf='.l' if s>0 else '.r'
    return lambda p: mixweights([(.155,'chest'),(.28,'upperarm'+suf),(.401,'upperarm'+suf),
                                 (.497,'lowerarm'+suf),(.673,'lowerarm'+suf),(.726,'wrist'+suf),
                                 (.754,'wrist'+suf),(.807,'hand'+suf)],abs(p[0]))


def leg_w(s):
    suf='.l' if s>0 else '.r'
    return lambda p: mixweights([(.112,'foot'+suf),(.182,'lowerleg'+suf),(.252,'lowerleg'+suf),
                                 (.335,'upperleg'+suf),(.485,'upperleg'+suf),(.606,'hips')],p[2])


def foot_w(s):
    suf='.l' if s>0 else '.r'
    return lambda p: mixweights([(-.186,'toes'+suf),(-.071,'foot'+suf)],p[1])


def jersey_number(sec,num,x,z,scale,back=False):
    seg=[((0,2),(1,2)),((1,2),(1,1)),((1,1),(1,0)),((0,0),(1,0)),
         ((0,1),(0,0)),((0,2),(0,1)),((0,1),(1,1))]
    digits=['abcdef','bc','abged','abgcd','fgbc','afgcd','afgecd','abc','abcdefg','abfgcd']
    for i,d in enumerate('%02d'%num):
        for code in digits[int(d)]:
            pts=[((x+(i*1.6+u)*scale)*(-1 if back else 1),z+v*scale) for u,v in seg[ord(code)-97]]
            sec.line(pts,scale*.21,'optic' if sec.m.key=='phantom' else 'white',.012,back)


def core(m,key):
    female=key in ('pulse','shade','blaze')
    heavy=key in ('titan','phantom')
    crop=key in ('pulse','blaze')
    index=IDS.index(key)+1
    wide=1.09 if heavy else (.92 if female else 1.)
    def profile(rows):
        return [(z,rx*wide,ry,cy) for z,rx,ry,cy in rows]
    Section(m,[(1.136,.097,.097,.015),(1.19,.114,.11,.015),(1.32,.11,.1,.015)],'chest',
            'ink' if key in ('shade','phantom') else 'skin',16,.9)
    if crop:
        Section(m,profile([(.575,.169,.12,.012),(.68,.168,.125,.013),(.75,.151,.117,.012),
                           (.84,.176,.13,.008),(.9,.19,.139,.008)]),torso_w,'skin')
    hip=Section(m,profile([(.43,.193,.112,.025),(.48,.225,.148,.014),(.556,.245,.16,.012),
                           (.643,.209,.145,.009),(.668,.198,.136,.009)]),torso_w,'dark',16,.76)
    waist=.642 if crop else .665
    waist_sec=Section(m,profile([(waist-.041,.219,.154,.009),(waist-.028,.224,.16,.009),
                                 (waist+.023,.212,.151,.009),(waist+.03,.202,.143,.009)]),torso_w,
                      lambda i,j:'metal' if j in (3,12) else ('ink' if i==1 else 'cloth'))
    waist_sec.patch([(-.065,waist+.027),(.061,waist+.027),(.064,waist-.03),(-.06,waist-.034)],'steel',.008)
    waist_sec.line([(-.037,waist-.005),(-.009,waist-.005),(.002,waist+.008),(.034,waist+.008)],.009,'glow',.014)
    for s in (-1,1):
        hip.line([(s*.137,.55),(s*.177,.58),(s*.184,.606)],.014,'slate')
    base=.816 if crop else .681
    shape=[(base,.177 if crop else .20,.141,.007),(base+.026,.188 if crop else .204,.149,.007),
           (.89,.193,.157,.007),(.99,.231,.166,.012),(1.088,.251,.166,.016),
           (1.157,.217,.138,.016),(1.213,.12,.106,.014)]
    vest=Section(m,profile(shape),torso_w,'dark' if key not in ('phantom',) else 'ice',20,.79)
    if key=='titan':
        for s in (-1,1):
            vest.patch([(s*x,z) for x,z in [(.102,1.176),(.188,1.165),(.218,1.069),(.151,.875),(.123,.69),(.062,.694),(.10,.909),(.14,1.06)]],'white')
            vest.line([(s*.204,1.085),(s*.159,.957),(s*.112,.697)],.029,'accent',.011)
        vest.line([(-.069,1.062),(.048,1.062),(.074,1.09)],.014,'glow')
    elif key in ('blaze','pulse'):
        if key=='blaze':
            for s in (-1,1):
                vest.line([(s*.129,1.125),(s*.089,1.082),(-s*.04,.944),(-s*.079,.848)],.034,'accent')
                vest.line([(s*.127,1.125),(s*.059,1.052),(-s*.041,.943)],.012,'glow',.010)
        else:
            vest.patch([(-.168,1.112),(-.114,1.067),(-.001,.985),(.162,1.105),(.109,.997),(0,.916),(-.112,1.018)],'accent')
            vest.line([(-.143,1.083),(-.004,.967),(.146,1.075)],.013,'glow',.012)
        Section(m,profile([(base-.008,.177,.14,.006),(base,.186,.149,.006),(base+.022,.189,.151,.006)]),torso_w,'ink')
    elif key=='shade':
        for s in (-1,1):
            vest.patch([(s*x,z) for x,z in [(.05,1.195),(.17,1.175),(.226,1.116),(.192,1.04),(.114,1.105)]],'white')
            vest.line([(s*.201,1.073),(s*.119,1.039),(s*.065,.981),(s*.07,.844),(s*.031,.797)],.021,'glow',.011)
    elif key=='striker':
        for s in (-1,1):
            vest.patch([(s*x,z) for x,z in [(.073,1.19),(.17,1.176),(.225,1.14),(.196,.979),(.087,.898),(.043,.726),(.008,.696),(.023,.919),(.118,1.016)]],'white',.008)
            vest.line([(s*.199,1.137),(s*.169,1.005),(s*.062,.925)],.021,'ice',.014)
        vest.line([(-.068,1.104),(.041,1.104),(.079,1.074)],.026,'glow',.015)
    elif key=='volt':
        for s in (-1,1):
            vest.patch([(s*x,z) for x,z in [(.118,1.177),(.205,1.14),(.205,1.019),(.148,.937),(.109,.985),(.15,1.085)]],'white')
        vest.patch([(-.148,1.021),(-.040,.989),(.11,1.078),(.053,.983),(.133,1.009),(-.042,.887),(-.011,.955)],'glow',.012)
        vest.line([(-.176,.883),(-.145,.797),(-.076,.742)],.027,'accent')
    else:
        for s in (-1,1):
            vest.patch([(s*x,z) for x,z in [(.014,1.187),(.146,1.172),(.207,1.09),(.178,.984),(.112,.943),(.038,1.044)]],'white',.007)
            vest.patch([(s*x,z) for x,z in [(.174,.962),(.135,.922),(.115,.729),(.177,.708),(.196,.857)]],'white')
            vest.line([(s*.167,1.07),(s*.085,1.012),(s*.055,.97)],.013,'glow',.015)
        vest.line([(0,1.167),(0,.704)],.019,'ink')
    collar=Section(m,[(1.157,.13,.119,.012),(1.192,.143,.129,.012),(1.235,.123,.114,.014)],torso_w,
                   'ink' if key not in ('striker','shade','phantom') else ('white' if key=='striker' else 'cloth'))
    if key in ('shade','phantom'):
        collar=Section(m,[(1.13,.203,.152,.04),(1.174,.245,.18,.045),(1.226,.202,.165,.045),
                          (1.269,.163,.126,.04)],torso_w,'white' if key=='shade' else 'dark')
    jersey_number(vest,index,.091,.971 if not crop else 1.032,.012,False)
    jersey_number(vest,index,-.066,.95,.036,True)
    vest.line([(-.119,.918),(.091,.918),(.119,.939)],.012,'accent',.009,True)


def arms(m,key,s):
    heavy=key=='titan'
    robot=key=='phantom'
    base=1.105
    mult=1.21 if heavy else (.94 if key in ('shade','blaze','pulse') else 1.)
    w=arm_w(s)
    def sleeve(rows,style):
        xs=[(s*x,y,base+z) for x,ry,rz,y,z in rows]
        m.tube(xs,[ry*mult for _,ry,rz,y,z in rows],[rz*mult for _,ry,rz,y,z in rows],w,style,(0,1,0),12)
    sleeve([(.154,.071,.074,.006,-.002),(.25,.095,.092,.008,.001),(.321,.098,.091,.009,-.001),
            (.396,.083,.086,.011,-.006),(.451,.064,.067,.014,0),(.49,.071,.073,.009,.001),
            (.548,.083,.08,.006,0),(.67,.059,.055,0,0),(.744,.049,.048,0,0),(.792,.05,.043,0,0)],
           'dark' if robot else 'skin')
    if key not in ('pulse','blaze'):
        style='white' if key in ('striker','shade','volt','phantom') else 'cloth'
        sleeve([(.164,.077,.081,.013,.008),(.217,.109,.112,.01,.013),(.266,.116,.116,.009,.01),(.32,.107,.099,.009,0),(.339,.102,.093,.009,0)],style)
        sleeve([(.314,.108,.103,.009,0),(.338,.105,.099,.009,0),(.348,.10,.092,.009,0)],
               'accent' if heavy else 'cloth')
        if key in ('titan','striker','phantom'):
            sleeve([(.203,.098,.104,.012,.021),(.241,.12,.116,.012,.027),(.292,.12,.111,.012,.025),(.312,.111,.103,.012,.014)],
                   'accent' if heavy else 'white')
            sleeve([(.273,.122,.115,.012,.027),(.287,.121,.113,.012,.026)],'glow' if heavy else 'ice')
    else:
        sleeve([(.207,.086,.089,.009,.011),(.245,.102,.100,.009,.009),(.269,.105,.101,.009,.004),(.283,.102,.095,.009,0)],'cloth')
    if key in ('shade','blaze','pulse'):
        sleeve([(.378,.086,.089,.011,-.005),(.39,.085,.089,.011,-.005),(.41,.081,.083,.011,-.004)],
               'ice' if key=='blaze' else ('accent' if key=='shade' else 'rubber'))
    if key in ('volt','pulse','phantom','shade','striker'):
        sleeve([(.526,.082,.08,.006,0),(.554,.091,.089,.005,.002),(.62,.08,.073,.002,.003),
                (.687,.069,.061,0,.001),(.707,.062,.059,0,0)],'ice' if key in ('volt','pulse','phantom') else 'cloth')
        sleeve([(.536,.087,.085,.006,.003),(.55,.093,.092,.005,.002),(.563,.092,.09,.005,.002)],
               'white' if key in ('pulse','volt','phantom') else 'accent')
    sleeve([(.696,.063,.058,0,0),(.712,.071,.067,0,0),(.758,.067,.061,0,0),(.782,.058,.053,0,0)],'rubber')
    sleeve([(.725,.071,.068,0,0),(.749,.069,.065,0,0)],'accent')
    h='hand.l' if s>0 else 'hand.r'
    m.ell((s*.826,-.001,1.099),(.084,.073,.053),w,'rubber',12,6)
    for j in range(4):
        yy=-.046+j*.03
        ex=.939-.009*abs(j-1)-(.013 if j==3 else 0)
        chain=[(s*.842,yy,1.101),(s*.886,yy*1.08,1.099),(s*(ex-.009),yy*1.16,1.082),
               (s*ex,yy*1.17,1.064)]
        m.tube(chain,[.019,.02,.018,.012],[.025,.022,.018,.012],h,
               lambda i,j:'rubber' if i<1 or robot or key=='shade' else 'skin',(0,1,0),8)
    m.tube([(s*.80,-.038,1.094),(s*.812,-.078,1.072),(s*.838,-.092,1.047),(s*.861,-.089,1.048)],
           [.035,.029,.022,.015],[.028,.028,.021,.015],h,lambda i,j:'rubber' if i==0 or robot or key=='shade' else 'skin',(1,0,0))
    for j in range(3):
        m.ell((s*(.848+j*.003),-.034+j*.031,1.141),(.020,.009,.009),h,'steel',8,4)


def legs(m,key,s):
    cx=.171*s
    w=leg_w(s)
    fw=foot_w(s)
    def part(rows,sty,weight=w):
        return Section(m,[(z,rx,ry,cy,cx+s*dx) for z,rx,ry,cy,dx in rows],weight,sty,16,.79)
    short=key in ('striker','blaze')
    loose=key in ('titan','volt','pulse')
    part([(.116,.069,.065,.017,0),(.16,.075,.075,.014,0),(.197,.077,.08,.006,0),(.244,.089,.094,-.002,0),
          (.288,.087,.091,-.008,0),(.326,.092,.095,-.004,0),(.402,.109,.106,.003,-.002),(.493,.12,.117,.012,-.006),(.545,.105,.10,.012,-.014)],
         'skin' if short else 'dark')
    lower=part([(.126,.071,.072,.014,0),(.161,.077,.082,.014,0),(.225,.087,.094,.001,0),
                (.271,.091,.096,-.006,0),(.286,.088,.092,-.008,0)],
               'white' if key=='blaze' else 'cloth')
    if short:
        knee=.352 if key=='striker' else .406
        outer=part([(knee,.112,.112,.002,0),(knee+.015,.12,.12,.002,0),(.488,.137,.134,.008,-.006),(.555,.137,.135,.014,-.013),(.61,.119,.124,.014,-.017)],'dark')
        lower.line([(cx+s*.052,.264),(cx+s*.012,.236),(cx-s*.009,.178)],.021,'glow')
        if key=='blaze':
            part([(.252,.09,.095,-.004,0),(.271,.093,.097,-.006,0)],'accent')
    elif loose:
        outer=part([(.176,.079,.081,.008,0),(.198,.10,.093,.004,0),(.244,.115,.109,.002,0),
                    (.29,.121,.124,-.006,0),(.327,.109,.117,-.002,0),(.41,.13,.135,.006,0),
                    (.505,.144,.139,.009,-.004),(.565,.138,.137,.012,-.015)],'cloth' if key=='titan' else 'dark')
        if key=='volt':
            outer.patch([(cx+s*x,z) for x,z in [(.024,.468),(.113,.457),(.105,.391),(.042,.384),(.021,.403)]],'slate',.009)
            outer.line([(cx+s*.022,.449),(cx+s*.072,.434),(cx+s*.11,.444)],.014,'ice',.014)
        if key=='pulse':
            outer.patch([(cx-.069,.291),(cx-.06,.338),(cx+.038,.355),(cx+.075,.314),(cx+.036,.272)],'slate',.006)
    else:
        outer=part([(.156,.076,.079,.013,0),(.185,.083,.087,.009,0),(.261,.095,.099,-.005,0),
                    (.291,.096,.101,-.008,0),(.33,.096,.102,-.003,0),(.417,.114,.117,.004,0),
                    (.495,.129,.125,.012,-.003),(.556,.122,.117,.012,-.012)],'dark')
        if key=='phantom':
            outer.patch([(cx+s*x,z) for x,z in [(-.039,.335),(.054,.357),(.086,.311),(.062,.259),(.001,.237),(-.058,.285)]],'ice',.012)
            outer.patch([(cx+s*x,z) for x,z in [(.018,.445),(.09,.477),(.102,.421),(.067,.37),(.013,.384)]],'slate',.01)
    z1=outer.rows[0][0]
    outer.line([(cx+s*.08, min(.517,z1+.274)),(cx+s*.067,z1+.112),(cx+s*.006,z1+.07),(cx-s*.011,z1+.02)],
               .03 if loose else .022,'accent',.009)
    outer.line([(cx+s*.064,z1+.109),(cx+s*.008,z1+.071)],.011,'glow',.013)
    if key in ('titan','volt','striker','phantom'):
        lower.line([(cx+s*.056,.266),(cx+s*.019,.223),(cx+s*.011,.171)],.016,'accent')
    # Separate outsole, foxing, vamp, light rail and strapped tongue; all flex at the toe joint.
    runner=key in ('striker','blaze','pulse','volt')
    part([(.006,.111,.177,-.07,0),(.018,.124,.19,-.072,0),(.044,.124,.192,-.073,0),
          (.058,.119,.187,-.073,0)],'glow' if key in ('striker','volt') else 'accent',fw)
    for yy,ww in [(-.212,.052),(-.169,.078),(-.121,.091),(-.068,.095),(-.013,.09),(.042,.077),(.077,.048)]:
        lug=[(-ww,-.014),(0,-.021),(ww,-.014),(ww,.005),(0,.014),(-ww,.005)]
        rings=[[m.vert((cx+x*k,yy+y*k,z),fw) for x,y in lug] for z,k in [(0,.92),(.004,1),(.009,1)]]
        m.join(rings,'rubber' if yy<.04 else 'sole')
    sole=part([(.044,.122,.191,-.072,0),(.054,.126,.192,-.073,0),(.072,.124,.188,-.072,0),
               (.081,.115,.177,-.072,0)],'white' if runner or key=='titan' else 'sole',fw)
    shoe=part([(.069,.116,.181,-.072,0),(.085,.12,.183,-.074,0),(.110,.114,.177,-.071,0),
               (.134,.101,.145,-.057,0),(.16,.085,.109,-.029,0),(.192,.078,.079,.001,0)],
              'optic' if key=='phantom' else ('ice' if key=='blaze' else 'rubber'),fw)
    shoe.patch([(cx+u,z) for u,z in [(-.083,.095),(-.050,.12),(.055,.122),(.093,.094),(.073,.080),(-.068,.080)]],
               'white' if key in ('titan','striker','blaze','volt','pulse') else 'slate')
    for sig in (-1,1):
        shoe.line([(cx+sig*.099,.102),(cx+sig*.074,.118),(cx+sig*.048,.143),(cx+sig*.049,.164)],.019,'ice',.009)
    shoe.patch([(cx+u,z) for u,z in [(-.048,.13),(.049,.13),(.054,.165),(.037,.184),(-.035,.184),(-.054,.165)]],
               'ice' if runner else 'slate',.008)
    if key in ('shade','phantom'):
        shoe.patch([(cx-.055,.13),(cx-.031,.164),(cx+.012,.181),(cx+.049,.157),(cx+.02,.13)],
                   'optic' if key=='phantom' else 'dark',.013)
        shoe.line([(cx-.037,.145),(cx-.004,.151),(cx+.028,.172)],.012,'glow',.018)
        boot=part([(.157,.084,.093,-.012,0),(.177,.090,.086,.004,0),(.214,.086,.082,.009,0),
                   (.241,.085,.084,.003,0)],'optic' if key=='phantom' else 'rubber',w)
        boot.patch([(cx+s*u,z) for u,z in [(-.047,.195),(-.035,.231),(.06,.223),(.047,.177)]],
                   'violet' if key=='phantom' else 'slate',.007)
    else:
        for zz in (.145,.162):
            shoe.line([(cx-.041,zz+.002),(cx+.04,zz-.004)],.015 if key=='titan' else .009,
                      'accent' if key=='titan' else 'white',.017)
    shoe.line([(cx-.073,.121),(cx-.045,.137),(cx+.055,.137),(cx+.075,.126)],.016,
              'accent' if key not in ('shade','phantom') else 'violet',.011,True)
    shoe.line([(cx-.024,.178),(cx+.016,.178),(cx+.027,.184)],.008,'glow',.015)
    part([(.174,.083,.085,.003,0),(.183,.085,.084,.004,0),(.198,.079,.079,.006,0)],
         'white' if key in ('blaze','striker') else 'slate',w)


def discs(m,key):
    s=1 if key in ('pulse','shade') else -1
    n=V((s*.62,-.77,.13)).normalized()
    c=V((s*.232,-.069,.56))
    m.ell(c,(.077,.072,.10),'hips','metal',12)
    for i in range(2):
        p=c+n*(.016+i*.048)+V((s*i*.025,-.002,-.016*i))
        rad=.128 if key=='titan' else .119
        def hoop(pro,sty):
            band(m,p,n,[(rad*r,d) for r,d in pro],'hips',sty,32)
        hoop([(.82,-.020),(.97,-.017),(1,-.009),(1,.008),(.96,.017),(.83,.02),(.78,.013),(.78,-.016)],'rubber')
        hoop([(.972,-.012),(1.012,-.007),(1.012,.003),(.973,.009)],'accent')
        hoop([(.98,.009),(.982,.014),(.94,.022),(.829,.022),(.819,.016)],'glow')
        hoop([(.806,-.016),(.821,.016),(.74,.023),(.37,.017),(.30,.009),(.30,-.015)],'metal')
        hoop([(.692,.021),(.69,.024),(.66,.024),(.66,.02)],'ice')
        hoop([(.346,.013),(.345,.018),(.302,.021),(.268,.015),(.27,.01)],'glow')
        for j in range(3):
            a=TAU*(j/3+.04)
            band(m,p,n,[(rad*.765,.024),(rad*.763,.027),(rad*.727,.027),(rad*.727,.024)],'hips','white',6,a,a+.53)
    m.ell(c+V((s*.015,.005,.082)),(.045,.047,.046),'hips','steel',8,5)


def match_disc(m):
    p=(-.883,-.033,1.008)
    n=(0,-.415,.91)
    w='handslot.r'
    band(m,p,n,[(.003,-.012),(.136,-.012),(.155,-.007),(.157,.008),(.149,.015),
                (.117,.023),(.083,.017),(.054,.013),(.003,.013)],w,'metal',40)
    band(m,p,n,[(.143,-.011),(.156,-.009),(.162,-.003),(.16,.009),(.151,.015),(.143,.013)],w,'glow',40)
    band(m,p,n,[(.118,.021),(.118,.024),(.106,.025),(.102,.02)],w,'glow',40)
    band(m,p,n,[(.043,.013),(.044,.015),(.038,.019),(.008,.019),(.007,.013)],w,'optic',24)
    band(m,p,n,[(.117,-.011),(.118,-.015),(.109,-.017),(.105,-.013)],w,'glow',40)
    band(m,p,n,[(.057,-.011),(.057,-.014),(.045,-.017),(.012,-.018),(.012,-.011)],w,'optic',32)
    for j in range(3):
        a=j*TAU/3+.21
        band(m,p,n,[(.089,.018),(.089,.021),(.083,.021),(.082,.017)],w,'ice',7,a,a+.6)


def build(m,key):
    core(m,key)
    for s in (-1,1):
        arms(m,key,s)
        legs(m,key,s)
    start=len(m.v)
    discs(m,key)
    assert all(w=={'hips':1} for w in m.w[start:])
    if key=='striker':
        start=len(m.v)
        match_disc(m)
        assert all(w=={'handslot.r':1} for w in m.w[start:])
