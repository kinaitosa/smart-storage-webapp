# 웹앱 접속 안내

## 저장소와 진입 화면

- 비공개 저장소: https://github.com/kinaitosa/smart-storage-webapp
- 매장 선택 화면 소스: https://github.com/kinaitosa/smart-storage-webapp/blob/main/index.html
- 웹앱 진입 파일: index.html
- 매장 갤러리 소스: gallery.html
- 관리자 화면 소스: admin.html

GitHub의 파일 주소는 소스 확인용이며 웹앱 실행 주소가 아닙니다. 현재 Firebase Hosting 등 외부 서비스에 배포하지 않았으므로 공유할 수 있는 공개 실행 URL은 없습니다.

## 내 PC에서 열기

화면만 빠르게 확인하려면 프로젝트 폴더의 index.html을 브라우저에서 엽니다. 카메라 QR 스캔은 브라우저의 보안 연결 조건을 따르므로 localhost 또는 HTTPS에서 확인하는 편이 좋습니다.

Python 3이 설치된 PC라면 PowerShell에서 프로젝트 폴더로 이동한 뒤 실행합니다.

    py -m http.server 8000

그다음 같은 PC에서 다음 주소를 엽니다.

    http://localhost:8000

QR 코드 생성·스캔 라이브러리는 CDN에서 불러오므로 인터넷 연결이 필요합니다. 다른 휴대폰에서 localhost 주소를 열 수는 없습니다.

## 외부에서 접속하려면

Firebase Hosting 설정은 firebase.json에 준비되어 있지만 Firebase 프로젝트와 Hosting 사이트 연결, 배포는 아직 하지 않았습니다. 팀이 Firebase 프로젝트와 사이트 ID를 정한 뒤 docs/EXTERNAL_ACCESS.md의 절차로 미리보기 배포와 공개 배포를 진행해야 실행 가능한 외부 URL이 생깁니다.

현재 앱 데이터는 각 브라우저의 localStorage에 저장되므로, 외부 배포만으로 여러 기기 데이터가 공유되지는 않습니다. Firebase 연동 후에는 인증과 데이터 권한 규칙도 정해야 합니다.
