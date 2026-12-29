# BOARD.md — Stigmergic Status Board

> GitHub Issues / PRs가 공식 단일 진실 공급원(SSOT)입니다.
> 이 파일에는 짧은 **현재 상황 요약 / 핵심 아키텍처 결정 / 미해결 블로커**만 남기세요. (길어지지 않게 유지)

## 프로젝트
- **이름**: `rolling-egg`
- **목표**: infinite-egg(React/Vite/TS v3.9.0) 본편을 직접 플레이 QA, OOP 아키텍처 개선, 기존 도로/배경 에셋 파이프라인 연결(RoadAssetRenderer·barn_bg), 와이어프레임 에디터 격리(?editor=1), 부족 에셋 GitHub image-request 이슈 등록, Capacitor Android APK(Rolling Egg, com.slalglel.rollingegg, v4.0.0) 보안 하드닝 및 CI/CD 완성까지 마무리한다.
- **Seed DoD 이슈**: `#1`

## 핵심 결정 (Decisions)
- 중복 1초 `syncTimedProgress` 타이머 제거 및 변경 시에만 `localStorage` 저장 (#2)
- `storage.ts` 4개 도메인 서비스 분리 + 하위호환 배럴 유지 (#3)
- 와이어프레임 UI 에디터를 `?editor=1` 개발자 모드 뒤로 격리 (#4)
- `RoadAssetRenderer` OOP 분리 및 `GameEngine` 기본 `'ASSET'` 렌더링 연결 (#6)
- `gameEngine.ts` OOP 분리(`PerspectiveCamera` / `EggPhysicsController` / `GameSceneRenderer`) (#7)
- `HomeView.tsx` 훅/에디터 분리 (#9)
- Playwright 모바일 세로(390×844) E2E 스모크 테스트 추가 (#15)
- Capacitor Android(`com.slalglel.rollingegg`, `Rolling Egg`, `v4.0.0`, minSdk 23, 무권한, `allowBackup=false`, v1+v2 서명) + CSP + `build-apk.yml` 추가 (#16)

## 진행 메모 / 블로커 (Notes & Blockers)
- 버전 정합성: `package.json`, `package-lock.json`, `HomeInteractiveModals.tsx`(`APP_VERSION`)를 `4.0.0`으로 통일.
- 에셋 후속: `#11`~`#14`가 `image-ready` 상태로 커밋됨(`0b337a8`, 각 2~7MB 원본 PNG). 최적화(리사이즈/WebP 변환/투명화) 및 앱 아이콘·인게임 스프라이트·타이틀 로고 연결이 후속 과제로 남아 있음.
- CI 확인: `Build Android APK` 워크플로우(`52582459423`) 실행 결과 확인 및 필요 시 `v4.0.0` 태그 반영 검증.
