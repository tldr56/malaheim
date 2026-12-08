// Diagnostic de performance supply chain, version 2 : formules de référence, hypothèses sourcées, 1 000 scénarios.
// Moteur pur (sans DOM), utilisé par /performance/ et testable sous Node.
//
// Principes de rigueur :
// - chaque gain part d'une assiette chiffrée par l'entreprise (stock, coûts, chiffre d'affaires) ;
// - les mécanismes sont ceux des ouvrages de référence (stock de sécurité, TRS, temps de préparation) ;
// - le gain d'un levier n'est appliqué qu'à proportion de l'écart mesuré sur les questions qui le concernent ;
// - aucun double comptage : le gain de prévision sert soit à baisser le stock, soit à relever le service ;
// - les hypothèses sont visibles, sourcées quand une source existe, et tirées 1 000 fois dans leur fourchette.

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

// Profil de l'entreprise. Les six premiers suffisent ; les autres affinent (valeurs par défaut prudentes).
export const INPUTS = [
  { id: 'ca', t: 'Chiffre d’affaires annuel', unit: 'M€', min: 2, max: 1500, step: 1, def: 120, core: true },
  { id: 'marge', t: 'Marge brute', unit: '%', min: 5, max: 80, step: 1, def: 35, core: true },
  { id: 'stock', t: 'Valeur du stock moyen', unit: 'k€', min: 100, max: 300000, step: 100, def: 18000, core: true },
  { id: 'prod', t: 'Coûts de production directs', unit: 'k€ / an', min: 0, max: 400000, step: 100, def: 24000, core: true },
  { id: 'wh', t: 'Coûts d’entrepôt', unit: 'k€ / an', min: 0, max: 150000, step: 50, def: 4000, core: true },
  { id: 'tr', t: 'Coûts de transport', unit: 'k€ / an', min: 0, max: 150000, step: 50, def: 5000, core: true },
  { id: 'service', t: 'Commandes livrées complètes et à l’heure', unit: '%', min: 60, max: 99, step: 1, def: 92, d: 'Votre taux de service, mesuré ou estimé.' },
  { id: 'err', t: 'Erreur de prévision mensuelle', unit: '%', min: 5, max: 90, step: 1, def: 35, d: 'Écart moyen entre prévu et vendu, en % des ventes. Sans mesure, gardez 35 %.' },
  { id: 'lead', t: 'Délai d’approvisionnement moyen', unit: 'sem.', min: 1, max: 26, step: 1, def: 4, d: 'De la commande à la réception, ou à la fin de fabrication.' },
  { id: 'cycle', t: 'Temps entre deux réapprovisionnements', unit: 'sem.', min: 1, max: 13, step: 1, def: 2, d: 'Fréquence moyenne de commande d’un même article.' },
  { id: 'dorm', t: 'Stock sans mouvement depuis 12 mois', unit: '%', min: 0, max: 60, step: 1, def: 8, d: 'Le stock dormant, en % de la valeur du stock.' },
  { id: 'trs', t: 'TRS actuel de vos équipements', unit: '%', min: 20, max: 85, step: 1, def: 60, d: 'Sans mesure, gardez 60 %, la valeur la plus courante dans l’industrie.' },
];

