# Rolling Egg (`infinite-egg` v4.0.0) 상세 개발 설계서

## Goal Description

`/home/slalglel/game/projects/infinite-egg`의 React + Vite + TypeScript 본편(v3.9.0)을 대상으로 아래 5단계 작업을 통해 **상용 수준의 완성도와 Capacitor Android APK(`Rolling Egg`, `com.slalglel.rollingegg`, `v4.0.0`)** 를 완성한다.

1. **직접 플레이 기반 QA 및 버그 발견**: Playwright(Chromium)를 개발 의존성으로 설치하고 모바일 세로(`390×844`) 뷰포트에서 홈 5대 탭, 모달, 인게임 주행/점프/회전/게임오버, 리스타트 흐름을 자동 플레이 및 스크린샷 육안 검수한다.
2. **객체 지향(OOP) 아키텍처 개선**: 동작을 100% 보존하면서 4대 거대 파일(`gameEngine.ts` 1,596줄, `HomeView.tsx` 1,704줄, `storage.ts` 1,085줄, `roadAssetRenderer.ts` 1,011줄)을 단일 책임 원칙(SRP) 기반의 클래스·도메인 서비스·커스텀 훅으로 점진 분해하고 회귀 검증한다.
3. **에셋 연결 ("게임의 옷 입히기")**: 현재 **미연결 상태**인 `RoadAssetRenderer` + 19종 도로 WebP 에셋 및 `barn_bg.webp`를 `GameEngine` 렌더 파이프라인에 연결해 와이어프레임 도로를 실제 나무 다리 에셋 렌더링으로 전환하고, 부족한 에셋 목록을 `gemini-image-issue` 규격으로 GitHub Issue(`image-request`)에 등록한다.
4. **프로덕션 UI 정리**: v3.4~v3.7에서 추가된 와이어프레임 UI 에디터/레이아웃 동기화 모달을 기본 플레이어 화면에서 숨기고, 개발자 모드(`?editor=1` 쿼리 파라미터)에서만 노출되도록 격리한다.
5. **Capacitor Android APK 하드닝 & CI/CD**: `apk-development` 스킬 표준에 따라 `capacitor.config.ts`, `android/` 초기화, 보안 하드닝(무권한·`allowBackup="false"`·CSP), `minSdkVersion=23` + v1/v2 고정 키스토어 서명, 안드로이드 뒤로가기 모달 연동, `.github/workflows/build-apk.yml`을 구성하고 `v4.0.0` 태그 릴리즈로 APK 자동 빌드 성공을 검증한다.

> [!NOTE]
> 사전 코드 조사만으로 이미 **3건의 주요 결함/미연결 항목**이 확인되었다:
> 1. **`RoadAssetRenderer` 완전 미연결**: `src/game/roadAssetRenderer.ts`(1,011줄)와 `src/assets/roads/*.webp`(19종)가 존재하지만 `GameEngine`이 이를 참조하지 않고 여전히 `drawWireframeRoads()`를 그리고 있음.
> 2. **매초 중복 타이머 & 불필요한 `localStorage` 쓰기**: `App.tsx`(65~85행)와 `HomeView.tsx`(362~369행)가 동시에 `1000ms`마다 `syncTimedProgress`를 실행하며, `HomeView.tsx`는 변화가 없어도 매초 `onUpdateProgress` → `saveUserProgress`(`localStorage.setItem`)를 호출함.
> 3. **안드로이드 뒤로가기·CSP 미비**: `App.tsx`의 `backButton` 리스너가 `HomeView` 내부 모달을 닫지 못하며, `index.html`에 CSP 메타 태그가 없음.

---

## User Review Required

> [!IMPORTANT]
> **APK 영구 고정 키스토어(`keystore/release.keystore`) 처리 방식**
> `apk-development` 스킬 Step 8에 따라 매 빌드마다 임의 키스토어를 생성하면 앱 업데이트 시 `INSTALL_FAILED_UPDATE_INCOMPATIBLE` 오류가 발생합니다. 저장소에 전용 `keystore/release.keystore`를 최초 1회 생성해 커밋하거나, GitHub Secrets(`KEYSTORE_BASE64`, `KEYSTORE_PASSWORD` 등)로 주입하는 방식 중 선택이 필요합니다. 오프라인 개인 배포용이라면 저장소 내 전용 `keystore/release.keystore` + CI `apksigner` v1/v2 이중 검증 방식이 즉시 재현 가능합니다.

