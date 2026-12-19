import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  Coins,
  RotateCcw,
  Shield,
  Sparkles,
  User,
  Vibrate,
  Volume2,
  VolumeX,
  Wheat,
  X,
} from 'lucide-react';
import {
  getSkinById,
  SKIN_CATALOG,
  type SkinGrade,
} from '../../data/skinCatalog';
import type { GachaPullEntry, ShopPackId, UserProgress } from '../../types/game';
import {
  GACHA_DUPLICATE_REFUND,
  GACHA_PITY_THRESHOLD,
  GACHA_RATES,
  getExpRequiredForLevel,
  getNextStaminaRegenMs,
  SHOP_PACKS,
} from '../../utils/storage';

const APP_VERSION = 'v3.9.0';

function useEscapeClose(onClose: () => void) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);
}

function formatCountdownMs(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const ss = String(totalSec % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function getGradeBadgeClass(grade: SkinGrade): string {
  switch (grade) {
    case '전설':
      return 'border-amber-600 bg-amber-100 text-amber-900';
    case '영웅':
      return 'border-violet-600 bg-violet-50 text-violet-800';
    case '희귀':
      return 'border-blue-600 bg-blue-50 text-blue-800';
    default:
      return 'border-slate-500 bg-slate-100 text-slate-700';
  }
}

interface ModalShellProps {
  title: string;
  ariaLabel: string;
  icon: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}

const ModalShell: React.FC<ModalShellProps> = ({
  title,
  ariaLabel,
  icon,
  onClose,
  children,
}) => {
  useEscapeClose(onClose);
  return (
    <div
      className="fixed inset-0 z-[120] bg-slate-900/55 backdrop-blur-[1.5px] flex items-center justify-center p-4 select-none"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[360px] max-h-[88vh] bg-white border-2 border-slate-900 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
      >
        <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-slate-800 shrink-0">{icon}</span>
            <h3 className="text-sm font-black text-slate-900 truncate">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`${title} 닫기`}
            className="w-7 h-7 rounded-lg border border-slate-300 bg-white text-slate-700 flex items-center justify-center hover:bg-slate-100 shrink-0"
          >
            <X size={15} />
          </button>
        </div>
        <div className="p-3.5 overflow-y-auto flex flex-col gap-3">{children}</div>
      </div>
    </div>
  );
};

/* 1. ProfileModal */
export interface ProfileModalProps {
  progress: UserProgress;
  onSaveNickname: (nickname: string) => void;
  onClose: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  progress,
  onSaveNickname,
  onClose,
}) => {
  const [nicknameInput, setNicknameInput] = useState(progress.nickname);
  const expReq = getExpRequiredForLevel(progress.level);
  const expRatio = Math.min(100, Math.round((progress.exp / Math.max(1, expReq)) * 100));
  const equippedSkin = getSkinById(progress.equippedSkinId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveNickname(nicknameInput);
  };

  return (
    <ModalShell
      title="프로필 및 누적 기록"
      ariaLabel="프로필 및 누적 기록"
      icon={<User size={16} />}
      onClose={onClose}
    >
      {/* 상단 레벨 / EXP 카드 */}
      <div className="p-3 rounded-xl border border-slate-300 bg-amber-50/60 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-mono font-bold text-amber-800">
              LV.{progress.level}
            </div>
            <div className="text-base font-black text-slate-900 truncate">
              {progress.nickname}
            </div>
          </div>
          <span className="px-2 py-1 rounded-lg border border-amber-500 bg-white text-[10px] font-black text-amber-900 shrink-0">
            {equippedSkin.name}
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[10px] font-mono font-bold text-slate-600">
            <span>경험치 (EXP)</span>
            <span>
              {progress.exp.toLocaleString()} / {expReq.toLocaleString()} ({expRatio}%)
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full border border-slate-800 bg-white p-0.5 overflow-hidden">
            <div
              className="h-full rounded-full bg-amber-500 transition-all"
              style={{ width: `${expRatio}%` }}
            />
          </div>
        </div>
      </div>

      {/* 닉네임 변경 */}
      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <input
          type="text"
          value={nicknameInput}
          maxLength={12}
          onChange={(e) => setNicknameInput(e.target.value)}
          placeholder="닉네임 (최대 12자)"
          aria-label="닉네임 입력"
          className="flex-1 h-9 px-2.5 rounded-xl border border-slate-400 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:border-slate-900"
        />
        <button
          type="submit"
          className="h-9 px-3 rounded-xl border-2 border-slate-900 bg-amber-200 text-slate-900 text-xs font-black active:bg-amber-300 shrink-0"
        >
          변경
        </button>
      </form>

      {/* 누적 기록 그리드 */}
      <div className="grid grid-cols-2 gap-2">
        <StatTile label="최고 기록" value={`${progress.bestDistanceMeters.toLocaleString()}m`} />
        <StatTile label="누적 거리" value={`${progress.totalDistanceMeters.toLocaleString()}m`} />
        <StatTile label="총 플레이" value={`${progress.totalGamesPlayed.toLocaleString()}회`} />
        <StatTile label="총 점프" value={`${progress.totalJumps.toLocaleString()}회`} />
        <StatTile
          label="보유 스킨"
          value={`${progress.ownedSkinIds.length} / ${SKIN_CATALOG.length}`}
        />
        <StatTile
          label="도전 클리어"
          value={`보스 ${progress.bossClears} · 타임 ${progress.timeAttackClears}`}
        />
      </div>

      <button
        type="button"
        onClick={onClose}
        className="h-10 rounded-xl border-2 border-slate-900 bg-slate-900 text-white text-xs font-black"
      >
        확인
      </button>
    </ModalShell>
  );
};

