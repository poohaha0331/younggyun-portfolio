"""Park animals: pigeon (body + two wings), cat, rabbit, scattered bird seed.

Usage: python3 build_animals.py <out.glb>
Every model faces +x, feet on y = 0. Wings pivot at the shoulder and stick out sideways (flight pose);
ParkAnimals.js folds / flaps them by rotating around x.
"""
import math, sys
import numpy as np
from props import Mesh
from build_bike import GLB, ellipsoid
import people


# Plush-style animals (big round heads, glossy eyes, blush), coloured per vertex - scaled in ParkAnimals.js
from people import CMesh, ellipsoid as ell, surface, limb, glossy_eye


def pigeon_body():
    m = CMesh(); body, light, band, bar = '#8d8e98', '#a6a7b0', '#3f9a6a', '#4b4d57'
    ell(m, (-0.03, 0.19, 0), (0.18, 0.16, 0.15), body)
    ell(m, (0.04, 0.15, 0), (0.12, 0.11, 0.12), light)
    ell(m, (-0.22, 0.22, 0), (0.09, 0.03, 0.08), bar, seg=8, rings=4, rz=0.3)          # tail
    F = np.array([0.1, 0.4, 0]); FR = (0.14, 0.14, 0.14)
    ell(m, F, FR, body)
    m.torus(F + [-0.01, -0.11, 0], 0.12, 0.035, band, normal_axis=1, seg=16, tube=5)     # green neck band
    for s in (-1, 1):
        e = surface(F, FR, 0.02, s * 0.07, -0.02)
        ell(m, e, (0.03, 0.045, 0.045), '#fbf7ef', seg=10, rings=5)
        glossy_eye(m, e + [0.02, 0, 0], 0.028)
        m.cyl((0.0, 0.07, s * 0.05), (0.01, 0.0, s * 0.05), 0.015, '#e8909a', seg=5)
        for dz in (-0.03, 0, 0.03):
            m.cyl((0.01, 0.006, s * 0.05), (0.06, 0.006, s * 0.05 + dz), 0.01, '#e8909a', seg=4)
    bk = surface(F, FR, -0.02, 0, -0.01)
    m.cyl(bk, bk + [0.07, -0.015, 0], 0.03, '#e48a3a', r1=0.006, seg=7)
    ell(m, bk + [0.0, 0.02, 0], (0.02, 0.014, 0.025), '#f4f0e8', seg=6, rings=3)
    return m


def pigeon_wing(side):
    m = CMesh(); s = side
    ell(m, (-0.04, 0, s * 0.12), (0.1, 0.02, 0.14), '#8d8e98', seg=10, rings=4)
    for k, x in enumerate((-0.02, -0.08)):
        m.box((x, 0.012, s * 0.12), (0.025, 0.012, 0.18), '#4b4d57')
    ell(m, (-0.07, -0.002, s * 0.24), (0.06, 0.014, 0.06), '#5a5c66', seg=8, rings=3)
    return m


