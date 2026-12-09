# QR 기반 공유 수납함 웹앱

공유 공간의 물품을 사진으로 찾고, QR 코드로 사용 시작과 지정 반납 위치를 확인하는 시연용 웹앱입니다.

## 현재 상태와 기능

- 공개 사이트: https://kinaitosa.github.io/smart-storage-webapp/
- 공개 저장소: https://github.com/kinaitosa/smart-storage-webapp
- 매장 선택, 사진형 물품 갤러리, 관리자 물품 등록·수정, QR 발급·스캔과 수량별 A4 스티커 인쇄 화면을 제공합니다.
- 시연 매장 예시: 공유 공방 A, 레고 카페 B, 보드게임 카페 C.
- Firebase Authentication과 Cloud Firestore를 연결했습니다. 물품 목록은 공개이며, 대여·반납에는 등록된 계정이 필요합니다. 대여한 계정이 지정 반납 칸 QR을 확인하면 반납이 완료됩니다.
- 관리자는 담당 매장의 물품 등록·수정, QR 발급, 이력 조회를 할 수 있습니다. 시연용 관리자 3개와 이용자 2개의 한글 아이디는 `accounts.js`에서 관리합니다.
- 샘플은 기존 매장 ID, 물품 12개, 반납 칸 6개 및 QR 문자열을 유지합니다. 팀이 확정한 실제 시연 자산으로 바꾸려면 `scripts/demo-data.mjs`를 수정합니다. 이전 브라우저에만 저장된 개별 등록·대여 기록을 자동으로 가져오지는 않습니다.
- LED는 제외했습니다. AI 기능은 필수가 아니며 현재 구현하지 않았습니다.
- 웹앱 배포는 GitHub Pages(GitHub Actions)를 사용하며, `npm run build`로 생성한 `dist/`를 게시합니다.

프로젝트 결정·테스트 결과·현재 구현은 [프로젝트 통합 현황](docs/프로젝트_통합_현황.md)을 참고하세요.  
담당별 실행 항목은 [2026-12-07 작업지시서](docs/2026-12-07_다음_작업지시서.md) 및 GitHub 이슈를 참고하세요.

## 화면

- `index.html`: 매장 선택
- `gallery.html`: 물품 갤러리, QR 사용·반납
- `admin.html`: 관리자 물품 등록·수정, QR 발급·인쇄, 최근 이용 기록

## 로컬 실행

Node.js 22.12 이상을 사용합니다. 실제 Firebase로 실행할 때는 `.env.example`을 `.env.local`로 복사하고 웹 앱 설정(`VITE_FIREBASE_WEB_CONFIG`)과 시연 계정 이메일 매핑(`VITE_FIREBASE_ACCOUNT_EMAILS`)을 입력합니다. `VITE_` 값은 빌드된 공개 프런트엔드 코드에 포함될 수 있으므로 시연용 계정만 사용하며, `.env.local`과 비밀번호·개인 이메일·서비스 계정 키·로그인 토큰은 커밋하지 않습니다.

```sh
npm ci
npm run dev
```

배포용 파일은 `npm run build`로 `dist/`에 생성합니다. `npm run preview`로 배포용 파일을 로컬에서 확인할 수 있습니다.

## Firebase 프로젝트 설정

팀 프로젝트에는 서울 리전의 Firestore, 이메일·비밀번호 인증, 시연용 계정 5개와 매장별 권한, 예시 매장·물품·반납 칸, 보안 규칙을 적용했습니다. 연결 설정은 팀 공유 경로에서 받습니다.

다시 초기 데이터를 등록해야 할 때만, 프로젝트 권한이 있는 Google 계정으로 Application Default Credentials를 설정합니다. `demo-members.local.json`에 한글 아이디와 확인한 Firebase 사용자 UID를 연결한 뒤 `node --env-file=.env.local scripts/seed-demo.mjs --cloud smart-storage-webapp demo-members.local.json`을 실행합니다. 스크립트는 UID와 이메일이 일치하는지 확인하고 없는 문서만 만듭니다.

규칙 변경을 검증한 뒤 `firebase deploy --only firestore:rules --project smart-storage-webapp`을 사용하면 Firebase 규칙만 갱신할 수 있습니다.

공개 문서는 `stores`와 하위 `items`, `slots`입니다. 대여자 정보는 `loans`, 이용 이력은 `events`에 별도로 저장합니다. 계정 역할은 배포자가 관리하는 `members/{uid}`에 저장하며 웹앱에서 수정할 수 없습니다.

## 로컬 에뮬레이터 검증

Firebase CLI와 Java 21 이상이 있는 환경에서 아래 명령으로 테스트합니다. 테스트용 계정과 비밀번호는 에뮬레이터 안에서만 사용됩니다.

```sh
npx firebase-tools emulators:exec --project demo-smart-storage-webapp --only auth,firestore "node scripts/test-demo.mjs"
```

화면을 직접 확인하려면 Auth와 Firestore 에뮬레이터를 같은 프로젝트 ID로 켭니다. `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`, `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080`, `DEMO_ACCOUNT_PASSWORD`를 환경에 설정한 뒤 `node scripts/seed-demo.mjs`를 실행합니다. `VITE_FIREBASE_EMULATORS=true`를 설정하고 `npm run dev`를 실행하면 앱이 로컬 에뮬레이터에 연결됩니다.

## GitHub Pages 배포

`.github/workflows/deploy-pages.yml` 워크플로가 `main` 푸시 시 GitHub Actions Variables(`VITE_FIREBASE_WEB_CONFIG`, `VITE_FIREBASE_ACCOUNT_EMAILS`)를 주입해 `npm ci`와 `npm run build`를 실행하고 `dist/`를 GitHub Pages에 배포합니다.