// Hypothèses de travail : valeur centrale et fourchette tirée dans les 1 000 scénarios.
// Elles valent pour un écart maximal (« Subi ») et sont proportionnées à votre écart réel. src renvoie à SOURCES.
export const HYP = [
  { id: 'errRed', t: 'Baisse de l’erreur de prévision', unit: '%', c: 15, lo: 5, hi: 25, min: 0, max: 50, src: 'bain', d: 'Baisse relative de l’erreur quand ventes, production et achats partagent un plan. Bain observe des prévisions 20 à 50 % plus justes : nous retenons moins.' },
  { id: 'ssPol', t: 'Stock de sécurité recalculé article par article', unit: '%', c: 10, lo: 5, hi: 15, min: 0, max: 30, src: 'cabinet', d: 'Baisse du stock de sécurité, à service égal, quand chaque article reçoit le sien selon sa variabilité.' },
  { id: 'hold', t: 'Coût de possession du stock', unit: '% / an', c: 20, lo: 15, hi: 25, min: 5, max: 40, src: 'lalonde', d: 'Financement, stockage, assurance, dépréciation : ce que coûte chaque année un euro de stock.' },
  { id: 'dormOut', t: 'Part du stock dormant écoulée', unit: '%', c: 50, lo: 30, hi: 70, min: 0, max: 100, src: 'cabinet', d: 'Vendue, retournée au fournisseur ou mise au rebut dans l’année.' },
  { id: 'dormPrice', t: 'Prix de récupération du dormant', unit: '%', c: 30, lo: 10, hi: 50, min: 0, max: 100, src: 'cabinet', d: 'Ce que rapporte le stock écoulé, en % de sa valeur comptable.' },
  { id: 'lost', t: 'Ruptures qui deviennent des ventes perdues', unit: '%', c: 25, lo: 15, hi: 35, min: 0, max: 80, src: 'gruen', d: 'Part des commandes en rupture que le client achète ailleurs. Environ 30 % dans le commerce de détail.' },
  { id: 'trsGain', t: 'Gain de TRS atteignable', unit: 'points', c: 8, lo: 4, hi: 12, min: 0, max: 25, src: 'cabinet', d: 'Points de TRS gagnés en traitant les pertes, dans la limite de 85 %, la référence mondiale de Nakajima.' },
  { id: 'varShare', t: 'Part des coûts de production liée au temps machine', unit: '%', c: 30, lo: 20, hi: 40, min: 0, max: 100, src: 'cabinet', d: 'Heures supplémentaires, intérim, énergie, équipes : ce qui baisse quand il faut moins d’heures.' },
  { id: 'pickShare', t: 'Part de la préparation dans le coût d’entrepôt', unit: '%', c: 50, lo: 40, hi: 55, min: 0, max: 100, src: 'dekoster', d: 'Jusqu’à 55 % selon la littérature : nous retenons 50 %.' },
  { id: 'travel', t: 'Part du déplacement dans le temps de préparation', unit: '%', c: 50, lo: 45, hi: 55, min: 0, max: 100, src: 'dekoster', d: 'Le préparateur passe environ la moitié de son temps à se déplacer.' },
  { id: 'slot', t: 'Baisse des déplacements par une implantation selon les rotations', unit: '%', c: 15, lo: 5, hi: 25, min: 0, max: 50, src: 'petersen', d: 'Articles qui tournent le plus près des quais plutôt qu’un rangement au hasard. L’effet est établi, son ampleur dépend de l’entrepôt : nous retenons 15 %.' },
  { id: 'tender', t: 'Baisse des tarifs de transport par appel d’offres', unit: '%', c: 6, lo: 3, hi: 10, min: 0, max: 25, src: 'cabinet', d: 'Après remise en concurrence de tarifs anciens.' },
];

export const SOURCES = {
  silver: { t: 'Silver, Pyke et Thomas, Inventory and Production Management in Supply Chains, 4e éd., CRC Press, 2017', d: 'Stock de sécurité = z × σ ; taux de service en quantité : 1 − σ ÷ Q × G(z), avec la fonction de perte normale G ; σ ≈ 1,25 × écart absolu moyen.' },
  bain: { t: 'Bain & Company, Good Sales and Operations Planning Is No Longer Good Enough', u: 'https://www.bain.com/insights/good-sales-and-operations-planning-is-no-longer-good-enough/', d: 'Prévisions 20 à 50 % plus justes et stocks réduits de 10 à 30 % chez les entreprises observées.' },
  lalonde: { t: 'La Londe et Lambert, Inventory Carrying Costs, International Journal of Physical Distribution, 1975', u: 'https://doi.org/10.1108/eb014361', d: 'Coût de possession estimé entre 12 et 35 % de la valeur du stock selon les auteurs recensés.' },
  gruen: { t: 'Gruen, Corsten et Bharadwaj, Retail Out-of-Stocks: A Worldwide Examination, Grocery Manufacturers of America, 2002', d: 'Face à une rupture, environ 31 % des clients achètent l’article dans une autre enseigne.' },
  nakajima: { t: 'Nakajima, Introduction to TPM, Productivity Press, 1988 ; Vorne, OEE.com', u: 'https://www.oee.com/world-class-oee/', d: 'TRS de référence mondiale : 85 %. La plupart des usines se situent près de 60 %.' },
  dekoster: { t: 'De Koster, Le-Duc et Roodbergen, Design and control of warehouse order picking, European Journal of Operational Research, 2007', u: 'https://doi.org/10.1016/j.ejor.2006.07.009', d: 'La préparation représente jusqu’à 55 % des coûts d’exploitation d’un entrepôt ; le déplacement environ 50 % du temps de préparation (Tompkins et al.).' },
  petersen: { t: 'Petersen, Aase et Heiser, Improving order-picking performance through the implementation of class-based storage, IJPDLM, 2004', u: 'https://doi.org/10.1108/09600030410552230', d: 'Le stockage par classes de rotation réduit les déplacements par rapport au rangement aléatoire.' },
  phocas: { t: 'Phocas Software, enquête auprès de distributeurs sur le stock dormant', u: 'https://www.phocassoftware.com/industries/wholesale-distribution/dead-stock', d: 'Le groupe le plus nombreux déclare 6 à 10 % de stock dormant.' },
  cabinet: { t: 'Hypothèse prudente du cabinet', d: 'Pas de source publique fiable : valeur basse retenue, à remplacer par vos propres données.' },
};

