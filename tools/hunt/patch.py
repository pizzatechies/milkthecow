# Temporary: takes one change out of 1.6.2, and marks how far start-up gets.
import sys
def edit(f, a, b):
    s = open(f).read(); assert s.count(a) == 1, (f, a, s.count(a)); open(f, 'w').write(s.replace(a, b))
M, K, L = 'src/main.js', 'src/kit.js', 'src/look.js'
V = {
  'asis': [], 'fivelooks': [(K, "    shadow = texture(shadowMap, shadowCoord.xyz);", "    ${long}")],
  'longlight': [(K, "  #if defined(PLAIN) && !defined(USE_ENVMAP)", "  #if 0 && defined(PLAIN) && !defined(USE_ENVMAP)")],
  'nowarm': [(M, "function warm() {", "function warm() { return;")],
  'tamewarm': [(M, "if (!o.visible) { hidden", "if (false) { hidden"), (M, "if (o.frustumCulled) { loose", "if (false) { loose")],
  'nocost': [(M, "function cost() {", "function cost() { return 0.02;")],
  'sky256': [(L, "size: 32,", "size: 256,")],
  'checkshaders': [(M, "= !!window.__manual;", "= true;")],
  'noglue': [(K, "export function glue(root, loose = []) {", "export function glue(root, loose = []) { return root;")],
}
V['oldshader'] = V['fivelooks'] + V['longlight']
ONE = "    shadow = texture(shadowMap, shadowCoord.xyz);"
V['lod'] = [(K, ONE, "    shadow = textureLod(shadowMap, shadowCoord.xyz, 0.);")]
V['twolooks'] = [(K, ONE, "    vec2 aside = .6 / shadowMapSize;\n    shadow = .5 * (texture(shadowMap, vec3(shadowCoord.xy - aside, shadowCoord.z)) + texture(shadowMap, vec3(shadowCoord.xy + aside, shadowCoord.z)));")]
V['neither'] = V['oldshader'] + V['nocost']
MARK = "  if ((window.__n = (window.__n || 0) + 1) < 6 || __n % 10 === 0) console.log('MARK picture ' + __n + ' ' + renderer.domElement.width);"
if sys.argv[1] == 'v161':
    edit(M, "  update(Math.min(real, 1 / 20));\n  draw();", "  update(Math.min(real, 1 / 20));\n  draw();\n" + MARK)
    sys.exit()
for e in V[sys.argv[1]]: edit(*e)
edit(M, "  frame = 0;\n  draw();\n  for (const o of hidden)", "  frame = 0;\n  console.log('MARK warm: everything');\n  draw();\n  console.log('MARK warm: drawn');\n  for (const o of hidden)")
edit(M, "  setLevel(save.look ?? 0);\n  warm();\n  let took = cost();", "  console.log('MARK fit');\n  setLevel(save.look ?? 0);\n  console.log('MARK level set');\n  warm();\n  console.log('MARK warm');\n  let took = cost();\n  console.log('MARK cost ' + took);")
edit(M, "  draw();\n  keepUp(real);", "  draw();\n  if ((window.__n = (window.__n || 0) + 1) < 6 || __n % 10 === 0) console.log('MARK picture ' + __n + ' ' + renderer.domElement.width);\n  keepUp(real);")
