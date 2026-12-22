import { useState } from 'react';

const MAX_RESUME = 5000;

export default function SetupPage({ initial, connected, onSubmit }) {
  const [form, setForm] = useState(
    initial ?? { company: '', role: '', resume: '', difficulty: 'normal' },
  );
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const valid = form.company.trim() && form.role.trim() && form.resume.trim();

  const submit = (e) => {
    e.preventDefault();
    if (valid) onSubmit({ ...form, company: form.company.trim(), role: form.role.trim(), resume: form.resume.trim() });
  };

  return (
    <main className="page narrow">
      <h1>면접 준비</h1>
      <p className="lead">
        지원 정보를 바탕으로 AI 면접관이 질문 5개(꼬리질문 포함)를 하나씩 음성으로 묻습니다. 웹캠 앞에서 실제 면접처럼 말로 답하세요.
      </p>

      <form className="card form" onSubmit={submit}>
        <div className="row">
          <label>
            지원 기업명
            <input value={form.company} onChange={set('company')} maxLength={100} placeholder="예: 네이버" required />
          </label>
          <label>
            지원 직무
            <input value={form.role} onChange={set('role')} maxLength={100} placeholder="예: 머신러닝 엔지니어" required />
          </label>
        </div>

        <label>
          자기소개서 또는 주요 경험
          <textarea
            value={form.resume}
            onChange={set('resume')}
            maxLength={MAX_RESUME}
            rows={9}
            placeholder="프로젝트, 담당 역할, 사용 기술, 성과(수치)를 적을수록 질문이 구체적으로 나옵니다."
            required
          />
          <span className="counter">
            {form.resume.length} / {MAX_RESUME}
          </span>
        </label>

        <fieldset className="difficulty">
          <legend>면접 난이도</legend>
          <label className={form.difficulty === 'normal' ? 'selected' : ''}>
            <input type="radio" name="difficulty" value="normal" checked={form.difficulty === 'normal'} onChange={set('difficulty')} />
            <strong>일반</strong>
            <span>정중하고 차분한 질문</span>
          </label>
          <label className={form.difficulty === 'pressure' ? 'selected' : ''}>
            <input type="radio" name="difficulty" value="pressure" checked={form.difficulty === 'pressure'} onChange={set('difficulty')} />
            <strong>압박</strong>
            <span>답변의 근거·수치·본인 기여를 파고드는 질문</span>
          </label>
        </fieldset>

        <div className="actions">
          <button className="btn primary" type="submit" disabled={!valid}>
            {connected ? '다음: 카메라·마이크 점검' : 'Kiro 로그인 후 계속'}
          </button>
        </div>
      </form>
    </main>
  );
}
