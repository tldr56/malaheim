// Worker du site : sert les pages statiques et porte les comptes clients des simulateurs.
//
// Routes :
//   /api/lead                  suivi d'utilisation vers la Google Sheet
//   /api/demande               demande de relecture d'un diagnostic par un expert (D1 + Google Sheet)
//   /api/auth/start, /verify   connexion par code à 6 chiffres envoyé par e-mail ; /logout
//   /api/me                    compte, crédits, formule et simulations
//   /api/sim/open, /save, /dossier   droits d'accès : simulation offerte, crédits, Pass Pro
//   /api/checkout, /checkout/confirm, /stripe/webhook   paiements Stripe
//   /api/dossier               contexte d'un dossier de décision appartenant au compte
//   /api/account/brand         nom et logo du cabinet (Pass Pro)
//   /api/kit/download          téléchargement d'un kit acheté (Word ou PDF), réservé au compte acheteur
//
// Base de données : D1, liée sous le nom DB (créée automatiquement au premier déploiement).
// Secrets (Cloudflare, Worker malaheim, Settings, Variables and Secrets) :
//   LEADS_URL, LEADS_TOKEN    script Google (Sheet des contacts, envoi des codes et des e-mails)
//   STRIPE_SECRET_KEY         clé Stripe : clé restreinte rk_ conseillée en production (sk_ accepté)
//   STRIPE_WEBHOOK_SECRET     secret de signature du webhook Stripe (indispensable en production)
//   KIT_KEY                   clé AES-256 (base64) qui déchiffre les fichiers des kits rangés dans public/k/.
//                             Le dépôt est public : les fichiers y sont chiffrés, la clé n'existe que dans Cloudflare.
// Variables :
//   STRIPE_TAX = auto         active Stripe Tax : prix HT, TVA calculée par Stripe (autoliquidation pour
//                             les entreprises de l'UE avec numéro de TVA). Ne l'activer qu'après avoir
//                             saisi l'adresse du siège et l'immatriculation France dans Stripe, Tax.
//   Montants HT avec STRIPE_TAX=auto, en centimes : PRICE_CREDIT_HT_CENTS (1900), PRICE_PACK_HT_CENTS (6900),
//   PRICE_PRO_HT_CENTS (39000), PRICE_KIT_HT_CENTS (14900). Sans STRIPE_TAX, montants TTC fixes : PRICE_CREDIT_CENTS (2280),
//   PRICE_PACK_CENTS (8280), PRICE_PRO_CENTS (46800), PRICE_KIT_CENTS (17880).
// Chaque paiement crée un client Stripe et une facture numérotée envoyée par e-mail (mentions légales
// de la facture : Stripe, Settings, Invoices).

