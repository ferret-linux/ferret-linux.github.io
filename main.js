// Ferret Linux: split-flap board, world shaders, image picker, copy buttons. No dependencies.
const REG = "ghcr.io/ferret-linux/";
const CHARS = " abcdefghijklmnopqrstuvwxyz0123456789-";
const REDUCE = matchMedia("(prefers-reduced-motion: reduce)").matches;
const NARROW = matchMedia("(max-width: 600px)");

const WORLDS = {
  koral: { name: "Koral-OS", desk: "KDE Plasma", bg: [0.016, 0.078, 0.102], a: [1, 0.416, 0.302], b: [0.184, 0.831, 0.769], c: [0.75, 0.95, 0.92], css: "#ff6a4d", on: "#1a0703" },
  rubin: { name: "Rubin-OS", desk: "GNOME in ruby", bg: [0.07, 0.024, 0.04], a: [1, 0.176, 0.333], b: [1, 0.56, 0.66], c: [0.96, 0.79, 0.82], css: "#ff2d55", on: "#1c0309" },
  norix: { name: "Norix-OS", desk: "niri and MangoWC", bg: [0.027, 0.024, 0.102], a: [0.545, 0.482, 1], b: [0.369, 0.94, 1], c: [0.89, 0.87, 1], css: "#8b7bff", on: "#0b0824" },
  mink:  { name: "Mink-OS", desk: "headless core", bg: [0.078, 0.067, 0.051], a: [0.878, 0.643, 0.345], b: [0.624, 0.682, 0.478], c: [0.95, 0.87, 0.77], css: "#e0a458", on: "#1a1206" },
};
const VARIANTS = { mx: "stripped", gx: "gaming", vx: "dev + VMs", dx: "dev" };

function parse(name) {
  const parts = name.split("-");
  return { world: parts[0], variant: parts.find(p => p in VARIANTS) || "", nvidia: name.endsWith("-nvidia") };
}

/* ── Split-flap board ─────────────────────────────────────── */
function Board(el, len) {
  const NB = " ";
  el.innerHTML = Array.from({ length: len }, () =>
    `<span class="cell is-blank" data-c=" " aria-hidden="true"><span class="u"><i>${NB}</i></span><span class="l"><i>${NB}</i></span><span class="fu"><i>${NB}</i></span><span class="fl"><i>${NB}</i></span></span>`).join("");
  const cells = [...el.children];
  const timers = new Set();
  const glyph = ch => (ch === " " ? NB : ch);
  const setAll = (cell, ch) => { cell.querySelectorAll("i").forEach(i => (i.textContent = glyph(ch))); cell.dataset.c = ch; cell.classList.toggle("is-blank", ch === " "); };
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };

  function flip(cell, ch, ms) {
    const old = cell.dataset.c;
    const [u, l, fu, fl] = cell.children;
    u.firstChild.textContent = fl.firstChild.textContent = glyph(ch);
    l.firstChild.textContent = fu.firstChild.textContent = glyph(old);
    cell.classList.remove("is-blank", "is-flip");
    cell.style.setProperty("--fd", ms / 2 + "ms");
    cell.dataset.c = ch;
    requestAnimationFrame(() => {
      if (cell.dataset.c !== ch) return;
      cell.classList.add("is-flip");
      later(() => { cell.classList.remove("is-flip"); setAll(cell, ch); }, ms + 10);
    });
  }

  // shortcut: a few random letters then the target, instead of walking the whole alphabet
  function path(from, to) {
    if (from === to) return [];
    const out = [];
    for (let k = 2 + Math.floor(Math.random() * 3); k > 0; k--) out.push(CHARS[1 + Math.floor(Math.random() * (CHARS.length - 1))]);
    return [...out, to];
  }

  let last = "";
  const formatTarget = (text) => {
    const m = NARROW.matches && text.match(/^([^-]+-[^-]+-?)(.*)$/);
    el.classList.toggle("flap--one-row", NARROW.matches && (!m || !m[2]));
    return (m ? m[1].padEnd(len / 2) + m[2] : text).padEnd(len).slice(0, len);
  };
  NARROW.addEventListener("change", () => last && api.snap(last));
  const api = {
    snap(text) {
      last = text;
      timers.forEach(clearTimeout); timers.clear();
      const target = formatTarget(text);
      cells.forEach((cell, i) => {
        cell.classList.remove("is-flip");
        setAll(cell, target[i]);
      });
    },
    set(text) {
      last = text;
      timers.forEach(clearTimeout); timers.clear();
      const target = formatTarget(text);
      cells.forEach((cell, i) => {
        cell.classList.remove("is-flip");
        if (REDUCE) return setAll(cell, target[i]);
        const ms = 150;
        path(cell.dataset.c, target[i]).forEach((ch, s) => later(() => flip(cell, ch, ms), i * 28 + s * (ms + 20)));
      });
    },
  };
  return api;
}

