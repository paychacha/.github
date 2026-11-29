// Draws the payment map shown on the organization profile and in the Payments Registry README:
// assets/payment-map-en.png and assets/payment-map-zh.png.
//
//   node tools/payment-map/make.mjs --logos <folder of <method id>.<svg|png|webp|jpg>> \
//        [--registry <registry.json: a path or an address>] [--playwright <folder with node_modules/playwright>]
//
// The data is the published registry.json of github.com/paychacha/payments-registry. The logos are
// not in either repository: they come from paychacha.com's own files (its public/payment-logos/).
// Playwright draws the page with the Chrome installed on this computer.
//
// Which methods are drawn, by rule and not by hand:
//   - a method belongs to the region that holds most of its payer countries (to each of them on a
//     tie); a method used worldwide goes in the first row;
//   - in each region, the methods the most providers in the registry support, PER_REGION at most,
//     each supported by at least MIN_PROVIDERS. A region with none is not drawn.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PER_REGION = 14;
const MIN_PROVIDERS = 2;
const REGISTRY = "https://raw.githubusercontent.com/paychacha/payments-registry/dist/registry.json";

const REGIONS = [
  ["Greater China", "中国内地与港澳台", "CN HK MO TW"],
  ["Japan & Korea", "日本与韩国", "JP KR"],
  ["Southeast Asia", "东南亚", "SG MY TH ID PH VN KH LA MM BN"],
  ["South Asia", "南亚", "IN PK BD LK NP"],
  ["Europe", "欧洲", "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE NO CH GB IS LI AD BA RS AL MK ME MD UA BY GI MC SM"],
  ["North America", "北美", "US CA"],
  ["Latin America", "拉丁美洲", "MX BR AR CL CO PE UY PY BO EC VE CR PA GT SV HN NI DO PR JM TT"],
  ["Middle East", "中东", "AE SA QA KW BH OM JO LB IL TR IQ"],
  ["Africa", "非洲", "EG NG KE ZA GH TZ UG RW SN CI CM MA TN DZ ET ZM MZ ML BF BJ TG NE GA CD CG TD MW ZW BW NA MG MU"],
  ["Russia & Central Asia", "俄罗斯与中亚", "RU KZ UZ KG TJ AM AZ GE MN"],
  ["Oceania", "大洋洲", "AU NZ"],
];
// The registry's eleven types, drawn as five groups.
const GROUPS = [
  ["card", "Cards", "银行卡", "#e4ecfb", "#234f9e", ["card"]],
  ["wallet", "Wallets", "电子钱包", "#e1f2e4", "#1f6a38", ["wallet", "carrier_billing", "stablecoin"]],
  ["bank", "Bank payments", "银行转账与实时支付", "#ece6f9", "#5637a3", ["real_time_payment", "bank_redirect", "bank_transfer", "bank_debit"]],
  ["bnpl", "Buy now, pay later", "先买后付", "#fde4eb", "#a3304c", ["bnpl"]],
  ["cash", "Cash & vouchers", "现金与预付券", "#fcefd8", "#855709", ["cash_voucher", "prepaid_voucher"]],
];
const TEXT = {
  en: {
    title: "Payment methods around the world",
    lead: (n, p) => `${n} payment methods by region: in each region, the ones supported by the most payment providers. Drawn from an open registry of ${p.methods} methods and ${p.providers} providers.`,
    world: "Worldwide",
    many: (n) => `${n} countries`,
    foot: (day) => `Data: Payments Registry, ${day}, CC BY 4.0 · github.com/paychacha/payments-registry\nLogos and brand names belong to their owners and are shown only to identify each payment method.`,
  },
  zh: {
    title: "全球支付方式地图",
    lead: (n, p) => `按地区列出 ${n} 个支付方式：每个地区里，支持的支付服务商最多的那些。数据来自开放的登记册，共 ${p.methods} 个支付方式、${p.providers} 家服务商。`,
    world: "全球通用",
    many: (n) => `${n} 国`,
    foot: (day) => `数据：Payments Registry，${day}，CC BY 4.0 · github.com/paychacha/payments-registry\n各 logo 和品牌名称归其权利人所有，仅用于指明支付方式。`,
  },
};

