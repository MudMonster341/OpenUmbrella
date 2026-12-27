// Per-pixel photon integration around a Schwarzschild black hole (units: rs = 1), with a thin volumetric accretion disk in the
// y = 0 plane and a procedural sky. Path equation: a = -1.5 h^2 r / |r|^5, h = |r x v|.
import * as THREE from 'three';

const VS = `void main(){ gl_Position = vec4(position.xy,0.0,1.0); }`;
const FS = `
precision highp float; precision highp sampler3D;
uniform sampler3D noise;
uniform vec2 fullRes, cropOff, jitter, centre, tanHalf;
uniform vec3 camPos, camR, camU, camF;
uniform float tau, pixAng, seed;
uniform float uDisk, uSky, uStars, uNebula, uDoppler, uProbe, uJet;
out vec4 outColor;

#define RB 22.0
#define R_IN 2.9
#define R_OUT 16.0

float hash13(vec3 p){ p = fract(p*vec3(0.1031,0.1137,0.0973)); p += dot(p, p.yzx+31.32); return fract((p.x+p.y)*p.z); }
vec3 hash33(vec3 p){ p = fract(p*vec3(0.1031,0.1030,0.0973)); p += dot(p, p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
vec4 nz(vec3 p){ return textureLod(noise, p, 0.0); }

// colour of hot gas for a temperature-like value: ember red, orange, gold, warm white, a little cool at the very top
vec3 gas(float t){
  vec3 c = mix(vec3(0.13,0.004,0.016), vec3(0.62,0.045,0.018), smoothstep(0.12,0.36,t));
  c = mix(c, vec3(1.0,0.27,0.022), smoothstep(0.34,0.58,t));
  c = mix(c, vec3(1.0,0.62,0.17), smoothstep(0.56,0.80,t));
  c = mix(c, vec3(1.0,0.90,0.70), smoothstep(0.80,1.05,t));
  return mix(c, vec3(0.66,0.82,1.0), smoothstep(1.04,1.38,t));
}

// the polar jet: a twisting blue-violet lance with knots that climb away from the hole
void jet(vec3 p, float ds, inout vec3 col, float trans){
  float h = abs(p.y); if (h < 1.4 || h > 21.0) return;
  float tw = 0.11*h - tau*0.09*sign(p.y);
  vec2 q = p.xz - vec2(cos(tw*2.3), sin(tw*2.3))*0.028*h;
  float wd = 0.16 + 0.048*h, d2 = dot(q,q)/(wd*wd); if (d2 > 9.0) return;
  float knot = nz(vec3(atan(q.y,q.x)*0.159, h*0.115 - tau*0.055, p.y > 0.0 ? 0.21 : 0.73)).g;
  float fine = nz(vec3(q*0.55, h*0.42 - tau*0.20)).r;
  float body = exp(-d2*1.6) * (0.16 + 3.6*smoothstep(0.46,0.78,knot)) * (0.45 + 1.1*fine);
  float fall = smoothstep(2.2, 4.0, h) * (exp(-h/9.5) + 0.7*exp(-(h-3.6)*(h-3.6)/1.8)) * (1.0 - smoothstep(15.0, 21.0, h));
  vec3 tint = mix(vec3(0.22,0.46,1.0), vec3(0.40,0.20,0.95), smoothstep(3.0,14.0,h));
  tint = mix(tint, vec3(0.75,0.90,1.0), exp(-d2*5.0)*0.45);
  col += trans * tint * body * fall * ds * 0.42 * (p.y > 0.0 ? 1.0 : 0.55) * (0.3 + 0.7*exp(-d2*3.0)/max(wd,0.3));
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

// density and emission at a point inside the disk slab; dir is the ray direction (camera outwards)
void disk(vec3 p, vec3 dir, float ds, inout vec3 col, inout float trans){
  float r = length(p.xz);
  if (r < R_IN-0.3 || r > R_OUT) return;
  float H = 0.016 + 0.008*r;
  float yy = p.y/H; if (abs(yy) > 3.0) return;
  float edge = smoothstep(R_IN-0.15, R_IN+0.55, r) * (1.0 - smoothstep(7.8, 14.6, r));
  if (edge <= 0.0) return;
  float phi = atan(p.z, p.x);
  // two copies of the flow, half a period apart, cross-faded so the shear never winds up without limit
  const float T = 34.0;
  float a1 = mod(tau, T), a2 = mod(tau + 0.5*T, T);
  float w1 = 1.0 - abs(2.0*a1/T - 1.0), w2 = 1.0 - w1;
  float n = 0.0;
  if (w1 > 0.001) n += w1*(flow(r, phi, p.y, a1, vec3(0.13,0.57,0.31)) - 0.5);
  if (w2 > 0.001) n += w2*(flow(r, phi, p.y, a2, vec3(0.71,0.19,0.83)) - 0.5);
  n = 0.5 + n / sqrt(w1*w1 + w2*w2);
  float fil = smoothstep(0.36, 0.67, n);
  float lane = smoothstep(0.30, 0.52, nz(vec3(r*0.29, 0.37, 0.61)).b);        // dark gaps between orbits
  vec2 rot = vec2(cos(phi - tau*0.045), sin(phi - tau*0.045));
  float arm = smoothstep(0.30, 0.72, nz(vec3(rot*0.19, r*0.045) + 0.4).g);    // a few great slow arms and rifts
  lane *= 0.25 + 0.75*arm;
  float knot = smoothstep(0.66, 0.80, nz(vec3(rot*0.9, r*0.33) + 0.17).r) * fil;   // hot clots in the flow
  float dens = edge * exp(-yy*yy) * (0.02 + 2.0*fil*fil + 0.12*fil + 0.8*knot) * (0.16 + 0.84*lane);
  // temperature and brightness fall outward
  float x = R_IN/r;
  float temp = pow(x, 0.74);
  float bright = 3.6*pow(x, 2.1);
  // relativistic beaming and gravitational shift for circular orbits
  float beta = sqrt(0.5/max(r-1.0, 0.6));
  vec3 vel = normalize(vec3(-p.z, 0.0, p.x)) * beta;
  float cth = dot(vel, -normalize(dir));
  float g = sqrt(1.0 - 1.0/max(r,1.2)) * sqrt(1.0-beta*beta) / (1.0 - cth*uDoppler);
  float boost = pow(g, 2.0);                              // physics says g^3..g^4: toned down for the picture
  vec3 S = gas(temp*mix(1.0, g, 0.85)*(0.86 + 0.30*fil)) * bright * boost * (0.04 + 2.3*fil*fil*fil + 0.20*fil + 2.2*knot) * (0.30 + 0.70*lane) * (0.65 + 0.7*arm);
  float k = dens*3.6/(0.55 + 0.05*r) * (0.9 + 0.1*x);
  float al = 1.0 - exp(-k*ds*2.2);
  col += trans * al * S;
  trans *= 1.0 - al;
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
  if (uStars > 0.5) {
    float dim = 1.0 - 0.75*lanes*band*step(0.5,uNebula);
    c += starLayer(d, 26.0, 0.34, 3.4, 5.0, 1.15, 0.05);
    c += starLayer(d, 70.0, 0.34, 1.05, 4.0, 0.80, 0.0) * dim;
    c += starLayer(d, 190.0, 0.14 + 0.45*band, 0.30, 4.0, 0.62, 0.0) * dim;
    c += starLayer(d, 420.0, 0.03 + 0.55*band*cloud, 0.09, 3.0, 0.55, 0.0) * dim;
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
  bool captured = false, escaped = false;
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
    float jit = fract(hash13(vec3(gl_FragCoord.xy, seed)) );
    r = length(p);
    vec3 acc = -1.5*h2*p/(r*r*r*r*r);
        for (int i = 0; i < 640; i++) {
      float dt = clamp(0.085*(r - 0.75), 0.035, 1.6);
      float rc = length(p.xz);
      if (rc < R_OUT + 1.0) {                      // small steps in and near the disk slab
        float H = 0.016 + 0.008*rc;
        float near = max(abs(p.y) - 2.6*H, 0.0);
        dt = min(dt, max(0.024 + 0.006*rc, near*0.6 + max(rc - R_OUT, 0.0)));
      }
      if (rc < R_OUT) dt *= 0.72 + 0.56*fract(jit + float(i)*0.6180339);
      if (uJet > 0.5 && rc < 1.2 + 0.2*abs(p.y)) dt = min(dt, 0.16 + 0.045*abs(p.y));
      if (i == 0) dt *= 0.2 + 0.8*jit;
      v += acc*dt*0.5;
      vec3 pn = p + v*dt;
      if (uDisk > 0.5) disk(mix(p, pn, 0.5), v, length(pn - p), col, trans);
      if (uJet > 0.5 && uProbe < 0.5) jet(mix(p, pn, 0.5), length(pn - p), col, trans);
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
  gNebK = 0.30 + 0.70*smoothstep(3.5, 12.0, b);
  gJx = dFdx(vs); gJy = dFdy(vs); gArc = 1.0 - smoothstep(3.0, 7.5, b);
  if (escaped && !captured) col += trans * (uProbe > 0.5 ? vec3(1.0) : uSky > 0.5 ? sky(vs, vn) : vec3(0.0));
  outColor = vec4(col, 1.0);
}`;

export function makeBlackHole(noiseTex) {
  const u = {
    noise: { value: noiseTex }, fullRes: { value: new THREE.Vector2() }, cropOff: { value: new THREE.Vector2() }, jitter: { value: new THREE.Vector2() },
    centre: { value: new THREE.Vector2() }, tanHalf: { value: new THREE.Vector2() }, camPos: { value: new THREE.Vector3() }, camR: { value: new THREE.Vector3() },
    camU: { value: new THREE.Vector3() }, camF: { value: new THREE.Vector3() }, tau: { value: 0 }, pixAng: { value: 0.001 }, seed: { value: 0 },
    uDisk: { value: 1 }, uSky: { value: 1 }, uStars: { value: 1 }, uNebula: { value: 1 }, uDoppler: { value: 1 }, uProbe: { value: 0 }, uJet: { value: 1 },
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