const DAY = 86400000;
const WINDOW = 7 * DAY; // durée pendant laquelle une simulation reste réglable librement
const FREE = ['gmail.com', 'googlemail.com', 'hotmail.com', 'hotmail.fr', 'outlook.com', 'outlook.fr', 'live.com', 'live.fr', 'yahoo.com', 'yahoo.fr', 'icloud.com', 'me.com', 'orange.fr', 'wanadoo.fr', 'free.fr', 'sfr.fr', 'laposte.net', 'gmx.fr', 'gmx.com', 'aol.com', 'protonmail.com', 'proton.me', 'bbox.fr', 'neuf.fr'];
const SIMS = { wms: 'WMS', tms: 'TMS', erp: 'ERP', automatisation: 'automatisation', oms: 'OMS', planification: 'S&OP', donnees: 'données' };
const PRODUCTS = {
  credit: { env: 'PRICE_CREDIT_CENTS', def: 2280, ht: 1900, name: 'Simulation complète avec dossier de décision', desc: 'Une simulation complète, réglable pendant 7 jours, avec son dossier de décision (PDF et modèle Excel).' },
  pack: { env: 'PRICE_PACK_CENTS', def: 8280, ht: 6900, name: 'Pack de 5 simulations avec dossiers', desc: 'Cinq simulations complètes avec leurs dossiers de décision, valables 12 mois.' },
  pro: { env: 'PRICE_PRO_CENTS', def: 46800, ht: 39000, name: 'Pass Pro, 12 mois', desc: 'Simulations et dossiers illimités pendant 12 mois, dossiers à votre nom et à votre logo.' },
  kit: { env: 'PRICE_KIT_CENTS', def: 17880, ht: 14900, name: 'Kit de consultation', desc: 'Kit de consultation, édition Expert : cahier des charges, scénarios de démonstration, grille de dépouillement, check-list contractuelle et plan de recette, en Word et en PDF.' },
};
// Kits : famille (clé des simulateurs) vers son nom et ses fichiers chiffrés dans public/k/
const KITS = {
  wms: 'WMS', tms: 'TMS', erp: 'ERP', automatisation: 'automatisation et WCS', oms: 'OMS et commerce unifié', planification: 'S&OP et planification', donnees: 'données et pilotage',
};
const KIT_FILES = {"wms.pdf": "wms-pdf-36653c947971.bin", "wms.docx": "wms-docx-21b10c5da7ee.bin", "tms.pdf": "tms-pdf-dbf600e33143.bin", "tms.docx": "tms-docx-ae274240c70f.bin", "erp.pdf": "erp-pdf-d63203047092.bin", "erp.docx": "erp-docx-1b85342de945.bin", "automatisation.pdf": "automatisation-pdf-00954a17552a.bin", "automatisation.docx": "automatisation-docx-424017350829.bin", "oms.pdf": "oms-pdf-73f80c644ec7.bin", "oms.docx": "oms-docx-37c6eece1a6d.bin", "planification.pdf": "planification-pdf-85d1a7755547.bin", "planification.docx": "planification-docx-016ed9178f3f.bin", "donnees.pdf": "donnees-pdf-671e28dc9f44.bin", "donnees.docx": "donnees-docx-c2acf9d6d864.bin"};
const KIT_SAVE = { wms: 'WMS', tms: 'TMS', erp: 'ERP', automatisation: 'WCS', oms: 'OMS', planification: 'SOP', donnees: 'DONNEES' };
const DISCOUNT_WINDOW = 183 * DAY; // une simulation payée avec dossier est déduite du kit de la même famille sous six mois
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const frDate = (t) => { const d = new Date(t); return `${d.getUTCDate()} ${MOIS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };

// ---------------------------------------------------------------- Outils
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const cleanText = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim().slice(0, n);
const isEmail = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(e);
const cleanQ = (q) => { const s = clean(q, 900); return /^[A-Za-z0-9_=&.%-]*$/.test(s) ? s : ''; };
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const rand = (n = 24) => b64url(crypto.getRandomValues(new Uint8Array(n)));
const sha = async (s) => b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const sameOrigin = (req) => { const o = req.headers.get('origin'); return !o || new URL(o).host === new URL(req.url).host; };
const body = async (req) => { const t = await req.text(); if (t.length > 300000) throw new Error('trop grand'); return t ? JSON.parse(t) : {}; };
const cookie = (req, name) => { const m = (req.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`)); return m ? m[1] : null; };
const SESSION = 'mlh_s';
const setSession = (token, maxAge) => `${SESSION}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

let ready = false;
async function db(env) {
  if (!env.DB) throw new Error('Base de données absente');
  if (!ready) {
    await env.DB.batch([
      env.DB.prepare('CREATE TABLE IF NOT EXISTS accounts (email TEXT PRIMARY KEY, name TEXT, company TEXT, role TEXT, phone TEXT, optin INTEGER DEFAULT 0, created INTEGER, verified INTEGER, credits INTEGER DEFAULT 0, credits_until INTEGER DEFAULT 0, pro_until INTEGER DEFAULT 0, free_used INTEGER DEFAULT 0, cabinet TEXT, logo TEXT)'),
      env.DB.prepare('CREATE TABLE IF NOT EXISTS codes (email TEXT PRIMARY KEY, hash TEXT, expires INTEGER, tries INTEGER DEFAULT 0, sent INTEGER)'),
      env.DB.prepare('CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, email TEXT, expires INTEGER)'),
      env.DB.prepare('CREATE TABLE IF NOT EXISTS sims (id TEXT PRIMARY KEY, email TEXT, sim TEXT, q TEXT, kind TEXT, dossier INTEGER DEFAULT 0, created INTEGER, until INTEGER, updated INTEGER)'),
      env.DB.prepare('CREATE INDEX IF NOT EXISTS sims_email ON sims(email, created)'),
      env.DB.prepare('CREATE TABLE IF NOT EXISTS demandes (id TEXT PRIMARY KEY, created INTEGER, email TEXT, phone TEXT, company TEXT, topic TEXT, message TEXT, summary TEXT, link TEXT, ip TEXT)'),
      env.DB.prepare('CREATE TABLE IF NOT EXISTS purchases (session TEXT PRIMARY KEY, email TEXT, product TEXT, amount INTEGER, created INTEGER, sim TEXT)'),
    ]);
    ready = true;
  }
  return env.DB;
}

// Envoi vers le script Google : Sheet des contacts, codes de connexion, e-mails de vente
const google = (env, payload) => (env.LEADS_URL && env.LEADS_TOKEN
  ? fetch(env.LEADS_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, redirect: 'follow', body: JSON.stringify({ token: env.LEADS_TOKEN, date: new Date().toISOString(), ...payload }) })
    .then(async (r) => {
      const t = await r.text();
      try {
        const d = JSON.parse(t);
        if (d.ok !== true) console.log('Script Google : refus (jeton LEADS_TOKEN différent du JETON du script déployé ?)', payload.type, t.slice(0, 200));
        return d;
      } catch { console.log('Script Google : réponse inattendue (URL /exec, accès « Tout le monde » ?)', payload.type, r.status, t.slice(0, 200)); return {}; }
    }).catch((e) => { console.log('Script Google injoignable', payload.type, String(e)); return {}; })
  : Promise.resolve({ skipped: true }));

async function account(req, env) {
  const t = cookie(req, SESSION); if (!t) return null;
  const D = await db(env);
  const s = await D.prepare('SELECT email, expires FROM sessions WHERE token = ?').bind(await sha(t)).first();
  if (!s || s.expires < Date.now()) return null;
  return D.prepare('SELECT * FROM accounts WHERE email = ?').bind(s.email).first();
}
const credits = (a, now = Date.now()) => (a.credits > 0 && (!a.credits_until || a.credits_until > now) ? a.credits : 0);
const view = (a) => {
  const now = Date.now();
  return { email: a.email, name: a.name, company: a.company, role: a.role, credits: credits(a, now), creditsUntil: a.credits_until || 0, pro: a.pro_until > now, proUntil: a.pro_until || 0, freeUsed: !!a.free_used, cabinet: a.cabinet || '', hasLogo: !!a.logo };
};
const simView = (s, now = Date.now()) => ({ id: s.id, sim: s.sim, code: SIMS[s.sim] || s.sim, q: s.q || '', kind: s.kind, dossier: !!s.dossier, created: s.created, until: s.until, active: s.until > now, ref: s.id.slice(-8).toUpperCase() });

// ---------------------------------------------------------------- Suivi d'utilisation
async function lead(req, env) {
  if (req.method !== 'POST' || !sameOrigin(req)) return json({ ok: false }, 405);
  let d; try { d = await body(req); } catch { return json({ ok: false }, 400); }
  const a = await account(req, env).catch(() => null);
  // Diagnostic Performance : compté même sans compte, de façon anonyme
  if (!a && clean(d.event, 30) === 'performance') {
    await google(env, { type: 'usage', email: 'anonyme', name: '', company: '', event: 'performance', sim: 'perf', code: 'PERF', verdict: clean(d.verdict, 120), budget: clean(d.budget, 60), tier: clean(d.tier, 120), link: '' });
    return json({ ok: true, stored: true });
  }
  if (!a) return json({ ok: true, stored: false });
  await google(env, {
    type: 'usage', email: a.email, name: a.name, company: a.company, event: clean(d.event, 30), sim: clean(d.sim, 30), code: clean(d.code, 20),
    verdict: clean(d.verdict, 120), budget: clean(d.budget, 60), tier: clean(d.tier, 120), link: clean(d.link, 2000),
  });
  return json({ ok: true });
}

// ---------------------------------------------------------------- Demande de relecture par un expert
// Enregistrée d'abord dans D1 (rien ne se perd si Google ne répond pas), puis envoyée à la Google Sheet,
// qui prévient contact@malaheim.com. Aucun e-mail automatique au visiteur : la réponse est faite à la main.
async function demande(req, env, ctx) {
  if (req.method !== 'POST' || !sameOrigin(req)) return json({ ok: false }, 405);
  let d; try { d = await body(req); } catch { return json({ ok: false, error: 'Requête illisible.' }, 400); }
  if (clean(d.website, 200)) return json({ ok: true });
  const email = clean(d.email, 120).toLowerCase();
  if (!isEmail(email)) return json({ ok: false, error: 'Saisissez une adresse e-mail valide.' }, 400);
  const D = await db(env); const now = Date.now();
  const ip = (await sha(`${req.headers.get('cf-connecting-ip') || ''}|malaheim`)).slice(0, 16);
  const recent = await D.prepare('SELECT COUNT(*) AS n FROM demandes WHERE ip = ? AND created > ?').bind(ip, now - 3600e3).first();
  if (recent && recent.n >= 5) return json({ ok: false, error: 'Trop de demandes envoyées. Écrivez-nous à contact@malaheim.com.' }, 429);
  const row = {
    id: rand(12), email, phone: clean(d.phone, 30), company: clean(d.company, 80), topic: clean(d.topic, 60) || 'Diagnostic Performance',
    message: cleanText(d.message, 1200), summary: cleanText(d.summary, 1500), link: clean(d.link, 4000),
  };
  if (row.link && !row.link.startsWith(new URL(req.url).origin + '/')) row.link = '';
  await D.prepare('INSERT INTO demandes (id, created, email, phone, company, topic, message, summary, link, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(row.id, now, row.email, row.phone, row.company, row.topic, row.message, row.summary, row.link, ip).run();
  const send = google(env, { type: 'demande', ...row });
  if (ctx && ctx.waitUntil) ctx.waitUntil(send); else await send;
  return json({ ok: true });
}

// ---------------------------------------------------------------- Connexion par code
async function authStart(req, env) {
  if (req.method !== 'POST' || !sameOrigin(req)) return json({ ok: false }, 405);
  let d; try { d = await body(req); } catch { return json({ ok: false, error: 'Requête illisible.' }, 400); }
  if (clean(d.website, 200)) return json({ ok: true });
  const email = clean(d.email, 120).toLowerCase();
  if (!isEmail(email)) return json({ ok: false, error: 'Saisissez une adresse e-mail valide.' }, 400);
  const D = await db(env); const now = Date.now();
  let a = await D.prepare('SELECT * FROM accounts WHERE email = ?').bind(email).first();
  // L'e-mail suffit : le compte est créé s'il n'existe pas, sinon c'est une connexion
  if (!a) {
    await D.prepare('INSERT INTO accounts (email, name, company, role, phone, optin, created) VALUES (?, \'\', \'\', \'\', \'\', ?, ?)').bind(email, d.optin ? 1 : 0, now).run();
    a = await D.prepare('SELECT * FROM accounts WHERE email = ?').bind(email).first();
  } else if (d.optin) await D.prepare('UPDATE accounts SET optin = 1 WHERE email = ?').bind(email).run();
  const prev = await D.prepare('SELECT sent FROM codes WHERE email = ?').bind(email).first();
  if (prev && now - prev.sent < 40000) return json({ ok: false, error: 'Un code vient d’être envoyé. Patientez quelques secondes avant d’en demander un autre.' }, 429);
  const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
  await D.prepare('INSERT OR REPLACE INTO codes (email, hash, expires, tries, sent) VALUES (?, ?, ?, 0, ?)').bind(email, await sha(`${email}:${code}`), now + 15 * 60000, now).run();
  const r = await google(env, { type: 'code', email, name: a.name, code });
  // Tant que le script Google n'est pas branché, le code s'affiche à l'écran (mode test, site non public)
  return json({ ok: true, ...(r.skipped ? { devCode: code } : {}) });
}

async function authVerify(req, env) {
  if (req.method !== 'POST' || !sameOrigin(req)) return json({ ok: false }, 405);
  let d; try { d = await body(req); } catch { return json({ ok: false }, 400); }
  const email = clean(d.email, 120).toLowerCase(); const code = clean(d.code, 10).replace(/\D/g, '');
  const D = await db(env); const now = Date.now();
  const c = await D.prepare('SELECT * FROM codes WHERE email = ?').bind(email).first();
  if (!c || c.expires < now) return json({ ok: false, error: 'Code expiré. Demandez-en un nouveau.' }, 400);
  if (c.tries >= 5) return json({ ok: false, error: 'Trop d’essais. Demandez un nouveau code.' }, 400);
  if (c.hash !== await sha(`${email}:${code}`)) {
    await D.prepare('UPDATE codes SET tries = tries + 1 WHERE email = ?').bind(email).run();
    return json({ ok: false, error: 'Code incorrect.' }, 400);
  }
  await D.prepare('DELETE FROM codes WHERE email = ?').bind(email).run();
  const a = await D.prepare('SELECT * FROM accounts WHERE email = ?').bind(email).first();
  const first = !a.verified;
  if (first) await D.prepare('UPDATE accounts SET verified = ? WHERE email = ?').bind(now, email).run();
  const token = rand(32);
  await D.prepare('INSERT INTO sessions (token, email, expires) VALUES (?, ?, ?)').bind(await sha(token), email, now + 180 * DAY).run();
  if (first) {
    await google(env, {
      type: 'unlock', email, name: a.name, company: a.company, role: a.role, phone: a.phone, optin: !!a.optin, freeEmail: FREE.includes(email.split('@')[1]),
      sim: clean(d.sim, 30), code: clean(d.simCode, 20), verdict: clean(d.verdict, 120), budget: clean(d.budget, 60), tier: clean(d.tier, 120),
      summary: cleanText(d.summary, 6000), link: clean(d.link, 2000), country: (req.cf && req.cf.country) || '',
    });
  }
  return json({ ok: true, account: view(a) }, 200, { 'set-cookie': setSession(token, 180 * 86400) });
}

// Nom et entreprise facultatifs, demandés au moment où ils servent (couverture du dossier)
async function profile(req, env) {
  if (req.method !== 'POST' || !sameOrigin(req)) return json({ ok: false }, 405);
  const a = await account(req, env); if (!a) return json({ ok: false, error: 'Connectez-vous.' }, 401);
  let d; try { d = await body(req); } catch { return json({ ok: false }, 400); }
  const company = clean(d.company, 100), name = clean(d.name, 80);
  await (await db(env)).prepare('UPDATE accounts SET company = ?, name = COALESCE(NULLIF(?, \'\'), name) WHERE email = ?').bind(company, name, a.email).run();
  if (company && company !== a.company) await google(env, { type: 'profil', email: a.email, company, name: name || a.name });
  return json({ ok: true, company });
}

async function logout(req, env) {
  const t = cookie(req, SESSION);
  if (t) await (await db(env)).prepare('DELETE FROM sessions WHERE token = ?').bind(await sha(t)).run();
  return json({ ok: true }, 200, { 'set-cookie': setSession('', 0) });
}

async function me(req, env) {
  const a = await account(req, env);
  if (!a) return json({ ok: true, account: null });
  const D = await db(env);
  const rows = await D.prepare('SELECT * FROM sims WHERE email = ? ORDER BY created DESC LIMIT 100').bind(a.email).all();
  const k = await kitState(D, a);
  return json({ ok: true, account: view(a), sims: (rows.results || []).map((s) => simView(s)), logo: a.logo || '', kits: k });
}

// ---------------------------------------------------------------- Droits d'accès aux simulations
async function newSim(D, a, sim, q, kind, dossier, until) {
  const id = `s_${rand(12).replace(/[-_]/g, "x")}`; const now = Date.now();
  await D.prepare('INSERT INTO sims (id, email, sim, q, kind, dossier, created, until, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, a.email, sim, q, kind, dossier ? 1 : 0, now, until, now).run();
  return D.prepare('SELECT * FROM sims WHERE id = ?').bind(id).first();
}
async function useCredit(D, a) {
  const r = await D.prepare('UPDATE accounts SET credits = credits - 1 WHERE email = ? AND credits > 0 AND (credits_until = 0 OR credits_until > ?)').bind(a.email, Date.now()).run();
  return r.meta && r.meta.changes > 0;
}

async function simOpen(req, env) {
  if (req.method !== 'POST' || !sameOrigin(req)) return json({ ok: false }, 405);
  const a = await account(req, env); if (!a) return json({ ok: false, need: 'auth' }, 401);
  let d; try { d = await body(req); } catch { return json({ ok: false }, 400); }
  const sim = clean(d.sim, 20); if (!SIMS[sim]) return json({ ok: false }, 400);
  const q = cleanQ(d.q); const D = await db(env); const now = Date.now(); const pro = a.pro_until > now;
  if (!d.fresh) {
    const act = await D.prepare('SELECT * FROM sims WHERE email = ? AND sim = ? AND until > ? ORDER BY created DESC LIMIT 1').bind(a.email, sim, now).first();
    if (act) { if (q) await D.prepare('UPDATE sims SET q = ?, updated = ? WHERE id = ?').bind(q, now, act.id).run(); return json({ ok: true, access: 'full', sim: simView({ ...act, q: q || act.q }), account: view(a) }); }
  }
  if (pro) { const s = await newSim(D, a, sim, q, 'pro', true, a.pro_until); return json({ ok: true, access: 'full', sim: simView(s), account: view(a) }); }
  if (!a.free_used) {
    const r = await D.prepare('UPDATE accounts SET free_used = 1 WHERE email = ? AND free_used = 0').bind(a.email).run();
    if (r.meta && r.meta.changes > 0) { const s = await newSim(D, a, sim, q, 'free', false, now + WINDOW); return json({ ok: true, access: 'full', sim: simView(s), account: view({ ...a, free_used: 1 }) }); }
  }
  const last = await D.prepare('SELECT * FROM sims WHERE email = ? ORDER BY created DESC LIMIT 1').bind(a.email).first();
  if (credits(a, now) > 0) {
    if (!d.confirm) return json({ ok: true, access: 'preview', need: 'confirm', account: view(a), last: last ? simView(last) : null });
    if (await useCredit(D, a)) { const s = await newSim(D, a, sim, q, 'paid', true, now + WINDOW); return json({ ok: true, access: 'full', sim: simView(s), account: view({ ...a, credits: a.credits - 1 }) }); }
  }
  return json({ ok: true, access: 'preview', need: 'purchase', account: view(a), last: last ? simView(last) : null });
}

async function simSave(req, env) {
  if (req.method !== 'POST' || !sameOrigin(req)) return json({ ok: false }, 405);
  const a = await account(req, env); if (!a) return json({ ok: false }, 401);
  let d; try { d = await body(req); } catch { return json({ ok: false }, 400); }
  const q = cleanQ(d.q); const now = Date.now();
  await (await db(env)).prepare('UPDATE sims SET q = ?, updated = ? WHERE id = ? AND email = ? AND until > ?').bind(q, now, clean(d.id, 40), a.email, now).run();
  return json({ ok: true });
}

async function simDossier(req, env) {
  if (req.method !== 'POST' || !sameOrigin(req)) return json({ ok: false }, 405);
  const a = await account(req, env); if (!a) return json({ ok: false, need: 'auth' }, 401);
  let d; try { d = await body(req); } catch { return json({ ok: false }, 400); }
  const D = await db(env); const s = await D.prepare('SELECT * FROM sims WHERE id = ? AND email = ?').bind(clean(d.id, 40), a.email).first();
  if (!s) return json({ ok: false, error: 'Simulation introuvable.' }, 404);
  if (s.dossier) return json({ ok: true, id: s.id });
  const now = Date.now();
  if (a.pro_until > now || (d.confirm && await useCredit(D, a))) {
    await D.prepare('UPDATE sims SET dossier = 1 WHERE id = ?').bind(s.id).run();
    return json({ ok: true, id: s.id });
  }
  return json({ ok: true, need: credits(a, now) > 0 ? 'confirm' : 'purchase', credits: credits(a, now) });
}

// ---------------------------------------------------------------- Paiements Stripe
const STRIPE_VERSION = '2026-11-18.endive';
const stripe = (env, path, form) => fetch(`https://api.stripe.com/v1/${path}`, {
  method: form ? 'POST' : 'GET',
  headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'stripe-version': STRIPE_VERSION, ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) },
  body: form,
});
const taxAuto = (env) => String(env.STRIPE_TAX || '').toLowerCase() === 'auto';
const htEnv = (p) => PRODUCTS[p].env.replace('_CENTS', '_HT_CENTS');
const amount = (env, p) => taxAuto(env)
  ? parseInt(env[htEnv(p)] || PRODUCTS[p].ht, 10)
  : parseInt(env[PRODUCTS[p].env] || (p === 'credit' && env.DOSSIER_AMOUNT_CENTS) || PRODUCTS[p].def, 10);

