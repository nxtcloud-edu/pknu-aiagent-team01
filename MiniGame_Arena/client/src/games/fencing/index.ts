import { FENCING as C } from '@arena/shared';
import type { ClientGameModule } from '../types';
import { FencingIcon } from './Fighter';
import { FencingView } from './FencingView';

export const fencingModule: ClientGameModule<'fencing'> = {
  id: 'fencing',
  meta: {
    title: '펜싱 대전',
    tagline: '고양이와 토끼의 한끝 승부! 상대의 검을 쳐내고 빈틈을 찌르세요.',
    tags: ['실시간', '1 vs 1', '5점 선승'],
    accent: '#ffd43b',
    iconMotion: 'animate-float',
    Icon: FencingIcon,
    controls: [
      { keys: ['←', '→'], label: '이동' },
      { keys: ['좌클릭'], label: '찌르기' },
      { keys: ['우클릭'], label: '패링' },
      { keys: ['앞으로 ×2'], label: '돌진 찌르기' },
      { keys: ['뒤로 ×2'], label: '백스텝' },
    ],
    rules: [
      '방향키, A·D 또는 화면 화살표를 상대 쪽으로 두 번 누르면 돌진 찌르기, 반대쪽으로 두 번 누르면 백스텝이에요.',
      '상대를 찌르거나 상대가 경기장 끝선을 넘으면 1점! 뒤로 두 번 눌러 피할 때 끝선을 조심하세요.',
      '공격에 맞춰 패링하면 0.5초간 상대가 경직돼요. 돌진을 빗맞히면 빈틈이 커요.',
      '찌르기 15, 패링과 백스텝 20, 돌진 35의 스태미나를 써요. 기술 사용 0.5초 후부터 자동 회복돼요.',
      `먼저 ${C.win}점을 내거나 ${C.seconds}초 후 앞선 선수가 승리해요. 동점이면 다음 한 점으로 결정해요.`,
      '동시 타격은 양쪽 1점씩, 결승점이나 연장전에서는 무효예요.',
    ],
  },
  View: FencingView,
  describeResult(result, outcome) {
    if (result.reason === 'forfeit') return '상대가 나가서 부전승!';
    const reason = result.reason === 'goldenpoint' ? '골든 포인트' : result.reason === 'timeout' ? '시간 종료' : '5점 선승';
    return `${reason} · ${result.score?.join(' : ')} · ${outcome === 'win' ? '멋진 한 수였어요!' : '다시 도전해 보세요!'}`;
  },
};
