import { useEffect, useState } from 'react';
import { api } from '../api.js';

const AREAS = [
  ['content', '답변 내용', '직무 적합성 · 논리성 · 구체성 · 일관성'],
  ['delivery', '음성 전달', '말하기 속도 · 발화/침묵 · 음량 · 추임새'],
  ['behavior', '화면 내 행동', '얼굴 화면 내 유지'],
  ['time', '시간 관리', '문항별·평균 답변 시간 · 분량'],
];

// StrictMode의 이중 실행이나 재마운트에도 평가 요청은 면접당 한 번만 보낸다.
const reportRequests = new Map();
function loadReport(id, faceStatus) {
  if (!reportRequests.has(id)) {
    const p = api.report(id, { faceDetection: faceStatus }).catch((err) => {
      reportRequests.delete(id);
      throw err;
    });
    reportRequests.set(id, p);
  }
  return reportRequests.get(id);
}

const show = (v, unit = '') => (v === null || v === undefined || v === '미측정' ? '미측정' : `${v}${unit}`);
const pct = (v) => (typeof v === 'number' ? `${Math.round(v * 100)}%` : '미측정');

function ScoreBar({ score }) {
  return (
    <div className="score-bar">
      <div style={{ width: `${score}%` }} />
    </div>
  );
}

export default function ReportPage({ interviewId, faceStatus, onRestart }) {
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setState({ status: 'loading' });
    loadReport(interviewId, faceStatus)
      .then((report) => alive && setState({ status: 'ready', report }))
      .catch((err) => alive && setState({ status: 'error', error: err.message }));
    return () => {
      alive = false;
    };
  }, [interviewId, faceStatus, attempt]);

  if (state.status === 'loading') {
    return (
      <main className="page narrow center">
        <div className="card loading-card">
          <span className="spinner big" />
          <h2>종합 평가를 작성하고 있습니다</h2>
          <p className="muted">전체 질문·답변과 측정 지표를 바탕으로 AI 평가관이 피드백을 만드는 중입니다. 보통 20초 안팎 걸립니다.</p>
        </div>
      </main>
    );
  }

  if (state.status === 'error') {
    return (
      <main className="page narrow center">
        <div className="card loading-card">
          <h2>평가를 불러오지 못했습니다</h2>
          <p className="error-text">{state.error}</p>
          <div className="inline-actions">
            <button className="btn primary" type="button" onClick={() => setAttempt((a) => a + 1)}>다시 시도</button>
            <button className="btn ghost" type="button" onClick={onRestart}>처음으로</button>
          </div>
        </div>
      </main>
    );
  }

  const r = state.report;
  const m = r.measured;
  const feedbackOf = (index) => r.questions.find((q) => q.index === index);

  return (
    <main className="page report">
      <section className="card report-hero">
        <div>
          <p className="eyebrow">
            {r.profile.company} · {r.profile.role} · {r.profile.difficulty === 'pressure' ? '압박 면접' : '일반 면접'}
          </p>
          <h1>종합 평가 보고서</h1>
          <p>{r.overallComment}</p>
          <p className="disclaimer">{r.disclaimer} 미측정 영역은 종합 점수에서 제외했습니다.</p>
        </div>
        <div className="overall">
          <span className="overall-score">{r.overallScore ?? '–'}</span>
          <span className="muted">/ 100</span>
        </div>
      </section>

      <section className="area-grid">
        {AREAS.map(([key, label, sub]) => {
          const a = r.areas[key];
          return (
            <article key={key} className={`card area ${a.score === null ? 'unmeasured' : ''}`}>
              <header>
                <h3>{label}</h3>
                <span className="area-score">{a.score ?? '미측정'}</span>
              </header>
              <small className="muted">{sub}</small>
              {a.score !== null && <ScoreBar score={a.score} />}
              {a.notMeasuredReason && <p className="reason">사유: {a.notMeasuredReason}</p>}
              {a.comment && <p>{a.comment}</p>}
            </article>
          );
        })}
      </section>

      <section className="card">
        <h2>관찰 지표</h2>
        <div className="metric-grid">
          <div><span>평균 답변 시간</span><strong>{show(m.averageDurationSec, '초')}</strong></div>
          <div><span>평균 말하기 속도</span><strong>{show(m.averageWordsPerMinute, ' 어절/분')}</strong></div>
          <div><span>추임새 (총)</span><strong>{show(m.totalFillerCount, '회')}</strong></div>
          <div><span>평균 침묵 시간</span><strong>{show(m.averageSilenceSec, '초')}</strong></div>
          <div><span>발화 평균 음량</span><strong>{show(m.averageVolumeDb, ' dB')}</strong></div>
          <div><span>얼굴 화면 내 유지</span><strong>{pct(m.averageFacePresenceRatio)}</strong></div>
        </div>
        <p className="muted small">
          음량은 마이크 입력 기준 상대값(dBFS)입니다. 음성 인식이 추임새를 생략할 수 있어 추임새 수는 실제보다 적을 수 있습니다. 얼굴·음성 지표로 감정이나 성격을 판단하지 않습니다.
        </p>
      </section>

      <section className="card">
        <h2>문항별 기록</h2>
        <ol className="qa-list">
          {r.transcript.map((t) => {
            const f = feedbackOf(t.index);
            const mt = t.metrics;
            return (
              <li key={t.index} className={f?.weak ? 'weak' : ''}>
                <header>
                  <span className="q-num">Q{t.index}</span>
                  <span className="tag">{t.type === 'followup' ? '꼬리질문' : t.category}</span>
                  {f?.weak && <span className="tag warn">보완 필요</span>}
                  {t.inputMode === 'text' && <span className="tag muted">텍스트 답변</span>}
                </header>
                <p className="q">{t.question}</p>
                <p className="a">{t.answer || '(답변 없음)'}</p>
                <p className="q-metrics">
                  답변 {show(mt.durationSec, '초')} / 권장 {t.recommendedSec}초 · {mt.charCount}자 {mt.wordCount}어절 · 속도 {show(mt.wordsPerMinute, ' 어절/분')} · 얼굴 유지 {pct(mt.facePresenceRatio)}
                </p>
                {t.critique?.summary && <p className="critique">분석: {t.critique.summary}</p>}
                {f?.feedback && <p className="feedback">{f.feedback}</p>}
                {f?.improvedExample && (
                  <div className="example">
                    <strong>개선 예시</strong>
                    <p>{f.improvedExample}</p>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </section>

      {r.improvements.length > 0 && (
        <section className="card">
          <h2>개선 방향</h2>
          <ul className="improvements">
            {r.improvements.map((s, i) => <li key={i}>{s}</li>)}
          </ul>
        </section>
      )}

      <div className="footer-actions">
        <span />
        <button className="btn primary" type="button" onClick={onRestart}>새 면접 시작</button>
      </div>
    </main>
  );
}
