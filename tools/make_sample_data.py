# -*- coding: utf-8 -*-
"""
샘플 데이터 생성기 (가상의 동네 슈퍼 1곳, 2026-11-30 ~ 2026-12-13, 14일)

- 실제 가게 데이터가 아닙니다. 프로토타입 시연을 위해 만든 가상 데이터입니다.
- 난수 시드를 고정해 몇 번을 실행해도 같은 데이터가 나옵니다.
- 외부 라이브러리 없이 파이썬 기본 기능만 씁니다.

실행: python3 tools/make_sample_data.py
결과: data/*.csv 6개 + data/data.js (웹 화면이 읽는 파일)
"""
import csv
import datetime as dt
import json
import math
import os
import random

random.seed(20261213)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")

# 품목: ID, 이름, 분류, 단위, 주문묶음, 유통기한(일), 판매가, 평소 하루 판매량(가정)
ITEMS = [
    ("P01", "우유 1L", "유제품", "개", 6, 7, 2900, 12),
    ("P02", "요구르트 5입", "유제품", "묶음", 5, 10, 2500, 6),
    ("P03", "두부", "신선", "모", 5, 5, 1800, 9),
    ("P04", "계란 30구", "신선", "판", 1, 20, 8900, 5),
    ("P05", "콩나물", "신선", "봉", 5, 3, 1500, 7),
    ("P06", "대파", "채소", "단", 5, 5, 2500, 5),
    ("P07", "양파 3kg", "채소", "망", 2, 20, 6900, 2),
    ("P08", "식빵", "베이커리", "봉", 1, 4, 3200, 6),
    ("P09", "봉지라면 5입", "가공식품", "묶음", 8, 180, 4500, 8),
    ("P10", "컵라면", "가공식품", "개", 12, 180, 1300, 14),
    ("P11", "즉석밥", "가공식품", "개", 12, 270, 1500, 10),
    ("P12", "조미김", "가공식품", "봉", 10, 180, 3500, 3),
    ("P13", "생수 2L", "음료", "병", 6, 365, 1100, 16),
    ("P14", "탄산음료 1.5L", "음료", "병", 6, 270, 2800, 7),
    ("P15", "이온음료", "음료", "병", 12, 270, 1800, 6),
    ("P16", "캔맥주 500ml", "주류", "캔", 24, 365, 2900, 15),
    ("P17", "소주", "주류", "병", 20, 365, 1900, 18),
    ("P18", "막걸리", "주류", "병", 6, 10, 2000, 5),
    ("P19", "아이스크림 바", "냉동", "개", 20, 365, 1200, 6),
    ("P20", "냉동만두", "냉동", "봉", 6, 180, 7900, 3),
    ("P21", "감자칩", "과자", "봉", 12, 120, 1800, 8),
    ("P22", "초코과자", "과자", "갑", 12, 180, 2400, 6),
    ("P23", "두루마리 휴지", "생활용품", "팩", 4, 9999, 12900, 1.5),
    ("P24", "주방세제", "생활용품", "개", 6, 9999, 3900, 1),
]

# 14일간 날씨·행사 (가상). 12월이라 '더움'은 넣지 않았습니다.
START = dt.date(2026, 11, 30)  # 월요일
DAYS = [
    ("맑음", -1, "없음"), ("흐림", 1, "없음"), ("비", 3, "없음"), ("맑음", -2, "없음"),
    ("맑음", 0, "연말 모임"), ("눈", -3, "연말 모임"), ("맑음", -4, "없음"),
    ("한파", -9, "없음"), ("한파", -8, "없음"), ("맑음", -3, "없음"), ("흐림", -1, "없음"),
    ("맑음", 0, "연말 모임"), ("맑음", 1, "동네 행사"), ("비", 2, "없음"),
]
WEEKDAY_KO = "월화수목금토일"

# 요일 효과 (가정값): 금·토는 주류·과자가 잘 나가고, 월요일은 조금 한산
WEEKDAY_FX = {
    0: {"*": 0.92}, 1: {"*": 0.95}, 2: {"*": 1.0}, 3: {"*": 1.0},
    4: {"*": 1.08, "주류": 1.35, "과자": 1.2},
    5: {"*": 1.15, "주류": 1.4, "과자": 1.25, "신선": 1.1},
    6: {"*": 1.05, "신선": 1.15, "채소": 1.15},
}
# 날씨·행사 효과 (가정값). 웹 화면(js/logic.js)의 표와 같은 값입니다.
WEATHER_FX = {
    "맑음": {}, "흐림": {"*": 0.97},
    "비": {"*": 0.9, "가공식품": 1.25, "막걸리": 1.5, "음료": 0.85},
    "눈": {"*": 0.88, "가공식품": 1.3, "막걸리": 1.4, "음료": 0.8},
    "한파": {"*": 0.9, "가공식품": 1.3, "냉동": 1.2, "아이스크림 바": 0.5, "음료": 0.8},
}
EVENT_FX = {
    "없음": {}, "연말 모임": {"주류": 1.35, "과자": 1.3, "음료": 1.15},
    "동네 행사": {"*": 1.1, "음료": 1.3, "과자": 1.3, "주류": 1.2},
}


def factor(table, item):
    _, name, cat, *_ = item
    f = table.get("*", 1.0)
    if name in table:
        return f * table[name]
    return f * table.get(cat, 1.0)


def poisson(lam):
    # 작은 평균은 Knuth 방식, 큰 평균은 정규 근사
    if lam > 30:
        return max(0, round(random.gauss(lam, math.sqrt(lam))))
    L, k, p = math.exp(-lam), 0, 1.0
    while True:
        p *= random.random()
        if p <= L:
            return k
        k += 1


