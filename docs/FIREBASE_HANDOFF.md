# Firebase 연결 인계 자료

대상: Firebase 연결을 맡을 팀원  
현재 상태: Firebase 프로젝트와 웹 앱은 아직 연결되지 않았습니다.

## 현재 코드와 초안

app.js는 물품 목록·상태·이력을 localStorage로 읽고 씁니다. 설정값만 추가해도 여러 기기 공유가 되지는 않으므로 데이터 접근 코드를 Firestore에 연결해야 합니다.

공동 데이터 규칙 초안.md의 제안 구조:

- items/{itemId}: 물품
- slots/{slotId}: 반납 위치
- events/{requestId}: 상태 변경 이력
- 상태: available(보관 중), in_use(사용 중)
- 이벤트: checked_out(사용 시작), returned(정상 반납), wrong_slot(다른 위치 스캔)
- QR: shelf:v1:item:{물품 ID}, shelf:v1:slot:{위치 ID}

이 스키마는 팀 합의 전 초안입니다. 매장 정보를 코드에 둘지 별도 컬렉션으로 관리할지 결정해야 합니다.

## 연결 순서

1. Firebase 프로젝트와 Firestore 위치를 선택합니다.
2. Firestore를 만들고 웹 앱을 등록해 브라우저용 설정 객체를 받습니다.
3. Firebase CLI로 폴더를 프로젝트에 연결하고 .firebaserc를 만듭니다. Hosting 설정은 firebase.json에 준비되어 있습니다.
4. 로그인·관리자 역할·보안 규칙을 결정합니다.
5. docs/추후_반영사항.md에 따라 localStorage 저장을 Firestore로 전환합니다.
6. 사용 시작과 정상 반납에서 상태와 이력을 트랜잭션으로 함께 저장하고, 재시도 중복 방지를 위한 requestId를 사용합니다.
7. 여러 기기에서 공유, 오반납, 정상 반납, 동시 요청을 확인합니다.

## 보안

인증과 권한을 정하기 전 전체 공개 읽기·쓰기 규칙을 쓰지 않습니다. firestore.rules.example은 모든 요청을 막는 예시라서 그대로 두면 앱은 DB에 접근하지 못합니다. 브라우저 Firebase 설정은 클라이언트 연결용이며 데이터 보호는 보안 규칙과 인증으로 설정합니다. Admin SDK 서비스 계정 키·비밀번호·토큰은 프런트엔드나 GitHub에 올리지 않습니다.

공식 안내: [Firebase 웹 앱 설정](https://firebase.google.com/docs/web/setup), [Firestore 보안 규칙](https://firebase.google.com/docs/firestore/security/get-started).
