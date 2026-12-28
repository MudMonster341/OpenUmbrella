// The cast: lead, suit and kid. Every part is buildX(THREE, opts) -> { group, set(pose), marks }; set() is pure.
// Units: lead head width = 1.0, Y up, faces +Z, feet at the origin, radians. Nothing is loaded from disk.
//
// eyes: [{ az, el, lid, shut, scale, tilt }, {...}]   az 0 = front, + towards +X, goes all the way round; el = radians up
//   suit only: helmet 'visor' (bare padded helmet, visor 0 closed .. 1 raised) or 'clear' (see-through); unset = as before
//   lid 0 full circle .. 1 half-moon (up to 1.4 heavier); shut 0..1 (a smiling arc: winks); squeeze 0..1 (a flat,
//   slightly downturned line; the lead gets it by itself at lid 1.64 and over); tilt = slope of the lid line. [0] is the eye at -X.
// lean = roll about the feet (+ towards +X), pitch = forward lean, yaw, squash (1 = rest)
// headTilt = head roll (number) or {x,y,z}; nod = head pitch (+ chin down)
// hands: [Vector3, Vector3] in the character's own space, [0] at -X. They are the wrists; arms bend and stretch to them.
// mitt: ['rest'|'flat'|'hold'|'grip'|'pat', ...]   hat: {on, tip}   dent 0..1   icing 0..1   awake 0..1 (suit)
// kid: eyes, pot: {tip}, squash, lean, yaw
// keep: azimuth of the camera as seen by the character (0 = from its front). When given, the eyes stop at the edge of the glass
//   as that camera sees it instead of going out of sight.   chest 0..1 = chest out.
// via: [Vector3|null, ...] a point each arm passes through.   avoid: [{x, y, z, r}, ...] balls the hoses bend round.
// inner (suit): 0..1 or {k, az, color}: light through the glass onto the bare inside of the head. Default: 1 - awake.
// hands, via: Vector3 or [x, y, z]. mitt: 'rest'|'open'|'cup'|'fist' (aliases 'flat'|'pat' = open, 'hold' = cup, 'grip' = fist)
// opts: { env } = an equirectangular or PMREM environment for reflections; a built-in soft studio is used otherwise.

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// ------------------------------------------------------------------ environment
export function makeCastEnv(THREE) {
  const W = 512, H = 256, d = new Float32Array(W * H * 4);
  const dir = (az, el) => [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
  // soft rounded windows: [azimuth, elevation, half width, half height, colour, gain]
  const cards = [[-0.75, 0.55, 0.20, 0.26, [1.0, 0.90, 0.76], 3.6], [1.25, 0.25, 0.09, 0.52, [0.52, 0.68, 1.0], 2.6],
    [2.7, 0.45, 0.5, 0.16, [0.45, 0.6, 1.0], 1.8], [-2.3, 0.2, 0.12, 0.4, [1.0, 0.82, 0.74], 1.4], [-1.15, 0.02, 0.07, 0.34, [1.0, 0.92, 0.82], 1.7]].map(([az, el, w, h, c, k]) => {
    const f = dir(az, el), r = [Math.cos(az), 0, -Math.sin(az)], u = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]];
    return { f, r, u, w, h, c, k }; });
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const phi = ((x + 0.5) / W - 0.5) * TAU, el = ((y + 0.5) / H - 0.5) * Math.PI;
    const v = [Math.cos(el) * Math.cos(phi), Math.sin(el), Math.cos(el) * Math.sin(phi)];   // three's equirect mapping
    const s = smooth(-0.4, 0.9, v[1]);
    const c = [lerp(0.045, 0.055, s), lerp(0.022, 0.075, s), lerp(0.045, 0.17, s)];
    for (const q of cards) { const z = dot(v, q.f); if (z <= 0.05) continue;
      const a = Math.abs(dot(v, q.r) / z) / q.w, b = Math.abs(dot(v, q.u) / z) / q.h, m = 1 - smooth(0.75, 1.25, Math.pow(a ** 4 + b ** 4, 0.25));
      for (let i = 0; i < 3; i++) c[i] += q.c[i] * q.k * m * (0.8 + 0.2 * clamp(dot(v, q.u) / q.h + 0.5, 0, 1)); }
    d.set([c[0], c[1], c[2], 1], (y * W + x) * 4);
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

// ------------------------------------------------------------------ materials
const NOISE = `
float cHash(vec3 p){ p = fract(p*0.3183099 + vec3(0.1,0.23,0.37)); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float cNoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(cHash(i),cHash(i+vec3(1,0,0)),f.x), mix(cHash(i+vec3(0,1,0)),cHash(i+vec3(1,1,0)),f.x), f.y),
             mix(mix(cHash(i+vec3(0,0,1)),cHash(i+vec3(1,0,1)),f.x), mix(cHash(i+vec3(0,1,1)),cHash(i+vec3(1,1,1)),f.x), f.y), f.z); }`;