const StatTile: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 flex flex-col gap-0.5">
    <span className="text-[10px] font-bold text-slate-500">{label}</span>
    <span className="text-xs font-mono font-black text-slate-900 truncate">{value}</span>
  </div>
);

/* 2. SettingsModal */
export interface SettingsModalProps {
  progress: UserProgress;
  onToggleMute: () => void;
  onToggleHaptics: () => void;
  onOpenProfile: () => void;
  onResetAllProgress: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  progress,
  onToggleMute,
  onToggleHaptics,
  onOpenProfile,
  onResetAllProgress,
  onClose,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  const isMuted = progress.settings.soundMuted;
  const hapticsOn = progress.settings.hapticsEnabled;

  return (
    <ModalShell
      title="환경 설정"
      ariaLabel="환경 설정"
      icon={<Shield size={16} />}
      onClose={onClose}
    >
      <div className="flex flex-col gap-2">
        {/* 효과음 토글 */}
        <button
          type="button"
          onClick={onToggleMute}
          className="h-11 px-3 rounded-xl border border-slate-300 bg-white flex items-center justify-between active:bg-slate-50"
        >
          <span className="flex items-center gap-2 text-xs font-black text-slate-900">
            {isMuted ? <VolumeX size={16} className="text-rose-600" /> : <Volume2 size={16} />}
            <span>효과음</span>
          </span>
          <span
            className={`px-2 py-0.5 rounded-lg text-[10px] font-black border ${
              isMuted
                ? 'border-rose-300 bg-rose-50 text-rose-700'
                : 'border-emerald-400 bg-emerald-50 text-emerald-800'
            }`}
          >
            {isMuted ? '꺼짐' : '켜짐'}
          </span>
        </button>

        {/* 진동/햅틱 토글 */}
        <button
          type="button"
          onClick={onToggleHaptics}
          className="h-11 px-3 rounded-xl border border-slate-300 bg-white flex items-center justify-between active:bg-slate-50"
        >
          <span className="flex items-center gap-2 text-xs font-black text-slate-900">
            <Vibrate size={16} className={hapticsOn ? 'text-slate-900' : 'text-slate-400'} />
            <span>진동 (햅틱 피드백)</span>
          </span>
          <span
            className={`px-2 py-0.5 rounded-lg text-[10px] font-black border ${
              hapticsOn
                ? 'border-emerald-400 bg-emerald-50 text-emerald-800'
                : 'border-slate-300 bg-slate-100 text-slate-500'
            }`}
          >
            {hapticsOn ? '켜짐' : '꺼짐'}
          </span>
        </button>

        {/* 닉네임 변경 이동 */}
        <button
          type="button"
          onClick={onOpenProfile}
          className="h-11 px-3 rounded-xl border border-slate-300 bg-white flex items-center justify-between active:bg-slate-50"
        >
          <span className="flex items-center gap-2 text-xs font-black text-slate-900">
            <User size={16} />
            <span>닉네임 변경 ({progress.nickname})</span>
          </span>
          <span className="text-[10px] font-bold text-slate-500">이동 →</span>
        </button>
      </div>

      {/* 진행 데이터 초기화 (2단계 확인) */}
      <div className="p-2.5 rounded-xl border border-rose-200 bg-rose-50/60 flex flex-col gap-2">
        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="h-9 rounded-lg border border-rose-400 bg-white text-rose-700 text-xs font-black flex items-center justify-center gap-1.5 active:bg-rose-50"
          >
            <RotateCcw size={13} />
            <span>진행 데이터 초기화</span>
          </button>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex items-start gap-1.5 text-[11px] font-bold text-rose-800">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <span>기록, 재화, 보유 스킨, 미션이 모두 초기화됩니다. 계속할까요?</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="h-9 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-bold"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetAllProgress();
                  setConfirmReset(false);
                }}
                className="h-9 rounded-lg border-2 border-rose-700 bg-rose-600 text-white text-xs font-black"
              >
                초기화 확정
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 pt-1">
        <span>무한의 계란</span>
        <span>{APP_VERSION}</span>
      </div>
    </ModalShell>
  );
};

