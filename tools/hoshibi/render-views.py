#!/usr/bin/env python3
"""Offline backgrounds for HOSHIBI Lite. Run with Python, numpy, scipy and Pillow.

    python tools/hoshibi/render-views.py             # render all five
    python tools/hoshibi/render-views.py sunrise     # render just one

All lengths on orbital views are in km. Photography is stylized rather than
an ephemeris. Land, cloud and city distributions use the same Earth textures
as the interactive simulator. Keep its dataset credits with these renders.
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates

BASE = Path(__file__).resolve().parents[2] / 'public' / 'hoshibi'
W, H = 1920, 1080
y, x = np.indices((H, W), dtype='f')
u, v = x / W, y / H
rng = None


def sat(a):
    return np.clip(a, 0, 1)


def smooth(a, b, t):
    z = sat((t-a)/(b-a))
    return z*z*(3-2*z)


def tint(value, color):
    return np.asarray(value)[..., None] * np.array(color, dtype='f')


def noise(x, y, cell, height=None):
    # Tileable value noise, interpolated in perspective for sea & atmosphere
    t = rng.standard_normal((512, 512), dtype='f')
    return map_coordinates(t, (y / (height or cell), x / cell), order=1, mode='grid-wrap')


def fbm(x, y, base, layers=6, stretch=1, fall=.58):
    f = 0
    for i in range(layers):
        f += noise(x, y, base * stretch, base)*fall**i
        base *= .495
    return f


def texture(name, lon, lat):
    data = np.array(Image.open(BASE/'assets'/'earth'/name), dtype='f') / 255.
    h, w = data.shape[:2]
    return map_coordinates(data, ((90-lat)*h/180, (lon+180)*w/360), order=1, mode='grid-wrap')


def glow(x, y, w, h=None):
    return np.exp(-(x/w)**2 - (y/(h or w))**2)


def stars():
    a = np.zeros((H, W, 3), 'f')
    # A diffuse band behind the brighter nearby stars
    layer = fbm(x, y, 235, 6)
    arm = y - .43*H + x*.22 + 38*layer
    dust = np.exp(-(arm/170)**2) * (.7+.3*layer+.22*fbm(x, y, 56))
    a[:] = (1.5, 3, 7)
    a += tint(dust, [4, 6, 10])
    a += tint(layer, [1, 1.6, 2.1])
    for n, brightness, size in [(13000, 24, .34), (2400, 65, .51), (380, 142, .74), (45, 240, 1.)]:
        i = rng.integers(0, W, n)
        j = rng.integers(0, H, n)
        colors = rng.uniform(-1., 1., n)
        points = np.zeros_like(a)
        profile = (rng.random(n)*.85+.15) * brightness * (2*np.pi*size**2)
        points[j, i] = np.array([(1+colors*.25)*profile, profile, (1.1-colors*.32)*profile]).T
        a += gaussian_filter(points, (size, size, 0))
        if size >= .7:
            a += gaussian_filter(points, (3, 3, 0))*.65
    return a


def solar(dx, dy, radius, strength=1):
    d = np.hypot(dx, dy)
    disk = smooth(radius+1, radius-1, d)
    phi = np.arctan2(dy, dx)
    spikes = (abs(np.sin(6*phi))**55 + .36*abs(np.cos(9*phi+.9))**90)
    spikes *= np.exp(-d/(radius*3.9)) * 90
    return (tint(610*disk+spikes+450*np.exp(-d/radius*1.55), [1, .91, .68]) +
            tint(182*np.exp(-d/(radius*4.1)), [1, .56, .24]) +
            tint(63*np.exp(-d/(radius*12.)), [1, .36, .16]) +
            tint(94*glow(dx, dy, 405, 3.5)+25*glow(dx, dy, 680, 24), [1, .53, .23]))*strength


def perspective(alt, lat, lon, heading, roll, elevation):
    # Elliptical limb via tangent rays from the observer to a spherical Earth.
    R = 6371.
    D = R + alt
    angle = np.arccos(R/D)
    a, b = (x-W*.5)/1240, (y-H*elevation)/1240
    sx, sy = a*np.cos(roll)-b*np.sin(roll), a*np.sin(roll)+b*np.cos(roll)
    dz = -np.sin(angle)-np.cos(angle)*sy
    dy = np.cos(angle)-np.sin(angle)*sy
    mag = np.sqrt(1+a*a+b*b)
    dz, dx, dy = dz/mag, sx/mag, dy/mag
    impact = D*np.sqrt(1-dz*dz)
    # Positive distances are in the sky. Negative ones lie below the limb.
    limb = (np.arcsin(dz)+angle)*1240*mag
    dist = -D*dz - np.sqrt(np.maximum(0, R**2-impact**2))
    yaw, colat = np.deg2rad([heading, lat])
    east = dist*(dx*np.cos(yaw)+dy*np.sin(yaw))
    north = dist*(-dx*np.sin(yaw)+dy*np.cos(yaw))
    up = D + dist*dz
    lat2 = np.rad2deg(np.arcsin(sat((north*np.cos(colat)+up*np.sin(colat))/R*.5+.5)*2-1))
    lon2 = lon+np.rad2deg(np.arctan2(east, up*np.cos(colat)-north*np.sin(colat)))
    return tuple(z.astype('f') for z in (limb, lat2, lon2, east, north))


def city(lon, lat, mask, X, Y, depth):
    lights = texture('earth-lights.png', lon, lat)
    suburbs = fbm(X, Y, 10, 5)
    # Light clusters, roads and point lights share density but have separate
    # point spread functions. Roads follow a gently distorted local grid.
    ex = X*.8+Y*.6 + suburbs*.3
    ey = Y*.8-X*.6 + suburbs*.28
    roads = np.maximum(np.abs(np.cos(ex*.63))**14, np.abs(np.sin(ey*.74))**18)
    level = (lights**.57)*mask*depth
    pool = level*(.72+.4*roads+.18*suburbs)
    grains = rng.random(x.shape, dtype='f')
    peaks = (grains > .993-.21*pool) * grains * (level**.45)
    hot = gaussian_filter(peaks,.57)
    warm = gaussian_filter(pool,2.8)
    return (tint(pool, [56, 32, 12]) + tint(warm, [44, 27, 13]) +
            tint(hot, [500, 360, 172]) + tint(hot**2, [80, 140, 380]) +
            tint(gaussian_filter(level,16), [24, 15, 8]))


def orbital(mode):
    dawn = mode == 'sunrise'
    entry = mode == 'entry'
    camera = dict(night=(410, 28.45, -121.4, 29, -.085, .449),
                  sunrise=(395, -18., -56., 87, .078, .457),
                  entry=(225, 31.1, 130.9, 55, .136, .416))
    z, lat, lon, X, Y = perspective(*camera[mode])
    sky = stars() * (.60 if dawn else 1)
    mask = texture('earth-land.png', lon, lat)
    topo = texture('earth-topology.png', lon, lat)
    # Fractal advection of the satellite cloud field. Fine-scale relief is
    # sampled geographically so near cloud banks have much more detail.
    warp = fbm(X, Y, 58, 5)
    a = X+warp*16
    b = Y+fbm(Y, X, 79, 4)*13
    rough = fbm(a,b,11,5)
    base = texture('clouds-far-4096.jpg', lon+warp*.14, lat+rough*.04)
    clouds = smooth(.09, .98, base*.73 + .13*warp + .18*rough + (.22 if dawn else .05))
    slopes = np.clip(clouds-np.roll(gaussian_filter(clouds, 2), 6, axis=0), -.4, .4)
    detail = clouds + slopes*.75
    fade = smooth(0, -320, z)
    plane = smooth(1.4,-1.4,z)
    if dawn:
        dx, dy = x-1068, y-478
        focus = np.exp(-(dx/392)**2)
        sea = (1-mask)*focus*np.exp(np.minimum(z,0)/236)*(.77+.24*rough)
        canvas = (tint(1-mask, [6, 21, 40]) + tint(mask,[14, 26, 37]) +
                  tint(topo,[16, 17, 19]) + tint(detail,[48, 59, 77]) +
                  tint(1-fade,[21, 41, 72]) + tint(sea, [182,100,48]) +
                  tint(detail*focus*np.exp(np.minimum(z,0)/270), [149,72,32]))
        sky += tint(np.exp(-np.abs(z)/67), [1, 10, 29])
        atmo = (tint(np.exp(-np.abs(z-23)/22), [8, 76, 173]) +
                tint(np.exp(-np.abs(z-10)/10), [42, 101, 158]) +
                tint(np.exp(-abs(z-4)/8), [246, 108, 56]) +
                tint(np.exp(-abs(z-4)/23)*focus, [156, 80, 37]) +
                tint(np.exp(-abs(z)/96)*focus, [96, 46, 15]))
        light = solar(dx, dy, 19)*(.25+.75*smooth(-10,5,z))[...,None]
    else:
        canvas = (tint(1-mask,[4, 13, 23]) + tint(mask,[11, 17, 29]) +
                  tint(topo,[12, 11, 14]) + tint(detail,[37, 48, 58]) +
                  tint(1-fade,[6, 13, 20]))
        canvas += city(lon, lat, mask, X, Y, .73+.76*fade)*(1-.51*clouds)[...,None]
        atmo = (tint(np.exp(-abs(z-6)/11), [8, 51, 98]) +
                tint(np.exp(-abs(z-9)/30), [3, 23, 39]) +
                tint(np.exp(-abs(z-42)/9), [12, 33, 27]) +
                tint(np.exp(-abs(z-41)/20), [11, 16, 14]) +
                tint(np.exp(-abs(z-3)/2.8), [74, 46, 17]))
        light = 0
    result = sky*(1-plane[...,None]) + canvas*plane[...,None] + atmo + light
    return reentry(result) if entry else result


def reentry(view):
    # Shock-layer emission seen through the side window. The glowing flow
    # wraps the upper and lower edges and thins towards the centre.
    stream = y - 110*u + 24*np.sin(u*4)
    eddy = fbm(x, stream, 97, 5, 3)
    fine = fbm(x, stream+eddy*21, 29, 6, 5)
    plasma = fbm(x, stream+eddy*29+fine*6, 12, 5, 16)
    heat = (.55-v)**2*3.0 + (u-.57)**2*1.25
    shock = heat + .14*eddy + .13*fine + .09*plasma
    falloff = smooth(.038, .49, heat)
    emission = smooth(-.1, .9, shock)*falloff
    view *= (1-.48*emission[...,None])
    view += tint(heat**1.5, [130, 25, 15])
    view += tint(emission,[166, 21, 7])
    view += tint((np.maximum(shock,0)**2.48)*falloff,[115, 97, 31])
    view += tint(falloff*np.abs(plasma)**3*.21, [84, 32, 14])
    # Motion-blurred incandescent particles and red light from the leading edge
    sparks = Image.new('L', (W, H))
    lines = ImageDraw.Draw(sparks)
    for _ in range(1400):
        i, j = rng.integers([W,H])
        if rng.random() > heat[j,i]+.023:
            continue
        length = int(min(320, rng.pareto(1.25)*30 + 7))
        angle = .064 + rng.normal(.0, .019) - .05*np.cos(i/W*4.)
        brightness = rng.integers(60, 255)
        for k in range(7):
            a = length*k/7
            b = length*(k+1)/7
            lines.line([(i+a,j+a*angle), (i+b, j+b*angle)], int(brightness*(1-k/7)**2))
    streaks = np.asarray(sparks, dtype='f')
    view += tint(gaussian_filter(streaks,.53), [2.6,1.5,.83])
    view += tint(gaussian_filter(streaks,3.), [2.6,.7,.13])
    return view


def gradient(height, keys):
    return np.stack([np.interp(height,[k[0] for k in keys], [k[i] for k in keys]) for i in [1,2,3]],axis=2).astype('f')


def coastal(mode):
    day = mode == 'launch'
    horizon = 568 if day else 544
    sx = 1115 if day else 743
    sy = 488 if day else 227
    dx, dy = x-sx, y-sy
    h = horizon-y
    altitude = np.maximum(1, h)
    if day:
        sky = gradient(h, [(0,243,106,50), (60,255,157,74), (133,227,125,86),
                           (205,163,102,98), (333,80,91,127), (568,15,38,76)])
        sky += tint(glow(dx,dy,342,112),[95,68,23])
    else:
        sky = gradient(h, [(0,52,64,93), (52,27,43,73), (164,7,20,44), (544,0,1,3)])
        sky += stars()*smooth(25,220,h)[...,None]*.84
        sky += tint(glow(dx,dy,423),[0,8,16])
    # Project cloud sheets toward the vanishing line, with thin cirrus above them.
    scale = (550/(altitude+63))**.79
    xx, yy = (x-W/2)*scale, scale*388
    upper = fbm(xx,yy,125,5,4)
    wisps = fbm(xx+upper*108,yy,45,6,3.3)
    mist = smooth(.27,1.84,upper+.34*wisps)*smooth(45,144,h)
    sky += tint(mist, [46,24,23] if day else [8,12,19])
    f = fbm(xx,yy,154,6,2.8)
    outline = fbm(xx,yy + f*46,44,5,2.2)
    bank = f*.8 + .41*outline + .32*wisps - .65*glow(dx,dy,295,119)
    body = smooth(.20,1.34,bank)*smooth(3,45,h)
    edge = np.maximum(0, body-np.roll(gaussian_filter(body,4), -11,axis=0))
    cloud = (tint(1, [54,50,74]) + tint(smooth(410,24,h), [68,14,6]) +
             tint(edge,[120,60,42]) if day else tint(1, [2,7,18]) + tint(edge,[5,12,21]))
    sky = sky*(1-body[...,None]*.79)+cloud*(body[...,None]*.79)
    if day:
        sky += solar(dx,dy,29,.63)*(1-.55*body[...,None])
    else:
        # Phase crescent with a dimly lit lunar night side
        moon = smooth(20,19,np.hypot(dx,dy))
        dark = smooth(22,21,np.hypot(dx-8,dy+6))
        sky += tint(moon*(1-.955*dark)*(1-body), [338,339,315])
        sky += tint(.78*glow(dx,dy,39)+glow(dx,dy,139),[11,15,24])
    # Wind-ruffled sea surface and broken specular path
    distance = np.maximum(1,-h)
    s = (488/(distance+42))**.82
    xx,yy = dx*s,s*501
    rough = fbm(xx,yy,28,5,2.65)
    ripple = fbm(xx+rough*29,yy+rough*9,11,4,3)
    sparkle = np.maximum(0,rough*.52+ripple*.66)
    shaft = np.exp(-(dx/(117+.15*distance))**2)
    glint = np.maximum(0,sparkle**2*1.83)*shaft
    if day:
        sea = gradient(distance,[(0,187,86,69),(148,92,62,78),(500,26,35,56)])
        sea += tint(ripple+rough, [10,8,6]) + tint(shaft,[62,37,6]) + tint(glint,[121,98,45])
    else:
        sea = gradient(distance,[(0,18,29,48),(170,4,13,27),(500,2,7,15)])
        sea += tint(rough+ripple,[1,2,3]) + tint(glint,[5,9,15])
    result = np.where((h>0)[...,None],sky,sea)
    # A chain of islands with decreasing aerial perspective
    X = x[0]
    for i in range(4):
        blob = (np.exp(-((X-264+i*60)/393)**2) + .74*np.exp(-((X-1645-i*95)/293)**2))
        curves = fbm(X, X*0, 147, 9, 1, .56)
        ridge = np.maximum(0, (blob*(121+curves*32)-6)) * (1.13-.14*i)
        if not day:
            ridge *= 1.34
        base = horizon + 5 + i*i*4.1
        silhouette = smooth(.75,-.75, base-ridge-y)*smooth(base+2,base-1,y)*smooth(0,5,ridge)
        col = np.array(([162-29*i,84-14*i,79-8*i] if day else [31-i*8,39-i*8,59-i*11]),'f')
        result = result*(1-silhouette[...,None])+tint(silhouette,col)
    return spaceport(result,day)


def spaceport(bg,day):
    # The spaceport stands on reclaimed ground at the foot of the hills.
    if day:
        shore = 630 + 138*smooth(773,1210,x) + 338*smooth(1110,1880,x) + 43*u
        ground = smooth(-1,2,y-shore+fbm(x,y,21,5)*6)
        turf = (tint(fbm(x,y,9,5,2.2),[5,4,5]) + tint(v,[21,20,29]) +
                tint(smooth(910,617,y),[35,18,13]))
    else:
        shore = 543. + 73*smooth(845,1524,x) + 176*smooth(1360,2180,x)
        ground = smooth(-1,2,y-shore+fbm(x,y,31,5)*6)
        turf = tint(1,[8,13,19])+tint(fbm(x,y,11,6,2.5),[3,3,3])
    bg = bg*(1-ground[...,None])+turf*ground[...,None]
    layer = Image.new('RGBA', (W,H))
    ink = ImageDraw.Draw(layer)
    lights = []

    def lamp(px,py,color='warm',size=1):
        lights.append((px,py,color,size))

    def segment(ax,ay,bx,by,c,w=1):
        ink.line((ax,ay,bx,by),fill=c,width=w)

    def rect(ax,ay,bx,by,c):
        ink.rectangle((ax,ay,bx,by), fill=c)

    def tower(cx,base,height,width,thick=1,antenna=30):
        # Steel lattice plus a slender lightning arrestor above the truss
        shadow, side = ('#251e2a','#563944') if day else ('#090f19','#1c2630')
        top = base-height
        n = int(height/(width*1.56))
        for j in range(n):
            a, b = base-height*j/n,base-height*(j+1)/n
            w, w2 = width*(1-.6*j/n), width*(1-.6*(j+1)/n)
            segment(cx-w,a,cx-w2,b,shadow,thick)
            segment(cx+w,a,cx+w2,b,shadow,thick)
            segment(cx-w,a,cx+w2,b,shadow)
            segment(cx+w,a,cx-w2,b,shadow)
            segment(cx-w,a,cx+w,a,shadow,thick)
            segment(cx+w+1,a,cx+w2+1,b,side)
            if j%4==2:
                lamp(cx+w2,b,'red',.54)
        segment(cx,top+19,cx,top-antenna,shadow,thick)
        rect(cx-width*.5,top-2,cx+width*.5,top+1,shadow)
        lamp(cx,top-antenna,'red',1.3)

    # A small distant settlement and scattered port lighting
    for j in range(570):
        i = rng.integers(W)
        line = (604 if day else 546) + (i/W)**2*32
        k = int(line+rng.normal(0,8))
        if 530<i<(W if day else 1570) or k<line-23:
            continue
        if day:
            k += int(i/W*14)
        width = rng.integers(2,10)
        if rng.random()<.3:
            rect(i,k-6,i+width,k,(75,49,57) if day else (19,24,40))
        if rng.random()<.85:
            lamp(i,k,rng.choice(['warm','warm','white']), rng.uniform(.25,.68))

    def hangars(start,end,base,scale):
        for _ in range(int((end-start)/14)):
            h = int(scale*rng.uniform(5,35))
            i = int(rng.uniform(start,end))
            j = int(base+rng.normal(0,scale*6))
            w = int(scale*rng.uniform(11,84))
            wall = rng.choice(['#2c232c','#372b36','#4d3136'] if day else ['#0c1020','#090d18','#1a2030'])
            side = '#62414a' if day else '#1d2939'
            rect(i,j-h,i+w,j,wall)
            rect(i+w*.88,j-h,i+w,j,side)
            segment(i-2,j-h,i+w+1,j-h,side,2)
            if rng.random()<.56:
                rect(i+4,j-h-4,i+8,j-h, wall)
            for k in range(i+4,i+w-2,7):
                if rng.random()<.38:
                    lamp(k,j-h+4,'warm',rng.uniform(.4,1.2)*scale)
    if day:
        hangars(0,830,650,.73)
        for px,py,ht,w in [(150,646,81,5),(244,654,142,7),(500,648,103,4),
                           (603,660,222,7),(848,660,211,7)]:
            tower(px,py,ht,w,2)
        # Communication cables and a multi-level service gantry
        for anchor in (500,741):
            for i in range(601,anchor,1 if anchor>601 else -1):
                slope = (i-601)/(anchor-601)
                j = 440 + 26*np.sin(np.pi*slope)+slope*(106 if anchor<601 else 18)
                segment(i,j,i+1,j,'#513342')
        tower(740,663,181,13,3,53)
        rect(726,502,755,662,'#28232b')
        rect(746,502,755,662,'#52333d')
        for j in range(502,650,14):
            w = rng.integers(19,28)
            rect(739-w,j,740+w,j+4,'#261e27')
            segment(739-w,j,729,j+11,'#282332',2)
            segment(752,j+12,740+w,j,'#2d2530',2)
            lamp(742+w,j,'warm',.85)
        for j in [493,544,568]:
            segment(740,j,795,j,'#231d26',5)
            segment(764,j,793,j-8,'#231d26',2)
            segment(790,j-8,796,j,'#231d26',2)
            lamp(796,j-1,'red',.9)
        for px in [310,470,795,819]:
            ink.ellipse((px-18,614,px+18,650),fill='#48343c',outline='#67444a')
            rect(px-18,631,px+18,649,'#342833')
            segment(px-18,641,px+17,641,'#71515a',2)
        hangars(12,824,686,1.08)
        for j in (705,714):
            segment(0,j,966,j+44,'#322931',8)
            segment(0,j-3,962,j+41,'#63434a',1)
            for i in range(0,954,16):
                if rng.random() < .65:
                    lamp(i,j+.045*i,'warm',rng.uniform(.42,.94))
        # Rollout track, service road and floodlights in the foreground
        for shift in (0,-285):
            track = [(int(813-925*t*t+shift), int(724+290*t)) for t in np.linspace(0,1,55)]
            ink.line(track, fill='#392f3a',width=19)
            ink.line(track, fill='#564748',width=3)
            for i,j in track[::2]:
                lamp(i+8,j,'warm',rng.uniform(.89,1.42))
        for i,j in [(775,830),(619,907),(355,974),(68,1045)]:
            segment(i,j,i,j-79,'#161723',5)
            segment(i-18,j-75,i+19,j-75,'#171622',5)
            for dist in [-17,-9,10,17]:
                lamp(i+dist,j-78,'warm',1.95)
        for h in range(2):
            segment(0,899+15*h,1260,1065+15*h,'#0c0e17',6)
        for i in range(0,1261,77):
            j = 899 + 166*i/1260
            segment(i,j,i,j+115,'#10121d',9)
            segment(i,j+4,i+73,j+82,'#11111b',5)
        for i,j in [(575,653),(862,650),(203,657),(132,676),(634,693),(764,688),(495,694)]:
            segment(i,j,i,j-45,'#302631',3)
            rect(i-5,j-46,i+6,j-42,'#342d34')
            lamp(i-4,j-45,'warm',1.83)
            lamp(i+4,j-45,'white',1.71)
        # Directional haze under the sun
        bg += tint(glow(x-1114,y-568,485,165),[21,10,3])
    else:
        hangars(70,672,596,.86)
        hangars(1240,1298,630,.54)
        tower(418,588,152,6,1)
        tower(1181,606,63,4,1)
        # Air traffic control with a ring of illuminated panoramic windows
        rect(589,512,611,603,'#101724')
        rect(601,512,611,603,'#19222c')
        ink.polygon([(589,528),(573,504),(627,504),(611,528)],fill='#0a111e')
        rect(568,499,630,503,'#10151e')
        rect(579,494,619,498,'#12191e')
        segment(599,493,599,458,'#0d141c',2)
        lamp(599,457,'red',1.32)
        for i in range(579,624,5):
            rect(i,505,i+3,512,'#627a8b')
            lamp(i,511,'warm',.63)
        runway(bg,ink,lamp)
    # Treat each emitter as a disc plus low scattering in coastal haze.
    colors = dict(warm=[1,.53,.18], white=[.84,.9,1.],
                  red=[1,.074,.019],blue=[.12,.54,1.],green=[.11,1,.63])
    draw = np.array(layer, dtype='f')
    a = gaussian_filter(draw[...,3], .36)/255
    if not day:
        wear = 1 + .10*noise(x,y,1.2,3.3) + .06*noise(x,y,7,22)
        draw[...,:3] *= wear[...,None]
    result = bg*(1-a[...,None])+draw[...,:3]*a[...,None]
    points = np.zeros_like(bg)
    for px,py,col,size in lights:
        px,py = int(px), int(py)
        if 0<=px<W and 0<=py<H:
            points[py,px] += np.asarray(colors[col])*(size**2*1390)
    for sigma,strength in [(.76,1),(2.6,.71),(9.,.57)]:
        result += gaussian_filter(points,(sigma,sigma,0))*strength
    if not day:
        pooled = gaussian_filter(points,(22., 2.8, 0))
        result += pooled * (.68 + .28*noise(x,y,4.,2.))[...,None]
        result += tint(glow(x-920,y-585,810,88), [7, 11, 16])
    return result


def runway(bg,ink,lamp):
    # Approach at night. Distances in this projection increase with the
    # reciprocal of the vertical offset from the vanishing point.
    def project(offset, depth):
        return (906+(offset+.38)*depth,544+depth)

    def ribbon(center, half, near, far, color):
        ink.polygon([project(center-half,near),project(center+half,near),
                     project(center+half,far),project(center-half,far)],fill=color)

    depth = y-544.
    pos = (x-906)/np.maximum(1.,depth)-.38
    tarmac = smooth(1.38,1.364,np.abs(pos))*smooth(43,46,depth)
    lines = noise(pos*220,depth,1.,164)
    wet = noise(pos*510,depth,6.,8)
    patches = fbm(pos*120,depth,41,5)
    reflect = np.exp(-pos**2*3)*(.55+.24*wet+.12*lines)
    runway_gloss = (tint(1-v, [33,41,65])+tint(1,[9,13,21]) +
                    tint(lines+wet+patches,[2.34,2.66,3.1])+
                    tint(reflect,[16,17,21]))
    bg *= (1-tarmac[...,None])
    bg += runway_gloss*tarmac[...,None]
    for side in [-1,1]:
        ribbon(1.21*side,.016,561,46,'#6a7988')
        for depth in np.geomspace(50,555,29):
            px,py = project(side*1.29,depth)
            lamp(px,py,'white' if depth>67 else 'warm',.92+depth*.0072)
        for depth in np.geomspace(49,580,24):
            px,py = project(side*1.84,depth)
            lamp(px,py,'blue',.94+depth*.007)
        for depth in [144,196,298]:
            for lane in range(2):
                ribbon(side*(.62+lane*.13),.039,depth,depth-depth**2*.00055,'#586070')
        for d in [374,436]:
            ribbon(side*.69,.102,d,d-57,'#7f8790')
        for depth in [110,114,118,122]:
            lamp(*project(side*2.06,depth),'red' if side>0 else 'white',1.34)
    for t in np.arange(.002,.023,.00145):
        depth = 1/t
        ribbon(0,.022,depth,1/(t+.00085),'#929fac')
        lamp(*project(0,depth),'white' if depth>69 else 'red', .77+depth*.0052)
    for k in np.linspace(-1.2,1.2,18):
        lamp(*project(k,44),'red',.88)
    for _ in range(9):
        side = rng.choice([-1,1])
        distance = rng.uniform(65,172)
        for t in np.linspace(1,3.8,32):
            lamp(*project(side*(t+1.2),distance), 'blue', rng.uniform(.34,.84))
    bg += tint(glow(x-906,y-574,427,59),[14,10,3])


def finish(rgb):
    # Keep small emitters sharp, then bloom only overexposed highlights.
    hot = np.maximum(rgb - 110, 0)
    rgb += gaussian_filter(hot, (2,2,0))*.45
    blurred = gaussian_filter(hot[::4,::4],(6,6,0))
    rgb += np.repeat(np.repeat(blurred,4,axis=0),4,axis=1)*.44
    rgb = np.minimum(rgb, 210) + 45*(1-np.exp(-np.maximum(0,rgb-210)/45))
    rgb *= (1-.35*((u-.5)**2 + (v-.5)**2))[...,None]
    grain = rng.standard_normal(x.shape,dtype='f')
    rgb += grain[...,None]*1.25
    return Image.fromarray(np.clip(rgb,0,255).astype('uint8'))


if __name__ == '__main__':
    tasks = ['sunrise','night','entry','launch','landing']
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('views', nargs='*')
    names = parser.parse_args().views or tasks
    for name in names:
        rng = np.random.default_rng(7291+tasks.index(name))
        view = orbital(name) if name in tasks[:3] else coastal(name)
        dest = BASE/'lite'/f'{name}.webp'
        dest.parent.mkdir(exist_ok=True)
        finish(view).save(dest, quality=72 if name == 'entry' else 87, method=6)
        print(f'{name}: {dest.stat().st_size:,} bytes', flush=True)
