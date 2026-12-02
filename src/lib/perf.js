// Diagnostic de performance supply chain : maturité par levier, gains chiffrés et 1 000 scénarios.
// Moteur pur (sans DOM), utilisé par la page /performance/ et testable sous Node.

export const LEVELS = ['Subi', 'Réactif', 'Maîtrisé', 'Piloté'];

export const AXES = [
  {
    id: 'sop', code: 'S&OP', t: 'Planification et S&OP', lever: 'Ventes, production et achats sur un seul plan',
    q: [
      { t: 'Comment est construit le plan de ventes ?', o: ['Il n’y a pas de prévision formalisée', 'Chaque service a la sienne', 'Une prévision commune, revue chaque mois', 'Un processus S&OP mensuel, validé par la direction'] },
      { t: 'Mesurez-vous l’erreur de prévision ?', o: ['Non', 'Ponctuellement', 'Chaque mois, sans plan d’action', 'Chaque mois, avec un plan d’action'] },
      { t: 'Ventes, production et achats décident-ils ensemble ?', o: ['Rarement', 'En cas de crise', 'Lors d’une réunion régulière', 'Par un arbitrage mensuel chiffré'] },
    ],
  },
  {
    id: 'stock', code: 'Stocks', t: 'Stocks et trésorerie', lever: 'Le bon stock, au bon endroit, sans argent dormant',
    q: [
      { t: 'Comment sont fixés les stocks de sécurité ?', o: ['Au ressenti', 'Une règle unique pour tous les articles', 'Par famille d’articles (ABC)', 'Article par article, selon la variabilité'] },
      { t: 'Connaissez-vous votre stock dormant ?', o: ['Non', 'Une estimation grossière', 'Un suivi annuel', 'Un suivi mensuel avec plan d’écoulement'] },
      { t: 'Le stock informatique est-il juste ?', o: ['Les écarts sont fréquents', 'Corrigé à l’inventaire annuel', 'Inventaire tournant en place', 'Fiabilité mesurée au-delà de 98 %'] },
    ],
  },
  {
    id: 'prod', code: 'Production', t: 'Production', lever: 'Plus de pièces bonnes, avec les mêmes machines',
    q: [
      { t: 'Mesurez-vous le TRS de vos équipements ?', o: ['Non', 'Sur quelques machines', 'Partout, sans analyse des pertes', 'Partout, avec analyse des pertes'] },
      { t: 'Comment est fait l’ordonnancement ?', o: ['Au fil de l’eau', 'Un planning sur tableur', 'Un planning hebdomadaire figé', 'Une planification à capacité finie'] },
      { t: 'Les changements de série sont-ils travaillés ?', o: ['Jamais', 'Leur durée est connue', 'Réduits sur quelques lignes', 'Une démarche SMED structurée'] },
    ],
  },
  {
    id: 'log', code: 'Logistique', t: 'Entrepôt et transport', lever: 'Moins de coût par commande expédiée',
    q: [
      { t: 'La productivité de préparation est-elle suivie ?', o: ['Non', 'Estimée', 'Mesurée', 'Mesurée et pilotée par indicateur'] },
      { t: 'Comment achetez-vous le transport ?', o: ['Tarifs historiques, jamais renégociés', 'Renégociés ponctuellement', 'Appel d’offres régulier', 'Pilotage au coût par expédition'] },
      { t: 'L’implantation de l’entrepôt est-elle revue ?', o: ['Jamais', 'Il y a plus de trois ans', 'Récemment', 'Selon les rotations, en continu'] },
    ],
  },
];

// Profil de l'entreprise (CA en M€, montants en k€)
export const INPUTS = [
  { id: 'ca', t: 'Chiffre d’affaires annuel', unit: 'M€', min: 2, max: 300, step: 1, def: 25 },
  { id: 'marge', t: 'Marge brute', unit: '%', min: 5, max: 80, step: 1, def: 35 },
  { id: 'stock', t: 'Valeur du stock moyen', unit: 'k€', min: 100, max: 60000, step: 100, def: 4000 },
  { id: 'service', t: 'Commandes livrées complètes et à l’heure', unit: '%', min: 60, max: 100, step: 1, def: 92 },
  { id: 'prod', t: 'Coûts de production directs', unit: 'k€ / an', min: 0, max: 80000, step: 100, def: 5000 },
  { id: 'log', t: 'Coûts d’entrepôt et de transport', unit: 'k€ / an', min: 0, max: 40000, step: 100, def: 2000 },
];