// Constantes de méthode (non modifiables)
export const K = { madToSigma: 1.25, weeksPerMonth: 4.33, trsMax: 85 };

export function defaults() {
  return {
    inputs: Object.fromEntries(INPUTS.map((x) => [x.id, x.def])),
    answers: Object.fromEntries(AXES.map((a) => [a.id, a.q.map(() => null)])),
    hyp: Object.fromEntries(HYP.map((h) => [h.id, h.c])),
    noProd: false,
    use: 'stock', // le gain de prévision sert à baisser le stock ('stock') ou à relever le service ('service')
  };
}

// Écart d'une réponse : 0 (Piloté) à 1 (Subi). Sans réponse : « Réactif », soit 2/3.
export const gapOf = (v) => (v == null ? 2 / 3 : (3 - v) / 3);

export function maturity(ans) {
  const v = ans.map((x) => (x == null ? 1 : x));
  const s = v.reduce((a, b) => a + b, 0) / (v.length * 3);
  return { score: Math.round(s * 100), s, gap: 1 - s, level: LEVELS[Math.min(3, Math.max(0, Math.floor(s * 4 - 1e-9)))], answered: ans.filter((x) => x != null).length, total: ans.length };
}

// Loi normale : fonction de répartition (Zelen et Severo) et réciproque (Acklam)
export function phi(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804014327 * Math.exp(-x * x / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - p : p;
}
export function phiInv(p) {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  if (p < pl) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - pl) { const q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  const q = p - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

// Densité normale et fonction de perte G(z) = φ(z) − z (1 − Φ(z)) : rupture attendue par cycle, en écarts-types
export const pdf = (x) => 0.3989422804014327 * Math.exp(-x * x / 2);
export const lossG = (z) => pdf(z) - z * (1 - phi(z));
// Réciproque de G par dichotomie (G est décroissante) ; z borné entre 0 (aucun stock de sécurité) et 4
export function lossInv(g) {
  if (g >= lossG(0)) return 0;
  let lo = 0, hi = 4;
  for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (lossG(m) > g) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

// Générateur reproductible (mêmes réponses, mêmes 1 000 scénarios) et loi triangulaire
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function tri(r, lo, c, hi) { if (hi <= lo) return c; const u = r(); const f = (c - lo) / (hi - lo); return u < f ? lo + Math.sqrt(u * (hi - lo) * (c - lo)) : hi - Math.sqrt((1 - u) * (hi - lo) * (hi - c)); }
const quant = (arr, p) => { const s = [...arr].sort((x, y) => x - y); const i = (s.length - 1) * p; const lo = Math.floor(i); return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo); };

// Une passe de calcul. I : profil ; G : écarts par question ; h : hypothèses en fractions (points pour trsGain).
function pass(I, G, h, noProd, use) {
  const o = {};
  // Stocks : besoin théorique (Silver, Pyke et Thomas), en mois de coût des ventes.
  // Le taux de service est lu comme un taux de service en quantité (commandes servies complètes) :
  // 1 − taux = σ ÷ Q × G(z), où σ est l'incertitude sur le délai et Q le lot moyen (fonction de perte normale).
  // Le stock de sécurité retenu est le besoin théorique, pas votre stock réel : le calcul reste prudent.
  o.sl = Math.min(0.995, Math.max(0.5, I.service / 100));
  o.e = I.err / 100;
  o.horizon = (I.lead + I.cycle) / K.weeksPerMonth; // en mois
  o.sigma = K.madToSigma * o.e * Math.sqrt(o.horizon); // incertitude sur le délai, en mois de ventes
  o.lot = I.cycle / K.weeksPerMonth; // lot moyen, en mois de ventes
  o.sq = o.sigma / o.lot;
  o.g = (1 - o.sl) / o.sq;
  o.z = lossInv(o.g);
  o.ssUnit = o.z * o.sigma; // stock de sécurité, en mois de ventes
  o.cyUnit = I.cycle / (2 * K.weeksPerMonth); // stock de cycle, en mois de ventes
  o.cogsM = I.ca * 1000 * (1 - I.marge / 100) / 12; // coût des ventes mensuel, en k€
  o.dorm = I.stock * I.dorm / 100;
  o.active = I.stock - o.dorm;
  // Stock de sécurité théorique, en valeur : on ne l'applique jamais à plus que le stock actif
  o.ss = Math.min(o.active, o.ssUnit * o.cogsM);
  o.cy = Math.min(o.active - o.ss, o.cyUnit * o.cogsM);
  o.over = Math.max(0, o.active - o.ss - o.cy); // stock actif au-delà du besoin théorique : affiché, jamais compté

  // S&OP : baisse de l'erreur de prévision, proportionnée à l'écart moyen des trois questions S&OP
  o.gSop = (G.sop[0] + G.sop[1] + G.sop[2]) / 3;
  o.errCut = h.errRed * o.gSop;
  o.eNew = o.e * (1 - o.errCut);
  o.slNew = o.sl; o.rupCut = 0; o.lostSales = 0; o.marginGain = 0; o.ssFc = 0;
  o.ratio = 1 - o.errCut; // nouvelle incertitude ÷ ancienne
  if (use === 'service') {
    // Même stock de sécurité (z × σ constant), incertitude plus faible : les quantités manquantes baissent
    o.zNew = o.ratio > 0 ? o.z / o.ratio : o.z;
    o.slNew = 1 - o.sq * o.ratio * lossG(o.zNew);
    o.rupCut = Math.max(0, 1 - (1 - o.slNew) / (1 - o.sl));
    o.lostSales = I.ca * 1000 * (1 - o.sl) * h.lost;
    o.marginGain = o.lostSales * o.rupCut * (I.marge / 100);
  } else {
    // Même taux de service, incertitude plus faible : on recalcule z, puis le nouveau stock de sécurité
    o.gNew = o.ratio > 0 ? o.g / o.ratio : o.g;
    o.zNew = lossInv(o.gNew);
    o.ssUnitNew = o.zNew * o.sigma * o.ratio;
    o.ssFc = o.ssUnit > 0 ? Math.max(0, o.ss * (1 - o.ssUnitNew / o.ssUnit)) : 0;
  }
  // Stocks : stock de sécurité recalculé article par article (question 1 du levier Stocks), sur ce qui reste
  o.ssPolCut = h.ssPol * G.stock[0];
  o.ssPol = (o.ss - o.ssFc) * o.ssPolCut;
  // Stocks : écoulement du dormant (question 2 du levier Stocks)
  o.dormOut = o.dorm * h.dormOut * G.stock[1];
  o.dormCash = o.dormOut * h.dormPrice;
  // Stock retiré, trésorerie et coût de possession évité
  o.stockCut = o.ssFc + o.ssPol + o.dormOut;
  o.cash = o.ssFc + o.ssPol + o.dormCash;
  o.holdSop = o.ssFc * h.hold;
  o.holdStock = (o.ssPol + o.dormOut) * h.hold;

  // Production : moins d'heures pour le même volume quand le TRS monte (heures nécessaires = volume ÷ TRS)
  o.gProd = (G.prod[0] + G.prod[1] + G.prod[2]) / 3;
  o.trsNew = Math.min(K.trsMax, I.trs + h.trsGain * o.gProd);
  o.hoursCut = o.trsNew > I.trs ? 1 - I.trs / o.trsNew : 0;
  o.prodGain = noProd ? 0 : I.prod * h.varShare * o.hoursCut;

  // Entrepôt : moins de déplacements (questions 1 et 3 du levier Logistique)
  o.gSlot = (G.log[0] + G.log[2]) / 2;
  o.whGain = I.wh * h.pickShare * h.travel * h.slot * o.gSlot;
  // Transport : remise en concurrence (question 2 du levier Logistique)
  o.trGain = I.tr * h.tender * G.log[1];

  o.annual = o.holdSop + o.marginGain + o.holdStock + o.prodGain + o.whGain + o.trGain;
  return o;
}

const div = (id) => (id === 'trsGain' ? 1 : 100);

export function analyse(state, n = 1000) {
  const I = state.inputs; const noProd = !!state.noProd; const use = state.use === 'service' ? 'service' : 'stock';
  const m = Object.fromEntries(AXES.map((a) => [a.id, maturity(state.answers[a.id])]));
  if (noProd) m.prod = { ...m.prod, gap: 0, na: true };
  const G = Object.fromEntries(AXES.map((a) => [a.id, state.answers[a.id].map(gapOf)]));
  const hc = Object.fromEntries(HYP.map((h) => [h.id, (state.hyp[h.id] ?? h.c) / div(h.id)]));
  const c = pass(I, G, hc, noProd, use);

  // 1 000 scénarios : chaque hypothèse est tirée dans sa fourchette, recentrée sur la valeur choisie
  const seed = JSON.stringify([I, state.answers, state.hyp, noProd, use]).split('').reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) | 0, 7);
  const r = rng(seed); const annual = []; const cash = [];
  for (let k = 0; k < n; k++) {
    const h = Object.fromEntries(HYP.map((x) => {
      const cc = state.hyp[x.id] ?? x.c;
      return [x.id, tri(r, cc * (x.lo / x.c), cc, cc * (x.hi / x.c)) / div(x.id)];
    }));
    const p = pass(I, G, h, noProd, use); annual.push(p.annual); cash.push(p.cash);
  }
  const mc = { n, annual, cash, p10: quant(annual, 0.1), p50: quant(annual, 0.5), p90: quant(annual, 0.9), c10: quant(cash, 0.1), c50: quant(cash, 0.5), c90: quant(cash, 0.9) };

  // Contribution de chaque levier au gain annuel central (chaque euro n'est compté qu'une fois)
  const by = [
    { id: 'sop', v: c.holdSop + c.marginGain },
    { id: 'stock', v: c.holdStock },
    { id: 'prod', v: c.prodGain },
    { id: 'log', v: c.whGain + c.trGain },
  ].map((x) => ({ ...x, axis: AXES.find((a) => a.id === x.id) })).sort((a, b) => b.v - a.v);

  const answered = Object.values(m).reduce((a, x) => a + (x.na ? x.total : x.answered), 0);
  const total = AXES.reduce((a, x) => a + x.q.length, 0);
  return { m, G, c, mc, by, hc, use, answered, total, pctCA: c.annual / (I.ca * 1000) };
}

