import type { UserProgress } from '../types/game';

export type SkinGrade = '일반' | '희귀' | '영웅' | '전설';
export type SkinUnlockStatus = 'OWNED' | 'BUYABLE' | 'LOCKED';

export interface SkinPassiveEffects {
  maxHpBonus?: number;           // 최대 내구도 가산
  speedBonusPct?: number;        // 기본/최대 이동 속도 비율 보정 (%)
  jumpPeakBonusPct?: number;     // 점프 피크 높이 비율 보정 (%)
  damageReductionPct?: number;   // 장애물/착지 피해 감면 비율 (%)
  healBonusPct?: number;         // 반창고 회복량 비율 보정 (%)
  bandageSpawnBonusPct?: number; // 반창고 출현율 비율 보정 (%)
  featherBonusPct?: number;      // 깃털 획득량 비율 보정 (%)
  expBonusPct?: number;          // 경험치 획득량 비율 보정 (%)
  reviveShield?: number;         // 치명상 방어 실드 횟수
}

export type SkinUnlockRule =
  | { kind: 'DEFAULT' }
  | { kind: 'BUYABLE'; priceFeathers: number }
  | { kind: 'GACHA'; grade: SkinGrade }
  | { kind: 'GAMES_PLAYED'; target: number }
  | { kind: 'TOTAL_DISTANCE'; target: number }
  | { kind: 'BEST_DISTANCE'; target: number }
  | { kind: 'TOTAL_JUMPS'; target: number }
  | { kind: 'TOTAL_BANDAGES'; target: number }
  | { kind: 'TOTAL_FEATHERS'; target: number }
  | { kind: 'BOSS_CLEARS'; target: number }
  | { kind: 'TIME_ATTACK_CLEARS'; target: number }
  | { kind: 'DAILY_CLAIMED'; target: number }
  | { kind: 'WEEKLY_ALL_CLEAR' }
  | { kind: 'MONTHLY_ALL_CLEAR' };

export interface SkinCatalogItem {
  id: string;
  name: string;
  engName: string;
  grade: SkinGrade;
  status: SkinUnlockStatus;
  priceFeathers?: number;
  statLine: string;
  description: string;
  unlockHint: string;
  effects: SkinPassiveEffects;
  unlockRule: SkinUnlockRule;
}

export const DEFAULT_OWNED_SKIN_IDS: string[] = ['little-egg'];

