// CLI 원문에는 인증 정보, 로컬 경로, 면접 내용이 들어갈 수 있다.
// 외부 응답과 운영 로그에는 정해진 코드와 문구만 사용한다.
const messages = {
  KIRO_NOT_FOUND: '서버가 Kiro CLI를 찾지 못했습니다. 운영자에게 설치 경로 확인을 요청하세요.',
  KIRO_PERMISSION: '서버가 Kiro CLI를 실행할 권한이 없습니다.',
  KIRO_LOGIN_REQUIRED: '로그인이 만료됐습니다. 본인 Kiro 계정으로 다시 로그인하세요.',
  KIRO_LOGIN_EXPIRED: '로그인 시간이 만료됐습니다. 새로 로그인을 시작하세요.',
  KIRO_LOGIN_FAILED: 'Kiro 로그인을 완료하지 못했습니다. 계정과 인증 페이지를 확인한 뒤 다시 시도하세요.',
  KIRO_PROFILE_ERROR: '독립된 Kiro 프로필을 준비하지 못해 로그인을 중단했습니다.',
  KIRO_INCOMPATIBLE: '서버의 Kiro CLI 또는 운영체제가 필요한 ACP 옵션을 지원하지 않습니다.',
  KIRO_NETWORK: '서버에서 Kiro 서비스에 접속하지 못했습니다. 잠시 후 다시 연결하세요.',
  KIRO_TIMEOUT: 'Kiro 연결 시간이 초과되었습니다. 잠시 후 다시 연결하세요.',
  KIRO_UNAVAILABLE: 'Kiro를 시작하지 못했습니다. 운영자에게 서버 로그 확인을 요청하세요.',
};

export function classifyKiroError(message) {
  if (/authentication required|not (?:logged|signed) in|login required|please (?:log|sign) in|kiro-cli login|(?:expired|invalid) (?:access )?token/i.test(message)) return 'KIRO_LOGIN_REQUIRED';
  if (/unexpected argument|unknown (?:option|argument|command)|unrecognized subcommand|glibc_|v3 is currently not supported/i.test(message)) return 'KIRO_INCOMPATIBLE';
  if (/permission denied|access is denied/i.test(message)) return 'KIRO_PERMISSION';
  if (/timed out|timeout/i.test(message)) return 'KIRO_TIMEOUT';
  if (/connection refused|network is unreachable|dns error|error sending request|certificate verify failed/i.test(message)) return 'KIRO_NETWORK';
  return null;
}

export function connectionFailure(err) {
  let code = err.code;
  if (code === 'ENOENT') code = 'KIRO_NOT_FOUND';
  if (code === 'EACCES' || code === 'EPERM') code = 'KIRO_PERMISSION';
  if (code === 'TIMEOUT') code = 'KIRO_TIMEOUT';
  if (!Object.hasOwn(messages, code)) code = 'KIRO_UNAVAILABLE';
  return { code, error: messages[code] };
}
