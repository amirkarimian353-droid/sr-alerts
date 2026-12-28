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
  earlyAtr: { '15m': 1.0, '1h': 1.0, '4h': 0.7, '1d': 0.5, '1w': 0.3 },   // «در حال نزدیک شدن»: فاصله تا ناحیه برحسب ATR (برای ۱۵ دقیقه ATR یک‌ساعته)
  cacheMin: { '15m': 10, '1h': 30, '4h': 60, '1d': 180, '1w': 720 },        // ناحیه‌ها تا این مدت دوباره حساب نمی‌شوند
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
const YIV = { '5m': ['5m', '1d'], '15m': ['15m', '60d'], '1h': ['60m', '730d'], '1d': ['1d', '5y'], '1w': ['1wk', '10y'] };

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
async function getSeries(sym, tf, fetchFn, min = 40) {
  let last = new Error('no source');
  for (const y of [].concat(sym.y)) {
    try { const cd = await fetchYahoo(y, tf, fetchFn); if (cd.length >= min) return cd; last = new Error(y + ': too few candles'); }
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
  const distTo = (p, z) => (p > z.hi ? p - z.hi : p < z.lo ? z.lo - p : 0);
  for (const tf of cfg.timeframes) {
    const Z = ctx.zonesByTf[tf]; if (!Z) continue;
    const ref = tf === '15m' && ctx.atr1h > 0 ? Math.max(Z.atr, ctx.atr1h) : Z.atr;   // برای ناحیه‌های ۱۵ دقیقه‌ای فاصله‌ی هشدار را با ATR یک‌ساعته می‌سنجیم
    for (const z of Z.zones) {
      const buf = cfg.breakAtr * Z.atr, L = ctx.lastTF[tf];
      if (L) {   // شکست، برخورد و نزدیک شدن همان ناحیه را کنار می‌زند
        if (L.pc <= z.hi && L.c > z.hi + buf) { ev.push({ type: 'breakUp', tf, z, side: 'مقاومت' }); continue; }
        if (L.pc >= z.lo && L.c < z.lo - buf) { ev.push({ type: 'breakDown', tf, z, side: 'حمایت' }); continue; }
      }
      const inside = ctx.lo <= z.hi && ctx.hi >= z.lo;
      let side = z.center > ctx.price ? 'مقاومت' : 'حمایت';
      if (inside) side = ctx.prevPrice < z.lo ? 'مقاومت' : ctx.prevPrice > z.hi ? 'حمایت' : 'ناحیه';
      const dist = distTo(ctx.price, z), prevDist = distTo(ctx.prevPrice, z);
      if (inside) ev.push({ type: 'touch', tf, z, side, dist: 0 });
      else if (dist <= cfg.nearAtr * Z.atr) ev.push({ type: 'approach', tf, z, side, dist });
      else if (dist <= cfg.earlyAtr[tf] * ref && prevDist > dist) ev.push({ type: 'early', tf, z, side, dist });   // فقط وقتی قیمت به‌سمت ناحیه می‌رود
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
const keyOf = e => `${e.sym}|${e.tf}|${e.type}`;
export function pickNew(events, state, now, cfg = CONFIG) {
  const S = state.sent || (state.sent = {}), out = [];
  const seen = (key, e, cdMs) => (S[key] || []).some(r => now - r.t < cdMs && Math.abs(r.c - e.z.center) <= cfg.tolAtr * e.z.atr);
  const mark = (key, e) => { (S[key] || (S[key] = [])).push({ c: e.z.center, t: now }); };
  const order = { breakUp: 0, breakDown: 0, touch: 1, approach: 2, early: 3 };
  const tfi = tf => cfg.timeframes.indexOf(tf);
  events.sort((a, b) => order[a.type] - order[b.type] || tfi(b.tf) - tfi(a.tf));
  for (const e of events) {
    const cd = cfg.cooldownHours[e.tf] * 3600000, key = keyOf(e);
    if (seen(key, e, cd)) continue;
    mark(key, e);
    if (e.type !== 'early' && e.type !== 'approach') mark(keyOf({ ...e, type: 'approach' }), e);   // برخورد یا شکست یعنی دیگر «نزدیک شدن» لازم نیست
    if (e.type !== 'early') mark(keyOf({ ...e, type: 'early' }), e);
    out.push(e);
  }
  for (const k of Object.keys(S)) {                                        // پاک‌سازی قدیمی‌ها
    const tf = k.split('|')[1], cd = (cfg.cooldownHours[tf] || 24) * 3600000;
    S[k] = S[k].filter(r => now - r.t < cd); if (!S[k].length) delete S[k];
  }
  return out;
}

export function collapse(evs, cfg = CONFIG) {
  const idx = tf => cfg.timeframes.indexOf(tf), keep = [];
  for (const e of [...evs].sort((a, b) => idx(b.tf) - idx(a.tf))) {
    if (e.type.startsWith('break')) { keep.push(e); continue; }
    const host = keep.find(k => k.type === e.type && k.side === e.side && overlaps(k.z, e.z, 0.2 * Math.max(k.z.atr, e.z.atr)));
    if (host) (host.merged || (host.merged = [])).push(TFFA[e.tf]); else keep.push(e);
  }
  const order = { breakUp: 0, breakDown: 0, touch: 1, approach: 2, early: 3 };
  return keep.sort((a, b) => order[a.type] - order[b.type] || idx(b.tf) - idx(a.tf));
}

// ===== پیام‌ها =====
export function timeTag(ms) {
  const hm = tz => new Date(ms).toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false });
  return `${hm('UTC')} UTC (${hm('Asia/Tehran')} ایران)`;
}
export const fmtP = p => p < 10 ? p.toFixed(5) : p < 1000 ? p.toFixed(3) : p.toFixed(2);
const TXT = { early: 'در حال نزدیک شدن به', approach: 'خیلی نزدیک به', touch: 'برخورد با', breakUp: 'شکست رو به بالای', breakDown: 'شکست رو به پایین' };
const fmtD = (d, price) => d.toFixed(price < 10 ? 5 : price < 1000 ? 3 : 2);
const FOOT = 'ℹ️ ناحیه‌ها توصیفی‌اند، نه سیگنال خرید و فروش.';
export function eventMessage(sym, price, evs, zonesByTf, cfg = CONFIG, asOf = Date.now()) {
  const lines = evs.slice(0, cfg.maxEventsPerSymbol).map(e => {
    const cf = [...new Set([...(e.merged || []), ...confluence(e, zonesByTf, cfg)])];
    const d = e.type === 'early' || e.type === 'approach' ? ` | فاصله ${fmtD(e.dist, price)}` : '';
    return `• ${TFFA[e.tf]} | ${TXT[e.type]} ${e.side} | ${fmtP(e.z.lo)} تا ${fmtP(e.z.hi)}${d} | ${e.z.touches} برخورد` + (cf.length ? ` | هم‌پوشانی: ${cf.join('، ')}` : '');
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
async function loadSymbol(sym, cfg, fetchFn, now, sleep, cache, force) {
  const errs = [];
  const stale = tf => force || !cache[tf] || now - cache[tf].t >= cfg.cacheMin[tf] * 60000 || Math.floor(now / TFMS[tf]) > Math.floor(cache[tf].t / TFMS[tf]);
  const need = { '15m': stale('15m'), '1h': stale('1h') || stale('4h'), '1d': stale('1d'), '1w': stale('1w') };
  const raw = {};
  for (const k of Object.keys(need)) {
    if (!need[k]) continue;
    try { raw[k] = await getSeries(sym, k, fetchFn); } catch (e) { errs.push(`${sym.id} ${k}: ${e.message}`); }
    await sleep(150);
  }
  const cd = {};
  if (raw['15m']) cd['15m'] = closedOnly(raw['15m'], TFMS['15m'], now);
  if (raw['1h']) { cd['1h'] = closedOnly(raw['1h'], TFMS['1h'], now); cd['4h'] = closedOnly(resample(raw['1h'], TFMS['4h']), TFMS['4h'], now); }
  if (raw['1d']) cd['1d'] = closedOnly(raw['1d'], TFMS['1d'], now);
  if (raw['1w']) cd['1w'] = closedOnly(raw['1w'], TFMS['1w'], now);
  for (const tf of cfg.timeframes) {
    const c = cd[tf]; if (!c || c.length < 2) continue;
    const z = zonesOf(c, tf, cfg);
    cache[tf] = { t: now, atr: z.atr, zones: z.zones, lastC: c[c.length - 1].c, prevC: c[c.length - 2].c };
  }
  const zonesByTf = {}, lastTF = {};
  for (const tf of cfg.timeframes) if (cache[tf]) { zonesByTf[tf] = { atr: cache[tf].atr, zones: cache[tf].zones }; lastTF[tf] = { c: cache[tf].lastC, pc: cache[tf].prevC }; }
  return { zonesByTf, lastTF, errs };
}

export async function run({ cfg = CONFIG, fetchFn = globalThis.fetch, send, state = {}, now = Date.now(), report = null, sleep = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const first = !state.initialized, errors = [], messages = [];
  let list = cfg.symbols;
  if (report && report.toLowerCase() !== 'all') {
    const w = report.split(',').map(s => s.trim().toUpperCase());
    list = cfg.symbols.filter(s => w.includes(s.id.toUpperCase()));
    if (!list.length) { await send('نماد پیدا نشد. نمادهای مجاز: ' + cfg.symbols.map(s => s.id).join(', ')); return { sent: 1, errors }; }
  }
  state.zc = state.zc || {};
  for (const sym of list) {
    const cache = state.zc[sym.id] || (state.zc[sym.id] = {});
    const { zonesByTf, lastTF, errs } = await loadSymbol(sym, cfg, fetchFn, now, sleep, cache, !!report);
    errors.push(...errs);
    let live = null;
    try { live = await getSeries(sym, '5m', fetchFn, 3); } catch (e) { errors.push(`${sym.id} 5m: ${e.message}`); }
    await sleep(100);
    let price, prevPrice, hi, lo, asOf;
    if (live) {                                          // قیمت زنده: کندل در حال تشکیل هم حساب می‌شود
      const n = live.length, Lc = live[n - 1], last3 = live.slice(-3);
      price = Lc.c; hi = Math.max(...last3.map(x => x.h)); lo = Math.min(...last3.map(x => x.l));
      prevPrice = live[Math.max(0, n - 4)].c;            // حدود ۱۵ دقیقه قبل
      asOf = Math.min(now, Lc.t + 300000);
      if (!report && now - (Lc.t + 300000) > cfg.staleHours * 3600000) continue;   // بازار بسته است
    } else if (report && cache['15m']) { price = cache['15m'].lastC; asOf = cache['15m'].t; }
    else continue;
    if (report) { messages.push(reportMessage(sym, price, zonesByTf, cfg, asOf)); continue; }
    const evs = detect({ price, prevPrice, hi, lo, zonesByTf, lastTF, atr1h: zonesByTf['1h'] && zonesByTf['1h'].atr }, cfg).map(e => ({ ...e, sym: sym.id }));
    const fresh = collapse(pickNew(evs, state, now, cfg), cfg);
    if (fresh.length && !first) messages.push(eventMessage(sym, price, fresh, zonesByTf, cfg, asOf));
  }
  let sent = 0;
  const out = [];
  if (!report && first) {
    out.push(`✅ ربات نواحی حمایت و مقاومت فعال شد. ${list.length} نماد و ${cfg.timeframes.length} تایم‌فریم زیر نظر است. از این به بعد فقط رویدادهای جدید اعلام می‌شود (در حال نزدیک شدن، خیلی نزدیک، برخورد، شکست).\nداده از Yahoo Finance است و ممکن است با قیمت کارگزارت کمی فرق داشته باشد (مخصوصاً نمادهای فیوچرز). برای دیدن سطوح یک نماد، Run workflow را با report=XAU اجرا کن.`);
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
