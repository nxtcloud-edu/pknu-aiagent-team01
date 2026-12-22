// 답변 분량·추임새·말하기 속도 계산과 면접 전체 측정 지표 집계.
// 클라이언트가 보낸 값이 없거나 비정상이면 null(미측정)로 남긴다.

const FILLERS = new Set(['음', '어', '아', '그', '저', '뭐', '막', '약간', '이제', '그러니까', '뭐랄까', '음음', '어어']);

function num(v, lo, hi) {
  const n = Number(v);
  if (v === null || v === undefined || !Number.isFinite(n) || n < lo || n > hi) return null;
  return n;
}

const round1 = (n) => (n === null ? null : Math.round(n * 10) / 10);

export function textStats(transcript) {
  const text = String(transcript ?? '').trim();
  const words = text ? text.split(/\s+/) : [];
  const fillerCount = words.filter((w) => FILLERS.has(w.replace(/[.,!?…~·]/g, ''))).length;
  return {
    charCount: text.replace(/\s/g, '').length,
    wordCount: words.length,
    fillerCount,
  };
}

/** 클라이언트 측정값 정규화 + 서버 계산값 병합 */
export function buildAnswerMetrics(raw = {}, transcript, inputMode) {
  const durationSec = num(raw.durationSec, 0, 3600);
  const voice = inputMode === 'voice';
  const speakingSec = voice ? num(raw.speakingSec, 0, 3600) : null;
  const stats = textStats(transcript);
  const basisSec = speakingSec && speakingSec > 1 ? speakingSec : null;

  return {
    durationSec: round1(durationSec),
    speakingSec: round1(speakingSec),
    silenceSec: voice ? round1(num(raw.silenceSec, 0, 3600)) : null,
    avgVolumeDb: voice ? round1(num(raw.avgVolumeDb, -120, 0)) : null,
    facePresenceRatio: num(raw.facePresenceRatio, 0, 1),
    ...stats,
    fillerCount: voice ? stats.fillerCount : null,
    // 말하기 속도: 발화 시간 기준 분당 어절 수
    wordsPerMinute: voice && basisSec ? Math.round((stats.wordCount / basisSec) * 60) : null,
  };
}

const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const pick = (turns, key) => turns.map((t) => t.answer?.metrics?.[key]).filter((v) => v !== null && v !== undefined);

/** Evaluator에 전달할 집계 지표와 미측정 영역 사유 */
export function summarizeMeasurements(turns, session) {
  const answered = turns.filter((t) => t.answer);
  const voiceTurns = answered.filter((t) => t.answer.inputMode === 'voice');

  const face = pick(answered, 'facePresenceRatio');
  const wpm = pick(voiceTurns, 'wordsPerMinute');
  const durations = pick(answered, 'durationSec');

  const unmeasured = {};
  if (!answered.length) {
    unmeasured.content = '답변 기록 없음';
    unmeasured.time = '답변 기록 없음';
  }
  if (!voiceTurns.length) unmeasured.delivery = '음성 답변이 없음(텍스트 대체 모드 또는 마이크 미사용)';
  if (!face.length) {
    unmeasured.behavior =
      { unsupported: '얼굴 검출 기능을 불러오지 못한 환경', denied: '카메라 권한 거부 또는 카메라 없음' }[session.faceDetection] ??
      '카메라 미사용 또는 얼굴 검출 실패';
  }

  const measured = {
    questionCount: answered.length,
    perQuestion: answered.map((t) => ({ index: t.index, recommendedSec: t.recommendedSec, ...t.answer.metrics, inputMode: t.answer.inputMode })),
    averageDurationSec: round1(avg(durations)),
    averageWordsPerMinute: wpm.length ? Math.round(avg(wpm)) : '미측정',
    totalFillerCount: voiceTurns.length ? pick(voiceTurns, 'fillerCount').reduce((a, b) => a + b, 0) : '미측정',
    averageSilenceSec: round1(avg(pick(voiceTurns, 'silenceSec'))) ?? '미측정',
    averageVolumeDb: round1(avg(pick(voiceTurns, 'avgVolumeDb'))) ?? '미측정',
    averageFacePresenceRatio: face.length ? Math.round(avg(face) * 100) / 100 : '미측정',
    notMeasured: unmeasured,
    notes: 'STT는 추임새를 생략하는 경우가 있어 추임새 수는 실제보다 적을 수 있다.',
  };
  return { measured, unmeasured };
}