> [!WARNING]
> **와이어프레임 기본 룩 → 에셋 룩 전환 범위**
> `GameEngine`에서 `RoadAssetRenderer`를 기본 렌더링 모드(`'ASSET'`)로 활성화하되, 에셋 로드 실패나 디버그 검증을 위해 `'HYBRID'` / `'WIREFRAME'` 모드를 클래스 메서드로 유지합니다. `docs/asset_samples/`의 마스터 시안(우드 기둥, 부러진 다리 등) 중 미추출 에셋은 이번 작업에서 즉시 임의 생성하지 않고 **GitHub Issue(`image-request`)** 로 정리해 등록합니다.

---

## Open Questions

> [!NOTE]
> 현재 인터뷰(`/grill-me`)를 통해 핵심 설계 결정은 모두 확정되었습니다. 설계서 승인 시 아래 2개 세부 사항에 대해 별도 이견이 없으면 기본값(괄호 안 권장안)으로 진행합니다.
> 1. **APK 앱 버전 및 `<title>`**: `package.json` 버전 `4.0.0`, `capacitor.config.ts` `appName: 'Rolling Egg'`, `appId: 'com.slalglel.rollingegg'`, `index.html` `<title>Rolling Egg</title>` (권장: 일관 통일).
> 2. **키스토어 관리**: 프로젝트 전용 `keystore/release.keystore` 최초 1회 생성 후 GitHub Actions에서 `apksigner` v1+v2 서명·검증(권장).

---

## Architecture Overview

```mermaid
flowchart TD
    subgraph UI["React UI Layer (src/components)"]
        App["App.tsx (상태·생명주기·BackButton 조정자)"]
        HV["HomeView.tsx (플레이어 뷰 컨테이너)"]
        DevEd["HomeEditorShell.tsx (?editor=1 전용 격리)"]
        HUD["HUD / Controls / GameOverModal"]
    end

    subgraph Hooks["Domain Hooks & State (src/hooks)"]
        useProg["useUserProgress (단일 타이머·변경 감지 저장)"]
        useBack["useAndroidBackButton (모달→플레이→홈 스택)"]
        useHist["useEditorHistory (Undo/Redo, 에디터 전용)"]
        useDrag["useStageDragInteraction (드래그/리사이즈, 에디터 전용)"]
    end

    subgraph Services["Domain Services (src/services)"]
        PS["ProgressStorageService (로드/세이브/마이그레이션)"]
        ES["EconomyService (활동력·상점·가챠·스킨)"]
        MS["MissionService (일/주/월/누적 미션 집계·수령)"]
        RS["RunRewardService (판정·보상·신기록 정산)"]
    end

    subgraph GameCore["Game Engine OOP Layer (src/game)"]
        GE["GameEngine (파사드: 게임 루프·입력·상태 전이)"]
        Cam["PerspectiveCamera (투영·클리핑·스크린 셰이크)"]
        Phys["EggPhysicsController (이동·점프·낙하·피격)"]
        SceneR["GameSceneRenderer (배경·도로·아이템·파티클 조율)"]
        RoadR["RoadAssetRenderer (19종 WebP + 호모그래피)"]
        EggR["EggRenderer (계란·균열·표정·스퀴시)"]
        MapG["MapGenerator (절차적 세그먼트·장애물 생성)"]
    end

    App --> useProg
    App --> useBack
    App --> HV
    App --> HUD
    HV -.->|"?editor=1"| DevEd
    DevEd --> useHist
    DevEd --> useDrag
    useProg --> PS
    useProg --> ES
    useProg --> MS
    useProg --> RS
    App --> GE
    GE --> Cam
    GE --> Phys
    GE --> MapG
    GE --> SceneR
    SceneR --> RoadR
    SceneR --> EggR
```

---

## Proposed Changes

### Phase 1: Playwright 기반 모바일 직접 플레이 QA 환경 & Baseline 검증

