// API « Mes jeux » : catalogue, connecteurs, stockage Redis, calculs et Cron dans un seul fichier.
//   GET  + x-dashboard-token        -> statistiques des jeux (dashboard)
//   POST + x-dashboard-token        -> relevé manuel { game, provider, plays }
//   GET  + Authorization: Bearer CRON_SECRET -> relevés automatiques (Vercel Cron)
//   GET ou POST ?ping=<id du jeu>   -> lancement envoyé par le jeu lui-même (compteur automatique)
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/* ── Catalogue des jeux ── */
const GAMES = [
  {
    id: 'idle-culinary-empire',
    name: 'Idle Culinary Empire',
    statusLabel: 'Publié sur Unity Play',
    thumbnail: 'https://play.unity.com/api/v1/files/file/d646e327-225d-4254-bbbe-26230df09ac8/content',
    platforms: [
      { provider: 'ingame' },
      { provider: 'unityplay', externalId: 'bf07916c-dc74-4454-b0ad-89912e890407',
        url: 'https://play.unity.com/en/games/bf07916c-dc74-4454-b0ad-89912e890407/idle-culinary-empire' }
    ]
  },
  {
    id: 'bake-and-cook-simulator',
    name: 'Bake and Cook Simulator',
    statusLabel: 'En développement',
    thumbnail: 'https://unware.studio/images/Bake_And_Cook_Simulator/Bake_And_Cook_Simulator_5.webp',
    page: 'https://unware.studio/jeux/bake-and-cook-simulator.html',
    platforms: [
      { provider: 'itchio', url: 'https://unware-studio.itch.io/bake-and-cook-simulator' }
    ]
  },
  {
    id: 'the-void-protocol',
    name: 'The Void Protocol',
    statusLabel: 'En développement · sortie prévue en 2027',
    thumbnail: 'https://unware.studio/images/The_Void_Protocol_In_Game/image_website_6.png',
    page: 'https://unware.studio/jeux/the-void-protocol.html',
    platforms: []
  }
];

/* ── Connecteurs : manual = saisie depuis le dashboard, fetch(platform) -> { plays } pour le Cron ── */
const PROVIDERS = {
  ingame: {
    label: 'Compteur du jeu', manual: false, fetch: null,
    note: 'Signaux de lancement dédupliqués par identifiant de requête. Les changements de scène peuvent générer de nouveaux signaux. Aucun joueur unique mesuré.'
  },
  unityplay: {
    label: 'Unity Play', manual: true, fetch: null,
    note: 'Relevé automatique désactivé : Unity Play ne publie pas d’API de statistiques et les CGU Unity (section 17.2) restreignent les scrapers et bots. Saisis le total affiché sur la page du jeu.'
  },
  itchio: { label: 'itch.io', manual: false, fetch: null, note: 'Connecteur itch.io pas encore activé.' },
  steam: { label: 'Steam', manual: false, fetch: null, note: 'Connecteur Steam (Steamworks Web API) pas encore activé.' },
  epic: { label: 'Epic Games Store', manual: false, fetch: null, note: 'Connecteur Epic Games pas encore activé.' }
};

/* ── Redis : REST Upstash / Vercel KV si configuré, sinon REDIS_URL (paquet « redis ») ── */
const REST_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REST_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
let client = null;
async function cmd(...args) {
  if (REST_URL && REST_TOKEN) {
    const r = await fetch(REST_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${REST_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args.map(String)),
      signal: AbortSignal.timeout(8000)
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error || 'redis http ' + r.status);
    return j.result;
  }
  if (!process.env.REDIS_URL) throw new Error('Redis non configuré');
  if (!client) {
    const { createClient } = await import('redis');
    client = createClient({ url: process.env.REDIS_URL });
    client.on('error', e => console.error('[games] redis', e.message));
    await client.connect();
  }
  return client.sendCommand(args.map(String));
}

