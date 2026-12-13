// 시연 영상 녹화 스크립트
// 대시보드를 자동으로 조작하며 화면을 프레임으로 저장한 뒤, ffmpeg로 MP4(1920x1080)를 만듭니다.
// 실행: FFMPEG=/path/to/ffmpeg node tools/record_demo.js
// 결과: video/demo.mp4
// 화면 속 자막·커서는 녹화용으로만 덧씌운 것이며, 대시보드 기능 자체는 index.html 그대로입니다.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const FFMPEG = process.env.FFMPEG || "ffmpeg";
const TMP = path.join(ROOT, "video", ".frames");
const OUT = path.join(ROOT, "video", "demo.mp4");
const W = 1600, H = 900, SCALE = 1.2; // 1920x1080

const OVERLAY_CSS = `
#demo-cap{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:9999;max-width:1180px;
  background:rgba(24,33,43,.94);color:#fff;border-radius:16px;padding:16px 26px;font:600 23px/1.5 "Pretendard Variable",Pretendard,sans-serif;
  box-shadow:0 10px 30px rgba(0,0,0,.25);text-align:center;word-break:keep-all;transition:opacity .25s}
#demo-cap b{color:#9fe0bf}
#demo-cur{position:fixed;left:0;top:0;width:26px;height:26px;z-index:10000;pointer-events:none;
  background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='26' height='26'%3E%3Cpath d='M3 2l18 10-8 2-4 8z' fill='%2318212b' stroke='white' stroke-width='2' stroke-linejoin='round'/%3E%3C/svg%3E") no-repeat}
#demo-cur.click::after{content:"";position:absolute;left:-12px;top:-12px;width:28px;height:28px;border-radius:50%;border:3px solid #17694a;animation:ping .45s ease-out}
@keyframes ping{from{transform:scale(.3);opacity:1}to{transform:scale(1.4);opacity:0}}
.demo-focus{outline:4px solid #f0a92e !important;outline-offset:4px;border-radius:14px}
#demo-card{position:fixed;inset:0;z-index:10001;background:#18212b;color:#fff;display:flex;flex-direction:column;justify-content:center;
  padding:0 140px;font-family:"Pretendard Variable",Pretendard,sans-serif;transition:opacity .4s}
#demo-card .ey{font:700 24px Paperlogy,sans-serif;color:#9fe0bf;margin:0 0 14px}
#demo-card h1{font:800 64px/1.25 Paperlogy,sans-serif;margin:0 0 22px;letter-spacing:-.01em}
#demo-card p{font-size:26px;line-height:1.6;color:#d4d9df;margin:6px 0}
#demo-card .flow{display:flex;gap:14px;align-items:center;margin:18px 0 26px;font:700 28px Paperlogy,sans-serif}
#demo-card .flow span{background:rgba(255,255,255,.1);border-radius:12px;padding:10px 18px}
#demo-card .flow i{font-style:normal;color:#9fe0bf}
#demo-card .note{font-size:20px;color:#ffd98a;margin-top:26px}
`;