// Hypothèses de travail : valeur centrale, et fourchette symétrique tirée dans les 1 000 scénarios (le scénario médian reste proche du calcul central).
// Elles s'appliquent à un écart de maturité maximal, puis sont proportionnées à votre écart réel.
export const HYP = [
  { id: 'red', t: 'Réduction de stock atteignable', unit: '%', c: 15, lo: 8, hi: 22, min: 0, max: 40, d: 'Part du stock qui peut être libérée quand la maturité passe de « Subi » à « Piloté ».' },
  { id: 'hold', t: 'Coût de possession du stock', unit: '% / an', c: 20, lo: 15, hi: 25, min: 5, max: 35, d: 'Financement, stockage, assurance, obsolescence : ce que coûte chaque année un euro de stock.' },
  { id: 'lost', t: 'Ruptures qui deviennent des ventes perdues', unit: '%', c: 25, lo: 15, hi: 35, min: 0, max: 80, d: 'Part des commandes incomplètes ou en retard que le client finit par acheter ailleurs.' },
  { id: 'recov', t: 'Part de ces ventes récupérable', unit: '%', c: 50, lo: 30, hi: 70, min: 0, max: 100, d: 'Ce qu’un plan partagé et des stocks bien réglés permettent de regagner.' },
  { id: 'prodG', t: 'Gain de productivité en production', unit: '%', c: 5, lo: 2, hi: 8, min: 0, max: 20, d: 'Effet du TRS, de l’ordonnancement et des changements de série sur les coûts directs.' },
  { id: 'logG', t: 'Gain sur les coûts logistiques', unit: '%', c: 7, lo: 4, hi: 10, min: 0, max: 25, d: 'Implantation, productivité de préparation et achats de transport.' },
];

export function defaults() {
  return {
    inputs: Object.fromEntries(INPUTS.map((x) => [x.id, x.def])),
    answers: Object.fromEntries(AXES.map((a) => [a.id, a.q.map(() => null)])),
    hyp: Object.fromEntries(HYP.map((h) => [h.id, h.c])),
    noProd: false,
  };
}

// Maturité d'un levier : moyenne des réponses (0 à 3) ramenée sur 100. Une question sans réponse compte « Réactif ».
export function maturity(ans) {
  const v = ans.map((x) => (x == null ? 1 : x));
  const s = v.reduce((a, b) => a + b, 0) / (v.length * 3);
  return { score: Math.round(s * 100), s, gap: 1 - s, level: LEVELS[Math.min(3, Math.max(0, Math.floor(s * 4 - 1e-9)))], answered: ans.filter((x) => x != null).length, total: ans.length };
}

// Générateur reproductible (mêmes réponses, mêmes 1 000 scénarios)
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function tri(r, lo, c, hi) { const u = r(); const f = (c - lo) / (hi - lo || 1); return u < f ? lo + Math.sqrt(u * (hi - lo) * (c - lo)) : hi - Math.sqrt((1 - u) * (hi - lo) * (hi - c)); }
const q = (arr, p) => { const s = [...arr].sort((a, b) => a - b); const i = (s.length - 1) * p; const lo = Math.floor(i); return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo); };

// Une passe de calcul avec un jeu d'hypothèses (en fractions)
function pass(I, g, h, noProd) {
  const gStock = 0.7 * g.stock + 0.3 * g.sop;
  const gServ = 0.6 * g.sop + 0.4 * g.stock;
  const cash = I.stock * gStock * h.red;
  const holdSave = cash * h.hold;
  const lostSales = I.ca * 1000 * (1 - I.service / 100) * h.lost;
  const recovered = lostSales * gServ * h.recov;
  const marginGain = recovered * (I.marge / 100);
  const prodGain = noProd ? 0 : I.prod * g.prod * h.prodG;
  const logGain = I.log * g.log * h.logG;
  return { gStock, gServ, cash, holdSave, lostSales, recovered, marginGain, prodGain, logGain, annual: holdSave + marginGain + prodGain + logGain };
}

