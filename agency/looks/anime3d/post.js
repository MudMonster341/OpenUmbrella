/* Accumulation, bloom, soft film curve, impact-frame designs, vignette and grain. Shared by the clip pages. */
import * as THREE from 'three';

export function makePost({ renderer, W, H, distort, camera, shared }) {
  const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }';
  const mat = (fs, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, ...extra });
  const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
  const sample = rt(W, H, { depthBuffer: true, samples: 4 }), accum = rt(W, H), bendT = rt(W >> 1, H >> 1);
  const mips = []; for (let i = 0, w = W, h = H; i < 6; i++) { w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); mips.push({ d: rt(w, h), u: rt(w, h) }); }
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), sc = new THREE.Scene(); quad.frustumCulled = false; sc.add(quad);
  const run = (m, target) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(sc, cam); };
  const add = mat('varying vec2 vUv; uniform sampler2D tex; uniform float k; void main(){ vec3 c = texture2D(tex,vUv).rgb; if(any(isnan(c))) c=vec3(0.0); gl_FragColor = vec4(clamp(c,0.0,14.0)*k, 1.0); }',
    { tex: { value: null }, k: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  const bright = mat(`varying vec2 vUv; uniform sampler2D tex; uniform vec2 px; void main(){ vec3 s=vec3(0.0); for(int i=0;i<4;i++){ vec2 o=vec2(float(i/2),float(i-2*(i/2)))-0.5;
      vec3 c=texture2D(tex,vUv+o*px).rgb; float l=max(c.r,max(c.g,c.b)); s += c*max(l-0.85,0.0)/max(l,1e-3); } gl_FragColor=vec4(min(s*0.25,vec3(6.0)),1.0); }`, { tex: { value: null }, px: { value: new THREE.Vector2(1 / W, 1 / H) } });
  const down = mat(`varying vec2 vUv; uniform sampler2D tex; uniform vec2 px; void main(){ vec3 s=texture2D(tex,vUv).rgb*4.0;
      s+=texture2D(tex,vUv+px*vec2(-1,-1)).rgb+texture2D(tex,vUv+px*vec2(1,-1)).rgb+texture2D(tex,vUv+px*vec2(-1,1)).rgb+texture2D(tex,vUv+px*vec2(1,1)).rgb; gl_FragColor=vec4(s/8.0,1.0); }`, { tex: { value: null }, px: { value: new THREE.Vector2() } });
  const up = mat(`varying vec2 vUv; uniform sampler2D tex, low; uniform vec2 px; void main(){ vec3 s=vec3(0.0);
      for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) s+=texture2D(low,vUv+px*vec2(x,y)).rgb*((x==0?2.0:1.0)*(y==0?2.0:1.0));
      gl_FragColor=vec4(mix(texture2D(tex,vUv).rgb, s/16.0, 0.6),1.0); }`, { tex: { value: null }, low: { value: null }, px: { value: new THREE.Vector2() } });
  const final = mat(`precision highp float; varying vec2 vUv; uniform sampler2D tex, bloom, bendT; uniform float bloomK, exposure, frame, impact, flash; uniform vec2 centre;
    float soft(float x){ const float a=0.55; return x<a ? x : a+(1.0-a)*(1.0-exp(-(x-a)/(1.0-a))); }
    float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*0.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
    void main(){
      vec2 o = texture2D(bendT,vUv).rg; vec2 uv = vUv - o;
      vec3 c = texture2D(tex,uv).rgb;
      if(impact<0.5) c += texture2D(bloom,uv).rgb*bloomK;
      float near_ = exp(-length((vUv-centre)*vec2(0.5625,1.0))*7.0); c *= 1.0 + flash*(0.8 + 2.0*near_); c += vec3(1.0,0.78,0.45)*flash*near_*near_*0.7;   // light only where there is something to light
      c *= exposure;
      float pk=max(c.r,max(c.g,c.b)); vec3 hp=c*(soft(pk)/max(pk,1e-5)); vec3 pc=vec3(soft(c.r),soft(c.g),soft(c.b)); c=mix(hp,pc,0.5);
      vec2 d=(vUv-centre)*vec2(0.5625,1.0); float r=length(d), a=atan(d.y,d.x)/6.28318+0.5;
      if(impact>0.5){ float n=110.0, id=floor(a*n), h=hash(vec2(id,impact*7.0)); float w = 1.0-abs(fract(a*n)-0.5)*2.0;
        float reach = 0.13+0.3*hash(vec2(id,3.0)); float ray = step(0.55,h)*step(reach,r)*step(1.0-w, clamp((r-reach)*2.4,0.0,0.85));
        if(impact<1.5){ c = mix(c, vec3(0.0), ray); c = mix(c, vec3(1.0,0.97,0.86)*0.93, 1.0-smoothstep(0.022,0.026, r*(1.0+0.9*abs(sin(a*6.28318*7.0))))); }
        else if(impact>2.5){ float ring = 0.0; for(int k=0;k<3;k++){ float rr = 0.075 + 0.085*float(k) + 0.012*float(k*k); ring = max(ring, 1.0-smoothstep(0.0022, 0.0045, abs(r-rr)*(1.0+0.3*float(k)))); }
          float cut = 1.0-smoothstep(0.0028,0.004,abs(d.y)); float drop_ = step(0.72, hash(vec2(floor(vUv.x*90.0),5.0)))*step(0.5,fract(vUv.x*90.0))*step(0.16+0.3*hash(vec2(floor(vUv.x*90.0),9.0)), d.y);
          vec3 cream = vec3(0.90,0.86,0.74); c = mix(c, vec3(0.008,0.016,0.11), drop_); c = mix(c, cream, max(ring*step(d.y,0.0), cut)); }
        else { c = mix(c, vec3(0.85,0.56,0.18), ray*smoothstep(0.2,0.5,r)); c = mix(c, vec3(0.95,0.88,0.66), 1.0-smoothstep(0.03,0.034, r*(1.0+1.3*abs(sin(a*6.28318*5.0+1.0))))); } }
      float l=dot(c,vec3(0.2126,0.7152,0.0722));
      c += vec3(0.0,0.0006,0.0030)*(1.0-smoothstep(0.0,0.2,l));
      c *= 1.0 - 0.42*smoothstep(0.26,0.66,length((vUv-0.5)*vec2(0.9,1.0)))*(impact>0.5?0.2:1.0);
      c=clamp(c,0.0,1.0);
      vec3 s=mix(c*12.92, 1.055*pow(c,vec3(1.0/2.4))-0.055, step(0.0031308,c));
      s=mix(s, s*s*(3.0-2.0*s), 0.22);
      s=vec3(0.008,0.010,0.018)+s*vec3(0.975,0.968,0.955);
      vec2 n=gl_FragCoord.xy+vec2(frame*17.0,frame*29.0); s += (hash(n)+hash(n+71.7)-1.0)*1.2/255.0;
      gl_FragColor=vec4(s,1.0); }`,
    { tex: { value: null }, bloom: { value: null }, bendT: { value: null }, bloomK: { value: 0.5 }, exposure: { value: 1 }, frame: { value: 0 }, impact: { value: 0 }, flash: { value: 0 }, centre: { value: new THREE.Vector2() } });
  return { sample,
    clear() { renderer.setRenderTarget(accum); renderer.setClearColor(0, 0); renderer.clear(); },
    add(k) { add.uniforms.tex.value = sample.texture; add.uniforms.k.value = k; const ac = renderer.autoClear; renderer.autoClear = false; run(add, accum); renderer.autoClear = ac; },
    bend() { renderer.setRenderTarget(bendT); renderer.setClearColor(0, 0); renderer.clear(); if (!shared.uImpact.value) renderer.render(distort, camera); },
    finish(o) {
      bright.uniforms.tex.value = accum.texture; run(bright, mips[0].d);
      for (let i = 1; i < mips.length; i++) { down.uniforms.tex.value = mips[i - 1].d.texture; down.uniforms.px.value.set(1 / mips[i - 1].d.width, 1 / mips[i - 1].d.height); run(down, mips[i].d); }
      let low = mips[mips.length - 1].d;
      for (let i = mips.length - 2; i >= 0; i--) { up.uniforms.tex.value = mips[i].d.texture; up.uniforms.low.value = low.texture; up.uniforms.px.value.set(1 / low.width, 1 / low.height); run(up, mips[i].u); low = mips[i].u; }
      const u = final.uniforms; u.tex.value = accum.texture; u.bloom.value = low.texture; u.bendT.value = bendT.texture;
      for (const k in o) if (k === 'centre') u.centre.value.set(...o.centre); else u[k].value = o[k];
      run(final, null);
    } };
}
