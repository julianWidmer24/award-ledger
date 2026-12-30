#!/usr/bin/env python3
"""Turn the Firefly jars design (reference/Fireflies.dc.html, FirefliesPhone.dc.html) into
src/home/art.tsx: the forest, cabin, stumps, jars and level icons as React components.

    python3 docs/redesign/tools/gen_home_art.py

The design files are the source of truth for the artwork; rerun this after they change
instead of editing the long paths in art.tsx by hand.
"""
import os, re, sys
def element_at(src, i):
    """Return end index of the balanced element starting at src[i] ('<tag ...')."""
    tag = re.match(r'<([a-zA-Z]+)', src[i:]).group(1)
    depth = 0
    for m in re.finditer(r'<(/?)%s\b[^>]*?(/?)>' % tag, src[i:]):
        if m.group(2): 
            if depth == 0: return i + m.end()
            continue
        depth += -1 if m.group(1) else 1
        if depth == 0: return i + m.end()
def children(src):
    """Top-level child elements of the outer element in src."""
    open_end = src.index('>') + 1
    close = src.rindex('</')
    inner = src[open_end:close]
    out = []; i = 0
    while True:
        j = inner.find('<', i)
        if j < 0: break
        if inner.startswith('</', j): break
        e = element_at(inner, j); out.append(inner[j:e]); i = e
    return out

REF = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'reference')
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'src', 'home', 'art.tsx')

def scene_svg(name):
    src = open(os.path.join(REF, name)).read()
    start = src.index('<svg ref="{{ scene }}"')
    return src[start:element_at(src, start)]

web = children(scene_svg('Fireflies.dc.html'))
ph = children(scene_svg('FirefliesPhone.dc.html'))

CAMEL = lambda a: re.sub(r'-([a-z])', lambda m: m.group(1).upper(), a)
DROP_ATTR = {'ref', 'role', 'tabindex', 'onClick', 'onKeyDown', 'aria-label', 'class'}

def style_obj(css):
    parts = []
    for decl in css.split(';'):
        if ':' not in decl: continue
        k, v = [x.strip() for x in decl.split(':', 1)]
        if k in ('animation-delay', 'pointer-events', 'cursor'): continue
        m = re.fullmatch(r'\{\{\s*(\S+?)\s*\}\}', v)
        val = '__EXPR__' + m.group(1) if m else repr(v)
        parts.append(f"{CAMEL(k)}: {val}")
    return '{{ ' + ', '.join(parts) + ' }}' if parts else None

def attrs_jsx(attr_src):
    out = []
    for m in re.finditer(r'([a-zA-Z0-9:-]+)="([^"]*)"', attr_src):
        k, v = m.group(1), m.group(2)
        if k in DROP_ATTR or k.startswith('data-'): continue
        if k == 'style':
            so = style_obj(v)
            if so: out.append(f'style={so}')
            continue
        if k == 'id' or (k == 'clip-path' and 'url(#' in v) or (k == 'fill' and 'url(#' in v):
            pass
        out.append(f'{CAMEL(k) if k not in ("viewBox",) else k}="{v}"')
    return ' '.join(out)

def jsx(s):
    def tag(m):
        a = attrs_jsx(m.group(2))
        return '<' + m.group(1) + (' ' + a if a else '') + m.group(3) + '>'
    s = re.sub(r'<([a-zA-Z]+)((?:\s[^>]*?)?)(/?)>', tag, s)
    s = re.sub(r'<(circle|rect|path|ellipse|stop|polygon|line)([^>]*)></\1>', r'<\1\2 />', s)
    return s

def drop_courier(s):
    return re.sub(r'<g class="\{\{ \w+\.courier \}\}"[^>]*>(?:<circle[^>]*></circle>){3}</g>', '', s)

def exprs(s, area):
    s = s.replace("'__EXPR__%s.lift'" % area, 'lift').replace('__EXPR__%s.lift' % area, 'lift')
    for n in range(10):
        s = s.replace('__EXPR__%s.u%d' % (area, n), 'lit[%d]' % n)
    return s

def ids(s, prefix):
    for name in re.findall(r'id="([^"]+)"', s):
        s = s.replace(f'id="{name}"', f'id="{prefix}{name}"')
        s = s.replace(f'url(#{name})', f'url(#{prefix}{name})')
    return s

