# 마우스 움직임으로 사람 vs 에임봇 구별하기

인공지능수학 + 데이터과학 연계 조별 프로젝트. 마우스 궤적의 통계적 패턴(속도·가속도·저크·곡률)만으로 사람과 자동 조준 프로그램을 구별할 수 있는지 탐구한다.

## 흐름
1. 가설 → 2. 데이터 수집 → 3. 특징 추출 → 4. 퍼셉트론 분류 → 5. 정밀도·재현율 검증 → 6. 한계 분석

## 폴더
- `tracker/index.html` — 사람 데이터 수집 미니게임 (브라우저로 열고 40개 표적 클릭, CSV 저장)
- `bots/bot_sim.py` — 봇 궤적 시뮬레이터 (linear / minjerk / bezier / human)
- `data/` — CSV (사람 데이터는 `data/human/` 에 추가)

- `features.py` — 궤적 → 특징(최고속도비·속도 피크 시점·경로 휘어짐·진행방향 떨림·샘플 간격 불규칙도·이동시간)
- `perceptron.py` — 퍼셉트론 학습 + 정밀도/재현율 + 봇 종류별 재현율
- `build_lab.py`, `lab/template.html` → `web/perceptron_lab.html` — 퍼셉트론이 선을 긋는 과정을 한 점씩 보는 실험실

## 실행
```
python3 bots/bot_sim.py --sessions 25 --dt 8 --jitter 1.5 --out data/bot_sessions.csv
```
`--dt`, `--jitter` 는 사람 데이터의 실제 샘플 간격에 맞춰 조정할 것.

```
python3 features.py data/demo_sessions.csv data/human/*.csv --out data/features.csv
python3 perceptron.py data/features.csv
python3 build_lab.py            # web/perceptron_lab.html 재생성 (브라우저로 열기)
```

## 주의
`data/demo_sessions.csv` 의 `demo_human` 은 **합성 예시**이며 실제 사람이 아니다. 실제 사람 CSV를 `data/human/` 에 넣고 위 명령을 다시 돌려야 진짜 결과가 나온다.