/* ── World shader: aurora (0) / caustics (1) / facets (2) ─── */
const FRAG = `precision mediump float;
uniform vec2 R; uniform float T, M, I; uniform vec3 BG, A, B, C;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+1.),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int k=0;k<5;k++){v+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
void main(){
  vec2 p=(gl_FragCoord.xy-.5*R)/R.y; float t=T*.05;
  vec2 q=vec2(fbm(p*1.4+t),fbm(p*1.4-t+3.1));
  float f=fbm(p*1.2+q*1.6+vec2(t*.6,-t*.4));
  vec3 col=BG;
  if(M<.5){
    float y=p.y-.2*(f-.5)*2.;
    float r1=exp(-pow((y-.26-.07*sin(p.x*2.1+t*2.))*3.4,2.));
    float r2=exp(-pow((y+.12-.18*(q.x-.5)-.05*sin(p.x*3.1-t*1.7))*4.2,2.));
    float rays=.45+.55*fbm(vec2(p.x*6.+t*1.5,p.y*.7-t*.3));
    col=BG+A*r1*rays*.78+B*r2*rays*.5+C*pow(r1*rays,5.)*.35;
    col=mix(BG,col,I);
  } else if(M<1.5){
    vec2 w=mod(p*4.2+vec2(0.,T*.03),6.2831)-250.; vec2 i=w; float c=1.; float tt=T*.22;
    for(int k=0;k<4;k++){float t2=tt*(1.-3.5/float(k+1));i=w+vec2(cos(t2-i.x)+sin(t2+i.y),sin(t2-i.y)+cos(t2+i.x));c+=1./length(vec2(w.x/(sin(i.x+t2)/.005),w.y/(cos(i.y+t2)/.005)));}
    c/=4.; c=1.17-pow(c,1.4); float caus=clamp(pow(abs(c),8.),0.,1.);
    float depth=smoothstep(-.8,.6,p.y);
    col=BG+B*.24*f*depth+mix(B,C,.55)*caus*.85*depth+A*pow(smoothstep(.62,1.,q.y),2.)*.38;
    float rr=length(p), front=I*1.35;
    float reveal=1.-smoothstep(front-.35,front,rr);
    float ring=exp(-pow((rr-front+.035*smoothstep(.05,.6,rr)*sin(atan(p.y,p.x)*7.+T*2.))*10.,2.))*(1.-I);
    col=mix(BG,col,reveal)+mix(B,C,.5)*ring*.7;
  } else {
    vec2 g=p*2.3+vec2(t*.5,t*.2); vec2 i=floor(g); float md=9.,md2=9.; vec2 id=vec2(0.);
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 o=vec2(float(x),float(y));vec2 r=o+vec2(h(i+o),h(i+o+7.))-fract(g);float d=dot(r,r);if(d<md){md2=md;md=d;id=i+o;}else if(d<md2){md2=d;}}
    float s=h(id); float edge=smoothstep(0.,.05,sqrt(md2)-sqrt(md));
    float glint=pow(.5+.5*sin(T*.6+s*40.),6.);
    vec3 face=mix(A*.14,B*.24,s*s)*(.35+.65*f);
    vec3 base=mix(BG,face,.85)*(.5+.5*edge), glow=mix(A,C,.4)*(1.-edge)*(.12+.5*glint);
    // intro: the cut lines catch light first, centre outward, then each face fills in behind them
    float st=length(p)*.5+s*.2, k=I*1.35;
    col=mix(BG,base,smoothstep(st+.15,st+.6,k))+glow*smoothstep(st,st+.3,k);
  }
  float v=smoothstep(1.3,.15,length(p*vec2(.85,1.15))); col*=mix(.3,1.,v);
  col+=(h(gl_FragCoord.xy+fract(T))-.5)*.012;
  gl_FragColor=vec4(col,1.);
}`;

