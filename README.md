# 마우스 움직임으로 사람 vs 에임봇 구별하기

인공지능수학 + 데이터과학 연계 조별 프로젝트. 마우스 궤적의 통계적 패턴(속도·가속도·저크·곡률)만으로 사람과 자동 조준 프로그램을 구별할 수 있는지 탐구한다.

## 흐름
1. 가설 → 2. 데이터 수집 → 3. 특징 추출 → 4. 퍼셉트론 분류 → 5. 정밀도·재현율 검증 → 6. 한계 분석

## 폴더
- `tracker/index.html` — 사람 데이터 수집 미니게임 (브라우저로 열고 40개 표적 클릭, CSV 저장)
- `bots/bot_sim.py` — 봇 궤적 시뮬레이터 (linear / minjerk / bezier / human)
- `data/` — CSV (사람 데이터는 `data/human/` 에 추가)

## 실행
```
python3 bots/bot_sim.py --sessions 25 --dt 8 --jitter 1.5 --out data/bot_sessions.csv
```
`--dt`, `--jitter` 는 사람 데이터의 실제 샘플 간격에 맞춰 조정할 것.
