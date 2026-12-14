// ============================================================================
// 🔎 LamrimCourses (廣論／備覽查播課程規則與輸入防呆驗證 · 0-DOM 純邏輯)
// 嚴格遵循 Physical UI/Logic Decoupling Law：物理禁止引用任何瀏覽器 DOM API
// ============================================================================

export const LAMRIM_COURSES = Object.freeze([
  Object.freeze({ value: 'gl1', label: '師父・廣論｜南普陀版（160 卷）', maxPage: 560, pageQuery: true }),
  Object.freeze({ value: 'fengshan', label: '師父・廣論｜鳳山寺版（72 卷）', maxPage: 560, pageQuery: true }),
  Object.freeze({ value: 'nv1991', label: '師父・南山律在家備覽｜1991 年版', maxPage: 252, pageQuery: true }),
  Object.freeze({
    value: 'nv2000',
    label: '師父・南山律在家備覽｜2000 年版',
    maxPage: 252,
    pageQuery: true,
    hint: '2000 年版僅收錄 40 卷，錄音對照約至第 113 頁，之後頁數可能查無錄音'
  }),
  Object.freeze({ value: 'ggl', label: '真如老師｜廣海明月', pageQuery: false }),
  Object.freeze({ value: 'sam', label: '真如老師｜止觀初探・奢摩他', pageQuery: false }),
  Object.freeze({ value: 'vip', label: '真如老師｜止觀初探・毗缽舍那', pageQuery: false })
]);

export function getLamrimCourseRule(courseId) {
  return LAMRIM_COURSES.find((c) => c.value === courseId) || LAMRIM_COURSES[0];
}

export function validateLamrimQueryInput(params = {}) {
  const course = getLamrimCourseRule(params.course);
  const tab = ['page', 'text', 'audio'].includes(params.tab) ? params.tab : 'page';

  if (tab === 'page') {
    if (!course.pageQuery) {
      return { ok: false, error: `${course.label} 僅支援依音檔講次查詢，不支援課本頁行查詢` };
    }
    const p1 = Number(params.p1);
    const p2 = Number(params.p2 || params.p1);
    const l1Raw = String(params.l1 ?? '').trim();
    const l2Raw = String(params.l2 ?? l1Raw).trim();
    if (!Number.isFinite(p1) || p1 < 1 || !l1Raw) {
      return { ok: false, error: '請填寫有效的起始頁碼與行數' };
    }
    if (course.maxPage && (p1 > course.maxPage || (Number.isFinite(p2) && p2 > course.maxPage))) {
      return { ok: false, error: `頁碼超出上限（${course.label} 最多第 ${course.maxPage} 頁）` };
    }
    const l1Num = Number(l1Raw);
    const l2Num = Number(l2Raw);
    if (Number.isFinite(p2) && p2 < p1) {
      return { ok: false, error: '結束頁碼不可小於起始頁碼' };
    }
    if (p2 === p1 && Number.isFinite(l1Num) && Number.isFinite(l2Num) && l2Num < l1Num) {
      return { ok: false, error: '同頁結束行數不可小於起始行數' };
    }
  } else if (tab === 'text') {
    if (!course.pageQuery) {
      return { ok: false, error: `${course.label} 僅支援依音檔講次查詢` };
    }
    if (String(params.startText || '').trim().length < 2) {
      return { ok: false, error: '原文起始關鍵字至少需要 2 個字' };
    }
  } else if (tab === 'audio') {
    if (!String(params.audioFrom || '').trim()) {
      return { ok: false, error: '請輸入起始音檔代號（例如 12A 或 0566）' };
    }
  }

  return { ok: true, course: course.value, tab, rule: course };
}
