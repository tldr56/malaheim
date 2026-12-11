// Test de résistance aux forces majeures : guerre, détroit fermé, pénurie, grève portuaire.
// Simulation semaine par semaine du stock des articles exposés, sans et avec stock stratégique, puis 1 000 scénarios.
// Moteur pur (sans DOM), testable sous Node.

export const SCEN = [
  {
    id: 'detroit', t: 'Détroit fermé', s: 'Mer Rouge, Suez, Ormuz',
    d: 'Les navires contournent par le cap de Bonne-Espérance : les livraisons en route arrivent en retard, le fret s’envole.',
    p: { delay: [1, 1.5, 2.5], cut: [0, 0, 0], dur: [12, 26, 52], freight: [50, 150, 300], transit: [1, 1.5, 2.5] },
    src: ['worldbank', 'bcg'],
  },
  {
    id: 'guerre', t: 'Guerre ou sanctions', s: 'Un pays fournisseur coupé',
    d: 'Les achats venant du pays touché s’arrêtent jusqu’à ce qu’un autre fournisseur soit trouvé et qualifié.',
    p: { delay: [0, 0, 0], cut: [80, 100, 100], dur: [8, 16, 26], freight: [0, 20, 50], transit: [0, 0, 0] },
    src: ['cabinet'],
  },
  {
    id: 'penurie', t: 'Pénurie', s: 'Composants, matière, énergie',
    d: 'Les fournisseurs livrent au prorata : une partie seulement de ce que vous commandez arrive, pendant des mois.',
    p: { delay: [0, 0, 0], cut: [20, 40, 60], dur: [13, 26, 52], freight: [0, 0, 20], transit: [0, 0, 0] },
    src: ['susquehanna'],
  },
  {
    id: 'greve', t: 'Grève portuaire', s: 'Port ou frontière fermés',
    d: 'Plus rien n’entre pendant quelques semaines, puis le flux reprend.',
    p: { delay: [1, 2, 4], cut: [0, 0, 0], dur: [1, 2, 4], freight: [0, 20, 50], transit: [0, 0, 0] },
    src: ['cabinet'],
  },
];

export const RPARAMS = [
  { id: 'delay', t: 'Semaines sans aucune livraison au début', unit: 'sem.', min: 0, max: 12, step: 0.5 },
  { id: 'cut', t: 'Approvisionnement perdu pendant l’événement', unit: '%', min: 0, max: 100, step: 5 },
  { id: 'dur', t: 'Durée de l’événement', unit: 'sem.', min: 1, max: 78, step: 1 },
  { id: 'freight', t: 'Hausse du coût du transport exposé', unit: '%', min: 0, max: 500, step: 10 },
  { id: 'transit', t: 'Semaines de transit en plus', unit: 'sem.', min: 0, max: 8, step: 0.5 },
];

export const RINPUTS = [
  { id: 'expo', t: 'Part de vos achats touchée', unit: '%', min: 1, max: 100, step: 1, d: 'Achats venant de la zone, de la route ou du fournisseur concerné.' },
  { id: 'frExpo', t: 'Part de vos coûts de transport sur ce flux', unit: '%', min: 0, max: 100, step: 1, d: 'Souvent bien plus faible que la part des achats.' },
  { id: 'usable', t: 'Part du stock réellement utilisable', unit: '%', min: 10, max: 100, step: 5, d: 'Un article en excès ne remplace pas celui qui manque. Valeur prudente : 70 %.' },
  { id: 'buffer', t: 'Stock stratégique testé', unit: 'sem.', min: 0, max: 26, step: 1, d: 'Semaines de besoin des articles touchés, gardées en plus.' },
];

// Hypothèses propres au test (les autres viennent du diagnostic : marge, coût de possession)
export const RHYP = [
  { id: 'lostR', t: 'Clients perdus pendant une rupture longue', unit: '%', c: 50, lo: 30, hi: 70, src: 'cabinet', d: 'Quand la rupture dure des semaines, une part des clients achète ailleurs pour de bon. Les autres attendent : leurs ventes sont décalées, pas perdues.' },
];

