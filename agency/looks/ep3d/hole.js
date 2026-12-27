/* The hole of episode 1: a light-bending (Schwarzschild, rs = 1) black hole with a thin accretion disk in y = 0 and a bent sky.
   Built on ../space3d/blackhole.js (copied, the original is untouched); no jet. Added: a second palette, toys carried in the
   disk, and a starless patch of sky.
     makeHole(THREE, noiseTex, toyAtlas) -> { u, draw(renderer, target) }
       u.uPal      0 = white, pale gold, ember red (default)   1 = white, rose, deep plum
       u.uToys     0..1, how strongly things show in the filaments
       u.voidDir   direction (from the camera's side, world space) of the starless patch; u.voidAng its half angle, radians (0 = none)
     noiseVolume(THREE) -> { tex }     toyAtlas(THREE, renderer) -> texture, 4 x 3 silhouettes made from props.js */
import { buildProps } from './props.js';
let THREE;

const VS = `void main(){ gl_Position = vec4(position.xy,0.0,1.0); }`;
const FS = `
precision highp float; precision highp sampler3D;
uniform sampler3D noise;
uniform vec2 fullRes, cropOff, jitter, centre, tanHalf;
uniform vec3 camPos, camR, camU, camF;
uniform float tau, pixAng, seed;
uniform float uDisk, uSky, uStars, uNebula, uDoppler, uProbe, uPal, uToys, voidAng, lodBase;
uniform vec3 voidDir;
uniform float uBeam, uFall, uGain, uGlow, uSpin, uDip, uDipPhi, uDroop, uLift, uCrown, uHop, uFast, gapOpen, gapSize, camDist;
uniform vec2 gapC; uniform mat3 skyM; uniform vec3 nearDir;
out vec4 outColor;

#define RB 22.0
#define R_IN 2.9
#define R_OUT 16.0

float hash13(vec3 p){ p = fract(p*vec3(0.1031,0.1137,0.0973)); p += dot(p, p.yzx+31.32); return fract((p.x+p.y)*p.z); }
vec3 hash33(vec3 p){ p = fract(p*vec3(0.1031,0.1030,0.0973)); p += dot(p, p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
vec4 nz(vec3 p){ return textureLod(noise, p, 0.0); }

// colour of hot gas for a temperature-like value: ember red, orange, gold, warm white, a little cool at the very top
vec3 gasGold(float t){
  vec3 c = mix(vec3(0.13,0.004,0.016), vec3(0.62,0.045,0.018), smoothstep(0.12,0.36,t));
  c = mix(c, vec3(1.0,0.27,0.022), smoothstep(0.34,0.58,t));
  c = mix(c, vec3(1.0,0.62,0.17), smoothstep(0.56,0.80,t));
  c = mix(c, vec3(1.0,0.90,0.70), smoothstep(0.80,1.05,t));
  return mix(c, vec3(0.66,0.82,1.0), smoothstep(1.04,1.38,t));
}

vec3 gasRose(float t){
  vec3 c = mix(vec3(0.050,0.004,0.075), vec3(0.24,0.012,0.17), smoothstep(0.12,0.36,t));
  c = mix(c, vec3(1.0,0.075,0.19), smoothstep(0.34,0.60,t));
  c = mix(c, vec3(1.0,0.36,0.44), smoothstep(0.58,0.82,t));
  c = mix(c, vec3(1.0,0.86,0.87), smoothstep(0.82,1.06,t));
  return mix(c, vec3(0.80,0.84,1.0), smoothstep(1.06,1.38,t));
}
vec3 gas(float t){ return uPal > 0.5 ? gasRose(t) : gasGold(t); }

// hair-fine sheared threads
float threads(float r, float phi, float age, vec3 off){
  float a = phi - sqrt(0.5/(r*r*r))*age + 2.2*log(r);
  vec2 cs = vec2(cos(a), sin(a));
  float w = nz(vec3(cs*0.5, r*0.17) + off).r - 0.5;
  return 0.55*nz(vec3(cs*0.7, (r + w*0.5)*2.6) + off.yzx).a + 0.45*nz(vec3(cs*1.5, (r + w*0.4)*5.3) + off.zxy).g;
}

// sheared turbulence at disk radius r, angle phi, for a flow that has been running for 'age' time units
float flow(float r, float phi, float y, float age, vec3 off){
  float om = sqrt(0.5/(r*r*r));
  float a = phi - om*age + 2.2*log(r);                    // rigid log spiral plus Keplerian shear
  vec2 cs = vec2(cos(a), sin(a));
  vec4 w = nz(vec3(cs*0.34, r*0.11) + off);               // turbulent domain warp
  float rr = r + (w.r-0.5)*1.5 + (w.a-0.5)*0.25;
  float n1 = nz(vec3(cs*0.33, rr*0.21) + off.yzx).g;      // broad clumps
  float n2 = nz(vec3(cs*0.85 + (w.gb-0.5)*0.16, rr*0.60) + off.zxy).r;   // filaments
  float n3 = nz(vec3(cs*2.1 + (w.bg-0.5)*0.10, rr*1.55) + off).a; // fine threads
  return n1*0.36 + n2*0.40 + n3*0.24;
}

// height of the disk surface: every mood is a shape of this sheet
float wrapA(float a){ return atan(sin(a), cos(a)); }
float hgt(float r, float phi){
  float d = max(r - 3.2, 0.0), e = max(r - 4.0, 0.0);
  float h = -tan(uDip)*d*smoothstep(0.1, 1.0, cos(phi - uDipPhi)) + (tan(uLift)*0.6 - tan(uDroop))*e;
  if (uCrown > 0.001) { float pk = pow(0.5 + 0.5*cos(13.0*(phi - uSpin)), 7.0); h += uCrown*min(d, 5.0)*(0.20 + 1.05*pk)*(1.0 - smoothstep(9.0, 13.0, r)); }
  if (uHop > 0.0 && uHop < 1.0) { float a = wrapA(phi - 6.2831853*uHop - uDipPhi); h += 0.5*exp(-a*a*7.0)*sin(3.14159*uHop)*smoothstep(3.5, 6.0, r); }
  return h;
}

// small things caught in the light: short sharp dashes drawn out along the orbit, each annulus turning as one
float glints(float r, float phi, float fp){
  float acc = 0.0;
  for (int L = 0; L < 2; L++) {
    float DR = L == 0 ? 0.075 : 0.16;
    float band = floor(r/DR), rc = (band + 0.5)*DR;
    float n = floor(6.2831853*rc/(DR*4.5));
    float a = fract((phi - uSpin - sqrt(0.5/(rc*rc*rc))*tau)/6.2831853 + hash13(vec3(band, 7.0, float(L))))*n;
    vec3 id = vec3(floor(a), band, float(L) + 2.0), h = hash33(id + 11.0);
    if (h.x > (L == 0 ? 0.30 : 0.16)) continue;
    float u = fract(a) - 0.5, v = r/DR - band - 0.5 - (h.y - 0.5)*0.4;
    float soft = clamp(fp/DR, 0.06, 1.4);
    float m = (1.0 - smoothstep(0.22 - soft*0.5, 0.22 + soft*0.5, abs(v))) * (1.0 - smoothstep(0.20, 0.34, abs(u)*(0.7 + 0.8*h.z)));
    acc += m*min(1.0, 0.45/soft) * (0.12 + pow(hash13(id + 29.0), 5.0)*2.6) * (L == 0 ? 1.0 : 1.5);
  }
  return acc;
}

// the sheet, shaded where a ray crosses it
void disk(vec3 p, vec3 dir, float travel, inout vec3 col, inout float trans, inout float depth, float fdot){
  float r = length(p.xz);
  if (r < R_IN-0.3 || r > R_OUT) return;
  float edge = smoothstep(R_IN-0.15, R_IN+0.55, r) * (1.0 - smoothstep(7.8, 14.6, r));
  if (edge <= 0.0) return;
  float H = 0.016 + 0.008*r, mu = max(abs(dir.y), 0.07);
  float fp = pixAng*travel/max(mu, 0.16);                    // how much of the radius one pixel covers
  float phi = atan(p.z, p.x), ph = phi - uSpin;
  const float T = 34.0;
  float a1 = mod(tau, T), a2 = mod(tau + 0.5*T, T);
  float w1 = 1.0 - abs(2.0*a1/T - 1.0), w2 = 1.0 - w1;
  float n = 0.0, fine = 0.0;
  if (w1 > 0.001) { n += w1*(flow(r, ph, 0.0, a1, vec3(0.13,0.57,0.31)) - 0.5); fine += w1*(threads(r, ph, a1, vec3(0.31,0.11,0.77)) - 0.5); }
  if (w2 > 0.001) { n += w2*(flow(r, ph, 0.0, a2, vec3(0.71,0.19,0.83)) - 0.5); fine += w2*(threads(r, ph, a2, vec3(0.53,0.91,0.23)) - 0.5); }
  float nm = sqrt(w1*w1 + w2*w2);
  n = 0.5 + n/nm; fine = 0.5 + fine/nm*(1.0 - smoothstep(0.03, 0.14, fp));
  float fil = smoothstep(0.36, 0.67, n);
  float thread = smoothstep(0.34, 0.68, fine);
  float lane = smoothstep(0.30, 0.52, nz(vec3(r*0.29, 0.37, 0.61)).b);
  vec2 rot = vec2(cos(ph - tau*0.045), sin(ph - tau*0.045));
  float thinGap = smoothstep(0.34, 0.50, nz(vec3(rot*0.12, r*0.62) + 0.63).a);     // narrow dark lanes
  thinGap = mix(thinGap, 0.75, smoothstep(0.05, 0.2, fp));
  float arm = smoothstep(0.30, 0.72, nz(vec3(rot*0.19, r*0.045) + 0.4).g);
  lane *= 0.25 + 0.75*arm;
  float knot = smoothstep(0.66, 0.80, nz(vec3(rot*0.9, r*0.33) + 0.17).r) * fil;
  float cut = (0.25 + 1.5*thread*thread) * (0.22 + 0.78*thinGap);
  float dens = edge * (0.02 + 2.0*fil*fil + 0.12*fil + 0.8*knot) * (0.16 + 0.84*lane) * (0.35 + 0.65*cut);
  float x = R_IN/r;
  float temp = pow(x, 0.74);
  float bright = uGain*pow(x, uFall);
  float beta = sqrt(0.5/max(r-1.0, 0.6));
  vec3 vel = normalize(vec3(-p.z, 0.0, p.x)) * beta;
  float cth = dot(vel, -dir);
  float g = sqrt(1.0 - 1.0/max(r,1.2)) * sqrt(1.0-beta*beta) / (1.0 - cth*uDoppler);
  float boost = pow(g, uBeam);
  float near = 0.30 + 0.70*smoothstep(0.42, 0.80, travel/camDist);    // the edge nearest us is in its own shade
  near = mix(near, 1.0, smoothstep(9.0, 4.0, r));
  float wave = 0.0;
  if (uHop > 0.0 && uHop < 1.0) { float a = wrapA(phi - 6.2831853*uHop - uDipPhi); wave = exp(-a*a*7.0)*sin(3.14159*uHop); }
  vec3 S = gas(temp*mix(1.0, g, 0.85)*(0.86 + 0.30*fil)) * bright * boost * near * (0.04 + 2.3*fil*fil*fil + 0.20*fil + 2.2*knot) * (0.30 + 0.70*lane) * (0.65 + 0.7*arm) * cut;
  S *= (1.0 + 1.6*wave);
  if (uToys > 0.001) S += uToys * glints(r, phi, fp) * gas(min(temp + 0.16, 0.80 + 0.22*smoothstep(4.5, 3.2, r))) * bright*boost*near * 2.6 * (1.0 - smoothstep(9.0, 13.0, r));
  float peak = max(S.r, max(S.g, S.b));
  S *= uGlow / (1.0 + 0.22*max(peak - 1.6, 0.0));           // the hottest gas keeps its threads
  float k = dens*3.6/(0.55 + 0.05*r) * (0.9 + 0.1*x) * (1.0 - 0.88*smoothstep(7.0, 12.0, r));
  float al = 1.0 - exp(-k*(1.77*H/mu)*2.2);
  col += trans * al * S;
  trans *= 1.0 - al;
  if (trans < 0.5 && depth > 9000.0) depth = travel*fdot;
}

// the gap it makes: a little suit in a party hat, y from -0.5 (soles) to 0.62 (bobble)
float ell(vec2 p, vec2 c, vec2 r){ return (length((p-c)/r) - 1.0)*min(r.x, r.y); }
float cap(vec2 p, vec2 a, vec2 b, float r){ vec2 pa = p-a, ba = b-a; float h = clamp(dot(pa,ba)/dot(ba,ba), 0.0, 1.0); return length(pa - ba*h) - r; }
float tri(vec2 p, vec2 a, vec2 b, vec2 c){
  vec2 e0 = b-a, e1 = c-b, e2 = a-c, v0 = p-a, v1 = p-b, v2 = p-c;
  vec2 q0 = v0 - e0*clamp(dot(v0,e0)/dot(e0,e0),0.0,1.0), q1 = v1 - e1*clamp(dot(v1,e1)/dot(e1,e1),0.0,1.0), q2 = v2 - e2*clamp(dot(v2,e2)/dot(e2,e2),0.0,1.0);
  float s = sign(e0.x*e2.y - e0.y*e2.x);
  vec2 d = min(min(vec2(dot(q0,q0), s*(v0.x*e0.y-v0.y*e0.x)), vec2(dot(q1,q1), s*(v1.x*e1.y-v1.y*e1.x))), vec2(dot(q2,q2), s*(v2.x*e2.y-v2.y*e2.x)));
  return -sqrt(d.x)*sign(d.y);
}
float suit(vec2 p){
  float d = ell(p, vec2(0.0,0.06), vec2(0.29,0.185));
  d = min(d, tri(p, vec2(-0.11,0.21), vec2(0.14,0.19), vec2(0.085,0.58)) - 0.004);
  d = min(d, length(p - vec2(0.085,0.578)) - 0.042);
  d = min(d, min(tri(p, vec2(-0.075,-0.09), vec2(0.075,-0.09), vec2(0.135,-0.34)), tri(p, vec2(-0.075,-0.09), vec2(0.135,-0.34), vec2(-0.135,-0.34))) - 0.015);
  d = min(d, min(cap(p, vec2(-0.10,-0.17), vec2(-0.345,-0.235), 0.048), cap(p, vec2(0.10,-0.17), vec2(0.345,-0.235), 0.048)));
  return min(d, min(cap(p, vec2(-0.085,-0.36), vec2(-0.13,-0.49), 0.055), cap(p, vec2(0.085,-0.36), vec2(0.13,-0.49), 0.055)));
}

vec3 starTint(float h){
  return h < 0.18 ? vec3(0.62,0.74,1.0) : h < 0.48 ? vec3(0.86,0.90,1.0) : h < 0.70 ? vec3(1.0,0.96,0.90) : h < 0.88 ? vec3(1.0,0.82,0.58) : vec3(1.0,0.62,0.40);
}
vec3 gJx, gJy; float gArc, gNebK;
// one layer of stars on the direction sphere: at most one star in each cell of a 3D grid
vec3 starLayer(vec3 d, float K, float prob, float amp, float power, float size, float halo){
  vec3 q = d*K, id = floor(q);
  float h = hash13(id + K);
  if (h > prob) return vec3(0.0);
  vec3 rnd = hash33(id*1.7 + K);
  vec3 sp = normalize(id + 0.22 + 0.56*hash33(id + 3.1*K));
  vec3 fc = sp*K - id;                                     // projecting onto the sphere can push a star out of its cell: drop those,
  if (any(lessThan(fc, vec3(0.12))) || any(greaterThan(fc, vec3(0.88)))) return vec3(0.0);   // or their light is cut into blocks
  float ang = length(d - sp);
  float rad = max(pixAng*size, pixAng*0.68);
  if (ang*K < 0.22) {   // screen-space distance: an unresolved star stays a point however the lens stretches the sky around it
    vec3 dl = sp - d; float a11 = dot(gJx,gJx), a12 = dot(gJx,gJy), a22 = dot(gJy,gJy), det = a11*a22 - a12*a12;
    if (det > 1e-18) { float b1 = dot(gJx,dl), b2 = dot(gJy,dl);
      vec2 px = vec2(a22*b1 - a12*b2, a11*b2 - a12*b1)/det; ang = mix(min(length(px)*pixAng, ang*4.0), ang, gArc); }
  }
  float mag = pow(rnd.x, power);
  float fall = 1.0 - smoothstep(0.12, 0.2, ang*K);         // fade before the cell wall
  float core = exp(-ang*ang/(rad*rad)*(1.0 + (1.0-mag)*0.6));
  float glow = halo*mag*exp(-ang/(rad*3.5))*fall;
  return starTint(rnd.y) * amp * (0.06 + mag) * (core + glow);
}

vec3 sky(vec3 d, vec3 dn){
  vec3 c = vec3(0.0008,0.0026,0.0058);
  // a tilted band of dust and gas, with dark lanes
  vec3 bn = normalize(vec3(0.42, 0.86, -0.28));
  float lat = dot(dn, bn);
  vec4 w = nz(dn*0.55 + 0.21);
  vec4 m = nz(dn*1.15 + (w.rgb-0.5)*0.55);
  vec4 f = nz(dn*3.3 + (m.rgb-0.5)*0.35);
  float band = exp(-pow((lat + (w.a-0.5)*0.35)*3.2, 2.0));
  vec4 h = nz(dn*9.0 + (f.rgb-0.5)*0.22);
  float wisp = 1.0 - abs(h.r*2.0 - 1.0);
  float cloud = smoothstep(0.40, 0.86, m.r*0.60 + f.g*0.30 + h.g*0.10) * (0.35 + 1.05*wisp*wisp) * (0.55 + 0.9*smoothstep(0.35,0.70,f.a));
  float lanes = smoothstep(0.40, 0.66, m.b*0.55 + f.r*0.45);
  if (uNebula > 0.5) {
    vec3 tint = mix(vec3(0.004,0.075,0.098), vec3(0.026,0.022,0.092), smoothstep(0.42,0.60,w.g));
    tint = mix(tint, vec3(0.040,0.160,0.170), smoothstep(0.58,0.80,f.b)*0.7);
    tint = mix(tint, vec3(0.110,0.016,0.040), smoothstep(0.60,0.76,m.a)*0.55);
    c += tint * 0.85 * cloud * (0.12 + 0.95*band) * (1.0 - 0.85*lanes*band) * gNebK;
    float far = smoothstep(0.55,0.85, nz(dn*2.1+0.5).g);
    c += vec3(0.004,0.016,0.032) * far * (1.0-band);
  }
  float hole_ = 1.0; float cl = smoothstep(0.38, 0.72, nz(dn*1.6 + 0.31).b); cl *= cl;
  if (voidAng > 0.001) { float ang = acos(clamp(dot(d, normalize(voidDir)), -1.0, 1.0)) + (w.r - 0.5)*voidAng*0.7 + (m.g - 0.5)*voidAng*0.35; hole_ = smoothstep(voidAng*0.62, voidAng*1.05, ang); }
  if (uStars > 0.5 && hole_ > 0.5) {
    float dim = 1.0 - 0.75*lanes*band*step(0.5,uNebula);
    c += starLayer(d, 24.0, 0.05 + 0.22*cl, 4.2, 9.0, 1.1, 0.05);
    c += starLayer(d, 70.0, 0.02 + 0.30*cl, 1.3, 7.0, 0.75, 0.0) * dim;
    c += starLayer(d, 190.0, 0.01 + 0.30*cl*(0.4 + band), 0.34, 5.0, 0.6, 0.0) * dim;
    c += starLayer(d, 420.0, 0.30*cl*band*cloud, 0.10, 3.0, 0.55, 0.0) * dim;
  }
  return c;
}

void main(){
  vec2 frag = gl_FragCoord.xy + cropOff + jitter;
  vec2 ndc = frag/fullRes*2.0 - 1.0 - centre;
  vec3 v = normalize(camF + camR*ndc.x*tanHalf.x + camU*ndc.y*tanHalf.y);
  vec3 p = camPos;
  vec3 col = vec3(0.0); float trans = 1.0;
  float s = dot(p, v), r = length(p);
  vec3 perp = p - v*s; float b = length(perp);
  bool captured = false, escaped = false, nearHit = false;
  float depth = 1e4, fdot = dot(v, camF), b0 = b;
  if (b >= RB) {                                  // never comes close: weak-field bending only
    v = normalize(v - perp/b * (1.0/b)*(1.0 - s/r));
    escaped = true;
  } else if (r > RB) {                            // bend up to the sphere, then jump to it
    float se = -sqrt(RB*RB - b*b);
    float al = (1.0/b)*(se/RB - s/r);
    p += v*(se - s);
    v = normalize(v - perp/b*al);
  }
  if (!escaped) {
    vec3 hv = cross(p, v); float h2 = dot(hv, hv);
    float jit = fract(hash13(vec3(gl_FragCoord.xy, seed)));
    r = length(p);
    vec3 acc = -1.5*h2*p/(r*r*r*r*r);
    float big = uFast > 0.5 ? 2.6 : 1.0;
    float travel = max(dot(p - camPos, camF), 0.0);
    float f0 = p.y - hgt(length(p.xz), atan(p.z, p.x));
    int steps = uFast > 0.5 ? 180 : 640;
    for (int i = 0; i < 640; i++) {
      if (i >= steps) break;
      float dt = clamp(0.085*(r - 0.75), 0.035, 1.6)*big;
      float rc = length(p.xz);
      if (rc < R_OUT + 1.0) dt = min(dt, max((0.05 + 0.02*rc)*big, abs(f0)*0.55));
      if (i == 0) dt *= 0.3 + 0.7*jit;
      v += acc*dt*0.5;
      vec3 pn = p + v*dt;
      float len = length(pn - p);
      float f1 = pn.y - hgt(length(pn.xz), atan(pn.z, pn.x));
      if (uDisk > 0.5 && f0*f1 < 0.0) {
        float k = f0/(f0 - f1); vec3 x = mix(p, pn, k);
        float rx = length(x.xz);
        if (rx > R_IN - 0.3 && rx < R_OUT && dot(x, nearDir) > 0.0) nearHit = true;
        // the surface normal matters when the sheet is folded: use the ray's slope against it
        vec3 dn_ = normalize(pn - p); dn_.y = (f1 - f0)/len; dn_ = normalize(dn_);
        disk(x, dn_, travel + len*k, col, trans, depth, fdot);
      }
      travel += len; f0 = f1;
      p = pn; r = length(p);
      acc = -1.5*h2*p/(r*r*r*r*r);
      v += acc*dt*0.5;
      if (r < 1.02) { captured = true; break; }
      if (r > RB && dot(p, v) > 0.0) { escaped = true; break; }
      if (trans < 0.004) break;
    }
    if (escaped) {
      v = normalize(v);
      float s2 = dot(p, v); vec3 pp = p - v*s2; float b2 = max(length(pp), 0.5);
      v = normalize(v - pp/b2 * (1.0/b2)*(1.0 - s2/r));
    }
  }
  // How strongly the sky is bent. Full near the shadow; eased off far away, where the true weak-field bending (the Einstein
  // radius here is about 14 degrees) turned the whole background into concentric streaks. An art choice, not physics.
  vec3 v0 = normalize(camF + camR*ndc.x*tanHalf.x + camU*ndc.y*tanHalf.y);
  float far = smoothstep(4.0, 12.0, b);
  vec3 vs = normalize(mix(v0, v, 1.0 - 0.45*far));
  vec3 vn = normalize(mix(v0, v, 0.12 + 0.88*exp(-max(b-2.6, 0.0)/2.2)));
  vs = skyM*vs; vn = skyM*vn;
  gNebK = 0.30 + 0.70*smoothstep(3.5, 12.0, b);
  gJx = dFdx(vs); gJy = dFdy(vs); gArc = 1.0 - smoothstep(3.0, 7.5, b);
  if (escaped && !captured) col += trans * (uProbe > 0.5 ? vec3(1.0) : uSky > 0.5 ? sky(vs, vn) : vec3(0.0));
  float wd = camDist*pixAng*0.8;
  float ring = exp(-pow((b0 - 2.62)/wd, 2.0));
  if (ring > 0.001 && uDisk > 0.5) { float side = 0.5 - 0.5*clamp(dot(normalize(camPos + v0*camDist), camR)*1.2, -1.0, 1.0); col += trans*ring*gas(0.82)*(0.25 + 0.9*(1.0 - side))*uGlow*0.9; }
  if (gapOpen > 0.001 && nearHit) {
    vec2 q = vec2((ndc.x - gapC.x)*0.5625, ndc.y - gapC.y)/(gapSize*(0.3 + 0.7*gapOpen));
    float d = suit(q), px = 2.0/(fullRes.y*gapSize);
    float inside = 1.0 - smoothstep(-px, px, d);
    col *= 1.0 - inside*gapOpen;
    if (d > -px) col += gas(0.86) * (exp(-max(d, 0.0)/0.011)*2.6 + exp(-max(d, 0.0)/0.07)*0.55) * gapOpen*uGlow * (1.0 - inside);
    if (inside > 0.5) depth = 1e4;
  }
  outColor = vec4(col, depth);
}`;

