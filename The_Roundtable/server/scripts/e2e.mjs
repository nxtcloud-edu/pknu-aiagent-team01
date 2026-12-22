// 실행 중인 서버에 대해 면접 전체 흐름(질문 → 답변 5회 → 평가)을 검증하는 스크립트.
// 사용: node scripts/e2e.mjs [baseUrl]
const base = process.argv[2] || 'http://127.0.0.1:3002/api';
if (!process.stdout.isTTY) throw new Error('승인 링크와 코드가 로그에 남지 않도록 대화형 터미널에서 실행하세요.');
let cookie = '';

async function call(method, path, body) {
  const t = Date.now();
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', cookie },
    redirect: 'error',
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
  const sec = ((Date.now() - t) / 1000).toFixed(1);
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} (${sec}s): ${JSON.stringify(data)}`);
  return { data, sec };
}

async function login() {
  let { data } = await call('POST', '/kiro/connect', { provider: 'builder' });
  let displayed = false;
  while (data.state !== 'connected') {
    if (data.state === 'failed' || data.state === 'offline') throw new Error(data.error || '인증 시간 만료');
    if (data.challenge && !displayed) {
      console.log('테스트용 계정으로 직접 승인하세요. 링크와 코드는 공유하지 마세요.');
      console.log(data.challenge.url, data.challenge.code);
      displayed = true;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
    data = (await call('GET', '/kiro/status')).data;
  }
}

try {
  await login();
  await interview();
} finally {
  if (cookie) await call('DELETE', '/kiro/session');
}

async function interview() {
  const answers = [
    '모델 개선 방법을 제안해 프로젝트 성능을 높였습니다.',
    '음 정확도가 한 5퍼센트 정도 올랐던 것 같습니다.',
    '팀원들과 협업하면서 갈등이 있었지만 잘 해결했습니다.',
    '어 주로 피처 엔지니어링을 담당했습니다.',
    '회사의 추천 서비스에 기여하고 싶습니다.',
  ];

  const { data: iv, sec } = await call('POST', '/interviews', {
    company: '네이버',
    role: '머신러닝 엔지니어',
    resume: '추천 모델 개선 프로젝트에서 모델 개선 방법을 제안해 성능을 높였습니다. PyTorch와 Spark를 사용했습니다.',
    difficulty: 'pressure',
    faceDetection: 'supported',
  });
  console.log(`Q1 (${sec}s) [${iv.question.type}/${iv.question.category}] ${iv.question.question}`);

  let q = iv.question;
  for (let i = 0; i < answers.length; i++) {
    const { data, sec } = await call('POST', `/interviews/${iv.id}/answers`, {
      index: q.index,
      transcript: answers[i],
      inputMode: i === 2 ? 'text' : 'voice',
      metrics: { durationSec: 20 + i * 10, speakingSec: 15 + i * 5, silenceSec: 5, avgVolumeDb: -28, facePresenceRatio: 0.9 },
    });
    if (data.critique) throw new Error('면접 중 분석 결과가 클라이언트에 노출됨');
    if (data.done) {
      console.log(`A${q.index} (${sec}s) → done`);
      break;
    }
    q = data.question;
    console.log(`Q${q.index} (${sec}s) [${q.type}/${q.category}] ${q.question}`);
  }

  const { data: rep, sec: rsec } = await call('POST', `/interviews/${iv.id}/report`);
  console.log(`REPORT (${rsec}s) overall=${rep.overallScore}`);
  for (const [k, a] of Object.entries(rep.areas)) console.log(`  ${k}: ${a.score ?? '미측정'} ${a.notMeasuredReason ?? ''} | ${a.comment ?? ''}`);
  console.log(`  comment: ${rep.overallComment}`);
  console.log(`  questions: ${rep.questions.length}, transcript: ${rep.transcript.length}, improvements: ${rep.improvements.length}`);
}
