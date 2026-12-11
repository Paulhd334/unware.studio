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

export default async function handler(req, res) {
  try {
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

    const text = html
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&(?:nbsp|#160|#8239);/gi, ' ')
      .replace(/\s+/g, ' ');

    const section = text.match(
      /File Information\b([\s\S]{0,2500}?)(?:Inside the File|File Size)/i
    );

    if (!section) {
      throw new Error('Section File Information introuvable');
    }

    const views = readCount(section[1], 'Views');
    const downloads = readCount(section[1], 'Downloads');

    res.setHeader(
      'Cache-Control',
      's-maxage=300, stale-while-revalidate=600'
    );

    return res.status(200).json({
      views,
      downloads,
      updatedAt: new Date().toISOString()
    });

  } catch (e) {
    console.error('[plugin-stats]', e.message);

    res.setHeader('Cache-Control', 'no-store');

    return res.status(502).json({
      error: 'Statistiques indisponibles',
      detail: e.message
    });
  }
}