(async () => {
  fs.rmSync(TMP, { recursive: true, force: true });
  fs.mkdirSync(TMP, { recursive: true });

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.dismiss());
  await page.goto("file://" + path.join(ROOT, "index.html"), { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: OVERLAY_CSS });
  await page.evaluate(() => {
    const cap = document.createElement("div"); cap.id = "demo-cap"; cap.style.opacity = 0; document.body.appendChild(cap);
    const cur = document.createElement("div"); cur.id = "demo-cur"; cur.style.transform = "translate(800px,450px)"; document.body.appendChild(cur);
    document.addEventListener("mousemove", (e) => (cur.style.transform = `translate(${e.clientX}px,${e.clientY}px)`), true);
  });

  // 프레임 수집 (CDP 화면 전송)
  const cdp = await ctx.newCDPSession(page);
  const frames = [];
  cdp.on("Page.screencastFrame", async (f) => {
    frames.push({ t: f.metadata.timestamp, data: f.data });
    await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });

  const wait = (ms) => page.waitForTimeout(ms);
  let mouse = { x: 800, y: 450 };
  async function moveTo(x, y, ms = 700) {
    const steps = Math.max(8, Math.round(ms / 25));
    await page.mouse.move(x, y, { steps });
    mouse = { x, y };
  }
  async function moveToEl(sel, dx = 0.5, dy = 0.5) {
    const loc = page.locator(sel).first();
    await loc.scrollIntoViewIfNeeded();
    const b = await loc.boundingBox();
    await moveTo(b.x + b.width * dx, b.y + b.height * dy);
    return loc;
  }
  async function click(sel) {
    const loc = await moveToEl(sel);
    await page.evaluate(() => { const c = document.getElementById("demo-cur"); c.classList.remove("click"); void c.offsetWidth; c.classList.add("click"); });
    await loc.click();
  }
  const caption = (html) => page.evaluate((h) => { const c = document.getElementById("demo-cap"); c.innerHTML = h; c.style.opacity = h ? 1 : 0; }, html);
  const focus = (sel) => page.evaluate((s) => {
    document.querySelectorAll(".demo-focus").forEach((e) => e.classList.remove("demo-focus"));
    if (s) document.querySelector(s).classList.add("demo-focus");
  }, sel);
  const scrollTo = async (sel, offset = 90) => {
    await page.evaluate(([s, o]) => {
      const y = s ? document.querySelector(s).getBoundingClientRect().top + scrollY - o : 0;
      scrollTo({ top: y, behavior: "smooth" });
    }, [sel, offset]);
    await wait(900);
  };
  const card = (html) => page.evaluate((h) => {
    let c = document.getElementById("demo-card");
    if (!h) { if (c) { c.style.opacity = 0; setTimeout(() => c.remove(), 450); } return; }
    if (!c) { c = document.createElement("div"); c.id = "demo-card"; document.body.appendChild(c); }
    c.innerHTML = h; c.style.opacity = 1;
  }, html);

  // ── 시나리오 ──────────────────────────────────────────
  await card(`<p class="ey">세종·부산 생활상권 AI 서비스 · 시연 영상</p>
    <h1>동네 슈퍼 AI 발주 도우미</h1>
    <p>오늘 <b>뭘</b>, <b>얼마나</b>, <b>어디서</b> 사면 좋을지 알려 드려요.</p>
    <div class="flow"><span>영수증 데이터</span><i>→</i><span>수요 예측</span><i>→</i><span>발주 리스트</span><i>→</i><span>가격 비교</span><i>→</i><span>사장님 확인</span></div>
    <p class="note">가상의 가게 1곳 · 14일치 샘플 데이터 · 규칙 기반 계산(외부 AI API 미사용)</p>`);
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, everyNthFrame: 1 });
  await wait(4500);
  await card(null);
  await wait(500);

  await caption("내일 <b>무엇을, 얼마나, 어디서</b> 살지 한 화면에 보여 줍니다. 위에 한 줄 요약과 핵심 숫자가 있어요.");
  await focus(".summary");
  await moveToEl("#headline", 0.3, 0.5);
  await wait(4200);

  await caption("<b>① 수요 예측</b> 지난 14일 판매량에 요일·날씨·행사를 반영해 품목별 내일 판매량을 계산합니다.");
  await focus(".card--fc");
  await scrollTo(".card--fc");
  await moveToEl("#fc-body tr:nth-child(10) .bar");
  await wait(4500);

  await scrollTo(null);
  await focus(".controls");
  await caption("날씨를 <b>한파</b>로 바꿔 볼게요.");
  await click("#weather");
  await wait(600);
  await page.selectOption("#weather", "한파");
  await wait(1400);
  await caption("한파에는 <b>라면·즉석밥·냉동만두</b> 예상이 늘고, <b>아이스크림·음료</b>는 줄어듭니다.");
  await focus(".card--fc");
  await scrollTo(".card--fc");
  await moveToEl("#fc-body tr:nth-child(19) .chips");
  await wait(4300);

  await scrollTo(null);
  await focus(".controls");
  await caption("행사에 <b>연말 모임</b>을 고르면 맥주·소주·과자 예상이 올라갑니다.");
  await click("#event");
  await wait(500);
  await page.selectOption("#event", "연말 모임");
  await wait(1500);
  await focus(".card--fc");
  await scrollTo("#fc-body tr:nth-child(14)", 260);
  await moveToEl("#fc-body tr:nth-child(16) .chips");
  await wait(3800);

  await caption("<b>② 오늘 주문할 것</b> 재고와 예상 판매량을 비교해 주문 수량을 정하고, 품절 위험을 표시합니다.");
  await focus(".card--order");
  await scrollTo(".card--order");
  await moveToEl("#order-body tr:nth-child(2) .badge");
  await wait(4300);

  await caption("사장님이 체크를 빼거나 수량을 고치면 <b>주문 금액이 바로 다시 계산</b>됩니다.");
  await click("#order-body tr:nth-child(4) input[type=checkbox]");
  await wait(1200);
  await click("#order-body tr:nth-child(1) .qty");
  await page.fill("#order-body tr:nth-child(1) .qty", "12");
  await page.dispatchEvent("#order-body tr:nth-child(1) .qty", "change");
  await wait(2800);

  await caption("<b>③ 공급처 가격 비교</b> 같은 상품을 공급처 3곳 가격으로 비교하고 <b>최저가</b>를 표시합니다. (가격은 가상 데이터)");
  await focus(".card--price");
  await scrollTo(".card--price");
  await moveToEl("#price-body tr:nth-child(3) .is-best");
  await wait(4300);
  await caption("한 곳에서 다 살 때와 <b>품목마다 최저가로 나눠 살 때</b>의 합계를 함께 보여 줍니다.");
  await moveToEl("#price-foot .row-best td:last-child");
  await wait(4000);

  await caption("<b>④ 왜 이만큼 주문하나요?</b> 품목마다 이유를 사장님 눈높이의 쉬운 문장으로 설명합니다.");
  await focus(".card--why");
  await scrollTo(".card--why");
  await moveToEl(".why__item:nth-child(1) p", 0.4, 0.5);
  await wait(5200);
  await click("#why-more");
  await wait(2200);

  await caption("확인을 누르면 <b>공급처별 주문 문자</b>를 복사해 문자·카톡으로 바로 보낼 수 있습니다.");
  await focus(".card--order");
  await scrollTo(".card--order .card__foot", 500);
  await click("#confirm");
  await wait(900);
  await click("#copy");
  await caption(""); // 아래쪽 "복사했어요" 안내가 가려지지 않도록 자막을 잠시 숨김
  await wait(3000);

  await caption("");
  await focus(null);
  await card(`<p class="ey">다음 단계</p>
    <h1>세종에서 작게 시작해,<br>숫자로 확인하고 부산으로</h1>
    <div class="flow"><span>세종 시범 3개월</span><i>→</i><span>폐기율·품절률·발주 시간 검증</span><i>→</i><span>부산 확산</span></div>
    <p>직접 써 보기: <b>syseo0107.github.io/supermarket-ai-helper</b></p>
    <p class="note">영상 속 모든 수치는 샘플 데이터 기준이며 실제 가게의 성과가 아닙니다.</p>`);
  await wait(5500);

  const tEnd = Date.now() / 1000; // 화면이 멈춰 있으면 프레임이 오지 않으므로 마지막 장면 길이를 직접 계산
  await cdp.send("Page.stopScreencast");
  await browser.close();

  // ── 프레임 → MP4 (30fps 고정) ───────────────────────────
  frames.sort((a, b) => a.t - b.t);
  const list = [];
  frames.forEach((f, i) => {
    const name = `f${String(i).padStart(5, "0")}.jpg`;
    fs.writeFileSync(path.join(TMP, name), Buffer.from(f.data, "base64"));
    const next = frames[i + 1] ? frames[i + 1].t : Math.max(tEnd, f.t + 1);
    list.push(`file '${name}'`, `duration ${Math.max(0.001, next - f.t).toFixed(4)}`);
  });
  list.push(`file 'f${String(frames.length - 1).padStart(5, "0")}.jpg'`);
  fs.writeFileSync(path.join(TMP, "list.txt"), list.join("\n"));
  execFileSync(FFMPEG, ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", path.join(TMP, "list.txt"),
    "-vf", "scale=1920:1080:flags=lanczos:out_range=tv,format=yuv420p", "-r", "30", "-c:v", "libx264", "-preset", "slow", "-crf", "20",
    "-color_range", "tv", "-movflags", "+faststart", OUT]);
  fs.rmSync(TMP, { recursive: true, force: true });
  const dur = Math.max(tEnd, frames[frames.length - 1].t + 1) - frames[0].t;
  console.log(`저장: video/demo.mp4 · 프레임 ${frames.length}개 · 약 ${dur.toFixed(1)}초`);
})();
