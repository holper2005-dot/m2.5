import { mat4 } from './math.js';
import { buildChunks, buildMeshes } from './geometry.js';
import { paintTexture, MATERIALS } from './textures.js';
import { extractPlanes, aabbVisible, sphereVisible } from './frustum.js';

const MAXL = 4, FOV = 65 * Math.PI / 180;

const VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec2 aUv;
uniform mat4 uVP; uniform mat4 uLightVP; uniform mat4 uModel;
out vec3 vPos; out vec3 vNor; out vec2 vUv; out vec4 vLc;
void main(){ vec4 w=uModel*vec4(aPos,1.0); vPos=w.xyz; vNor=mat3(uModel)*aNor; vUv=aUv; vLc=uLightVP*w; gl_Position=uVP*w; }`;

const fsSource = shadow => `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vPos; in vec3 vNor; in vec2 vUv; in vec4 vLc; out vec4 o;
#define MAXL ${MAXL}
uniform sampler2D uTex; uniform sampler2DShadow uShadow;
uniform vec3 uEye, uTint, uAmbient, uFogColor; uniform float uFogDensity, uGlow;
uniform int uNumLights; uniform vec4 uLightPos[MAXL]; uniform vec3 uLightCol[MAXL]; uniform vec4 uLightBox[MAXL];
uniform float uFlashOn; uniform vec3 uFlashPos, uFlashDir, uFlashCol; uniform vec2 uFlashCone;
void main(){
  vec3 N = normalize(vNor);
  vec3 albedo = pow(texture(uTex, vUv).rgb, vec3(2.2)) * uTint;
  vec3 V = uEye - vPos; float dist = length(V); V /= dist;
  vec3 col = albedo * uAmbient;
  for(int i=0;i<MAXL;i++){
    if(i>=uNumLights) break;
    vec4 bx = uLightBox[i];                                   // a room light only lights its own room
    if(vPos.x<bx.x || vPos.z<bx.y || vPos.x>bx.z || vPos.z>bx.w) continue;
    vec3 L = uLightPos[i].xyz - vPos; float d = length(L); L /= d;
    float att = clamp(1.0 - d/uLightPos[i].w, 0.0, 1.0); att *= att;
    float ndl = max(dot(N,L), 0.0);
    float sp = pow(max(dot(N, normalize(L+V)), 0.0), 24.0) * 0.06;
    col += (albedo*ndl + sp) * uLightCol[i] * att;
  }
  if(uFlashOn > 0.5){
    vec3 L = uFlashPos - vPos; float d = length(L); L /= d;
    float cone = smoothstep(uFlashCone.x, uFlashCone.y, dot(-L, uFlashDir));
    float att = clamp(1.0 - d/18.0, 0.0, 1.0); att *= att;
    float ndl = max(dot(N,L), 0.0);
    float sp = pow(max(dot(N, normalize(L+V)), 0.0), 32.0) * 0.1;
    float sh = 1.0;
    if(vLc.w > 0.0){
      vec3 lc = vLc.xyz / vLc.w * 0.5 + 0.5;
      if(lc.x>0.0 && lc.x<1.0 && lc.y>0.0 && lc.y<1.0){
        float t = 0.8/${shadow}.0; sh = 0.0;
        for(int x=-1;x<=1;x+=2) for(int y=-1;y<=1;y+=2)
          sh += texture(uShadow, vec3(lc.xy + vec2(float(x),float(y))*t, lc.z - 0.0008));
        sh *= 0.25;
      }
    }
    col += (albedo*ndl + sp) * uFlashCol * att * cone * sh;
  }
  col += (albedo*0.6 + vec3(0.06,0.055,0.04)) * uGlow;       // focus highlight for the object being aimed at
  float fog = 1.0 - exp(-uFogDensity*uFogDensity*dist*dist);
  col = mix(col, uFogColor, fog);
  col *= 1.3; col = col/(1.0+col);
  o = vec4(pow(col, vec3(1.0/2.2)), 1.0);
}`;

const DVS = `#version 300 es
layout(location=0) in vec3 aPos; uniform mat4 uLightVP; uniform mat4 uModel;
void main(){ gl_Position = uLightVP*uModel*vec4(aPos,1.0); }`;
const DFS = `#version 300 es
precision mediump float; void main(){}`;

function sh(gl, type, src) {
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Shader: ' + gl.getShaderInfoLog(s));
  return s;
}
function prog(gl, vs, fs) {
  const p = gl.createProgram(); gl.attachShader(p, sh(gl, gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Link: ' + gl.getProgramInfoLog(p));
  return p;
}
const U = (gl, p, names) => Object.fromEntries(names.map(n => [n, gl.getUniformLocation(p, n)]));
const FAR_BOX = [-1e4, -1e4, 1e4, 1e4];

// opts: { scale, shadowSize, drawables: [{ id, parts:[{min,max,mat}] }] }
export class Renderer {
  constructor(canvas, level, opts = {}) {
    this.canvas = canvas; this.level = level; this.scale = opts.scale || 1; this.frames = 0;
    this.shadowSize = opts.shadowSize || 1024;
    this.stats = { draws: 0, chunks: 0, culledChunks: 0, dyn: 0, culledDyn: 0 };
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available on this device');

    this.main = prog(gl, VS, fsSource(this.shadowSize)); this.depth = prog(gl, DVS, DFS);
    this.um = U(gl, this.main, ['uVP', 'uLightVP', 'uModel', 'uTex', 'uShadow', 'uEye', 'uTint', 'uAmbient', 'uFogColor', 'uFogDensity', 'uGlow',
      'uNumLights', 'uLightPos', 'uLightCol', 'uLightBox', 'uFlashOn', 'uFlashPos', 'uFlashDir', 'uFlashCol', 'uFlashCone']);
    this.ud = U(gl, this.depth, ['uLightVP', 'uModel']);

    const aniso = gl.getExtension('EXT_texture_filter_anisotropic'), texCache = {};
    const texture = name => {
      if (texCache[name]) return texCache[name];
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paintTexture(name)); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      return (texCache[name] = t);
    };
    const upload = (m, mat) => {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, m.v, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.i, gl.STATIC_DRAW);
      const def = MATERIALS[mat];
      return { vao, count: m.i.length, tex: texture(def.tex), tint: def.tint };
    };

    // static level: chunked + materialised
    this.chunks = buildChunks(level.boxes, m => MATERIALS[m].uv).map(c => ({ ...upload(c, c.mat), min: c.min, max: c.max }));
    // dynamic drawables (doors, drawers, items, switches): one batch per material
    this.dyn = new Map();
    for (const d of opts.drawables || []) {
      const meshes = buildMeshes(d.parts, m => MATERIALS[m].uv);
      this.dyn.set(d.id, Object.entries(meshes).map(([mat, m]) => upload(m, mat)));
    }
    gl.bindVertexArray(null);

    // flashlight shadow map (depth texture + hardware compare)
    const S = this.shadowSize;
    this.shadowTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, S, S, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Shadow framebuffer incomplete');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    this.ident = mat4.create();
    this.proj = mat4.create(); this.view = mat4.create(); this.vp = mat4.create();
    this.lproj = mat4.create(); this.lview = mat4.create(); this.lvp = mat4.create();
    this.lightPos = new Float32Array(MAXL * 4); this.lightCol = new Float32Array(MAXL * 3); this.lightBox = new Float32Array(MAXL * 4);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
    this.resize();
  }

  resize() {
    const c = this.canvas, dpr = Math.min(window.devicePixelRatio || 1, 2) * this.scale;
    const w = Math.max(2, Math.floor(c.clientWidth * dpr)), h = Math.max(2, Math.floor(c.clientHeight * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  }

  // Draws every static chunk and dynamic object that intersects `planes`.
  drawScene(planes, withMaterial, draw, count) {
    const gl = this.gl, st = this.stats, model = withMaterial ? this.um.uModel : this.ud.uModel;
    gl.uniformMatrix4fv(model, false, this.ident);
    for (const b of this.chunks) {
      if (count) st.chunks++;
      if (!aabbVisible(planes, b.min, b.max)) { if (count) st.culledChunks++; continue; }
      if (withMaterial) { gl.bindTexture(gl.TEXTURE_2D, b.tex); gl.uniform3fv(this.um.uTint, b.tint); }
      gl.bindVertexArray(b.vao); gl.drawElements(gl.TRIANGLES, b.count, gl.UNSIGNED_INT, 0); if (count) st.draws++;
    }
    for (const d of draw) {
      if (count) st.dyn++;
      if (!sphereVisible(planes, d.c, d.r)) { if (count) st.culledDyn++; continue; }
      gl.uniformMatrix4fv(model, false, d.model);
      if (withMaterial) gl.uniform1f(this.um.uGlow, d.glow || 0);
      for (const b of this.dyn.get(d.id) || []) {
        if (withMaterial) { gl.bindTexture(gl.TEXTURE_2D, b.tex); gl.uniform3fv(this.um.uTint, b.tint); }
        gl.bindVertexArray(b.vao); gl.drawElements(gl.TRIANGLES, b.count, gl.UNSIGNED_INT, 0); if (count) st.draws++;
      }
    }
    if (withMaterial) gl.uniform1f(this.um.uGlow, 0);
  }

  // view: { eye:[x,y,z], yaw, pitch, flashlightOn, lights:[{pos,color,radius,box?,flicker?}], draw:[{id,model,c,r,glow}] }
  render(view, t) {
    const gl = this.gl, lv = this.level, S = this.shadowSize, draw = view.draw || [];
    this.resize(); const st = this.stats; st.draws = st.chunks = st.culledChunks = st.dyn = st.culledDyn = 0;
    const { eye, yaw, pitch } = view;
    const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
    const f = [-sy * cp, sp, -cy * cp], r = [cy, 0, -sy], up = [sy * sp, cp, cy * sp];
    const fp = [eye[0] + r[0] * 0.18 - up[0] * 0.16 + f[0] * 0.12, eye[1] + r[1] * 0.18 - up[1] * 0.16 + f[1] * 0.12, eye[2] + r[2] * 0.18 - up[2] * 0.16 + f[2] * 0.12];

    mat4.perspective(this.proj, FOV, this.canvas.width / this.canvas.height, 0.05, 60);
    mat4.lookAt(this.view, eye[0], eye[1], eye[2], eye[0] + f[0], eye[1] + f[1], eye[2] + f[2], 0, 1, 0);
    mat4.multiply(this.vp, this.proj, this.view);
    const camPlanes = extractPlanes(this.vp);

    if (view.flashlightOn) {
      mat4.perspective(this.lproj, 62 * Math.PI / 180, 1, 0.1, 25);
      mat4.lookAt(this.lview, fp[0], fp[1], fp[2], fp[0] + f[0], fp[1] + f[1], fp[2] + f[2], up[0], up[1], up[2]);
      mat4.multiply(this.lvp, this.lproj, this.lview);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.viewport(0, 0, S, S);
      gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(this.depth);
      gl.uniformMatrix4fv(this.ud.uLightVP, false, this.lvp);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 4);
      this.drawScene(extractPlanes(this.lvp), false, draw, false);
      gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(lv.fog.color[0], lv.fog.color[1], lv.fog.color[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.main); const u = this.um;
    gl.uniformMatrix4fv(u.uVP, false, this.vp); gl.uniformMatrix4fv(u.uLightVP, false, this.lvp);
    gl.uniform3fv(u.uEye, eye); gl.uniform3fv(u.uAmbient, lv.ambient);
    gl.uniform3fv(u.uFogColor, lv.fog.color); gl.uniform1f(u.uFogDensity, lv.fog.density);

    // mobile budget: only the MAXL lights nearest to the camera are shaded
    const lights = [...(view.lights || [])].map(l => ({ l, d: (l.pos[0] - eye[0]) ** 2 + (l.pos[1] - eye[1]) ** 2 + (l.pos[2] - eye[2]) ** 2 }))
      .sort((a, b) => a.d - b.d).slice(0, MAXL);
    lights.forEach(({ l }, i) => {
      const k = l.flicker ? 1 - 0.7 * Math.max(0, Math.sin(t * 23 + Math.sin(t * 7) * 3)) * Math.max(0, Math.sin(t * 1.7)) : 1;
      this.lightPos.set([l.pos[0], l.pos[1], l.pos[2], l.radius], i * 4);
      this.lightCol.set([l.color[0] * k, l.color[1] * k, l.color[2] * k], i * 3);
      this.lightBox.set(l.box || FAR_BOX, i * 4);
    });
    gl.uniform1i(u.uNumLights, lights.length); gl.uniform4fv(u.uLightPos, this.lightPos);
    gl.uniform3fv(u.uLightCol, this.lightCol); gl.uniform4fv(u.uLightBox, this.lightBox);
    gl.uniform1f(u.uFlashOn, view.flashlightOn ? 1 : 0);
    gl.uniform3fv(u.uFlashPos, fp); gl.uniform3fv(u.uFlashDir, f); gl.uniform3fv(u.uFlashCol, [2.4, 2.3, 2.0]);
    gl.uniform2f(u.uFlashCone, Math.cos(28 * Math.PI / 180), Math.cos(9 * Math.PI / 180));
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.shadowTex); gl.uniform1i(u.uShadow, 1);
    gl.activeTexture(gl.TEXTURE0); gl.uniform1i(u.uTex, 0);
    this.drawScene(camPlanes, true, draw, true);
    this.frames++;
  }
}