export const SKIN_CATALOG: SkinCatalogItem[] = [
  {
    id: 'little-egg',
    name: '꼬마 에그',
    engName: 'LITTLE EGG',
    grade: '일반',
    status: 'OWNED',
    statLine: '점프력 +1.5% · 속도 +1.0%',
    description: '머리 위 새싹이 포인트인 기본 계란. 가볍고 탄력 있는 움직임으로 안정적인 첫 주행에 적합합니다.',
    unlockHint: '기본 지급 스킨',
    effects: { jumpPeakBonusPct: 1.5, speedBonusPct: 1.0 },
    unlockRule: { kind: 'DEFAULT' },
  },
  {
    id: 'cracked-egg',
    name: '깨진 에그',
    engName: 'CRACKED EGG',
    grade: '일반',
    status: 'OWNED',
    statLine: '착지 충격 -4.0%',
    description: '살짝 금이 간 껍질 덕분에 오히려 충격 분산에 익숙해진 베테랑 계란입니다.',
    unlockHint: '누적 5회 플레이 달성',
    effects: { damageReductionPct: 4.0 },
    unlockRule: { kind: 'GAMES_PLAYED', target: 5 },
  },
  {
    id: 'roasted-egg',
    name: '구운 에그',
    engName: 'ROASTED EGG',
    grade: '희귀',
    status: 'OWNED',
    statLine: '속도 +2.5% · 내구도 +5',
    description: '따뜻한 화덕에서 노릇하게 구워져 단단한 껍질과 빠른 구르기 가속을 자랑합니다.',
    unlockHint: '일일 미션 3회 완료',
    effects: { speedBonusPct: 2.5, maxHpBonus: 5 },
    unlockRule: { kind: 'DAILY_CLAIMED', target: 3 },
  },
  {
    id: 'pirate-egg',
    name: '해적 에그',
    engName: 'PIRATE EGG',
    grade: '희귀',
    status: 'OWNED',
    statLine: '깃털 획득 +8%',
    description: '해적 모자와 안대를 쓴 모험가 계란. 길 위 보물과 황금 깃털을 유독 잘 찾아냅니다.',
    unlockHint: '행운의 둥지 부화기 획득',
    effects: { featherBonusPct: 8 },
    unlockRule: { kind: 'GACHA', grade: '희귀' },
  },
  {
    id: 'diver-egg',
    name: '다이버 에그',
    engName: 'DIVER EGG',
    grade: '희귀',
    status: 'BUYABLE',
    priceFeathers: 500,
    statLine: '점프 체공시간 +3.5%',
    description: '귀여운 상어 잠수복을 입은 계란. 넓은 절벽(GAP)을 건널 때 안정적으로 체공합니다.',
    unlockHint: '황금 깃털 500개로 즉시 해금',
    effects: { jumpPeakBonusPct: 3.5 },
    unlockRule: { kind: 'BUYABLE', priceFeathers: 500 },
  },
  {
    id: 'astro-egg',
    name: '우주인 에그',
    engName: 'ASTRO EGG',
    grade: '영웅',
    status: 'OWNED',
    statLine: '중력 저항 +5% · 점프력 +2.5%',
    description: '우주 헬멧을 쓴 저중력 탐험가 계란. 부드럽고 높은 포물선 점프가 강점입니다.',
    unlockHint: '도전 모드 500m 돌파',
    effects: { jumpPeakBonusPct: 4.5 },
    unlockRule: { kind: 'BEST_DISTANCE', target: 500 },
  },
  {
    id: 'chick-egg',
    name: '꼬꼬 에그',
    engName: 'CHICK EGG',
    grade: '영웅',
    status: 'OWNED',
    statLine: '반창고 회복량 +15%',
    description: '붉은 벼슬과 초록 턱받이를 두른 농장 마스코트 계란. 회복 효율이 높습니다.',
    unlockHint: '주간 미션 올클리어 보상',
    effects: { healBonusPct: 15 },
    unlockRule: { kind: 'WEEKLY_ALL_CLEAR' },
  },
  {
    id: 'golden-egg',
    name: '황금 에그',
    engName: 'GOLDEN EGG',
    grade: '전설',
    status: 'BUYABLE',
    priceFeathers: 1200,
    statLine: '깃털 획득 +15% · 내구도 +15',
    description: '눈부신 황금빛 껍질로 빛나는 전설의 계란. 높은 내구도와 보상 배율을 제공합니다.',
    unlockHint: '황금 깃털 1,200개로 해금',
    effects: { featherBonusPct: 15, maxHpBonus: 15 },
    unlockRule: { kind: 'BUYABLE', priceFeathers: 1200 },
  },
  {
    id: 'ninja-egg',
    name: '닌자 에그',
    engName: 'NINJA EGG',
    grade: '희귀',
    status: 'BUYABLE',
    priceFeathers: 650,
    statLine: '방향 전환 반응 +5%',
    description: '검은 두건을 두르고 민첩하게 코너를 돌파하는 그림자 계란입니다.',
    unlockHint: '황금 깃털 650개로 해금',
    effects: { speedBonusPct: 3.0, jumpPeakBonusPct: 2.0 },
    unlockRule: { kind: 'BUYABLE', priceFeathers: 650 },
  },
  {
    id: 'knight-egg',
    name: '기사 에그',
    engName: 'KNIGHT EGG',
    grade: '영웅',
    status: 'BUYABLE',
    priceFeathers: 800,
    statLine: '장애물 피해 -12%',
    description: '강철 투구로 무장한 용감한 계란. 돌멩이와 짚더미 충돌 피해를 크게 줄여줍니다.',
    unlockHint: '황금 깃털 800개로 해금',
    effects: { damageReductionPct: 12 },
    unlockRule: { kind: 'BUYABLE', priceFeathers: 800 },
  },
  {
    id: 'wizard-egg',
    name: '마법사 에그',
    engName: 'WIZARD EGG',
    grade: '영웅',
    status: 'BUYABLE',
    priceFeathers: 900,
    statLine: '경험치 획득 +12%',
    description: '별빛 고깔모자를 쓴 현명한 계란. 주행할수록 레벨업 속도가 빨라집니다.',
    unlockHint: '황금 깃털 900개로 해금',
    effects: { expBonusPct: 12 },
    unlockRule: { kind: 'BUYABLE', priceFeathers: 900 },
  },
  {
    id: 'chef-egg',
    name: '셰프 에그',
    engName: 'CHEF EGG',
    grade: '일반',
    status: 'OWNED',
    statLine: '반창고 출현율 +6%',
    description: '하얀 요리사 모자를 쓴 미식가 계란. 길 위 회복 아이템을 더 자주 만납니다.',
    unlockHint: '누적 반창고 10개 수집',
    effects: { bandageSpawnBonusPct: 6 },
    unlockRule: { kind: 'TOTAL_BANDAGES', target: 10 },
  },
  {
    id: 'berry-egg',
    name: '딸기 에그',
    engName: 'BERRY EGG',
    grade: '일반',
    status: 'BUYABLE',
    priceFeathers: 350,
    statLine: '속도 +1.5%',
    description: '달콤한 딸기 무늬와 초록 꼭지가 사랑스러운 농장 과일 테마 계란입니다.',
    unlockHint: '황금 깃털 350개로 해금',
    effects: { speedBonusPct: 1.5 },
    unlockRule: { kind: 'BUYABLE', priceFeathers: 350 },
  },
  {
    id: 'melon-egg',
    name: '수박 에그',
    engName: 'MELON EGG',
    grade: '희귀',
    status: 'BUYABLE',
    priceFeathers: 450,
    statLine: '내구도 +10',
    description: '시원한 여름 수박 줄무늬 껍질로 단단한 방어력을 자랑하는 계란입니다.',
    unlockHint: '황금 깃털 450개로 해금',
    effects: { maxHpBonus: 10 },
    unlockRule: { kind: 'BUYABLE', priceFeathers: 450 },
  },
  {
    id: 'cloud-egg',
    name: '구름 에그',
    engName: 'CLOUD EGG',
    grade: '영웅',
    status: 'LOCKED',
    statLine: '점프력 +4.0%',
    description: '폭신폭신한 솜구름을 두르고 하늘을 가르는 듯한 가벼운 계란입니다.',
    unlockHint: '누적 점프 300회 미션 달성 시 해금',
    effects: { jumpPeakBonusPct: 4.0 },
    unlockRule: { kind: 'TOTAL_JUMPS', target: 300 },
  },
  {
    id: 'king-egg',
    name: '왕관 에그',
    engName: 'KING EGG',
    grade: '전설',
    status: 'LOCKED',
    statLine: '전 능력치 +4.0%',
    description: '황금 왕관을 쓴 헛간의 지배자 계란. 모든 기본 능력치가 균형 있게 상승합니다.',
    unlockHint: '무한의 내리막길 1,000m 돌파 시 해금',
    effects: {
      maxHpBonus: 8,
      speedBonusPct: 4.0,
      jumpPeakBonusPct: 4.0,
      damageReductionPct: 4.0,
      healBonusPct: 4.0,
      bandageSpawnBonusPct: 4.0,
      featherBonusPct: 4.0,
      expBonusPct: 4.0,
    },
    unlockRule: { kind: 'BEST_DISTANCE', target: 1000 },
  },
  {
    id: 'slime-egg',
    name: '슬라임 에그',
    engName: 'SLIME EGG',
    grade: '희귀',
    status: 'LOCKED',
    statLine: '착지 충격 -8%',
    description: '말랑말랑한 젤리 코팅으로 높은 낙하 충격도 가볍게 흡수하는 계란입니다.',
    unlockHint: '행운의 둥지 부화기 희귀 보상',
    effects: { damageReductionPct: 8 },
    unlockRule: { kind: 'GACHA', grade: '희귀' },
  },
  {
    id: 'ghost-egg',
    name: '유령 에그',
    engName: 'GHOST EGG',
    grade: '영웅',
    status: 'LOCKED',
    statLine: '덩쿨 감속 저항 +30%',
    description: '살짝 반투명하게 떠다니는 장난꾸러기 유령 계란입니다.',
    unlockHint: '보스 계란의 습격 3회 격파',
    effects: { speedBonusPct: 2.0, damageReductionPct: 6 },
    unlockRule: { kind: 'BOSS_CLEARS', target: 3 },
  },
  {
    id: 'robot-egg',
    name: '로봇 에그',
    engName: 'ROBOT EGG',
    grade: '영웅',
    status: 'LOCKED',
    statLine: '내구도 +12 · 속도 +2%',
    description: '정밀한 톱니바퀴와 합금 껍질로 제작된 미래형 메카 계란입니다.',
    unlockHint: '월간 미션 올클리어 보상',
    effects: { maxHpBonus: 12, speedBonusPct: 2.0 },
    unlockRule: { kind: 'MONTHLY_ALL_CLEAR' },
  },
  {
    id: 'honey-egg',
    name: '꿀벌 에그',
    engName: 'HONEY EGG',
    grade: '희귀',
    status: 'LOCKED',
    statLine: '깃털 획득 +10%',
    description: '노란 줄무늬와 작은 날개로 윙윙거리며 굴러가는 부지런한 계란입니다.',
    unlockHint: '누적 깃털 5,000개 획득',
    effects: { featherBonusPct: 10 },
    unlockRule: { kind: 'TOTAL_FEATHERS', target: 5000 },
  },
  {
    id: 'frost-egg',
    name: '서리 에그',
    engName: 'FROST EGG',
    grade: '영웅',
    status: 'LOCKED',
    statLine: '최고 속도 +4.5%',
    description: '차가운 얼음 결정이 맺힌 매끄러운 계란. 경사로에서 매섭게 가속합니다.',
    unlockHint: '타임어택 챌린지 클리어',
    effects: { speedBonusPct: 4.5 },
    unlockRule: { kind: 'TIME_ATTACK_CLEARS', target: 1 },
  },
  {
    id: 'lava-egg',
    name: '용암 에그',
    engName: 'LAVA EGG',
    grade: '전설',
    status: 'LOCKED',
    statLine: '속도 +4% · 장애물 피해 -15%',
    description: '화산암 껍질 사이로 뜨거운 마그마가 빛나는 강력한 전설 계란입니다.',
    unlockHint: '보스 계란의 습격 10회 격파',
    effects: { speedBonusPct: 4.0, damageReductionPct: 15 },
    unlockRule: { kind: 'BOSS_CLEARS', target: 10 },
  },
  {
    id: 'star-egg',
    name: '별빛 에그',
    engName: 'STAR EGG',
    grade: '전설',
    status: 'LOCKED',
    statLine: '점프력 +5% · 경험치 +15%',
    description: '밤하늘 은하수를 품은 신비로운 계란. 점프마다 별가루 궤적을 남깁니다.',
    unlockHint: '행운의 둥지 부화기 전설 보상',
    effects: { jumpPeakBonusPct: 5.0, expBonusPct: 15 },
    unlockRule: { kind: 'GACHA', grade: '전설' },
  },
  {
    id: 'phoenix-egg',
    name: '불사조 에그',
    engName: 'PHOENIX EGG',
    grade: '전설',
    status: 'LOCKED',
    statLine: '내구도 +20 · 부활 실드 1회',
    description: '불꽃 깃털의 축복을 받은 궁극의 계란. 위기 순간 한 번 껍질을 보호합니다.',
    unlockHint: '누적 거리 10,000m 달성 시 해금',
    effects: { maxHpBonus: 20, reviveShield: 1 },
    unlockRule: { kind: 'TOTAL_DISTANCE', target: 10000 },
  },
];

