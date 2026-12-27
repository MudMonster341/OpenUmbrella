// Linear accumulation buffer -> bloom -> shaft -> filmic tone map -> grade -> dither.
import * as THREE from 'three';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.0,1.0); }`;
const mat = (fs, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, ...extra });

export function makePost(renderer, w, h) {
  const rt = (ww, hh, o = {}) => new THREE.WebGLRenderTarget(ww, hh, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
  const sample = rt(w, h, { depthBuffer: true });
  const accum = rt(w, h, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const clean = rt(w, h);
  const mips = []; for (let i = 0, ww = w, hh = h; i < 6; i++) { ww = Math.max(1, ww >> 1); hh = Math.max(1, hh >> 1); mips.push({ d: rt(ww, hh), u: rt(ww, hh) }); }
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), scene = new THREE.Scene(); scene.add(quad);
  const run = (m, target) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(scene, cam); };

  const add = mat(`varying vec2 vUv; uniform sampler2D tex; uniform float weight;
    void main(){ vec3 c = texture2D(tex,vUv).rgb; if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0); c = max(c, 0.0); c *= min(1.0, 3.5/max(max(c.r, max(c.g, c.b)), 1e-4));   // highlights clamped per sample, or a few hits turn an edge into stairs
      gl_FragColor = vec4(c*weight, weight); }`,
    { tex: { value: null }, weight: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  const copy = mat(`varying vec2 vUv; uniform sampler2D tex; void main(){ vec3 c = texture2D(tex,vUv).rgb; if (any(isnan(c))) c = vec3(0.0); gl_FragColor = vec4(clamp(c,0.0,30.0),1.0); }`, { tex: { value: null } });
  const bright = mat(`varying vec2 vUv; uniform sampler2D tex; uniform vec2 px;
    void main(){ vec3 s = vec3(0.0); for(int i=0;i<4;i++){ vec2 o = vec2(float(i/2), float(i - 2*(i/2))) - 0.5;
        vec3 c = texture2D(tex, vUv + o*px).rgb; float l = dot(c, vec3(0.3,0.6,0.1)); s += c*max(0.0, l-1.05)/max(l,1e-3); }
      gl_FragColor = vec4(min(s*0.25, vec3(8.0)),1.0); }`, { tex: { value: null }, px: { value: new THREE.Vector2(1 / w, 1 / h) } });
  const down = mat(`varying vec2 vUv; uniform sampler2D tex; uniform vec2 px;
    void main(){ vec3 s = texture2D(tex,vUv).rgb*4.0;
      s += texture2D(tex,vUv+px*vec2(-1,-1)).rgb + texture2D(tex,vUv+px*vec2(1,-1)).rgb + texture2D(tex,vUv+px*vec2(-1,1)).rgb + texture2D(tex,vUv+px*vec2(1,1)).rgb;
      gl_FragColor = vec4(s/8.0,1.0); }`, { tex: { value: null }, px: { value: new THREE.Vector2() } });
  const up = mat(`varying vec2 vUv; uniform sampler2D tex, low; uniform vec2 px;
    void main(){ vec3 s = vec3(0.0);
      for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) s += texture2D(low, vUv+px*vec2(x,y)).rgb * ((x==0?2.0:1.0)*(y==0?2.0:1.0));
      gl_FragColor = vec4(texture2D(tex,vUv).rgb*0.75 + s/16.0, 1.0); }`, { tex: { value: null }, low: { value: null }, px: { value: new THREE.Vector2() } });

  const final = mat(`precision highp float; varying vec2 vUv; uniform sampler2D tex, bloom; uniform float bloomK, shaftK; uniform vec2 res, moon;
    vec3 rolloff(vec3 x){             // filmic: linear toe/mid, soft shoulder that reaches 1 only far out
      const float a = 0.55; return mix(x, a + (1.0-a)*(1.0-exp(-(x-a)/(1.0-a))), step(a,x)); }
    float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*0.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
    void main(){
      vec3 c = texture2D(tex,vUv).rgb;
      c += texture2D(bloom,vUv).rgb*bloomK;
      // moonlight shaft falling from the window
      vec2 p = vec2(vUv.x*res.x/res.y, vUv.y); vec2 o = vec2(moon.x*res.x/res.y, moon.y);
      vec2 dir = normalize(vec2(0.20,-1.0));    // falls past the sleeper to the counter, clear of the lead
      vec2 r = p-o; float along = dot(r,dir), across = dot(r, vec2(-dir.y, dir.x));
      float wid = 0.062 + along*0.13;
      float shaft = exp(-pow(abs(across)/wid,3.0)*1.3) * smoothstep(-0.08,0.10,along) * (1.0-smoothstep(0.22,0.66,along));
      c += vec3(0.030,0.050,0.100)*shaft*shaftK * (1.0 - 0.6*smoothstep(0.08,0.45,dot(c, vec3(0.3,0.6,0.1))));
      // exposure and tone map (hue-preserving on the peak channel, partly per channel for soft highlights)
      c *= 1.39;
      float pk = max(c.r, max(c.g, c.b));
      vec3 huep = c * (rolloff(vec3(pk)).x/max(pk,1e-4));
      c = mix(huep, rolloff(c), 0.45);
      // grade: cool shadows, warm light kept, gentle vignette
      float l = dot(c, vec3(0.2126,0.7152,0.0722));
      c += vec3(0.0010,0.0028,0.0095) * (1.0 - smoothstep(0.0,0.35,l));
      float warm = clamp((c.r - c.b)*3.0, 0.0, 1.0);
      c = mix(vec3(dot(c, vec3(0.2126,0.7152,0.0722))), c, 1.05 + 0.08*warm);
      vec2 v = (vUv - vec2(0.5,0.52))*vec2(1.15,0.92);
      c *= 1.0 - 0.34*smoothstep(0.25,0.78,length(v));
      c = clamp(c,0.0,1.0);
      vec3 s = mix(c*12.92, 1.055*pow(c,vec3(1.0/2.4))-0.055, step(0.0031308,c));
      s = mix(s, s*s*(3.0-2.0*s), 0.22);                    // a little contrast
      s = 0.016 + s*0.972;                                  // lifted toe
      s += (hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy+71.7) - 1.0)/255.0;
      gl_FragColor = vec4(s,1.0); }`,
    { tex: { value: null }, bloom: { value: null }, bloomK: { value: 0.11 }, shaftK: { value: 1 }, res: { value: new THREE.Vector2(w, h) }, moon: { value: new THREE.Vector2(0.2, 0.75) } });

  return {
    sample,
    clear() { renderer.setRenderTarget(accum); renderer.setClearColor(0x000000, 0); renderer.clear(); },
    add(weight) { add.uniforms.tex.value = sample.texture; add.uniforms.weight.value = weight; renderer.autoClear = false; run(add, accum); renderer.autoClear = true; },
    finish(opt) {
      copy.uniforms.tex.value = accum.texture; run(copy, clean);
      let bloomTex = null;
      if (opt.bloom) {
        bright.uniforms.tex.value = clean.texture; run(bright, mips[0].d);
        for (let i = 1; i < mips.length; i++) { down.uniforms.tex.value = mips[i - 1].d.texture; down.uniforms.px.value.set(1 / mips[i - 1].d.width, 1 / mips[i - 1].d.height); run(down, mips[i].d); }
        let low = mips[mips.length - 1].d;
        for (let i = mips.length - 2; i >= 0; i--) { up.uniforms.tex.value = mips[i].d.texture; up.uniforms.low.value = low.texture; up.uniforms.px.value.set(1 / low.width, 1 / low.height); run(up, mips[i].u); low = mips[i].u; }
        bloomTex = low.texture;
      }
      final.uniforms.tex.value = clean.texture; final.uniforms.bloom.value = bloomTex; final.uniforms.bloomK.value = opt.bloom ? 0.14 : 0;
      final.uniforms.shaftK.value = opt.haze ? 1 : 0; final.uniforms.moon.value.copy(opt.moon);
      run(final, null);
    },
  };
}