const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, word, i, all) => (word.startsWith("--") ? [...pairs, [word.slice(2), all[i + 1]]] : pairs), []));
if (!args.logos) throw new Error("--logos <folder> is required: the folder of <method id>.<svg|png|webp|jpg> files");
const here = dirname(fileURLToPath(import.meta.url));
const source = args.registry || REGISTRY;
const registry = /^https:/.test(source) ? await (await fetch(source)).json() : JSON.parse(readFileSync(source, "utf8"));
if (registry.schema_version !== 1) throw new Error(`registry.json has schema_version ${registry.schema_version}; this script reads version 1`);

// Files in the logo folder that are not the method's own mark (a generic bank or phone drawing a
// provider's page used for it) or are too small to draw. These methods get their initials.
const NOT_A_LOGO = new Set([
  "netbanking", "online-banking-finland", "pre-authorized-debits", "thailand-online-banking",
  "philippines-online-banking", "japan-bank-transfer", "meeza-digital-network", "rcs-store-card", "usdc",
]);
const MIME = { ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg" };
const logos = {};
for (const file of readdirSync(args.logos)) {
  const type = MIME[extname(file)];
  if (type && !NOT_A_LOGO.has(file.slice(0, -extname(file).length))) logos[file.slice(0, -extname(file).length)] = `data:${type};base64,${readFileSync(join(args.logos, file)).toString("base64")}`;
}

const escape = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const supported = {};
for (const provider of registry.providers) for (const row of provider.coverage) supported[row.method] = (supported[row.method] || 0) + 1;
const regionOf = Object.fromEntries(REGIONS.flatMap(([name, , codes], i) => codes.split(" ").map((code) => [code, i])));
const rows = [[], ...REGIONS.map(() => [])];
for (const method of registry.methods) {
  if ((supported[method.id] || 0) < MIN_PROVIDERS) continue;
  if (method.global) rows[0].push(method);
  else if (method.countries) {
    const votes = REGIONS.map(() => 0);
    for (const code of method.countries) if (code in regionOf) votes[regionOf[code]] += 1;
    const most = Math.max(...votes);
    if (most > 0) votes.forEach((n, i) => n === most && rows[i + 1].push(method));
  }
}
const byReach = (a, b) => supported[b.id] - supported[a.id] || a.name.localeCompare(b.name, "en");
const drawn = rows.map((methods) => methods.sort(byReach).slice(0, PER_REGION));
const groupOf = (type) => GROUPS.find((group) => group[5].includes(type));
const count = new Set(drawn.flat().map((m) => m.id)).size;

function page(lang) {
  const t = TEXT[lang];
  const label = (i) => (i === 0 ? t.world : REGIONS[i - 1][lang === "zh" ? 1 : 0]);
  const chip = (method) => {
    const [, , , background, ink] = groupOf(method.type);
    const where = method.global ? "" : method.countries.length <= 2 ? method.countries.join(" ") : t.many(method.countries.length);
    const mark = logos[method.id] ? `<img src="${logos[method.id]}" alt="">` : `<b>${escape(method.name.slice(0, 1).toUpperCase())}</b>`;
    return `<span class="chip" style="background:${background};color:${ink}"><span class="mark">${mark}</span>${escape(method.name)}${where ? `<small>${escape(where)}</small>` : ""}</span>`;
  };
  const used = new Set(drawn.flat().map((m) => groupOf(m.type)[0]));
  return `<!doctype html><meta charset="utf8"><style>
*{box-sizing:border-box;margin:0}
body{width:1280px;padding:56px 56px 44px;background:#f6f8f3;color:#1d2b22;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans","Helvetica Neue",Arial,sans-serif}
.logo{font-weight:700;font-size:30px;letter-spacing:-.025em}.cha{position:relative;color:#2f7d3a}
.cha svg{position:absolute;right:-.08em;top:.06em;width:.38em;height:.38em;fill:#4a9a2e}.cha path+path{fill:none;stroke:#fff;stroke-width:1.6;stroke-linecap:round}
h1{font-size:56px;font-weight:750;letter-spacing:-.03em;line-height:1.1;margin-top:22px}
.lead{font-size:22px;line-height:1.45;color:#3d4a41;margin-top:14px;max-width:1080px}
.legend{margin:26px 0 22px}.legend span{display:inline-block;font-size:18px;font-weight:600;padding:7px 14px;border-radius:9px;margin-right:10px}
.row{display:flex;background:#fff;border-radius:16px;padding:10px;margin-top:12px}
.where{flex:0 0 214px;display:flex;align-items:center;padding:0 18px;background:#eef2eb;border-radius:10px;font-size:21px;font-weight:700;line-height:1.25}
.chips{flex:1;display:flex;flex-wrap:wrap;gap:8px;padding:4px 4px 4px 14px}
.chip{display:inline-flex;align-items:center;height:42px;padding:0 13px 0 6px;border-radius:10px;font-size:19px;font-weight:600;white-space:nowrap}
.mark{flex:none;min-width:30px;height:30px;padding:0 4px;margin-right:9px;border-radius:7px;background:#fff;display:inline-flex;align-items:center;justify-content:center;overflow:hidden}
.mark img{max-width:60px;max-height:22px}.mark b{font-size:15px}
.chip small{font-size:13px;font-weight:500;color:#5d675f;margin-left:8px;letter-spacing:.02em}
.foot{font-size:17px;line-height:1.6;color:#5d675f;margin-top:26px;white-space:pre-line}
</style>
<div class="logo">pay<span class="cha">chacha<svg viewBox="0 0 24 24"><path d="M3 21C3 10 10 3 22 2c-1 12-8 19-19 19Z"/><path d="M4 20 16 8"/></svg></span></div>
<h1>${escape(t.title)}</h1>
<p class="lead">${escape(t.lead(count, registry.counts))}</p>
<div class="legend">${GROUPS.filter((g) => used.has(g[0])).map(([, en, zh, background, ink]) => `<span style="background:${background};color:${ink}">${escape(lang === "zh" ? zh : en)}</span>`).join("")}</div>
${drawn.map((methods, i) => (methods.length ? `<div class="row"><div class="where">${escape(label(i))}</div><div class="chips">${methods.map(chip).join("")}</div></div>` : "")).join("\n")}
<p class="foot">${escape(t.foot(registry.updated || "local build"))}</p>`;
}

// Runs in the page. Many of the files carry a wide empty margin or a white plate around the mark:
// each picture is cut down to the part that is drawn, so that a wordmark is readable at this size.
async function trim() {
  for (const image of [...document.images]) {
    try {
      await image.decode();
      const width = image.naturalWidth || 300, height = image.naturalHeight || 150;
      const scale = 480 / Math.max(width, height);
      const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(width * scale), height: Math.round(height * scale) });
      const pen = canvas.getContext("2d");
      pen.drawImage(image, 0, 0, canvas.width, canvas.height);
      const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
      let left = canvas.width, top = canvas.height, right = -1, bottom = -1;
      for (let y = 0; y < canvas.height; y++)
        for (let x = 0; x < canvas.width; x++) {
          const i = (y * canvas.width + x) * 4;
          if (data[i + 3] > 24 && !(data[i] > 243 && data[i + 1] > 243 && data[i + 2] > 243)) {
            if (x < left) left = x;
            if (x > right) right = x;
            if (y < top) top = y;
            if (y > bottom) bottom = y;
          }
        }
      if (right < left || bottom < top) continue; // nothing but white: leave the picture as it is
      const cut = Object.assign(document.createElement("canvas"), { width: right - left + 1, height: bottom - top + 1 });
      cut.getContext("2d").drawImage(canvas, left, top, cut.width, cut.height, 0, 0, cut.width, cut.height);
      image.src = cut.toDataURL("image/png");
      await image.decode();
    } catch {
      // a picture that cannot be read stays as it is
    }
  }
}

const require = createRequire(resolve(args.playwright || process.cwd(), "package.json"));
const { chromium } = require("playwright");
const out = resolve(here, "../../assets");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
for (const lang of ["en", "zh"]) {
  const tab = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5 });
  await tab.setContent(page(lang));
  await tab.evaluate(trim);
  await tab.screenshot({ path: join(out, `payment-map-${lang}.png`), fullPage: true });
  await tab.close();
}
await browser.close();
writeFileSync(join(here, "drawn.json"), JSON.stringify({ registry_commit: registry.commit, updated: registry.updated, rows: drawn.map((methods, i) => [i === 0 ? "Worldwide" : REGIONS[i - 1][0], methods.map((m) => m.id)]).filter(([, ids]) => ids.length) }, null, 1) + "\n");
console.log(`${count} methods in ${drawn.filter((methods) => methods.length).length} rows; without a logo: ${drawn.flat().filter((m) => !logos[m.id]).map((m) => m.id).join(", ") || "none"}`);