function Shader(canvas, mode, world, bg) {
  const gl = canvas.getContext("webgl", { antialias: false });
  if (!gl) return null;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}"));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const u = Object.fromEntries(["R", "T", "M", "I", "BG", "A", "B", "C"].map(k => [k, gl.getUniformLocation(prog, k)]));
  const scale = mode === 2 ? 0.75 : 0.5;
  const w = WORLDS[world];
  const cur = { bg: bg || w.bg, a: [...w.a], b: [...w.b], c: [...w.c] };
  let tgt = { a: w.a, b: w.b, c: w.c }, visible = true, raf = 0;
  const t0 = performance.now();

  function size() {
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  function frame(now) {
    for (const k of ["a", "b", "c"]) for (let j = 0; j < 3; j++) cur[k][j] += (tgt[k][j] - cur[k][j]) * (REDUCE ? 1 : 0.035);
    gl.uniform2f(u.R, canvas.width, canvas.height);
    gl.uniform1f(u.T, REDUCE ? 20 : (now - t0) / 1000 + 20);
    gl.uniform1f(u.M, mode);
    const k = REDUCE ? 1 : Math.min(1, (now - t0) / (mode === 2 ? 2000 : 1400));
    gl.uniform1f(u.I, k * k * (3 - 2 * k));
    gl.uniform3fv(u.BG, cur.bg); gl.uniform3fv(u.A, cur.a); gl.uniform3fv(u.B, cur.b); gl.uniform3fv(u.C, cur.c);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!REDUCE && visible && !document.hidden) raf = requestAnimationFrame(frame);
  }
  const start = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); };
  size(); start();
  addEventListener("resize", () => { size(); start(); });
  document.addEventListener("visibilitychange", start);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); }).observe(canvas);
  return { to(key) { const x = WORLDS[key]; tgt = { a: x.a, b: x.b, c: x.c }; start(); } };
}

