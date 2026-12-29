// Backward-compatible barrel re-exporting domain services under src/services/.
export {
  DEFAULT_MAX_STAMINA,
  getExpRequiredForLevel,
  getInitialProgress,
  LEGACY_STORAGE_KEY,
  loadUserProgress,
  resetAllProgress,
  resetSavedSnapshotCache,
  saveUserProgress,
  STORAGE_KEY,
} from '../services/progressStorageService';

export {
  buyOrEquipSkin,
  consumeRunEntry,
  GACHA_COST_1,
  GACHA_COST_10,
  GACHA_DUPLICATE_REFUND,
  GACHA_PITY_THRESHOLD,
  GACHA_RATES,
  getNextStaminaRegenMs,
  grantEmergencyStamina,
  performGachaPull,
  purchaseShopPack,
  RUN_STAMINA_COST,
  SHOP_PACKS,
  STAMINA_REGEN_INTERVAL_MS,
  syncTimedProgress,
  updateNickname,
  updateSettings,
  type ShopPackConfig,
} from '../services/economyService';

export {
  claimAllMissions,
  claimMission,
} from '../services/missionService';

export {
  addGameResult,
  calculateRunRewards,
} from '../services/runRewardService';