#### [MODIFY] package.json
- `devDependencies`에 `@playwright/test` (또는 `playwright`) 추가 및 `"test:e2e"` / `"typecheck"` 스크립트 등록.
- 버전 `"3.9.0"` → `"4.0.0"` 상향.

#### [NEW] tests/e2e/playtest.mjs
- `vite preview` 로컬 서버(포트 고정, 종료 시 클린업)에 대해 Chromium **모바일 세로(`390×844`, `isMobile: true`, `hasTouch: true`)** 컨텍스트로 자동 플레이:
  1. 콘솔 에러 / `pageerror` / 미로드 이미지(`naturalWidth === 0`) 0건 검증.
  2. 홈 화면 5대 탭(`SHOP`, `SKINS`, `MAIN`, `MISSIONS`, `CHALLENGE`) 순회 + 스크린샷 캡처.
  3. 기본 플레이어 모드에서 UI 에디터 버튼 비노출 확인 & `?editor=1` 접근 시 에디터 노출 확인.
  4. `PLAY` 버튼으로 인게임 진입 → `Controls` 점프/회전 연속 입력 → 3~5초 주행 프레임 캡처 → 일시정지/재개 → 게임오버/홈 복귀 검증.
  5. 모달(설정, 프로필, 스킨 상세, 확률표) 오픈 및 닫기, 스크롤/뷰포트 넘침(`scrollWidth <= innerWidth`) 검증.
- 발견된 모든 결함과 시각 문제를 리포트(`tests/e2e/screenshots/*.png`)로 확보한 뒤 Phase 2~3에서 근본 원인 수정.

---

### Phase 2: `src/game/` OOP 아키텍처 개선 & 에셋 렌더 파이프라인 연결

`GameEngine`의 1,596줄 단일 클래스를 **상태/루프 파사드**, **투영 카메라**, **계란 물리/상호작용 컨트롤러**, **씬 렌더러**로 분리한다. 외부 공개 API(`setScreenSize`, `start/stop`, `setPaused`, `togglePause`, `restart`, `triggerJump`, `triggerTurn`, `update`, `render`, `onGameOver`, `egg`, `stats`, `isRunning`, `isPaused`, `isGameOver`)는 **100% 동일하게 유지**한다.

#### [NEW] src/game/perspectiveCamera.ts
- `gameEngine.ts`에 혼재된 투영/클리핑 로직 추출:
  - `class PerspectiveCamera`
  - 메서드: `setViewport(width, height)`, `follow(x, y, dt)`, `addShake(amount)`, `decayEffects(dt)`, `projectWorldPoint(wx, wy)`, `projectHomogeneousSegment(...)`, `projectGroundPolygon(poly)`, `traceGroundPolygon(ctx, poly)`
  - 효과: `screenShake`, `damageFlashTimer`, `cameraX`, `cameraY` 단일 책임 캡슐화.

#### [NEW] src/game/eggPhysics.ts
- `gameEngine.ts` 233~715행의 물리·상태 전이·충돌 로직 추출:
  - `class EggPhysicsController`
  - 책임: 구르기 이동(`updateRolling`), 점프 궤적/착지(`triggerJump`, `updateJumping`, `handleJumpLanding`), 방향 전환(`triggerTurn`), 균열 도로 붕괴(`triggerCrackedRoadCollapse`), 아이템/장애물 판정(`checkGroundedInteractions`), 피격/방패/무적 타이머(`applyDamage`), 사망 시퀀스(`startFallSequence`, `startCrackedSequence`).
  - `GameEngine`과의 결합을 줄이기 위해 `PhysicsContext` 콜백(파티클 생성, 텍스트 팝업, 카메라 셰이크, 사운드 재생) 인터페이스를 주입.

