// Étiquette de l'accueil : lecture du calcul complet d'un simulateur (1 000 scénarios).
// Une seule source de vérité : les mêmes chiffres que la page du simulateur et que le dossier de décision.
import { analyse, money } from './sims.js';

export const STAMP = { go: 'Feu vert', prep: 'À sécuriser', wait: 'Pas maintenant' };
// Avis rendu sur le projet, dans les termes d'un comité d'investissement
export const AVIS = { go: 'Avis favorable', prep: 'Avis favorable sous conditions', wait: 'Avis défavorable en l’état' };

// Jauge circulaire : part des 1 000 scénarios rentabilisés sur l'horizon
export const ringSvg = (pn) => `<svg viewBox="0 0 44 44" aria-hidden="true"><circle class="rg-t" cx="22" cy="22" r="18"/><circle class="rg-a" cx="22" cy="22" r="18" pathLength="100" style="stroke-dasharray:${pn} 100"/><text x="22" y="26.5" text-anchor="middle">${pn}</text></svg>`;

export function labelData(model, i, a) {
  return fromAnalysis(model, analyse(model, i, a));
}

export function fromAnalysis(model, A) {
  const r = A.r; const mc = r.mc; const H = model.horizon;
  const be = mc.breakEven.p50;
  const wait = A.inaction.monthly;
  const { lo, hi, bins } = mc.hist;
  return {
    budget: `${money(mc.budget.p10)} à ${money(mc.budget.p90)}`,
    be: Number.isFinite(be) ? `${be} mois` : `Au-delà de ${H} ans`,
    p: `${Math.round(mc.pWithin * 100)} %`,
    H,
    wait: wait > 0 ? `${money(wait)} par mois` : 'Aucun gain mesurable',
    level: A.verdict.level,
    stamp: STAMP[A.verdict.level],
    avis: AVIS[A.verdict.level],
    pn: Math.round(mc.pWithin * 100),
    title: A.verdict.title,
    bins, lo, hi, p10: mc.budget.p10, p90: mc.budget.p90, n: mc.n,
  };
}

// Code-barres de l'étiquette : l'histogramme des 1 000 budgets simulés.
// Barres pleines entre les 10e et 90e centiles, grisées dans les queues.
export function histSvg(d) {
  const n = d.bins.length; const max = Math.max(1, ...d.bins); const w = (d.hi - d.lo) / n || 1;
  let x = 0; let rects = '';
  d.bins.forEach((c, k) => {
    const mid = d.lo + (k + 0.5) * w; const h = Math.max(2, (c / max) * 34);
    const inner = mid >= d.p10 && mid <= d.p90;
    if (c) rects += `<rect x="${x}" y="${34 - h}" width="3" height="${h}" class="${inner ? 'hb-in' : 'hb-out'}" style="--k:${k}"/>`;
    x += 4.4;
  });
  return `<svg class="lbl-hist" viewBox="0 0 ${Math.ceil(x)} 34" preserveAspectRatio="none" aria-hidden="true">${rects}</svg>`;
}
