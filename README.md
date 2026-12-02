# QR 기반 공유 수납함 웹앱

공유 공간의 물품을 사진으로 찾고, QR 코드로 사용 시작과 지정 반납 위치를 확인하는 시연용 웹앱입니다.

## 현재 상태

- 매장 선택, 물품 갤러리, 관리자 페이지, 물품·위치 QR 발급과 A4 스티커 인쇄 화면이 구현되어 있습니다.
- QR 스캔은 카메라 권한을 요청하며, 카메라를 쓸 수 없을 때 QR 문자열을 직접 입력할 수 있습니다.
- 물품 상태와 이력은 현재 브라우저 localStorage에 저장됩니다. Firebase 연결과 기기 간 동기화는 아직 없습니다.
- 세 개의 예시 매장과 시연 데이터를 사용합니다. LED는 제외했고, AI는 필수가 아니며 현재 구현하지 않았습니다.

## 화면과 파일

- index.html: 예시 매장 선택
- gallery.html: 물품 갤러리, 상태 확인, QR 조회·사용·반납
- admin.html: 물품 등록, QR 발급, 수량별 스티커 시트 인쇄
- app.js, style.css, 물품-예시.png: 동작·스타일·시연 이미지

## 자료

- docs/PROJECT_STATUS.md: 진행 현황
- docs/현재_채팅_요약_및_결정사항.md: 이 채팅의 요약·결정사항
- docs/WEBAPP_ACCESS.md: 웹앱 접속 및 공개 상태
- docs/FIREBASE_HANDOFF.md: 팀원용 Firebase 연결 안내
- docs/추후_결정사항.md: 팀에서 이후 결정할 항목
- docs/추후_반영사항.md: Firebase 연결 뒤 반영할 저장 작업
- docs/EXTERNAL_ACCESS.md: 외부 접속 준비
- 공동 데이터 규칙 초안.md: ID·필드·상태·QR 규칙

## GitHub와 외부 접속

프로젝트 파일과 안내 문서를 비공개 저장소 https://github.com/kinaitosa/smart-storage-webapp 의 main 브랜치에 올렸습니다. GitHub에는 소스가 있으며, 현재 실행 가능한 공개 웹 주소는 아직 없습니다. Firebase Hosting 배포와 Firestore 연결은 별도로 진행해야 합니다.
