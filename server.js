const express = require('express');
const axios = require('axios');
const archiver = require('archiver');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// iPhone Safari UA — TikTok returns full SSR data (including imagePost) for mobile UAs.
// Desktop UAs get a JS-only shell with no embedded post data.
const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const BROWSER_HEADERS = {
  'User-Agent': MOBILE_UA,
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Accept-Encoding': 'gzip, deflate, br',
  'Cache-Control': 'no-cache',
};

/**
 * Resolve TikTok short URLs (vm.tiktok.com, vt.tiktok.com) to full URLs.
 */
async function resolveUrl(url) {
  try {
    const res = await axios.get(url, {
      headers: BROWSER_HEADERS,
      maxRedirects: 10,
      timeout: 15000,
    });
    return res.request.res.responseUrl || url;
  } catch (err) {
    // axios may throw on redirect — grab the final URL from the error
    if (err.response && err.response.headers && err.response.headers.location) {
      return err.response.headers.location;
    }
    return url;
  }
}

/**
 * Extract image data from TikTok's embedded JSON (tries multiple known formats).
 */
function extractImagesFromHtml(html, postId) {
  let item = null;

  // ── Strategy 1: __UNIVERSAL_DATA_FOR_REHYDRATION__ (TikTok current format) ──
  // Mobile UA returns this script tag with full post data embedded.
  // Scope key for post data is 'webapp.reflow.video.detail' (mobile)
  // or 'webapp.video-detail' / 'webapp.photo-detail' (older desktop).
  const univMatch = html.match(/<script\s+id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/i);
  if (univMatch) {
    try {
      const ud = JSON.parse(univMatch[1]);
      const scope = ud?.['__DEFAULT_SCOPE__'] || ud;
      // Try all known scope keys that contain post detail
      const detailKeys = [
        'webapp.reflow.video.detail',
        'webapp.video-detail',
        'webapp.photo-detail',
        'webapp.reflow.photo.detail',
      ];
      for (const key of detailKeys) {
        const detail = scope?.[key];
        const struct = detail?.itemInfo?.itemStruct || detail?.itemStruct || detail?.item;
        if (struct) { item = struct; break; }
      }
    } catch (_) {}
  }

  // ── Strategy 2: SIGI_STATE (older TikTok format) ────────────────────────────
  if (!item) {
    const m = html.match(/<script\s+id="SIGI_STATE"[^>]*>([\s\S]*?)<\/script>/i);
    if (m) {
      try {
        const sigi = JSON.parse(m[1]);
        const mod = sigi?.ItemModule;
        if (mod) item = mod[postId] || Object.values(mod)[0];
        if (!item && sigi?.itemInfo) item = sigi.itemInfo.itemStruct;
      } catch (_) {}
    }
  }

  // ── Strategy 3: __NEXT_DATA__ ────────────────────────────────────────────────
  if (!item) {
    const m = html.match(/<script\s+id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
    if (m) {
      try {
        const nd = JSON.parse(m[1]);
        item = nd?.props?.pageProps?.itemInfo?.itemStruct || null;
      } catch (_) {}
    }
  }

  // ── Strategy 4: xdt_state / any inline script with imagePost ─────────────────
  if (!item) {
    for (const m of html.matchAll(/<script[^>]*type="application\/json"[^>]*>([\s\S]*?)<\/script>/gi)) {
      try {
        const j = JSON.parse(m[1]);
        const found = deepFind(j, o => o?.imagePost?.images);
        if (found) { item = found; break; }
      } catch (_) {}
    }
  }

  // ── Strategy 5: raw inline script scan for imagePost keyword ─────────────────
  if (!item && html.includes('"imagePost"')) {
    for (const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)) {
      const content = m[1];
      if (!content.includes('"imagePost"') || !content.includes('"urlList"')) continue;
      // Try to grab the object that contains imagePost
      const start = content.indexOf('"imagePost"');
      if (start === -1) continue;
      // Walk back to find the opening brace for the parent object
      let depth = 0, objStart = -1;
      for (let i = start; i >= 0; i--) {
        if (content[i] === '}') depth++;
        if (content[i] === '{') {
          if (depth === 0) { objStart = i; break; }
          depth--;
        }
      }
      if (objStart === -1) continue;
      // Walk forward to find the matching closing brace
      depth = 0;
      let objEnd = -1;
      for (let i = objStart; i < content.length; i++) {
        if (content[i] === '{') depth++;
        if (content[i] === '}') { depth--; if (depth === 0) { objEnd = i; break; } }
      }
      if (objEnd === -1) continue;
      try {
        const candidate = JSON.parse(content.slice(objStart, objEnd + 1));
        if (candidate?.imagePost?.images) { item = candidate; break; }
      } catch (_) {}
    }
  }

  if (!item) {
    console.log('[debug] No item found. html length:', html.length,
      '| has imagePost:', html.includes('"imagePost"'),
      '| has SIGI_STATE:', html.includes('SIGI_STATE'),
      '| has __UNIVERSAL_DATA__:', html.includes('__UNIVERSAL_DATA__'),
      '| has __NEXT_DATA__:', html.includes('__NEXT_DATA__'));
    return null;
  }

  if (!item.imagePost) {
    console.log('[debug] item found but no imagePost. item keys:', Object.keys(item).slice(0, 15));
    return null;
  }

  const { images } = item.imagePost;
  if (!Array.isArray(images) || images.length === 0) return null;

  const result = images.map((img, idx) => {
    const urlList = img.imageURL?.urlList || [];
    return {
      index: idx + 1,
      urls: urlList.filter(Boolean),
      thumbnail: urlList[0] || null,
    };
  });

  const meta = {
    id: item.id || postId,
    author: item.author?.uniqueId || item.author || item.nickname || 'unknown',
    desc: item.desc || '',
    imageCount: result.length,
  };

  return { images: result, meta };
}

