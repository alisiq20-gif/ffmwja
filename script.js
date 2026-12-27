/* ============================================================
   عدّل هنا بس. كل شي ثاني يشتغل وحده.
   ============================================================ */
const CONFIG = {
  name: "موج",                       // الورد نفسه ينكتب بحروف هذا الاسم
  from: "من حبيبچ باتمانچ\nبمناسبة رأس السنة",   // جوّا اسمها بشاشة البداية
  introHint: "المسي الشاشة",
  zoomHint: "قرّبي بإصبعينچ وشوفي حروف اسمچ",
  tag: "إلى موج",                    // البطاقة المعلقة بالشريطة
  lines: [                           // جمل تطلع فوق الباقة، وحدة ورا وحدة
    "كل وردة هنا مكتوبة بحروف اسمچ",
    "موجتي وبطوطتي الحلوة",
    "أحبچ، والحب جنون",
  ],
  final: "وكل عام وإنتي بملياااااااار خير\nمن باتمانچ",   // \n يعني سطر جديد
  photo: "photo.jpg",                       // مثال: "photo.jpg" (ارفع الصورة يم هذي الملفات)
  colors: {
    deep: "#4a0626",                 // عمق الوردة
    main: "#ff2475",                 // لون الورد
    edge: "#ffa6c9",                 // حافة البتلة
    leaf: "#1f7a55",
    paper: "#e9dde2",                // الورق والشريطة
    wave: "#7a2d6b",                 // البحر جوّا الباقة
  },
  music: "",                         // مثال: "song.mp3" (حط الملف يم هذي الملفات)
};

/* ============================================================
   من هنا وجوّا: الرسم
   ============================================================ */
