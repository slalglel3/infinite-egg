# BOARD.md — Stigmergic Status Board

> GitHub Issues / PRs가 공식 단일 진실 공급원(SSOT)입니다.
> 이 파일에는 짧은 **현재 상황 요약 / 핵심 아키텍처 결정 / 미해결 블로커**만 남기세요. (길어지지 않게 유지)

## 프로젝트
- **이름**: `rolling-egg`
- **목표**: infinite-egg(React/Vite/TS v3.9.0) 본편을 직접 플레이 QA, OOP 아키텍처 개선, 기존 도로/배경 에셋 파이프라인 연결(RoadAssetRenderer·barn_bg), 와이어프레임 에디터 격리(?editor=1), 부족 에셋 GitHub image-request 이슈 등록, Capacitor Android APK(Rolling Egg, com.slalglel.rollingegg, v4.0.0) 보안 하드닝 및 CI/CD 완성까지 마무리한다.
- **Seed DoD 이슈**: `#1`

## 핵심 결정 (Decisions)
- 중복 1초 `syncTimedProgress` 타이머 제거 및 매초 localStorage 쓰기 방지 (PR #2 머지)
- `storage.ts` → `src/services/` 4모듈 + 하위호환 배럴 분리 (PR #3 머지)
- 와이어프레임 UI 에디터를 `?editor=1` 개발자 모드로 격리 (PR #4 머지)
- `RoadAssetRenderer` OOP 모듈화(`RoadTextureStore`/`RoadSegmentMatcher`) 및 `ASSET` 기본 렌더링 연결 (PR #6 머지)
- `gameEngine.ts` → `PerspectiveCamera`/`EggPhysicsController`/`GameSceneRenderer` 분리 (PR #7 머지)
- `HomeView.tsx` → hooks/에디터 크롬 분리 (PR #9 머지)
- Playwright 모바일 세로(390×844) E2E 스모크 테스트 및 `typecheck`/`test:e2e` 스크립트 추가 (PR #15 머지)
- Capacitor Android 프로젝트(`com.slalglel.rollingegg`, `Rolling Egg`, `minSdkVersion=23`, 무권한, `allowBackup=false`, v1+v2 서명), CSP, `build-apk.yml` 추가 (PR #16 머지)
- 버전 표기를 `4.0.0` (`package.json`, `APP_VERSION`)으로 `android/app/build.gradle`과 일치시킴

## 진행 메모 / 블로커 (Notes & Blockers)
- 이미지 요청 이슈 `#11`~`#14` 모두 `image-ready` 상태이며 원본 PNG가 커밋 `0b337a8`에 반영됨 (2048px+ 고해상도 2~7MB 원본 — 추후 최적화/인게임·런처 아이콘 연결 필요).
- 워크트리 환경의 공유 `node_modules`에 `playwright` 바이너리가 설치되어 있지 않아 `npm run test:e2e`는 Playwright 설치 환경 또는 CI에서 최종 검증 필요.
- `Build Android APK` GitHub Actions 워크플로우 실행 결과 확인 및 최종 `v4.0.0` 태그/릴리즈 반영 후 `#1` DoD 종료 예정.
