import assert from 'node:assert/strict';
import test from 'node:test';
import { FaceTracker } from '../src/lib/face.js';

class MockSpeechRecognition {
  start() { this.listening = true; }
  abort() { this.listening = false; }
  hear(transcript) { this.onresult?.({ results: [[{ transcript }]] }); }
}

// SpeechRecognition 지원 여부는 모듈 로딩 시 결정된다.
globalThis.window = { SpeechRecognition: MockSpeechRecognition };
const { Recognizer, testRecognition } = await import('../src/lib/speech.js');
delete globalThis.window;

test('음소거 중에는 늦게 도착한 결과를 무시하고 다시 켜면 기존 답변에 이어 쓴다', () => {
  const recognizer = new Recognizer();
  recognizer.start();
  const previous = recognizer.rec;
  previous.hear('첫 부분');
  recognizer.pause();
  assert.equal(previous.listening, false);
  recognizer.start();
  previous.hear('늦은 결과');
  recognizer.rec.hear('마지막 부분');
  recognizer.pause();
  assert.equal(recognizer.text, '첫 부분 마지막 부분');
});

test('장치 점검 중 음소거하면 음성 인식 테스트를 즉시 중단한다', async (t) => {
  const abort = t.mock.method(MockSpeechRecognition.prototype, 'abort');
  const controller = new AbortController();
  const result = testRecognition(5000, controller.signal);
  controller.abort();
  assert.equal(abort.mock.callCount(), 1);
  assert.equal((await result).ok, false);
});

test('카메라를 끄거나 연결이 끊긴 구간을 얼굴 미검출로 집계하지 않는다', (t) => {
  const track = { enabled: true, readyState: 'live', muted: false };
  const video = { readyState: 2, videoWidth: 640, srcObject: { getVideoTracks: () => [track] } };
  let frame;
  t.mock.method(globalThis, 'setInterval', (fn) => { frame = fn; });
  let detections = [{}];
  const tracker = new FaceTracker({ detectForVideo: () => ({ detections }) }, video);
  tracker.start();
  frame();
  detections = [];
  track.enabled = false;
  frame();
  track.enabled = true;
  track.muted = true;
  frame();
  track.muted = false;
  frame();
  track.readyState = 'ended';
  frame();
  assert.equal(tracker.ratio(), 0.5);
});