export function getSkinById(id: string): SkinCatalogItem {
  return SKIN_CATALOG.find((s) => s.id === id) ?? SKIN_CATALOG[0];
}

export function getSkinEffects(id: string): Required<SkinPassiveEffects> {
  const skin = getSkinById(id);
  const e = skin.effects;
  return {
    maxHpBonus: e.maxHpBonus ?? 0,
    speedBonusPct: e.speedBonusPct ?? 0,
    jumpPeakBonusPct: e.jumpPeakBonusPct ?? 0,
    damageReductionPct: e.damageReductionPct ?? 0,
    healBonusPct: e.healBonusPct ?? 0,
    bandageSpawnBonusPct: e.bandageSpawnBonusPct ?? 0,
    featherBonusPct: e.featherBonusPct ?? 0,
    expBonusPct: e.expBonusPct ?? 0,
    reviveShield: e.reviveShield ?? 0,
  };
}

export interface SkinUnlockEvaluation {
  status: SkinUnlockStatus;
  current: number;
  target: number;
  ratio: number;
  isReadyToUnlock: boolean;
  label: string;
}

export function evaluateSkinUnlockProgress(
  skin: SkinCatalogItem,
  progress: UserProgress
): SkinUnlockEvaluation {
  if (progress.ownedSkinIds.includes(skin.id)) {
    return {
      status: 'OWNED',
      current: 1,
      target: 1,
      ratio: 1,
      isReadyToUnlock: false,
      label: '보유 중',
    };
  }

  const rule = skin.unlockRule;
  if (rule.kind === 'DEFAULT') {
    return {
      status: 'OWNED',
      current: 1,
      target: 1,
      ratio: 1,
      isReadyToUnlock: true,
      label: '기본 지급',
    };
  }

  if (rule.kind === 'BUYABLE') {
    const canAfford = progress.feathers >= rule.priceFeathers;
    return {
      status: 'BUYABLE',
      current: Math.min(progress.feathers, rule.priceFeathers),
      target: rule.priceFeathers,
      ratio: Math.min(1, progress.feathers / Math.max(1, rule.priceFeathers)),
      isReadyToUnlock: canAfford,
      label: `깃털 ${rule.priceFeathers.toLocaleString()}개`,
    };
  }

  if (rule.kind === 'GACHA') {
    return {
      status: 'LOCKED',
      current: progress.totalGachaPulls,
      target: 1,
      ratio: 0,
      isReadyToUnlock: false,
      label: `부화기 (${rule.grade})`,
    };
  }

  let current = 0;
  let target = 1;
  let label = skin.unlockHint;

  switch (rule.kind) {
    case 'GAMES_PLAYED':
      current = progress.totalGamesPlayed;
      target = rule.target;
      label = `플레이 ${Math.min(current, target)}/${target}`;
      break;
    case 'TOTAL_DISTANCE':
      current = progress.totalDistanceMeters;
      target = rule.target;
      label = `누적 ${Math.min(current, target).toLocaleString()}/${target.toLocaleString()}m`;
      break;
    case 'BEST_DISTANCE':
      current = progress.bestDistanceMeters;
      target = rule.target;
      label = `최고 ${Math.min(current, target).toLocaleString()}/${target.toLocaleString()}m`;
      break;
    case 'TOTAL_JUMPS':
      current = progress.totalJumps;
      target = rule.target;
      label = `점프 ${Math.min(current, target)}/${target}`;
      break;
    case 'TOTAL_BANDAGES':
      current = progress.totalBandages;
      target = rule.target;
      label = `반창고 ${Math.min(current, target)}/${target}`;
      break;
    case 'TOTAL_FEATHERS':
      current = progress.totalFeathersEarned;
      target = rule.target;
      label = `누적 깃털 ${Math.min(current, target).toLocaleString()}/${target.toLocaleString()}`;
      break;
    case 'BOSS_CLEARS':
      current = progress.bossClears;
      target = rule.target;
      label = `보스 ${Math.min(current, target)}/${target}회`;
      break;
    case 'TIME_ATTACK_CLEARS':
      current = progress.timeAttackClears;
      target = rule.target;
      label = `타임어택 ${Math.min(current, target)}/${target}회`;
      break;
    case 'DAILY_CLAIMED':
      current = progress.missions.daily.claimedIds.length;
      target = rule.target;
      label = `일일 미션 ${Math.min(current, target)}/${target}`;
      break;
    case 'WEEKLY_ALL_CLEAR':
      current = progress.missions.weekly.claimedIds.length;
      target = 3;
      label = `주간 미션 ${Math.min(current, target)}/3`;
      break;
    case 'MONTHLY_ALL_CLEAR':
      current = progress.missions.monthly.claimedIds.length;
      target = 3;
      label = `월간 미션 ${Math.min(current, target)}/3`;
      break;
  }

  const ratio = Math.min(1, current / Math.max(1, target));
  return {
    status: 'LOCKED',
    current,
    target,
    ratio,
    isReadyToUnlock: current >= target,
    label,
  };
}