function makeMats(THREE, env) {
  const col = (h) => new THREE.Color(h);
  const std = (h, rough, extra = {}) => new THREE.MeshPhysicalMaterial({ color: col(h), roughness: rough, envMap: env, envMapIntensity: 0.55, ...extra });
  // Enamel: soft mottling, and where the geometry says "edge" (attribute aEdge) the paint chips to dark primer.
  // scratches: [[x,y,z, x,y,z], ...] in the part's own space.
  const enamel = (h, { chips = 0, scratches = [], rough = 0.34 } = {}) => {
    const m = std(h, rough, { clearcoat: 0.55, clearcoatRoughness: 0.18, envMapIntensity: 0.45 });
    const A = Array.from({ length: 8 }, (_, i) => new THREE.Vector3(...(scratches[i]?.slice(0, 3) ?? [9, 9, 9])));
    const B = Array.from({ length: 8 }, (_, i) => new THREE.Vector3(...(scratches[i]?.slice(3, 6) ?? [9, 9, 9.01])));
    const uni = { uChips: { value: chips }, uA: { value: A }, uB: { value: B }, uDentC: { value: new THREE.Vector3(9, 9, 9) }, uDent: { value: 0 } };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uni);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aEdge; varying vec3 vObj; varying float vEdge;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position; vEdge = aEdge;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vObj; varying float vEdge; uniform float uChips, uDent; uniform vec3 uDentC; uniform vec3 uA[8], uB[8]; float cChip, cRim;${NOISE}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        { float dn = uDent*(1.0 - smoothstep(0.05, 0.16, distance(vObj, uDentC)));
          float cl = smoothstep(0.40, 0.66, cNoise(vObj*5.5 + 3.1));
          float boost = (vEdge*uChips*cl*0.30 + dn*0.20);
          #define CN(q) (cNoise((q)*19.0)*0.60 + cNoise((q)*47.0)*0.27 + cNoise((q)*120.0)*0.13)
          float e = CN(vObj) + boost, on_ = step(0.01, boost);
          cChip = smoothstep(0.845, 0.853, e)*on_; cRim = smoothstep(0.805, 0.815, e)*(1.0-cChip)*on_;
          float up = CN(vObj + vec3(0.0,0.006,0.0)) + boost, dnn = CN(vObj - vec3(0.0,0.006,0.0)) + boost;
          float shadowLip = cChip*(1.0 - smoothstep(0.845, 0.853, up)), litLip = cRim*smoothstep(0.845, 0.853, up);
          float sc = 0.0;
          for (int i = 0; i < 8; i++) { vec3 pa = vObj - uA[i], ba = uB[i] - uA[i]; float t = clamp(dot(pa,ba)/max(dot(ba,ba),1e-6), 0.0, 1.0);
            float w = 0.0030*sin(3.14159*clamp(t*0.92+0.04,0.0,1.0)); sc = max(sc, 1.0 - smoothstep(w*0.6, w*1.4 + 1e-4, length(pa - ba*t))); }
          diffuseColor.rgb *= 0.90 + 0.20*cNoise(vObj*5.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*1.3 + vec3(0.10,0.09,0.09), sc*0.85);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50,0.40,0.29), cRim);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.070,0.040,0.034), cChip);
          diffuseColor.rgb *= 1.0 - 0.65*shadowLip; diffuseColor.rgb += vec3(0.16,0.13,0.10)*litLip; }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor*(0.78 + 0.5*cNoise(vObj*8.0)) + cChip*0.3, 0.05, 1.0);`);
    };
    m.customProgramCacheKey = () => 'castEnamel';
    m.userData.uni = uni;
    return m;
  };
  return {
    enamel,
    pewter: std('#8C9299', 0.30, { metalness: 0.85, envMapIntensity: 1.0 }),
    pewterDark: std('#565B63', 0.38, { metalness: 0.8, envMapIntensity: 0.8 }),
    rubber: std('#34343C', 0.48, { clearcoat: 0.3, clearcoatRoughness: 0.35, envMapIntensity: 0.5 }),
    ink: std('#141216', 0.7, { envMapIntensity: 0.1 }),
    white: std('#EDE9DF', 0.4, { clearcoat: 0.4 }),
    icing: std('#F7EBD3', 0.34, { clearcoat: 0.7, clearcoatRoughness: 0.12, envMapIntensity: 0.7, emissive: col('#F7EBD3'), emissiveIntensity: 0.07 }),
    teal: std('#2E8C94', 0.34, { clearcoat: 0.5 }),
  };
}

// Dark glass with light inside it. Eyes are drawn in surface coordinates (arc length round the head, height), so they can
// slide all the way round without stretching, leaving the glass or passing through anything.
function glassMaterial(THREE, env, { colour, eyeColour, perimeter, square = 0, lift = 0.22, half = 0.5, midY = 0.3, depth = 0.04, inner = [0.2, 0.15], rim = 0, core = null, edgeColour = null }) {
  const c = new THREE.Color(colour);
  const m = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.07, clearcoat: 1, clearcoatRoughness: 0.025, envMap: env, envMapIntensity: 0.85, emissive: c.clone(), emissiveIntensity: lift });
  const uni = { uEye: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uShape: { value: [new THREE.Vector4(), new THREE.Vector4()] },
    uPer: { value: perimeter }, uEyeCol: { value: new THREE.Color(eyeColour) }, uCore: { value: new THREE.Color(core ?? eyeColour) }, uEdgeCol: { value: new THREE.Color(edgeColour ?? eyeColour) }, uBack: { value: 1 }, uSway: { value: 0 }, uTime: { value: 0 }, uBright: { value: 1 }, uSquare: { value: square }, uHalf: { value: half }, uMidY: { value: midY },
    uDepth: { value: depth }, uRim: { value: rim }, uIn: { value: new THREE.Vector2(...inner) }, uHollow: { value: 0 }, uClose: { value: 0 }, uInAz: { value: 1.45 }, uInCol: { value: new THREE.Color(0.62, 0.74, 0.92) }, uLo: { value: 0 }, uHi: { value: 1 } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uni);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aSurf; uniform float uMidY; varying vec2 vSurf; varying vec3 vCam, vTan, vNrm, vObj, vMid;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSurf = aSurf; vNrm = objectNormal; vTan = normalize(cross(vec3(0.0,1.0,0.0), objectNormal) + vec3(1e-5,0.0,0.0));
        vCam = (inverse(modelMatrix)*vec4(cameraPosition,1.0)).xyz - position; vObj = position; vMid = (modelViewMatrix*vec4(0.0,uMidY,0.0,1.0)).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vSurf; varying vec3 vCam, vTan, vNrm, vObj, vMid; uniform float uHalf, uDepth, uRim, uHollow, uClose, uInAz, uBack, uSway, uTime; uniform vec2 uIn; uniform vec3 uInCol, uCore, uEdgeCol; uniform vec4 uEye[2], uShape[2]; uniform float uPer, uBright, uSquare, uLo, uHi; uniform vec3 uEyeCol;
      float cMask, cShade; float cSpill;
      // the inside of an empty head: an elliptical wall, a floor and a ceiling, lit by what comes in through the glass
      vec3 hollowView(vec3 o, vec3 D){
        float A = uIn.x, B = uIn.y;
        D = normalize(vec3(D.x, D.y*0.25, D.z));                    // flattened, so a bowed head still shows its back wall
        float lo_ = uLo - 0.35*(uHi - uLo), hi_ = uHi + 0.30*(uHi - uLo);   // the cavity runs on into cap and chin
        float qa = D.x*D.x/(A*A) + D.z*D.z/(B*B), qb = o.x*D.x/(A*A) + o.z*D.z/(B*B), qc = o.x*o.x/(A*A) + o.z*o.z/(B*B) - 1.0, disc = qb*qb - qa*qc;
        vec3 amb = vec3(0.020,0.028,0.046);
        if (disc <= 0.0) return amb*0.6;
        float t = (-qb + sqrt(disc))/qa, tf = abs(D.y) < 1e-4 ? 1e5 : ((D.y < 0.0 ? lo_ : hi_) - o.y)/D.y;
        bool wall = t <= tf; vec3 q = o + D*min(t, tf);
        float yb = (q.y - uLo)/(uHi - uLo);
        float back = atan(q.x, -q.z);
        // a small dim room, cool blue-grey: darker than the shell, lighter than the night. Its colour is its own, so a
        // caller's lamp colour or strength can never turn it into a pale panel
        vec3 room = vec3(0.040,0.066,0.120)*clamp(uBack, 0.8, 1.15)*(1.0 - 0.40*uClose);
        float lum = 0.0;
        if (!wall) return room*0.35;
        // padded lining: soft vertical channels between two stitched edges, set off centre
        float sag = 0.035*back*back;
        float pad = smoothstep(0.37, 0.40, yb - sag)*(1.0 - smoothstep(0.84, 0.87, yb + sag));
        float qu = (back - 0.19)/0.50, qv = yb/0.34, bulge = pow(abs(sin(3.14159*(qu + qv))*sin(3.14159*(qu - qv))), 0.30);   // diamond quilting
        lum = mix(0.62, 0.34 + 0.92*bulge*(0.80 + 0.30*yb), pad);
        // the lining thickens toward the edges of the window, so the middle reads as far away
        lum *= 1.0 - 0.45*smoothstep(0.55, 1.25, abs(back)) - 0.30*smoothstep(0.82, 1.05, yb);
        // the open neck ring at the floor: so wide and near that only its far half is in the window, a threaded collar
        // with light standing inside it. Never a closed loop, which would read as a mouth
        vec2 nk = vec2((back - 0.05)/1.34, (yb + 0.16)/0.56);
        float rr = length(nk), aa = 0.025;
        float ring = smoothstep(0.70 - aa, 0.70 + aa, rr)*(1.0 - smoothstep(1.0 - aa, 1.0 + aa, rr));
        float hole = 1.0 - smoothstep(0.70 - aa, 0.70 + aa, rr);
        lum *= 1.0 - 0.40*smoothstep(1.0, 1.05, rr)*(1.0 - smoothstep(1.06, 1.26, rr));
        lum += 0.45*exp(-max(rr - 1.0, 0.0)/0.20)*(1.0 - smoothstep(0.9, 1.25, abs(back)))*step(1.04, rr);      // its light spills up the wall
        vec3 col = room*lum;
        float thread = 1.0 - 0.50*(1.0 - smoothstep(0.008, 0.022, abs(rr - 0.80))) - 0.50*(1.0 - smoothstep(0.008, 0.022, abs(rr - 0.90)));
        col = mix(col, room*(1.75 - 0.9*smoothstep(0.90, 1.0, rr))*thread, ring);
        // down the neck: the far inside of the collar stands lit under the rim, and below its foot it is dark
        float deep = 1.0 - smoothstep(0.66, 0.74, length(nk + vec2(0.0, 0.40)));
        float ribs = 0.80 + 0.20*smoothstep(0.15, 0.6, abs(sin((back - 0.05)*11.0)));
        vec3 wallIn = vec3(0.105,0.160,0.240)*ribs*(0.45 + 0.55*smoothstep(-0.05, 0.60, nk.y))*(1.0 - 0.45*uClose);
        vec3 below = mix(vec3(0.010,0.015,0.028), vec3(0.042,0.066,0.105)*(1.0 - 0.45*uClose), 1.0 - smoothstep(-0.05, 0.42, nk.y));   // light coming up the collar
        col = mix(col, mix(wallIn, below, deep), hole);
        col += vec3(0.12,0.16,0.22)*(1.0 - smoothstep(0.012, 0.035, abs(rr - 1.0)))*(1.0 - 0.5*uClose);
        // one warm patch of candle light, tall and soft, caught by the padding, sliding as he sways
        float bp = clamp(uSway*1.45, -0.72, 0.72);
        float pool = exp(-pow((back - bp)/0.27, 2.0))*smoothstep(0.30, 0.52, yb)*(1.0 - smoothstep(0.64, 0.96, yb));
        col += vec3(0.520,0.215,0.055)*pool*(0.40 + 0.60*mix(0.6, bulge, pad))*(1.0 - 0.5*uClose)*(1.0 - hole);
        return col; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 V = normalize(vCam), N = normalize(vNrm);
        float k = uDepth/max(dot(V,N), 0.55);                      // the light sits a little way inside the glass, on its curve
        vec2 p = vSurf - vec2(dot(V, vTan), V.y)*k;
        cMask = 0.0; cShade = 0.0; cSpill = 0.0;
        for (int i = 0; i < 2; i++) {
          vec4 E = uEye[i], S = uShape[i];                          // E: s, height, radius, on; S: lid, shut, tilt
          float x = p.x - E.x; x -= uPer*floor(x/uPer + 0.5); float y = p.y - E.y, R = E.z;
          float round_ = mix(length(vec2(x,y)) - R, length(max(abs(vec2(x,y)) - vec2(R*0.68), 0.0)) - R*0.3, uSquare);
          float top = (1.0 - S.x)*R + S.z*x, bot = -R*1.2;
          float th = R*0.11, lx = clamp(x, -R*0.9, R*0.9), ly = -R*0.50 + R*0.42*(lx*lx/(R*R));
          float shut = smoothstep(0.0, 1.0, S.y);
          float t2 = mix(min(top, R*1.2), ly + th*1.6, shut), b2 = mix(bot, ly - th*1.6, shut);
          float d = max(round_, max(y - t2, b2 - y));
          float m = R*0.84*lx/(R*R);
          float dl = (abs(x) < R*0.9 ? abs(y - ly)/sqrt(1.0 + m*m) : length(vec2(x - lx, y - ly))) - th;
          d = mix(d, dl, smoothstep(0.82, 1.0, shut));
          // squeezed shut: a flat line, ends turned a little down, thick in the middle. Never the arc of a wink
          float sq = S.w*(1.0 - smoothstep(0.0, 0.5, shut));
          if (sq > 0.0) { float qx = clamp(x, -R*0.95, R*0.95), u2 = qx/R, sy = -R*0.48 - R*0.05*u2*u2;
            float ds = length(vec2(x - qx, y - sy)) - R*(0.165 - 0.075*u2*u2);
            d = mix(d, ds, sq); }
          float w = max(fwidth(y)*1.2, R*0.075);                    // a soft edge: a light, not a sticker
          float a = (1.0 - smoothstep(-w, w, d))*E.w;
          float rr = length(vec2(x, y + R*0.40*min(S.x, 1.0)*(1.0 - shut)))/R;
          float g = smoothstep(0.05, 1.0, rr);                       // 0 at the core, 1 at the rim
          if (a > cMask) { cMask = a; cShade = g; }
          cSpill += E.w*(1.0 - shut)*(1.0 - S.w)*0.12*exp(-pow(max(round_, 0.0)/(R*0.30), 2.0));               // a breath of light in the glass just round it
          cSpill += (1.0 - uSquare)*E.w*(1.0 - 0.75*shut)*exp(-x*x/(R*R*1.3))*exp(-max(vSurf.y - uLo, 0.0)/(R*0.20));   // on the inner chin rim only
        }
        diffuseColor.rgb *= 0.55 + 0.75*smoothstep(uHi, uLo, p.y);   // the glass is deeper at the top than the bottom
        diffuseColor.rgb *= 1.0 - cMask;
        diffuseColor.rgb *= 1.0 - 0.92*uHollow; }`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
      // an empty helmet is clear glass: no sharp glint that could pass for an eye
      material.roughness = mix(material.roughness, 0.55, uHollow); material.specularColor *= 1.0 - uHollow; material.specularF90 *= 1.0 - uHollow;
      #ifdef USE_CLEARCOAT
      material.clearcoat *= 1.0 - uHollow;
      #endif`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float away = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        totalEmissiveRadiance *= (1.0 - cMask)*(0.55 + 0.75*smoothstep(uHi, uLo, vSurf.y) + 1.6*pow(away, 3.0));
        float edge = smoothstep(0.0, 0.035, min(vSurf.y - uLo, uHi - vSurf.y));
        totalEmissiveRadiance *= 0.35 + 0.65*edge;
        if (uHollow > 0.001) totalEmissiveRadiance = mix(totalEmissiveRadiance, hollowView(vObj, -normalize(vCam)), uHollow);
        totalEmissiveRadiance += vec3(0.085,0.15,0.40)*pow(away, 2.2)*uRim;
        float yk = (vSurf.y - uLo)/(uHi - uLo);
        vec3 lamp = mix(uCore*1.06, uEdgeCol*0.74, cShade)*uBright*(1.0 - 0.10*smoothstep(0.45, 1.0, yk));     // warm core, cooler rim, seen through tinted glass
        totalEmissiveRadiance += lamp*cMask + uEyeCol*cSpill*0.15*uBright*(1.0 - cMask);
        vec2 q = (-vViewPosition - vMid).xy/uHalf; float gk = q.x*0.80 - q.y*0.60;       // window glints lie over the eyes
        float glint = (1.0 - smoothstep(0.050, 0.062, abs(gk + 0.56))) + 0.7*(1.0 - smoothstep(0.012, 0.022, abs(gk + 0.41)));
        totalEmissiveRadiance += vec3(0.50, 0.68, 0.90)*glint*0.070*edge*(1.0 - smoothstep(-0.35, 0.10, q.x))*(1.0 - uSquare)*(1.0 - uHollow);
        // empty glass: just one thin reflection, up by the rim
        totalEmissiveRadiance += vec3(0.55, 0.66, 0.85)*uHollow*(1.0 - smoothstep(0.005, 0.009, abs(vSurf.y - uHi + 0.018*(uHi - uLo)/0.18)))*(1.0 - smoothstep(-0.2, 0.3, q.x))*0.35;
        // two slanting reflections that cross wherever the eyes rest: the light is plainly behind them
        float g2 = (1.0 - smoothstep(0.040, 0.056, abs(gk + 0.27))) + 0.55*(1.0 - smoothstep(0.014, 0.026, abs(gk - 0.34)));
        totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(0.50, 0.70, 0.86), g2*(0.030 + 0.42*cMask)*edge*(1.0 - uSquare)*(1.0 - uHollow));
        totalEmissiveRadiance += vec3(0.035,0.055,0.085)*smoothstep(0.50, 1.0, yk)*edge*(1.0 - uSquare); }`);
  };
  m.customProgramCacheKey = () => 'castGlass';
  m.userData.uni = uni;
  return m;
}

// ------------------------------------------------------------------ geometry helpers
function weld(THREE, g) {
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, map = new Map();
  const key = (i) => `${Math.round(p.getX(i) * 2e4)}_${Math.round(p.getY(i) * 2e4)}_${Math.round(p.getZ(i) * 2e4)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i); let v = map.get(k); if (!v) map.set(k, v = [0, 0, 0]); v[0] += n.getX(i); v[1] += n.getY(i); v[2] += n.getZ(i); }
  for (let i = 0; i < p.count; i++) { const v = map.get(key(i)), l = Math.hypot(...v) || 1; n.setXYZ(i, v[0] / l, v[1] / l, v[2] / l); }
  return g;
}

