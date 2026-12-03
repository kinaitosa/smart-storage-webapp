# QR 기반 공유 수납함 웹앱

공유 공간의 물품을 사진으로 찾고, QR 코드로 사용 시작과 지정 반납 위치를 확인하는 시연용 웹앱입니다.

## 현재 상태

- 매장 선택, 사진형 물품 갤러리, 관리자 물품 등록, QR 발급·스캔과 수량별 A4 스티커 인쇄 화면이 있습니다.
- 시연 매장 예시: 공유 공방 A, 레고 카페 B, 보드게임 카페 C.
- 데이터는 현재 브라우저 localStorage에만 저장됩니다. Firebase/Firestore 연결과 기기 간 동기화는 아직 없습니다.
- LED는 제외했습니다. AI 기능은 필수가 아니며 현재 구현하지 않았습니다.
- 무료 외부 호스팅은 GitHub Pages를 우선 선택했지만, 공개 저장소 전환과 Pages 설정은 아직 하지 않았습니다.

## 프로젝트 통합 문서

프로젝트 요약, 결정사항, 현재 구현, GitHub Pages 선택, Firebase 향후 작업과 남은 결정을 [프로젝트 통합 현황 문서](docs/프로젝트_통합_현황.md)에서 관리합니다.

단계별 실행 순서, 팀 결정 항목, Codex 담당 작업과 시연 완료 기준은 [남은 작업 지시서](docs/남은_작업_지시서.md)를 참고하세요.

## 화면과 코드

- index.html: 매장 선택
- gallery.html: 물품 갤러리와 QR 사용·반납
- admin.html: 물품 등록과 QR 인쇄
- app.js, style.css, 물품-예시.png: 동작·스타일·이미지

## 저장소와 공개 사이트

저장소: https://github.com/kinaitosa/smart-storage-webapp

GitHub Pages 예상 주소: https://kinaitosa.github.io/smart-storage-webapp/

예상 주소는 아직 활성화되지 않았습니다. GitHub Free에서 Pages를 쓰려면 저장소를 공개하고 main 브랜치 루트를 게시 원본으로 설정해야 합니다.
