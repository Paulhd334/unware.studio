const crypto = require('crypto');

// =============== CONFIGURATION ===============

const REDIS_URL =
  process.env.UPSTASH_REDIS_REST_URL ||
  process.env.KV_REST_API_URL;

const REDIS_TOKEN =
  process.env.UPSTASH_REDIS_REST_TOKEN ||
  process.env.KV_REST_API_TOKEN;

const SALT = process.env.LIVE_SALT;

const TTL = 90;
const MAX_EVENTS = 8;
const MAX_VISITORS = 500;
const RATE_LIMIT = 60;
const MAX_BODY_SIZE = 2048;

const REDIS_TIMEOUT = 1800;
const REQUEST_TIMEOUT = 4500;

const SITE_ORIGINS = new Set([
  'https://unware.studio',
  'https://www.unware.studio'
]);

const ALLOWED_ORIGINS = new Set([
  ...SITE_ORIGINS,
  process.env.DASHBOARD_ORIGIN
].filter(Boolean));

// =============== SECURITE ===============

function clean(value, maxLength) {
  return typeof value === 'string'
    ? value
        .replace(/[\u0000-\u001f<>]/g, ' ')
        .trim()
        .slice(0, maxLength)
    : '';
}

function hash(value) {
  return crypto
    .createHmac('sha256', SALT)
    .update(value)
    .digest('hex');
}

function secureEqual(a, b) {
  if (
    typeof a !== 'string' ||
    typeof b !== 'string' ||
    !b.length
  ) {
    return false;
  }

  const hashA = crypto
    .createHash('sha256')
    .update(a)
    .digest();

  const hashB = crypto
    .createHash('sha256')
    .update(b)
    .digest();

  return crypto.timingSafeEqual(hashA, hashB);
}

// =============== REDIS : RATE LIMIT ===============

const RATE_LIMIT_SCRIPT = `
  local count = redis.call('INCR', KEYS[1])

  if count == 1 then
    redis.call('EXPIRE', KEYS[1], 60)
  end

  return count
`;

// =============== REDIS : MISE A JOUR ATOMIQUE ===============

const UPDATE_SCRIPT = `
  local old = redis.call('GET', KEYS[1])
  local doc = cjson.decode(ARGV[1])
  local events = {}

  if old then
    local ok, previous = pcall(cjson.decode, old)

    if ok and type(previous.events) == 'table' then
      events = previous.events
    end
  end

  if ARGV[2] ~= '' then
    table.insert(events, cjson.decode(ARGV[2]))
  end

  while #events > tonumber(ARGV[5]) do
    table.remove(events, 1)
  end

  doc.events = events

  if #events == 0 then
    doc.events = nil
  end

  redis.call(
    'SET',
    KEYS[1],
    cjson.encode(doc),
    'EX',
    tonumber(ARGV[6])
  )

  redis.call(
    'ZADD',
    KEYS[2],
    ARGV[3],
    ARGV[4]
  )

  redis.call(
    'ZREMRANGEBYSCORE',
    KEYS[2],
    '-inf',
    tonumber(ARGV[3]) - 180000
  )

  local count = redis.call('ZCARD', KEYS[2])
  local maximum = tonumber(ARGV[7])

  if count > maximum then
    redis.call(
      'ZREMRANGEBYRANK',
      KEYS[2],
      0,
      count - maximum - 1
    )
  end

  return 1
`;

// =============== API LIVE ===============