export const RSOURCES = {
  worldbank: { t: 'Banque mondiale, Will a prolonged rerouting of ships from Suez trigger a new supply chain crisis?, 2024', u: 'https://blogs.worldbank.org/trade/will-prolonged-rerouting-ships-suez-trigger-new-supply-chain-crisis', d: 'Le détour par le cap de Bonne-Espérance ajoute 7 à 10 jours entre l’Asie et l’Europe ; les taux spot ont été multipliés par huit sur certaines routes par rapport à 2019.' },
  bcg: { t: 'BCG, What’s Next for Container Shipping in the Red Sea Crisis, 2024', u: 'https://media-publications.bcg.com/Whats-Next-for-Container-Shipping-in-the-Red-Sea-Crisis.pdf', d: 'Environ 10 jours de plus vers l’Europe du Nord ; taux de fret multipliés par 4 à 7 depuis octobre 2023.' },
  susquehanna: { t: 'Susquehanna Financial Group, délais des semi-conducteurs, cité par The Register, 2022', u: 'https://www.theregister.com/2022/04/14/semiconductor_lead_times/', d: 'Délais moyens passés de 13,9 semaines à l’automne 2020 à 26,6 semaines en mars 2022.' },
};

export function rdefaults() {
  const sc = SCEN[0];
  return { scen: sc.id, expo: 30, frExpo: 15, usable: 70, buffer: 4, p: Object.fromEntries(RPARAMS.map((x) => [x.id, sc.p[x.id][1]])) };
}
export const presetOf = (id) => { const sc = SCEN.find((s) => s.id === id) || SCEN[0]; return Object.fromEntries(RPARAMS.map((x) => [x.id, sc.p[x.id][1]])); };

// Une simulation : stock des articles exposés, semaine par semaine.
// D : besoin hebdomadaire exposé, au coût d'achat (k€) ; S0 : stock disponible au départ ; wait : part des clients qui attendent.
// Après l'événement, les fournisseurs livrent au-delà du besoin (capacité de rattrapage) : on sert d'abord les commandes
// en attente, puis on reconstitue le stock jusqu'à son niveau de départ.
export const CATCHUP = 0.3; // livraisons possibles au-delà du besoin, après l'événement : 30 % (hypothèse du cabinet)
export function simulate(D, S0, p, wait = 0.5) {
  const end = Math.max(p.dur, p.delay);
  const series = [S0]; const short = []; const back = [0];
  let S = S0; let B = 0; let first = -1; let shortage = 0; let served = 0; let back2normal = -1;
  const Hmax = Math.ceil(end) + 104;
  let t = 0;
  for (; t < Hmax; t++) {
    let a;
    if (t < Math.floor(p.delay)) a = 0;
    else if (t < p.delay) a = D * (1 - (p.delay - t)); // fraction de semaine
    else if (t < p.dur) a = D * (1 - p.cut / 100);
    else a = D * (1 + CATCHUP);
    let avail = S + a;
    const miss = Math.max(0, D - avail);
    if (miss > 1e-9 && first < 0) first = t;
    shortage += miss; short.push(miss);
    avail = Math.max(0, avail - D);
    B += miss * wait; // commandes de clients qui attendent
    const sv = Math.min(B, t >= end ? avail : 0); B -= sv; avail -= sv; served += sv;
    S = avail; series.push(S); back.push(B);
    if (t >= end && back2normal < 0 && B < 1e-6 && S >= S0 - 1e-6) back2normal = t + 1;
    if (t >= end + 2 && back2normal >= 0 && t >= back2normal + 2) { t++; break; }
  }
  return { series, short, back, first, shortage, served, back2normal, H: t };
}

// P : profil de l'entreprise (CA en M€, montants en k€) ; R : réglages du test ; h : hypothèses (fractions)
export function stress(P, R, h, p = R.p) {
  const cogs = P.ca * 1000 * (1 - P.marge / 100);
  const D = cogs * (R.expo / 100) / 52;
  const active = P.stock * (1 - P.dorm / 100);
  // Tout le stock n'aide pas : un article en excès ne remplace pas celui qui manque
  const S0 = active * (R.expo / 100) * (R.usable / 100);
  const B = R.buffer * D;
  const cover = D > 0 ? S0 / D : 0;
  const run = (S) => {
    const s = simulate(D, S, p, 1 - h.lost);
    const lostSales = s.shortage / (1 - P.marge / 100) * h.lost; // au prix de vente
    const lostMargin = lostSales * (P.marge / 100);
    const delayed = s.shortage / (1 - P.marge / 100) * (1 - h.lost);
    const servedSales = s.served / (1 - P.marge / 100); // commandes livrées après coup, au prix de vente
    return { ...s, lostSales, lostMargin, delayed, servedSales };
  };
  const a = run(S0); const b = run(S0 + B);
  const freight = P.tr * (R.frExpo / 100) * (p.freight / 100) * (p.dur / 52);
  const transitCash = D * p.transit; // marchandise payée qui reste plus longtemps en mer
  const transitCost = transitCash * h.hold * (p.dur / 52);
  const costA = a.lostMargin + freight + transitCost;
  const costB = b.lostMargin + freight + transitCost;
  const bufHold = B * h.hold; // coût annuel du stock stratégique
  const avoided = costA - costB;
  const breakEven = avoided > 0 ? bufHold / avoided : Infinity;
  const needWeeks = D > 0 ? a.shortage / D : 0; // stock stratégique qui évite toute rupture
  return { needWeeks, D, S0, B, cover, a, b, freight, transitCash, transitCost, costA, costB, bufHold, avoided, breakEven, cogs };
}