#### [NEW] src/game/gameSceneRenderer.ts
- `gameEngine.ts` 917~1596행의 모든 Canvas 드로잉 로직 추출 + **`RoadAssetRenderer` 연결**:
  - `class GameSceneRenderer`
  - 내부 보유: `RoadAssetRenderer`, `EggRenderer`, `roadMaskCanvas`, `bgImage` (`barn_bg.webp`), `visualMode: VisualMode` (기본값 `'ASSET'`).
  - 렌더 순서:
    1. `roadAssetRenderer.renderBackdrop(...)` (`barn_bg.webp` + 먼지 모트/원근 그라데이션)
    2. `visualMode === 'WIREFRAME'`이면 기존 `drawWireframeRoads()`, 아니면 `roadAssetRenderer.renderRoads(...)` (에셋 미준비 시 자동 `WIREFRAME`/`HYBRID` 폴백!)
    3. `drawRoadObstacles()` & `drawWireframeItems()` (실제 도로 위에 얹힌 장애물/아이템)
    4. `drawEggProjected()` (`EggRenderer` 위임)
    5. `drawParticles()` & 데미지 플래시 오버레이
  - `drawMobileViewportGuides()`는 개발 디버그 옵션(`showDebugGuides`)일 때만 출력.

#### [NEW] src/game/roadTextureStore.ts & src/game/roadSegmentMatcher.ts
- `roadAssetRenderer.ts`(1,011줄)를 3개의 응집된 모듈로 분해:
  - `RoadTextureStore`: WebP 매니페스트 인덱싱, `preloadAllImages()`, `isReady()`, 좌우 반전 오프스크린 캔버스 캐싱(`getTextureSource()`).
  - `RoadSegmentMatcher`: `SlopeSegment` 타입·길이별 최적 에셋 버킷 선택(`pickVariant`), 코너/직선 조인 트림·오버랩 계산(`syncSegments`, `recomputeSegmentJoins`).
  - `RoadAssetRenderer`(경량화): 투영 클리핑 + 호모그래피 텍스처 스트립 드로잉 및 백드롭/먼지 모트 렌더링만 담당.

#### [MODIFY] src/game/gameEngine.ts
- `PerspectiveCamera`, `EggPhysicsController`, `GameSceneRenderer`, `MapGenerator`를 조합(Composition)하는 슬림한 파사드(~350줄 이하)로 축소.
- `restart()` 시 `sceneRenderer.reset()`을 호출해 세그먼트 캐시 오염 방지.

---

### Phase 3: `src/utils/storage.ts` 도메인 서비스 분리

1,085줄의 절차적 함수 모음을 OOP/도메인 서비스 모듈 4개로 분해하되, **기존 `src/utils/storage.ts`는 하위 호환 배럴(Re-export) 파일로 유지**해 모든 import 경로가 깨지지 않도록 보장한다.

#### [NEW] src/services/progressStorageService.ts
- `STORAGE_KEY`, `LEGACY_STORAGE_KEY`, `normalizeCounters`, `normalizeBucket`, `normalizeSettings`, `getInitialProgress`, `loadUserProgress`, `saveUserProgress`, `resetAllProgress`.
- **성능 개선**: 직렬화된 마지막 저장 문자열을 캐시(`lastSavedSnapshot`)하여 동일 상태 중복 `localStorage.setItem` 호출을 원천 차단.

#### [NEW] src/services/economyService.ts
- 상수(`DEFAULT_MAX_STAMINA`, `RUN_STAMINA_COST`, `STAMINA_REGEN_INTERVAL_MS`, `GACHA_COST_1`, `GACHA_COST_10`, `GACHA_PITY_THRESHOLD`, `GACHA_RATES`, `GACHA_DUPLICATE_REFUND`, `SHOP_PACKS`).
- 함수: `getExpRequiredForLevel`, `getNextStaminaRegenMs`, `syncTimedProgress`, `consumeRunEntry`, `performGachaPull`, `purchaseShopPack`, `buyOrEquipSkin`, `grantEmergencyStamina`, `updateSettings`, `updateNickname`.

#### [NEW] src/services/missionService.ts
- 함수: `claimMission`, `claimAllMissions`, 미션 기간 롤오버 및 집계 헬퍼.

#### [NEW] src/services/runRewardService.ts
- 함수: `calculateRunRewards`, `addGameResult`.

#### [MODIFY] src/utils/storage.ts
- 위 4개 서비스의 public symbol을 그대로 re-export하는 얇은 파사드(~40줄)로 축소.

---

### Phase 4: `HomeView.tsx` 분해, 중복 타이머 수정 & 에디터 격리

1,704줄의 `HomeView.tsx`에서 **에디터 전용 상태/로직/툴바**를 분리하고, **플레이어 화면(`HomeView`)** 을 깔끔한 게임 로비로 정리한다.