def cat():
    m = CMesh(); fur, stripe, white, pink = '#e59b4f', '#a95f2d', '#fbf4ea', '#f3a3a6'
    ell(m, (-0.05, 0.25, 0), (0.25, 0.16, 0.16), fur)
    ell(m, (0.1, 0.22, 0), (0.12, 0.13, 0.13), white)
    for x in (-0.2, -0.1, 0.0):
        for s in (-1, 1):
            m.box((x, 0.32, s * 0.15), (0.035, 0.14, 0.02), stripe, rx=s * 0.5)
    for x in (0.1, -0.18):                                                              # stubby legs with white socks
        for s in (-1, 1):
            limb(m, (x, 0.2, s * 0.09), (x, 0.06, s * 0.09), 0.06, 0.058, fur)
            ell(m, (x + 0.02, 0.035, s * 0.09), (0.07, 0.04, 0.06), white, seg=8, rings=4)
    F = np.array([0.18, 0.5, 0]); FR = (0.21, 0.2, 0.24)
    ell(m, F, FR, fur, seg=16, rings=9)
    ell(m, surface(F, FR, -0.07, 0, -0.08), (0.09, 0.08, 0.14), white, seg=10, rings=5)      # white muzzle
    for dz in (-0.06, 0.0, 0.06):
        m.box(surface(F, FR, 0.15, dz, -0.02), (0.03, 0.08, 0.02), stripe, rz=-0.6)
    for s in (-1, 1):
        m.box(surface(F, FR, 0.05, s * 0.2, -0.03), (0.02, 0.025, 0.07), stripe, ry=s * 0.6)
        glossy_eye(m, surface(F, FR, 0.0, s * 0.1, -0.02), 0.038)
        m.cyl(F + [-0.02, 0.13, s * 0.12], F + [0.0, 0.29, s * 0.15], 0.08, fur, r1=0.01, seg=6)
        m.cyl(F + [0.0, 0.14, s * 0.12], F + [0.012, 0.25, s * 0.14], 0.045, pink, r1=0.008, seg=6)
        for k in (-1, 1):
            a0 = surface(F, FR, -0.06 + k * 0.012, s * 0.11, -0.03)
            m.cyl(a0, a0 + [0.02, k * 0.02, s * 0.14], 0.004, '#4a3a30', seg=3)
        m.box(surface(F, FR, -0.1, s * 0.025, -0.005), (0.015, 0.015, 0.045), '#4a3a30', ry=s * 0.6)
    ell(m, surface(F, FR, -0.055, 0, -0.005), (0.02, 0.018, 0.025), '#f08a9a', seg=6, rings=3)
    pts = [np.array([-0.28, 0.3, 0]), np.array([-0.38, 0.4, 0]), np.array([-0.4, 0.54, 0]), np.array([-0.34, 0.64, 0]), np.array([-0.26, 0.64, 0])]
    for k, (a, b) in enumerate(zip(pts[:-1], pts[1:])):
        limb(m, a, b, 0.05, 0.05, fur if k % 2 == 0 else stripe)
    return m


def rabbit():
    m = CMesh(); fur, belly, pink = '#dedad4', '#f4f1ec', '#f4a7b3'
    ell(m, (-0.02, 0.18, 0), (0.17, 0.19, 0.17), fur)                                   # upright pear body
    ell(m, (0.06, 0.18, 0), (0.1, 0.13, 0.12), belly)
    ell(m, (-0.18, 0.12, 0), (0.06, 0.06, 0.06), belly, seg=8, rings=4)                 # tail
    for s in (-1, 1):
        ell(m, (0.08, 0.03, s * 0.09), (0.09, 0.035, 0.05), fur, seg=8, rings=4)        # feet
        ell(m, (0.12, 0.22, s * 0.05), (0.05, 0.06, 0.04), fur, seg=8, rings=4, rz=-0.4)   # front paws at the chest
    F = np.array([0.04, 0.45, 0]); FR = (0.16, 0.15, 0.17)
    ell(m, F, FR, fur, seg=16, rings=9)
    for s in (-1, 1):
        ell(m, F + [-0.03, 0.22, s * 0.065], (0.045, 0.15, 0.055), fur, seg=10, rings=6, rz=0.1)
        ell(m, F + [-0.005, 0.22, s * 0.07], (0.02, 0.11, 0.032), pink, seg=8, rings=5, rz=0.1)
        glossy_eye(m, surface(F, FR, 0.0, s * 0.085, -0.015), 0.03)
        ell(m, surface(F, FR, -0.06, s * 0.12, -0.015), (0.015, 0.022, 0.035), '#f7a8b0', seg=6, rings=3)
    ell(m, surface(F, FR, -0.04, 0, -0.005), (0.015, 0.014, 0.02), '#f08a9a', seg=6, rings=3)
    return m