/* ── Stockage des relevés ── */
const MAX = 5000;
const snapKey = (g, p) => `games:snap:${g}:${p}`;
const statusKey = (g, p) => `games:status:${g}:${p}`;
const parse = s => { try { return JSON.parse(s); } catch (e) { return null; } };
async function addSnapshot(game, provider, snap) {
  await cmd('ZADD', snapKey(game, provider), snap.t, JSON.stringify(snap));
  await cmd('ZREMRANGEBYRANK', snapKey(game, provider), 0, -(MAX + 1));
}
async function getSnapshots(game, provider) {
  const rows = await cmd('ZRANGE', snapKey(game, provider), 0, -1);
  return (rows || []).map(parse).filter(s => s && Number.isFinite(s.t) && Number.isInteger(s.plays));
}
const setStatus = (game, provider, status) => cmd('SET', statusKey(game, provider), JSON.stringify(status));
const getStatus = async (game, provider) => parse(await cmd('GET', statusKey(game, provider)));

/* ── Calculs : null quand le calcul n'est pas possible, rien n'est extrapolé ── */
const DAY = 864e5;
const parisDay = t => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
function computeMetrics(snaps, now = Date.now()) {
  const empty = { delta: null, growth: null, since: null };
  if (!snaps.length) return { total: null, today: null, todaySince: null, d7: empty, d30: empty, d90: empty };
  const last = snaps[snaps.length - 1];
  const desc = [...snaps].reverse();
  const yest = desc.find(s => parisDay(s.t) === parisDay(now - DAY));
  const hasToday = parisDay(last.t) === parisDay(now);
  const span = n => {
    const target = now - n * DAY, tol = Math.max(DAY, n * DAY * 0.1);
    const base = desc.find(s => s.t <= target && s.t >= target - tol);
    if (!base) return empty;
    const delta = last.plays - base.plays;
    return { delta, growth: base.plays > 0 ? delta / base.plays : null, since: base.t };
  };
  return {
    total: last.plays,
    today: hasToday && yest ? last.plays - yest.plays : null,
    todaySince: hasToday && yest ? yest.t : null,
    d7: span(7), d30: span(30), d90: span(90)
  };
}

/* ── Sécurité ── */
const digest = v => createHash('sha256').update(String(v || '')).digest();
const same = (a, b) => timingSafeEqual(digest(a), digest(b));
const isDashboard = req => !!process.env.DASHBOARD_TOKEN && same(req.headers['x-dashboard-token'], process.env.DASHBOARD_TOKEN);
const isCron = req => !!process.env.CRON_SECRET && same(req.headers.authorization, 'Bearer ' + process.env.CRON_SECRET);