// Sensibilité : gain annuel quand une seule hypothèse passe au bas puis au haut de sa fourchette
export function tornado(state) {
  const I = state.inputs; const noProd = !!state.noProd; const use = state.use === 'service' ? 'service' : 'stock';
  const G = Object.fromEntries(AXES.map((a) => [a.id, state.answers[a.id].map(gapOf)]));
  const base = Object.fromEntries(HYP.map((h) => [h.id, (state.hyp[h.id] ?? h.c) / div(h.id)]));
  const mid = pass(I, G, base, noProd, use).annual;
  return HYP.map((x) => {
    const c = state.hyp[x.id] ?? x.c;
    const lo = pass(I, G, { ...base, [x.id]: c * (x.lo / x.c) / div(x.id) }, noProd, use).annual;
    const hi = pass(I, G, { ...base, [x.id]: c * (x.hi / x.c) / div(x.id) }, noProd, use).annual;
    return { id: x.id, t: x.t, lo: Math.min(lo, hi), hi: Math.max(lo, hi), mid, spread: Math.abs(hi - lo) };
  }).filter((x) => x.spread > 0.5).sort((a, b) => b.spread - a.spread);
}

// Décomposition du gain annuel central, pour le graphique en cascade
export function bridge(c) {
  return [
    { k: 'Stock libéré par la prévision', v: c.holdSop, ax: 'sop' },
    { k: 'Marge regagnée sur les ruptures', v: c.marginGain, ax: 'sop' },
    { k: 'Sécurité mieux répartie et dormant', v: c.holdStock, ax: 'stock' },
    { k: 'Production', v: c.prodGain, ax: 'prod' },
    { k: 'Entrepôt', v: c.whGain, ax: 'log' },
    { k: 'Transport', v: c.trGain, ax: 'log' },
  ].filter((x) => x.v > 0.05);
}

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