/* ── Norix: niri's scrolling strip, wrapped into a slowly turning ring of tiled windows ── */
function Ring(canvas) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const VIO = [139, 123, 255], CYA = [94, 240, 255], LAV = [226, 221, 255];
  const PRESETS = [1, 1.5, 2];                    // niri's ⅓ · ½ · ⅔ column widths
  const GAP = 0.14, H = 0.3, VGAP = 0.022, TILT = 0.42, DIST = 5.5;
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const cols = Array.from({ length: 26 }, (_, i) => {
    const w = PRESETS[Math.floor(rnd() * 3)], n = 1 + Math.floor(rnd() * 2.4);
    const cuts = n === 1 ? [] : n === 2 ? [0.42 + rnd() * 0.2] : [0.3 + rnd() * 0.1, 0.62 + rnd() * 0.1];
    const wins = [0, ...cuts, 1].slice(0, -1).map((y0, k, a) => ({ y0, y1: k + 1 < a.length ? a[k + 1] : 1,
      bars: Array.from({ length: 2 + Math.floor(rnd() * 4) }, () => 0.25 + rnd() * 0.65) }));
    return { w, tw: w, wins, order: 0 };
  });
  // intro order: front columns land first, the rest sweep in around the ring
  cols.forEach((c, i) => (c.order = Math.min(i, cols.length - i) / (cols.length / 2)));
  const mix = (a, b, k) => a.map((v, j) => Math.round(v + (b[j] - v) * k));
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a.toFixed(3)})`;
  const ease = x => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3));
  let W = 0, Hc = 0, dpr = 1, visible = true, raf = 0, last = 0, focus = 0, focusT = 0, nextResize = 3.5;
  const t0 = performance.now();

  function size() {
    dpr = Math.min(2, devicePixelRatio || 1);
    W = canvas.width = Math.round(canvas.clientWidth * dpr);
    Hc = canvas.height = Math.round(canvas.clientHeight * dpr);
  }
  function draw(t, dt) {
    // spin starts brisk and settles into a slow drift, like a scroll easing to rest
    const theta = t * 0.06 + 0.9 * (1 - Math.exp(-t / 0.8)) - 0.9;
    if (!REDUCE && t > nextResize) {
      const c = cols[Math.floor(Math.random() * cols.length)];
      c.tw = PRESETS.filter(p => p !== c.tw)[Math.floor(Math.random() * 2)];
      nextResize = t + 3.2 + Math.random() * 1.6;
    }
    if (!REDUCE && t > 2.6 && t - focusT > 2.4) { focus = (focus + 1) % cols.length; focusT = t; }
    for (const c of cols) c.w += (c.tw - c.w) * (1 - Math.exp(-dt * 3));
    const total = cols.reduce((s, c) => s + c.w + GAP, 0), k = (Math.PI * 2) / total;

    const f = Math.min(W * (W < Hc ? 0.82 : 0.56), Hc * 0.62) * DIST, cx = W / 2, cy = Hc * 0.56;
    const ct = Math.cos(TILT), st = Math.sin(TILT);
    const proj = (a, y, r) => {                    // ring point → screen, plus depth 0 (back) … 1 (front)
      const x = Math.sin(a + theta) * r, z = Math.cos(a + theta) * r;
      const yy = y * ct - z * st, zz = y * st + z * ct, s = f / (DIST - zz);
      return [cx + x * s, cy - yy * s, (z / r + 1) / 2];
    };

    ctx.clearRect(0, 0, W, Hc);

    // the floor: a pool of light, and a neon ring that traces itself around on arrival
    const fy = -H / 2 - 0.06, fp = REDUCE ? 1 : ease((t - 0.05) / 1.6), N = 96;
    const ring = Array.from({ length: N + 1 }, (_, n) => proj((n / N) * Math.PI * 2 - theta, fy, 1.04));
    const xs = ring.map(q => q[0]), ys = ring.map(q => q[1]);
    const fx0 = (Math.min(...xs) + Math.max(...xs)) / 2, fy0 = (Math.min(...ys) + Math.max(...ys)) / 2;
    const rx = (Math.max(...xs) - Math.min(...xs)) / 2, ry = (Math.max(...ys) - Math.min(...ys)) / 2;
    ctx.save(); ctx.translate(fx0, fy0); ctx.scale(1, ry / rx);
    const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    [[0, 0.11], [0.35, 0.085], [0.6, 0.05], [0.8, 0.02], [1, 0]].forEach(([o, al]) => pool.addColorStop(o, rgba(VIO, al * fp)));
    ctx.fillStyle = pool; ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    ctx.lineCap = "round";
    for (let n = 0; n < (N / 2) * fp; n++) {    // starts at the front and runs both ways round to the back
      for (const m of [n, N - 1 - n]) {
        const [x0, y0, d] = ring[m], [x1, y1] = ring[m + 1], col = mix(CYA, VIO, Math.min(1, Math.max(0, x0 / W)));
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
        ctx.lineWidth = dpr * 7; ctx.strokeStyle = rgba(col, 0.07 * (0.3 + d)); ctx.stroke();
        ctx.lineWidth = dpr * 1.4; ctx.strokeStyle = rgba(col, 0.75 * (0.25 + 0.75 * d)); ctx.stroke();
      }
    }

    const quads = [];
    let a = 0;
    cols.forEach((c, i) => {
      const a0 = a + GAP * k / 2, a1 = a0 + c.w * k; a += (c.w + GAP) * k;
      const p = REDUCE ? 1 : ease((t - 0.15 - c.order * 0.9) / 1.1);   // this column's arrival
      const pe = REDUCE ? 1 : ease((t - 0.1 - c.order * 0.9) / 0.8);   // its edges lead the glass
      if (pe <= 0) return;
      const r = 1 + (1 - p) * 0.45;
      const fo = i === focus ? ease((t - focusT) / 0.6) : i === (focus + cols.length - 1) % cols.length ? 1 - ease((t - focusT) / 0.6) : 0;
      c.wins.forEach((w, j) => {
        const lift = (1 - p) * (j % 2 ? -0.3 : 0.3);
        const y0 = H / 2 - w.y0 * H - (j ? VGAP / 2 : 0) + lift, y1 = H / 2 - w.y1 * H + (j < c.wins.length - 1 ? VGAP / 2 : 0) + lift;
        const pts = [proj(a0, y0, r), proj(a1, y0, r), proj(a1, y1, r), proj(a0, y1, r)];
        const depth = (pts[0][2] + pts[1][2]) / 2;
        quads.push({ pts, depth, w, a0, a1, y0, y1, r, p, pe, fo: j === 0 ? fo : 0 });
      });
    });
    quads.sort((q1, q2) => q1.depth - q2.depth);

    ctx.lineJoin = "round";
    for (const q of quads) {
      const { pts, depth, p, pe } = q;
      const lean = (pts[0][0] + pts[1][0]) / 2 / W;                    // light: cyan on the left, violet on the right
      const col = mix(CYA, VIO, Math.min(1, Math.max(0, lean)));
      const vis = 0.25 + 0.75 * depth;
      ctx.beginPath(); pts.forEach(([x, y], n) => (n ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
      ctx.fillStyle = rgba(col, (0.035 + 0.08 * depth) * p); ctx.fill();
      ctx.lineWidth = dpr * (0.8 + 0.7 * depth);
      ctx.strokeStyle = rgba(col, (0.12 + 0.68 * depth) * pe); ctx.stroke();
      if (q.fo > 0) {
        ctx.lineWidth = dpr * 2.2; ctx.strokeStyle = rgba(CYA, 0.9 * q.fo * vis); ctx.stroke();
        ctx.lineWidth = dpr * 9; ctx.strokeStyle = rgba(CYA, 0.12 * q.fo * vis); ctx.stroke();
      }
      // a title-bar rule and a few lines of "text", in the pane's own plane
      const span = q.a1 - q.a0, top = q.y0 - 0.045, line = (u0, u1, y, al) => {
        const A = proj(q.a0 + span * u0, y, q.r), B = proj(q.a0 + span * u1, y, q.r);
        ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.strokeStyle = rgba(LAV, al); ctx.stroke();
      };
      ctx.lineWidth = dpr * (0.6 + 0.8 * depth);
      line(0.06, 0.94, top, (0.08 + 0.18 * depth) * p);
      q.w.bars.forEach((len, n) => { const y = top - 0.04 - n * 0.032; if (y > q.y1 + 0.02) line(0.08, 0.08 + 0.84 * len, y, (0.05 + 0.14 * depth) * p); });
    }
  }
  function frame(now) {
    const t = (now - t0) / 1000, dt = Math.min(0.05, last ? t - last : 0); last = t;
    draw(REDUCE ? 30 : t, dt);
    if (!REDUCE && visible && !document.hidden) raf = requestAnimationFrame(frame);
  }
  const start = () => { cancelAnimationFrame(raf); last = 0; raf = requestAnimationFrame(frame); };
  size(); start();
  addEventListener("resize", () => { size(); start(); });
  document.addEventListener("visibilitychange", start);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); }).observe(canvas);
}

/* ── Home: the board flips through real images by itself ──── */
function initHome(root) {
  const LIST = ["koral-os", "rubin-os", "norix-os-dx", "mink-os-vx", "koral-os-gx-nvidia", "rubin-os-gx-nvidia",
                "norix-os-mx", "mink-os-nvidia", "koral-os-dx", "rubin-os-vx", "norix-os-gx-nvidia", "mink-os-mx"];
  const board = Board(root.querySelector("[data-flap]"), 18);
  const cmd = root.querySelector("[data-cmd]");
  const sr = root.querySelector("[data-board-text]");
  const caption = root.querySelector("[data-home-caption]");
  const worldBtns = [...root.querySelectorAll("[data-world-pick]")];
  const pauseBtn = root.querySelector("[data-board-pause]");
  const canvas = document.querySelector("canvas.fx");
  const fx = canvas && Shader(canvas, 0, "koral", [0.039, 0.043, 0.055]);
  let i = 0, manualPaused = REDUCE;
  const activeHolds = new Set();

  function syncPauseUi() {
    if (!pauseBtn) return;
    pauseBtn.setAttribute("aria-pressed", String(manualPaused));
    pauseBtn.textContent = manualPaused ? "Play" : "Pause";
  }

  function show(name, immediate = false) {
    const { world, variant, nvidia } = parse(name), w = WORLDS[world];
    // the hero's accent follows the world on the board, like the aurora does
    root.style.setProperty("--accent", w.css);
    root.style.setProperty("--on-accent", w.on);
    if (immediate) board.snap(name);
    else board.set(name);
    cmd.textContent = `sudo bootc switch ${REG}${name}:latest`;
    sr.textContent = `${REG}${name}:latest`;
    if (caption) {
      const vLabel = variant ? `${variant} (${VARIANTS[variant]})` : "general";
      caption.textContent = `${w.name}: ${w.desk}, ${vLabel}, ${nvidia ? "NVIDIA + CUDA" : "standard GPU"}`;
    }
    worldBtns.forEach(btn => {
      const on = btn.dataset.worldPick === world;
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-pressed", String(on));
    });
    if (fx) fx.to(world);
  }

  show(LIST[0], true);
  syncPauseUi();

  root.querySelectorAll("[data-hold]").forEach(el => {
    el.addEventListener("pointerenter", () => activeHolds.add(el));
    el.addEventListener("pointerleave", () => activeHolds.delete(el));
    el.addEventListener("focusin", () => activeHolds.add(el));
    el.addEventListener("focusout", (e) => {
      if (!el.contains(e.relatedTarget)) activeHolds.delete(el);
    });
  });

  worldBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      const idx = LIST.findIndex(item => parse(item).world === btn.dataset.worldPick);
      if (idx >= 0) { i = idx; show(LIST[i], REDUCE); }
    });
  });

  if (pauseBtn) {
    pauseBtn.addEventListener("click", () => {
      manualPaused = !manualPaused;
      syncPauseUi();
    });
  }

  setInterval(() => {
    const held = activeHolds.size > 0 || root.querySelectorAll("[data-hold] :focus").length > 0;
    if (!manualPaused && !held && !document.hidden) show(LIST[(i = (i + 1) % LIST.length)]);
  }, 4200);
}

/* ── System page: picker drives the board ──────────────────── */
function initPicker(form) {
  const sys = form.dataset.system;
  const board = Board(form.querySelector("[data-flap]"), 18);
  const cmd = form.closest("section").querySelector("[data-cmd]");
  const verify = document.getElementById("verify-cmd");
  const sr = form.querySelector("[data-board-text]");
  function render(immediate = false) {
    const fd = new FormData(form);
    const name = sys + (fd.get("variant") ? "-" + fd.get("variant") : "") + (fd.get("gpu") || "");
    if (immediate) board.snap(name);
    else board.set(name);
    cmd.textContent = `sudo bootc switch ${REG}${name}:latest`;
    if (verify) verify.textContent = `cosign verify --key cosign.pub ${REG}${name}:latest`;
    sr.textContent = `${REG}${name}:latest`;
  }
  form.addEventListener("change", () => render(false));
  render(true);
}

/* ── Copy buttons ──────────────────────────────────────────── */
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const t = Object.assign(document.createElement("textarea"), { value: text });
    t.style.cssText = "position:fixed;opacity:0"; document.body.append(t); t.select();
    const ok = document.execCommand("copy"); t.remove(); return ok;
  }
}
const status = Object.assign(document.createElement("p"), { className: "vh" });
status.setAttribute("aria-live", "polite");
document.body.append(status);

document.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-copy], [data-text]");
  if (!btn) return;
  const src = btn.dataset.copy ? document.querySelector(btn.dataset.copy) : null;
  const text = src ? src.textContent.trim() : btn.dataset.text;
  if (!(await copyText(text))) { status.textContent = "Copy failed. Select the command and copy it manually."; return; }
  const label = btn.querySelector("[data-label]");
  const was = label ? label.textContent : "";
  btn.classList.add("is-done"); if (label) label.textContent = "Copied";
  status.textContent = "Copied: " + text;
  clearTimeout(btn._t);
  btn._t = setTimeout(() => { btn.classList.remove("is-done"); if (label) label.textContent = was; }, 1600);
});

/* ── Flavours menu: native popover, placed under its button ── */
document.querySelectorAll(".flavours[popover]").forEach((menu) => {
  const btn = document.querySelector(`[popovertarget="${menu.id}"]`);
  menu.querySelectorAll("a").forEach((a) => {
    if (a.pathname === location.pathname) { a.setAttribute("aria-current", "page"); btn.classList.add("is-here"); }
  });
  menu.addEventListener("beforetoggle", (e) => {
    btn.setAttribute("aria-expanded", e.newState === "open");
    if (e.newState !== "open") return;
    const r = btn.getBoundingClientRect(), w = menu.offsetWidth || 140, pad = 16;
    menu.style.top = `${r.bottom + scrollY + 10}px`;
    menu.style.left = `${Math.max(pad, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - pad)) + scrollX}px`;
  });
  menu.addEventListener("click", (e) => e.target.closest("a") && menu.hidePopover());
});

/* ── Page hand-off: fade into the next world's ground, the next page reveals itself ── */
const GROUND = { koral: "#04141a", rubin: "#12060a", norix: "#07061a", mink: "#14110d" };
const wash = Object.assign(document.createElement("div"), { className: "wash" });
document.body.append(wash);
addEventListener("pageshow", () => wash.classList.remove("is-on"));
document.addEventListener("click", (e) => {
  const a = e.target.closest("a[href]");
  if (REDUCE || !a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.hasAttribute("download")) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || url.pathname === location.pathname || !/(\/|\.html)$/.test(url.pathname)) return;
  const m = url.pathname.match(/distros\/(\w+)-os\//);
  e.preventDefault();
  wash.style.background = m ? GROUND[m[1]] : "#0a0b0e";
  wash.classList.add("is-on");
  setTimeout(() => (location.href = url.href), 260);
});

document.querySelectorAll("[data-home]").forEach(initHome);
document.querySelectorAll("[data-picker]").forEach(initPicker);
document.querySelectorAll("canvas.fx[data-mode]").forEach(c => Shader(c, Number(c.dataset.mode), document.body.dataset.world));
document.querySelectorAll("canvas.fx[data-ring]").forEach(Ring);
