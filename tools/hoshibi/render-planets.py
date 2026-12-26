"""Render the four planet thumbnails from the simulator's own equirectangular maps.

Run python3 tools/hoshibi/render-planets.py with NumPy, SciPy and Pillow.
Coordinates are camera-relative, with +Y up and +Z toward the viewer.
"""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates


SITE = Path(__file__).resolve().parents[2] / "public" / "hoshibi"
OUT = SITE / "boarding"


def clamp(a):
    return np.clip(a, 0, 1)


def mix(a, b, t):
    return a + (b-a)*t


def color(value):
    return np.array(value, dtype=np.float32)


def texture(asset, u, v):
    with Image.open(SITE / "assets" / asset) as image:
        tex = np.asarray(image)
    coords = (v * (tex.shape[0]-1), u * tex.shape[1])
    def sample(data):
        return map_coordinates(data, coords, order=1, mode="grid-wrap",
                               output=np.float32) / 255
    if tex.ndim == 2:
        return sample(tex)
    return np.stack([sample(channel) for channel in tex.transpose(2, 0, 1)], axis=-1)


def relief(height, strength):
    # Project the height-map slope onto the direction of the sun.
    dy, dx = np.gradient(gaussian_filter(height, 1.25))
    return np.clip((.8*dx + .6*dy) * strength, -.55, .55)


def rings(x, y, z, sun, tilt, lat, surface):
    # Intersect the line of sight with Saturn's equatorial plane.
    lx, ly, lz = sun
    nx, ny, nz = -np.sin(tilt)*np.cos(lat), np.cos(tilt)*np.cos(lat), np.sin(lat)
    rz = -(nx*x + ny*y) / nz
    rr = np.sqrt(x*x + y*y + rz*rz)
    # Approximate optical depth from C to A ring, including the Cassini division.
    profile = [
        (1.22, 0), (1.24, .26), (1.48, .37), (1.50, .68), (1.61, .82),
        (1.77, .89), (1.85, .86), (1.91, .94), (1.945, .97),
        (1.95, .08), (2.019, .13), (2.03, .76), (2.15, .62),
        (2.18, .75), (2.205, .73), (2.21, .26), (2.219, .61), (2.27, .63),
        (2.275, 0), (2.32, 0), (2.327, .30), (2.335, 0)
    ]
    def opacity(r):
        return np.interp(r, *zip(*profile)).astype(np.float32)
    # Ring shadows on the planet and planet shadow on the rings.
    t = -(nx*x + ny*y + nz*z) / (nx*lx + ny*ly + nz*lz)
    shadow = opacity(np.sqrt((x+t*lx)**2 + (y+t*ly)**2 + (z+t*lz)**2)) * (t > 0)
    surface *= 1-.62*shadow[..., None]
    miss = rr*rr - np.minimum(0, x*lx+y*ly+rz*lz)**2
    lit = clamp((miss-1)*25+.5)
    bands = .96 + .053*np.cos(58*rr) + .07*np.sin(136*rr) + .14*np.sin(340*rr)
    density = opacity(rr)
    light = (.21+.79*lit)*bands*(.62+.36*density)
    ring_color = light[..., None]*color((242, 215, 170))
    return ring_color, density*((rz > z) | (z == 0))


