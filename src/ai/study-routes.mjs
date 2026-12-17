/**
 * OneStage (壹舞台) — 大慈恩目錄與廣論範圍查播 HTTP API 路由模組
 */

import { AMRTF_SERIES_CATALOG, buildAmrtfLessonCue } from '../core/amrtf-series-catalog.mjs';
import { createAmrtfPageChecker } from '../core/amrtf-page-check.mjs';
import { LAMRIM_COURSES } from '../core/lamrim-courses.mjs';
import { parseWebCueInput } from '../core/web-cue-parser.mjs';

const defaultPageChecker = createAmrtfPageChecker();

export async function handleStudyRoute({ req, res, url, readJsonBody, sendJson, amrtfRegistry, lamrimQueryService }) {
  if (req.method === 'GET' && url.pathname === '/api/amrtf/catalog') {
    const series = AMRTF_SERIES_CATALOG.map((s) => ({
      ...s,
      info: amrtfRegistry ? amrtfRegistry.getInfo(s.id) : null
    }));
    sendJson(res, 200, { ok: true, series });
    return true;
  }

  const seriesMatch = req.method === 'GET' && url.pathname.match(/^\/api\/amrtf\/series\/([^/]+)$/);
  if (seriesMatch) {
    const id = decodeURIComponent(seriesMatch[1]);
    if (!amrtfRegistry) {
      sendJson(res, 503, { ok: false, error: 'AMRTF registry unavailable' });
      return true;
    }
    const withLessons = url.searchParams.get('lessons') === '1';
    const force = url.searchParams.get('refresh') === '1';
    const info = force
      ? await amrtfRegistry.refresh(id, { force: true, withLessons })
      : amrtfRegistry.getInfo(id, { withLessons });
    if (!info) {
      sendJson(res, 404, { ok: false, error: `Unknown series id: ${id}` });
      return true;
    }
    sendJson(res, 200, { ok: true, ...info });
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/api/amrtf/check') {
    const directUrl = url.searchParams.get('url') || '';
    let targetUrl = directUrl;
    if (!targetUrl) {
      const built = buildAmrtfLessonCue({
        seriesId: url.searchParams.get('seriesId') || 'ggl',
        lessonInput: url.searchParams.get('lessonInput') || ''
      });
      if (!built.ok) {
        sendJson(res, 200, { ok: true, status: 'invalid', error: built.error });
        return true;
      }
      targetUrl = built.cue.url;
    }
    const check = await defaultPageChecker.checkUrl(targetUrl);
    sendJson(res, 200, { ok: true, ...check });
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/api/lamrim/courses') {
    sendJson(res, 200, { ok: true, courses: LAMRIM_COURSES });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/lamrim/query') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      sendJson(res, 400, { ok: false, error: 'Invalid JSON body' });
      return true;
    }
    if (!lamrimQueryService) {
      sendJson(res, 503, { ok: false, error: 'Lamrim query service unavailable' });
      return true;
    }
    const out = await lamrimQueryService.query(body);
    sendJson(res, out.ok ? 200 : 400, out);
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/web/parse') {
    const body = await readJsonBody(req).catch(() => ({}));
    const items = parseWebCueInput(body.rawText || '');
    sendJson(res, 200, { ok: true, items });
    return true;
  }

  return false;
}