(() => {
  const $ = (id) => document.getElementById(id);
  const canvas = $("scene");
  $("introName").textContent = CONFIG.name;
  $("introHint").textContent = CONFIG.introHint;
  $("final").textContent = CONFIG.final;
  $("introFrom").textContent = CONFIG.from;
  $("hint").textContent = CONFIG.zoomHint;
  const photo = $("photo"); let photoTouched = false;
  if (CONFIG.photo) {
    // إذا الموبايل غيّر امتداد الصورة، نجرب باقي الامتدادات
    const base = CONFIG.photo.replace(/\.[^.]+$/, ""), tries = [CONFIG.photo, ...["jpg", "jpeg", "JPG", "JPEG", "png"].map((x) => `${base}.${x}`)];
    const img = $("photoImg"), next = () => { const n = tries.shift(); if (n) img.src = n; else console.warn("الصورة مو موجودة يم الملفات:", CONFIG.photo); };
    img.onload = () => (photo.hidden = false);
    img.onerror = next; next();
    photo.addEventListener("click", () => { photoTouched = true; photo.classList.toggle("big"); });
  }

  const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "high-performance" });
  if (!gl) { $("fallback").hidden = false; $("intro").classList.add("gone"); return; }

  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const small = Math.min(innerWidth, innerHeight) < 700;

  /* ---------- أدوات ---------- */
  const TAU = Math.PI * 2;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const ease = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * x * (x * (6 * x - 15) + 10); };
  const norm3 = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  const mix = (a, b, t) => a + (b - a) * t;
  const rgb = (h) => [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));
  const C = Object.fromEntries(Object.entries(CONFIG.colors).map(([k, v]) => [k, rgb(v)]));

  const program = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const out = { p, u: {}, a: {} };
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const n = gl.getActiveUniform(p, i).name.replace("[0]", ""); out.u[n] = gl.getUniformLocation(p, n);
    }
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) {
      const n = gl.getActiveAttrib(p, i).name; out.a[n] = gl.getAttribLocation(p, n);
    }
    return out;
  };
  const buffer = (data, target = gl.ARRAY_BUFFER) => {
    const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b;
  };
  let enabled = new Set();
  const bind = (prog, buf, layout) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    const stride = layout.reduce((s, l) => s + l[1], 0) * 4;
    let off = 0; const now = new Set();
    for (const [name, size] of layout) {
      const loc = prog.a[name];
      if (loc !== undefined && loc >= 0) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off); now.add(loc); }
      off += size * 4;
    }
    for (const l of enabled) if (!now.has(l)) gl.disableVertexAttribArray(l);
    enabled = now;
  };

  /* ---------- شكل الوردة ---------- */
  // كل بتلة سطح منحني: u العرض، v الطول. t = صفر بالمركز وواحد بالحافة.
  const PETAL = `
    uniform mat4 uVP; uniform vec3 uPos, uDir; uniform float uScale, uBloom, uTime, uSpin;
    attribute vec2 aUV; attribute vec4 aPetal; // theta, t, halfWidth, random
    vec3 petal(vec2 q){
      float t=aPetal.y, B=uBloom, u=q.x, j=aPetal.w-.5;
      float v=q.y*(1.-mix(.10,.27,t)*pow(abs(u),2.4)-.05*exp(-u*u*22.)*t);
      float R=mix(.10,1.08,pow(t,.92))*mix(.34+.10*(1.-t),1.,B)*(1.+.07*j);
      float H=mix(.66,.02,pow(t,1.25))+(1.-B)*.42*t+.07*j;
      float r=mix(.03+.24*R,R,pow(v,.62)), y=mix(-.46,H,pow(v,1.35));
      float lip=pow(v,5.)*t*B; r+=.20*lip; y-=.17*pow(v,8.)*t*B;
      r+=(.030+.035*t)*u*v; r-=.05*(1.-t)*pow(v,3.);
      float th=aPetal.x+u*aPetal.z+uSpin;
      y+=.050*t*v*v*sin(u*4.2+aPetal.w*6.3)+.016*sin(uTime*1.1+aPetal.w*9.+u*2.)*t*v;
      return vec3(r*sin(th),y,r*cos(th));
    }
    mat3 frame(vec3 d){ vec3 y=normalize(d); vec3 x=normalize(cross(y,vec3(0.,0.,1.)+vec3(.001,0.,0.))); return mat3(x,y,cross(x,y)); }
  `;
  const roseVS = (points) => `
    precision highp float; ${PETAL}
    attribute vec2 aGlyph; uniform float uPx, uShow; uniform vec3 uEye, cDeep, cMain, cEdge;
    varying vec3 vCol; varying float vGlyph, vA;
    void main(){
      vec3 p=petal(aUV), du=petal(aUV+vec2(.03,0.))-p, dv=petal(aUV+vec2(0.,.03))-p;
      vec3 n=normalize(cross(du,dv)); mat3 B=frame(uDir);
      vec3 w=uPos+B*(p*uScale); n=B*n; vec3 e=normalize(uEye-w); if(dot(n,e)<0.) n=-n;
      vec3 l=normalize(vec3(-.35,.85,.65)); float dif=clamp(dot(n,l)*.62+.42,0.,1.);
      float t=aPetal.y, v=aUV.y;
      float in_=dot(B*vec3(sin(aPetal.x+aUV.x*aPetal.z+uSpin),0.,cos(aPetal.x+aUV.x*aPetal.z+uSpin)),e);
      float shade=smoothstep(.30,.92,v+(1.-t)*.10);
      vec3 c=mix(cDeep*.55,cMain,shade);
      c=mix(c,cEdge,smoothstep(.72,1.,v)*mix(.16,.62,t)+t*.10*shade);
      c=mix(c,cMain*1.25,(1.-smoothstep(.0,.34,t))*.65*shade);
      c*=mix(.34,1.20,dif)*mix(.62,1.,smoothstep(-.5,.5,in_));
      ${points ? `
      w+=e*.012*uScale;
      c*=1.02+.30*sin(uTime*1.7+aGlyph.y*40.);
      gl_Position=uVP*vec4(w,1.); gl_PointSize=max(1.,uPx*uScale*mix(.041,.056,t)/gl_Position.w); vGlyph=aGlyph.x;`
    : `c*=.13; gl_Position=uVP*vec4(w,1.); vGlyph=0.;`}
      vCol=c; vA=uShow;
    }`;
  const GLYPH_FS = `
    precision mediump float; uniform sampler2D uAtlas; varying vec3 vCol; varying float vGlyph, vA;
    void main(){ vec2 q=gl_PointCoord; float g=floor(vGlyph+.5);
      float a=texture2D(uAtlas,vec2((g+q.x)/8.,q.y)).a*vA; if(a<.30) discard;
      gl_FragColor=vec4(sqrt(max(vCol,0.)),a); }`;
  const SOLID_FS = `precision mediump float; varying vec3 vCol; varying float vGlyph, vA; void main(){ if(vA<.5) discard; gl_FragColor=vec4(sqrt(max(vCol,0.)),1.); }`;

  // الورق والسيقان والأوراق والشريطة والبحر والنجوم: نقاط تتجمع بمكانها
  const CLOUD_VS = `
    precision highp float; uniform mat4 uVP; uniform float uPx, uTime, uT;
    attribute vec3 aPos; attribute vec3 aCol; attribute vec4 aInfo; // size, glyph, delay, kind
    varying vec3 vCol; varying float vGlyph, vA;
    void main(){
      vec3 p=aPos; float k=aInfo.w, h=fract(sin(dot(aPos.xy,vec2(12.9898,78.233)))*43758.5453);
      float s=clamp((uT-aInfo.z-h*.5)/1.5,0.,1.); s=1.-pow(1.-s,3.);
      vA=1.; vec3 c=aCol; float tw=1.;
      if(k<.5){ vec3 d=vec3(sin(h*91.),cos(h*57.),sin(h*23.)); p+=d*(1.-s)*.9; p.y-=(1.-s)*.6; tw=(.80+.35*sin(uTime*1.6+h*40.))*s*s; vA=smoothstep(0.,.35,s); }
      else if(k<1.5){ float y=sin(p.x*1.5+uTime*.9)*.075+sin(p.z*2.1-uTime*.7+p.x*.6)*.06+sin((p.x+p.z)*4.-uTime*1.6)*.018;
        p.y+=y; tw=.35+max(0.,y*7.+.25)+.9*pow(max(0.,sin(uTime*.8+h*60.)),14.); vA=smoothstep(0.,1.,s); }
      else { tw=.45+.55*sin(uTime*(.5+h)+h*50.); vA=smoothstep(0.,1.,s); }
      gl_Position=uVP*vec4(p,1.); gl_PointSize=max(1.,uPx*aInfo.x/gl_Position.w);
      vGlyph=aInfo.y; vCol=c*tw;
    }`;
  // بتلات تطير
  const FALL_VS = `
    precision highp float; uniform mat4 uVP; uniform float uPx, uTime, uT; attribute vec4 aSeed; uniform vec3 cMain, cEdge;
    varying vec3 vCol; varying float vRot, vFlip, vA;
    void main(){
      float f=fract(aSeed.w+uTime*(.035+.03*aSeed.y)); float a=aSeed.x*6.283;
      vec3 p=vec3(cos(a),0.,sin(a))*(1.3+2.6*aSeed.z); p.y=3.-f*6.2;
      p.x+=.35*sin(uTime*.7+aSeed.y*20.); p.z+=.3*cos(uTime*.5+aSeed.z*20.);
      gl_Position=uVP*vec4(p,1.); gl_PointSize=uPx*(.12+.10*aSeed.y)/gl_Position.w;
      vRot=uTime*(.5+aSeed.z)+aSeed.x*9.; vFlip=.35+.65*abs(sin(uTime*(.6+aSeed.y)+aSeed.z*9.));
      vCol=mix(cMain*.65,cEdge*.8,aSeed.y*.5); vA=smoothstep(0.,.1,f)*smoothstep(1.,.88,f)*smoothstep(1.,4.,uT);
    }`;
  const FALL_FS = `
    precision mediump float; varying vec3 vCol; varying float vRot, vFlip, vA;
    void main(){ vec2 q=gl_PointCoord*2.-1.; float c=cos(vRot),s=sin(vRot); q=mat2(c,-s,s,c)*q; q.x/=vFlip;
      float w=.62*sqrt(max(0.,1.-q.y*q.y))*(1.-.42*q.y); float d=w-abs(q.x);
      float notch=smoothstep(.0,.22,length(q-vec2(0.,-1.02))-.10); float a=smoothstep(0.,.16,d)*notch*vA; if(a<.03) discard;
      gl_FragColor=vec4(sqrt(vCol*(.45+.55*(.5-q.y*.5))),a*.9); }`;
  const TAG_VS = `
    precision highp float; uniform mat4 uVP; attribute vec2 aUV; uniform float uTime, uShow; varying vec2 vUV; varying float vA;
    void main(){ vUV=aUV; vA=uShow; vec2 q=(aUV-vec2(.93,.5))*vec2(.92,.40); float r=-.38+.05*sin(uTime*1.2), c=cos(r), s=sin(r);
      q=vec2(c*q.x-s*q.y,s*q.x+c*q.y); q.x*=-1.; q.x*=-1.; gl_Position=uVP*vec4(vec3(-.42,-1.62,.62)+vec3(q,0.),1.); }`;
  const TAG_FS = `precision mediump float; uniform sampler2D uAtlas; varying vec2 vUV; varying float vA;
    void main(){ vec4 c=texture2D(uAtlas,vec2(vUV.x,1.-vUV.y)); if(c.a*vA<.02) discard; gl_FragColor=vec4(c.rgb,c.a*vA); }`;
  const QUAD_VS = `attribute vec2 aUV; varying vec2 vUV; void main(){ vUV=aUV; gl_Position=vec4(aUV*2.-1.,0.,1.); }`;
  const BLUR_FS = `precision mediump float; uniform sampler2D uTex; uniform vec2 uStep; uniform float uCut; varying vec2 vUV;
    vec3 s(vec2 o){ vec3 t=texture2D(uTex,vUV+o*uStep).rgb; return max(t*t-uCut,0.); }
    void main(){ gl_FragColor=vec4(sqrt(s(vec2(0.))*.227+(s(vec2(1.385))+s(vec2(-1.385)))*.316+(s(vec2(3.231))+s(vec2(-3.231)))*.0703),1.); }`;
  const FINAL_FS = `precision mediump float; uniform sampler2D uTex, uB1, uB2; varying vec2 vUV; uniform float uTime, uGlow;
    void main(){ vec3 a=texture2D(uTex,vUV).rgb,b=texture2D(uB1,vUV).rgb,d=texture2D(uB2,vUV).rgb; vec3 c=a*a*1.35+b*b*.42+d*d*.50; c=max(mix(vec3(dot(c,vec3(.3,.5,.2))),c,1.22),0.);
      vec2 q=vUV-vec2(.5,.60); c+=vec3(.020,.0015,.008)*exp(-dot(q,q)*7.)*uGlow;
      c*=1.-.55*dot(vUV-.5,vUV-.5)*1.6; c=pow(1.-exp(-c*1.25),vec3(.4545));
      c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.98,78.23))+uTime)*43758.5)-.5)*.014; gl_FragColor=vec4(c,1.); }`;

  const P = {
    rose: program(roseVS(true), GLYPH_FS), body: program(roseVS(false), SOLID_FS),
    cloud: program(CLOUD_VS, GLYPH_FS), fall: program(FALL_VS, FALL_FS), tag: program(TAG_VS, TAG_FS),
    blur: program(QUAD_VS, BLUR_FS), final: program(QUAD_VS, FINAL_FS),
  };

  /* ---------- بيانات الوردة ---------- */
  const letters = [CONFIG.name];     // كل نقطة بالورد هي الاسم كامل
  const HEART = 5, DOT = 6;
  const cycle = [0, 0, 0, HEART];
  const dens = small ? 0.80 : 1;
  const rp = [], bodyV = [], bodyI = [];
  const LAYERS = [[2, 0, 1.75], [3, 0.10, 1.30], [4, 0.22, 1.02], [5, 0.37, 0.86], [6, 0.55, 0.76], [7, 0.76, 0.66], [8, 1, 0.58]]; // عدد البتلات، مكان الطبقة، العرض
  const petals = LAYERS.flatMap(([n, t, w], l) => Array.from({ length: n }, (_, i) => [t, ((i + (l % 2) * 0.5 + l * 0.17) / n) * TAU, w]));
  for (const [t, th, w] of petals) {
    const r0 = rnd();
    const rows = Math.round(mix(17, 25, t) * dens);
    for (let i = 0; i < rows; i++) {
      const v = mix(0.24, 1, (i + 0.5) / rows), cols = Math.round(mix(12, 34, t) * (0.40 + 0.60 * v) * dens);
      for (let j = 0; j < cols; j++) {
        const u = mix(-0.98, 0.98, (j + 0.5) / cols), g = cycle[(((-j + i * 2) % cycle.length) + cycle.length) % cycle.length];
        rp.push(u, v, th, t, w, r0, g, rnd());
      }
    }
    const A = 10, B = 12, base = bodyV.length / 8;
    for (let i = 0; i <= B; i++) for (let j = 0; j <= A; j++) bodyV.push(mix(-1, 1, j / A), i / B, th, t, w, r0, 0, 0);
    for (let i = 0; i < B; i++) for (let j = 0; j < A; j++) { const a = base + i * (A + 1) + j, b = a + A + 1; bodyI.push(a, a + 1, b, b, a + 1, b + 1); }
  }
  const ROSE_LAYOUT = [["aUV", 2], ["aPetal", 4], ["aGlyph", 2]];
  const roseBuf = buffer(new Float32Array(rp)), roseN = rp.length / 8;
  const bodyBuf = buffer(new Float32Array(bodyV)), bodyIdx = buffer(new Uint16Array(bodyI), gl.ELEMENT_ARRAY_BUFFER), bodyN = bodyI.length;

  // الوردة الوسطى أولاً، وبعدها الباقي وحدة وحدة
  const roses = [{ pos: [0, 0.62, 0.10], dir: [0, 1, 0.55], s: 0.74, at: 0.2, spin: 0 }];
  const ring = 7;
  for (let i = 0; i < ring; i++) {
    const a = (i / ring) * TAU + 0.45, up = Math.cos(a) > 0 ? 0 : 0.10;
    roses.push({ pos: [Math.sin(a) * 0.98, 0.20 + up, Math.cos(a) * 0.86], dir: [Math.sin(a) * 1.05, 1, Math.cos(a) * 1.05 + 0.28], s: 0.545, at: 5.2 + ((i * 3) % ring) * 0.42, spin: i * 1.7 });
  }

  /* ---------- نقاط الباقة ---------- */
  const cl = [];
  const put = (x, y, z, c, m, size, g, delay, kind = 0) => cl.push(x, y, z, c[0] * m, c[1] * m, c[2] * m, size, g, delay, kind);
  const letter = (i) => cycle[((i % cycle.length) + cycle.length) % cycle.length];
  const NECK = -1.42;
  // السيقان
  roses.forEach((r) => {
    const top = norm3(r.dir).map((d, i) => r.pos[i] - d * 0.50 * r.s);
    for (let i = 0; i < 90 * dens; i++) {
      const t = i / (90 * dens), q = t * t * (3 - 2 * t);
      for (let k = 0; k < 3; k++) { const a = k * 2.1; put(mix(top[0], r.pos[0] * 0.10, q) + 0.022 * Math.cos(a), mix(top[1], NECK, t), mix(top[2], r.pos[2] * 0.10, q) + 0.022 * Math.sin(a), C.leaf, 0.75, 0.030, letter(i), 2.2 + t); }
    }
  });
  // أوراق الشجر حول الورد
  for (let n = 0; n < 34; n++) {
    const a = n * 2.39996, R = 0.98 + 0.22 * rnd(), y0 = mix(-0.62, -0.28, rnd());
    const c = [Math.sin(a) * R, y0, Math.cos(a) * R * 0.92], out = [Math.sin(a + 0.5 * (rnd() - 0.5)), 0.10 + 0.55 * rnd(), Math.cos(a)], side = [Math.cos(a), 0.2 * (rnd() - 0.5), -Math.sin(a)];
    for (let i = 0; i < 13; i++) for (let j = -3; j <= 3; j++) {
      const l = i / 12, w = 0.15 * Math.sin(Math.PI * Math.pow(l, 0.8)) * (j / 3), d = l * 0.40;
      put(c[0] + out[0] * d + side[0] * w, c[1] + out[1] * d * 0.8 + side[1] * w - Math.abs(w) * 0.3, c[2] + out[2] * d + side[2] * w, C.leaf, j === 0 ? 1.7 : 0.65 + 0.5 * l, 0.034, letter(i + j + 9), 3.0 + rnd() * 1.2);
    }
  }
  // ورق التغليف: مخروط بطيات، وجوّاه تنورة صغيرة
  const PLEAT = 11;
  for (let i = 0; i < 40 * dens; i++) {
    const t = i / (40 * dens), n = Math.round(mix(34, 135, t) * dens);
    for (let j = 0; j < n; j++) {
      const a = (j / n) * TAU, back = 0.5 - 0.5 * Math.cos(a), f = 1 + 0.085 * Math.cos(a * PLEAT) * t;
      const top = -0.22 + 0.52 * back + 0.07 * Math.cos(a * PLEAT), R = mix(0.17, 1.34, Math.pow(t, 0.80)) * f, y = mix(NECK, top, t);
      const crest = 0.5 + 0.5 * Math.cos(a * PLEAT);
      put(R * Math.sin(a), y, R * Math.cos(a) * 0.94, C.paper, (0.08 + 0.42 * crest * crest) * (t > 0.95 ? 2.4 : 1), 0.027, letter(j), 2.0 + t * 1.1);
    }
  }
  for (let i = 0; i < 26 * dens; i++) {
    const t = i / (26 * dens), n = Math.round(mix(34, 66, t) * dens);
    for (let j = 0; j < n; j++) { const a = (j / n) * TAU, f = 1 + 0.13 * Math.cos(a * 9) * t, R = mix(0.17, 0.46, Math.pow(t, 0.7)) * f; put(R * Math.sin(a), NECK - t * 0.85, R * Math.cos(a), C.paper, 0.10 + 0.42 * Math.pow(0.5 + 0.5 * Math.cos(a * 9), 2), 0.027, letter(j), 2.4 + t); }
  }
  // الشريطة
  const RIB = 2.9;
  for (let i = 0; i < 90; i++) for (let k = -2; k <= 2; k++) { const a = (i / 90) * TAU; put(0.205 * Math.sin(a), NECK + k * 0.027, 0.205 * Math.cos(a), C.paper, 0.62, 0.036, letter(i), RIB); }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 88; i++) for (let k = -4; k <= 4; k++) {
      const a = (i / 88) * TAU, x = s * (0.30 - 0.30 * Math.cos(a)), y = 0.20 * Math.sin(a) * (0.55 + 0.45 * Math.abs(x) / 0.6) + 0.07 * Math.abs(x);
      put(x, NECK + y + k * 0.010, 0.27 + k * 0.026 + 0.05 * Math.sin(a), C.paper, 0.22 + 0.55 * (0.5 - 0.5 * Math.cos(a * 2)), 0.036, letter(i), RIB + 0.3 + i / 200);
    }
    for (let i = 0; i < 60; i++) for (let k = -4; k <= 4; k++) {
      const t = i / 60; if (t > 0.94 && Math.abs(k) < (t - 0.94) * 60) continue;
      put(s * (0.04 + 0.30 * t + 0.05 * Math.sin(t * 5)) + k * 0.017, NECK - t * 0.98, 0.27 + 0.17 * t + 0.05 * Math.sin(t * 6 + s), C.paper, 0.20 + 0.50 * Math.sin(t * 6 + 1) ** 2, 0.036, letter(i - k + 8), RIB + 0.4 + t * 0.6);
    }
  }
  for (let i = 0; i < 90; i++) for (let k = 0; k < 2; k++) { const a = rnd() * TAU, b = Math.acos(2 * rnd() - 1); put(0.075 * Math.sin(b) * Math.cos(a), NECK + 0.06 * Math.cos(b), 0.29 + 0.05 * Math.sin(b) * Math.sin(a), C.paper, 0.75, 0.034, letter(i), RIB + 0.3); }
  for (let i = 0; i < 16; i++) { const t = i / 15; put(mix(0, -0.42, t), mix(NECK, -1.62, t) - 0.05 * Math.sin(t * Math.PI), mix(0.33, 0.62, t), C.paper, 1.1, 0.020, DOT, 4.2); }
  // البحر: اسمها موج
  const sx = small ? 92 : 130, sz = small ? 34 : 44;
  for (let i = 0; i < sx; i++) for (let j = 0; j < sz; j++) {
    const x = mix(-6.5, 6.5, (i + rnd() * 0.7) / sx), z = mix(-6, 3.2, (j + rnd() * 0.7) / sz), d = Math.hypot(x, z * 0.8);
    put(x, -2.62, z, C.wave, 1.5 * Math.exp(-d * d * 0.055), 0.050, letter(i), 1.6 + d * 0.35, 1);
  }
  for (let i = 0; i < 420; i++) { const a = rnd() * TAU, e = Math.asin(mix(-0.1, 1, rnd())), R = 15; put(R * Math.cos(e) * Math.sin(a), R * Math.sin(e) - 1, R * Math.cos(e) * Math.cos(a), [1, 0.82, 0.92], 0.25 + 0.75 * rnd() ** 4, 0.035 + 0.07 * rnd() ** 3, DOT, 0, 2); }
  const cloudBuf = buffer(new Float32Array(cl)), cloudN = cl.length / 10;
  const CLOUD_LAYOUT = [["aPos", 3], ["aCol", 3], ["aInfo", 4]];
  const FALLN = calm ? 0 : small ? 34 : 48;
  const fallBuf = buffer(new Float32Array(Array.from({ length: Math.max(1, FALLN) * 4 }, rnd)));
  const quadBuf = buffer(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]));

  /* ---------- الحروف والبطاقة ---------- */
  const texture = (src) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.generateMipmap(gl.TEXTURE_2D);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  };
  const heart = (g, x, y, s) => { g.beginPath(); g.moveTo(x, y + s * 0.9); g.bezierCurveTo(x - s * 1.6, y - s * 0.1, x - s * 0.8, y - s * 1.1, x, y - s * 0.35); g.bezierCurveTo(x + s * 0.8, y - s * 1.1, x + s * 1.6, y - s * 0.1, x, y + s * 0.9); g.fill(); };
  let atlas, tagTex;
  const makeTextures = () => {
    const S = 128, c = document.createElement("canvas"); c.width = S * 8; c.height = S; let g = c.getContext("2d");
    g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "alphabetic";
    letters.forEach((ch, i) => {
      g.font = `700 100px Mouj, serif`; let m = g.measureText(ch);
      const w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent, k = (S * 0.96) / Math.max(w, h);
      g.save(); g.translate(i * S + S / 2, S / 2); g.scale(k, k);
      g.fillText(ch, (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
      g.lineWidth = 3; g.strokeStyle = "#fff"; g.strokeText(ch, (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); g.restore();
    });
    heart(g, HEART * S + S / 2, S / 2, S * 0.30);
    g.beginPath(); g.arc(DOT * S + S / 2, S / 2, S * 0.40, 0, TAU); g.fill();
    atlas = texture(c);
    const t = document.createElement("canvas"); t.width = 512; t.height = 256; g = t.getContext("2d");
    g.translate(256, 128); g.beginPath(); g.moveTo(-240, -104); g.lineTo(190, -104); g.lineTo(242, -52); g.lineTo(242, 52); g.lineTo(190, 104); g.lineTo(-240, 104); g.closePath();
    g.fillStyle = "#2a0d1b"; g.fill(); g.strokeStyle = "#f3dbe5"; g.lineWidth = 5; g.stroke();
    g.globalCompositeOperation = "destination-out"; g.beginPath(); g.arc(205, 0, 12, 0, TAU); g.fill(); g.globalCompositeOperation = "source-over";
    g.fillStyle = "#ffe3ee"; g.textAlign = "center"; g.textBaseline = "middle"; g.direction = "rtl";
    let fs = 112; do { g.font = `700 ${fs}px Mouj, serif`; fs -= 4; } while (g.measureText(CONFIG.tag).width > 370 && fs > 24);
    g.fillText(CONFIG.tag, -28, 0);
    tagTex = texture(t);
  };

  /* ---------- التوهج ---------- */
  let W = 0, H = 0, T = {}, depth;
  const target = (w, h, withDepth) => {
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (withDepth) { depth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth); }
    return { tex, fb, w, h };
  };
  let quality = 1;
  const resize = () => {
    const d = Math.min(devicePixelRatio || 1, 2) * quality, w = Math.max(2, Math.round(innerWidth * d)), h = Math.max(2, Math.round(innerHeight * d));
    if (w === W && h === H) return;
    W = canvas.width = w; H = canvas.height = h;
    for (const t of Object.values(T)) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
    if (depth) gl.deleteRenderbuffer(depth);
    const q = (n) => [Math.max(2, W >> n), Math.max(2, H >> n)];
    T = { scene: target(W, H, true), h1: target(...q(1)), h2: target(...q(1)), a: target(...q(2)), b: target(...q(2)), c: target(...q(4)), d: target(...q(4)) };
  };
  addEventListener("resize", resize);

  /* ---------- الكاميرا واللمس ---------- */
  const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const viewProj = (eye, at, f, asp) => {
    const z = norm(eye.map((v, i) => v - at[i])), x = norm(cross([0, 1, 0], z)), y = cross(z, x), n = 0.3, fr = 40, A = (fr + n) / (n - fr), B = (2 * fr * n) / (n - fr);
    const V = [x, y, z].map((r) => [...r, -dot(r, eye)]);
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) { o[c * 4] = (V[0][c] * f) / asp; o[c * 4 + 1] = V[1][c] * f; o[c * 4 + 2] = V[2][c] * A + (c === 3 ? B : 0); o[c * 4 + 3] = -V[2][c]; }
    return o;
  };
  let yaw = 0, pitch = 0, vy = 0, zoom = 0, zoomTo = 0, pinch = 0, tapAt = 0, moved = 0;
  const fingers = new Map();
  const gap = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  const setZoom = (v) => { zoomTo = clamp(v); };
  canvas.addEventListener("pointerdown", (e) => {
    fingers.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId);
    if (fingers.size === 1) moved = 0;
    if (fingers.size === 2) { pinch = gap(); moved = 99; vy = 0; }
  });
  canvas.addEventListener("pointermove", (e) => {
    const p = fingers.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p[0], dy = e.clientY - p[1];
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size === 2) { const g = gap(); setZoom(zoomTo + Math.log(g / pinch) * 0.75); pinch = g; return; } // إصبعين: تقريب
    if (fingers.size > 2) return;
    moved += Math.abs(dx) + Math.abs(dy);
    const slowIn = mix(1, 0.35, zoom); vy = -dx * 0.006 * slowIn; yaw += vy;
    pitch = clamp(pitch + dy * 0.004 * slowIn, -0.28, 0.75);
  });
  const lift = (e) => {
    if (!fingers.delete(e.pointerId)) return;
    if (e.type === "pointerup" && fingers.size === 0 && moved < 10) { // لمستين ورا بعض: تقريب أو رجوع
      const now = e.timeStamp; if (now - tapAt < 340) { setZoom(zoomTo > 0.4 ? 0 : 0.85); tapAt = 0; } else tapAt = now;
    }
  };
  for (const n of ["pointerup", "pointercancel"]) canvas.addEventListener(n, lift);
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); setZoom(zoomTo - e.deltaY * 0.0011); }, { passive: false });
  for (const n of ["gesturestart", "gesturechange"]) document.addEventListener(n, (e) => e.preventDefault()); // سفاري
  $("plus").addEventListener("click", () => setZoom(zoomTo + 0.3));
  $("minus").addEventListener("click", () => setZoom(zoomTo - 0.3));

  /* ---------- القصة ---------- */
  let t0 = null, music = null;
  const start = () => {
    if (t0 !== null) return;
    t0 = performance.now(); $("intro").classList.add("gone");
    if (CONFIG.music) { music = new Audio(CONFIG.music); music.loop = true; music.volume = 0.7; music.play().catch(() => {}); }
  };
  $("intro").addEventListener("click", start);
  document.addEventListener("visibilitychange", () => { if (music) document.hidden ? music.pause() : music.play().catch(() => {}); });
  const FIRST = 3.4, EACH = 4.6, lineEl = $("line");
  let shown = -2;
  const captions = (t) => {
    const k = (t - FIRST) / EACH, i = Math.floor(k), on = k >= 0 && i < CONFIG.lines.length && k - i < 0.80;
    if (on && shown !== i) { lineEl.textContent = CONFIG.lines[i]; shown = i; }
    lineEl.classList.toggle("on", on);
    // الصورة تطلع كبيرة بالنص 6 ثواني، وبعدها تصغر وتصعد فوق الباقة
    const showAt = FIRST + CONFIG.lines.length * EACH - 0.4;
    photo.classList.toggle("on", t > showAt);
    if (!photoTouched) photo.classList.toggle("big", t < showAt + 6);
    document.body.classList.toggle("near", zoom > 0.12);
    document.body.classList.toggle("free", t > 7);
    $("hint").classList.toggle("on", t > showAt + (CONFIG.photo ? 7 : 1.5));
    $("final").classList.toggle("on", t > Math.max(9.6, FIRST + (CONFIG.lines.length - 0.4) * EACH));
  };

  /* ---------- الرسم ---------- */
  const use = (p) => { gl.useProgram(p.p); return p.u; };
  const tex = (u, unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u, unit); };
  const quad = (prog) => { bind(prog, quadBuf, [["aUV", 2]]); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
  let facing = 0, last = 0, slow = 0, frames = 0;

  const draw = (time, t) => {
    const asp = W / H, k = ease(1.3, 5.6, t);
    // على الموبايل نبتعد أكثر حتى الباقة كلها تبيّن
    const far = asp < 1 ? mix(9.1, 7.8, clamp((asp - 0.45) / 0.4)) : 6.9; let dist = mix(asp < 1 ? 3.7 : 3.1, far, k);
    const a = yaw + (calm ? 0 : Math.sin(time * 0.22) * mix(0.38, 0.05, zoom) * k + (1 - k) * 0.30), el = clamp(mix(0.62, 0.20, k) + pitch, -0.05, 1.1);
    // التقريب: ننزل من بعيد لحد ما الحروف تنقري
    const z = zoom * k; dist = mix(dist, asp < 1 ? 2.05 : 2.0, 1 - Math.pow(1 - z, 1.6));
    const at = [0, mix(mix(0.86, -0.62, k), 0.26, ease(0, 0.7, z)), 0], eye = [at[0] + dist * Math.cos(el) * Math.sin(a), at[1] + dist * Math.sin(el), at[2] + dist * Math.cos(el) * Math.cos(a)];
    facing = a; const f = 2.35, VP = viewProj(eye, at, f, asp), px = f * H * 0.5;

    gl.bindFramebuffer(gl.FRAMEBUFFER, T.scene.fb); gl.viewport(0, 0, W, H);
    gl.depthMask(true); gl.clearColor(0.030, 0.012, 0.026, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);

    for (const pass of ["body", "rose"]) {
      const prog = P[pass], u = use(prog);
      gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3fv(u.uEye, eye); gl.uniform1f(u.uTime, time);
      gl.uniform3fv(u.cDeep, C.deep); gl.uniform3fv(u.cMain, C.main); gl.uniform3fv(u.cEdge, C.edge);
      if (pass === "rose") { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.uniform1f(u.uPx, px); tex(u.uAtlas, 0, atlas); bind(prog, roseBuf, ROSE_LAYOUT); }
      else { bind(prog, bodyBuf, ROSE_LAYOUT); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bodyIdx); }
      for (const r of roses) {
        const g = ease(r.at, r.at + 1.6, t), b = r === roses[0] ? mix(0.12, 1, ease(0, 3.2, t)) : ease(r.at + 0.2, r.at + 3.0, t); if (g <= 0) continue;
        gl.uniform3fv(u.uPos, r.pos); gl.uniform3fv(u.uDir, r.dir); gl.uniform1f(u.uScale, r.s * mix(r === roses[0] ? 0.55 : 0.05, 1, g)); gl.uniform1f(u.uBloom, b); gl.uniform1f(u.uSpin, r.spin); gl.uniform1f(u.uShow, 1);
        if (pass === "rose") gl.drawArrays(gl.POINTS, 0, roseN); else gl.drawElements(gl.TRIANGLES, bodyN, gl.UNSIGNED_SHORT, 0);
      }
    }
    let u = use(P.cloud); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform1f(u.uPx, px); gl.uniform1f(u.uTime, time); gl.uniform1f(u.uT, t); tex(u.uAtlas, 0, atlas);
    bind(P.cloud, cloudBuf, CLOUD_LAYOUT); gl.drawArrays(gl.POINTS, 0, cloudN);
    gl.depthMask(false);
    u = use(P.tag); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform1f(u.uTime, calm ? 0 : time); gl.uniform1f(u.uShow, ease(4.2, 5.4, t)); tex(u.uAtlas, 0, tagTex); quad(P.tag);
    if (FALLN) { u = use(P.fall); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform1f(u.uPx, px); gl.uniform1f(u.uTime, time); gl.uniform1f(u.uT, t); gl.uniform3fv(u.cMain, C.main); gl.uniform3fv(u.cEdge, C.edge); bind(P.fall, fallBuf, [["aSeed", 4]]); gl.drawArrays(gl.POINTS, 0, FALLN); }

    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    const blur = (from, to, x, y, cut) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb); gl.viewport(0, 0, to.w, to.h); const q = use(P.blur); tex(q.uTex, 0, from.tex); gl.uniform2f(q.uStep, x / to.w, y / to.h); gl.uniform1f(q.uCut, cut); quad(P.blur); };
    blur(T.scene, T.h1, 0.7, 0, 0.05); blur(T.h1, T.h2, 0, 0.7, 0); blur(T.h2, T.a, 1, 0, 0); blur(T.a, T.b, 0, 1, 0); blur(T.b, T.c, 1, 0, 0); blur(T.c, T.d, 0, 1, 0); blur(T.d, T.c, 1.8, 0, 0); blur(T.c, T.d, 0, 1.8, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    u = use(P.final); tex(u.uTex, 0, T.scene.tex); tex(u.uB1, 1, T.b.tex); tex(u.uB2, 2, T.d.tex); gl.uniform1f(u.uTime, time % 10); gl.uniform1f(u.uGlow, 1); quad(P.final);
  };

  const loop = (now) => {
    requestAnimationFrame(loop);
    if (t0 === null) return;
    const time = (now - t0) / 1000, t = Math.max(0, time), dt = now - last; last = now;
    if (!fingers.size) { yaw += vy; vy *= 0.94; }
    if (zoomTo > 0.15 && !fingers.size && Math.abs(vy) < 0.0008) { // وإحنا قريبين، ننجذب لأقرب وردة
      const step = TAU / ring, off = (facing - 0.45) / step; yaw += (Math.round(off) - off) * step * (1 - Math.exp(-dt / 600));
    }
    zoom += (zoomTo - zoom) * (1 - Math.exp(-dt / 140));
    // إذا الجهاز بطيء ننزل الدقة حتى تبقى الحركة ناعمة
    if (dt < 200) { frames++; slow += dt > 30 ? 1 : 0; if (frames === 60) { if (slow > 36 && quality > 0.65) { quality *= 0.8; resize(); } frames = slow = 0; } }
    captions(t); draw(calm ? 0 : t, calm ? 60 : t);
  };

  Promise.race([document.fonts.load("700 60px Mouj", CONFIG.name), new Promise((r) => setTimeout(r, 2500))]).catch(() => {}).then(() => {
    makeTextures(); resize(); requestAnimationFrame(loop);
    canvas.addEventListener("webglcontextlost", () => location.reload());
  });
  window.__preview = (t, z = 0) => { t0 = 0; zoom = zoomTo = z; $("intro").classList.add("gone"); captions(t); draw(t, t); }; // للفحص فقط
})();