def render(name, tilt, latitude, longitude, quality):
    width, height, diameter = (672, 384, 276) if name == 'saturn' else (512, 512, 454)
    tilt, lat, lon = np.radians(color((tilt, latitude, longitude)))
    y, x = np.mgrid[:height*2, :width*2].astype(np.float32)
    x = (x - width + .5) / diameter
    y = (height - y - .5) / diameter
    r = np.hypot(x, y)
    z = np.sqrt(clamp(1 - r*r))
    sun = color((-.78, .60, .20))
    sun /= np.linalg.norm(sun)
    incident = x*sun[0] + y*sun[1] + z*sun[2]
    # Inverse camera rotation to obtain tangent-space coordinates.
    a = np.cos(tilt)*x + np.sin(tilt)*y
    b = np.cos(tilt)*y - np.sin(tilt)*x
    v = .5 - np.arcsin(np.clip(np.cos(lat)*b + np.sin(lat)*z, -1, 1)) / np.pi
    u = (.5 + (np.arctan2(a, np.cos(lat)*z-np.sin(lat)*b) + lon) / (2*np.pi)) % 1
    sky = color((0, 0, 0))
    air = np.zeros_like(z)
    glow = clamp(incident+.03)**.6
    night = color((3, 7, 15))

    if name == 'earth':
        base = texture('earth/earth-blue-marble.jpg', u, v)
        land = texture('earth/earth-land.png', u, v)
        ocean = color((8, 66, 147)) + 90*base
        soil = base*color((205, 254, 192)) + color((6, 26, 41))
        ground = mix(ocean, soil, land[..., None])
        clouds = texture('earth/clouds-far-4096.jpg', u, v)
        clouds = clamp(1.10*clouds**.72)
        shadow = np.roll(clouds, (4, 5), axis=(0, 1))
        ground *= (1 - .34*shadow[..., None])
        albedo = mix(ground, color((252, 255, 255)), clouds[..., None])
        surface = night + albedo * (clamp(incident*1.25)**.55)[..., None]
        lights = texture('earth/earth-lights.png', u, v)
        lit = (1 - clamp(incident*7+.6)) * (1 - .77*clouds)
        lamps = (lights**.64 + 5*gaussian_filter(lights, 2.8)) * lit
        surface += lamps[..., None] * color((335, 180, 52))
        # Bright grazing angles and a thin blue atmosphere extending past the limb.
        sky = color((52, 146, 255))
        surface += sky * (glow*(.58*(1-z)**1.5 + 1.6*(1-z)**9))[..., None]
        air = glow*np.exp(-np.maximum(0, r-1)*91)

    elif name == 'moon':
        base = texture('moon/moon-albedo-4096.jpg', u, v)
        heightmap = texture('moon/moon-height-1024.png', u, v)
        slope = relief(heightmap, 15) + relief(base.mean(axis=2), 5)
        albedo = clamp((base - .57)*1.56 + .57)*color((283, 280, 283))
        # Lunar dust scatters light back toward the observer.
        light = clamp(incident + slope*z)
        surface = night + albedo * (.14+.91*light**.60)[..., None] * clamp(incident*5+.75)[..., None]

    elif name == 'mars':
        base = texture('planets/mars-color.jpg', u, v)
        slope = relief(texture('planets/mars-height.png', u, v), 11)
        sand = base[..., 0]*.6 + base[..., 1]*.4
        albedo = mix(color((85, 39, 30)), color((253, 143, 83)),
                     clamp((sand-.40)*2.54)[..., None])
        albedo = mix(albedo, color((251, 225, 194)), clamp((base[..., 2]-.60)*3)[..., None])
        surface = night + albedo * (clamp(incident + slope*z + .065)**.57)[..., None]
        sky = color((255, 157, 92))
        surface += sky*(glow*(.15*(1-z)**2 + .75*(1-z)**6))[..., None]
        air = .63*glow*np.exp(-np.maximum(0, r-1)*170)

    elif name == 'saturn':
        base = texture('planets/saturn-color.jpg', u, v)
        bands = clamp((base[..., 1]-.75)*6.85 + .17)
        albedo = mix(color((148, 95, 51)), color((268, 233, 172)), bands[..., None])
        surface = night + albedo * (.1+.95*clamp(incident+.07)**.64)[..., None]

    alpha = np.where(r <= 1, 1, air)
    rgb = np.where((r <= 1)[..., None], surface, sky)
    if name == 'saturn':
        ring, opacity = rings(x, y, z, sun, tilt, lat, rgb)
        rgb = mix(rgb, ring, opacity[..., None])
        rgb[z == 0] = ring[z == 0]
        alpha = np.maximum(alpha, opacity)

    rgba = np.concatenate((rgb, (alpha*255)[..., None]), axis=2)
    result = Image.fromarray(rgba.clip(0, 255).astype(np.uint8))
    result = result.resize((width, height), Image.Resampling.LANCZOS)
    target = OUT / f'{name}.webp'
    # Five bits keep the rims smooth but cost less to store losslessly.
    alpha = result.getchannel("A").point(lambda x: round(x * 31 / 255) * 255 / 31)
    result.putalpha(alpha)
    result.save(target, quality=quality, method=6)
    print(name, target.stat().st_size)


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    render('earth', -17, 25, 117, 72)
    render('moon', 22, -8, 0, 74)
    render('mars', -22, 2, -49, 78)
    render('saturn', 22, 14, 30, 77)