// Kits achetés par le compte, et familles où une simulation payée avec dossier donne droit à la remise
async function kitState(D, a) {
  const own = await D.prepare("SELECT sim, created FROM purchases WHERE email = ? AND product = 'kit'").bind(a.email).all();
  const owned = (own.results || []).map((r) => r.sim).filter((x) => KITS[x]);
  const paid = await D.prepare("SELECT DISTINCT sim FROM sims WHERE email = ? AND dossier = 1 AND kind = 'paid' AND created > ?").bind(a.email, Date.now() - DISCOUNT_WINDOW).all();
  const discount = (paid.results || []).map((r) => r.sim).filter((x) => KITS[x] && !owned.includes(x));
  return { owned, discount };
}

async function checkout(req, env) {
  if (req.method !== 'POST' || !sameOrigin(req)) return json({ ok: false }, 405);
  const a = await account(req, env); if (!a) return json({ ok: false, need: 'auth' }, 401);
  let d; try { d = await body(req); } catch { return json({ ok: false }, 400); }
  const product = PRODUCTS[d.product] ? d.product : 'credit';
  const kit = product === 'kit' ? clean(d.kit, 20) : '';
  if (product === 'kit' && !KITS[kit]) return json({ ok: false, error: 'Kit inconnu.' }, 400);
  let off = 0;
  if (product === 'kit') {
    const st = await kitState(await db(env), a);
    if (st.owned.includes(kit)) return json({ ok: false, owned: true, error: 'Ce kit est déjà dans votre espace : téléchargez-le ci-dessous.' });
    if (st.discount.includes(kit)) off = amount(env, 'credit');
  }
  const label = product === 'kit' ? `Kit de consultation ${KITS[kit]}, édition Expert` : PRODUCTS[product].name;
  // Accès immédiat demandé et renonciation au droit de rétractation, cochés avant le paiement (L221-28, 13°)
  if (d.consent !== true) return json({ ok: false, reason: 'consent', error: 'Cochez la case d’accès immédiat pour continuer.' }, 400);
  if (!env.STRIPE_SECRET_KEY) return json({ ok: false, reason: 'not_configured' });
  const host = new URL(req.url).origin;
  const back = /^\/[A-Za-z0-9/_?=&.%#-]*$/.test(String(d.back || '')) ? d.back : '/compte/';
  const p = new URLSearchParams();
  p.set('mode', 'payment'); p.set('locale', 'fr'); p.set('customer_email', a.email);
  p.set('line_items[0][quantity]', '1');
  p.set('line_items[0][price_data][currency]', 'eur');
  p.set('line_items[0][price_data][unit_amount]', String(Math.max(0, amount(env, product) - off)));
  p.set('line_items[0][price_data][product_data][name]', label);
  p.set('line_items[0][price_data][product_data][description]', off ? `${PRODUCTS[product].desc} Prix de votre simulation avec dossier déduit.` : PRODUCTS[product].desc);
  p.set('success_url', `${host}/compte/?paiement={CHECKOUT_SESSION_ID}&retour=${encodeURIComponent(back)}`);
  p.set('cancel_url', `${host}${back}`);
  p.set('metadata[email]', a.email); p.set('metadata[product]', product); p.set('metadata[sim]', product === 'kit' ? kit : clean(d.simId, 40));
  if (off) p.set('metadata[remise]', String(off));
  p.set('metadata[acces_immediat]', new Date().toISOString());
  p.set('billing_address_collection', 'required');
  p.set('tax_id_collection[enabled]', 'true');
  p.set('integration_identifier', 'malaheim-simulateurs-qkzvtrwh');
  // Client Stripe et facture numérotée pour chaque paiement (envoyée par e-mail si activé dans Stripe)
  p.set('customer_creation', 'always');
  p.set('invoice_creation[enabled]', 'true');
  p.set('invoice_creation[invoice_data][description]', label);
  p.set('invoice_creation[invoice_data][metadata][product]', product);
  p.set('invoice_creation[invoice_data][metadata][acces_immediat]', p.get('metadata[acces_immediat]'));
  // Stripe Tax : prix HT, TVA ajoutée selon le client (20 % en France, autoliquidation entreprise UE)
  if (taxAuto(env)) {
    p.set('automatic_tax[enabled]', 'true');
    p.set('line_items[0][price_data][tax_behavior]', 'exclusive');
  }
  p.set('custom_text[submit][message]', product === 'kit' ? 'Téléchargement immédiat en Word et en PDF dans votre espace client. Vous avez demandé cet accès immédiat et renoncé au droit de rétractation (article L221-28, 13° du Code de la consommation). Conditions de vente sur malaheim.com.' : 'Accès immédiat dans votre espace client. Vous avez demandé cet accès immédiat et renoncé au droit de rétractation (article L221-28, 13° du Code de la consommation). Conditions de vente sur malaheim.com.');
  const r = await stripe(env, 'checkout/sessions', p.toString());
  const s = await r.json().catch(() => ({}));
  if (!r.ok || !s.url) { console.log('Stripe a refusé la session', r.status, JSON.stringify(s.error || {})); return json({ ok: false, reason: 'stripe' }); }
  return json({ ok: true, url: s.url });
}

// Applique un paiement une seule fois, qu'il arrive par la page de retour ou par le webhook
async function apply(env, s, origin, ctx) {
  if (s.payment_status !== 'paid') return { ok: false, error: 'Paiement non confirmé.' };
  const md = s.metadata || {}; const email = md.email; const product = PRODUCTS[md.product] ? md.product : 'credit';
  const D = await db(env); const now = Date.now();
  const ins = await D.prepare('INSERT OR IGNORE INTO purchases (session, email, product, amount, created, sim) VALUES (?, ?, ?, ?, ?, ?)').bind(s.id, email, product, s.amount_total || 0, now, md.sim || '').run();
  const fresh = ins.meta && ins.meta.changes > 0;
  if (fresh) {
    if (product === 'kit') { /* le droit de téléchargement est la ligne d'achat elle-même */ }
    else if (product === 'pro') await D.prepare('UPDATE accounts SET pro_until = MAX(pro_until, ?) + ? WHERE email = ?').bind(now, 365 * DAY, email).run();
    else {
      const n = product === 'pack' ? 5 : 1;
      await D.prepare('UPDATE accounts SET credits = (CASE WHEN credits_until > 0 AND credits_until < ? THEN 0 ELSE credits END) + ?, credits_until = MAX(credits_until, ?) WHERE email = ?').bind(now, n, now + 365 * DAY, email).run();
      // Achat déclenché depuis un dossier : le crédit débloque aussitôt ce dossier
      if (md.sim) {
        const sim = await D.prepare('SELECT * FROM sims WHERE id = ? AND email = ?').bind(md.sim, email).first();
        if (sim && !sim.dossier) { await D.prepare('UPDATE accounts SET credits = credits - 1 WHERE email = ? AND credits > 0').bind(email).run(); await D.prepare('UPDATE sims SET dossier = 1 WHERE id = ?').bind(sim.id).run(); }
      }
    }
    const a = await D.prepare('SELECT * FROM accounts WHERE email = ?').bind(email).first();
    // Ligne « Ventes » et e-mails en arrière-plan : la réponse à Stripe ou au client n'attend pas Google
    const send = google(env, {
      type: 'achat', session: s.id, ref: s.id.slice(-8).toUpperCase(), email, name: a ? a.name : '', company: a ? a.company : '',
      code: product === 'kit' ? `Kit de consultation ${KITS[md.sim] || ''}` : PRODUCTS[product].name, amount: (s.amount_total || 0) / 100, link: product === 'kit' ? `${origin}/compte/#kits` : `${origin}/compte/`,
    });
    if (ctx && ctx.waitUntil) ctx.waitUntil(send); else await send;
  }
  return { ok: true, product, fresh, sim: md.sim || '' };
}

async function confirm(req, env, ctx) {
  const id = new URL(req.url).searchParams.get('session_id') || '';
  if (!/^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(id)) return json({ ok: false, error: 'Référence invalide.' }, 400);
  if (!env.STRIPE_SECRET_KEY) return json({ ok: false, error: 'Paiement non configuré.' }, 503);
  const a = await account(req, env);
  const r = await stripe(env, `checkout/sessions/${id}`); const s = await r.json().catch(() => ({}));
  if (!r.ok) return json({ ok: false, error: 'Paiement introuvable.' }, 404);
  if (a && s.metadata && s.metadata.email !== a.email) return json({ ok: false, error: 'Ce paiement appartient à un autre compte.' }, 403);
  return json(await apply(env, s, new URL(req.url).origin, ctx));
}

async function webhook(req, env, ctx) {
  if (!env.STRIPE_WEBHOOK_SECRET) return json({ ok: false }, 404);
  const raw = await req.text(); const sig = req.headers.get('stripe-signature') || '';
  // En-tête : t=horodatage, v1=signature (plusieurs v1 possibles pendant un renouvellement du secret)
  const items = sig.split(',').map((x) => { const i = x.indexOf('='); return [x.slice(0, i).trim(), x.slice(i + 1).trim()]; });
  const t = (items.find(([k]) => k === 't') || [])[1];
  const v1s = items.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!t || !v1s.length || Math.abs(Date.now() / 1000 - Number(t)) > 300) return json({ ok: false }, 400);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.STRIPE_WEBHOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${raw}`)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
  if (!v1s.some((v) => same(mac, v))) return json({ ok: false }, 400);
  const ev = JSON.parse(raw);
  if (ev.type === 'checkout.session.completed' || ev.type === 'checkout.session.async_payment_succeeded') {
    const r = await apply(env, ev.data.object, new URL(req.url).origin, ctx);
    if (!r.ok) console.log('Webhook Stripe sans livraison', ev.type, ev.data.object.id, r.error);
  }
  return json({ ok: true });
}

// ---------------------------------------------------------------- Dossier et marque du cabinet
async function dossier(req, env) {
  const a = await account(req, env); if (!a) return json({ ok: false, need: 'auth', error: 'Connectez-vous pour ouvrir ce dossier.' }, 401);
  const id = clean(new URL(req.url).searchParams.get('id'), 40);
  const s = await (await db(env)).prepare('SELECT * FROM sims WHERE id = ? AND email = ?').bind(id, a.email).first();
  if (!s) return json({ ok: false, error: 'Dossier introuvable sur ce compte.' }, 404);
  if (!s.dossier) return json({ ok: false, need: 'unlock', error: 'Ce dossier n’est pas encore débloqué.' }, 402);
  const pro = a.pro_until > Date.now() && (a.cabinet || a.logo);
  return json({ ok: true, sim: s.sim, q: s.q || '', company: a.company || '', ref: s.id.slice(-8).toUpperCase(), date: frDate(s.updated || s.created), brand: pro ? { cabinet: a.cabinet || '', logo: a.logo || '' } : null });
}

async function brand(req, env) {
  if (req.method !== 'POST' || !sameOrigin(req)) return json({ ok: false }, 405);
  const a = await account(req, env); if (!a) return json({ ok: false }, 401);
  if (!(a.pro_until > Date.now())) return json({ ok: false, error: 'Réservé au Pass Pro.' }, 403);
  let d; try { d = await body(req); } catch { return json({ ok: false, error: 'Fichier trop lourd.' }, 400); }
  const logo = String(d.logo || '');
  if (logo && (!/^data:image\/(png|jpeg|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(logo) || logo.length > 270000)) return json({ ok: false, error: 'Logo au format PNG, JPEG ou SVG, 200 Ko au maximum.' }, 400);
  await (await db(env)).prepare('UPDATE accounts SET cabinet = ?, logo = ? WHERE email = ?').bind(clean(d.cabinet, 80), logo || null, a.email).run();
  return json({ ok: true });
}

// ---------------------------------------------------------------- Téléchargement des kits
let kitKey = null;
async function kitDownload(req, env) {
  const a = await account(req, env);
  const u = new URL(req.url);
  if (!a) return Response.redirect(`${u.origin}/compte/?retour=${encodeURIComponent('/compte/#kits')}`, 302);
  const kit = clean(u.searchParams.get('kit'), 20); const fmt = u.searchParams.get('format') === 'docx' ? 'docx' : 'pdf';
  if (!KITS[kit]) return json({ ok: false, error: 'Kit inconnu.' }, 404);
  const D = await db(env);
  const own = await D.prepare("SELECT session FROM purchases WHERE email = ? AND product = 'kit' AND sim = ?").bind(a.email, kit).first();
  if (!own) return json({ ok: false, error: 'Ce kit n’est pas dans votre espace.' }, 403);
  if (!env.KIT_KEY) { console.log('KIT_KEY absente : téléchargement impossible', kit); return json({ ok: false, error: 'Téléchargement momentanément indisponible. Écrivez-nous à contact@malaheim.com : nous vous envoyons le kit aussitôt.' }, 503); }
  const f = await env.ASSETS.fetch(new Request(`${u.origin}/k/${KIT_FILES[`${kit}.${fmt}`]}`));
  if (!f.ok) return json({ ok: false, error: 'Fichier introuvable.' }, 500);
  const buf = new Uint8Array(await f.arrayBuffer());
  if (!kitKey) kitKey = await crypto.subtle.importKey('raw', Uint8Array.from(atob(env.KIT_KEY.trim()), (c) => c.charCodeAt(0)), 'AES-GCM', false, ['decrypt']);
  let plain;
  try { plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12), additionalData: new TextEncoder().encode(`${kit}.${fmt}`) }, kitKey, buf.slice(12)); }
  catch { kitKey = null; console.log('Déchiffrement du kit impossible (KIT_KEY différente ?)', kit, fmt); return json({ ok: false, error: 'Téléchargement momentanément indisponible. Écrivez-nous à contact@malaheim.com.' }, 500); }
  const name = `Malaheim-Kit-${KIT_SAVE[kit]}.${fmt}`;
  const type = fmt === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  return new Response(plain, { headers: { 'content-type': type, 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' } });
}

// ---------------------------------------------------------------- Routage
const ROUTES = {
  '/api/lead': lead, '/api/demande': demande, '/api/auth/start': authStart, '/api/auth/verify': authVerify, '/api/auth/logout': logout, '/api/me': me,
  '/api/sim/open': simOpen, '/api/sim/save': simSave, '/api/sim/dossier': simDossier,
  '/api/checkout': checkout, '/api/checkout/confirm': confirm, '/api/stripe/webhook': webhook,
  '/api/dossier': dossier, '/api/account/brand': brand, '/api/account/profile': profile, '/api/kit/download': kitDownload,
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const route = ROUTES[url.pathname];
    if (route) {
      try { return await route(request, env, ctx); } catch (e) { console.log('Erreur API', url.pathname, String(e && e.stack || e)); return json({ ok: false, error: 'Service momentanément indisponible.' }, 500); }
    }
    return env.ASSETS.fetch(request);
  },
};
