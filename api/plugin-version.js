export default async function handler(req, res) {
  try {
    const r = await fetch('https://api-prod.lcpdfr.com/api/downloadsng/files/55465/version', {
      headers: {
        Authorization: `Bearer ${process.env.LCPDFR_API_KEY}`,
        'User-Agent': 'UnwareStudio/1.0 (+https://unware.studio)'
      }
    });
    if (!r.ok) throw new Error(`LCPDFR ${r.status}`);
    const { version, url } = await r.json();
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    res.status(200).json({ version, url });
  } catch (e) {
    res.status(502).json({ error: 'Indisponible' });
  }
}