def main():
    os.makedirs(DATA, exist_ok=True)
    cond_rows, sales = [], {}
    for i, (weather, temp, event) in enumerate(DAYS):
        d = START + dt.timedelta(days=i)
        wd = d.weekday()
        cond_rows.append([d.isoformat(), WEEKDAY_KO[wd], weather, temp, event])
        for it in ITEMS:
            lam = it[7] * factor(WEEKDAY_FX[wd], it) * factor(WEATHER_FX[weather], it) * factor(EVENT_FX[event], it)
            sales[(d.isoformat(), it[0])] = poisson(lam)

    # 하루 판매량을 영수증 단위로 나눠 담기 (영수증 → 일별 집계가 정확히 맞도록)
    receipts = []
    item_by_id = {it[0]: it for it in ITEMS}
    for d_iso, *_ in cond_rows:
        units = []
        for it in ITEMS:
            units += [it[0]] * sales[(d_iso, it[0])]
        random.shuffle(units)
        n = 0
        while units:
            n += 1
            size = min(len(units), random.choice([1, 1, 2, 2, 3, 4, 5]))
            basket, units = units[:size], units[size:]
            hh = random.choice([7, 8, 9, 11, 12, 13, 15, 16, 17, 18, 18, 19, 19, 20, 20, 21, 22])
            time = f"{hh:02d}:{random.randint(0, 59):02d}"
            no = f"R{d_iso.replace('-', '')}-{n:03d}"
            for pid in sorted(set(basket)):
                q = basket.count(pid)
                it = item_by_id[pid]
                receipts.append([no, d_iso, time, pid, it[1], q, it[6], q * it[6]])
    receipts.sort(key=lambda r: (r[1], r[2], r[0]))

    # 일별 판매량 = 영수증 합계
    agg = {}
    for r in receipts:
        agg[(r[1], r[3])] = agg.get((r[1], r[3]), 0) + r[5]
    daily_rows = []
    for d_iso, wd_ko, *_ in cond_rows:
        for it in ITEMS:
            daily_rows.append([d_iso, wd_ko, it[0], it[1], agg.get((d_iso, it[0]), 0)])

    # 현재 재고 (2026-12-13 마감 기준, 가정): 일부는 넉넉, 일부는 부족하게
    stock_ratio = [0.5, 1.6, 0.3, 1.2, 0.4, 0.8, 2.5, 0.5, 1.5, 0.6, 2.2, 3.0,
                   0.7, 2.0, 1.8, 0.6, 1.1, 0.4, 3.0, 1.0, 0.9, 2.1, 4.0, 5.0]
    inv_rows = [[it[0], it[1], max(0, round(it[7] * r)), "2026-12-13 22:00"] for it, r in zip(ITEMS, stock_ratio)]

    # 공급처 3곳 가격 (가상). 매입가는 판매가의 약 70% 안팎에서 곳마다 조금씩 다르게.
    sup_rows = []
    for it in ITEMS:
        base = it[6] * 0.7
        for sup, bias in (("A 지역도매상", 1.0), ("B 식자재마트", 0.98), ("C 온라인도매몰", 0.96)):
            price = round(base * bias * random.uniform(0.95, 1.06) / 10) * 10
            sup_rows.append([it[0], it[1], sup, price])
    sup_info = [
        ["A 지역도매상", "다음 날 오전 배달", "최소 주문 없음", "전화·문자 주문"],
        ["B 식자재마트", "직접 가서 구매", "최소 주문 없음", "현장 구매"],
        ["C 온라인도매몰", "다음 날 배송", "5만 원 미만 배송비 3,000원", "앱·웹 주문"],
    ]

    def write(name, header, rows):
        with open(os.path.join(DATA, name), "w", newline="", encoding="utf-8-sig") as f:
            w = csv.writer(f)
            w.writerow(header)
            w.writerows(rows)

    write("items.csv", ["품목ID", "품목명", "분류", "단위", "주문묶음", "유통기한일", "판매가"],
          [list(it[:7]) for it in ITEMS])
    write("conditions.csv", ["날짜", "요일", "날씨", "최저기온", "행사"], cond_rows)
    write("receipts.csv", ["영수증번호", "날짜", "시각", "품목ID", "품목명", "수량", "판매가", "금액"], receipts)
    write("daily_sales.csv", ["날짜", "요일", "품목ID", "품목명", "판매수량"], daily_rows)
    write("inventory.csv", ["품목ID", "품목명", "현재재고", "기준시각"], inv_rows)
    write("supplier_prices.csv", ["품목ID", "품목명", "공급처", "매입단가"], sup_rows)
    write("suppliers.csv", ["공급처", "받는 방법", "주문 조건", "주문 방법"], sup_info)

    # 웹 화면이 파일을 바로 열어도(file://) 동작하도록 CSV 내용을 JS에 담습니다.
    bundle = {}
    for name in ["items", "conditions", "daily_sales", "inventory", "supplier_prices", "suppliers"]:
        with open(os.path.join(DATA, name + ".csv"), encoding="utf-8-sig") as f:
            bundle[name] = f.read()
    with open(os.path.join(DATA, "data.js"), "w", encoding="utf-8") as f:
        f.write("// 자동 생성 파일입니다. 직접 고치지 말고 tools/make_sample_data.py 를 실행하세요.\n")
        f.write("window.SAMPLE_CSV = " + json.dumps(bundle, ensure_ascii=False, indent=1) + ";\n")

    print(f"영수증 {len({r[0] for r in receipts})}장, 영수증 줄 {len(receipts)}개, 품목 {len(ITEMS)}개, {len(DAYS)}일")


if __name__ == "__main__":
    main()
