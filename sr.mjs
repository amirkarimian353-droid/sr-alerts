// sr.mjs — اعلام نواحی حمایت و مقاومت به تلگرام
// اجرا: node sr.mjs   (متغیرهای محیطی: TG_TOKEN و TG_CHAT؛ اختیاری: REPORT=XAU یا all)
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

// ===== تنظیمات (می‌توانی مستقیم در GitHub ویرایش کنی) =====
export const CONFIG = {
  symbols: [
    { id: 'XAU', name: 'طلا', y: ['XAUUSD=X', 'GC=F'] },
    { id: 'XAG', name: 'نقره', y: ['XAGUSD=X', 'SI=F'] },
    { id: 'XPT', name: 'پلاتین', y: ['PL=F'] },
    { id: 'XPD', name: 'پالادیوم', y: ['PA=F'] },
    { id: 'HG', name: 'مس', y: ['HG=F'] },
    { id: 'EURUSD', name: 'یورو/دلار', y: ['EURUSD=X'] },
    { id: 'GBPUSD', name: 'پوند/دلار', y: ['GBPUSD=X'] },
    { id: 'USDJPY', name: 'دلار/ین', y: ['JPY=X'] },
    { id: 'AUDUSD', name: 'دلار استرالیا/دلار', y: ['AUDUSD=X'] },
    { id: 'USDCAD', name: 'دلار/دلار کانادا', y: ['CAD=X'] },
    { id: 'USDCHF', name: 'دلار/فرانک', y: ['CHF=X'] },
    { id: 'NZDUSD', name: 'دلار نیوزیلند/دلار', y: ['NZDUSD=X'] },
    { id: 'BTC', name: 'بیت‌کوین', y: ['BTC-USD'] },
    { id: 'ETH', name: 'اتریوم', y: ['ETH-USD'] },
    { id: 'BNB', name: 'بایننس‌کوین', y: ['BNB-USD'] },
    { id: 'SOL', name: 'سولانا', y: ['SOL-USD'] },
    { id: 'XRP', name: 'ریپل', y: ['XRP-USD'] },
  ],
  timeframes: ['15m', '1h', '4h', '1d', '1w'],
  pivot: { '15m': 5, '1h': 5, '4h': 4, '1d': 4, '1w': 3 },          // تعداد کندل چپ و راست برای تایید پیوت
  lookback: { '15m': 700, '1h': 700, '4h': 500, '1d': 500, '1w': 300 },
  minTouches: { '15m': 4, '1h': 3, '4h': 2, '1d': 2, '1w': 2 },     // حداقل برخورد برای ناحیه
  tolAtr: 0.5,        // پیوت‌هایی که تا این فاصله (برحسب ATR) از هم باشند یک ناحیه می‌شوند
  nearAtr: 0.3,       // فاصله‌ی «نزدیک شدن»
  breakAtr: 0.1,      // حاشیه‌ی تایید شکست
  minWidthAtr: 0.15,  // حداقل پهنای ناحیه
  cooldownHours: { '15m': 3, '1h': 8, '4h': 24, '1d': 72, '1w': 336 },
  maxEventsPerSymbol: 6,
  maxMessages: 30,
  staleHours: 2,      // اگر آخرین کندل ۱۵ دقیقه‌ای قدیمی‌تر از این باشد (بازار بسته)، اعلامی نمی‌دهیم
};