// plan cross-section: superellipse with half axes a (x) and b (z); az 0 = +Z
function plan(a, b, n) {
  const radius = (az) => 1 / Math.pow(Math.pow(Math.abs(Math.sin(az)) / a, n) + Math.pow(Math.abs(Math.cos(az)) / b, n), 1 / n);
  const N = 720, len = [0]; let px = 0, pz = radius(0);
  for (let i = 1; i <= N; i++) { const az = i / N * TAU, r = radius(az), x = r * Math.sin(az), z = r * Math.cos(az); len.push(len[i - 1] + Math.hypot(x - px, z - pz)); px = x; pz = z; }
  const per = len[N];
  const arc = (az) => { const turns = Math.floor(az / TAU), f = (az / TAU - turns) * N, i = Math.min(N - 1, Math.floor(f)); return turns * per + lerp(len[i], len[i + 1], f - i); };
  const at = (az, k, y, out) => { const r = radius(az) * k; return out.set(r * Math.sin(az), y, r * Math.cos(az)); };
  return { radius, arc, per, at };
}

// surface of "scaled rings": profile = [[k, y], ...] where k scales the plan section
function ringSurface(THREE, P, profile, { steps = 90, seg = 160, edge = () => 0 } = {}) {
  const pts = new THREE.SplineCurve(profile.map(([k, y]) => new THREE.Vector2(k, y))).getPoints(steps);
  const pos = [], surf = [], ed = [], idx = [], v = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) for (let j = 0; j <= seg; j++) { const az = j / seg * TAU - Math.PI, k = Math.max(0, pts[i].x), y = pts[i].y;
    P.at(az, k, y, v); pos.push(v.x, v.y, v.z); surf.push(P.arc(az), y); ed.push(edge(k, y, az)); }
  for (let i = 0; i < steps; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aSurf', new THREE.Float32BufferAttribute(surf, 2)); g.setAttribute('aEdge', new THREE.Float32BufferAttribute(ed, 1)); g.setIndex(idx);
  return weld(THREE, g);
}

function withEdge(THREE, g, fn) { const p = g.attributes.position, e = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) e[i] = fn(p.getX(i), p.getY(i), p.getZ(i)); g.setAttribute('aEdge', new THREE.BufferAttribute(e, 1)); return g; }

// superellipsoid: e < 1 squarer, 1 = ellipsoid
function blob(THREE, w, h, d, e = 1, seg = 48) {
  const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)), p = g.attributes.position, f = (v) => Math.sign(v) * Math.pow(Math.abs(v), e);
  for (let i = 0; i < p.count; i++) p.setXYZ(i, f(p.getX(i)) * w / 2, f(p.getY(i)) * h / 2, f(p.getZ(i)) * d / 2);
  return weld(THREE, g);
}

function tube(THREE, curve, rad, ns, nr = 20, closed = false) {
  const fr = curve.computeFrenetFrames(ns, closed), pos = [], idx = [], c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i <= ns; i++) { const t = i / ns; curve.getPointAt(t, c); const r = rad(t);
    for (let j = 0; j <= nr; j++) { const a = j / nr * TAU; n.copy(fr.normals[i]).multiplyScalar(Math.cos(a)).addScaledVector(fr.binormals[i], Math.sin(a));
      pos.push(c.x + n.x * r, c.y + n.y * r, c.z + n.z * r); } }
  for (let i = 0; i < ns; i++) for (let j = 0; j < nr; j++) { const a = i * (nr + 1) + j, b = a + nr + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return weld(THREE, g);
}

function lathe(THREE, pts, steps = 80, seg = 96) {
  const p = new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(steps); p.forEach((v) => { if (v.x < 0) v.x = 0; });
  return weld(THREE, new THREE.LatheGeometry(p, seg));
}

const mk = (THREE, g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };

// ------------------------------------------------------------------ eyes
const EYE0 = { az: 0, el: 0, lid: 1, shut: 0, scale: 1, tilt: 0 };
function setEyes(THREE, mat, P, eyes, defs, { R, mid, lo, hi, maxR, elK, bright = 1, autoSqueeze = false }) {
  const u = mat.userData.uni, marks = [];
  u.uLo.value = lo; u.uHi.value = hi; u.uBright.value = 0.92 * bright;
  for (let i = 0; i < 2; i++) {
    const e = { ...EYE0, ...defs[i], ...(eyes?.[i] ?? {}) };
    const r = Math.min(maxR, R * e.scale), lid = clamp(e.lid, 0, 1.95), pad = (hi - lo) * 0.055;
    let c = mid + e.el * elK + Math.min(lid, 1) * r * 0.5;
    c = clamp(c, lo + r + pad, hi - Math.max(0, (1 - lid) * r) - pad);
    u.uEye.value[i].set(P.arc(e.az), c, r, bright > 0.01 ? 1 : 0);
    const squeeze = clamp(Math.max(e.squeeze ?? 0, autoSqueeze ? smooth(1.42, 1.64, lid) : 0), 0, 1);   // a lid pressed past heavy closes flat
    u.uShape.value[i].set(lid, clamp(e.shut, 0, 1), e.tilt, squeeze);
    marks.push({ az: e.az, y: c - r * 0.4 * Math.min(lid, 1) });
  }
  return marks;
}