def squirrel():
    m = CMesh(); fur, light, tail, stripe = '#8b5532', '#ecc79f', '#db8531', '#a95a25'
    ell(m, (0, 0.17, 0), (0.13, 0.16, 0.13), fur)
    ell(m, (0.06, 0.16, 0), (0.08, 0.11, 0.1), light)
    for s in (-1, 1):
        ell(m, (0.07, 0.03, s * 0.07), (0.08, 0.035, 0.045), fur, seg=8, rings=4)
        ell(m, (0.12, 0.2, s * 0.045), (0.04, 0.045, 0.035), fur, seg=8, rings=4)       # paws around the acorn
    ell(m, (0.15, 0.19, 0), (0.04, 0.048, 0.042), '#a6743f', seg=8, rings=5)            # acorn
    ell(m, (0.15, 0.225, 0), (0.046, 0.022, 0.046), '#6b4426', seg=8, rings=3)
    F = np.array([0.06, 0.4, 0]); FR = (0.14, 0.13, 0.15)
    ell(m, F, FR, fur, seg=16, rings=9)
    ell(m, surface(F, FR, -0.04, 0, -0.06), (0.07, 0.07, 0.12), light, seg=10, rings=5)
    for s in (-1, 1):
        m.cyl(F + [-0.02, 0.1, s * 0.08], F + [-0.02, 0.2, s * 0.09], 0.05, fur, r1=0.008, seg=6)
        m.cyl(F + [-0.005, 0.11, s * 0.08], F + [-0.005, 0.18, s * 0.088], 0.025, light, r1=0.005, seg=5)
        glossy_eye(m, surface(F, FR, 0.01, s * 0.075, -0.015), 0.03)
        ell(m, surface(F, FR, -0.05, s * 0.11, -0.015), (0.015, 0.022, 0.035), '#f2a19a', seg=6, rings=3)
    ell(m, surface(F, FR, -0.03, 0, -0.005), (0.016, 0.013, 0.018), '#4a2a1a', seg=6, rings=3)
    m.box(surface(F, FR, -0.075, 0, -0.012), (0.01, 0.03, 0.035), '#ffffff')              # buck teeth
    pts = [((-0.15, 0.14, 0), 0.08), ((-0.25, 0.24, 0), 0.11), ((-0.28, 0.38, 0), 0.13), ((-0.24, 0.52, 0), 0.13),
           ((-0.14, 0.6, 0), 0.11), ((-0.06, 0.6, 0), 0.08)]
    for k, (c, r) in enumerate(pts):                                                       # big striped tail
        ell(m, c, (r, r, r * 0.75), tail if k % 2 == 0 else stripe)
    return m


def seeds():
    m = Mesh(); rng = np.random.default_rng(3)
    for _ in range(70):
        r = 1.6 * math.sqrt(rng.uniform()); a = rng.uniform(0, 2 * math.pi)
        m.box((r * math.cos(a), 0.012, r * math.sin(a)), (0.05, 0.025, 0.035), 'cream' if rng.uniform() < 0.6 else 'yellow', ry=rng.uniform(0, math.pi))
    return m


def build(path):
    g = GLB()
    for name, mesh in (('pigeonBody', pigeon_body()), ('pigeonWingRight', pigeon_wing(1)), ('pigeonWingLeft', pigeon_wing(-1)),
                       ('cat', cat()), ('rabbit', rabbit()), ('squirrel', squirrel()), ('seeds', seeds())):
        g.node(name, g.mesh(name, mesh, 'vertexColors' if isinstance(mesh, CMesh) else 'palette'), root=True)
    # park people: two walkers (body + one leg + one arm each, mirrored in JS), two people sitting on benches
    walkers = {'walkerA': dict(top='#2f5a3c', pants='#4a6fa5', hair='#c8562a', style='ponytail', bag='#8a5a35', shoes='#7a4a2a', boot=True),
               'walkerB': dict(top='#cdb48a', pants='#4a4a52', hair='#b9b4ae', style='grey', cap='#33415e', shoes='#3a3530', boot=False)}
    for name, o in walkers.items():
        g.node(name + 'Body', g.mesh(name + 'Body', people.walker_body(o['top'], o['pants'], o['hair'], o['style'], cap=o.get('cap'), bag=o.get('bag')), 'vertexColors'), root=True)
        g.node(name + 'Leg', g.mesh(name + 'Leg', people.walker_leg(o['pants'], o['shoes'], boot=o['boot']), 'vertexColors'), root=True)
        g.node(name + 'Arm', g.mesh(name + 'Arm', people.walker_arm(o['top']), 'vertexColors'), root=True)
    g.node('sitterA', g.mesh('sitterA', people.sitter('#e8c25a', '#7b8452', '#1d1d22', 'bob', '#2c3038', '#2c3038', holding='book', glasses='#2a2a2e', stripes='#f6e7b0'), 'vertexColors'), root=True)
    g.node('sitterB', g.mesh('sitterB', people.sitter('#b9a3dc', '#53565e', '#e6c46a', 'wavy', '#c8343a', holding='phone', headband='#5a6fc4'), 'vertexColors'), root=True)
    g.save(path)


if __name__ == '__main__':
    build(sys.argv[1])
    print('ok')
