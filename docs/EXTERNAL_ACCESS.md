# 외부 접속 준비

## 현재 상태

웹앱은 정적 HTML·CSS·JavaScript·이미지 파일이며 빌드 과정은 없습니다. firebase.json에 Hosting 설정을 준비했지만 Firebase 프로젝트·사이트 연결과 공개 배포는 아직 하지 않았습니다.

Firebase Hosting은 정적 파일을 HTTPS로 제공할 수 있어 휴대폰 카메라 QR 스캔을 외부 주소에서 확인할 수 있습니다. Hosting만으로 Firebase 데이터 연동이나 기기 간 공유가 생기지는 않습니다. 관리자 링크도 공개 URL에서 접근할 수 있습니다.

## 연결·배포 순서

프로젝트 소유자 또는 권한을 받은 팀원이 Firebase 프로젝트를 선택한 후 진행합니다. 이 작업에서는 CLI 설치·로그인·배포를 하지 않았습니다.

1. Node.js 18 이상과 npm을 준비한 뒤 Firebase CLI를 설치합니다.
2. 웹앱 폴더에서 아래 명령으로 로그인하고 프로젝트를 선택합니다.

   firebase login
   firebase use --add

3. Hosting 사이트가 없다면 고유한 사이트 ID로 생성합니다.

   firebase hosting:sites:create SITE_ID

   2026-10-15 이후 생성된 Firebase 프로젝트에서는 기본 Hosting 사이트가 자동 생성되지 않을 수 있으므로 사이트 생성을 확인합니다.
4. 먼저 미리보기 채널에 배포합니다.

   firebase hosting:channel:deploy preview

5. 팀에서 공개 화면을 확인하고 공개 배포를 결정한 뒤 실행합니다.

   firebase deploy --only hosting

6. 기본 주소 형식: https://SITE_ID.web.app

## 공개 전 주의사항

- 누구나 URL을 열어 화면에 접근할 수 있습니다.
- 현재 데이터는 브라우저별로 따로 저장됩니다.
- Firestore 연결 후에는 인증·관리자 권한·보안 규칙을 먼저 결정합니다.
- CDN QR 라이브러리 로딩과 휴대폰 카메라 권한을 확인합니다.
- 이 PC에는 Firebase CLI가 설치되어 있지 않습니다.

공식 안내: [Firebase Hosting 시작하기](https://firebase.google.com/docs/hosting/quickstart), [기본 Hosting 사이트 변경 안내](https://firebase.google.com/docs/hosting/default-site), [Firebase CLI](https://firebase.google.com/docs/cli).