/* 3. StaminaModal */
export interface StaminaModalProps {
  progress: UserProgress;
  nowTs: number;
  onGoShop: () => void;
  onClaimEmergencyStamina: () => void;
  onClose: () => void;
}

export const StaminaModal: React.FC<StaminaModalProps> = ({
  progress,
  nowTs,
  onGoShop,
  onClaimEmergencyStamina,
  onClose,
}) => {
  const isFull = progress.stamina >= progress.maxStamina;
  const nextMs = getNextStaminaRegenMs(progress, nowTs);

  return (
    <ModalShell
      title="활동력 (곡식) 안내"
      ariaLabel="활동력 정보 및 충전"
      icon={<Wheat size={16} className="text-amber-700" />}
      onClose={onClose}
    >
      <div className="p-3 rounded-xl border border-amber-400 bg-amber-50/70 flex flex-col items-center gap-1.5 text-center">
        <span className="text-[11px] font-bold text-amber-900">현재 보유 활동력</span>
        <span className="text-2xl font-mono font-black text-slate-900">
          {progress.stamina} / {progress.maxStamina}
        </span>
        <span className="text-[11px] font-mono font-bold text-slate-600">
          {isFull ? '활동력이 가득 찼습니다!' : `다음 +1 회복까지 ${formatCountdownMs(nextMs)}`}
        </span>
        <span className="text-[10px] text-slate-500">
          3분마다 1씩 자동 회복되며, 주행 1회에 활동력 5가 소모됩니다.
        </span>
      </div>

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={onClaimEmergencyStamina}
          className="h-11 rounded-xl border-2 border-slate-900 bg-amber-200 text-slate-900 text-xs font-black flex items-center justify-center gap-1.5 active:bg-amber-300"
        >
          <Sparkles size={14} />
          <span>긴급 응원 곡식 +15 무료 보급</span>
        </button>

        <button
          type="button"
          onClick={onGoShop}
          className="h-10 rounded-xl border border-slate-400 bg-white text-slate-900 text-xs font-bold flex items-center justify-center gap-1.5 active:bg-slate-50"
        >
          <Coins size={13} className="text-amber-600" />
          <span>상점에서 곡식 구매하기</span>
        </button>
      </div>
    </ModalShell>
  );
};

/* 4. GachaRatesModal */
export interface GachaRatesModalProps {
  pityCount: number;
  totalPulls: number;
  onClose: () => void;
}

export const GachaRatesModal: React.FC<GachaRatesModalProps> = ({
  pityCount,
  totalPulls,
  onClose,
}) => {
  const grades: SkinGrade[] = ['일반', '희귀', '영웅', '전설'];
  const remainToPity = Math.max(1, GACHA_PITY_THRESHOLD - pityCount);

  return (
    <ModalShell
      title="행운의 둥지 부화 확률표"
      ariaLabel="부화 확률표"
      icon={<Sparkles size={16} className="text-amber-600" />}
      onClose={onClose}
    >
      <div className="p-2.5 rounded-xl border border-amber-400 bg-amber-50/70 flex flex-col gap-1 text-[11px] font-bold text-amber-950">
        <div className="flex items-center justify-between">
          <span>천장 카운터 (영웅↑ 확정)</span>
          <span className="font-mono font-black">
            {pityCount} / {GACHA_PITY_THRESHOLD}
          </span>
        </div>
        <div className="w-full h-2 rounded-full border border-amber-700 bg-white p-0.5 overflow-hidden">
          <div
            className="h-full rounded-full bg-amber-500"
            style={{
              width: `${Math.min(100, Math.round((pityCount / GACHA_PITY_THRESHOLD) * 100))}%`,
            }}
          />
        </div>
        <span className="text-[10px] font-normal text-amber-900">
          앞으로 {remainToPity}회 이내 영웅 또는 전설 스킨 확정! (누적 부화 {totalPulls}회)
        </span>
      </div>

      <div className="flex flex-col gap-1.5">
        {grades.map((grade) => (
          <div
            key={grade}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between text-xs"
          >
            <span className={`px-2 py-0.5 rounded border text-[10px] font-black ${getGradeBadgeClass(grade)}`}>
              {grade}
            </span>
            <span className="font-mono font-black text-slate-900">{GACHA_RATES[grade]}%</span>
            <span className="text-[10px] font-bold text-slate-500">
              중복 +{GACHA_DUPLICATE_REFUND[grade]} 깃털
            </span>
          </div>
        ))}
      </div>

      <p className="text-[10px] text-slate-500 leading-relaxed">
        · 10회 연속 부화 시 마지막 1개는 반드시 희귀 이상 등급이 확정됩니다.
        <br />· 이미 보유한 스킨이 등장하면 등급별 황금 깃털로 즉시 환급됩니다.
      </p>

      <button
        type="button"
        onClick={onClose}
        className="h-10 rounded-xl border-2 border-slate-900 bg-slate-900 text-white text-xs font-black"
      >
        확인
      </button>
    </ModalShell>
  );
};

