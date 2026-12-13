/* 화면 그리기. 계산은 js/logic.js 에 있습니다. */
(function () {
  "use strict";
  const L = window.Logic;
  const data = L.loadData(window.SAMPLE_CSV);
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const SUPS = data.suppliers.map((s) => s.공급처);

  // 예측할 날: 데이터 마지막 날(12/13) 다음 날부터 7일
  const WD = "일월화수목금토";
  const days = [...Array(7)].map((_, i) => {
    const d = new Date(2026, 11, 14 + i);
    const wd = WD[d.getDay()];
    const md = `${d.getMonth() + 1}/${d.getDate()}`;
    return { value: wd, text: `${md} (${wd})${i === 0 ? " 내일" : ""}`, label: i === 0 ? `내일(${md} ${wd})은` : `${md}(${wd})은` };
  });
  const fill = (sel, opts) => (sel.innerHTML = opts.map((o) => `<option value="${esc(o.value)}">${esc(o.text)}</option>`).join(""));
  fill($("weekday"), days);
  fill($("weather"), Object.keys(L.WEATHER_FX).map((v) => ({ value: v, text: v })));
  fill($("event"), Object.keys(L.EVENT_FX).map((v) => ({ value: v, text: v })));
  $("weather").value = "비";

  let state = null; // { ctx, rows, orders, include:{id:bool}, qty:{id:number} }

  function ctxNow() {
    const d = days[$("weekday").selectedIndex];
    return { weekday: d.value, label: d.label, weather: $("weather").value, event: $("event").value };
  }

  function spark(hist) {
    const max = Math.max(...hist, 1);
    const bw = 6, gap = 2, h = 24;
    const bars = hist.map((v, i) => {
      const bh = Math.max(1, Math.round((v / max) * h));
      return `<rect x="${i * (bw + gap)}" y="${h - bh}" width="${bw}" height="${bh}" rx="1"/>`;
    }).join("");
    return `<svg class="spark" viewBox="0 0 ${hist.length * (bw + gap) - gap} ${h}" role="img" aria-label="지난 14일 판매량: ${hist.join(", ")}">${bars}</svg>`;
  }

  function renderForecast(rows) {
    const max = Math.max(...rows.map((r) => r.value));
    $("fc-body").innerHTML = rows.map((r) => {
      const chips = r.factors.map((f) => `<span class="chip ${f.f > 1 ? "chip--up" : "chip--down"}">${esc(f.label)} ${L.pct(f.f)}</span>`).join("");
      return `<tr>
        <th scope="row">${esc(r.item.품목명)}</th>
        <td>${spark(r.history)}</td>
        <td class="num">${r.avg14.toFixed(1)}</td>
        <td><div class="bar"><span style="width:${(r.value / max) * 100}%"></span><b>${r.expected}</b><small>${esc(r.item.단위)}</small></div></td>
        <td class="chips">${chips || '<span class="muted">평소와 같음</span>'}</td>
      </tr>`;
    }).join("");
  }

  function renderOrders() {
    const { orders } = state;
    $("order-body").innerHTML = orders.map((r) => {
      const id = r.item.품목ID;
      const u = esc(r.item.단위);
      let badge = '<span class="badge">채워 두기</span>';
      if (r.stockoutRisk) badge = '<span class="badge badge--risk">품절 위험</span>';
      else if (r.perishable) badge = '<span class="badge badge--fresh">신선 · 하루치</span>';
      return `<tr class="${state.include[id] ? "" : "is-off"}">
        <td><input type="checkbox" data-inc="${id}" ${state.include[id] ? "checked" : ""} aria-label="${esc(r.item.품목명)} 주문에 포함"></td>
        <th scope="row">${esc(r.item.품목명)}</th>
        <td class="num">${r.stock}${u}</td>
        <td class="num">${r.expected}${u}</td>
        <td class="num"><input class="qty" type="number" inputmode="numeric" min="0" step="${r.item.주문묶음}" value="${state.qty[id]}" data-qty="${id}" aria-label="${esc(r.item.품목명)} 주문 수량(${u})"> <span class="unit">${u}</span></td>
        <td>${badge}</td>
      </tr>`;
    }).join("");
  }

  function activeOrders() {
    return state.orders
      .filter((r) => state.include[r.item.품목ID] && state.qty[r.item.품목ID] > 0)
      .map((r) => ({ ...r, qty: state.qty[r.item.품목ID] }));
  }

  function renderPriceAndKpis() {
    const act = activeOrders();
    const sum = L.priceSummary(data, act);
    $("price-head").innerHTML = `<tr><th scope="col">품목</th><th scope="col" class="num">수량</th>${SUPS.map((s) => `<th scope="col" class="num">${esc(s)}</th>`).join("")}<th scope="col" class="num">최저가 합계</th></tr>`;
    $("price-body").innerHTML = act.map((r) => {
      const cells = SUPS.map((s) => {
        const p = r.prices.find((x) => x.공급처 === s);
        const best = p.매입단가 === r.min;
        return `<td class="num ${best ? "is-best" : ""}">${best ? '<span class="best-chip">최저</span>' : ""}${p.매입단가.toLocaleString("ko-KR")}</td>`;
      }).join("");
      return `<tr><th scope="row">${esc(r.item.품목명)}</th><td class="num">${r.qty}${esc(r.item.단위)}</td>${cells}<td class="num strong">${(r.min * r.qty).toLocaleString("ko-KR")}</td></tr>`;
    }).join("") || `<tr><td colspan="${SUPS.length + 3}" class="empty">주문에 넣은 품목이 없어요.</td></tr>`;
    $("price-foot").innerHTML = `
      <tr><th scope="row" colspan="2">한 곳에서 모두 살 때</th>${SUPS.map((s) => `<td class="num ${s === sum.cheapestSingle ? "strong" : ""}">${L.won(sum.single[s])}</td>`).join("")}<td></td></tr>
      <tr class="row-best"><th scope="row" colspan="2">품목마다 최저가로 나눠 살 때</th>${SUPS.map((s) => `<td class="num">${sum.mixBySup[s] ? L.won(sum.mixBySup[s]) : "—"}</td>`).join("")}<td class="num strong">${L.won(sum.mixTotal)}</td></tr>`;
    $("price-note").textContent =
      `매입가는 가상 데이터입니다. C 온라인도매몰은 5만 원 미만 주문 시 배송비 3,000원을 더했습니다${sum.mixShip ? "(나눠 사기에 포함됨)" : ""}. ` +
      `가장 비싼 한 곳(${sum.priciestSingle})에서 모두 사는 것보다 ${L.won(sum.saveVsPriciest)} 아낄 수 있어요. 직접 가야 하는 곳이 늘어나는 수고는 사장님이 판단해 주세요.`;

    const risk = state.rows.filter((r) => r.stockoutRisk).length;
    const kpis = [
      { k: "주문할 품목", v: act.length, u: "개", d: `전체 ${state.rows.length}개 중` },
      { k: "예상 주문 금액", v: Math.round(sum.mixTotal).toLocaleString("ko-KR"), u: "원", d: "최저가로 나눠 살 때" },
      { k: "아끼는 금액", v: Math.round(sum.saveVsPriciest).toLocaleString("ko-KR"), u: "원", d: "가장 비싼 한 곳 대비" },
      { k: "품절 위험", v: risk, u: "개", d: "재고 < 내일 예상", risk: risk > 0 },
    ];
    $("kpis").innerHTML = kpis.map((x) => `<li class="kpi ${x.risk ? "kpi--risk" : ""}"><span class="kpi__k">${x.k}</span><span class="kpi__v">${x.v}<small>${x.u}</small></span><span class="kpi__d">${x.d}</span></li>`).join("");
    $("headline").textContent = L.headline(state.ctx, act, sum);
  }

  const WHY_FIRST = 6;
  let whyAll = false;
  function renderWhy() {
    // 품절 위험 → 신선품 → 나머지 순서로 보여 줍니다.
    const rank = (r) => (r.stockoutRisk ? 0 : r.perishable ? 1 : 2);
    const list = state.orders.slice().sort((a, b) => rank(a) - rank(b));
    const shown = whyAll ? list : list.slice(0, WHY_FIRST);
    $("why").innerHTML = shown.map((r) => {
      const lines = L.explain(r, state.ctx);
      const tag = r.stockoutRisk ? '<span class="badge badge--risk">품절 위험</span> ' : "";
      return `<li class="why__item"><h3><span class="why__name">${tag}${esc(r.item.품목명)}</span> <span>${r.qty}${esc(r.item.단위)} 추천</span></h3><p>${lines.map(esc).join(" ")}</p></li>`;
    }).join("");
    const btn = $("why-more");
    const rest = list.length - WHY_FIRST;
    btn.hidden = rest <= 0;
    btn.textContent = whyAll ? "접기" : `나머지 ${rest}개 품목 이유 더 보기`;
    btn.setAttribute("aria-expanded", String(whyAll));
  }
  $("why-more").addEventListener("click", () => { whyAll = !whyAll; renderWhy(); });

  function recalc() {
    const ctx = ctxNow();
    const res = L.run(data, ctx);
    state = { ctx, rows: res.rows, orders: res.orders, include: {}, qty: {} };
    res.orders.forEach((r) => { state.include[r.item.품목ID] = true; state.qty[r.item.품목ID] = r.qty; });
    $("confirm").checked = false;
    $("copy").disabled = true;
    renderForecast(res.rows);
    renderOrders();
    renderPriceAndKpis();
    renderWhy();
  }

  // 이벤트
  ["weekday", "weather", "event"].forEach((id) => $(id).addEventListener("change", recalc));
  $("order-body").addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset.inc) {
      state.include[t.dataset.inc] = t.checked;
      t.closest("tr").classList.toggle("is-off", !t.checked);
    }
    if (t.dataset.qty) state.qty[t.dataset.qty] = Math.max(0, Math.round(Number(t.value) || 0));
    renderPriceAndKpis();
  });
  $("confirm").addEventListener("change", (e) => ($("copy").disabled = !e.target.checked));

  function toast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast.t);
    toast.t = setTimeout(() => el.classList.remove("show"), 2400);
  }

  $("copy").addEventListener("click", async () => {
    const act = activeOrders();
    const by = {};
    act.forEach((r) => (by[r.best] ||= []).push(`${r.item.품목명} ${r.qty}${r.item.단위}`));
    const text = Object.entries(by).map(([s, list]) => `[${s}]\n` + list.join("\n")).join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      toast("공급처별 주문 문자를 복사했어요. 문자·카톡에 붙여 넣으세요.");
    } catch {
      window.prompt("아래 내용을 복사해 주세요.", text);
    }
  });

  recalc();
})();
