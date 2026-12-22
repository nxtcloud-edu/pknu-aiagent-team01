// Kiro 응답 JSON 추출과 스키마 검증. 검증에 실패하면 SchemaError를 던진다.

export class SchemaError extends Error {}

const CATEGORIES = ['직무 적합성', '전공 지식', '경험', '인성'];

export function extractJson(text) {
  const raw = String(text ?? '');
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : raw;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) throw new SchemaError('JSON 객체를 찾을 수 없음');
  try {
    return JSON.parse(body.slice(start, end + 1));
  } catch (e) {
    throw new SchemaError(`JSON 파싱 실패: ${e.message}`);
  }
}

function str(v, name, { max = 500, required = true } = {}) {
  if (v === null || v === undefined || v === '') {
    if (required) throw new SchemaError(`${name} 누락`);
    return null;
  }
  if (typeof v !== 'string') throw new SchemaError(`${name}는 문자열이어야 함`);
  return v.trim().slice(0, max);
}

function strList(v, name, maxItems = 6) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new SchemaError(`${name}는 배열이어야 함`);
  return v.filter((x) => typeof x === 'string' && x.trim()).slice(0, maxItems).map((x) => x.trim().slice(0, 300));
}

function clampInt(v, lo, hi, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, Math.round(n)));
}

function category(v) {
  return CATEGORIES.includes(v) ? v : '경험';
}

export function parseQuestion(obj, name = 'question') {
  if (!obj || typeof obj !== 'object') throw new SchemaError(`${name} 객체 누락`);
  return {
    question: str(obj.question, `${name}.question`, { max: 300 }),
    category: category(obj.category),
    recommendedSec: clampInt(obj.recommendedSec, 30, 120, 60),
  };
}

export function parseCritique(obj) {
  if (!obj || typeof obj !== 'object') throw new SchemaError('critique 누락');
  return {
    summary: str(obj.summary, 'critique.summary'),
    weaknesses: strList(obj.weaknesses, 'critique.weaknesses'),
    verifyPoints: strList(obj.verifyPoints, 'critique.verifyPoints'),
  };
}

export function parseCriticAndNext(obj) {
  const next = parseQuestion(obj?.next, 'next');
  return {
    critique: parseCritique(obj?.critique),
    next: { ...next, type: obj.next.type === 'followup' ? 'followup' : 'new' },
  };
}

const AREAS = ['content', 'delivery', 'behavior', 'time'];

/**
 * Evaluator 응답 검증. measuredAreas에서 미측정인 영역은 모델 응답과 관계없이 점수를 null로 강제한다.
 */
export function parseEvaluation(obj, { questionCount, unmeasured }) {
  if (!obj || typeof obj !== 'object') throw new SchemaError('평가 객체 누락');
  if (!obj.areas || typeof obj.areas !== 'object') throw new SchemaError('areas 누락');

  const areas = {};
  for (const key of AREAS) {
    const a = obj.areas[key] ?? {};
    if (unmeasured[key]) {
      areas[key] = { score: null, comment: str(a.comment, `${key}.comment`, { required: false }), notMeasuredReason: unmeasured[key] };
      continue;
    }
    const hasScore = a.score !== null && a.score !== undefined && Number.isFinite(Number(a.score));
    areas[key] = {
      score: hasScore ? clampInt(a.score, 0, 100, null) : null,
      comment: str(a.comment, `${key}.comment`, { required: false }),
      notMeasuredReason: hasScore ? null : str(a.notMeasuredReason, `${key}.notMeasuredReason`, { required: false }) || '평가 불가',
    };
  }

  const scored = AREAS.map((k) => areas[k].score).filter((s) => s !== null);
  const overallScore = scored.length ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : null;

  const qs = Array.isArray(obj.questions) ? obj.questions : [];
  const questions = [];
  for (let i = 1; i <= questionCount; i++) {
    const q = qs.find((x) => Number(x?.index) === i) ?? {};
    questions.push({
      index: i,
      feedback: str(q.feedback, `questions[${i}].feedback`, { required: false }) ?? '',
      weak: q.weak === true,
      improvedExample: str(q.improvedExample, `questions[${i}].improvedExample`, { required: false, max: 800 }),
    });
  }

  return {
    overallScore,
    overallComment: str(obj.overallComment, 'overallComment', { max: 800 }),
    areas,
    questions,
    improvements: strList(obj.improvements, 'improvements', 8),
  };
}
