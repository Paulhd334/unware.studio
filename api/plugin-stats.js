
const URL = 'https://www.lcpdfr.com/downloads/gta5mods/scripts/55465-superpoursuitecallout/';

function readCount(text, label) {
  const match = text.match(
    new RegExp(
      '\\b' + label + '\\s*:?\\s*([0-9][0-9, .\\u00a0\\u202f]*)',
      'i'
    )
  );

  if (!match) {
    throw new Error('Statistique absente : ' + label);
  }

  const value = Number(match[1].replace(/[^0-9]/g, ''));

  if (!Number.isSafeInteger(value)) {
    throw new Error('Statistique invalide');
  }

  return value;
}

// Récupération de la version officielle
async function getVersion() {
  const r = await fetch(
    'https://api-prod.lcpdfr.com/api/downloadsng/files/55465/version',
    {
      headers: {
        Authorization: `Bearer ${process.env.LCPDFR_API_KEY}`,
        'User-Agent': 'UnwareStudio/1.0 (+https://unware.studio)'
      },
      signal: AbortSignal.timeout(8000)
    }
  );

  if (!r.ok) {
    throw new Error('Version HTTP ' + r.status);
  }

  const data = await r.json();

  if (typeof data.version !== 'string' || !data.version) {
    throw new Error('Version absente');
  }

  return data.version;
}

// Récupération de l'image et des statistiques
async function getStats() {
  const r = await fetch(URL, {
    headers: {
      'User-Agent': 'UnwareStudio/1.0 (+https://unware.studio)',
      Accept: 'text/html'
    },
    signal: AbortSignal.timeout(8000)
  });

  if (!r.ok) {
    throw new Error('LCPDFR HTTP ' + r.status);
  }

  const html = await r.text();

  // Recherche automatique de l'image officielle
  const image = [...html.matchAll(/https?:\/\/[^\s"'<>]+/gi)]
    .map(m => m[0].replace(/&amp;/g, '&'))
    .find(u => {
      try {
        const x = new globalThis.URL(u);

        return (
          x.hostname.endsWith('.lcpdfrusercontent.com') &&
          /superpoursuitecallout/i.test(x.pathname)
        );
      } catch {
        return false;
      }
    });

  // Extraction du texte de la page
  const text = html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(?:nbsp|#160|#8239);/gi, ' ')
    .replace(/\s+/g, ' ');

  const section = text.match(
    /File Information\b([\s\S]{0,2500}?)(?:Inside the File|File Size)/i
  );

  const result = image ? { image } : {};

  try {
    if (!section) {
      throw new Error('Section File Information introuvable');
    }

    Object.assign(result, {
      views: readCount(section[1], 'Views'),
      downloads: readCount(section[1], 'Downloads'),
      updatedAt: new Date().toISOString()
    });

  } catch (e) {
    console.error('[stats]', e.message);

    if (!image) {
      throw e;
    }
  }

  return result;
}

// API Vercel unique
export default async function handler(req, res) {
  const [v, s] = await Promise.allSettled([
    getVersion(),
    getStats()
  ]);

  const data = {};

  if (v.status === 'fulfilled') {
    data.version = v.value;
  } else {
    console.error('[version]', v.reason.message);
  }

  if (s.status === 'fulfilled') {
    Object.assign(data, s.value);
  } else {
    console.error('[stats]', s.reason.message);
  }

  // Cache de 5 minutes
  res.setHeader(
    'Cache-Control',
    v.status === 'fulfilled' && Number.isSafeInteger(data.views)
      ? 's-maxage=300, stale-while-revalidate=600'
      : 'no-store'
  );

  return res
    .status(Object.keys(data).length ? 200 : 502)
    .json(data);
}
