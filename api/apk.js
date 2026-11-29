// Current Android app release for the download page: version, date, size and download URL.
// Reads the public GitHub release "android" (cached at the edge, so GitHub's rate limit is not an issue).
import { json } from './_lib/core.js';

export function createApkHandler({ fetchImpl, repo = 'Elior-sasi/studyflow' }) {
  return {
    async GET() {
      try {
        const r = await fetchImpl(`https://api.github.com/repos/${repo}/releases/tags/android`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'studyflow' } });
        if (!r.ok) return json(502, { error: 'unavailable' });
        const rel = await r.json();
        const asset = (rel.assets || []).find(a => a.name === 'StudyFlow.apk');
        if (!asset) return json(404, { error: 'not_found' });
        const version = /גרסה\s+([\d.]+)/.exec(rel.body || '')?.[1] || '';
        return json(200, { version, updated: asset.updated_at, size: asset.size, url: asset.browser_download_url }, { 'cache-control': 'public, s-maxage=600, stale-while-revalidate=3600' });
      } catch { return json(502, { error: 'unavailable' }); }
    },
  };
}
const handler = createApkHandler({ fetchImpl: (...a) => fetch(...a) });
export const GET = req => handler.GET(req);
