import { useRef, useState } from 'react';
import { readResume } from '../lib/resume.js';

const MAX_RESUME = 5000;

export default function SetupPage({ initial, connected, onSubmit }) {
  const [form, setForm] = useState(
    initial ?? { company: '', role: '', resume: '', difficulty: 'normal' },
  );
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const picker = useRef(null);
  const [reading, setReading] = useState(false);
  const [filename, setFilename] = useState('');
  const [fileError, setFileError] = useState('');
  const overLimit = form.resume.length > MAX_RESUME;
  const valid = !reading && !overLimit && form.company.trim() && form.role.trim() && form.resume.trim();

  async function importResume(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setReading(true);
    setFileError('');
    try {
      const resume = await readResume(file);
      if (form.resume.trim() && !window.confirm('입력한 자기소개서를 파일 내용으로 바꿀까요?')) return;
      setForm(current => ({ ...current, resume }));
      setFilename(file.name);
    } catch (err) {
      setFileError(err.message);
    } finally {
      setReading(false);
    }
  }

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

        <div className="resume-field">
          <div className="resume-heading">
            <label htmlFor="resume">자기소개서 또는 주요 경험</label>
            <input ref={picker} type="file" hidden accept=".pdf,.docx" onChange={importResume} />
            <button className="btn ghost sm" type="button" disabled={reading} onClick={() => picker.current.click()}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5" />
              </svg>
              {reading ? '읽는 중…' : '파일 불러오기'}
            </button>
          </div>
          <span className="small muted">PDF · Word(.docx) 최대 10MB · 파일은 이 브라우저에서만 읽습니다.</span>
          {fileError && <span role="alert" className="small error-text">{fileError}</span>}
          {filename && <span role="status" className="small ok-text">{filename}에서 가져온 내용을 확인하고 수정해 주세요.</span>}
          <textarea
            id="resume"
            readOnly={reading}
            aria-invalid={overLimit}
            aria-describedby="resume-count"
            value={form.resume}
            onChange={e => {
              set('resume')(e);
              setFileError('');
              if (!e.target.value) setFilename('');
            }}
            rows={9}
            placeholder="프로젝트, 담당 역할, 사용 기술, 성과(수치)를 적을수록 질문이 구체적으로 나옵니다."
            required
          />
          <span id="resume-count" className={overLimit ? 'small error-text' : 'small muted'}>
            {overLimit && `${form.resume.length - MAX_RESUME}자를 줄여 주세요. `}
            {form.resume.length} / {MAX_RESUME}
          </span>
        </div>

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