const TFMS = { '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 86400000, '1w': 604800000 };
const TFFA = { '15m': '۱۵ دقیقه', '1h': '۱ ساعته', '4h': '۴ ساعته', '1d': 'روزانه', '1w': 'هفتگی' };
const YIV = { '15m': ['15m', '60d'], '1h': ['60m', '730d'], '1d': ['1d', '5y'], '1w': ['1wk', '10y'] };

// ===== داده =====
export async function fetchYahoo(sym, tf, fetchFn = globalThis.fetch) {
  const [iv, range] = YIV[tf];
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=${iv}&range=${range}&includePrePost=false`;
  const r = await fetchFn(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  const res = j.chart && j.chart.result && j.chart.result[0];
  if (!res) throw new Error((j.chart && j.chart.error && j.chart.error.description) || 'no data');
  const ts = res.timestamp || [], q = (res.indicators && res.indicators.quote && res.indicators.quote[0]) || {};
  const out = [];
  for (let i = 0; i < ts.length; i++) {
    const o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i];
    if ([o, h, l, c].some(v => v == null || !isFinite(v))) continue;
    out.push({ t: ts[i] * 1000, o, h, l, c });
  }
  return out;
}
async function getSeries(sym, tf, fetchFn) {
  let last = new Error('no source');
  for (const y of [].concat(sym.y)) {
    try { const cd = await fetchYahoo(y, tf, fetchFn); if (cd.length > 40) return cd; last = new Error(y + ': too few candles'); }
    catch (e) { last = new Error(y + ': ' + e.message); }
  }
  throw last;
}

export const closedOnly = (cd, ms, now) => cd.filter(x => x.t + ms <= now);
export function resample(cd, ms) {
  const out = []; let cur = null;
  for (const x of cd) {
    const b = Math.floor(x.t / ms) * ms;
    if (!cur || cur.t !== b) { cur = { t: b, o: x.o, h: x.h, l: x.l, c: x.c }; out.push(cur); }
    else { cur.h = Math.max(cur.h, x.h); cur.l = Math.min(cur.l, x.l); cur.c = x.c; }
  }
  return out;
}

// ===== موتور ناحیه‌ها =====
export function atrLast(cd, n = 14) {
  const s = cd.length; if (s < n + 1) return NaN;
  let sum = 0;
  for (let i = s - n; i < s; i++) { const pc = cd[i - 1].c; sum += Math.max(cd[i].h - cd[i].l, Math.abs(cd[i].h - pc), Math.abs(cd[i].l - pc)); }
  return sum / n;
}
export function pivots(cd, k) {   // فقط پیوت‌های تاییدشده: k کندل بعد از پیوت هم دیده شده
  const out = [];
  for (let i = k; i < cd.length - k; i++) {
    let ph = true, pl = true;
    for (let j = 1; j <= k; j++) {
      if (cd[i - j].h >= cd[i].h || cd[i + j].h > cd[i].h) ph = false;
      if (cd[i - j].l <= cd[i].l || cd[i + j].l < cd[i].l) pl = false;
    }
    if (ph) out.push({ i, p: cd[i].h, t: cd[i].t, type: 'H' });
    if (pl) out.push({ i, p: cd[i].l, t: cd[i].t, type: 'L' });
  }
  return out;
}
export function zonesOf(cd, tf, cfg = CONFIG) {
  const x = cd.slice(-cfg.lookback[tf]), atr = atrLast(x), k = cfg.pivot[tf];
  if (!(atr > 0) || x.length < 2 * k + 20) return { atr, zones: [] };
  const pv = pivots(x, k).sort((a, b) => a.p - b.p), tol = cfg.tolAtr * atr, cl = [];
  let cur = null;
  for (const p of pv) {
    if (cur && p.p - cur.min <= tol) { cur.pts.push(p); cur.max = p.p; }
    else { cur = { min: p.p, max: p.p, pts: [p] }; cl.push(cur); }
  }
  const mw = cfg.minWidthAtr * atr;
  const zones = cl.filter(c => c.pts.length >= cfg.minTouches[tf]).map(c => {
    const ctr = c.pts.reduce((a, q) => a + q.p, 0) / c.pts.length;
    let lo = c.min, hi = c.max;
    if (hi - lo < mw) { lo = ctr - mw / 2; hi = ctr + mw / 2; }
    return { tf, lo, hi, center: ctr, touches: c.pts.length, lastT: Math.max(...c.pts.map(q => q.t)), atr };
  });
  return { atr, zones };
}
const overlaps = (a, b, pad) => a.lo - pad <= b.hi + pad && b.lo - pad <= a.hi + pad;

export function detect(ctx, cfg = CONFIG) {
  const ev = [];
  for (const tf of cfg.timeframes) {
    const Z = ctx.zonesByTf[tf]; if (!Z) continue;
    for (const z of Z.zones) {
      const near = cfg.nearAtr * Z.atr, buf = cfg.breakAtr * Z.atr;
      const L = ctx.lastTF[tf];
      if (L) {   // شکست، برخورد و نزدیک شدن همان ناحیه را کنار می‌زند
        if (L.pc <= z.hi && L.c > z.hi + buf) { ev.push({ type: 'breakUp', tf, z, side: 'مقاومت' }); continue; }
        if (L.pc >= z.lo && L.c < z.lo - buf) { ev.push({ type: 'breakDown', tf, z, side: 'حمایت' }); continue; }
      }
      const inside = ctx.lo <= z.hi && ctx.hi >= z.lo;
      let side = z.center > ctx.price ? 'مقاومت' : 'حمایت';
      if (inside) side = ctx.prevPrice < z.lo ? 'مقاومت' : ctx.prevPrice > z.hi ? 'حمایت' : 'ناحیه';
      const dist = ctx.price > z.hi ? ctx.price - z.hi : ctx.price < z.lo ? z.lo - ctx.price : 0;
      if (inside) ev.push({ type: 'touch', tf, z, side });
      else if (dist <= near) ev.push({ type: 'approach', tf, z, side });
    }
  }
  return ev;
}
export function confluence(e, zonesByTf, cfg = CONFIG) {
  const idx = cfg.timeframes.indexOf(e.tf), pad = 0.2 * e.z.atr, out = [];
  for (let k = idx + 1; k < cfg.timeframes.length; k++) {
    const Z = zonesByTf[cfg.timeframes[k]];
    if (Z && Z.zones.some(z => overlaps(e.z, z, pad))) out.push(TFFA[cfg.timeframes[k]]);
  }
  return out;
}

// ===== جلوگیری از تکرار اعلام =====
const keyOf = e => `${e.sym}|${e.tf}|${e.type === 'approach' ? 'approach' : e.type === 'touch' ? 'touch' : e.type}`;
export function pickNew(events, state, now, cfg = CONFIG) {
  const S = state.sent || (state.sent = {}), out = [];
  const seen = (key, e, cdMs) => (S[key] || []).some(r => now - r.t < cdMs && Math.abs(r.c - e.z.center) <= cfg.tolAtr * e.z.atr);
  const mark = (key, e) => { (S[key] || (S[key] = [])).push({ c: e.z.center, t: now }); };
  const order = { breakUp: 0, breakDown: 0, touch: 1, approach: 2 };
  const tfi = tf => cfg.timeframes.indexOf(tf);
  events.sort((a, b) => order[a.type] - order[b.type] || tfi(b.tf) - tfi(a.tf));
  for (const e of events) {
    const cd = cfg.cooldownHours[e.tf] * 3600000, key = keyOf(e);
    if (seen(key, e, cd)) continue;
    mark(key, e);
    if (e.type !== 'approach') mark(keyOf({ ...e, type: 'approach' }), e);   // برخورد یا شکست یعنی دیگر «نزدیک شدن» لازم نیست
    out.push(e);
  }
  for (const k of Object.keys(S)) {                                        // پاک‌سازی قدیمی‌ها
    const tf = k.split('|')[1], cd = (cfg.cooldownHours[tf] || 24) * 3600000;
    S[k] = S[k].filter(r => now - r.t < cd); if (!S[k].length) delete S[k];
  }
  return out;
}

// ===== پیام‌ها =====
export function timeTag(ms) {
  const hm = tz => new Date(ms).toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false });
  return `${hm('UTC')} UTC (${hm('Asia/Tehran')} ایران)`;
}
export const fmtP = p => p < 10 ? p.toFixed(5) : p < 1000 ? p.toFixed(3) : p.toFixed(2);
const TXT = { approach: 'نزدیک شدن به', touch: 'برخورد با', breakUp: 'شکست رو به بالای', breakDown: 'شکست رو به پایین' };
const FOOT = 'ℹ️ ناحیه‌ها توصیفی‌اند، نه سیگنال خرید و فروش.';
export function eventMessage(sym, price, evs, zonesByTf, cfg = CONFIG, asOf = Date.now()) {
  const lines = evs.slice(0, cfg.maxEventsPerSymbol).map(e => {
    const cf = confluence(e, zonesByTf, cfg);
    return `• ${TFFA[e.tf]} | ${TXT[e.type]} ${e.side} | ${fmtP(e.z.lo)} تا ${fmtP(e.z.hi)} | ${e.z.touches} برخورد` + (cf.length ? ` | هم‌پوشانی: ${cf.join('، ')}` : '');
  });
  return `🔔 ${sym.name} (${sym.id}) | قیمت ${fmtP(price)} | ${timeTag(asOf)}\n${lines.join('\n')}\n${FOOT}`;
}
export function reportMessage(sym, price, zonesByTf, cfg = CONFIG, asOf = Date.now()) {
  const rows = [];
  for (const tf of cfg.timeframes) {
    const Z = zonesByTf[tf]; if (!Z) continue;
    const up = Z.zones.filter(z => z.center > price).sort((a, b) => a.center - b.center).slice(0, 2);
    const dn = Z.zones.filter(z => z.center <= price).sort((a, b) => b.center - a.center).slice(0, 2);
    const f = z => `${fmtP(z.lo)}–${fmtP(z.hi)} (${z.touches})`;
    rows.push(`${TFFA[tf]}: مقاومت ${up.length ? up.map(f).join(' ، ') : '—'} | حمایت ${dn.length ? dn.map(f).join(' ، ') : '—'}`);
  }
  return `📊 ${sym.name} (${sym.id}) | قیمت ${fmtP(price)} | ${timeTag(asOf)}\n${rows.join('\n')}\n(عدد داخل پرانتز: تعداد برخورد)\n${FOOT}`;
}

// ===== اجرا =====
async function loadSymbol(sym, cfg, fetchFn, now, sleep) {
  const raw = {}, errs = [];
  for (const tf of ['15m', '1h', '1d', '1w']) {
    try { raw[tf] = await getSeries(sym, tf, fetchFn); } catch (e) { errs.push(`${sym.id} ${tf}: ${e.message}`); }
    await sleep(150);
  }
  const cd = {};
  if (raw['15m']) cd['15m'] = closedOnly(raw['15m'], TFMS['15m'], now);
  if (raw['1h']) { cd['1h'] = closedOnly(raw['1h'], TFMS['1h'], now); cd['4h'] = closedOnly(resample(raw['1h'], TFMS['4h']), TFMS['4h'], now); }
  if (raw['1d']) cd['1d'] = closedOnly(raw['1d'], TFMS['1d'], now);
  if (raw['1w']) cd['1w'] = closedOnly(raw['1w'], TFMS['1w'], now);
  const zonesByTf = {};
  for (const tf of cfg.timeframes) if (cd[tf] && cd[tf].length) zonesByTf[tf] = zonesOf(cd[tf], tf, cfg);
  return { cd, zonesByTf, errs };
}

export async function run({ cfg = CONFIG, fetchFn = globalThis.fetch, send, state = {}, now = Date.now(), report = null, sleep = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const first = !state.initialized, errors = [], messages = [];
  let list = cfg.symbols;
  if (report && report.toLowerCase() !== 'all') {
    const w = report.split(',').map(s => s.trim().toUpperCase());
    list = cfg.symbols.filter(s => w.includes(s.id.toUpperCase()));
    if (!list.length) { await send('نماد پیدا نشد. نمادهای مجاز: ' + cfg.symbols.map(s => s.id).join(', ')); return { sent: 1, errors }; }
  }
  for (const sym of list) {
    const { cd, zonesByTf, errs } = await loadSymbol(sym, cfg, fetchFn, now, sleep);
    errors.push(...errs);
    const base = cd['15m'] && cd['15m'].length > 2 ? cd['15m'] : cd['1h'];
    if (!base || base.length < 3) continue;
    const L = base[base.length - 1], P = base[base.length - 2];
    const ms = base === cd['15m'] ? TFMS['15m'] : TFMS['1h'];
    if (report) { messages.push(reportMessage(sym, L.c, zonesByTf, cfg, L.t + ms)); continue; }
    if (now - (L.t + ms) > cfg.staleHours * 3600000) continue;            // بازار بسته است
    const lastTF = {};
    for (const tf of cfg.timeframes) { const c = cd[tf]; if (c && c.length > 1) lastTF[tf] = { c: c[c.length - 1].c, pc: c[c.length - 2].c }; }
    const evs = detect({ price: L.c, prevPrice: P.c, hi: L.h, lo: L.l, zonesByTf, lastTF }, cfg).map(e => ({ ...e, sym: sym.id }));
    const fresh = pickNew(evs, state, now, cfg);
    if (fresh.length && !first) messages.push(eventMessage(sym, L.c, fresh, zonesByTf, cfg, L.t + ms));
  }
  let sent = 0;
  const out = [];
  if (!report && first) {
    out.push(`✅ ربات نواحی حمایت و مقاومت فعال شد. ${list.length} نماد و ${cfg.timeframes.length} تایم‌فریم زیر نظر است. از این به بعد فقط رویدادهای جدید اعلام می‌شود.\nداده از Yahoo Finance است و ممکن است با قیمت کارگزارت کمی فرق داشته باشد (مخصوصاً نمادهای فیوچرز). برای دیدن سطوح یک نماد، Run workflow را با report=XAU اجرا کن.`);
  }
  out.push(...messages.slice(0, cfg.maxMessages));
  if (messages.length > cfg.maxMessages) out.push(`(${messages.length - cfg.maxMessages} پیام دیگر به‌خاطر محدودیت حذف شد)`);
  if (!report && errors.length && now - (state.lastErr || 0) > 6 * 3600000) {
    out.push('⚠️ مشکل در دریافت داده:\n' + errors.slice(0, 8).join('\n') + (errors.length > 8 ? `\n… و ${errors.length - 8} مورد دیگر` : ''));
    state.lastErr = now;
  }
  for (const m of out) { await send(m); sent++; }
  if (!report) state.initialized = true;
  return { sent, errors };
}

export async function tgSend(text, { token, chat, fetchFn = globalThis.fetch }) {
  const r = await fetchFn(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, text: text.slice(0, 4000), disable_web_page_preview: true }),
  });
  if (!r.ok) throw new Error('Telegram HTTP ' + r.status + ' ' + (await r.text()).slice(0, 120));
}

async function main() {
  const token = process.env.TG_TOKEN, chat = process.env.TG_CHAT;
  const send = async t => { if (token && chat) await tgSend(t, { token, chat }); else console.log('--- (بدون تلگرام) ---\n' + t); };
  const file = process.env.STATE_FILE || 'state.json';
  let state = {}; try { state = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* اجرای اول */ }
  const report = (process.env.REPORT || '').trim() || null;
  const res = await run({ send, state, report });
  if (!report) fs.writeFileSync(file, JSON.stringify(state));
  console.log('پیام‌های ارسال‌شده:', res.sent, '| خطاهای داده:', res.errors.length);
  res.errors.slice(0, 10).forEach(e => console.log(' -', e));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(e => { console.error(e); process.exit(1); });
