# 오늘의책장 - 독서·공부 기록 PWA

서버 없이 기기 안(localStorage)에만 기록을 저장하는 독서·공부 시간 기록 웹앱입니다.

- ISBN 바코드 스캔(카메라 / 사진) → 책 정보 조회(카카오 → Google Books → Open Library)
- 날짜·시간·쪽수·메모 기록, 공부 시간 기록, 타이머
- 달력 열람, 책장, JSON 백업/복원

GitHub Pages: https://graysea-sudo.github.io/booklog/

아이폰: 사파리로 위 주소 열기 → 공유 버튼 → "홈 화면에 추가"

## 테스트 버전

- 실제 앱: https://graysea-sudo.github.io/booklog/
- 테스트: https://graysea-sudo.github.io/booklog/test/ (기록이 `test.` 접두어로 따로 저장됨)
- 새 기능은 `test/`에만 먼저 반영하고, 확인 후 요청이 있을 때만 루트(실제 앱)로 옮긴다.
- 루트로 옮길 때 `test/app-config.js`의 테스트 전용 줄과 `test/index.html`·`manifest`·`style.css`의 테스트 표시는 빼고 옮긴다.

## '빼기' 버전: 함께 기능 없음 (private/)
- 주소: https://graysea-sudo.github.io/booklog/private/
- 원래 앱과 같은 코드(app.js, style.css 등)를 그대로 쓰고, '함께' 탭과 '함께 보기 계정' 설정만 숨깁니다.
- 원래 앱을 반영할 때마다 `python3 tools/make_private.py`를 실행해 private/index.html을 다시 만들어 주세요.
