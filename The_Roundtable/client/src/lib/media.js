// 카메라·마이크 스트림 획득과 음량·발화 측정 (Web Audio API, 브라우저 안에서만 처리)

function describe(err) {
  switch (err?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return '권한이 거부되었습니다';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return '장치를 찾을 수 없습니다';
    case 'NotReadableError':
      return '다른 프로그램이 장치를 사용 중입니다';
    default:
      return err?.message || '알 수 없는 오류';
  }
}

export async function acquireMedia() {
  const result = { stream: null, cameraOk: false, micOk: false, cameraError: null, micError: null };
  if (!navigator.mediaDevices?.getUserMedia) {
    result.cameraError = result.micError = '이 브라우저 또는 접속 주소(HTTP)에서는 장치를 사용할 수 없습니다';
    return result;
  }
  const video = { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' };
  const audio = { echoCancellation: true, noiseSuppression: true };
  try {
    result.stream = await navigator.mediaDevices.getUserMedia({ video, audio });
    result.cameraOk = result.micOk = true;
    return result;
  } catch {
    // 둘 중 하나만 거부됐을 수 있으므로 따로 요청한다.
  }
  const tracks = [];
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video });
    tracks.push(...s.getTracks());
    result.cameraOk = true;
  } catch (err) {
    result.cameraError = describe(err);
  }
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio });
    tracks.push(...s.getTracks());
    result.micOk = true;
  } catch (err) {
    result.micError = describe(err);
  }
  result.stream = tracks.length ? new MediaStream(tracks) : null;
  return result;
}

export function stopStream(stream) {
  stream?.getTracks().forEach((t) => t.stop());
}

export class AudioMeter {
  constructor(stream) {
    const track = stream?.getAudioTracks()[0];
    if (!track) throw new Error('오디오 트랙 없음');
    this.ctx = new AudioContext();
    this.source = this.ctx.createMediaStreamSource(new MediaStream([track]));
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.buf = new Float32Array(this.analyser.fftSize);
    this.source.connect(this.analyser);
  }

  resume() {
    return this.ctx.state === 'suspended' ? this.ctx.resume() : Promise.resolve();
  }

  /** 현재 입력 음량(dBFS). 무음에 가까울수록 -100에 가깝다. */
  levelDb() {
    this.analyser.getFloatTimeDomainData(this.buf);
    let sum = 0;
    for (let i = 0; i < this.buf.length; i++) sum += this.buf[i] * this.buf[i];
    const rms = Math.sqrt(sum / this.buf.length);
    return Math.max(-100, 20 * Math.log10(rms || 1e-10));
  }

  close() {
    this.source.disconnect();
    this.ctx.close().catch(() => {});
  }
}

// 이 음량 이상이면 발화 중으로 본다. 일반적인 실내 소음(-60dB 전후)과 대화 음성(-35~-20dB) 사이 값.
export const SPEECH_THRESHOLD_DB = -48;

/** 녹음 중 발화·침묵 시간과 발화 구간 평균 음량을 누적한다. */
export class SpeechActivity {
  constructor(meter) {
    this.meter = meter;
    this.reset();
  }

  reset() {
    this.speakMs = 0;
    this.silenceMs = 0;
    this.dbSum = 0;
    this.dbCount = 0;
    this.pause();
  }

  start() {
    if (!this.meter || this.timer) return;
    let last = performance.now();
    this.timer = setInterval(() => {
      const now = performance.now();
      const dt = now - last;
      last = now;
      const db = this.meter.levelDb();
      if (db > SPEECH_THRESHOLD_DB) {
        this.speakMs += dt;
        this.dbSum += db;
        this.dbCount += 1;
      } else {
        this.silenceMs += dt;
      }
    }, 100);
  }

  pause() {
    clearInterval(this.timer);
    this.timer = null;
  }

  result() {
    if (!this.meter) return { speakingSec: null, silenceSec: null, avgVolumeDb: null };
    return {
      speakingSec: this.speakMs / 1000,
      silenceSec: this.silenceMs / 1000,
      avgVolumeDb: this.dbCount ? this.dbSum / this.dbCount : null,
    };
  }
}