// ------------------------------------------------------------------ hat
function makeHat(THREE, M, h) {
  const g = new THREE.Group(), r = h * 0.43;
  const mat = M.white.clone();
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <color_fragment>', `#include <color_fragment>
      { float f = fract(vObj.y/${h.toFixed(4)}*2.6 + atan(vObj.x, vObj.z)/6.28318 + 0.18); float w = fwidth(vObj.y)/${h.toFixed(4)}*2.6 + 1e-4;
        float k = smoothstep(0.0, w, f)*(1.0 - smoothstep(0.44, 0.44 + w, f));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.027,0.262,0.296), k); }`);
  };
  mat.customProgramCacheKey = () => 'castHat' + h;
  g.add(mk(THREE, lathe(THREE, [[0, 0], [r * 0.96, 0], [r, h * 0.03], [r * 0.80, h * 0.22], [r * 0.46, h * 0.56], [r * 0.14, h * 0.91], [r * 0.07, h * 0.96], [0, h * 0.97]], 90, 72), mat));
  g.add(mk(THREE, new THREE.TorusGeometry(r * 0.99, h * 0.040, 14, 72).rotateX(Math.PI / 2), M.teal, 0, h * 0.035, 0));
  g.add(mk(THREE, blob(THREE, h * 0.21, h * 0.21, h * 0.21, 1, 32), M.teal, 0, h * 1.0, 0));
  return g;
}

// ------------------------------------------------------------------ mitten: one smooth mesh, palm and tapered thumb blended
// local frame: wrist at the origin, fingers +Y, palm faces +Z, thumb towards tx
const MITT = {
  rest: { w: 0.096, l: 0.112, t: 0.056, curl: 0.55, a: 0.62, tl: 0.070, tz: 0.012 },
  splay: { w: 0.112, l: 0.134, t: 0.042, curl: -0.22, a: 1.38, tl: 0.100, tz: 0.004 },
  open: { w: 0.102, l: 0.122, t: 0.046, curl: -0.10, a: 1.00, tl: 0.082, tz: 0.004 },
  cup: { w: 0.100, l: 0.116, t: 0.050, curl: 1.45, a: 0.80, tl: 0.075, tz: 0.030 },
  fist: { w: 0.094, l: 0.092, t: 0.074, curl: 1.15, a: 0.55, tl: 0.052, tz: 0.075 },
};
const MITT_ALIAS = { flat: 'open', pat: 'open', hold: 'cup', grip: 'fist' };
function mittGeometry(THREE, mode, tx) {
  const m = MITT[mode], cy = 0.020 + m.l * 0.90, C = [0, cy - 0.025, 0];
  const b = [tx * 0.038, C[1] - 0.012, 0.004], d = [tx * Math.sin(m.a), Math.cos(m.a), m.tz / 0.07], dl = Math.hypot(...d); d.forEach((v, i) => (d[i] = v / dl));
  const len = m.tl + 0.030;
  const palm = (x, y, z) => { const t = (y - cy) / m.l, wx = m.w * (1 + 0.10 * clamp(t, -1, 1));
    const k = Math.pow(Math.pow(Math.abs(x / wx), 2.4) + Math.pow(Math.abs(t), 2.4), 1 / 2.4), r = Math.hypot(k, z / m.t); return (r - 1) * Math.min(m.t, m.w); };
  const thumb = (x, y, z) => { const px = x - b[0], py = y - b[1], pz = z - b[2], h = clamp((px * d[0] + py * d[1] + pz * d[2]) / len, 0, 1);
    return Math.hypot(px - d[0] * len * h, py - d[1] * len * h, pz - d[2] * len * h) - lerp(0.046, 0.030, h); };
  const sdf = (x, y, z) => { const a = palm(x, y, z), t = thumb(x, y, z), k = 0.020, h = clamp(0.5 + 0.5 * (t - a) / k, 0, 1); return lerp(t, a, h) - k * h * (1 - h); };
  const g = new THREE.SphereGeometry(1, 96, 72), p = g.attributes.position, edge = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const ux = p.getX(i), uy = p.getY(i), uz = p.getZ(i), at = (r) => sdf(C[0] + ux * r, C[1] + uy * r, C[2] + uz * r);
    let hi = 0.30; while (hi > 0.004 && at(hi) > 0) hi -= 0.006; let lo = hi; hi += 0.006;
    for (let k = 0; k < 12; k++) { const mid = (lo + hi) / 2; if (at(mid) > 0) hi = mid; else lo = mid; }
    let x = C[0] + ux * lo, y = C[1] + uy * lo, z = C[2] + uz * lo;
    // the crease where the thumb joins, and one across the heel of the palm
    const j = (thumb(x, y, z) - palm(x, y, z)) / 0.011, near = Math.exp(-(j * j)) * (y > b[1] - 0.04 ? 1 : 0);
    const heel = Math.exp(-(((y - (0.050 + 2.2 * x * x)) / 0.0065) ** 2));
    const cut = 1 - (0.16 * near + 0.10 * heel);
    x = C[0] + (x - C[0]) * cut; z *= cut; y = C[1] + (y - C[1]) * (1 - 0.11 * near);
    edge[i] = smooth(cy + m.l * 0.45, cy + m.l * 0.95, y);
    if (y > cy) { const dy = y - cy, an = m.curl * dy / m.l * 0.75; y = cy + dy * Math.cos(an) - z * Math.sin(an); z = dy * Math.sin(an) + z * Math.cos(an); }
    p.setXYZ(i, x, y, z);
  }
  g.setAttribute('aEdge', new THREE.BufferAttribute(edge, 1));
  return weld(THREE, g);
}
function makeMitt(THREE, M, s, side) {
  const g = new THREE.Group(), skin = M.enamel('#8C9299', { chips: 0.9, rough: 0.30 }); skin.metalness = 0.75; skin.envMapIntensity = 0.9;
  const cache = new Map(), hand = mk(THREE, new THREE.BufferGeometry(), skin); g.add(hand);
  const cuff = lathe(THREE, [[0, -0.040], [0.064, -0.040], [0.080, -0.024], [0.079, 0.016], [0.068, 0.030], [0, 0.030]].map(([x, y]) => [x * s, y * s]), 40, 40);
  g.add(mk(THREE, cuff, M.pewterDark, 0, -0.002 * s, 0));
  g.userData.shape = (mode) => { const k = MITT_ALIAS[mode] ?? (MITT[mode] ? mode : 'rest');
    if (!cache.has(k)) { const geo = mittGeometry(THREE, k, -side); geo.scale(s, s, s); cache.set(k, geo); } hand.geometry = cache.get(k); };
  g.userData.shape('rest');
  return g;
}

// ------------------------------------------------------------------ arm: a ribbed hose from shoulder to wrist
function makeArm(THREE, M, s, side) {
  const g = new THREE.Group();
  const hose = mk(THREE, new THREE.BufferGeometry(), M.rubber); hose.frustumCulled = false; g.add(hose);
  const socket = mk(THREE, lathe(THREE, [[0, -0.03], [0.085, -0.03], [0.092, 0.0], [0.075, 0.028], [0.05, 0.034], [0, 0.034]].map(([x, y]) => [x * s, y * s]), 40, 40), M.pewter); g.add(socket);
  const mitt = makeMitt(THREE, M, s, side); g.add(mitt);
  const V = THREE.Vector3;
  let last = '';
  g.userData.pose = (S, target, mode, bodyR, roll, slack = 0, via = null, avoid = [], aim = null) => {
    const id = [S.x, S.y, S.z, target.x, target.y, target.z, mode, roll, slack, via && [via.x, via.y, via.z], avoid.map((o) => [o.x, o.y, o.z, o.r]), aim && [...aim.y, ...aim.z]].join();
    if (id === last) return; last = id;
    const T = target.clone(), d = T.clone().sub(S);
    const maxL = 1.40 * s; if (d.length() > maxL) { d.setLength(maxL); T.copy(S).add(d); }
    const L = clamp(lerp(d.length() * 1.10 + 0.07 * s, d.length() * 1.015, slack), 0.34 * s, 1.45 * s);
    const bow = new V(side * 1.0, -0.45, -0.35), dn = d.clone().normalize(); bow.addScaledVector(dn, -bow.dot(dn)); if (bow.lengthSq() < 1e-4) bow.set(side, 0, 0); bow.normalize();
    const curve = (h) => new THREE.CubicBezierCurve3(S, S.clone().addScaledVector(d, 0.28).addScaledVector(bow, h).add(new V(side * 0.07 * s, 0, 0)), S.clone().addScaledVector(d, 0.74).addScaledVector(bow, h), T);
    let lo = 0, hi = 0.8 * s; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (curve(m).getLength() < L) lo = m; else hi = m; }
    // a reach across the body goes out in front of whatever sits there
    let way = via; if (!way && side * T.x > 0.75 * s && T.z > -0.1 * s) way = new V(lerp(S.x, T.x, 0.68), (S.y + T.y) / 2, Math.max(T.z, 0.18 * s) + 0.14 * s);
    const pts = way ? new THREE.CatmullRomCurve3([S, S.clone().add(new V(side * 0.10 * s, -0.04 * s, 0.05 * s)), way, T], false, 'centripetal').getPoints(32) : curve(lo).getPoints(24);
    // keep the hose outside the body, then relax the kinks that leaves
    for (let it = 0; it < 3; it++) {
      for (let i = 2; i < pts.length - 1; i++) { const p = pts[i], r = bodyR(p.y); if (!r) continue; const rr = Math.hypot(p.x, p.z / 0.92), min = r + 0.052 * s;
        if (rr < min) { if (rr < 1e-4) p.z = min; else { p.x *= min / rr; p.z *= min / rr; } } }
      for (let i = 2; i < pts.length - 2; i++) for (const o of avoid) { const p = pts[i], q = new V(p.x - o.x, p.y - o.y, p.z - o.z), min = o.r + 0.062 * s + 0.02; if (q.length() < min) { if (q.length() < 1e-4) q.set(0, 0, 1); q.setLength(min); p.set(o.x + q.x, o.y + q.y, o.z + q.z); } }
      for (let i = 2; i < pts.length - 2; i++) pts[i].lerp(pts[i - 1].clone().add(pts[i + 1]).multiplyScalar(0.5), 0.45);
    }
    const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal'), len = c.getLength();
    const ribs = Math.max(8, Math.round(13 * L / (0.55 * s) * 0.8 + 3));
    hose.geometry.dispose();
    hose.geometry = tube(THREE, c, (t) => s * (0.046 + 0.016 * Math.pow(0.5 - 0.5 * Math.cos(t * ribs * TAU), 0.6)), Math.max(64, ribs * 10), 22);
    socket.position.copy(S).add(new V(side * 0.004 * s, 0, 0)); socket.quaternion.setFromUnitVectors(new V(0, 1, 0), c.getTangentAt(0.02));
    // mitten frame: Y = fingers, Z = palm
    const tan = c.getTangentAt(1); const Y = tan.clone(), Z = new V(-side, 0, 0.15), kind = MITT_ALIAS[mode] ?? mode;
    if (mode === 'flat' || mode === 'pat') { Y.set(tan.x * 0.5, 0, Math.max(0.35, tan.z + 0.5)); Z.set(0, -1, 0); }
    else if (kind === 'open') { Z.set(-side * 0.25, 0, 1); }
    else if (kind === 'cup') { Y.set(-side * 0.45, 0.15, 0.9); Z.set(-side * 0.35, 1, -0.1); }
    if (aim) { Y.set(...aim.y); Z.set(...aim.z); }
    Y.normalize(); Z.addScaledVector(Y, -Z.dot(Y)).normalize(); const X = new V().crossVectors(Y, Z);
    mitt.position.copy(T); mitt.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
    if (roll) mitt.rotateY(roll);
    mitt.userData.shape(mode);
  };
  g.userData.mitt = mitt;
  return g;
}

// ------------------------------------------------------------------ the suit's other helmets
// part of a ring surface, between two azimuths
function arcSurface(THREE, P, profile, a0, a1, { steps = 40, seg = 160 } = {}) {
  const pts = new THREE.SplineCurve(profile.map(([k, y]) => new THREE.Vector2(k, y))).getPoints(steps), pos = [], surf = [], idx = [], v = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) for (let j = 0; j <= seg; j++) { const az = lerp(a0, a1, j / seg), y = pts[i].y; P.at(az, Math.max(0, pts[i].x), y, v); pos.push(v.x, v.y, v.z); surf.push(P.arc(az), y); }
  for (let i = 0; i < steps; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aSurf', new THREE.Float32BufferAttribute(surf, 2));
  g.setAttribute('aEdge', new THREE.BufferAttribute(new Float32Array(pos.length / 3), 1)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

// a surface in surface coordinates (arc, height): optional diamond quilting and a round window cut through at the back
function padded(THREE, env, { colour, glow = 0, quilt = 0, hole = 0, holeAt = [0, 0], side = THREE.FrontSide, rough = 0.8, coat = 0, cave = null }) {
  const m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(colour), emissive: new THREE.Color(colour), emissiveIntensity: glow, roughness: rough, clearcoat: coat, envMap: env, envMapIntensity: 0.4, side });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aSurf; varying vec2 vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = aSurf;');
    const f = (v) => v.toFixed(5);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vS; float qShade;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      ${hole ? `if (length(vS - vec2(${f(holeAt[0])}, ${f(holeAt[1])})) < ${f(hole)}) discard;` : ''}
      { float u = vS.x/0.074, v = vS.y/0.060; qShade = ${quilt ? `0.62 + 0.38*pow(abs(sin(3.14159*(u + v))*sin(3.14159*(u - v))), 0.28)` : '1.0'}; }
      ${cave ? `{ // one bowl: diamonds that shrink towards the back, light at the rim and soft shadow deep inside
        vec2 q = vec2(-sign(vS.x)*(${f(cave.half)} - abs(vS.x))/0.30, (vS.y - ${f(cave.y)})/0.125); float r = length(q);
        float a = atan(q.y, q.x)*14.0/6.28318, w = log(max(r, 0.04))*3.4;
        float d = pow(abs(sin(3.14159*(a + w))*sin(3.14159*(a - w))), 0.22);
        qShade = mix(0.34, 1.12, smoothstep(0.05, 1.05, r)) * mix(1.0, 0.56 + 0.44*d, smoothstep(0.16, 0.55, r));
        qShade *= 1.0 - 0.10*exp(-dot((q - vec2(0.05, 0.08))*vec2(2.6, 3.0), (q - vec2(0.05, 0.08))*vec2(2.6, 3.0)));   // where a head used to rest
      }` : ''}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= qShade;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= qShade*qShade;');
  };
  m.customProgramCacheKey = () => `castPad${hole}_${quilt}_${cave ? 1 : 0}`;
  return m;
}

function makeHelmet(THREE, { env, P, C, glass, M }) {
  const V = THREE.Vector3, { lo, hi, s } = C, ym = (lo + hi) / 2, A = 1.30, group = new THREE.Group(), open = new THREE.Group(), clear = new THREE.Group(), visor = new THREE.Group(), hinges = [];
  const pivot = new THREE.Group(); pivot.position.y = ym; group.add(open, clear, pivot);
  const add = (to, g, m, shadow = false) => { const o = new THREE.Mesh(g, m); o.castShadow = shadow; o.receiveShadow = false; to.add(o); return o; };
  const line = (to, pts, r, m) => add(to, tube(THREE, new THREE.CatmullRomCurve3(pts), () => r, 90, 10), m);
  const prof = C.band, inner = [[0.50, 0.018], [0.70, 0.046], [0.83, 0.072], ...prof.map(([k, y]) => [k * 0.93, y])], back = [P.arc(Math.PI), ym], R = 0.088;
  // the visor: the front of the old glass, with its rim, on a pivot at his temples
  const lift = new THREE.Group(); lift.position.y = -ym; pivot.add(lift); visor.add(lift); pivot.add(visor); visor.add(lift);
  add(lift, arcSurface(THREE, P, prof, -A, A), glass);
  add(lift, arcSurface(THREE, P, prof.map(([k, y]) => [k * 1.035, y]), -A, A), glass);
  const along = (y, k = 1.012) => Array.from({ length: 33 }, (_, i) => P.at(lerp(-A, A, i / 32), k, y, new V()));
  const upright = (az, k = 1.01) => Array.from({ length: 7 }, (_, i) => P.at(az, k, lerp(lo + 0.004, hi - 0.004, i / 6), new V()));
  for (const pts of [along(lo + 0.004, 1.03), along(hi - 0.004, 1.03), upright(-A, 1.02), upright(A, 1.02)]) line(lift, pts, 0.021 * s, M.pewter);
  for (const a of [-A, A]) line(lift, [P.at(a, 1.02, ym, new V()), P.at(a * 1.2, 1.05, ym, new V())], 0.022 * s, M.pewter);
  // the rest of the helmet: painted shell, with the two posts the visor closes against
  const paint = padded(THREE, env, { colour: C.paint, rough: 0.34, coat: 0.6 });
  add(open, arcSurface(THREE, P, prof, A, TAU - A), paint, true);
  for (const a of [-A, A]) { line(open, upright(a, 0.985), 0.014 * s, M.pewterDark);
    for (const [r, t, mm] of [[0.062, 0.028, M.pewter], [0.026, 0.046, M.pewterDark]]) { const bolt = add(group, new THREE.CylinderGeometry(r * s, r * s, t * s, 28), mm);
      P.at(a * 1.2, 1.06, ym, bolt.position); bolt.quaternion.setFromUnitVectors(new V(0, 1, 0), bolt.position.clone().setY(0).normalize()); bolt.visible = true; bolt.userData.hinge = true; hinges.push(bolt); } }
  // open: one grey quilted lining all round, deepening into shadow, and his name stitched on a patch
  const quilt = { colour: '#A2A5AE', glow: 0.17, cave: { half: P.per / 2, y: ym - 0.012 } };
  add(open, arcSurface(THREE, P, inner, -Math.PI, Math.PI), padded(THREE, env, { ...quilt, side: THREE.BackSide }));
  add(open, arcSurface(THREE, P, [[0.001, 0.016], [0.50, 0.018]], -Math.PI, Math.PI), padded(THREE, env, { colour: '#A2A5AE', glow: 0.14, side: THREE.DoubleSide }));
  add(open, arcSurface(THREE, P, [[0.001, hi + 0.006], [0.93, hi + 0.004]], -Math.PI, Math.PI), padded(THREE, env, { colour: '#4C505C', glow: 0.08, side: THREE.DoubleSide }));
  { const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const c = cv.getContext('2d');
    c.fillStyle = '#E4DFD2'; c.fillRect(0, 0, 256, 128); c.strokeStyle = '#2C4A86'; c.lineWidth = 9; c.setLineDash([18, 10]); c.strokeRect(12, 12, 232, 104); c.setLineDash([]); c.lineWidth = 10; c.lineCap = 'round';
    c.beginPath(); c.moveTo(42, 82); c.bezierCurveTo(60, 20, 76, 108, 96, 66); c.bezierCurveTo(112, 40, 118, 100, 140, 70); c.bezierCurveTo(158, 46, 170, 92, 190, 66); c.lineTo(214, 60); c.stroke();
    const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace;
    const patch = add(open, new THREE.PlaneGeometry(0.095, 0.048), new THREE.MeshPhysicalMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.06, roughness: 0.8, side: THREE.DoubleSide }));
    P.at(Math.PI - 0.92, 0.855, ym - 0.040, patch.position); patch.lookAt(0, patch.position.y, 0.10); patch.rotateZ(-0.10); }
  // clear: glass in front, a round window in the back wall, so the night is seen straight through his head
  add(clear, arcSurface(THREE, P, prof, -A, A), new THREE.MeshPhysicalMaterial({ color: '#BFE2F2', transparent: true, opacity: 0.10, depthWrite: false, roughness: 0.03, clearcoat: 1, envMap: env, envMapIntensity: 1.4 }));
  add(clear, arcSurface(THREE, P, prof, A, TAU - A, { seg: 240 }), padded(THREE, env, { colour: C.paint, rough: 0.34, coat: 0.6, hole: R, holeAt: back }), true);
  add(clear, arcSurface(THREE, P, inner, -Math.PI - 0.0, Math.PI, { seg: 240 }), padded(THREE, env, { colour: '#40567E', glow: 0.10, quilt: 1, hole: R, holeAt: back, side: THREE.BackSide }));
  add(clear, arcSurface(THREE, P, [[0.001, 0.016], [0.50, 0.018]], -Math.PI, Math.PI), padded(THREE, env, { colour: '#2A3A58', glow: 0.08, side: THREE.DoubleSide }));
  const hoop = (k) => line(clear, Array.from({ length: 49 }, (_, i) => { const a = i / 48 * TAU, az = Math.PI + Math.cos(a) * R / P.radius(Math.PI); return P.at(az, k, ym + Math.sin(a) * R, new V()); }), 0.013 * s, M.pewter);
  hoop(1.0); hoop(0.93);
  for (const x of [-1, 1]) { const g = add(clear, new THREE.PlaneGeometry(0.010 + 0.006 * (x < 0), 0.13), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: x < 0 ? 0.20 : 0.09, depthWrite: false }));
    P.at(-0.85 + 0.09 * x, 1.012, ym, g.position); g.lookAt(g.position.x * 2, ym, g.position.z * 2); g.rotateZ(-0.45); }
  return { group, open, clear, visor, pivot, hinges };
}

// ------------------------------------------------------------------ the shared family: lead and suit
function buildFigure(THREE, opts, C) {
  const env = opts.env ?? makeCastEnv(THREE), V = THREE.Vector3, M = makeMats(THREE, env);
  const group = new THREE.Group(), root = new THREE.Group(); group.add(root);
  // Eye azimuths are given on a simple round head (rest at +-0.36); this spreads them over the loaf. 0 and PI stay put.
  const spread = (a) => a + 0.48 * Math.sin(a);
  const s = C.s;
  // ---- body
  const scr = C.chips ? C.scratches : { cap: [], chin: [], body: [] };
  const bodyMat = M.enamel(C.paint, { chips: C.chips, scratches: scr.body });
  const bodyY = C.bodyY, bodyProf = C.body;
  const bg = lathe(THREE, bodyProf, 140, 120); bg.scale(1, 1, 0.92); weld(THREE, bg);
  withEdge(THREE, bg, (x, y) => 0.6 * Math.max(1 - smooth(0.02 * s, 0.09 * s, y), 0.8 * (1 - smooth(0.005, 0.030 * s, Math.abs(y - 0.155 * s)))));
  root.add(mk(THREE, bg, bodyMat, 0, bodyY, 0));
  const bodyBase = Float32Array.from(bg.attributes.position.array); let chestKey = 0;
  const chestSet = (c) => { if (c === chestKey) return; chestKey = c; const p = bg.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = bodyBase[i * 3], y = bodyBase[i * 3 + 1], z = bodyBase[i * 3 + 2], b = Math.exp(-(((y - 0.66 * C.bodyH) / (0.24 * C.bodyH)) ** 2)) * c;
      p.setXYZ(i, x * (1 + 0.05 * b), y, z > 0 ? z * (1 + 0.20 * b) : z); }
    p.needsUpdate = true; weld(THREE, bg); };
  const bodyRadius = (y) => { const t = y - bodyY; if (t < 0 || t > C.bodyH) return 0; let r = 0;
    for (let i = 0; i < bodyProf.length - 1; i++) { const [x0, y0] = bodyProf[i], [x1, y1] = bodyProf[i + 1]; if (y1 !== y0 && (y0 - t) * (y1 - t) <= 0) r = Math.max(r, x0 + (x1 - x0) * (t - y0) / (y1 - y0)); } return r; };
  // seam band and collar
  const ring = (r, y, th, m) => { const o = mk(THREE, new THREE.TorusGeometry(r, th, 16, 140).rotateX(Math.PI / 2), m, 0, y, 0); o.scale.z = 0.92; return o; };
  root.add(ring(bodyRadius(bodyY + 0.155 * s) + 0.002 * s, bodyY + 0.155 * s, 0.014 * s, M.pewter));
  root.add(ring(0.232 * s, bodyY + C.bodyH - 0.006 * s, 0.036 * s, M.pewterDark));
  const rivet = blob(THREE, 0.034 * s, 0.034 * s, 0.022 * s, 1, 16);
  const addRivet = (parent, p, n) => { const o = mk(THREE, rivet, M.pewter); o.position.copy(p); o.quaternion.setFromUnitVectors(new V(0, 0, 1), n.clone().normalize()); parent.add(o); };
  for (const a of [-2.55, -0.62, -0.22, 0.22, 0.62, 2.55]) { const y = bodyY + 0.095 * s, r = bodyRadius(y) - 0.002 * s;
    addRivet(root, new V(Math.sin(a) * r, y, Math.cos(a) * r * 0.92), new V(Math.sin(a), -0.1, Math.cos(a) / 0.92)); }
  // feet: stubby boots with a dark sole
  const soleMat = M.rubber, bootMat = M.enamel(C.paint, { chips: C.chips * 0.9 });
  const feet = [];
  for (const side of [-1, 1]) {
    const foot = new THREE.Group(); feet.push(foot); foot.position.set(side * 0.19 * s, 0, 0.095 * s); foot.rotation.y = side * 0.22; root.add(foot);
    const bt = blob(THREE, 0.215 * s, 0.155 * s, 0.30 * s, 0.68, 48); withEdge(THREE, bt, (x, y, z) => smooth(0.75, 1.0, Math.max(Math.abs(x) / (0.107 * s), z / (0.15 * s))) * 0.7);
    foot.add(mk(THREE, bt, bootMat, 0, 0.092 * s, 0));
    foot.add(mk(THREE, blob(THREE, 0.228 * s, 0.062 * s, 0.318 * s, 0.6, 48), soleMat, 0, 0.030 * s, 0.002 * s));
  }
  // ---- head
  const head = new THREE.Group(); head.position.y = C.headY; root.add(head);
  const P = plan(C.a, C.b, C.n), { lo, hi, H } = C;
  // the loaf sags a little, off centre
  const sagAt = (x) => -(C.sag ?? 0) * Math.exp(-(((x + 0.24 * s) / (0.40 * s)) ** 2));
  const sag = (g) => { if (!C.sag) return g; const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + sagAt(p.getX(i))); return weld(THREE, g); };
  const onSkin = (list, at) => list.map(([a0, y0, a1, y1]) => [...at(a0, y0).toArray(), ...at(a1, y1).toArray()]);
  const capMat = M.enamel(C.paint, { chips: C.chips, scratches: [] }), chinMat = M.enamel(C.paint, { chips: C.chips, scratches: [] });
  head.add(mk(THREE, sag(ringSurface(THREE, P, C.chin, { edge: (k, y) => 0.7 * Math.max(smooth(lo - 0.030 * s, lo - 0.008 * s, y), 1 - smooth(0.01, 0.07 * s, y)) })), chinMat));
  const capGeo = sag(ringSurface(THREE, P, C.cap, { steps: 130, seg: 240, edge: (k, y) => 1 - smooth(hi + 0.020 * s, hi + 0.060 * s, y) }));
  const cap = mk(THREE, capGeo, capMat); head.add(cap);
  const glass = glassMaterial(THREE, env, { colour: C.glass, eyeColour: C.eyeColour, perimeter: P.per, lift: C.lift, core: C.core, edgeColour: C.edge, half: C.a, midY: (lo + hi) / 2, depth: 0.04 * s, inner: [C.a * 0.86, C.b * 0.86] });
  const band = mk(THREE, sag(ringSurface(THREE, P, C.band, { steps: 48, seg: 220 })), glass); head.add(band);
  // glazing beads hold the glass
  const ringTube = (k, y, r, m, n = 14) => { const pts = Array.from({ length: 96 }, (_, i) => { const v = P.at(i / 96 * TAU, k, y, new V()); v.y += sagAt(v.x); return v; });
    return mk(THREE, tube(THREE, new THREE.CatmullRomCurve3(pts, true), () => r, 240, n, true), m); };
  head.add(ringTube(C.beadLo, lo, 0.017 * s, M.pewter), ringTube(C.beadHi, hi, 0.017 * s, M.pewter));
  const capPts = new THREE.SplineCurve(C.cap.map(([k, y]) => new THREE.Vector2(k, y))).getPoints(240).filter((q) => q.y > hi + 0.035 * s);
  // height of the cap above the point (x, z)
  const capY = (x, z) => { const az = Math.atan2(x, z), k = Math.hypot(x, z) / P.radius(az); let best = -1, near = capPts[0];
    for (let i = 0; i < capPts.length - 1; i++) { const a = capPts[i], b = capPts[i + 1]; if ((a.x - k) * (b.x - k) <= 0 && a.x !== b.x) best = Math.max(best, a.y + (b.y - a.y) * (k - a.x) / (b.x - a.x)); if (Math.abs(b.x - k) < Math.abs(near.x - k)) near = b; }
    return (best < 0 ? near.y : best) + sagAt(x); };
  if (C.lid) {   // a teapot lid: its seam, and a small knob on top
    const k = C.lid, y = capY(P.radius(0) * 0, P.radius(0) * k);
    head.add(ringTube(k, y - sagAt(0) - 0.001 * s, 0.0062 * s, M.enamel('#3A1712'), 10), ringTube(k - 0.026, capY(0, P.radius(0) * (k - 0.026)) - sagAt(0) - 0.001, 0.0045 * s, capMat, 8));
    const knob = new THREE.Group(); knob.position.set(0, capY(0, 0) - 0.008 * s, 0); head.add(knob);
    knob.add(mk(THREE, lathe(THREE, [[0, 0], [0.072, 0.0], [0.074, 0.010], [0.050, 0.018], [0.048, 0.030], [0.070, 0.042], [0.066, 0.064], [0.040, 0.078], [0, 0.082]].map(([a, b]) => [a * s, b * s]), 80, 48), M.pewterDark));
  }
  // surface point and normal on a ring profile

  const sample = (prof) => new THREE.SplineCurve(prof.map(([k, y]) => new THREE.Vector2(k, y))).getPoints(200);
  const skin = [...sample(C.chin), ...sample(C.band), ...sample(C.cap)];
  const kAt = (y) => { let best = skin[0], e = 9; for (const q of skin) { const d = Math.abs(q.y - y); if (d < e - 1e-6 || (d < e + 1e-6 && q.x > best.x)) { best = q; e = d; } } return best.x; };
  const onHead = (az, y, out = new V()) => { P.at(az, kAt(y), y, out); out.y += sagAt(out.x); return out; };
  const headNormal = (az, y) => { const a = onHead(az - 0.03, y), b = onHead(az + 0.03, y), c = onHead(az, y - 0.008), d = onHead(az, y + 0.008); return b.sub(a).cross(d.sub(c)).normalize(); };
  { const put = (m, list) => onSkin(list, (a, y) => onHead(a, y)).forEach((q, i) => { m.userData.uni.uA.value[i].set(q[0], q[1], q[2]); m.userData.uni.uB.value[i].set(q[3], q[4], q[5]); });
    put(capMat, scr.cap); put(chinMat, scr.chin); }
  for (const az of [-2.7, -1.95, -1.2, -0.42, 0.42, 1.2, 1.95, 2.7]) { const y = hi + 0.052 * s; addRivet(head, onHead(az, y), headNormal(az, y)); }
  // ---- spout: a teapot's gooseneck welded to the cheek, 0.18 long, thick at the root, flared lip
  const spout = new THREE.Group(); head.add(spout);
  const sp = C.spoutSide, az = sp * 1.45, root0 = onHead(az, 0.070 * s), out = new V(Math.sin(sp * 1.42), 0, Math.cos(sp * 1.42));
  const k = s * (C.spoutK ?? 1), at = (o, u) => root0.clone().addScaledVector(out, o * k).add(new V(0, u * k, 0));
  const sc = new THREE.CatmullRomCurve3([at(-0.035, -0.008), at(0.0, 0.0), at(0.055, 0.016), at(0.100, 0.046), at(0.138, 0.078)], false, 'centripetal');
  const t0 = 0.17, rad = (t) => k * (0.035 + 0.025 * Math.pow(1 - clamp((t - t0) / (1 - t0), 0, 1), 1.6) + 0.030 * Math.exp(-(((t - t0) / 0.085) ** 2)));
  spout.add(mk(THREE, tube(THREE, sc, rad, 72, 40), M.pewter));
  const tip = sc.getPointAt(1), dir = sc.getTangentAt(1), q = new THREE.Quaternion().setFromUnitVectors(new V(0, 0, 1), dir);
  const lip = mk(THREE, new THREE.TorusGeometry(0.039 * k, 0.0135 * k, 16, 48), M.pewter); lip.position.copy(tip); lip.quaternion.copy(q); spout.add(lip);
  const hole = mk(THREE, new THREE.CircleGeometry(0.030 * k, 32), M.ink); hole.position.copy(tip).addScaledVector(dir, 0.003 * k); hole.quaternion.copy(q); spout.add(hole);
  const spoutTip = new THREE.Object3D(); spoutTip.position.copy(tip).addScaledVector(dir, 0.02 * k); spoutTip.userData.dir = dir.clone(); spout.add(spoutTip);
  // ---- hat: the brim takes the shape of the cap under it; a thin elastic runs down to the rim
  const hat = makeHat(THREE, M, C.hatH); head.add(hat);
  const brim = hat.children.slice(0, 2).map((o) => { o.updateMatrix(); const g = o.geometry; g.applyMatrix4(o.matrix); o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); return { g, base: Float32Array.from(g.attributes.position.array) }; });
  const elastic = [0, 1].map(() => { const o = mk(THREE, new THREE.BufferGeometry(), M.white); head.add(o); return o; });
  // ---- icing: a smooth mesh lying on glass, bead and chin, with thick rounded edges and drips
  const iceMat = M.icing.clone();   // the outline is cut per pixel from a distance field: no stair steps
  iceMat.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aD; varying float vD;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvD = aD;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vD;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vD > 0.0) discard;'); };
  iceMat.customProgramCacheKey = () => 'castIcing';
  const icing = mk(THREE, new THREE.BufferGeometry(), iceMat); head.add(icing); icing.castShadow = false;
  const ICE_AZ = [-0.55, 1.05], ICE_Y = [lo - 0.125 * s, lo + 0.14 * s], NU = 220, NV = 150; let iceKey = -1, iceGrid = null;
  const iceSetup = () => { const pos = new Float32Array((NU + 1) * (NV + 1) * 3), nrm = new Float32Array(pos.length), uv = new Float32Array((NU + 1) * (NV + 1) * 2);
    const env_ = Array.from({ length: NV + 1 }, (_, j) => { const y = lerp(...ICE_Y, j / NV); let k = 0, n = 0; for (const q of skin) { const w = Math.exp(-(((q.y - y) / (0.016 * s)) ** 2)); k += w * q.x; n += w; } return k / n; });
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { const a = lerp(...ICE_AZ, i / NU), y = lerp(...ICE_Y, j / NV), n = (j * (NU + 1) + i) * 3, v = P.at(a, env_[j], y, new V()); v.y += sagAt(v.x);
      const nn = P.at(a + 0.02, 1, 0, new V()).sub(P.at(a - 0.02, 1, 0, new V())).cross(new V(0, 1, 0)).normalize(); if (nn.dot(v) < 0) nn.negate();
      v.addScaledVector(nn, 0.022 * s * Math.exp(-(((y - lo) / (0.040 * s)) ** 2)));   
      pos.set([v.x, v.y, v.z], n); nrm.set([nn.x, nn.y, nn.z], n); uv.set([P.arc(a), y], n / 3 * 2); }
    return { pos, nrm, uv }; };
  const iceSet = (amount) => {
    if (amount === iceKey) return; iceKey = amount; icing.visible = amount > 0.001; if (!icing.visible) return;
    iceGrid ??= iceSetup(); const { pos, nrm, uv } = iceGrid;
    const dabs = [[0.66, lo + 0.088, 0.022], [0.57, lo + 0.066, 0.040], [0.47, lo + 0.040, 0.058], [0.36, lo + 0.014, 0.064], [0.25, lo + 0.004, 0.044], [0.17, lo + 0.012, 0.022]];
    const drips = [[0.33, lo - 0.052, 0.070, 0.019]];
    const smin = (a, b, k) => { const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1); return lerp(b, a, h) - k * h * (1 - h); };
    const out = new Float32Array(pos.length), th = new Float32Array(pos.length / 3), sd = new Float32Array(pos.length / 3);
    for (let i = 0; i < th.length; i++) { const u = uv[i * 2], y = uv[i * 2 + 1]; let d = 9;
      dabs.forEach(([a, cy, r], n) => { const g = r * s * smooth(n * 0.07, n * 0.07 + 0.55, amount); if (g > 0.001) d = smin(d, Math.hypot((u - P.arc(a)) * 0.85, (y - cy) * 1.2) - g, 0.028 * s); });
      drips.forEach(([a, cy, L, r]) => { const l = L * s * smooth(0.35, 1, amount); if (l > 0.001) { const t = clamp((cy - y) / l, 0, 1); d = smin(d, Math.hypot(u - P.arc(a), y - (cy - t * l)) - (r + 0.007 * smooth(0.55, 1, t)) * s, 0.020 * s); } });
      const e = clamp(-d / (0.050 * s), 0, 1), heavy = 1 + 0.40 * smooth(lo + 0.05 * s, lo - 0.05 * s, y);   // it sags: thicker low down
      sd[i] = d; th[i] = d < 0 ? s * 0.034 * heavy * Math.sqrt(e * (2 - e)) + 0.0016 : 0.0016;
      for (let k = 0; k < 3; k++) out[i * 3 + k] = pos[i * 3 + k] + nrm[i * 3 + k] * th[i]; }
    const idx = []; for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + NU + 1;
      if (sd[a] < 0.004 || sd[a + 1] < 0.004 || sd[b] < 0.004 || sd[b + 1] < 0.004) idx.push(a, a + 1, b, b, a + 1, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(out, 3)); g.setAttribute('aD', new THREE.BufferAttribute(sd, 1)); g.setIndex(idx); g.computeVertexNormals();
    icing.geometry.dispose(); icing.geometry = g;
  };
  // ---- other ways to show that nobody is in the suit (pose.helmet: 'visor' | 'clear'); built only when first asked for
  let helm = null;
  const setHelm = (mode, up) => {
    if (mode && !helm) helm = makeHelmet(THREE, { env, P, C, glass, M });
    if (!helm) return;
    band.visible = !mode; helm.group.visible = !!mode;
    const side = mode === 'visor' ? THREE.DoubleSide : THREE.FrontSide; if (glass.side !== side) { glass.side = side; glass.needsUpdate = true; }
    if (!mode) return;
    head.add(helm.group); helm.open.visible = mode === 'visor'; helm.clear.visible = mode === 'clear';
    helm.visor.visible = mode === 'visor'; helm.hinges.forEach((o) => (o.visible = mode === 'visor'));
    helm.pivot.rotation.x = -0.62 * up; helm.pivot.scale.set(1 + 0.10 * up, 1 - 0.24 * up, 1 + 0.17 * up);   // raised: a dark shield standing off the brow, under the hat
  };
  // ---- arms
  const arms = [-1, 1].map((side) => { const a = makeArm(THREE, M, s, side); root.add(a); return a; });
  // ---- dent in the cap
  const dentAz = 0.62, dentY = H - 0.075 * s, dentC = onHead(dentAz, dentY), dentN = headNormal(dentAz, dentY).add(new V(0, 0.35, 0)).normalize();
  const capBase = Float32Array.from(capGeo.attributes.position.array); let dentKey = 0;
  capMat.userData.uni.uDentC.value.copy(dentC);
  const dentShape = (x, y, z, d, out) => { const u = (x - dentC.x) / s, v = (y - dentC.y) / s, w = (z - dentC.z) / s, th = Math.atan2(v * 1.6 + w, u);
    const r = Math.hypot(u, v * 1.15, w) / (0.19 * (1 + 0.16 * Math.sin(3 * th + 1.2)));
    const bowl = r < 1 ? Math.pow(1 - r * r, 0.9) : 0, crease = r < 1 ? 0.012 * Math.max(0, 1 - Math.abs(u * 0.7 + v - w * 0.3) / 0.025) * (1 - r) : 0, k = d * s * (-bowl * 0.062 - crease) * smooth(hi + 0.012 * s, hi + 0.075 * s, y);
    return out.set(x + dentN.x * k, y + dentN.y * k, z + dentN.z * k); };
  const dentCap = (d) => { if (d === dentKey) return; dentKey = d; const p = capGeo.attributes.position, v = new V();
    for (let i = 0; i < p.count; i++) { dentShape(capBase[i * 3], capBase[i * 3 + 1], capBase[i * 3 + 2], d, v); p.setXYZ(i, v.x, v.y, v.z); }
    p.needsUpdate = true; weld(THREE, capGeo); capGeo.computeBoundingSphere(); capMat.userData.uni.uDent.value = d; };
  const marks = { spoutTip, eyeL: new THREE.Object3D(), eyeR: new THREE.Object3D(), capTop: new THREE.Object3D(), handL: arms[0].userData.mitt, handR: arms[1].userData.mitt, head, hat };
  marks.capTop.position.set(0, H, 0); head.add(marks.capTop, marks.eyeL, marks.eyeR);

  const set = (pose = {}) => {
    const awake = C.suit ? clamp(pose.awake ?? 0, 0, 1) : 1, dead = 1 - smooth(0, 1, awake);
    const sq = (pose.squash ?? 1) * (1 - 0.05 * dead), w = 1 / Math.sqrt(sq);
    root.position.set(0, 0, 0); root.rotation.set(pose.pitch ?? 0, pose.yaw ?? 0, -(pose.lean ?? 0), 'YXZ'); root.scale.set(w, sq, w);
    // feet: with `step` given (-1..1, sign = the side she lunges to) they stay on the ground and that foot steps out
    { root.updateMatrix(); const inv = root.matrix.clone().invert(), st = pose.step;
      feet.forEach((f, i) => { const side = i ? 1 : -1, base = new V(side * 0.19 * s, 0, 0.095 * s), q = new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), side * 0.22);
        if (st === undefined) { f.position.copy(base); f.quaternion.copy(q); f.scale.set(1, 1, 1); return; }
        const lead = side === Math.sign(st) ? clamp(Math.abs(st), 0, 1.2) : 0; base.x += side * 0.085 * s * lead; base.y += 0.055 * s * Math.sin(Math.PI * clamp(lead, 0, 1));
        new THREE.Matrix4().compose(base, q, new V(1, 1, 1)).premultiply(inv).decompose(f.position, f.quaternion, f.scale); }); }
    const ht = typeof pose.headTilt === 'object' ? pose.headTilt : { z: pose.headTilt ?? 0 };
    head.position.set(0.035 * s * dead, C.headY - 0.022 * s * dead, 0.03 * s * dead);
    head.rotation.set((pose.nod ?? 0) + (ht.x ?? 0) + 0.27 * dead, (ht.y ?? 0) - 0.10 * dead, (ht.z ?? 0) - 0.17 * dead);
    const bright = C.suit ? smooth(0.12, 0.6, awake) : 1;
    const eyes = C.eyes.map((d, i) => { const e = { ...d, ...(pose.eyes?.[i] ?? {}) }; if (pose.eyes?.[i]?.az !== undefined) e.az = spread(e.az);
      if (C.suit) { const c = 1 - smooth(i ? 0.36 : 0.24, i ? 1 : 0.88, awake); e.lid = (e.lid ?? 0) + (1.95 - (e.lid ?? 0)) * c; }   // eyes open from a slit, the second a beat after the first
      if (pose.keep !== undefined) { const c = pose.keep - (pose.yaw ?? 0) - (ht.y ?? 0); let rel = e.az - c; rel -= TAU * Math.floor(rel / TAU + 0.5); e.az = c + clamp(rel, -C.stop, C.stop); }
      return e; });
    const inner = pose.inner, k = typeof inner === 'number' ? inner : inner?.k;
    const gu = glass.userData.uni; gu.uHollow.value = C.suit ? clamp(k ?? (1 - smooth(0, 0.55, awake)), 0, 1) : clamp(k ?? 0, 0, 1);
    gu.uClose.value = clamp(pose.innerClose ?? inner?.close ?? 0, 0, 1); gu.uInAz.value = inner?.az ?? 1.45; gu.uBack.value = inner?.back ?? 1; gu.uSway.value = inner?.sway ?? -0.15; gu.uTime.value = pose.time ?? inner?.time ?? 0; gu.uInCol.value.set(inner?.color ?? '#cfdcf5');
    const mode = C.suit ? pose.helmet ?? null : null;
    if (mode) gu.uHollow.value = 0;
    setHelm(mode, clamp(pose.visor ?? 1, 0, 1));
    if (mode) head.rotation.x -= (0.27 * dead + 0.07) * (mode === 'visor' ? clamp(pose.visor ?? 1, 0, 1) : 1);   // no slump: you look straight in
    const em = setEyes(THREE, glass, P, eyes, C.eyes, { R: C.eyeR, mid: (lo + hi) / 2, lo: lo + 0.017 * s, hi: hi - 0.017 * s, maxR: (hi - lo) * 0.44, elK: 0.22 * s, bright, autoSqueeze: !C.suit });
    [marks.eyeL, marks.eyeR].forEach((m, i) => onHead(em[i].az, em[i].y, m.position));
    dentCap(clamp(pose.dent ?? 0, 0, 1));
    // hat
    const h = pose.hat ?? {}; hat.visible = !!h.on; elastic.forEach((o) => (o.visible = hat.visible));
    if (hat.visible) { const tip2 = h.tip ?? C.hatTip, hx = C.hatX - Math.sin(tip2) * 0.04 * s, d = clamp(pose.dent ?? 0, 0, 1);
      const top = (x, z) => { const v = new V(x, capY(x, z), z); dentShape(v.x, v.y, v.z, d, v); return v.y; };
      hat.position.set(hx, top(hx, -0.02 * s), -0.02 * s); hat.rotation.set(-0.05, h.twist ?? 0.3, tip2, 'ZYX'); hat.updateMatrix();
      const inv = hat.matrix.clone().invert(), lim = 0.15 * C.hatH, v = new V();
      brim.forEach(({ g, base }) => { const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) { const ly = base[i * 3 + 1]; v.set(base[i * 3], ly, base[i * 3 + 2]);
          if (ly < lim) { v.applyMatrix4(hat.matrix); const w = 1 - smooth(0.3 * lim, lim, ly); v.y += (top(v.x, v.z) + ly + 0.011 * s - v.y) * w; v.applyMatrix4(inv); }
          p.setXYZ(i, v.x, v.y, v.z); }
        p.needsUpdate = true; weld(THREE, g); g.computeBoundingSphere(); });
      const tk = hat.matrix.elements.join() + d;
      if (tk !== hat.userData.key) { hat.userData.key = tk; elastic.forEach((o, i) => { const side = i ? 1 : -1;
        const a = new V(side * C.hatH * 0.41, 0, 0).applyMatrix4(hat.matrix), endAz = side * 1.55, rEnd = P.radius(endAz) * 0.985, b = new V(Math.sin(endAz) * rEnd, 0, Math.cos(endAz) * rEnd);
        const pts = Array.from({ length: 14 }, (_, n) => { const t = n / 13, x = lerp(a.x, b.x, t), z = lerp(a.z, b.z, t); return new V(x, top(x, z) + 0.007 * s, z); });
        o.geometry.dispose(); o.geometry = tube(THREE, new THREE.CatmullRomCurve3(pts), () => 0.0048 * s, 40, 8); }); } }
    dentCap(clamp(pose.dent ?? 0, 0, 1));
    iceSet(clamp(pose.icing ?? 0, 0, 1)); chestSet(clamp(pose.chest ?? 0, 0, 1));
    // arms
    const v3 = (v) => (v == null ? null : Array.isArray(v) ? new V(...v) : v.clone());
    arms.forEach((a, i) => {
      const side = i ? 1 : -1, sh = new V(side * C.shoulder[0], C.shoulder[1], 0);
      const limp = new V(side * C.limp[0], C.limp[1] + (i ? 0.014 : 0), C.limp[2] + (i ? -0.02 : 0.02)), rest = new V(side * C.rest[0], C.rest[1], C.rest[2]);
      const target = v3(pose.hands?.[i]) ?? limp.lerp(rest, smooth(0, 1, awake));
      const slack = pose.hands?.[i] ? 0 : dead;
      a.userData.pose(sh, target, pose.mitt?.[i] ?? 'rest', bodyRadius, pose.mittRoll?.[i] ?? side * 0.9 * slack, slack, v3(pose.via?.[i]), pose.avoid ?? [], pose.mittAim?.[i] ?? null);
    });
  };
  set({});
  return { group, set, marks };
}

// ------------------------------------------------------------------ lead
export function buildLead(THREE, opts = {}) {
  const s = 1, H = 0.63, lo = 0.138, hi = 0.452;
  return buildFigure(THREE, opts, {
    s, H, lo, hi, a: 0.5, b: 0.35, n: 2.7, paint: '#AC4434', glass: '#12463F', eyeColour: '#F3F0E6', core: '#FFF3D8', edge: '#B4D2DC', lift: 0.26, chips: 1, sag: 0.030, lid: 0.64, stop: 1.30,
    headY: 0.692, bodyY: 0.112, bodyH: 0.60,
    body: [[0, 0], [0.24, 0.0], [0.325, 0.012], [0.362, 0.055], [0.368, 0.105], [0.352, 0.140], [0.336, 0.156], [0.350, 0.175], [0.352, 0.25], [0.336, 0.36], [0.305, 0.47], [0.278, 0.545], [0.235, 0.588], [0.14, 0.60], [0, 0.60]].map(([x, y]) => [x * 0.965, y]),
    chin: [[0, 0], [0.42, 0.0], [0.74, 0.002], [0.875, 0.014], [0.945, 0.042], [0.978, 0.082], [0.99, 0.112], [1.006, 0.128], [0.994, 0.141], [0.95, 0.142]],
    band: [[0.962, 0.130], [0.978, 0.165], [0.995, 0.23], [1.0, 0.295], [0.995, 0.36], [0.978, 0.425], [0.962, 0.460]],
    cap: [[0.95, 0.448], [0.998, 0.449], [1.022, 0.463], [1.012, 0.485], [0.978, 0.500], [0.952, 0.530], [0.902, 0.566], [0.815, 0.597], [0.66, 0.617], [0.42, 0.627], [0.2, 0.630], [0, 0.630]],
    beadLo: 0.985, beadHi: 0.990, spoutSide: 1,
    eyeR: 0.11, eyes: [{ az: -0.53, lid: 1 }, { az: 0.53, lid: 1 }],
    hatH: 0.34, hatX: -0.275, hatTip: 0.22,
    shoulder: [0.305, 0.569], rest: [0.475, 0.285, 0.07], limp: [0.45, 0.22, 0.05],
    scratches: {
      cap: [[-0.78, 0.570, -0.60, 0.522], [-0.72, 0.578, -0.62, 0.552], [0.86, 0.560, 0.94, 0.515], [1.9, 0.56, 2.05, 0.53], [-2.3, 0.55, -2.15, 0.59]],   // [az, y, az, y]
      chin: [[0.62, 0.090, 0.80, 0.058], [-0.92, 0.066, -0.80, 0.092]],
      body: [[0.12, 0.30, 0.320, 0.19, 0.37, 0.285], [0.14, 0.27, 0.314, 0.175, 0.305, 0.298], [-0.29, 0.17, 0.17, -0.24, 0.135, 0.245]],
    },
  });
}

// ------------------------------------------------------------------ the suit: the same family at half size, rounder, new
export function buildSuit(THREE, opts = {}) {
  const s = 0.5, H = 0.400, lo = 0.088, hi = 0.268;
  return buildFigure(THREE, opts, {
    suit: true, s, H, lo, hi, a: 0.25, b: 0.232, n: 2.0, paint: '#8FC7E8', glass: '#0C1A20', eyeColour: '#FFA51F', core: '#FFC652', edge: '#E57F0C', lift: 0.14, chips: 0, stop: 1.30,
    headY: 0.344, bodyY: 0.054, bodyH: 0.30,
    body: [[0, 0], [0.12, 0.0], [0.165, 0.006], [0.183, 0.028], [0.186, 0.055], [0.178, 0.070], [0.170, 0.078], [0.177, 0.087], [0.178, 0.125], [0.170, 0.18], [0.155, 0.235], [0.140, 0.272], [0.118, 0.294], [0.07, 0.30], [0, 0.30]],
    chin: [[0, 0.000], [0.28, 0.002], [0.54, 0.012], [0.74, 0.033], [0.87, 0.056], [0.945, 0.079], [0.962, 0.088], [0.93, 0.091]],
    band: [[0.945, 0.083], [0.985, 0.110], [1.0, 0.150], [1.002, 0.180], [0.99, 0.216], [0.955, 0.251], [0.92, 0.269]],
    cap: [[0.90, 0.260], [0.955, 0.262], [0.968, 0.273], [0.935, 0.289], [0.875, 0.319], [0.775, 0.350], [0.63, 0.374], [0.43, 0.390], [0.22, 0.398], [0, 0.400]],
    beadLo: 0.968, beadHi: 0.940, spoutSide: -1, spoutK: 1.35,
    eyeR: 0.044, eyes: [{ az: -0.52, lid: 0 }, { az: 0.52, lid: 0 }],
    hatH: 0.30, hatX: -0.05, hatTip: 0.262,
    shoulder: [0.152, 0.284], rest: [0.262, 0.165, 0.055], limp: [0.215, 0.060, 0.035],
    scratches: null,
  });
}

// ------------------------------------------------------------------ the child: a plum egg wearing a saucepan
export function buildKid(THREE, opts = {}) {
  const env = opts.env ?? makeCastEnv(THREE), M = makeMats(THREE, env), V = THREE.Vector3;
  const group = new THREE.Group(), root = new THREE.Group(); group.add(root);
  const P = plan(1, 1, 2), prof = [[0, 0], [0.055, 0.001], [0.104, 0.016], [0.137, 0.058], [0.149, 0.115], [0.141, 0.18], [0.122, 0.245], [0.094, 0.30], [0.056, 0.338], [0, 0.352]];
  const egg = glassMaterial(THREE, env, { colour: '#4A3A5E', eyeColour: '#9FF0C8', core: '#D6FFEA', edgeColour: '#6FD3A8', perimeter: TAU * 0.14, square: 1, lift: 0.34, depth: 0.012, rim: 1 });
  egg.roughness = 0.75; egg.clearcoat = 0; egg.specularIntensity = 0.15; egg.envMapIntensity = 0.35;   // no glint on the belly: it read as a mouth
  const eg = ringSurface(THREE, P, prof, { steps: 90, seg: 140 });
  { const a = eg.attributes.aSurf; for (let i = 0; i < a.count; i++) a.setX(i, a.getX(i) * 0.14); }
  root.add(mk(THREE, eg, egg));
  // the saucepan, upside down, rim low over the eyes
  const pan = new THREE.Group(); pan.position.set(0, 0.240, -0.004); root.add(pan);
  const steel = M.pewter.clone(); steel.side = THREE.DoubleSide; steel.roughness = 0.24;
  pan.add(mk(THREE, lathe(THREE, [[0.150, -0.022], [0.162, -0.020], [0.156, -0.008], [0.146, 0.004], [0.143, 0.075], [0.135, 0.103], [0.112, 0.118], [0.06, 0.124], [0, 0.125]], 120, 96), steel));
  pan.add(mk(THREE, new THREE.TorusGeometry(0.155, 0.0085, 12, 100).rotateX(Math.PI / 2), M.pewter, 0, -0.016, 0));
  const hc = new THREE.CatmullRomCurve3([new V(0.13, 0.036, 0), new V(0.19, 0.042, 0), new V(0.27, 0.052, 0), new V(0.335, 0.056, 0)]);
  pan.add(mk(THREE, tube(THREE, hc, (t) => 0.015 + 0.010 * smooth(0.25, 0.55, t), 40, 24), M.rubber));
  pan.add(mk(THREE, blob(THREE, 0.05, 0.05, 0.05, 1, 24), M.rubber, 0.335, 0.056, 0));
  pan.add(mk(THREE, lathe(THREE, [[0, 0], [0.033, 0], [0.033, 0.014], [0.018, 0.024], [0, 0.024]], 24, 32).rotateZ(-Math.PI / 2), M.pewterDark, 0.138, 0.036, 0));
  for (const z of [-0.016, 0.016]) { const r = mk(THREE, blob(THREE, 0.012, 0.012, 0.012, 1, 12), M.pewter, 0.146, 0.036, z * 2.2); pan.add(r); }
  const marks = { eyeL: new THREE.Object3D(), eyeR: new THREE.Object3D(), potTop: new THREE.Object3D() }; marks.potTop.position.y = 0.125; pan.add(marks.potTop); root.add(marks.eyeL, marks.eyeR);
  const set = (pose = {}) => {
    const sq = pose.squash ?? 1, w = 1 / Math.sqrt(sq);
    root.rotation.set(pose.pitch ?? 0, pose.yaw ?? 0, -(pose.lean ?? 0), 'YXZ'); root.scale.set(0.9 * w, 0.9 * sq, 0.9 * w);   // 0.35 high in true scale
    pan.rotation.set(0.07, 0.12, -0.09 - (pose.pot?.tip ?? 0));
    // the child's eyes live on the egg, between the belly and the pan's rim
    const u = egg.userData.uni; u.uLo.value = 0.07; u.uHi.value = 0.228; u.uBright.value = 0.9;
    for (let i = 0; i < 2; i++) { const e = { ...EYE0, az: i ? 0.40 : -0.40, lid: 0, ...(pose.eyes?.[i] ?? {}) };
      const r = Math.min(0.052, 0.039 * e.scale), y = clamp(0.165 + e.el * 0.05, 0.09 + r, 0.222 - r);
      u.uEye.value[i].set(e.az * 0.14, y, r, 1); u.uShape.value[i].set(e.lid, clamp(e.shut, 0, 1), e.tilt, clamp(e.squeeze ?? 0, 0, 1));
      (i ? marks.eyeR : marks.eyeL).position.set(Math.sin(e.az) * 0.146, y, Math.cos(e.az) * 0.146); }
  };
  set({});
  return { group, set, marks };
}
