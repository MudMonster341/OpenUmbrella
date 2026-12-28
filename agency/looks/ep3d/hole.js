/* The hole of episode 1: a light-bending (Schwarzschild, rs = 1) black hole with a thin disk in y = 0, built on ../space3d/blackhole.js
   (copied, the original untouched; no jet). Up close the disk is lost, loved things. Output is linear HDR, for the post in hole_test.html.

   noiseVolume(THREE) -> { tex }
   buildRayHole(THREE, renderer, { noise, count = 2600, dive = true }) -> { set(pose), render(target, cam, sample), heightAt, u }
     cam    { pos:[x,y,z], target:[x,y,z], roll, vfov, centre:[ndcx,ndcy] }     units rs, angles radians
     sample { jitter:[px,px], seed, fullW, fullH, crop:[x, yFromBottom] }
     render() writes the ray-traced picture into `target` (which needs a depth buffer) and then the instanced things over it,
     hidden where the disk is in front of them.
   set(pose), all optional, pure:
     t, spin, tilt, cock {dir, amount}, dip, dipDir (azimuth from +Z), droop, lift, crown 0..1, hop 0..1, glow (1),
     gap {open 0..1, centre:[screen ndcx,ndcy], size}   the suit-shaped hole in the near sheet; 0.60 x size of the frame wide, 0.51 x size of it high (suit as cast.js builds it)
     whip 0..1  the flick: a sharp bright wave running once round; joy 0..1  delight: a warm swell of light from inside
     Events, pure functions of t (seconds): flick: at, or {at, dir}  (0.66 s)   delight: at (2 s)   sulk: at, or {at, dur} (dur 2.4)
     gap: {at, centre, size} opens from a slit in 0.8 s (or open 0..1, linear)   crown: {at} bursts from nothing in 0.38 s
     Depth blur of the near things needs sub-samples with jitter and a different seed each.
     crown 0..1  eight streams of light and things drawn up off the near sheet (the disk is not folded)
     exact 1 -> small steps near the sheet, as a reference for the cheaper march
     still 0..1 with stillAt (clock of the freeze), toys (1), pal (0 gold, 1 rose mood), void {dir (world), ang radians}
     fast true -> the rough-film mode: a third of the steps, longer steps, no near-field things (use one sample)
   The starless patch has no stars and nothing else changed. */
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
uniform float uSulk, uGapT, uWhip, uJoy, uClose, uExact, uBeam, uFall, uGain, uGlow, uSpin, uDip, uDipPhi, uDroop, uLift,  uHop, uFast, gapOpen, gapSize, camDist;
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
  if (uHop > 0.0 && uHop < 1.0) { float a = wrapA(phi - 6.2831853*uHop - uDipPhi); h += 0.5*exp(-a*a*7.0)*sin(3.14159*uHop)*smoothstep(3.5, 6.0, r); }
  if (uWhip > 0.0 && uWhip < 1.0) { float a = wrapA(phi - uDipPhi - 6.2831853*uWhip - 0.22*(r - 6.0)); h += 0.7*exp(-a*a*(a > 0.0 ? 60.0 : 7.0))*sin(a*7.0 + 1.3)*sin(3.14159*uWhip)*smoothstep(3.2, 6.0, r); }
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
    acc += m*min(1.0, 0.45/soft)*smoothstep(0.004, 0.035, fp) * (0.12 + pow(hash13(id + 29.0), 5.0)*2.6) * (L == 0 ? 1.0 : 1.5);
  }
  return acc;
}

float gapD = 9.0, gapSide = 1.0;
float opening(vec2 q);