/** Recursively search an object for a node matching predicate, up to maxDepth. */
function deepFind(obj, predicate, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 8) return null;
  if (predicate(obj)) return obj;
  for (const val of Object.values(obj)) {
    const found = deepFind(val, predicate, depth + 1);
    if (found) return found;
  }
  return null;
}

// POST /api/debug — returns diagnostic info about what TikTok actually sent back
app.post('/api/debug', async (req, res) => {
  let { url } = req.body;
  if (!url) return res.status(400).json({ error: 'Missing url' });
  url = url.trim();

  try {
    const resolved = await resolveUrl(url);
    const response = await axios.get(resolved, {
      headers: { ...BROWSER_HEADERS, Referer: 'https://www.tiktok.com/' },
      timeout: 20000,
      decompress: true,
    });

    const html = response.data;
    const scriptTags = [];
    const scriptRegex = /<script([^>]*)>([\s\S]{0,300})/gi;
    let m;
    while ((m = scriptRegex.exec(html)) !== null) {
      scriptTags.push({ attrs: m[1].trim(), preview: m[2].replace(/\s+/g, ' ').trim() });
    }

    const knownKeys = ['SIGI_STATE', '__NEXT_DATA__', '__UNIVERSAL_DATA__', 'SIGI_RETRY', 'xdt_state'];
    const found = {};
    for (const key of knownKeys) {
      const re = new RegExp(`id="${key}"`);
      found[key] = re.test(html);
    }

    // Check for imagePost keyword anywhere
    found.imagePost_anywhere = html.includes('"imagePost"');
    found.urlList_anywhere = html.includes('"urlList"');
    found.statusCode = response.status;
    found.resolvedUrl = resolved;
    found.htmlLength = html.length;
    found.bodySnippet = html.slice(0, 500);

    return res.json({ found, scriptTags: scriptTags.slice(0, 20) });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// POST /api/fetch — accepts { url: string }
app.post('/api/fetch', async (req, res) => {
  let { url } = req.body;

  if (!url || typeof url !== 'string') {
    return res.status(400).json({ error: 'Missing or invalid url' });
  }

  url = url.trim();

  // Basic validation
  if (!url.includes('tiktok.com')) {
    return res.status(400).json({ error: 'URL must be a TikTok link' });
  }

  try {
    // Resolve short URLs
    const resolved = await resolveUrl(url);

    // Extract post ID from URL
    const postIdMatch = resolved.match(/\/(?:photo|video)\/(\d+)/);
    const postId = postIdMatch ? postIdMatch[1] : null;

    // Fetch the TikTok page
    const response = await axios.get(resolved, {
      headers: {
        ...BROWSER_HEADERS,
        Referer: 'https://www.tiktok.com/',
      },
      timeout: 20000,
      decompress: true,
    });

    const html = response.data;
    const data = extractImagesFromHtml(html, postId);

    if (!data) {
      return res.status(422).json({
        error: 'Could not extract images from this TikTok. Make sure it is an image/slideshow post.',
      });
    }

    return res.json(data);
  } catch (err) {
    console.error('Fetch error:', err.message);
    return res.status(500).json({ error: 'Failed to fetch TikTok page: ' + err.message });
  }
});

// GET /api/proxy — proxies TikTok CDN images to avoid CORS / auth token issues
app.get('/api/proxy', async (req, res) => {
  const { url } = req.query;

  if (!url || !url.includes('tiktok')) {
    return res.status(400).json({ error: 'Invalid proxy URL' });
  }

  try {
    const response = await axios.get(url, {
      headers: {
        ...BROWSER_HEADERS,
        Referer: 'https://www.tiktok.com/',
      },
      responseType: 'stream',
      timeout: 30000,
    });

    // Detect format from content-type or URL
    const contentType = response.headers['content-type'] || 'image/jpeg';
    const ext = contentType.includes('webp') ? 'webp' : contentType.includes('png') ? 'png' : 'jpg';

    res.set('Content-Type', contentType);
    res.set('Cache-Control', 'public, max-age=3600');

    // Attach filename hint via Content-Disposition only for download requests
    if (req.query.download === '1') {
      const filename = req.query.filename || `tiktok-image.${ext}`;
      res.set('Content-Disposition', `attachment; filename="${filename}"`);
    }

    response.data.pipe(res);
  } catch (err) {
    console.error('Proxy error:', err.message);
    return res.status(500).json({ error: 'Failed to proxy image' });
  }
});

// POST /api/download-zip — fetches selected images server-side and streams them as a zip
app.post('/api/download-zip', async (req, res) => {
  const { images } = req.body;

  if (!Array.isArray(images) || images.length === 0) {
    return res.status(400).json({ error: 'No images provided' });
  }

  for (const { url } of images) {
    if (!url || !url.includes('tiktok')) {
      return res.status(400).json({ error: 'Invalid image URL' });
    }
  }

  const archive = archiver('zip', { zlib: { level: 5 } });

  res.set('Content-Type', 'application/zip');
  res.set('Content-Disposition', 'attachment; filename="tiktok-slides.zip"');
  archive.pipe(res);

  archive.on('error', (err) => {
    console.error('Archive error:', err.message);
  });

  for (const { url, filename } of images) {
    try {
      const response = await axios.get(url, {
        headers: { ...BROWSER_HEADERS, Referer: 'https://www.tiktok.com/' },
        responseType: 'stream',
        timeout: 30000,
      });
      archive.append(response.data, { name: filename });
    } catch (err) {
      console.error('Skipping image in zip (fetch failed):', filename, err.message);
    }
  }

  await archive.finalize();
});

const server = app.listen(PORT, '0.0.0.0', () => {
  const os = require('os');
  const nets = os.networkInterfaces();
  let localIp = 'localhost';
  for (const iface of Object.values(nets)) {
    for (const net of iface) {
      if (net.family === 'IPv4' && !net.internal) { localIp = net.address; break; }
    }
    if (localIp !== 'localhost') break;
  }
  console.log(`\nTikSave running:`);
  console.log(`  Local:   http://localhost:${PORT}`);
  console.log(`  Network: http://${localIp}:${PORT}  ← open this on your iOS device\n`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n[error] Port ${PORT} is already in use.\nRun: npx kill-port ${PORT}  then restart.\n`);
    process.exit(1);
  }
});