export function analyse(state, n = 1000) {
  const I = state.inputs; const noProd = !!state.noProd;
  const m = Object.fromEntries(AXES.map((a) => [a.id, maturity(state.answers[a.id])]));
  if (noProd) m.prod = { ...m.prod, gap: 0, na: true };
  const g = Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.gap]));
  const hc = Object.fromEntries(HYP.map((h) => [h.id, (state.hyp[h.id] ?? h.c) / 100]));
  const c = pass(I, g, hc, noProd);

  // 1 000 scénarios : chaque hypothèse est tirée dans sa fourchette, recentrée sur la valeur choisie
  const seed = JSON.stringify([I, state.answers, state.hyp, noProd]).split('').reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) | 0, 7);
  const r = rng(seed); const annual = []; const cash = [];
  for (let k = 0; k < n; k++) {
    const h = Object.fromEntries(HYP.map((x) => {
      const cc = (state.hyp[x.id] ?? x.c); const lo = cc * (x.lo / x.c); const hi = cc * (x.hi / x.c);
      return [x.id, tri(r, lo, cc, hi) / 100];
    }));
    const p = pass(I, g, h, noProd); annual.push(p.annual); cash.push(p.cash);
  }
  const mc = {
    n, annual, cash,
    p10: q(annual, 0.1), p50: q(annual, 0.5), p90: q(annual, 0.9),
    c10: q(cash, 0.1), c50: q(cash, 0.5), c90: q(cash, 0.9),
  };

  // Contribution de chaque levier au gain annuel central
  const by = [
    { id: 'sop', v: c.marginGain * 0.6 + c.holdSave * 0.3 },
    { id: 'stock', v: c.holdSave * 0.7 + c.marginGain * 0.4 },
    { id: 'prod', v: c.prodGain },
    { id: 'log', v: c.logGain },
  ].map((x) => ({ ...x, axis: AXES.find((a) => a.id === x.id) })).sort((a, b) => b.v - a.v);

  const answered = Object.values(m).reduce((a, x) => a + (x.na ? x.total : x.answered), 0);
  const total = AXES.reduce((a, x) => a + x.q.length, 0);
  return { m, g, c, mc, by, hc, answered, total, pctCA: c.annual / (I.ca * 1000) };
}

// Histogramme des 1 000 scénarios
export function histogram(values, bins = 26) {
  const lo = Math.min(...values), hi = Math.max(...values); const w = (hi - lo) / bins || 1;
  const h = Array(bins).fill(0); values.forEach((v) => { h[Math.min(bins - 1, Math.floor((v - lo) / w))]++; });
  return { lo, hi, w, h, max: Math.max(...h) };
}

// Montants : entrées en k€
export function money(k) {
  const a = Math.abs(k);
  if (a >= 1000) return `${(k / 1000).toLocaleString('fr-FR', { maximumFractionDigits: a >= 10000 ? 0 : 1 })} M€`;
  return `${(a >= 100 ? Math.round(k / 10) * 10 : Math.round(k)).toLocaleString('fr-FR')} k€`;
}
export const pct = (x, d = 0) => `${(x * 100).toLocaleString('fr-FR', { maximumFractionDigits: d, minimumFractionDigits: d })} %`;
export const num = (x, d = 2) => x.toLocaleString('fr-FR', { maximumFractionDigits: d, minimumFractionDigits: d });

// Lignes du calcul, avec les nombres de l'utilisateur
export function steps(R, I) {
  const { c, g, hc } = R;
  return [
    { k: 'Écart à combler, stocks', f: '0,7 × écart Stocks + 0,3 × écart S&OP', n: `0,7 × ${num(g.stock)} + 0,3 × ${num(g.sop)}`, v: num(c.gStock) },
    { k: 'Stock libérable', f: 'Stock × écart × réduction atteignable', n: `${money(I.stock)} × ${num(c.gStock)} × ${pct(hc.red)}`, v: money(c.cash), once: true },
    { k: 'Économie de possession', f: 'Stock libéré × coût de possession', n: `${money(c.cash)} × ${pct(hc.hold)}`, v: `${money(c.holdSave)} / an` },
    { k: 'Ventes perdues aujourd’hui', f: 'CA × taux de défaut de service × part perdue', n: `${money(I.ca * 1000)} × ${pct(1 - I.service / 100)} × ${pct(hc.lost)}`, v: `${money(c.lostSales)} / an` },
    { k: 'Marge regagnée', f: 'Ventes perdues × écart service × part récupérable × marge', n: `${money(c.lostSales)} × ${num(c.gServ)} × ${pct(hc.recov)} × ${pct(I.marge / 100)}`, v: `${money(c.marginGain)} / an` },
    { k: 'Gain en production', f: 'Coûts directs × écart Production × gain de productivité', n: `${money(I.prod)} × ${num(g.prod)} × ${pct(hc.prodG)}`, v: `${money(c.prodGain)} / an` },
    { k: 'Gain logistique', f: 'Coûts logistiques × écart Logistique × gain', n: `${money(I.log)} × ${num(g.log)} × ${pct(hc.logG)}`, v: `${money(c.logGain)} / an` },
  ];
}
