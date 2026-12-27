// Linear accumulation buffer -> wide bloom (+ faint horizontal streak) -> filmic shoulder -> grade -> dither.
import * as THREE from 'three';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.0,1.0); }`;
const mat = (fs, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, ...extra });

export function makePost(renderer, w, h) {
  const rt = (ww, hh, o = {}) => new THREE.WebGLRenderTarget(ww, hh, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
  const sample = rt(w, h, { depthBuffer: true });
  const accum = rt(w, h, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const clean = rt(w, h);
  const mips = []; for (let i = 0, ww = w, hh = h; i < 7; i++) { ww = Math.max(1, ww >> 1); hh = Math.max(1, hh >> 1); mips.push({ d: rt(ww, hh), u: rt(ww, hh) }); }
  const sw = Math.max(1, w >> 2), sh = Math.max(1, h >> 2), streakA = rt(sw, sh), streakB = rt(sw, sh);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), scene = new THREE.Scene(); quad.frustumCulled = false; scene.add(quad);
  const run = (m, target) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(scene, cam); };

  const add = mat(`varying vec2 vUv; uniform sampler2D tex; uniform float weight;
    void main(){ vec3 c = texture2D(tex,vUv).rgb; if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0); c = max(c, 0.0);
      c *= min(1.0, 14.0/max(max(c.r, max(c.g, c.b)), 1e-4)); gl_FragColor = vec4(c*weight, weight); }`,
    { tex: { value: null }, weight: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  const copy = mat(`varying vec2 vUv; uniform sampler2D tex; void main(){ vec3 c = texture2D(tex,vUv).rgb; if (any(isnan(c))) c = vec3(0.0); gl_FragColor = vec4(clamp(c,0.0,30.0),1.0); }`, { tex: { value: null } });
  const bright = mat(`varying vec2 vUv; uniform sampler2D tex; uniform vec2 px;
    void main(){ vec3 s = vec3(0.0); for(int i=0;i<4;i++){ vec2 o = vec2(float(i/2), float(i - 2*(i/2))) - 0.5;
        vec3 c = texture2D(tex, vUv + o*px).rgb; float l = max(c.r, max(c.g, c.b)); float k = clamp(l - 0.25, 0.0, 1.0); k = k*k/(k+0.35) + max(l-1.25, 0.0);
        s += c*k/max(l,1e-3); }
      gl_FragColor = vec4(min(s*0.25, vec3(7.0)),1.0); }`, { tex: { value: null }, px: { value: new THREE.Vector2(1 / w, 1 / h) } });
  const down = mat(`varying vec2 vUv; uniform sampler2D tex; uniform vec2 px;
    void main(){ vec3 s = texture2D(tex,vUv).rgb*4.0;
      s += texture2D(tex,vUv+px*vec2(-1,-1)).rgb + texture2D(tex,vUv+px*vec2(1,-1)).rgb + texture2D(tex,vUv+px*vec2(-1,1)).rgb + texture2D(tex,vUv+px*vec2(1,1)).rgb;
      gl_FragColor = vec4(s/8.0,1.0); }`, { tex: { value: null }, px: { value: new THREE.Vector2() } });
  const up = mat(`varying vec2 vUv; uniform sampler2D tex, low; uniform vec2 px;
    void main(){ vec3 s = vec3(0.0);
      for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) s += texture2D(low, vUv+px*vec2(x,y)).rgb * ((x==0?2.0:1.0)*(y==0?2.0:1.0));
      gl_FragColor = vec4(mix(texture2D(tex,vUv).rgb, s/16.0, 0.62), 1.0); }`, { tex: { value: null }, low: { value: null }, px: { value: new THREE.Vector2() } });
  const streak = mat(`varying vec2 vUv; uniform sampler2D tex; uniform float step_, thresh;
    void main(){ vec3 s = vec3(0.0); float t = 0.0;
      for(int i=-12;i<=12;i++){ float k = exp(-abs(float(i))/5.0); vec3 c = texture2D(tex, vUv + vec2(float(i)*step_, 0.0)).rgb; s += max(c - thresh, 0.0)*k; t += k; }
      gl_FragColor = vec4(s/t, 1.0); }`, { tex: { value: null }, step_: { value: 0.003 }, thresh: { value: 0 } });

  const final = mat(`precision highp float; varying vec2 vUv; uniform sampler2D tex, bloom, streakT; uniform float bloomK, streakK, frame, exposure; uniform vec2 full, off;
    float soft(float x){ const float a = 0.50; return x < a ? x : a + (1.0-a)*(1.0-exp(-(x-a)/(1.0-a))); }
    float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*0.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
    void main(){
      vec3 c = texture2D(tex,vUv).rgb;
      c += texture2D(bloom,vUv).rgb*bloomK;
      c += texture2D(streakT,vUv).rgb*vec3(0.55,0.68,1.0)*streakK;
      c *= exposure;
      // shoulder: partly on the peak channel (keeps the hue of the gas), partly per channel (lets the hottest core go to cream)
      float pk = max(c.r, max(c.g, c.b));
      vec3 hp = c * (soft(pk)/max(pk,1e-5));
      vec3 pc = vec3(soft(c.r), soft(c.g), soft(c.b));
      c = mix(hp, pc, 0.55);
      // grade: cold shadows, warm light, lens vignette
      float l = dot(c, vec3(0.2126,0.7152,0.0722));
      c = mix(vec3(l), c, 1.07);
      c += vec3(0.0000,0.0008,0.0028) * (1.0 - smoothstep(0.0,0.25,l));
      vec2 uvf = (vUv*vec2(textureSize(tex,0)) + off)/full;
      vec2 v = (uvf - 0.5)*vec2(0.95,1.0);
      c *= 1.0 - 0.38*smoothstep(0.28,0.72,length(v));
      c = clamp(c,0.0,1.0);
      vec3 s = mix(c*12.92, 1.055*pow(c,vec3(1.0/2.4))-0.055, step(0.0031308,c));
      s = mix(s, s*s*(3.0-2.0*s), 0.20);
      s = vec3(0.0300,0.0325,0.0410) + s*vec3(0.906,0.899,0.884);      // lifted, slightly cold toe; soft ceiling
      vec2 n = gl_FragCoord.xy + off + vec2(frame*17.0, frame*29.0);
      s += (hash(n) + hash(n+71.7) - 1.0)*1.1/255.0;
      gl_FragColor = vec4(s,1.0); }`,
    { tex: { value: null }, bloom: { value: null }, streakT: { value: null }, bloomK: { value: 0.3 }, streakK: { value: 0.1 }, frame: { value: 0 }, exposure: { value: 1.0 }, full: { value: new THREE.Vector2(w, h) }, off: { value: new THREE.Vector2() } });

  return {
    sample, final,
    clear() { renderer.setRenderTarget(accum); renderer.setClearColor(0x000000, 0); renderer.clear(); },
    add(weight) { add.uniforms.tex.value = sample.texture; add.uniforms.weight.value = weight; const a = renderer.autoClear; renderer.autoClear = false; run(add, accum); renderer.autoClear = a; },
    finish(opt) {
      copy.uniforms.tex.value = accum.texture; run(copy, clean);
      bright.uniforms.tex.value = clean.texture; run(bright, mips[0].d);
      for (let i = 1; i < mips.length; i++) { down.uniforms.tex.value = mips[i - 1].d.texture; down.uniforms.px.value.set(1 / mips[i - 1].d.width, 1 / mips[i - 1].d.height); run(down, mips[i].d); }
      let low = mips[mips.length - 1].d;
      for (let i = mips.length - 2; i >= 0; i--) { up.uniforms.tex.value = mips[i].d.texture; up.uniforms.low.value = low.texture; up.uniforms.px.value.set(1 / low.width, 1 / low.height); run(up, mips[i].u); low = mips[i].u; }
      streak.uniforms.tex.value = mips[1].d.texture; streak.uniforms.step_.value = 1.6 / sw; streak.uniforms.thresh.value = 1.6; run(streak, streakA);
      streak.uniforms.tex.value = streakA.texture; streak.uniforms.step_.value = 8 / sw; streak.uniforms.thresh.value = 0; run(streak, streakB);
      final.uniforms.tex.value = clean.texture; final.uniforms.bloom.value = low.texture; final.uniforms.streakT.value = streakB.texture;
      final.uniforms.bloomK.value = opt.bloom ? 0.42 : 0; final.uniforms.streakK.value = opt.streak ? 0.018 : 0;
      final.uniforms.frame.value = opt.frame; final.uniforms.exposure.value = opt.exposure;
      run(final, null);
    },
  };
}