export function makeHole(T, noiseTex, atlasTex) {
  THREE = T;
  const u = {
    noise: { value: noiseTex }, atlas: { value: atlasTex }, fullRes: { value: new THREE.Vector2() }, cropOff: { value: new THREE.Vector2() }, jitter: { value: new THREE.Vector2() },
    centre: { value: new THREE.Vector2() }, tanHalf: { value: new THREE.Vector2() }, camPos: { value: new THREE.Vector3() }, camR: { value: new THREE.Vector3() },
    camU: { value: new THREE.Vector3() }, camF: { value: new THREE.Vector3() }, tau: { value: 0 }, pixAng: { value: 0.001 }, seed: { value: 0 },
    uDisk: { value: 1 }, uSky: { value: 1 }, uStars: { value: 1 }, uNebula: { value: 1 }, uDoppler: { value: 1 }, uProbe: { value: 0 },
    uPal: { value: 0 }, uToys: { value: 0 }, uBeam: { value: 1.0 }, uFall: { value: 2.9 }, uGain: { value: 4.6 }, lodBase: { value: 2 }, voidDir: { value: new THREE.Vector3(0, 1, 0) }, voidAng: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: FS, uniforms: u, depthTest: false, depthWrite: false });
  const scene = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false; scene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const probe = new Uint16Array(4);
  return {
    u,
    // drawn in tiles, with a read-back after each, so that no single GPU submission runs long (Windows resets the device at ~2 s)
    draw(renderer, target, tile = 270) {
      const w = target.width, h = target.height;
      const auto = renderer.autoClear; renderer.autoClear = false;
      for (let y = 0; y < h; y += tile) for (let x = 0; x < w; x += tile) {
        target.scissorTest = true; target.scissor.set(x, y, Math.min(tile, w - x), Math.min(tile, h - y));
        renderer.setRenderTarget(target); renderer.render(scene, cam);
        renderer.readRenderTargetPixels(target, x, y, 1, 1, probe);
      }
      target.scissorTest = false; renderer.autoClear = auto;
    },
  };
}

