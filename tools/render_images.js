// 참고 이미지 3장을 PNG로 만듭니다. (Node.js + Playwright 필요: npm i playwright && npx playwright install chromium)
// 실행: node tools/render_images.js
// 결과: images/01-service-flow.png, images/02-dashboard.png, images/03-roadmap.png (가로 3200px = 1600px x 2배 선명도)
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const url = (p) => "file://" + path.join(ROOT, p);

(async () => {
  const browser = await chromium.launch();
  const jobs = [
    { src: "tools/figures/flow.html", out: "images/01-service-flow.png", sel: ".frame" },
    { src: "index.html", out: "images/02-dashboard.png", full: true },
    { src: "tools/figures/roadmap.html", out: "images/03-roadmap.png", sel: ".frame" },
  ];
  for (const j of jobs) {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
    await page.goto(url(j.src), { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    const fonts = await page.evaluate(() => [...new Set([...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family))]);
    if (!fonts.some((f) => f.includes("Paperlogy")) || !fonts.some((f) => f.includes("Pretendard")))
      throw new Error(`${j.src}: 서체가 로드되지 않았습니다 (${fonts.join(", ")}). 인터넷 연결을 확인하세요.`);
    if (j.full) await page.screenshot({ path: path.join(ROOT, j.out), fullPage: true });
    else await page.locator(j.sel).screenshot({ path: path.join(ROOT, j.out) });
    console.log("저장:", j.out);
    await page.close();
  }
  await browser.close();
})();