#### [NEW] src/hooks/useEditorHistory.ts
- `editorHistoryReducer`, `EditGroupMeta`, `MAX_HISTORY_STEPS`, `UNDO`/`REDO`/`COMMIT`/`COMMIT_DRAG`/`SET_TRANSIENT` 훅 분리.

#### [NEW] src/hooks/useStageDragInteraction.ts
- 포인터 드래그/리사이즈 이벤트, 스냅 그리드, 클램핑(`clampElementRect`) 로직 분리.

#### [NEW] src/utils/devFlags.ts
- `isEditorFeatureEnabled()`: URL 쿼리(`?editor=1`) 또는 `import.meta.env.DEV && window.location.hash.includes('editor')` 확인.
- 기본 플레이어 모드(일반 접속 및 Capacitor APK)에서는 `false`를 반환해 와이어프레임 에디터 툴바, 레이아웃 동기화 버튼, 편집 시트를 **완전히 숨김**.

#### [NEW] src/components/home/HomeEditorChrome.tsx
- `HomeView.tsx` 내 PC/모바일 에디터 상단/좌우 패널(`LeftLayerPanel`, `RightInspectorPanel`, `MobileLayerSheet`, `MobileInspectorSheet`, `LayoutSyncModal`, Undo/Redo/스냅/복사/붙여넣기 버튼)을 전용 컴포넌트로 분리.
- `isEditorFeatureEnabled() === true`일 때만 마운트.

#### [MODIFY] src/components/home/HomeView.tsx
- 중복된 1초 `setInterval`의 무조건적 `onUpdateProgress(syncTimedProgress)` 호출을 제거하고, **카운트다운 표시용 `nowTs` 갱신만** 수행(실제 `syncTimedProgress`는 `App.tsx` 단일 타이머에서만 변경 감지 후 실행).
- `onBackButtonRef` 또는 `onRegisterBackHandler` 콜백을 추가해, 안드로이드 하드웨어 뒤로가기 시 **열린 모달을 최우선으로 닫음**.
- 플레이어 뷰 UI를 깔끔하게 다듬어 불필요한 개발용 버튼·디버그 문구 제거.

#### [MODIFY] src/App.tsx
- `CapApp.addListener('backButton', ...)` 연동 강화:
  1. `HomeView` 내부 모달이 열려 있으면 모달 닫기
  2. `PLAYING` / `GAMEOVER` 상태면 홈으로 복귀
  3. 홈 메인 탭이면 앱 종료 방지(또는 기본 패스)
- `syncTimedProgress` 단일 타이머 유지 (변경된 필드가 없으면 `prev` 참조 그대로 반환하여 불필요한 리렌더·저장 방지).

---

### Phase 5: 부족한 이미지 에셋 정리 & GitHub Issue (`image-request`) 등록

- **기존 에셋 전수 검수**:
  - `src/assets/backgrounds/barn_bg.webp` (홈 + 인게임 배경 적용)
  - `src/assets/roads/*.webp` 19종 (`RoadAssetRenderer`를 통해 인게임 도로에 실전 적용)
- **부족 에셋 조사 & 이슈 등록** (`gemini-image-issue` 스킬 준수, 내장 `image-generator` 미사용):
  - 저장소 `slalglel3/infinite-egg`에는 이미 `image-request`, `image-ready`, `image-revision` 라벨이 존재함.
  - 플레이테스트 및 렌더 검수 후 필요한 핵심 에셋(예: 앱 런처 아이콘, 계란 스킨 대표 스프라이트/초상화, 장애물/반창고 아이템 스프라이트, UI 현판/버튼 프레임 등)을 우선순위별로 선별해 `[IMG] ...` 제목과 `target_path`, 해상도, 단색 크로마키 배경, 제미나이 복사용 프롬프트를 담아 GitHub Issue로 등록.
  - 에셋이 아직 도착하지 않아도 게임은 기존 Canvas 벡터/폴백 그래픽으로 **100% 정상 플레이** 가능하도록 유지.

---

### Phase 6: Capacitor Android APK (`Rolling Egg`) 초기화·보안 하드닝·CI/CD