export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const N = 128;
export function noiseVolume(T, seed = 7) {
  THREE = T;
  const sum = new Float32Array(N * N * N * 4);
  for (let ch = 0; ch < 4; ch++) {
    const R = rng(seed + ch * 101);
    let amp = 0.5;
    for (const cells of [4, 8, 16, 32]) {
      const L = new Float32Array(cells ** 3); for (let i = 0; i < L.length; i++) L[i] = R();
      const step = N / cells, i0 = new Int32Array(N), i1 = new Int32Array(N), f = new Float32Array(N);
      for (let x = 0; x < N; x++) { const u = x / step, k = Math.floor(u), r = u - k; i0[x] = k % cells; i1[x] = (k + 1) % cells; f[x] = r * r * (3 - 2 * r); }
      let o = ch;
      for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) {
        const a = (i0[z] * cells + i0[y]) * cells, b = (i0[z] * cells + i1[y]) * cells, c = (i1[z] * cells + i0[y]) * cells, d = (i1[z] * cells + i1[y]) * cells, fy = f[y], fz = f[z];
        for (let x = 0; x < N; x++, o += 4) {
          const p = i0[x], q = i1[x], fx = f[x];
          const A = L[a + p] + (L[a + q] - L[a + p]) * fx, B = L[b + p] + (L[b + q] - L[b + p]) * fx, C = L[c + p] + (L[c + q] - L[c + p]) * fx, D = L[d + p] + (L[d + q] - L[d + p]) * fx;
          const E = A + (B - A) * fy, F = C + (D - C) * fy;
          sum[o] += amp * (E + (F - E) * fz);
        }
      }
      amp *= 0.55;
    }
  }
  // stretch each channel to mean 0.5, standard deviation 0.17
  const data = new Uint8Array(sum.length);
  for (let ch = 0; ch < 4; ch++) {
    let m = 0, m2 = 0; const n = N * N * N;
    for (let i = ch; i < sum.length; i += 4) { m += sum[i]; m2 += sum[i] * sum[i]; }
    m /= n; const sd = Math.sqrt(m2 / n - m * m);
    for (let i = ch; i < sum.length; i += 4) data[i] = Math.max(0, Math.min(255, Math.round((0.5 + (sum[i] - m) / sd * 0.17) * 255)));
  }
  const tex = new THREE.Data3DTexture(data, N, N, N);
  tex.format = THREE.RGBAFormat; tex.type = THREE.UnsignedByteType; tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping; tex.unpackAlignment = 1; tex.needsUpdate = true;
  return { tex, data, N };
}

/* the twelve things of props.js, front on, white on black, in a 4 x 3 sheet */
export function toyAtlas(T, renderer, cell = 128) {
  const rt = new T.WebGLRenderTarget(cell * 4, cell * 3, { generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, samples: 4 });
  const scene = new T.Scene(), cam = new T.OrthographicCamera(0, 4, 3, 0, -5, 5), white = new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide });
  buildProps(T, 1).forEach((p, k) => { const m = new T.Mesh(p.geo, white); m.scale.setScalar(0.92); m.position.set((k % 4) + 0.5, Math.floor(k / 4) + 0.5, 0); scene.add(m); });
  const old = renderer.getRenderTarget(); renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(old);
  return rt.texture;
}