def inner(el):
    return el[el.index('>') + 1: el.rindex('</')]

out = ["""// Generated from docs/redesign/reference/Fireflies.dc.html and FirefliesPhone.dc.html
// (the "Firefly jars" artwork). Plain still pictures: motion comes in redesign phase 7.
// Made by docs/redesign/tools/gen_home_art.py: rerun it rather than editing these paths by hand.
/* eslint-disable */
import type { JSX } from 'react';
import type { AreaKey } from '../data';
"""]

def frag(name, els, prefix):
    body = jsx(ids(''.join(els), prefix))
    out.append(f"export const {name} = () => (\n  <>{body}</>\n);\n")

frag('WebForest', web[0:63], 'web-')
frag('WebLooseFireflies', web[63:82], 'web-')
frag('PhoneForest', ph[0:36], 'phone-')
frag('PhoneLooseFireflies', ph[36:46], 'phone-')

# Level icons lv0..lv5 from the defs block
defs = web[82]
lv = children(defs)
icons = []
for k, g in enumerate(lv):
    icons.append(f"  () => <>{jsx(inner(g))}</>,")
out.append("/** The six level icons, in LEVELS order, drawn around (0, 0) in a box about -46…60 tall. */\nexport const LEVEL_ICON_ART = [\n" + '\n'.join(icons) + "\n];\n")

# Stumps
stumps = {a: jsx(web[k]) for k, a in zip((84, 86, 88), ('vps', 'pd', 'pf'))}
out.append("/** The tree stump under each jar, positioned in the web scene. */\nexport const WEB_STUMPS: Record<AreaKey, () => JSX.Element> = {\n" + '\n'.join(f"  {a}: () => (<>{s}</>)," for a, s in stumps.items()) + "\n};\n")

# Jars: wrapper transform + body
jar_tf = {}
bodies = {}
for k, area, key in zip((85, 87, 89), ('vps', 'pd', 'pf'), ('service', 'personal', 'fitness')):
    el = drop_courier(web[k])
    jar_tf[area] = re.match(r'<g transform="([^"]+)"', el).group(1)
    body = inner(re.sub(r'^<g transform="[^"]+">', '<g>', el))  # strip outer
    body = inner(body.strip())                           # strip the role=button group
    body = ids(body, 'UIDX-')
    body = jsx(body)
    body = re.sub(r'id="UIDX-([\w-]+)"', lambda m: 'id={`${uid}-' + m.group(1) + '`}', body)
    body = re.sub(r'(\w+)="url\(#UIDX-([\w-]+)\)"', lambda m: m.group(1) + '={`url(#${uid}-' + m.group(2) + ')`}', body)
    body = exprs(body, key)
    body = re.sub(r'<rect x="-58" y="-104" width="116" height="180" fill="#000000" fillOpacity="0" />', '', body)
    bodies[area] = body
out.append("/** Where each jar sits in the web scene (SVG transform). */\nexport const WEB_JAR_AT: Record<AreaKey, string> = " + repr(jar_tf).replace("'", '"') + ";\n")
out.append("""export interface JarBodyProps {
  /** Unique per rendered jar, so clip paths never collide. */
  uid: string;
  /** CSS transform that sets the fill line: translateY((1 - pct) * 150px). */
  lift: string;
  /** Opacity of each of the ten fireflies, bottom first. */
  lit: number[];
}
""")
for area, body in bodies.items():
    out.append(f"const Jar_{area} = ({{ uid, lift, lit }}: JarBodyProps) => (\n  <>{body}</>\n);\n")
out.append("/** The jar for each area, drawn around (0, 0) in a box about -98…74 tall. */\nexport const JAR_ART: Record<AreaKey, (p: JarBodyProps) => JSX.Element> = { vps: Jar_vps, pd: Jar_pd, pf: Jar_pf };\n")

# Level button placement
web_lv = re.match(r'<g transform="([^"]+)"', web[83]).group(1)
ph_lv = re.match(r'<g transform="([^"]+)"', ph[47]).group(1)
out.append(f'/** Where the level icon floats above the cabin. */\nexport const WEB_LEVEL_AT = "{web_lv}";\nexport const PHONE_LEVEL_AT = "{ph_lv}";\n')
open(OUT, 'w').write('\n'.join(out))
print('wrote', os.path.normpath(OUT))