// the sheet, shaded where a ray crosses it
void disk(vec3 p, vec3 dir, float travel, inout vec3 col, inout float trans, inout float depth, float fdot){
  float r = length(p.xz);
  if (r < R_IN-0.3 || r > R_OUT) return;
  float swell = gapOpen*smoothstep(-0.2, 0.7, dot(normalize(p.xz), nearDir.xz));
  float re = r - swell*max(r - 3.6, 0.0)*0.55;             // radius as the gas feels it
  float edge = smoothstep(R_IN-0.15, R_IN+0.55, r) * (1.0 - smoothstep(7.8, 14.6, re));
  if (edge <= 0.0) return;
  float H = 0.016 + 0.008*r, mu = max(abs(dir.y), 0.07);
  float fp = pixAng*travel/max(mu, 0.16);                    // how much of the radius one pixel covers
  float phi = atan(p.z, p.x), ph = phi - uSpin;
  float rim = 0.0;
  if (gapOpen > 0.001 && swell > 0.01) { rim = exp(-max(gapD, 0.0)/0.05)*gapOpen; r += gapOpen*gapSide*1.3*exp(-max(gapD, 0.0)/0.16); re = r - swell*max(r - 3.6, 0.0)*0.55; }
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
  float cut = (0.55 + 1.0*thread*thread) * (0.42 + 0.58*thinGap);
  float dens = edge * (0.02 + 2.0*fil*fil + 0.12*fil + 0.8*knot) * (0.16 + 0.84*lane) * (0.45 + 0.55*cut);
  float x = R_IN/re;
  float temp = pow(x, 0.74);
  float bright = uGain*pow(x, uFall);
  float beta = sqrt(0.5/max(r-1.0, 0.6));
  vec3 vel = normalize(vec3(-p.z, 0.0, p.x)) * beta;
  float cth = dot(vel, -dir);
  float g = sqrt(1.0 - 1.0/max(r,1.2)) * sqrt(1.0-beta*beta) / (1.0 - cth*uDoppler);
  float boost = pow(g, uBeam);
  float near = 0.45 + 0.55*smoothstep(0.42, 0.80, travel/camDist);    // the edge nearest us is in its own shade
  near = mix(near, 1.0, max(smoothstep(9.0, 4.0, r), swell));
  float wave = 0.0;
  if (uHop > 0.0 && uHop < 1.0) { float a = wrapA(phi - 6.2831853*uHop - uDipPhi); wave = exp(-a*a*7.0)*sin(3.14159*uHop); }
  vec3 S = gas(temp*mix(1.0, g, 0.85)*(0.86 + 0.30*fil)) * bright * boost * near * (0.04 + 2.3*fil*fil*fil + 0.20*fil + 2.2*knot) * (0.30 + 0.70*lane) * (0.65 + 0.7*arm) * cut;
  S *= (1.0 + 1.6*wave);
  if (uWhip > 0.0 && uWhip < 1.0) { float a = wrapA(phi - uDipPhi - 6.2831853*uWhip - 0.22*(r - 6.0)); float hd = exp(-a*a*(a > 0.0 ? 60.0 : 2.2))*smoothstep(0.0, 0.12, uWhip)*smoothstep(1.0, 0.85, uWhip); S *= 1.0 + 6.0*hd; S += hd*gas(0.84)*(0.5 + 2.6*thread*thread)*smoothstep(3.0, 4.5, r)*2.2; }
  if (uJoy > 0.0) { float in_ = exp(-max(r - 3.0, 0.0)/2.6); S = S*(1.0 + uJoy*1.6*in_) + uJoy*gas(0.62 + 0.3*in_)*(0.10 + 0.55*in_)*(0.35 + fil); }
  float nearK = uClose*smoothstep(6.0, 7.2, r)*(1.0 - smoothstep(10.2, 11.8, r));
  if (nearK > 0.001) {                                     // near to: fine burning rows along the orbit, and embers in the dark between
    float c_ = cos(ph), s_ = sin(ph);
    float rowA = nz(vec3(c_*1.3, s_*1.3, r*0.93)).r, rowB = nz(vec3(c_*3.1, s_*3.1, r*2.9) + 0.37).g;
    float hot_ = smoothstep(0.50, 0.72, rowB)*(0.25 + 1.5*smoothstep(0.40, 0.70, rowA));
    vec3 fire_ = gas(0.30 + 0.34*hot_*0.7)*(0.012 + 0.55*hot_*hot_);
    S = mix(S, fire_, nearK*0.92);
  }
  S += rim*gas(min(temp + 0.25, 0.86))*(0.06 + 2.2*thread*thread*fil)*1.1;     // lit from behind, along its own threads
  if (uToys > 0.001) S += uToys * glints(r, phi, fp) * gas(min(temp + 0.16, 0.80 + 0.22*smoothstep(4.5, 3.2, r))) * bright*boost*near * 2.6 * (1.0 - smoothstep(9.0, 13.0, r));
  S = mix(S, dot(S, vec3(0.3,0.55,0.15))*vec3(0.95, 0.15, 0.11), uSulk*0.85);
  float peak = max(S.r, max(S.g, S.b));
  S *= uGlow / (1.0 + 0.22*max(peak - 1.6, 0.0));           // the hottest gas keeps its threads
  float k = (dens + rim*0.25)*8.5/(0.55 + 0.05*r) * (0.9 + 0.1*x) * (1.0 - 0.65*smoothstep(8.0, 13.0, re));
  float al = max(1.0 - exp(-k*(1.77*H/mu)*2.2), 0.93*nearK);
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
float smin(float a, float b){ float h = clamp(0.5 + 0.5*(b - a)/0.045, 0.0, 1.0); return mix(b, a, h) - 0.045*h*(1.0 - h); }
float suit(vec2 p){
  float d = ell(p, vec2(0.0,0.07), vec2(0.265,0.205));
  d = smin(d, tri(p, vec2(-0.135,0.235), vec2(0.105,0.25), vec2(0.052,0.485)) - 0.008);
  d = smin(d, length(p - vec2(0.054,0.492)) - 0.038);
  d = smin(d, min(tri(p, vec2(-0.115,-0.10), vec2(0.115,-0.10), vec2(0.185,-0.39)), tri(p, vec2(-0.115,-0.10), vec2(0.185,-0.39), vec2(-0.185,-0.39))) - 0.022);
  d = smin(d, min(cap(p, vec2(-0.14,-0.17), vec2(-0.27,-0.27), 0.040), cap(p, vec2(0.14,-0.17), vec2(0.27,-0.27), 0.040)));
  d = smin(d, min(length(p - vec2(-0.297,-0.297)) - 0.070, length(p - vec2(0.297,-0.297)) - 0.070));
  return smin(d, min(cap(p, vec2(-0.095,-0.41), vec2(-0.105,-0.445), 0.062), cap(p, vec2(0.095,-0.41), vec2(0.105,-0.445), 0.062)));
}
/* it opens from a slit: the sides are pushed apart, the hat rises last */
float opening(vec2 q){
  float t = uGapT, wb = mix(0.03, 1.0, smoothstep(0.08, 0.80, t)), wh = mix(0.03, 1.0, smoothstep(0.62, 1.0, t));
  float w = mix(wb, wh, smoothstep(0.17, 0.30, q.y)), tall = mix(0.55, 1.0, smoothstep(0.0, 0.35, t));
  float d = suit(vec2(q.x/w, q.y/tall))*min(1.0, w*1.5 + 0.1);
  return max(d, q.y - mix(0.21, 0.60, smoothstep(0.55, 1.0, t)));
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
    c += starLayer(d, 70.0, 0.04 + 0.34*cl, 1.5, 6.0, 0.75, 0.0) * dim;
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
  vec2 gq = vec2((ndc.x + centre.x - gapC.x)*0.5625, ndc.y + centre.y - gapC.y)/gapSize;
  if (gapOpen > 0.001) { gapD = opening(gq) + (nz(vec3(gq.x*1.9, gq.y*1.9, tau*0.015)).g - 0.5)*0.022; gapSide = clamp(gq.y*4.0, -1.0, 1.0); }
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
    bool bent = abs(uDip) + abs(uDroop) + abs(uLift) > 0.001 || (uHop > 0.0 && uHop < 1.0) || (uWhip > 0.0 && uWhip < 1.0);
    for (int i = 0; i < 640; i++) {
      if (i >= steps) break;
      float dt = clamp(0.085*(r - 0.75), 0.035, 1.6)*big;
      float rc = length(p.xz);
      if (rc < R_OUT + 1.0) {
        if (bent) dt = min(dt, max((0.06 + 0.025*rc)*big, abs(f0)*0.55));
        else if (uExact > 0.5) dt = min(dt, max(0.05 + 0.02*rc, abs(f0)*0.55));
      }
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
  float wd = camDist*pixAng*0.55;
  float ring = exp(-pow((b0 - 2.615)/wd, 2.0));
  if (ring > 0.001 && uDisk > 0.5) {
    vec3 toHole = normalize(-camPos), off = v0 - toHole*dot(v0, toHole);
    vec2 dir2 = normalize(vec2(dot(off, camR), dot(off, camU)) + 1e-6);
    float side = smoothstep(-1.0, 1.0, dir2.x);
    float vary = nz(vec3(dir2*0.42, tau*0.006) + 0.27).r;
    col += trans*ring*gas(0.74 + 0.2*side)*uGlow*(0.06 + 1.0*side*side + 0.9*smoothstep(0.45, 0.75, vary));
  }
  if (gapOpen > 0.001 && nearHit) {                         // the opening itself: dark, a few faint stars, no drawn line
    float inside = (1.0 - smoothstep(-0.022, 0.014, gapD)) * smoothstep(0.0, 0.07, uGapT);
    vec3 dark = vec3(0.0009, 0.0006, 0.0008) + vec3(0.10, 0.12, 0.18)*step(0.9965, hash13(vec3(floor(frag/fullRes.y*240.0), 3.0)))*smoothstep(0.5, 0.0, length(fract(frag/fullRes.y*240.0) - 0.5));
    col = mix(col, dark, inside);
    col += gas(0.70)*exp(-max(gapD, 0.0)/0.028)*(1.0 - inside)*gapOpen*uGlow*0.20*(0.4 + 1.2*nz(vec3(gq.x*0.7, gq.y*9.0, tau*0.02)).r);
    if (inside > 0.5) depth = 1e4;
  }
  outColor = vec4(col, depth);
}`;

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/* the events, all pure functions of the film's clock */
const RAD = Math.PI / 180;
const at = (e) => (typeof e === 'number' ? { at: e } : e);
export function moodsAt(p) {
  const t = p.t ?? 0, m = { glow: 1, droop: 0, roll: 0, joy: 0, whip: 0, sulk: 0, extra: 0 };
  if (p.flick !== undefined) {                       // the ring jerks over 12 degrees, one bright wave round in 0.5 s, and back
    const e = at(p.flick), x = t - e.at;
    m.roll += (e.dir ?? 1) * 12 * RAD * smooth(0, 0.12, x) * (1 - smooth(0.40, 0.66, x));
    if (x > 0 && x < 0.5) m.whip = x / 0.5;
  }
  if (p.delight !== undefined) {                     // two warm pulses a second apart, and it spins faster (2 s)
    const x = t - at(p.delight).at;
    for (const c of [0.5, 1.5]) {
      const u = clamp(x - c, -0.5, 0.5), P = Math.cos(Math.PI * u) ** 2;
      m.joy += 1.2 * P; m.glow *= 1 + 0.35 * P; m.roll += 3 * RAD * P; m.extra += 3.0 * ((u + 0.5) / 2 + Math.sin(2 * Math.PI * u) / (4 * Math.PI));
    }
  }
  if (p.sulk !== undefined) {                        // slows, dims, sags; dur seconds in all
    const e = at(p.sulk), x = t - e.at, dur = e.dur ?? 2.4, env = (y) => smooth(0, 0.55, y) * (1 - smooth(dur - 0.55, dur, y)), s = env(x);
    m.sulk = s; m.glow *= 1 - 0.55 * s; m.droop = 0.34 * s; m.roll -= 7 * RAD * s;
    const end = clamp(x, 0, dur); for (let i = 0; i < 32; i++) m.extra -= 0.85 * env((i + 0.5) / 32 * end) * end / 32;
  }
  return m;
}
export const gapAt = (p) => (p.gap?.at !== undefined ? clamp(((p.t ?? 0) - p.gap.at) / 0.8) : clamp(p.gap?.open ?? 0));
const BURST_AT = [[-0.70, 0.20], [-0.36, 0.38], [-0.70, 0.55], [-0.30, 0.70], [0.01, 0.52], [0.34, 0.27], [0.70, 0.40], [0.36, 0.62], [0.69, 0.75], [0.02, 0.85]];   // screen ndc of the ten
export const BED_AT = [0, 0, 8.6];                      // where, on the near sheet, the close bed of things lies

const TOY_VS = `attribute float lit, mat, ao, thread; attribute vec3 tint, hull; varying vec3 vN, vH, vP, vCore, vTint, vUp, vO; varying float vR, vLit, vThread, vMat, vAo;
  void main(){ vec4 mv = modelViewMatrix * instanceMatrix * vec4(position,1.0); vP = mv.xyz; vO = position; vLit = lit; vTint = tint; vThread = thread; vMat = mat; vAo = ao;
    mat3 nm = normalMatrix * mat3(instanceMatrix); vN = normalize(nm * normal); vH = normalize(nm * hull); vUp = normalize(mat3(viewMatrix) * vec3(0.0,1.0,0.0));
    vCore = (viewMatrix * vec4(0.0,0.0,0.0,1.0)).xyz; vR = length(instanceMatrix[3].xz);
    gl_Position = projectionMatrix * mv; }`;
const TOY_FS = `uniform float glow, pal; varying vec3 vN, vH, vP, vCore, vTint, vUp, vO; varying float vR, vLit, vThread, vMat, vAo;
  float h3(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z); }
  /* what a thing near the lens is made of: warm light from the fire below, a thin cool rim from above */
  vec3 stuff(vec3 n, vec3 v, vec3 hot){
    int m = int(vMat + 0.5); vec3 p = vO, up = vUp;
    float edge = smoothstep(0.03, 0.22, 1.0 - abs(dot(normalize(vH), n)));            // hard corners and rims
    float big = vn(p*7.0), fine = vn(p*23.0), grit = vn(p*61.0);
    vec3 base = vTint, cream = vec3(0.72,0.58,0.36); float gloss = 0.3, metal = 0.0, fuzz = 0.0;
    if (m == 1) {                                  // stitched cloth
      base = mix(vTint, cream, step(0.3, vLit)*0.85);
      base *= 0.72 + 0.34*vn(p*95.0) + 0.22*fine;
      float seam = (1.0 - smoothstep(0.006, 0.010, abs(p.x))) * step(fract(p.y*34.0), 0.6);
      vec2 b_ = (p.xy - vec2(0.0,-0.17))/vec2(0.135,0.16); float ring = (1.0 - smoothstep(0.05, 0.09, abs(length(b_) - 1.0))) * step(fract(atan(b_.y,b_.x)*4.2), 0.55) * step(0.0, p.z);
      float patch_ = (1.0 - step(1.0, length(b_))) * step(0.0, p.z);
      base = mix(base, base*1.35 + 0.02, patch_*0.6);
      base = mix(base, vec3(0.9,0.78,0.55)*(1.0 - 0.6*step(0.5, vTint.r + vTint.g*0.0 + 0.0)), max(seam, ring));
      gloss = 0.02; fuzz = 1.0;
    } else if (m == 2) {                           // chrome, or brass
      base = vTint.r > 0.6 ? vec3(0.92,0.62,0.22) : vec3(0.78,0.80,0.84); metal = 1.0; gloss = 0.75 + 0.2*big - 0.25*step(0.72, fine);
    } else if (m == 3) {                           // printed paper
      vec2 q = vec2(p.x + p.y, p.x - p.y)*9.0;
      float chk = step(0.5, fract(q.x*0.5)) , dots = 1.0 - smoothstep(0.16, 0.22, length(fract(q) - 0.5));
      base = mix(cream*1.05, vTint, max(chk*0.9, dots));
      base = mix(base, vTint*0.6, step(0.3, vLit)*0.8);
      base *= 0.86 + 0.2*grit + 0.1*big; gloss = 0.05;
    } else if (m == 4) { base = vec3(0.012,0.009,0.008); gloss = 0.95; }
    else if (m == 5) { base = vec3(0.82,0.74,0.55)*(0.9 + 0.12*fine) * (1.0 - 0.18*step(0.7, big)*step(0.55, grit)); gloss = 0.6; }
    else {                                         // painted wood or tin, and glazed china
      base = mix(vTint, cream, step(0.3, vLit));
      if (m == 8) base = mix(vec3(0.23,0.078,0.022) + vTint*0.10, cream*0.75, step(0.6, vLit));   // worn leather, pale laces
      float grain = m == 6 ? 0.5 + 0.5*sin(p.x*70.0 + p.z*40.0 + vn(p*vec3(5.0,2.0,5.0))*9.0) : 0.5;
      base *= (m == 6 ? 0.82 + 0.3*grain : 0.9 + 0.18*big);
      float chip = smoothstep(0.73, 0.76, big*0.16 + fine*0.48 + grit*0.28 + edge*0.13);
      if (m == 7) { base = mix(base, cream*1.1, (1.0 - step(0.035, abs(p.y - 0.04)))*0.9); chip = smoothstep(0.72, 0.76, fine*0.6 + grit*0.4 + edge*0.25); }
      vec3 under = (m == 7 ? vec3(0.62,0.50,0.34) : vec3(0.30,0.17,0.075)) * (0.65 + 0.7*grain*grit);
      base = mix(base, under, chip);
      gloss = (m == 7 ? 0.88 : 0.45) * (1.0 - 0.8*chip) * (0.6 + 0.7*vn(p*11.0 + 3.0));
    }
    vec3 L = normalize(-up + vec3(-0.35, 0.0, 0.85));                                  // the fire, under and a little towards us
    float nl = dot(n, L), dif = max((nl + 0.25)/1.25, 0.0), ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float fill = max(dot(n, normalize(vec3(0.5, 0.35, 0.8))), 0.0);
    float spec = pow(max(dot(n, normalize(L + v)), 0.0), mix(6.0, 110.0, gloss*gloss)) * gloss;
    float spec2 = pow(max(dot(n, normalize(normalize(up + vec3(0.3,0.0,0.5)) + v)), 0.0), mix(8.0, 140.0, gloss*gloss)) * gloss;
    float rimUp = pow(1.0 - ndv, 3.0) * smoothstep(-0.15, 0.65, dot(n, up)), rimDn = pow(1.0 - ndv, 3.0) * smoothstep(0.0, 0.8, -dot(n, up));
    vec3 c = base*(vec3(1.0,0.66,0.34)*dif*0.90 + vec3(0.34,0.36,0.42)*fill*0.42 + vec3(0.040,0.026,0.030));
    c += vec3(1.0,0.72,0.38)*spec*1.2 + vec3(0.55,0.70,1.0)*spec2*0.45;
    if (metal > 0.5) {                             // a mirror: the gold gas below, the cold dark above, a hard line between
      vec3 rf = reflect(-v, n); float y = dot(rf, up) + 0.18*(big - 0.5);
      vec3 env = mix(vec3(1.0,0.50,0.10)*(0.55 + 0.8*smoothstep(-0.7,-0.1,y)), vec3(0.012,0.016,0.032), smoothstep(-0.10, 0.02, y));
      env += vec3(1.0,0.86,0.6)*1.3*exp(-pow((y + 0.14)*11.0, 2.0)) + vec3(0.20,0.34,0.70)*smoothstep(0.35, 0.95, y);
      c = base*env*(0.55 + 0.45*gloss) + vec3(1.0,0.8,0.5)*spec*1.6 + base*0.03;
    }
    c += base*fuzz*pow(1.0 - ndv, 1.6)*vec3(0.9,0.55,0.30)*0.55;
    c *= (0.22 + 0.78*vAo)*glow;
    c += (vec3(0.26,0.50,1.0)*rimUp*0.85 + vec3(1.0,0.40,0.06)*rimDn*0.9) * (0.4 + 0.6*vAo)*glow;
    return c;
  }
  void main(){ vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; vec3 v = normalize(-vP), L = normalize(vCore - vP);
    float heat = clamp(pow(3.0/vR, 1.15), 0.0, 1.0);
    float face = max(dot(n, L), 0.0), rim = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 2.5);
    vec3 hot = mix(mix(vec3(0.55,0.055,0.012), vec3(1.0,0.42,0.06), smoothstep(0.2,0.55,heat)), vec3(1.0,0.82,0.52), smoothstep(0.55,0.95,heat));
    if (pal > 0.5) hot = mix(vec3(0.45,0.03,0.14), vec3(1.0,0.5,0.55), heat);
    if (vThread < -1.5) { gl_FragColor = vec4(stuff(n, v, hot)*0.82 + vec3(1.0,0.45,0.07)*rim*0.55*glow, 1.0); return; }   // thrown up by the burst: its own colours
    if (vThread < -0.5) {                          // holding the edge of the opening: full colour, a gold lip from the fire behind
      float under = max(-n.y, 0.0); vec3 c = stuff(n, v, hot)*(0.62 + 0.28*max(n.y, 0.0)) + (vec3(1.0,0.34,0.035)*(1.1*under + 0.9*rim*(0.4 + under)) + vec3(1.0,0.62,0.18)*rim*0.3)*glow; gl_FragColor = vec4(c, 1.0); return; }
    float close_ = smoothstep(3.4, 1.5, -vP.z);
    vec3 c = vec3(0.008,0.003,0.002) + hot * (face*face*1.1 + rim*(0.10 + 1.6*face) + vLit*0.05) * (0.30 + 1.2*heat) * glow;
    vec3 paint = mix(vTint, vec3(0.80,0.66,0.40), vLit);
    c += paint * vec3(1.0,0.78,0.52) * 0.4 * smoothstep(7.0, 2.0, -vP.z) * max(dot(n, normalize(vec3(-0.45,0.55,0.70))), 0.0) * glow;
    c = mix(c, hot*0.035, smoothstep(5.0, 22.0, -vP.z));                          // the haze of the disk, by depth
    if (close_ > 0.001) c = mix(c, stuff(n, v, hot), close_);
    c += hot * max(vThread, 0.0) * (0.55 + 0.9*rim) * glow;                        // far off each one is a thread of the fire
    gl_FragColor = vec4(c, 1.0); }`;
const TINTS = [[0.11, 0.22, 0.38], [0.70, 0.58, 0.36], [0.46, 0.045, 0.028], [0.055, 0.22, 0.11]];
export function buildRayHole(T, renderer, opts = {}) {
  THREE = T;
  const noiseTex = opts.noise ?? noiseVolume(T).tex;
  const V = (a) => new T.Vector3(...a);
  const u = {};
  for (const [k, v] of Object.entries({ tau: 0, pixAng: 0.001, seed: 0, uDisk: 1, uSky: 1, uStars: 1, uNebula: 1, uDoppler: 1, uProbe: 0, uPal: 0, uToys: 1, uBeam: 1.0, uFall: 2.9, uGain: 6.2,
    uGlow: 1, uSpin: 0, uExact: 0, uSulk: 0, uGapT: 1, uWhip: 0, uJoy: 0, uClose: 0, uDip: 0, uDipPhi: Math.PI / 2, uDroop: 0, uLift: 0, uHop: 0, uFast: 0, gapOpen: 0, gapSize: 0.52, camDist: 25, voidAng: 0 })) u[k] = { value: v };
  u.noise = { value: noiseTex };
  for (const k of ['fullRes', 'cropOff', 'jitter', 'centre', 'tanHalf', 'gapC']) u[k] = { value: new T.Vector2() };
  for (const k of ['camPos', 'camR', 'camU', 'camF', 'nearDir']) u[k] = { value: new T.Vector3() };
  u.voidDir = { value: new T.Vector3(0, 1, 0) }; u.skyM = { value: new T.Matrix3() };
  const mat = new T.ShaderMaterial({ glslVersion: T.GLSL3, vertexShader: VS, fragmentShader: FS, uniforms: u, depthTest: false, depthWrite: false });
  const flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), mat); quad.frustumCulled = false; const qs = new T.Scene(); qs.add(quad);
  // the picture plus, in alpha, the distance of the first solid gas: written back as depth so that things can pass behind it
  const blit = new T.ShaderMaterial({ glslVersion: T.GLSL3, depthTest: true, depthWrite: true, depthFunc: T.AlwaysDepth, uniforms: { tex: { value: null }, nf: { value: new T.Vector2(0.02, 200) } },
    vertexShader: VS, fragmentShader: `precision highp float; uniform sampler2D tex; uniform vec2 nf; out vec4 o;
      void main(){ vec4 c = texelFetch(tex, ivec2(gl_FragCoord.xy), 0); o = vec4(c.rgb, 1.0); float z = clamp(c.a, nf.x, nf.y);
        float d = (nf.y + nf.x)/(nf.y - nf.x) - 2.0*nf.y*nf.x/((nf.y - nf.x)*z); gl_FragDepth = c.a > 9000.0 ? 1.0 : d*0.5 + 0.5; }` });
  const bq = new T.Mesh(new T.PlaneGeometry(2, 2), blit); bq.frustumCulled = false; const bs = new T.Scene(); bs.add(bq);
  let holeRT = null;

  /* the things riding the disk: scattered ones, rows along the filaments where we dive, riders of the crown, holders of the gap */
  const R = rng(21), props = buildProps(T, 0), fineProps = buildProps(T, 1), heroProps = buildProps(T, 2), midProps = buildProps(T, 3), count = opts.count ?? 2600;
  const toyU = { glow: { value: 1 }, pal: { value: 0 } };
  const toyMat = new T.ShaderMaterial({ vertexShader: TOY_VS, fragmentShader: TOY_FS, uniforms: toyU, side: T.DoubleSide });
  const toys = new T.Scene();
  const family = (items, geos) => geos.map((p, k) => {
    const list = items.filter((it) => it.type === k), n = Math.max(1, list.length), geo = p.geo.clone();
    const tint = new T.InstancedBufferAttribute(new Float32Array(n * 3), 3), thread = new T.InstancedBufferAttribute(new Float32Array(n), 1);
    list.forEach((it, i) => tint.array.set(TINTS[(it.tint ?? i) % 4], i * 3));
    geo.setAttribute('tint', tint); geo.setAttribute('thread', thread);
    const m = new T.InstancedMesh(geo, toyMat, n); m.count = list.length; m.frustumCulled = false; toys.add(m); return { m, list, thread };
  });
  const scattered = [];
  for (let i = 0; i < count; i++) {
    const hero = i % 26 === 0, r = hero ? 6 + R() * 4 : 3.9 + Math.pow(R(), 0.8) * 6.8;      // the few that can be made out from far off
    scattered.push({ type: i % 12, r, ph: R() * Math.PI * 2, hero, y: (hero ? 0.14 : 0.03) + Math.pow(R(), 3) * (hero ? 0.2 : 0.4), s: hero ? 0.34 + R() * 0.3 : 0.035 + Math.pow(R(), 2.5) * 0.11,
      axis: V([R() - 0.5, R() - 0.5, R() - 0.5]).normalize(), a: R() * 6.28, w: (R() - 0.5) * 0.9 });
  }
  // rows: each follows an orbit, as the filaments do, with fire left open between them. bear, clock, boot, kite and cup lead.
  const lead = [0, 1, 11, 6, 7], rest = [2, 3, 4, 5, 8, 9, 10], rows = [];
  if (opts.dive !== false && opts.bed !== false) {
    let row = 0;
    for (let r = 6.9; r < 9.55; r += 0.122, row++) {
      const step = 0.098, n = Math.floor(r * 0.62 / step);
      for (let i = 0; i < n; i++) {
        if (R() < 0.06) continue;
        const type = R() < 0.72 ? lead[(i + row * 2) % 5] : rest[Math.floor(R() * 7)];
        const u = R(), size = u < 0.50 ? 0 : u < 0.85 ? 1 : 2;              // small low down, middling, a few large on top
        rows.push({ type, r: r + (R() - 0.5) * 0.09, ph: Math.PI / 2 - 0.31 + (i + R() * 0.6 + (row % 2) * 0.5) * step / r,
          y: [0.012, 0.045, 0.085][size] + R() * 0.035, s: [0.068, 0.118, 0.19][size] * (0.9 + R() * 0.2),
          yaw: (R() - 0.5) * 1.6, tilt: (R() - 0.5) * 1.0, roll: (R() - 0.5) * 2.2, turn: (R() < 0.5 ? -1 : 1) * (0.12 + Math.pow(R(), 2) * 0.75), tint: Math.floor(R() * 4) });
      }
    }
    // the ones close to the lens
    for (const [type, dx, dz, y, s, tint, yaw, roll] of [[0, -0.15, 0.15, 0.14, 0.20, 1, 0.3, 0.2], [1, 0.14, 0.04, 0.11, 0.17, 2, -0.35, -0.25], [7, 0.01, 0.25, 0.17, 0.14, 3, 0.25, 0.1], [6, 0.20, -0.16, 0.13, 0.17, 2, -0.2, 0.4], [11, -0.19, -0.09, 0.10, 0.16, 0, 0.5, -0.3],
      [8, 0.18, 0.21, 0.12, 0.17, 0, -0.4, 0.15], [5, -0.04, -0.21, 0.09, 0.19, 1, 0.2, 0.55], [0, 0.25, -0.01, 0.07, 0.14, 2, -0.6, -0.5]])
      rows.push({ type, r: Math.hypot(dx, 8.6 + dz), ph: Math.atan2(8.6 + dz, dx) - 0.012, y, s, tint, yaw, tilt: 0.12, roll, turn: (R() - 0.5) * 0.3, hero: true });
  }
  // seven things, each big enough to be named on a phone, leaning on the edge of the opening: [type, tint, x, y, lean, size] in the suit's own units
  const riders = [], holders = [[0, 1, 0.43, 0.09, -0.3, 0.29], [1, 2, -0.43, 0.11, 0.25, 0.25], [6, 0, -0.27, 0.41, 0.35, 0.23], [7, 3, 0.28, 0.385, -0.3, 0.21],
    [11, 0, -0.475, -0.30, 0.1, 0.27], [8, 2, 0.485, -0.29, -0.1, 0.29], [5, 1, -0.40, -0.13, 0.55, 0.26]].map(([type, tint, x, y, lean, s], i) => ({ type, tint, x, y, lean, s, delay: i * 0.05 }));
  for (let i = 0; i < 24; i++) riders.push({ type: [0, 1, 4, 6, 7, 8, 10, 11, 2, 5][i % 10], tint: i % 4, stream: i % 8, v: 0.2 + 0.62 * ((Math.floor(i / 8) + R() * 0.7) / 3), s: 1.05 + R() * 0.4, a: (R() - 0.5) * 1.2, w: (R() - 0.5) * 0.8 });
  const off = (it) => Math.hypot(Math.cos(it.ph) * it.r, Math.sin(it.ph) * it.r - BED_AT[2]);      // how near the end of the dive
  const sets = { scattered: family(scattered, props), rows: family(rows.filter((it) => !it.hero && off(it) >= 1.0), midProps), rowsNear: family(rows.filter((it) => !it.hero && off(it) < 1.0), fineProps),
    rowsHero: family(rows.filter((it) => it.hero), heroProps), riders: family(riders, fineProps), holders: family(holders, heroProps) };
  // alive: the hands of the clocks still go round
  const clocks = rows.filter((it) => it.type === 1);
  const handGeo = new T.BoxGeometry(0.022, 0.23, 0.012); handGeo.translate(0, 0.095, 0.14);
  { const n = handGeo.attributes.position.count, c = new Float32Array(Math.max(1, clocks.length) * 3).fill(0.004); handGeo.setAttribute('lit', new T.BufferAttribute(new Float32Array(n), 1));
    handGeo.setAttribute('mat', new T.BufferAttribute(new Float32Array(n).fill(4), 1)); handGeo.setAttribute('ao', new T.BufferAttribute(new Float32Array(n).fill(1), 1)); handGeo.setAttribute('hull', handGeo.attributes.normal);
    handGeo.setAttribute('tint', new T.InstancedBufferAttribute(c, 3)); handGeo.setAttribute('thread', new T.InstancedBufferAttribute(new Float32Array(Math.max(1, clocks.length)), 1)); }
  const hands = new T.InstancedMesh(handGeo, toyMat, Math.max(1, clocks.length)); hands.count = clocks.length; hands.frustumCulled = false; toys.add(hands);

  /* embers between the things: a hot core, a soft skirt, wider and fainter the further from the focus */
  const NE = 1500, eGeo = new T.InstancedBufferGeometry(), eA = new Float32Array(NE * 4);
  eGeo.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); eGeo.setIndex([0, 1, 2, 0, 2, 3]);
  for (let i = 0; i < NE; i++) { const near = i % 2; eA.set([near ? Math.hypot((R() - 0.5) * 1.2, 8.6 + (R() - 0.5) * 1.2) : 7.0 + R() * 2.9, Math.PI / 2 + (R() - 0.5) * (near ? 0.14 : 0.8), 0.004 + Math.pow(R(), 2.2) * 0.2, R()], i * 4); }
  eGeo.setAttribute('e', new T.InstancedBufferAttribute(eA, 4)); eGeo.instanceCount = NE;
  const emberU = { time: { value: 0 }, spin: { value: 0 }, focus: { value: 1 }, fade: { value: 0 }, glow: { value: 1 }, pal: toyU.pal };
  const embers = new T.Mesh(eGeo, new T.ShaderMaterial({ uniforms: emberU, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `attribute vec4 e; uniform float time, spin, focus, fade; varying vec2 vQ; varying float vA, vK;
      void main(){ float ph = e.y + spin + 0.085*(time - 6.0)/e.x;
        vec3 w = vec3(cos(ph)*e.x, e.z + 0.012*sin(time*(1.0 + e.w*2.0) + e.w*40.0), sin(ph)*e.x);
        vec4 mv = viewMatrix * vec4(w, 1.0); float d = -mv.z;
        float s = 0.0022 + 0.005*e.w*e.w*e.w, blur = abs(d - focus)*0.012, q = s + blur;
        vQ = position.xy; vK = e.w; vA = pow(s/q, 1.3) * smoothstep(0.08, 0.25, d) * smoothstep(5.5, 2.5, d) * fade * (0.55 + 0.45*sin(time*(2.0 + 3.0*e.w) + e.w*77.0));
        mv.xy += position.xy*q*3.2; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float glow, pal; varying vec2 vQ; varying float vA, vK;
      void main(){ float r = length(vQ)*3.2; if (r > 3.2) discard;
        vec3 c = mix(vec3(1.0,0.22,0.015), vec3(1.0,0.55,0.10), vK); if (pal > 0.5) c = vec3(1.0,0.12,0.25);
        float core = exp(-r*r*1.6), halo = exp(-r*1.7)*(1.0 - r/3.2);
        gl_FragColor = vec4((mix(c, vec3(1.0,0.86,0.55), core)*core*1.25 + c*halo*0.32) * vA * glow, 1.0); }` }));
  embers.frustumCulled = false; embers.renderOrder = 3; toys.add(embers);

  /* the crown: eight streams that peel off the near sheet's own threads, turning with it, and rise */
  const NS = 8, NB = 46, NJ = 48;
  const streamU = { time: { value: 0 }, glow: { value: 1 }, grow: { value: 0 }, pal: toyU.pal };
  const streamMat = new T.ShaderMaterial({ uniforms: streamU, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
    vertexShader: `attribute vec3 st; varying vec3 vS; void main(){ vS = st; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform float time, glow, grow, pal; varying vec3 vS;
      float h(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1)))*43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){ float x = vS.x, v = vS.y, seed = vS.z;
        float beads = vn(vec2(seed*53.0, v*11.0 - time*2.6));
        float a = pow(max(1.0 - x*x, 0.0), 0.7) * (0.25 + 1.6*beads*beads) * smoothstep(0.0, 0.07, v) * (0.16 + pow(max(1.0 - v, 0.0), 1.5)) * smoothstep(1.0, 0.86, v) * (0.3 + seed*seed);
        vec3 root = vec3(1.0, 0.58, 0.13), mid = vec3(1.0, 0.26, 0.018), tip = vec3(0.62, 0.075, 0.012);
        if (pal > 0.5) { root = vec3(1.0,0.36,0.44); mid = vec3(1.0,0.075,0.19); tip = vec3(0.30,0.012,0.17); }
        vec3 c = mix(mix(root, mid, smoothstep(0.1, 0.55, v)), tip, smoothstep(0.55, 1.0, v));
        a *= 1.0 + 1.6*exp(-v*6.0);
        gl_FragColor = vec4(c * a * glow * 0.50 * min(1.0, grow*3.0), 1.0); }` });
  const sGeo = new T.BufferGeometry(), sPos = new T.BufferAttribute(new Float32Array(NS * NB * (NJ + 1) * 2 * 3), 3), sDat = new T.BufferAttribute(new Float32Array(NS * NB * (NJ + 1) * 2 * 3), 3), sIdx = [];
  for (let i = 0; i < NS * NB; i++) for (let j = 0; j < NJ; j++) { const a = i * (NJ + 1) * 2 + j * 2; sIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  sGeo.setIndex(sIdx); sGeo.setAttribute('position', sPos); sGeo.setAttribute('st', sDat);
  const streamMesh = new T.Mesh(sGeo, streamMat); streamMesh.frustumCulled = false; streamMesh.renderOrder = 2; toys.add(streamMesh);
  const heights = [1.0, 0.68, 0.88, 0.6, 0.97, 0.74, 0.92, 0.64];
  const streams = heights.map((h, i) => ({ da: [-2.55, -2.05, -1.6, -1.2, 0.95, 1.3, 1.7, 2.15][i] + (R() - 0.5) * 0.12, r: 4.4 + (i % 3) * 0.6 + R() * 0.4, h: h * 9.6, delay: R() * 0.22,
    strands: Array.from({ length: NB }, () => ({ dr: (R() - 0.5) * 1.7, dp: (R() - 0.5) * 0.5, w: 0.016 + Math.pow(R(), 3) * 0.055, seed: R(), dh: 0.62 + R() * 0.5 })) }));
  // v 0 lies along the disk, turning with it; it lifts off as it goes
  const along = (s, b, v, camPhi, grow, out) => {
    const k = clamp((grow - s.delay * (1 - burst)) / (1 - s.delay * (1 - burst))), h = s.h * k * (b?.dh ?? 1);
    const turn = burst ? 1.35 * v : 2.15 * v + 1.0 * Math.pow(v, 5);      // the burst shoots straight; at rest it curls over
    const up = h * (burst ? 1.25 : 1) * Math.sin(turn) * Math.pow(v, 0.35), bend = -h * (burst ? 0.3 : 0.62) * (1 - Math.cos(turn)) * v;
    const ph = camPhi + s.da + (b?.dp ?? 0) * (1 - v) + 0.9 * v + 0.045 * v * Math.sin(v * 8 + (b?.seed ?? 0) * 40 + 2.2 * tNow), r = s.r + (b?.dr ?? 0) * (1 - 0.75 * v) + 1.2 * v * v * k;
    out.set(Math.cos(ph) * r + Math.sin(camPhi) * bend, up + 0.02, Math.sin(ph) * r - Math.cos(camPhi) * bend);
    if (burst && lensAt) { const w = Math.pow(v, 3) * k; out.x += lensAt.x * 0.95 * w; out.z += lensAt.z * 0.95 * w; out.y += lensAt.y * 0.5 * w; }   // past the camera
    return out;
  };

  // the ten that ride the burst: each big enough to be named
  const leaders = [0, 1, 6, 7, 8, 11, 5, 2, 9, 4].map((type, i) => ({ type, k: i, tint: i % 4, stream: [0, 4, 2, 6, 1, 5, 3, 7, 0, 5][i], v: 0.30 + 0.036 * i, lean: (R() - 0.5) * 1.1, w: (R() - 0.5) * 1.4 }));
  sets.burst = family(leaders, heroProps);
  const onTop = new T.ShaderMaterial({ vertexShader: TOY_VS, fragmentShader: TOY_FS, uniforms: toyU, side: T.DoubleSide, transparent: true });   // drawn after the streams, so they do not wash out
  for (const set of sets.burst) { set.m.material = onTop; set.m.renderOrder = 4; }
  const camera = new T.PerspectiveCamera(); camera.matrixAutoUpdate = false;

  let pose = {}, Q = new T.Quaternion(), tNow = 0, mood = moodsAt({}), burst = 0, burstX = 0, grown = 0, lensAt = null;
  const heightAt = (r, ph) => {
    const P = pose, d = Math.max(r - 3.2, 0), e = Math.max(r - 4, 0), az = P.dipDir ?? 0, dipPhi = Math.atan2(Math.cos(az), Math.sin(az));
    let h = -Math.tan(P.dip ?? 0) * d * smooth(0.1, 1, Math.cos(ph - dipPhi)) + (Math.tan(P.lift ?? 0) * 0.6 - Math.tan((P.droop ?? 0) + mood.droop)) * e;
    if (P.hop > 0 && P.hop < 1) { const a = wrap(ph - 2 * Math.PI * P.hop - dipPhi); h += 0.5 * Math.exp(-a * a * 7) * Math.sin(Math.PI * P.hop) * smooth(3.5, 6, r); }
    const w_ = P.whip ?? mood.whip; if (w_ > 0 && w_ < 1) { const a = wrap(ph - dipPhi - 2 * Math.PI * w_ - 0.22 * (r - 6)); h += 0.7 * Math.exp(-a * a * (a > 0 ? 60 : 7)) * Math.sin(a * 7 + 1.3) * Math.sin(Math.PI * w_) * smooth(3.2, 6, r); }
    return h;
  };

  function set(p = {}) {
    pose = p;
    const still = clamp(p.still ?? 0); tNow = p.stillAt !== undefined ? (p.t ?? 0) + (p.stillAt - (p.t ?? 0)) * still : (p.t ?? 0);
    mood = moodsAt(p); tNow += mood.extra;
    burst = typeof p.crown === 'object' ? 1 : 0; burstX = burst ? (p.t ?? 0) - p.crown.at : 0;
    grown = burst ? (burstX > 0 ? 1 - (1 - Math.min(1, burstX / 0.38)) ** 3 : 0) : clamp(p.crown ?? 0);
    u.tau.value = 40 + tNow * 4.2;
    u.uGlow.value = (p.glow ?? 1) * mood.glow; u.uSpin.value = (p.spin ?? 0) + 0.22 * mood.extra; u.uDip.value = p.dip ?? 0; u.uDroop.value = (p.droop ?? 0) + mood.droop; u.uLift.value = p.lift ?? 0;
    u.uHop.value = p.hop ?? 0; u.uToys.value = p.toys ?? 1; u.uPal.value = p.pal ?? 0; u.uFast.value = p.fast ? 1 : 0;
    u.uDisk.value = p.disk ?? 1; u.uSky.value = p.sky ?? 1; u.uDoppler.value = p.doppler ?? 1; u.uProbe.value = p.probe ?? 0; u.uWhip.value = p.whip ?? mood.whip; u.uJoy.value = p.joy ?? mood.joy; u.uSulk.value = mood.sulk; u.uExact.value = p.exact ?? 0;
    const az = p.dipDir ?? 0; u.uDipPhi.value = Math.atan2(Math.cos(az), Math.sin(az));
    u.uGapT.value = gapAt(p); u.gapOpen.value = smooth(0, 0.8, gapAt(p)); u.gapC.value.set(...(p.gap?.centre ?? [0, -0.3])); u.gapSize.value = p.gap?.size ?? 0.52;
    u.voidAng.value = p.void?.ang ?? 0; if (p.void?.dir) u.voidDir.value.set(...p.void.dir).normalize();
    // tilt and cock turn the whole disk; the hole is round, so turning the camera the other way is exact
    Q.setFromAxisAngle(new T.Vector3(1, 0, 0), p.tilt ?? 0);
    if (p.cock?.amount) { const d = p.cock.dir ?? 0; Q.premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(Math.cos(d), 0, -Math.sin(d)), p.cock.amount)); }
    toyU.glow.value = (p.glow ?? 1) * mood.glow; toyU.pal.value = p.pal ?? 0;
  }

  function render(target, cam, sm = {}) {
    const fullW = sm.fullW ?? target.width, fullH = sm.fullH ?? target.height, jit = sm.jitter ?? [0, 0];
    // a mood's lean is a turn about the line of sight
    const whole = new T.Quaternion().setFromAxisAngle(V(cam.pos).sub(V(cam.target)).normalize(), mood.roll).multiply(Q), inv = whole.clone().invert();
    u.skyM.value.setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(whole));
    const pos = V(cam.pos), f = V(cam.target).sub(pos).normalize();
    const r0 = new T.Vector3().crossVectors(f, new T.Vector3(0, 1, 0)).normalize(), u0 = new T.Vector3().crossVectors(r0, f), roll = cam.roll ?? 0;
    const right = r0.clone().multiplyScalar(Math.cos(roll)).addScaledVector(u0, Math.sin(roll)), up = u0.clone().multiplyScalar(Math.cos(roll)).addScaledVector(r0, -Math.sin(roll));
    for (const x of [pos, f, right, up]) x.applyQuaternion(inv);
    const tv = Math.tan((cam.vfov ?? 0.768) / 2), th = tv * fullW / fullH, c = cam.centre ?? [0, 0];
    u.uClose.value = smooth(5.0, 1.2, pos.distanceTo(V(BED_AT)));
    u.camPos.value.copy(pos); u.camF.value.copy(f); u.camR.value.copy(right); u.camU.value.copy(up);
    u.centre.value.set(c[0], c[1]); u.tanHalf.value.set(th, tv); u.pixAng.value = 2 * tv / fullH; u.camDist.value = pos.length();
    u.fullRes.value.set(fullW, fullH); u.cropOff.value.set(...(sm.crop ?? [0, 0])); u.jitter.value.set(jit[0], jit[1]); u.seed.value = sm.seed ?? 0.5;
    u.nearDir.value.set(pos.x, 0, pos.z).normalize();

    const fast = pose.fast, things = (pose.toys ?? 1) > 0 && (pose.disk ?? 1) > 0 && !pose.probe;
    if (things && (!holeRT || holeRT.width !== target.width || holeRT.height !== target.height)) holeRT = new T.WebGLRenderTarget(target.width, target.height, { type: T.HalfFloatType, depthBuffer: false, minFilter: T.NearestFilter, magFilter: T.NearestFilter });
    const into = things ? holeRT : target, auto = renderer.autoClear, probe = new Uint16Array(4), tile = 180;
    renderer.autoClear = false;
    // tiles with a read-back after each, so that no single GPU submission runs long (Windows resets the device at ~2 s)
    for (let y = 0; y < into.height; y += tile) for (let x = 0; x < into.width; x += tile) {
      into.scissorTest = true; into.scissor.set(x, y, Math.min(tile, into.width - x), Math.min(tile, into.height - y));
      renderer.setRenderTarget(into); renderer.render(qs, flat); renderer.readRenderTargetPixels(into, x, y, 1, 1, probe);
    }
    into.scissorTest = false;
    if (!things) { renderer.autoClear = auto; return; }
    blit.uniforms.tex.value = holeRT.texture; renderer.setRenderTarget(target); renderer.clear(); renderer.render(bs, flat);

    // the same pinhole as the rays, for the instanced things
    camera.matrixWorld.makeBasis(right, up, f.clone().negate()).setPosition(pos); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    const n = 0.02, far = 200, W = target.width, H = target.height;
    camera.projectionMatrix.makePerspective(-n * th, n * th, n * tv, -n * tv, n, far);
    const e = camera.projectionMatrix.elements, sx = fullW / W, sy = fullH / H, off = sm.crop ?? [0, 0];
    e[0] *= sx; e[5] *= sy;
    e[8] = -c[0] * sx - (sx - 1 - 2 * off[0] / W) + 2 * jit[0] / W; e[9] = -c[1] * sy - (sy - 1 - 2 * off[1] / H) + 2 * jit[1] / H;
    lensAt = pos;
    const focus = pos.distanceTo(V(BED_AT).applyQuaternion(inv)), open = smooth(3.0, 1.2, focus);
    if (open > 0 && (jit[0] || jit[1])) {
      const sd = sm.seed ?? 0.5, a = sd * 3.883, rad = 0.015 * open * Math.sqrt((sd * 0.7549) % 1), ox = Math.cos(a) * rad, oy = Math.sin(a) * rad;
      lensAt = pos.clone().addScaledVector(right, ox).addScaledVector(up, oy);
      e[8] -= e[0] * ox / focus; e[9] -= e[5] * oy / focus;
    }
    camera.matrixWorld.setPosition(lensAt); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

    const camPhi = Math.atan2(pos.z, pos.x), dist = pos.length(), M = new T.Matrix4(), q = new T.Quaternion(), q2 = new T.Quaternion(), P = new T.Vector3(), S = new T.Vector3(), E = new T.Euler();
    const approach = smooth(23, 13, dist);                             // far off only the few large ones show
    const crown = grown, gapO = gapAt(pose), shown = (pose.toys ?? 1) * (1 - smooth(0, 0.5, gapO));
    const faceUp = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -Math.PI / 2), Yv = new T.Vector3(0, 1, 0), Zv = new T.Vector3(0, 0, 1);
    const put = (set, i, sc, thread = 0, sx = 1) => { M.compose(P, q, S.set(sc * sx, sc / Math.sqrt(sx), sc / Math.sqrt(sx))); set.m.setMatrixAt(i, M); set.thread.array[i] = thread; };
    const done = (set) => { set.m.instanceMatrix.needsUpdate = true; set.thread.needsUpdate = true; };
    for (const set of sets.scattered) {
      set.list.forEach((it, i) => {
        const ph = it.ph + u.uSpin.value + Math.sqrt(0.5 / (it.r ** 3)) * (40 + tNow * 4.2);
        P.set(Math.cos(ph) * it.r, heightAt(it.r, ph) + it.y, Math.sin(ph) * it.r);
        q.setFromAxisAngle(it.axis, it.a + tNow * it.w);
        const inRows = it.r > 6.5 ? smooth(2, 6, P.distanceTo(pos)) : 1;          // near to, the ordered rows take over
        put(set, i, it.s * smooth(0.25, 0.75, Math.cos(ph - camPhi)) * shown * (it.hero ? 1 : fast ? 0 : approach) * smooth(0.3, 1.2, P.distanceTo(pos)) * inRows);
      });
      done(set);
    }
    // rows: threads of light far off that open into things as we come to them
    let hand = 0;
    const flow = tNow - 6;                                              // they stream along the orbit, slowly enough to be read
    for (const set of [...sets.rows, ...sets.rowsNear, ...sets.rowsHero]) {
      set.list.forEach((it, i) => {
        const ph = it.ph + u.uSpin.value + 0.075 * flow / it.r;
        P.set(Math.cos(ph) * it.r, heightAt(it.r, ph) + it.y, Math.sin(ph) * it.r);
        const d = P.distanceTo(pos), born = fast ? 0 : smooth(7.5, 4.5, d) * shown, open = smooth(4.2, 1.5, d + (i % 7) * 0.12);
        // face the sky, head towards the core, lying along the orbit
        q.setFromAxisAngle(Yv, Math.PI / 2 - ph).multiply(faceUp); E.set(it.tilt * open, it.yaw * open, (it.roll + it.turn * flow) * open); q.multiply(q2.setFromEuler(E));
        if (it.type === 8) q.multiply(q2.setFromAxisAngle(Zv, Math.sin(tNow * 2.4 + i) * 0.22));                 // a rocking horse still rocks
        if (it.type === 9 || it.type === 7 && it.hero) q.multiply(q2.setFromAxisAngle(Yv, tNow * 1.3 + i));      // a globe and a music box still turn
        put(set, i, it.s * born * smooth(0.24, 0.52, d) * (0.45 + 0.55 * open), (1 - open) * born * (it.hero ? 0.2 : 0.55), 1 + 3.2 * (1 - open));
        if (it.type === 1) { q.multiply(q2.setFromAxisAngle(Zv, -tNow * 2.6 - i)); M.compose(P, q, S.setScalar(it.s * born * open)); hands.setMatrixAt(hand++, M); }
      });
      done(set);
    }
    hands.instanceMatrix.needsUpdate = true;
    // the crown's riders
    for (const set of sets.riders) {
      if (!burst) set.list.forEach((it, i) => {
        const st = streams[it.stream], v = it.v * (0.45 + 0.55 * smooth(0, 1, crown));
        along(st, null, v, camPhi, crown, P); P.x += Math.cos(camPhi) * 0.25; P.z += Math.sin(camPhi) * 0.25;
        q.setFromRotationMatrix(camera.matrixWorld).multiply(q2.setFromAxisAngle(Zv, it.a + tNow * it.w));
        put(set, i, it.s * smooth(0.15, 0.6, crown) * (1 - 0.3 * v), 0.16);
      });
      set.m.visible = !burst; done(set);
    }
    for (const set of sets.burst) {
      set.m.visible = burst > 0 && crown > 0.001;
      if (set.m.visible) set.list.forEach((it, i) => {
        // thrown up out of the roots to its own place in the frame, then carried on upwards: none hides another
        const g_ = smooth(it.v * 0.25 - 0.08, 1, crown), [tx, ty] = BURST_AT[it.k];
        const sx = tx * (0.45 + 0.55 * g_) - c[0], sy = -0.2 + (ty + 0.2) * g_ + 0.22 * Math.max(0, burstX - 0.38) - c[1];
        const dir = f.clone().addScaledVector(right, sx * th).addScaledVector(up, sy * tv).normalize();
        P.copy(pos).addScaledVector(dir, pos.length() * (0.5 + 0.012 * it.k));
        q.setFromRotationMatrix(camera.matrixWorld).multiply(q2.setFromEuler(E.set(0.25, 0.3 * Math.sin(it.k * 2.3), it.lean + it.w * Math.max(0, burstX))));
        put(set, i, 0.092 * 2 * tv * P.distanceTo(pos) * smooth(0, 0.35, crown), -2);
      });
      done(set);
    }
    // holding the gap: a polite line round the edge, each coming from a little way off and stopping dead
    const G = pose.gap ?? {}, gc = G.centre ?? [0, -0.3], k = G.size ?? 0.52;
    const wBody = 0.03 + 0.97 * smooth(0.04, 0.74, gapO), wHat = 0.03 + 0.97 * smooth(0.58, 0.98, gapO), tall = 0.55 + 0.45 * smooth(0, 0.35, gapO);
    for (const set of sets.holders) {
      set.list.forEach((it, i) => {
        const hat = it.y > 0.2, w = hat ? wHat : wBody;
        const hx = it.x * (0.16 + 0.84 * w), hy = hat ? 0.16 + (it.y - 0.16) * smooth(0.55, 0.98, gapO) : it.y * tall;
        const sx = gc[0] + hx * k / 0.5625 - c[0], sy = gc[1] + hy * k - c[1];          // screen ndc
        const dir = f.clone().addScaledVector(right, sx * th).addScaledVector(up, sy * tv).normalize();
        const t = 0.74 * (dir.y < -0.05 ? Math.min(-(pos.y - 0.6) / dir.y, pos.length() * 1.2) : pos.length() * 0.6);   // well clear of the sheet, so none is cut by it
        P.copy(pos).addScaledVector(dir, t);
        const push = (1 - w) * Math.sign(it.x);                   // leaning into the shove while it opens
        E.set(0.28, 0.55 * Math.sign(-it.x), it.lean * 1.3 - 0.5 * push + Math.sin(tNow * 1.3 + i * 2.1) * 0.06);
        q.setFromRotationMatrix(camera.matrixWorld).multiply(q2.setFromEuler(E));
        const there = hat ? smooth(0.55, 0.72, gapO) : smooth(0.02, 0.2, gapO);
        put(set, i, it.s * k * 2 * tv * t * dir.dot(f) * 0.5 * there, -1);   // suit units: 1 spans gapSize/2 of the frame height
      });
      done(set);
    }
    { const away = pos.distanceTo(V(BED_AT));
      embers.visible = !fast && away < 5.5 && opts.dive !== false && opts.bed !== false;
      emberU.time.value = tNow; emberU.spin.value = u.uSpin.value; emberU.focus.value = Math.max(0.3, away); emberU.fade.value = smooth(5.5, 3.0, away) * shown; emberU.glow.value = toyU.glow.value; }
    streamMesh.visible = crown > 0.001;
    if (crown > 0.001) {
      streamU.time.value = tNow + 4 * Math.max(0, burstX); streamU.glow.value = toyU.glow.value * (1 + 1.1 * burst); streamU.grow.value = crown;
      const A = new T.Vector3(), B = new T.Vector3(), side = new T.Vector3(); let v = 0;
      for (const st of streams) for (const b of st.strands) for (let j = 0; j <= NJ; j++) {
        const u_ = j / NJ; along(st, b, u_, camPhi, crown, A); along(st, b, u_ + 0.01, camPhi, crown, B);
        side.subVectors(B, A).cross(S.subVectors(pos, A)).normalize().multiplyScalar(Math.min(b.w * (1 - 0.6 * u_) * (1 + 0.6 * burst), 0.006 * A.distanceTo(pos)));
        for (const x of [-1, 1]) { sPos.array.set([A.x + side.x * x, A.y + side.y * x, A.z + side.z * x], v * 3); sDat.array.set([x, u_, b.seed], v * 3); v++; }
      }
      sPos.needsUpdate = sDat.needsUpdate = true;
    }
    renderer.setRenderTarget(target); renderer.render(toys, camera);
    renderer.autoClear = auto;
  }
  set({});
  return { set, render, heightAt, u };
}

export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const N = 128;
export function noiseVolume(THREE, seed = 7) {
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