/* 5. GachaResultModal */
export interface GachaResultModalProps {
  results: GachaPullEntry[];
  totalRefundFeathers: number;
  equippedSkinId: string;
  onEquipSkin: (skinId: string) => void;
  onClose: () => void;
}

export const GachaResultModal: React.FC<GachaResultModalProps> = ({
  results,
  totalRefundFeathers,
  equippedSkinId,
  onEquipSkin,
  onClose,
}) => {
  const newCount = results.filter((r) => r.isNew).length;

  return (
    <ModalShell
      title={results.length === 10 ? '10회 부화 결과' : '부화 결과'}
      ariaLabel="부화 결과"
      icon={<Award size={16} className="text-amber-600" />}
      onClose={onClose}
    >
      <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 px-1">
        <span>신규 스킨 {newCount}개</span>
        <span className="font-mono text-amber-800">
          중복 환급 +{totalRefundFeathers.toLocaleString()} 깃털
        </span>
      </div>

      <div
        className={`grid gap-2 ${
          results.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
        }`}
      >
        {results.map((entry, idx) => {
          const skin = getSkinById(entry.skinId);
          const isEquipped = skin.id === equippedSkinId;
          return (
            <div
              key={`${entry.skinId}-${idx}`}
              className={`p-2 rounded-xl border flex flex-col gap-1.5 ${
                entry.isNew
                  ? 'border-amber-500 bg-amber-50/70'
                  : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className={`px-1.5 py-0.5 rounded border text-[9px] font-black ${getGradeBadgeClass(entry.grade)}`}>
                  {entry.grade}
                </span>
                {entry.isNew ? (
                  <span className="px-1.5 py-0.5 rounded bg-rose-500 text-white text-[9px] font-black">
                    NEW!
                  </span>
                ) : (
                  <span className="text-[9px] font-mono font-bold text-amber-800">
                    +{entry.refundFeathers} 깃털
                  </span>
                )}
              </div>

              <div className="text-xs font-black text-slate-900 truncate">{skin.name}</div>
              <div className="text-[9px] text-slate-500 truncate">{skin.statLine}</div>

              {entry.isNew && (
                <button
                  type="button"
                  onClick={() => onEquipSkin(skin.id)}
                  className={`h-7 rounded-lg border text-[10px] font-black flex items-center justify-center gap-1 ${
                    isEquipped
                      ? 'border-amber-600 bg-amber-100 text-amber-900'
                      : 'border-slate-900 bg-white text-slate-900 active:bg-slate-100'
                  }`}
                >
                  {isEquipped && <Check size={11} />}
                  <span>{isEquipped ? '장착됨' : '즉시 장착'}</span>
                </button>
              )}
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onClose}
        className="h-10 rounded-xl border-2 border-slate-900 bg-slate-900 text-white text-xs font-black"
      >
        확인
      </button>
    </ModalShell>
  );
};

/* 6. ShopPurchaseModal */
export interface ShopPurchaseModalProps {
  packId: ShopPackId;
  onConfirm: (packId: ShopPackId) => void;
  onClose: () => void;
}

export const ShopPurchaseModal: React.FC<ShopPurchaseModalProps> = ({
  packId,
  onConfirm,
  onClose,
}) => {
  const pack = SHOP_PACKS[packId];

  return (
    <ModalShell
      title="테스트 결제 확인"
      ariaLabel="상품 결제 확인"
      icon={<Coins size={16} className="text-amber-600" />}
      onClose={onClose}
    >
      <div className="p-3 rounded-xl border border-amber-400 bg-amber-50/70 flex flex-col gap-1.5 text-center">
        <span className="text-sm font-black text-slate-900">{pack.name}</span>
        <span className="text-xl font-mono font-black text-amber-900">{pack.priceLabel}</span>
        <p className="text-[11px] text-slate-700 leading-relaxed">{pack.description}</p>
      </div>

      <p className="text-[10px] text-slate-500 text-center">
        오프라인 배포 환경이므로 실제 과금 없이 테스트 결제로 즉시 지급됩니다.
      </p>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onClose}
          className="h-10 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold"
        >
          취소
        </button>
        <button
          type="button"
          onClick={() => onConfirm(packId)}
          className="h-10 rounded-xl border-2 border-slate-900 bg-amber-200 text-slate-900 text-xs font-black active:bg-amber-300"
        >
          구매 확정
        </button>
      </div>
    </ModalShell>
  );
};
