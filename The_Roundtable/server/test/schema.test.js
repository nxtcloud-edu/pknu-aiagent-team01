import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractJson, parseCriticAndNext, parseEvaluation, SchemaError } from '../src/schema.js';
import { buildAnswerMetrics, summarizeMeasurements } from '../src/metrics.js';

test('extractJson: 코드 블록과 앞뒤 설명을 제거한다', () => {
  assert.deepEqual(extractJson('설명\n```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extractJson('앞 {"a":{"b":2}} 뒤'), { a: { b: 2 } });
  assert.throws(() => extractJson('없음'), SchemaError);
});

test('parseCriticAndNext: 필수 필드 검증과 기본값', () => {
  const r = parseCriticAndNext({
    critique: { summary: '근거 부족', weaknesses: ['수치 없음', 3] },
    next: { type: 'followup', question: '얼마나 개선됐나요?', category: '이상한값', recommendedSec: 999 },
  });
  assert.equal(r.next.type, 'followup');
  assert.equal(r.next.category, '경험');
  assert.equal(r.next.recommendedSec, 120);
  assert.deepEqual(r.critique.weaknesses, ['수치 없음']);
  assert.throws(() => parseCriticAndNext({ critique: { summary: 'x' }, next: {} }), SchemaError);
});

test('parseEvaluation: 미측정 영역은 모델이 점수를 줘도 null로 강제하고 종합 점수에서 제외한다', () => {
  const r = parseEvaluation(
    {
      overallComment: '좋음',
      areas: {
        content: { score: 80, comment: 'a' },
        delivery: { score: 70, comment: 'b' },
        behavior: { score: 99, comment: 'c' },
        time: { score: 60, comment: 'd' },
      },
      questions: [{ index: 1, feedback: 'f', weak: true, improvedExample: 'e' }],
    },
    { questionCount: 2, unmeasured: { behavior: '카메라 미사용' } },
  );
  assert.equal(r.areas.behavior.score, null);
  assert.equal(r.areas.behavior.notMeasuredReason, '카메라 미사용');
  assert.equal(r.overallScore, 70);
  assert.equal(r.questions.length, 2);
  assert.equal(r.questions[1].feedback, '');
});

test('buildAnswerMetrics: 텍스트 모드는 음성 지표를 미측정(null)으로 둔다', () => {
  const v = buildAnswerMetrics({ durationSec: 40, speakingSec: 30, silenceSec: 10, avgVolumeDb: -30, facePresenceRatio: 0.9 }, '음 저는 모델을 개선했습니다', 'voice');
  assert.equal(v.wordCount, 4);
  assert.equal(v.fillerCount, 1);
  assert.equal(v.wordsPerMinute, 8);
  const t = buildAnswerMetrics({ durationSec: 40, speakingSec: 30 }, '저는', 'text');
  assert.equal(t.speakingSec, null);
  assert.equal(t.wordsPerMinute, null);
  assert.equal(t.facePresenceRatio, null);
});

test('summarizeMeasurements: 측정값이 없으면 영역별 미측정 사유를 남긴다', () => {
  const turns = [{ index: 1, recommendedSec: 60, answer: { inputMode: 'text', transcript: 'x', metrics: buildAnswerMetrics({ durationSec: 20 }, 'x', 'text') } }];
  const { unmeasured, measured } = summarizeMeasurements(turns, { faceDetection: 'unsupported' });
  assert.ok(unmeasured.delivery);
  assert.match(unmeasured.behavior, /불러오지 못한/);
  assert.equal(measured.averageWordsPerMinute, '미측정');
});
