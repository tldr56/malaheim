// Pluie de scénarios : chaque point est un tirage de la simulation de Monte-Carlo,
// rangé dans un histogramme de points. Les points tombent à la première apparition,
// puis sautent vers leur nouvelle place à chaque changement de réglage.

type P = { x: number; y: number; x0: number; y0: number; tx: number; ty: number; vy: number; t0: number; dur: number; arc: number; mode: 0 | 1 | 2; c: number };
export type Rain = {
  set: (vals: number[], cls: number[], dom: [number, number], mode: 'idle' | 'rain' | 'hop' | 'snap') => void;
  resize: () => void;
  px: (v: number) => number;
  width: () => number;
};

export function makeRain(cv: HTMLCanvasElement, colors: string[], glow: (string | null)[] = []): Rain {
  const ctx = cv.getContext('2d')!;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let P: P[] = []; let W = 0, H = 0, dpr = 1, raf = 0;
  let vals: number[] = [], cls: number[] = [], dom: [number, number] = [0, 1];

  const size = () => { dpr = Math.min(2, window.devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); };
  const px = (v: number) => ((v - dom[0]) / (dom[1] - dom[0] || 1)) * W;

  function targets() {
    if (!W) return;
    const pitch = W < 420 ? 3.2 : 4; const per = W < 420 ? 2 : 3;
    const B = Math.max(16, Math.floor(W / (per * pitch + 1.6))); const bw = W / B;
    const bins: number[][] = Array.from({ length: B }, () => []);
    vals.forEach((v, k) => bins[Math.min(B - 1, Math.max(0, Math.floor((px(v) / W) * B)))].push(k));
    const maxRows = Math.max(1, ...bins.map((b) => Math.ceil(b.length / per)));
    const vp = Math.min(pitch, (H - 6) / maxRows);
    bins.forEach((b, i) => {
      b.sort((p, q) => cls[q] - cls[p] || vals[p] - vals[q]);
      const left = i * bw + (bw - per * pitch) / 2 + pitch / 2;
      b.forEach((k, n) => { const p = P[k]; p.tx = left + (n % per) * pitch; p.ty = H - 3 - Math.floor(n / per) * vp; p.c = cls[k]; });
    });
  }
  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const r = W < 420 ? 1.2 : 1.45;
    colors.forEach((col, c) => {
      ctx.fillStyle = col; const g = glow[c];
      if (g) { ctx.shadowColor = g; ctx.shadowBlur = 6; } else ctx.shadowBlur = 0;
      ctx.beginPath();
      for (const p of P) if (p.c === c && p.y > -6) { ctx.moveTo(p.x + r, p.y); ctx.arc(p.x, p.y, r, 0, 6.2832); }
      ctx.fill();
    });
    ctx.shadowBlur = 0;
  }
  function step(now: number) {
    let moving = false;
    for (const p of P) {
      if (p.mode === 1) {
        moving = true; if (now < p.t0) continue;
        p.vy += 0.55; p.y += p.vy;
        if (p.y >= p.ty) { p.y = p.ty; p.vy *= -0.28; if (Math.abs(p.vy) < 0.9) { p.vy = 0; p.mode = 0; } }
      } else if (p.mode === 2) {
        moving = true; const t = Math.min(1, Math.max(0, (now - p.t0) / p.dur)); const e = 1 - Math.pow(1 - t, 3);
        p.x = p.x0 + (p.tx - p.x0) * e; p.y = p.y0 + (p.ty - p.y0) * e - Math.sin(Math.PI * t) * p.arc;
        if (t >= 1) p.mode = 0;
      }
    }
    return moving;
  }
  function loop() {
    if (raf) return;
    const f = (now: number) => { const m = step(now); draw(); raf = m ? requestAnimationFrame(f) : 0; };
    raf = requestAnimationFrame(f);
  }
  const snap = () => { P.forEach((p) => { p.mode = 0; p.x = p.tx; p.y = p.ty; }); draw(); };

  return {
    set(v, c, d, mode) {
      vals = v; cls = c; dom = d;
      while (P.length < v.length) P.push({ x: 0, y: -20, x0: 0, y0: 0, tx: 0, ty: 0, vy: 0, t0: 0, dur: 0, arc: 0, mode: 0, c: 0 });
      P.length = v.length;
      if (!W) size();
      targets();
      if (mode === 'idle') return;
      const now = performance.now();
      if (reduce || mode === 'snap') { snap(); return; }
      if (mode === 'rain') P.forEach((p) => { p.mode = 1; p.x = p.tx; p.y = -10 - Math.random() * H * 0.9; p.vy = 0; p.t0 = now + Math.random() * 1200; });
      else P.forEach((p) => { p.mode = 2; p.x0 = p.x; p.y0 = p.y; p.t0 = now + Math.random() * 200; p.dur = 560 + Math.random() * 240; p.arc = 8 + Math.random() * 28; });
      loop();
    },
    resize() { const w = cv.clientWidth, h = cv.clientHeight; if (w === W && h === H) return; size(); targets(); snap(); },
    px,
    width: () => W,
  };
}

// Vue des tirages d'un simulateur : budget de chaque scénario, vert s'il est rentabilisé sur l'horizon.
// L'axe va du 1er au 98,5e centile ; les dépassements extrêmes s'empilent au bord droit (« et plus »).
export function scenarioView(mc: any) {
  const bud: number[] = mc.draws.budget;
  const cls = mc.draws.be.map((x: number) => (Number.isFinite(x) ? 1 : 0));
  const s = [...bud].sort((x, y) => x - y); const q = (p: number) => s[Math.round(p * (s.length - 1))];
  const lo = q(0.01), hi = q(0.985);
  const dom: [number, number] = [lo - (hi - lo) * 0.04, hi + (hi - lo) * 0.02];
  const vals = bud.map((v) => Math.min(dom[1], Math.max(dom[0], v)));
  const nOk = cls.reduce((a: number, b: number) => a + b, 0);
  return { vals, cls, dom, lo: Math.max(0, dom[0]), hi, nOk, nKo: cls.length - nOk };
}