module.exports = async (req, res) => {

  const deadline = Date.now() + REQUEST_TIMEOUT;

  // =============== CONNEXION REDIS ===============

  async function redis(commands) {

    const remaining = deadline - Date.now();

    if (remaining <= 0) {
      throw new Error('Request deadline exceeded');
    }

    const response = await fetch(
      REDIS_URL.replace(/\/$/, '') + '/pipeline',
      {
        method: 'POST',

        headers: {
          Authorization: 'Bearer ' + REDIS_TOKEN,
          'Content-Type': 'application/json'
        },

        body: JSON.stringify(commands),

        signal: AbortSignal.timeout(
          Math.min(REDIS_TIMEOUT, remaining)
        )
      }
    );

    if (!response.ok) {
      throw new Error('Redis HTTP error');
    }

    const output = await response.json();

    return output.map(item => {
      if (item.error) {
        throw new Error('Redis command failed');
      }

      return item.result;
    });
  }

  // =============== HEADERS DE SECURITE ===============

  res.setHeader('Cache-Control', 'no-store');

  res.setHeader(
    'X-Content-Type-Options',
    'nosniff'
  );

  const origin = req.headers.origin;

  // =============== CORS RESTRICTIF ===============

  if (
    req.method === 'GET' ||
    req.method === 'OPTIONS'
  ) {

    res.setHeader('Vary', 'Origin');

    if (
      origin &&
      !ALLOWED_ORIGINS.has(origin)
    ) {
      return res.status(403).end();
    }

    if (origin) {
      res.setHeader(
        'Access-Control-Allow-Origin',
        origin
      );
    }

    if (req.method === 'OPTIONS') {

      res.setHeader(
        'Access-Control-Allow-Headers',
        'x-dashboard-token, Content-Type'
      );

      res.setHeader(
        'Access-Control-Allow-Methods',
        'GET, OPTIONS'
      );

      return res.status(204).end();
    }

    // Authentification obligatoire du dashboard

    if (
      !secureEqual(
        req.headers['x-dashboard-token'],
        process.env.DASHBOARD_TOKEN
      )
    ) {
      return res.status(401).json({
        error: 'unauthorized'
      });
    }

  } else if (req.method !== 'POST') {

    res.setHeader(
      'Allow',
      'GET, POST, OPTIONS'
    );

    return res.status(405).end();
  }

  // =============== CONFIGURATION OBLIGATOIRE ===============

  if (
    !REDIS_URL ||
    !REDIS_TOKEN ||
    !SALT ||
    SALT.length < 32 ||
    SALT === process.env.DASHBOARD_TOKEN
  ) {

    return res.status(503).json({
      error: 'config',

      ...(req.method === 'GET' ? {
        health: {
          redis: {
            ok: false,
            checkedAt: Date.now(),
            reason: 'config'
          }
        }
      } : {})
    });
  }

  try {

    // ==========================================
    // GET : LECTURE DU DASHBOARD
    // ==========================================

    if (req.method === 'GET') {

      const now = Date.now();
      const start = Date.now();

      // PING et récupération des visiteurs
      // dans un seul aller-retour Redis.

      const [pong, ids] = await redis([
        ['PING'],

        [
          'ZRANGEBYSCORE',
          'live:index',
          now - 120000,
          '+inf',
          'LIMIT',
          0,
          MAX_VISITORS
        ]
      ]);

      if (pong !== 'PONG') {
        throw new Error('Redis health check failed');
      }

      const health = {
        redis: {
          ok: true,
          latencyMs: Date.now() - start,
          checkedAt: Date.now()
        }
      };

      const visitors = [];

      if (Array.isArray(ids) && ids.length) {

        const [docs] = await redis([
          [
            'MGET',
            ...ids.map(id => 'live:' + id)
          ]
        ]);

        ids.forEach((id, index) => {

          if (!docs[index]) return;

          try {

            const doc = JSON.parse(docs[index]);

            visitors.push({
              ...doc,

              id: id.slice(0, 4),

              events: Array.isArray(doc.events)
                ? doc.events
                : []
            });

          } catch (error) {
            // Ignore les documents invalides.
          }

        });
      }

      visitors.sort(
        (a, b) => b.seen - a.seen
      );

      return res.status(200).json({
        now,
        visitors,
        health
      });
    }

    // ==========================================
    // POST : LIVE TRACKER
    // ==========================================

    let source = '';

    try {

      source = new URL(
        origin ||
        req.headers.referer ||
        ''
      ).origin;

    } catch (error) {}

    // Filtre d'origine, pas une authentification.

    if (!SITE_ORIGINS.has(source)) {
      return res.status(403).end();
    }

    // =============== VALIDATION CONTENT TYPE ===============

    const contentType =
      req.headers['content-type'] || '';

    if (
      !/^text\/plain(?:\s*;|$)/i.test(contentType)
    ) {
      return res.status(415).end();
    }

    // =============== VALIDATION DU BODY ===============

    let body = req.body;

    if (Buffer.isBuffer(body)) {
      body = body.toString('utf8');
    }

    if (
      typeof body !== 'string' ||
      Buffer.byteLength(body, 'utf8') > MAX_BODY_SIZE
    ) {
      return res.status(400).end();
    }

    try {
      body = JSON.parse(body);
    } catch (error) {
      return res.status(400).end();
    }

    if (
      !body ||
      typeof body.vid !== 'string' ||
      !/^[\w.\-]{3,100}$/.test(body.vid)
    ) {
      return res.status(400).end();
    }

    // =============== PROTECTION ANTI-SPAM ===============

    // Utilise l'adresse IP fournie par Vercel.
    // Ne stocke jamais l'adresse IP en clair.

    const ip = String(
      req.headers['x-vercel-forwarded-for'] ||
      req.socket?.remoteAddress ||
      'unknown'
    )
      .split(',')[0]
      .trim();

    const rateKey =
      'live:rate:' +
      hash('rate:' + ip).slice(0, 32);

    const [requestCount] = await redis([
      [
        'EVAL',
        RATE_LIMIT_SCRIPT,
        1,
        rateKey
      ]
    ]);

    if (Number(requestCount) > RATE_LIMIT) {

      res.setHeader('Retry-After', '60');

      return res.status(429).end();
    }

    // =============== IDENTIFIANT PSEUDONYMISE ===============

    const id = hash(body.vid).slice(0, 16);

    const key = 'live:' + id;

    // =============== RETRAIT DU CONSENTEMENT ===============

    if (body.wipe === true) {

      await redis([
        ['DEL', key],
        ['ZREM', 'live:index', id]
      ]);

      return res.status(204).end();
    }

    // =============== FERMETURE DE PAGE ===============

    if (body.leave === true) {

      await redis([
        ['EXPIRE', key, 15]
      ]);

      return res.status(204).end();
    }

    // =============== DONNEES DU VISITEUR ===============

    const now = Date.now();

    const doc = {

      path: clean(body.path, 120),

      title: clean(body.title, 80),

      device: [
        'desktop',
        'mobile',
        'tablet'
      ].includes(body.device)
        ? body.device
        : 'desktop',

      scroll: Math.max(
        0,
        Math.min(
          100,
          parseInt(body.scroll, 10) || 0
        )
      ),

      age: Math.max(
        0,
        Math.min(
          86400000,
          Number(body.age) || 0
        )
      ),

      hidden: body.hidden === true,

      seen: now
    };

    // =============== ENREGISTREMENT DES CLICS ===============

    let event = '';

    if (
      body.event &&
      ['link', 'button'].includes(body.event.t)
    ) {

      event = JSON.stringify({

        t: body.event.t,

        label: clean(body.event.label, 60),

        to: clean(body.event.to, 120),

        at: now
      });
    }

    // =============== ECRITURE ATOMIQUE REDIS ===============

    // Evite la perte des clics lors de requêtes simultanées.
    // Conserve uniquement les derniers événements.
    // Limite le nombre de visiteurs indexés.

    await redis([
      [
        'EVAL',
        UPDATE_SCRIPT,
        2,

        key,
        'live:index',

        JSON.stringify(doc),
        event,
        String(now),
        id,
        String(MAX_EVENTS),
        String(TTL),
        String(MAX_VISITORS)
      ]
    ]);

    return res.status(204).end();

  } catch (error) {

    // Aucun secret ni détail Redis envoyé au navigateur.

    console.error(
      '[live]',
      error.name
    );

    return res.status(503).json({

      error: 'live',

      message: 'Erreur du suivi en direct.',

      ...(req.method === 'GET' ? {

        health: {
          redis: {
            ok: false,
            checkedAt: Date.now(),
            reason: 'request_failed'
          }
        }

      } : {})
    });
  }
};