`apk-development` 스킬 표준 9개 체크리스트를 전수 적용한다.

#### [MODIFY] index.html
- `<title>Rolling Egg</title>` 변경.
- Strict 오프라인 CSP 메타 태그 추가:
  ```html
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; media-src 'self' blob: data:; object-src 'none'; frame-src 'none';"
  />
  ```

#### [NEW] capacitor.config.ts
- `~/.agents/skills/apk-development/templates/capacitor.config.ts` 기반 생성:
  - `appId: 'com.slalglel.rollingegg'`
  - `appName: 'Rolling Egg'`
  - `webDir: 'dist'`
  - `server: { cleartext: false, allowNavigation: [] }`
  - `android: { allowMixedContent: false, webContentsDebuggingEnabled: false }`
  - `loggingBehavior: 'none'`

#### [NEW] android/ (via `npx cap add android`)
- `android/app/src/main/AndroidManifest.xml`:
  - `android.permission.INTERNET` 권한 삭제
  - `android:allowBackup="false"` 설정
- `android/variables.gradle`:
  - `minSdkVersion = 23` 강제 유지 (v1 JAR 서명 보장)
- `android/app/build.gradle`:
  - Kotlin stdlib 중복 충돌 방지 `constraints` 추가
  - `signingConfigs`에 `v1SigningEnabled true`, `v2SigningEnabled true` 명시
  - `packaging.resources.excludes`에서 `*.SF`, `*.RSA`, `*.DSA` 제외 절대 금지 확인
- `keystore/release.keystore`: 프로젝트 전용 영구 고정 키스토어 최초 1회 생성

#### [NEW] .github/workflows/build-apk.yml
- `~/.agents/skills/apk-development/templates/build-apk.yml` 기반 생성 및 프로젝트 경로(`com.slalglel.rollingegg`, `Rolling Egg`) 맞춤화.
- `main` push / `v*` tag 시 `npm ci && npm run build && npx cap sync android`, Gradle APK 빌드, `apksigner` v1+v2 서명 및 `apksigner verify --verbose` 이중 검증, GitHub Release 에셋 자동 업로드.

---

## Verification Plan

### Automated Tests
1. **TypeScript & Vite 프로덕션 빌드**:
   ```bash
   cd /home/slalglel/game/projects/infinite-egg && npm run typecheck && npm run build
   ```
2. **도메인 서비스 단위 검증 (Node/TS 스크립트)**:
   - `economyService`, `missionService`, `runRewardService`, `progressStorageService`의 활동력 차감/회복, 가챠 천장/중복 환급, 미션 수령, 신기록/보상 정산, 동일 상태 중복 저장 방지 로직 검증.
3. **Playwright 모바일 세로(`390×844`) 직접 플레이 E2E & 스크린샷 검수**:
   ```bash
   cd /home/slalglel/game/projects/infinite-egg && npm run test:e2e
   ```
   - 홈 5대 탭, 모달, 인게임 도로 에셋 렌더링, 점프/회전/일시정지/게임오버, 에디터 비노출 및 `?editor=1` 노출, 콘솔/페이지 에러 0건 확인.
   - 생성된 스크린샷 PNG를 `read_file`로 직접 육안 검수.
4. **APK 빌드 전 체크리스트 & GitHub Actions 원격 검증**:
   - `git add ... && git commit ... && git tag v4.0.0 && git push origin main && git push origin v4.0.0`
   - `gh run list --limit 3` 및 `gh run watch` / `gh release view v4.0.0`로 APK 빌드 성공, `apksigner verify` v1/v2 `true`, Release APK 첨부 상태까지 최종 확인.

### Manual Verification
- 사용자가 최종 배포된 GitHub Release의 `Rolling Egg` `v4.0.0` APK를 안드로이드 기기에 설치해:
  1. 노치/하단 제스처 바 Safe Area 겹침 여부
  2. 하드웨어 뒤로가기 버튼으로 모달 닫기 및 홈 복귀 동작
  3. 터치 점프/회전 반응성 및 도로 WebP 에셋 표시 품질
  4. 생성된 GitHub `image-request` 이슈의 프롬프트를 제미나이 앱에 복사해 부족 에셋을 순차 반영
