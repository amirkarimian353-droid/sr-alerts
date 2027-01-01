// sr.mjs — اعلام نواحی حمایت و مقاومت به تلگرام
// اجرا: node sr.mjs   (متغیرهای محیطی: TG_TOKEN و TG_CHAT؛ اختیاری: REPORT=XAU یا all)
import fs from 'node:fs';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';

// ===== تنظیمات (می‌توانی مستقیم در GitHub ویرایش کنی) =====
export const CONFIG = {
  symbols: [
    // offset: اختلاف قیمت کارگزارت با Yahoo (قیمت متاتریدر منهای قیمت ربات در یک لحظه). مثلاً offset: 2.4
    { id: 'XAU', name: 'طلا', y: ['XAUUSD=X', 'GC=F'], td: 'XAU/USD', offset: 0 },   // td: اگر TD_KEY داشته باشی قیمت اسپات از Twelve Data می‌آید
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
  charts: true,           // همراه پیام رویدادها تصویر نمودار هم فرستاده شود
  chartCandles: 60,
  staleHours: 2,      // اگر آخرین کندل ۱۵ دقیقه‌ای قدیمی‌تر از این باشد (بازار بسته)، اعلامی نمی‌دهیم
};

const TFMS = { '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 86400000, '1w': 604800000 };
const TFFA = { '15m': '۱۵ دقیقه', '1h': '۱ ساعته', '4h': '۴ ساعته', '1d': 'روزانه', '1w': 'هفتگی' };
const YIV = { '5m': ['5m', '1d'], '5m5': ['5m', '5d'], '15m5': ['15m', '5d'], '15m': ['15m', '60d'], '1h': ['60m', '730d'], '1d': ['1d', '5y'], '1w': ['1wk', '10y'] };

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
  const m = res.meta || {};
  out.meta = isFinite(m.regularMarketPrice) ? { price: m.regularMarketPrice, time: m.regularMarketTime } : null;
  return out;
}
function withOffset(cd, src, off) {
  const meta = cd.meta ? { ...cd.meta, price: cd.meta.price + off } : null;
  const out = off ? cd.map(x => ({ t: x.t, o: x.o + off, h: x.h + off, l: x.l + off, c: x.c + off })) : cd;
  out.meta = meta; out.src = src;
  return out;
}
const NET = { bad: {}, now: 0, tdKey: '' };
const TDIV = { '5m': ['5min', 8], '5m5': ['5min', 8], '15m5': ['15min', 8], '15m': ['15min', 700], '1h': ['1h', 750], '1d': ['1day', 500], '1w': ['1week', 300] };
const tdParse = x => Date.parse((x.length === 10 ? x + 'T00:00:00' : x.replace(' ', 'T')) + 'Z');
export async function fetchTwelve(symbol, tf, fetchFn, key) {
  const [iv, size] = TDIV[tf];
  const r = await fetchFn(`https://api.twelvedata.com/time_series?symbol=${symbol}&interval=${iv}&outputsize=${size}&order=DESC&timezone=UTC&apikey=${encodeURIComponent(key)}`);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  if (j.status === 'error') throw new Error(j.message || 'error');
  const out = (j.values || []).map(x => ({ t: tdParse(x.datetime), o: +x.open, h: +x.high, l: +x.low, c: +x.close })).filter(x => isFinite(x.t) && isFinite(x.c)).reverse();
  out.meta = null;
  return out;
}
async function getSeries(sym, tf, fetchFn, min = 40) {
  if (sym.td && NET.tdKey) {   // اسپات از Twelve Data؛ عمداً بدون برگشت به Yahoo تا قیمت اسپات و فیوچرز قاطی نشوند
    try {
      const cd = await fetchTwelve(sym.td, tf, fetchFn, NET.tdKey);
      if (cd.length < min) throw new Error(`too few candles (${cd.length})`);
      return withOffset(cd, 'TwelveData:' + sym.td, sym.offset || 0);
    } catch (e) { throw new Error(`TwelveData ${sym.td}: ${e.message}`); }
  }
  const errs = [];
  for (const y of [].concat(sym.y)) {
    if (NET.bad[y] && NET.now - NET.bad[y] < 86400000) { errs.push(`${y}: skipped (404 in last 24h)`); continue; }
    try {
      const cd = await fetchYahoo(y, tf, fetchFn);
      if (cd.length >= min) return withOffset(cd, y, sym.offset || 0);
      errs.push(`${y}: too few candles (${cd.length})`);
    } catch (e) { if (/HTTP 404/.test(e.message)) NET.bad[y] = NET.now; errs.push(`${y}: ${e.message}`); }
  }
  throw new Error(errs.join(' | '));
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
export const srcTag = src => src ? (/^TwelveData:/.test(src) ? `منبع قیمت: Twelve Data ${src.slice(11)} (اسپات)` : `منبع قیمت: ${src}`) + (/=F$/.test(src) ? ' (فیوچرز؛ چند دلار با اسپات کارگزار فرق دارد)' : '') : '';
const FOOT = 'ℹ️ ناحیه‌ها توصیفی‌اند، نه سیگنال خرید و فروش.';
export function eventMessage(sym, price, evs, zonesByTf, cfg = CONFIG, asOf = Date.now(), src = null) {
  const lines = evs.slice(0, cfg.maxEventsPerSymbol).map(e => {
    const cf = [...new Set([...(e.merged || []), ...confluence(e, zonesByTf, cfg)])];
    const d = e.type === 'early' || e.type === 'approach' ? ` | فاصله ${fmtD(e.dist, price)}` : '';
    return `• ${TFFA[e.tf]} | ${TXT[e.type]} ${e.side} | ${fmtP(e.z.lo)} تا ${fmtP(e.z.hi)}${d} | ${e.z.touches} برخورد` + (cf.length ? ` | هم‌پوشانی: ${cf.join('، ')}` : '');
  });
  return `🔔 ${sym.name} (${sym.id}) | قیمت ${fmtP(price)} | ${timeTag(asOf)}\n${lines.join('\n')}\n${srcTag(src) ? srcTag(src) + '\n' : ''}${FOOT}`;
}
export function reportMessage(sym, price, zonesByTf, cfg = CONFIG, asOf = Date.now(), src = null) {
  const rows = [];
  for (const tf of cfg.timeframes) {
    const Z = zonesByTf[tf]; if (!Z) continue;
    const up = Z.zones.filter(z => z.center > price).sort((a, b) => a.center - b.center).slice(0, 2);
    const dn = Z.zones.filter(z => z.center <= price).sort((a, b) => b.center - a.center).slice(0, 2);
    const f = z => `${fmtP(z.lo)}–${fmtP(z.hi)} (${z.touches})`;
    rows.push(`${TFFA[tf]}: مقاومت ${up.length ? up.map(f).join(' ، ') : '—'} | حمایت ${dn.length ? dn.map(f).join(' ، ') : '—'}`);
  }
  return `📊 ${sym.name} (${sym.id}) | قیمت ${fmtP(price)} | ${timeTag(asOf)}\n${rows.join('\n')}\n(عدد داخل پرانتز: تعداد برخورد)\n${srcTag(src) ? srcTag(src) + '\n' : ''}${FOOT}`;
}

// ===== اجرا =====
async function loadSymbol(sym, cfg, fetchFn, now, sleep, cache, force) {
  const errs = [];
  const prov = sym.td && NET.tdKey ? 'td' : 'y';
  const stale = tf => force || !cache[tf] || (cache[tf].prov || 'y') !== prov || (cache[tf].off || 0) !== (sym.offset || 0) || now - cache[tf].t >= cfg.cacheMin[tf] * 60000 || Math.floor(now / TFMS[tf]) > Math.floor(cache[tf].t / TFMS[tf]);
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
    cache[tf] = { t: now, prov, off: sym.offset || 0, atr: z.atr, zones: z.zones, lastC: c[c.length - 1].c, prevC: c[c.length - 2].c };
  }
  const zonesByTf = {}, lastTF = {};
  for (const tf of cfg.timeframes) if (cache[tf]) { zonesByTf[tf] = { atr: cache[tf].atr, zones: cache[tf].zones }; lastTF[tf] = { c: cache[tf].lastC, pc: cache[tf].prevC }; }
  return { zonesByTf, lastTF, errs };
}

export async function run({ cfg = CONFIG, fetchFn = globalThis.fetch, send, state = {}, now = Date.now(), report = null, tdKey = '', sleep = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  NET.now = now; NET.tdKey = tdKey || ''; NET.bad = state.bad || (state.bad = {});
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
    let live = null, gran = 300000, lerr = '';
    for (const [k, g] of [['5m', 300000], ['5m5', 300000], ['15m5', 900000]]) {   // بعضی فیوچرزها کندل ۵ دقیقه‌ای ندارند؛ آن‌وقت ۱۵ دقیقه‌ای
      try { live = await getSeries(sym, k, fetchFn, 3); gran = g; lerr = ''; break; }
      catch (e) { lerr = e.message; if (/HTTP 429|^TwelveData/.test(e.message)) break; }
    }
    if (!live && lerr) errors.push(`${sym.id} live: ${lerr}`);
    await sleep(100);
    let price, prevPrice, hi, lo, asOf;
    let src = null;
    if (live) {                                          // قیمت زنده: کندل در حال تشکیل هم حساب می‌شود
      const n = live.length, Lc = live[n - 1], lastK = live.slice(gran === 300000 ? -3 : -1);
      src = live.src;
      const hasMeta = live.meta && isFinite(live.meta.price) && live.meta.time > 0;
      price = hasMeta ? live.meta.price : Lc.c;
      hi = Math.max(price, ...lastK.map(x => x.h)); lo = Math.min(price, ...lastK.map(x => x.l));
      prevPrice = live[Math.max(0, gran === 300000 ? n - 4 : n - 2)].c;
      asOf = hasMeta ? Math.min(now, live.meta.time * 1000) : Math.min(now, Lc.t + gran);   // زمان خود داده، نه زمان اجرا
      if (!report && now - asOf > cfg.staleHours * 3600000) continue;   // بازار بسته است
    } else if (report && cache['15m']) { price = cache['15m'].lastC; asOf = cache['15m'].t; }
    else continue;
    if (report) { messages.push(reportMessage(sym, price, zonesByTf, cfg, asOf, src)); continue; }
    const evs = detect({ price, prevPrice, hi, lo, zonesByTf, lastTF, atr1h: zonesByTf['1h'] && zonesByTf['1h'].atr }, cfg).map(e => ({ ...e, sym: sym.id }));
    const fresh = collapse(pickNew(evs, state, now, cfg), cfg);
    if (fresh.length && !first) {
      const e0 = fresh[0], Zt = zonesByTf[e0.tf], hlc = new Set(fresh.filter(e => e.tf === e0.tf).map(e => e.z.center));
      const chart = cfg.charts && Zt ? { sym, tf: e0.tf, price, asOf, side: e0.side, zones: Zt.zones.map(z => ({ lo: z.lo, hi: z.hi, center: z.center, touches: z.touches, hl: hlc.has(z.center) })) } : null;
      messages.push({ text: eventMessage(sym, price, fresh, zonesByTf, cfg, asOf, src), chart });
    }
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
  for (const m of out) { if (typeof m === 'string') await send(m); else await send(m.text, m.chart); sent++; }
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


// ===== تصویر نمودار (بدون وابستگی؛ PNG با zlib خود Node) =====
const G = {
  ' ': '00000/00000/00000/00000/00000/00000/00000',
  '0': '01110/10001/10011/10101/11001/10001/01110', '1': '00100/01100/00100/00100/00100/00100/01110',
  '2': '01110/10001/00001/00010/00100/01000/11111', '3': '11110/00001/00001/01110/00001/00001/11110',
  '4': '00010/00110/01010/10010/11111/00010/00010', '5': '11111/10000/11110/00001/00001/10001/01110',
  '6': '00110/01000/10000/11110/10001/10001/01110', '7': '11111/00001/00010/00100/01000/01000/01000',
  '8': '01110/10001/10001/01110/10001/10001/01110', '9': '01110/10001/10001/01111/00001/00010/01100',
  '.': '00000/00000/00000/00000/00000/01100/01100', ':': '00000/01100/01100/00000/01100/01100/00000',
  '-': '00000/00000/00000/11111/00000/00000/00000', '/': '00001/00010/00010/00100/01000/01000/10000',
  A: '01110/10001/10001/11111/10001/10001/10001', B: '11110/10001/10001/11110/10001/10001/11110',
  C: '01110/10001/10000/10000/10000/10001/01110', D: '11110/10001/10001/10001/10001/10001/11110',
  E: '11111/10000/10000/11110/10000/10000/11111', F: '11111/10000/10000/11110/10000/10000/10000',
  G: '01110/10001/10000/10111/10001/10001/01111', H: '10001/10001/10001/11111/10001/10001/10001',
  I: '01110/00100/00100/00100/00100/00100/01110', J: '00111/00010/00010/00010/00010/10010/01100',
  K: '10001/10010/10100/11000/10100/10010/10001', L: '10000/10000/10000/10000/10000/10000/11111',
  M: '10001/11011/10101/10101/10001/10001/10001', N: '10001/11001/10101/10011/10001/10001/10001',
  O: '01110/10001/10001/10001/10001/10001/01110', P: '11110/10001/10001/11110/10000/10000/10000',
  Q: '01110/10001/10001/10001/10101/10010/01101', R: '11110/10001/10001/11110/10100/10010/10001',
  S: '01111/10000/10000/01110/00001/00001/11110', T: '11111/00100/00100/00100/00100/00100/00100',
  U: '10001/10001/10001/10001/10001/10001/01110', V: '10001/10001/10001/10001/10001/01010/00100',
  W: '10001/10001/10001/10101/10101/10101/01010', X: '10001/10001/01010/00100/01010/10001/10001',
  Y: '10001/10001/01010/00100/00100/00100/00100', Z: '11111/00001/00010/00100/01000/10000/11111',
};
const hexc = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const CRCT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = buf => { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = CRCT[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const pngChunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'ascii'), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
export function encodePng(w, h, rgba) {
  const row = w * 4 + 1, raw = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) { raw[y * row] = 0; rgba.copy(raw, y * row + 1, y * w * 4, (y + 1) * w * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })), pngChunk('IEND', Buffer.alloc(0))]);
}
class Canvas {
  constructor(w, h, bg) { this.w = w; this.h = h; this.d = Buffer.alloc(w * h * 4); for (let i = 0; i < w * h; i++) { this.d[i * 4] = bg[0]; this.d[i * 4 + 1] = bg[1]; this.d[i * 4 + 2] = bg[2]; this.d[i * 4 + 3] = 255; } }
  px(x, y, c, a = 1) { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= this.w || y >= this.h) return; const i = (y * this.w + x) * 4, d = this.d; d[i] = d[i] * (1 - a) + c[0] * a; d[i + 1] = d[i + 1] * (1 - a) + c[1] * a; d[i + 2] = d[i + 2] * (1 - a) + c[2] * a; }
  rect(x0, y0, x1, y1, c, a = 1) { x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) this.px(x, y, c, a); }
  text(str, x, y, sc, c) { for (const ch of String(str).toUpperCase()) { const rows = (G[ch] || G[' ']).split('/'); for (let r = 0; r < 7; r++) for (let q = 0; q < 5; q++) if (rows[r][q] === '1') this.rect(x + q * sc, y + r * sc, x + (q + 1) * sc, y + (r + 1) * sc, c); x += 6 * sc; } }
}
const tw = (str, sc) => String(str).length * 6 * sc - sc;
const TFLAT = { '15m': '15M', '1h': '1H', '4h': '4H', '1d': '1D', '1w': '1W' };
const RAWTF = { '15m': '15m', '1h': '1h', '4h': '1h', '1d': '1d', '1w': '1w' };
const COL = { S: '#2ecc71', R: '#e74c3c', N: '#f5b041' }, LBL = { S: '#7bed9f', R: '#ff8f8f', N: '#f8c471' };
const zoneKind = (z, price, side) => z.hi < price ? 'S' : z.lo > price ? 'R' : side === 'مقاومت' ? 'R' : side === 'حمایت' ? 'S' : 'N';