// Courbe de protection : coût de l'événement et coût annuel du stock stratégique, de 0 à 26 semaines
export function protection(P, R, h, max = 26) {
  const out = [];
  for (let w = 0; w <= max; w++) {
    const s = stress(P, { ...R, buffer: w }, h);
    out.push({ w, cost: s.costB, hold: s.bufHold, avoided: s.avoided, be: s.breakEven });
  }
  return out;
}

// Sensibilité : coût de l'événement quand un seul paramètre passe au bas puis au haut de sa fourchette
export function rtornado(P, R, h, lostRange) {
  const sc = SCEN.find((x) => x.id === R.scen);
  const base = stress(P, R, h).costA;
  const rows = RPARAMS.map((x) => {
    const c = R.p[x.id]; const ref = sc ? sc.p[x.id] : null;
    const lo = ref && ref[1] > 0 ? c * ref[0] / ref[1] : c * 0.6;
    const hi = ref && ref[1] > 0 ? c * ref[2] / ref[1] : c * 1.4;
    const clamp = (v) => Math.min(x.max, Math.max(x.min, v));
    const a = stress(P, { ...R, p: { ...R.p, [x.id]: clamp(lo) } }, h).costA;
    const b = stress(P, { ...R, p: { ...R.p, [x.id]: clamp(hi) } }, h).costA;
    return { id: x.id, t: x.t, lo: Math.min(a, b), hi: Math.max(a, b), mid: base };
  });
  const u = [Math.max(10, R.usable * 0.7), Math.min(100, R.usable * 1.3)].map((v) => stress(P, { ...R, usable: v }, h).costA);
  rows.push({ id: 'usable', t: 'Part du stock réellement utilisable', lo: Math.min(...u), hi: Math.max(...u), mid: base });
  const l = lostRange.map((v) => stress(P, R, { ...h, lost: v }).costA);
  rows.push({ id: 'lostR', t: 'Clients perdus pendant une rupture longue', lo: Math.min(...l), hi: Math.max(...l), mid: base });
  return rows.map((x) => ({ ...x, spread: x.hi - x.lo })).filter((x) => x.spread > 0.5).sort((a, b) => b.spread - a.spread);
}

// 1 000 scénarios : paramètres de l'événement tirés autour des valeurs choisies, ruptures perdues tirées dans leur fourchette
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function tri(r, lo, c, hi) { if (hi <= lo) return c; const u = r(); const f = (c - lo) / (hi - lo); return u < f ? lo + Math.sqrt(u * (hi - lo) * (c - lo)) : hi - Math.sqrt((1 - u) * (hi - lo) * (hi - c)); }
const quant = (arr, q) => { const s = [...arr].sort((x, y) => x - y); const i = (s.length - 1) * q; const lo = Math.floor(i); return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo); };

export function stressMC(P, R, h, lostRange, n = 1000) {
  const seed = JSON.stringify([P, R]).split('').reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) | 0, 11);
  const r = rng(seed); const A = []; const Bv = [];
  for (let k = 0; k < n; k++) {
    // Chaque paramètre est tiré dans la fourchette de l'événement, recalée sur la valeur choisie ;
    // pour un événement personnalisé, de moins 40 % à plus 40 % autour de la valeur choisie.
    const sc = SCEN.find((x) => x.id === R.scen);
    const p = {};
    for (const x of RPARAMS) {
      const c = R.p[x.id]; const ref = sc ? sc.p[x.id] : null;
      const lo = ref && ref[1] > 0 ? c * ref[0] / ref[1] : c * 0.6;
      const hi = ref && ref[1] > 0 ? c * ref[2] / ref[1] : c * 1.4;
      p[x.id] = Math.min(x.max, Math.max(x.min, tri(r, lo, c, hi)));
    }
    if (R.p.cut >= 100) p.cut = 100;
    const lost = tri(r, lostRange[0], h.lost, lostRange[1]);
    const s = stress(P, R, { ...h, lost }, p);
    A.push(s.costA); Bv.push(s.costB);
  }
  return { a10: quant(A, 0.1), a50: quant(A, 0.5), a90: quant(A, 0.9), b10: quant(Bv, 0.1), b50: quant(Bv, 0.5), b90: quant(Bv, 0.9) };
}
