// MediaPipe Face Detector로 화면 내 얼굴 유무만 측정한다 (본인 식별 아님).
// 영상 프레임은 브라우저 안에서만 처리하며 외부로 전송하지 않는다. wasm과 모델 파일만 내려받는다.
import { FaceDetector, FilesetResolver } from '@mediapipe/tasks-vision';

const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';

let loading = null;

export function loadFaceDetector() {
  if (!loading) {
    loading = (async () => {
      const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
      const create = (delegate) =>
        FaceDetector.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate },
          runningMode: 'VIDEO',
          minDetectionConfidence: 0.5,
        });
      try {
        return await create('GPU');
      } catch {
        return await create('CPU');
      }
    })().catch((err) => {
      loading = null;
      throw err;
    });
  }
  return loading;
}

/** 일정 간격으로 프레임을 검사해 얼굴이 보인 비율을 계산한다. */
export class FaceTracker {
  constructor(detector, video, onChange) {
    this.detector = detector;
    this.video = video;
    this.onChange = onChange;
    this.missedFrames = 0;
    this.reset();
  }

  reset() {
    this.frames = 0;
    this.withFace = 0;
    this.pause();
  }

  #check() {
    const v = this.video;
    if (!v || v.readyState < 2 || !v.videoWidth) return;
    const track = v.srcObject?.getVideoTracks()[0];
    if (!track?.enabled || track.muted || track.readyState !== 'live') return;
    try {
      const ts = Math.max(performance.now(), (this.lastTs ?? 0) + 1);
      this.lastTs = ts;
      const present = this.detector.detectForVideo(v, ts).detections.length > 0;
      return present;
    } catch {
      return undefined;
    }
  }

  /** 측정 없이 현재 얼굴 유무만 알려준다 (장치 점검·면접 중 표시용). */
  watch() {
    this.#loop(false);
  }

  start() {
    this.#loop(true);
  }

  #loop(counting) {
    this.pause();
    this.timer = setInterval(() => {
      const present = this.#check();
      // 순간적인 미검출에는 반응하지 않는다. 영상이 끊기면 판정을 해제한다.
      this.missedFrames = present === false ? this.missedFrames + 1 : 0;
      if (counting && present !== undefined) {
        this.frames += 1;
        if (present) this.withFace += 1;
      }
      this.onChange?.(present ?? null, this.missedFrames >= 4);
    }, 250);
  }

  pause() {
    clearInterval(this.timer);
    this.timer = null;
  }

  ratio() {
    return this.frames ? this.withFace / this.frames : null;
  }
}