export function renderChart(spec) {
  const W = 800, H = 450, L = 10, R = 118, T = 46, B = 14, pw = W - L - R, ph = H - T - B;
  const cv = new Canvas(W, H, hexc('#0f1621'));
  const cds = spec.candles.slice(-(spec.count || 60)), price = spec.price, hl = spec.zones.filter(z => z.hl);
  let lo = Math.min(price, ...cds.map(c => c.l), ...hl.map(z => z.lo)), hi = Math.max(price, ...cds.map(c => c.h), ...hl.map(z => z.hi));
  const span = (hi - lo) || Math.max(Math.abs(hi) * 0.001, 1e-6);
  const up = spec.zones.filter(z => z.lo > price).sort((a, b) => a.lo - b.lo)[0], dn = spec.zones.filter(z => z.hi < price).sort((a, b) => b.hi - a.hi)[0];
  const hi0 = hi, lo0 = lo;
  if (up && up.lo - hi0 <= 1.2 * span) hi = Math.max(hi, up.hi);       // نزدیک‌ترین مقاومت بالا و حمایت پایین هم دیده شوند
  if (dn && lo0 - dn.hi <= 1.2 * span) lo = Math.min(lo, dn.lo);
  const sp2 = hi - lo; lo -= 0.08 * sp2; hi += 0.08 * sp2;
  const ymap = p => T + (hi - p) / (hi - lo) * ph;
  for (let i = 0; i <= 5; i++) { const gy = Math.round(T + i * ph / 5); cv.rect(L, gy, W - R, gy + 1, hexc('#2b3644'), 0.7); }
  const zs = spec.zones.filter(z => z.hi >= lo && z.lo <= hi);
  for (const z of zs) {
    const k = zoneKind(z, price, spec.side), c = hexc(COL[k]);
    const yt = Math.max(T, ymap(z.hi)), yb = Math.min(T + ph, ymap(z.lo)), yb2 = Math.max(yb, yt + 4);
    cv.rect(L, yt, W - R, yb2, c, z.hl ? 0.4 : 0.26);
    const bw = z.hl ? 3 : 1;
    cv.rect(L, yt, W - R, yt + bw, c, 0.95); cv.rect(L, yb2 - bw, W - R, yb2, c, 0.95);
  }
  const N = cds.length, slot = pw * 0.92 / N, body = Math.max(2, Math.floor(slot * 0.6));
  cds.forEach((c, i) => {
    const xc = L + slot * (i + 0.5), up = c.c >= c.o, col = hexc(up ? '#cfd8dc' : '#607d8b');
    cv.rect(xc, ymap(c.h), xc + 1.5, ymap(c.l) + 1, col);
    const yo = ymap(Math.max(c.o, c.c)), yc = ymap(Math.min(c.o, c.c));
    cv.rect(xc - body / 2, yo, xc + body / 2 + 1, Math.max(yc, yo + 1), col);
  });
  const py = ymap(price), yel = hexc('#ffd54f');
  cv.rect(L, py - 1, W - R, py + 1, yel, 0.95);
  const used = [];
  const place = (p, col, strong) => {
    const y = ymap(p); if (y < T + 8 || y > T + ph - 8 || used.some(u => Math.abs(u - y) < 17)) return;
    used.push(y); cv.text(fmtP(p), W - R + 8, y - 7, 2, hexc(col));
  };
  const pl = fmtP(price), pyy = py - 9;
  used.push(py); cv.rect(W - R + 2, pyy, W - 4, pyy + 18, yel); cv.text(pl, W - R + 8, pyy + 2, 2, hexc('#1b1b1b'));
  for (const z of zs.filter(z => z.hl)) { const k = zoneKind(z, price, spec.side); place(z.hi, LBL[k], true); place(z.lo, LBL[k], true); }
  for (const z of [...zs.filter(z => !z.hl)].sort((a, b) => Math.abs(a.center - price) - Math.abs(b.center - price))) { const k = zoneKind(z, price, spec.side); place(z.hi, LBL[k]); place(z.lo, LBL[k]); }
  const white = hexc('#ffffff'), ttl = spec.title || '';
  cv.text(ttl, L + 4, 10, 3, white);
  const lx = L + 4 + tw(ttl, 3) + 28;
  cv.rect(lx, 12, lx + 14, 26, hexc(COL.S)); cv.text('SUP', lx + 20, 12, 2, hexc(LBL.S));
  cv.rect(lx + 80, 12, lx + 94, 26, hexc(COL.R)); cv.text('RES', lx + 100, 12, 2, hexc(LBL.R));
  const tt = spec.timeText || ''; cv.text(tt, W - 10 - tw(tt, 2), 12, 2, hexc('#9fb0c3'));
  return { w: W, h: H, rgba: cv.d, ymap, plot: { L, R, T, B, pw, ph } };
}
export async function buildChart(spec, { fetchFn = globalThis.fetch, now = Date.now(), cfg = CONFIG } = {}) {
  const raw = RAWTF[spec.tf], series = await getSeries(spec.sym, raw, fetchFn, 10);
  const c = spec.tf === '4h' ? closedOnly(resample(series, TFMS['4h']), TFMS['4h'], now) : closedOnly(series, TFMS[raw], now);
  if (c.length < 10) throw new Error('not enough candles for chart');
  const hm = new Date(spec.asOf).toLocaleTimeString('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false });
  const img = renderChart({ candles: c, count: cfg.chartCandles, zones: spec.zones, price: spec.price, side: spec.side, title: `${spec.sym.id} ${TFLAT[spec.tf]}`, timeText: `${hm} UTC` });
  return encodePng(img.w, img.h, img.rgba);
}
export async function tgSendPhoto(png, { token, chat, caption = '', above = true, fetchFn = globalThis.fetch }) {
  const fd = new FormData();
  fd.append('chat_id', String(chat)); fd.append('photo', new Blob([png], { type: 'image/png' }), 'chart.png');
  if (caption) { fd.append('caption', caption); if (above) fd.append('show_caption_above_media', 'true'); }
  const r = await fetchFn(`https://api.telegram.org/bot${token}/sendPhoto`, { method: 'POST', body: fd });
  if (!r.ok) throw new Error('Telegram photo HTTP ' + r.status + ' ' + (await r.text()).slice(0, 120));
}
// متن بالا و تصویر زیرش؛ اگر تصویر شکست خورد، فقط متن می‌رود
export async function deliver(text, chart, { token, chat, fetchFn = globalThis.fetch, now = Date.now(), cfg = CONFIG, log = () => {} }) {
  let textSent = false;
  if (chart && cfg.charts) {
    try {
      const png = await buildChart(chart, { fetchFn, now, cfg });
      if (text.length <= 1000) { await tgSendPhoto(png, { token, chat, caption: text, fetchFn }); return; }
      await tgSend(text, { token, chat, fetchFn }); textSent = true;
      await tgSendPhoto(png, { token, chat, fetchFn }); return;
    } catch (e) { log('chart failed: ' + e.message); }
  }
  if (!textSent) await tgSend(text, { token, chat, fetchFn });
}

async function main() {
  const token = process.env.TG_TOKEN, chat = process.env.TG_CHAT;
  const send = async (t, chart) => { if (token && chat) await deliver(t, chart, { token, chat, log: m => console.log(m) }); else console.log('--- (بدون تلگرام) ---\n' + t); };
  const file = process.env.STATE_FILE || 'state.json';
  let state = {}; try { state = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* اجرای اول */ }
  const report = (process.env.REPORT || '').trim() || null;
  const res = await run({ send, state, report, tdKey: process.env.TD_KEY || '' });
  if (!report) fs.writeFileSync(file, JSON.stringify(state));
  console.log('پیام‌های ارسال‌شده:', res.sent, '| خطاهای داده:', res.errors.length);
  res.errors.slice(0, 10).forEach(e => console.log(' -', e));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(e => { console.error(e); process.exit(1); });
