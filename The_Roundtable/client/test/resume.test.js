import assert from 'node:assert/strict';
import test from 'node:test';
import { readResume } from '../src/lib/resume.js';

test('지원하지 않는 파일과 10MB 초과 문서는 읽기 전에 거부한다', async () => {
  await assert.rejects(readResume({ name: '자기소개서.doc' }), /docx/);
  await assert.rejects(readResume({ name: 'large.PDF', size: 10485761 }), /10MB/);
});

test('손상된 Word 문서는 사용자에게 설명할 수 있는 오류를 반환한다', async () => {
  await assert.rejects(readResume(new File(['bad data'], '자기소개서.DOCX')), /읽지 못했습니다/);
});
