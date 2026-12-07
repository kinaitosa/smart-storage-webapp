# QR 기반 공유 수납함 웹앱

공유 공간의 물품을 사진으로 찾고, QR 코드로 사용 시작과 지정 반납 위치를 확인하는 시연용 웹앱입니다.

## 현재 공개 상태

- 공개 사이트: https://kinaitosa.github.io/smart-storage-webapp/
- 공개 저장소: https://github.com/kinaitosa/smart-storage-webapp
- 현재 `main`과 Pages에는 Firebase 연동 전의 `localStorage` 버전이 있습니다.
- Firebase 로그인·Firestore 버전은 PR #2에서 검토 중이며, Pages 빌드 배포 설정과 웹 앱 설정을 확인한 뒤 반영합니다.
- 2026-12-07 로컬에서 PR 브랜치 빌드와 Auth·Firestore 에뮬레이터 검증을 통과했습니다.

프로젝트 결정·테스트 결과·현재 구현은 [프로젝트 통합 현황](docs/프로젝트_통합_현황.md)을 참고하세요.  
담당별 최신 실행 항목은 [2026-12-07 작업지시서](docs/2026-12-07_다음_작업지시서.md)를 참고하세요.

## 화면

- `index.html`: 매장 선택
- `gallery.html`: 물품 갤러리, QR 사용·반납
- `admin.html`: 관리자 물품 등록과 QR 발급·인쇄

## Firebase 연동 PR 로컬 실행

PR 브랜치 `codex/firebase-auth-firestore`에서 Node.js 22.12 이상으로 실행합니다. 실제 Firebase 설정을 연결할 때는 `.env.example`을 `.env.local`로 복사해 설정합니다. `.env.local`과 비밀번호·서비스 계정 키·로그인 토큰은 커밋하지 않습니다.

```sh
npm ci
npm run dev
npm run build
```

에뮬레이터 검증은 Firebase CLI와 Java 21 이상이 있는 환경에서 실행합니다.

```sh
npx firebase-tools emulators:exec --project demo-smart-storage-webapp --only auth,firestore "node scripts/test-demo.mjs"
```

Firebase 웹 앱 설정과 `VITE_` 계정 매핑은 공개 프런트엔드 코드에 포함될 수 있으므로 시연용 계정만 사용합니다.