/* ── Compteur intégré au jeu ── */
const ck = (g, k) => `games:${k}:${g}:ingame`;
async function recordPing(req, game) {
  const r = req.query?.r;
  if (typeof r !== 'string' || !/^[1-9]\d{0,9}$/.test(r) || Number(r) > 1000000000) return { status: 'invalid' };
  const now = Date.now();
  const secret = process.env.PING_SECRET || process.env.DASHBOARD_TOKEN;
  if (!secret) throw new Error('PING_SECRET non configuré');
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  const who = createHmac('sha256', secret).update(parisDay(now) + '|' + ip).digest('hex');
  let host = '';
  try { host = new URL(req.headers.referer || '').hostname; } catch {}
  const source = host === 'play.unity.com' ? 'unity-play-referrer' : 'unknown';
  const enabled = process.env.GAME_PING_ENABLED === 'true';
  const script = `
    local n = redis.call('INCR', KEYS[1])
    if n == 1 then redis.call('EXPIRE', KEYS[1], 60) end
    local status = 'test'
    if n > 20 then return 'limited' end
    if ARGV[4] == 'true' then
      if redis.call('SET', KEYS[2], '1', 'NX', 'EX', 1800) then
        redis.call('INCR', KEYS[3])
        redis.call('HINCRBY', KEYS[4], ARGV[1], 1)
        redis.call('SET', KEYS[5], ARGV[2], 'NX')
        redis.call('SET', KEYS[6], ARGV[2])
        status = 'counted'
      else status = 'duplicate' end
    end
    redis.call('LPUSH', KEYS[7], cjson.encode({t=tonumber(ARGV[2]),status=status,source=ARGV[3]}))
    redis.call('LTRIM', KEYS[7], 0, 49)
    redis.call('EXPIRE', KEYS[7], 604800)
    return status`;
  const status = await cmd('EVAL', script, 7,
    `games:rate:${game}:${who}`, `games:request:${game}:${r}`,
    ck(game,'count'), ck(game,'daily'), ck(game,'start'), ck(game,'last'), ck(game,'log'),
    parisDay(now), now, source, String(enabled));
  return { status };
}
function parisMidnight(now) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(now)).map(x => [x.type, Number(x.value)]));
  return now - ((p.hour * 60 + p.minute) * 60 + p.second) * 1000 - (now % 1000);
}
async function ingameData(game, now) {
  const [total, rawDaily, start, last, logs] = await Promise.all([
    cmd('GET', ck(game, 'count')), cmd('HGETALL', ck(game, 'daily')), cmd('GET', ck(game, 'start')), cmd('GET', ck(game, 'last')), cmd('LRANGE', ck(game, 'log'), 0, 49)
  ]);
  const journal = (logs || []).map(parse).filter(Boolean);
  const empty = { delta: null, growth: null, since: null };
  if (!start) return {
    connection: { state: 'unknown', message: 'En attente du premier lancement du jeu avec le compteur.' },
    lastSync: null, snapshots: [], journal,
    metrics: { total: null, today: null, todaySince: null, d7: empty, d30: empty, d90: empty }
  };
  const daily = {};
  if (Array.isArray(rawDaily)) for (let i = 0; i < rawDaily.length; i += 2) daily[rawDaily[i]] = Number(rawDaily[i + 1]);
  else Object.assign(daily, rawDaily || {});
  const startT = Number(start), sum = Number(total) || 0, todayKey = parisDay(now);

  // Une valeur cumulée par jour depuis l'activation du compteur.
  const days = [];
  for (let t = startT; parisDay(t) < todayKey; t += DAY) if (!days.includes(parisDay(t))) days.push(parisDay(t));
  days.push(todayKey);
  let acc = 0;
  const snapshots = days.map(k => {
    acc += Number(daily[k]) || 0;
    return { t: k === todayKey ? Number(last) || now : Date.parse(k + 'T21:59:00Z'), plays: acc, src: 'auto' };
  }).slice(-400);

  const span = n => {
    if (startT > now - n * DAY) return empty;
    const from = parisDay(now - n * DAY);
    const delta = Object.keys(daily).filter(k => k > from).reduce((a, k) => a + (Number(daily[k]) || 0), 0);
    const base = sum - delta;
    return { delta, growth: base > 0 ? delta / base : null, since: now - n * DAY };
  };
  return {
    connection: { state: 'ok', message: PROVIDERS.ingame.note + ' Actif depuis le ' + new Date(startT).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' }) + '.', checkedAt: Number(last) || null },
    lastSync: Number(last) || null, snapshots, journal,
    metrics: { total: sum, today: Number(daily[todayKey]) || 0, todaySince: Math.max(startT, parisMidnight(now)), d7: span(7), d30: span(30), d90: span(90) }
  };
}

/* ── Rapport pour le dashboard ── */
async function report() {
  const now = Date.now();
  const games = await Promise.all(GAMES.map(async g => ({
    id: g.id, name: g.name, statusLabel: g.statusLabel, thumbnail: g.thumbnail, page: g.page || null,
    platforms: await Promise.all(g.platforms.map(async pl => {
      const prov = PROVIDERS[pl.provider] || { label: pl.provider, manual: false, note: 'Connecteur inconnu.' };
      if (pl.provider === 'ingame') return { provider: 'ingame', label: prov.label, url: null, manual: false, ...(await ingameData(g.id, now)) };
      const [snaps, status] = await Promise.all([getSnapshots(g.id, pl.provider), getStatus(g.id, pl.provider)]);
      const connection = prov.fetch
        ? (status || { state: 'unknown', message: 'Aucun relevé automatique effectué pour l’instant.' })
        : { state: prov.manual ? 'manual' : 'none', message: prov.note, checkedAt: status?.checkedAt || null };
      return {
        provider: pl.provider, label: prov.label, url: pl.url || null, manual: !!prov.manual,
        connection, lastSync: snaps.length ? snaps[snaps.length - 1].t : null,
        metrics: computeMetrics(snaps, now),
        snapshots: snaps.slice(-400)
      };
    }))
  })));
  return { generated_at: new Date(now).toISOString(), games };
}

/* ── Relevés automatiques (Vercel Cron, fonctionne dashboard fermé) ── */
async function runCron() {
  const results = [];
  for (const g of GAMES) {
    for (const pl of g.platforms) {
      const prov = PROVIDERS[pl.provider];
      if (!prov?.fetch) { results.push({ game: g.id, provider: pl.provider, skipped: 'aucun relevé automatique' }); continue; }
      const checkedAt = Date.now();
      try {
        const v = await prov.fetch(pl);
        if (!Number.isInteger(v?.plays)) throw new Error('statistique non fournie');
        await addSnapshot(g.id, pl.provider, { t: checkedAt, plays: v.plays, src: 'auto' });
        await setStatus(g.id, pl.provider, { state: 'ok', message: 'Relevé automatique réussi.', checkedAt });
        results.push({ game: g.id, provider: pl.provider, ok: true });
      } catch (e) {
        await setStatus(g.id, pl.provider, { state: 'bad', message: 'Échec du relevé : ' + e.message, checkedAt }).catch(() => {});
        results.push({ game: g.id, provider: pl.provider, ok: false });
      }
    }
  }
  return { ok: true, results };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.DASHBOARD_ORIGIN || '*');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Headers', 'x-dashboard-token, content-type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Cache-Control', 'no-store');
  const ping = req.query?.ping;
  if (ping) res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') return res.status(204).end();

  try {
    if (ping) {
      if (req.method !== 'POST' && req.method !== 'GET') return res.status(405).json({ error: true });
      const game = GAMES.find(x => x.id === ping && x.platforms.some(p => p.provider === 'ingame'));
      if (!game) return res.status(404).json({ error: true });
      const { status } = await recordPing(req, game.id);
      if (status === 'invalid') return res.status(400).end();
      if (status === 'limited') return res.status(429).end();
      return res.status(204).end();
    }
    if (req.method === 'GET' && req.headers.authorization) {
      if (!isCron(req)) return res.status(401).json({ error: true });
      return res.status(200).json(await runCron());
    }
    if (!isDashboard(req)) return res.status(401).json({ error: true, message: 'Non autorisé.' });

    if (req.method === 'GET') return res.status(200).json(await report());

    if (req.method === 'POST') {
      let b = req.body || {};
      if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
      const game = GAMES.find(x => x.id === b.game);
      const pl = game?.platforms.find(x => x.provider === b.provider);
      if (!pl || !PROVIDERS[pl.provider]?.manual) return res.status(400).json({ error: true, message: 'Jeu ou plateforme sans relevé manuel.' });
      const plays = Number(b.plays);
      if (!Number.isInteger(plays) || plays < 0 || plays > 1e10) return res.status(400).json({ error: true, message: 'Total invalide.' });
      const snaps = await getSnapshots(game.id, pl.provider);
      const last = snaps[snaps.length - 1];
      if (last && plays < last.plays) return res.status(400).json({ error: true, message: `Total inférieur au dernier relevé (${last.plays}).` });
      await addSnapshot(game.id, pl.provider, { t: Date.now(), plays, src: 'manual' });
      return res.status(201).json({ ok: true });
    }

    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return res.status(405).json({ error: true, message: 'Méthode non autorisée.' });
  } catch (e) {
    console.error('[games]', e);
    return res.status(500).json({ error: true, message: 'Lecture ou écriture Redis impossible.' });
  }
}