// Lignes du calcul, groupées par levier, avec les nombres de l'utilisateur et la source de chaque mécanisme
export function steps(R, I, noProd) {
  const { c, hc, G } = R;
  const svc = R.use === 'service';
  return [
    { id: 'base', t: 'Votre stock, décomposé', rows: [
      { k: 'Stock dormant', f: 'Stock × part sans mouvement', n: `${money(I.stock)} × ${pct(I.dorm / 100)}`, v: money(c.dorm), src: 'phocas' },
      { k: 'Incertitude sur le délai, en mois de ventes', f: 'σ = 1,25 × erreur × √(délai + période, en mois)', n: `1,25 × ${pct(c.e)} × √${num(c.horizon)}`, v: num(c.sigma), src: 'silver' },
      { k: 'Lot moyen, en mois de ventes', f: 'Q = période entre deux commandes', n: `${I.cycle} sem. ÷ 4,33`, v: num(c.lot), src: 'silver' },
      { k: 'Coefficient de sécurité z', f: 'z tel que G(z) = (1 − taux de service) × Q ÷ σ', n: `G(z) = ${pct(1 - c.sl)} ÷ ${num(c.sq)}`, v: num(c.z), src: 'silver' },
      { k: 'Stock de sécurité, en mois de ventes', f: 'z × σ', n: `${num(c.z)} × ${num(c.sigma)}`, v: num(c.ssUnit), src: 'silver' },
      { k: 'Stock de cycle, en mois de ventes', f: 'Période entre deux commandes ÷ 2', n: `${I.cycle} sem. ÷ 2`, v: num(c.cyUnit), src: 'silver' },
      { k: 'Coût des ventes mensuel', f: 'CA × (1 − marge brute) ÷ 12', n: `${money(I.ca * 1000)} × ${pct(1 - I.marge / 100)} ÷ 12`, v: money(c.cogsM), src: '' },
      { k: 'Stock de sécurité théorique', f: 'Mois de ventes × coût des ventes mensuel', n: `${num(c.ssUnit)} × ${money(c.cogsM)}`, v: money(c.ss), src: 'silver' },
      { k: 'Stock actif au-delà du besoin théorique', f: 'Stock actif − sécurité − cycle', n: `${money(c.active)} − ${money(c.ss)} − ${money(c.cy)}`, v: money(c.over), info: true, src: '' },
    ] },
    { id: 'sop', t: 'Planification et S&OP', rows: [
      { k: 'Baisse de l’erreur de prévision', f: 'Baisse atteignable × écart S&OP', n: `${pct(hc.errRed)} × ${num(c.gSop)}`, v: pct(c.errCut, 1), src: 'bain' },
      ...(svc ? [
        { k: 'Taux de service à stock égal', f: '1 − σ ÷ Q × r × G(z ÷ r), r = nouvelle erreur ÷ ancienne', n: `r = ${num(c.ratio, 3)}, z ÷ r = ${num(c.zNew)}`, v: pct(c.slNew, 1), src: 'silver' },
        { k: 'Ruptures évitées', f: '1 − ruptures après ÷ ruptures avant', n: `1 − ${pct(1 - c.slNew, 1)} ÷ ${pct(1 - c.sl, 1)}`, v: pct(c.rupCut), src: 'silver' },
        { k: 'Marge regagnée', f: 'CA × ruptures × part perdue × ruptures évitées × marge', n: `${money(I.ca * 1000)} × ${pct(1 - c.sl)} × ${pct(hc.lost)} × ${pct(c.rupCut)} × ${pct(I.marge / 100)}`, v: `${money(c.marginGain)} / an`, src: 'gruen' },
      ] : [
        { k: 'Nouveau coefficient z, même service', f: 'z tel que G(z) = G(z actuel) ÷ r, r = nouvelle erreur ÷ ancienne', n: `G(z) = ${num(c.g, 3)} ÷ ${num(c.ratio, 3)}`, v: num(c.zNew), src: 'silver' },
        { k: 'Stock de sécurité libéré, à service égal', f: 'Stock de sécurité × (1 − nouveau z × r ÷ z actuel)', n: `${money(c.ss)} × (1 − ${num(c.zNew)} × ${num(c.ratio, 3)} ÷ ${num(c.z)})`, v: money(c.ssFc), once: true, src: 'silver' },
        { k: 'Coût de possession évité', f: 'Stock libéré × coût de possession', n: `${money(c.ssFc)} × ${pct(hc.hold)}`, v: `${money(c.holdSop)} / an`, src: 'lalonde' },
      ]),
    ] },
    { id: 'stock', t: 'Stocks et trésorerie', rows: [
      { k: 'Stock de sécurité mieux réparti', f: 'Sécurité restante × baisse atteignable × écart', n: `${money(c.ss - c.ssFc)} × ${pct(hc.ssPol)} × ${num(G.stock[0])}`, v: money(c.ssPol), once: true, src: 'cabinet' },
      { k: 'Dormant écoulé', f: 'Dormant × part écoulée × écart', n: `${money(c.dorm)} × ${pct(hc.dormOut)} × ${num(G.stock[1])}`, v: money(c.dormOut), once: true, src: 'cabinet' },
      { k: 'Trésorerie tirée du dormant', f: 'Dormant écoulé × prix de récupération', n: `${money(c.dormOut)} × ${pct(hc.dormPrice)}`, v: money(c.dormCash), once: true, src: 'cabinet' },
      { k: 'Moins-value comptable, si le dormant n’est pas déjà déprécié', f: 'Dormant écoulé × (1 − prix de récupération)', n: `${money(c.dormOut)} × ${pct(1 - hc.dormPrice)}`, v: money(c.dormOut * (1 - hc.dormPrice)), info: true, src: '' },
      { k: 'Coût de possession évité', f: '(Sécurité mieux répartie + dormant écoulé) × coût de possession', n: `${money(c.ssPol + c.dormOut)} × ${pct(hc.hold)}`, v: `${money(c.holdStock)} / an`, src: 'lalonde' },
    ] },
    { id: 'prod', t: 'Production', rows: noProd ? [{ k: 'Levier non concerné', f: 'Vous avez indiqué ne pas produire', n: '', v: '0 k€', src: '' }] : [
      { k: 'TRS visé', f: 'TRS actuel + gain atteignable × écart, plafonné à 85 %', n: `${I.trs} % + ${num(hc.trsGain, 0)} pts × ${num(c.gProd)}`, v: `${num(c.trsNew, 1)} %`, src: 'nakajima' },
      { k: 'Heures machine en moins, même volume', f: '1 − TRS actuel ÷ TRS visé', n: `1 − ${I.trs} ÷ ${num(c.trsNew, 1)}`, v: pct(c.hoursCut, 1), src: 'nakajima' },
      { k: 'Gain en production', f: 'Coûts directs × part liée au temps machine × heures en moins', n: `${money(I.prod)} × ${pct(hc.varShare)} × ${pct(c.hoursCut, 1)}`, v: `${money(c.prodGain)} / an`, src: 'cabinet' },
    ] },
    { id: 'log', t: 'Entrepôt et transport', rows: [
      { k: 'Gain en entrepôt', f: 'Coût d’entrepôt × préparation × déplacement × baisse × écart', n: `${money(I.wh)} × ${pct(hc.pickShare)} × ${pct(hc.travel)} × ${pct(hc.slot)} × ${num(c.gSlot)}`, v: `${money(c.whGain)} / an`, src: 'dekoster' },
      { k: 'Gain en transport', f: 'Coût de transport × baisse des tarifs × écart', n: `${money(I.tr)} × ${pct(hc.tender)} × ${num(G.log[1])}`, v: `${money(c.trGain)} / an`, src: 'cabinet' },
    ] },
  ];
}

// Ce que le calcul ne compte pas, volontairement
export const NOT_COUNTED = [
  'Les ventes nouvelles permises par la capacité libérée en production.',
  'Les transports urgents et les heures supplémentaires évités grâce à un meilleur plan.',
  'Les erreurs de préparation et les litiges évités par un stock juste.',
];
