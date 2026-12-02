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

카메라 QR 스캔은 브라우저의 보안 연결 조건을 따릅니다. Firebase Hosting으로 외부 배포하면 HTTPS 주소를 사용할 수 있지만, Hosting만으로 Firebase 데이터 연동이나 기기 간 공유가 생기지는 않습니다.

## 자료

- docs/PROJECT_STATUS.md: 진행 현황
- docs/FIREBASE_HANDOFF.md: 팀원용 Firebase 연결 안내
- docs/추후_결정사항.md: 팀에서 이후 결정할 항목
- docs/추후_반영사항.md: Firebase 연결 뒤 반영할 저장 작업
- docs/EXTERNAL_ACCESS.md: 외부 접속 준비
- 공동 데이터 규칙 초안.md: ID·필드·상태·QR 규칙

## GitHub

비공개 저장소 https://github.com/kinaitosa/smart-storage-webapp 에 웹앱 코드·이미지·Firebase 준비 문서를 main 브랜치에 업로드했습니다. Firebase Hosting 공개 배포와 Firestore 연결은 아직 하지 않았습니다.
