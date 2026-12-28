'use strict';
/* Eat to Heal – онлайн магазин + администраторски панел
   Без външни зависимости. Node.js >= 18. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const PUB = path.join(__dirname, 'public');
const UPLOADS = path.join(DATA_DIR, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'db.json');
fs.mkdirSync(UPLOADS, { recursive: true });

/* ---------------- База данни (JSON файл, атомарен запис) ---------------- */
const uid = (n = 8) => crypto.randomBytes(n).toString('hex');
const hashPw = (pw, salt = uid(16)) => salt + ':' + crypto.scryptSync(String(pw), salt, 64).toString('hex');
const checkPw = (pw, h) => {
  try { const [s, k] = h.split(':'); const a = Buffer.from(k, 'hex'); const b = crypto.scryptSync(String(pw), s, 64); return a.length === b.length && crypto.timingSafeEqual(a, b); }
  catch { return false; }
};

function nextDeadline() {
  const d = new Date(); d.setDate(d.getDate() + 7); d.setUTCHours(14, 0, 0, 0); // 16:00 ч. българско (зимно) време
  return d.toISOString();
}

function seed() {
  const cSalad = uid(4), cSoup = uid(4), cMain = uid(4), cDessert = uid(4), cBread = uid(4);
  const P = (o) => Object.assign({ id: uid(4), oldPrice: null, image: '', addons: [], tags: [], allergens: '', kcal: null, limit: null, active: true, featured: false }, o);
  return {
    version: 1,
    admin: { password: hashPw(process.env.ADMIN_PASSWORD || 'admin123'), mustChange: !process.env.ADMIN_PASSWORD },
    seq: 1000,
    settings: {
      shopName: 'Eat to Heal',
      tagline: 'Прясно приготвена храна с подбрани съставки в духа на принципите на Антъни Уилям, Лечителят медиум.',
      announcement: '',
      heroImage: '',
      email: 'eattoheal.bg@gmail.com',
      phones: '0887852784, 0898875789',
      deliveryZone: 'гр. София',
      deliveryDate: '',
      deadline: nextDeadline(),
      cycleId: 'C' + Date.now().toString(36),
      orderingOpen: true,
      closedMessage: 'В момента не приемаме поръчки. Следващото меню идва скоро!',
      deliveryFee: 0,
      freeDeliveryFrom: 0,
      minOrder: 0,
      deliverySlots: ['10:00 – 13:00', '13:00 – 16:00', '16:00 – 19:00'],
      pickupEnabled: false,
      pickupAddress: '',
      payCash: true,
      payBank: false,
      bankDetails: '',
      aboutText: 'Готвим у дома, в малки количества, само от пресни и внимателно подбрани продукти – без глутен, без мляко, без яйца и без рафинирана захар. Вкусно, свежо, с любов.',
      faq: [
        { q: 'До кога мога да поръчам?', a: 'Поръчки се приемат до посочения краен срок. Таймерът в горната част показва колко време остава.' },
        { q: 'Къде доставяте?', a: 'Доставяме до точен адрес в рамките на гр. София.' },
        { q: 'Как да платя?', a: 'Плащането е в брой при доставка, освен ако не е посочен друг начин.' }
      ],
      telegramToken: '',
      telegramChatId: ''
    },
    categories: [
      { id: cSalad, name: 'Салати', sort: 1 }, { id: cSoup, name: 'Супи', sort: 2 },
      { id: cMain, name: 'Основни', sort: 3 }, { id: cDessert, name: 'Десерти', sort: 4 },
      { id: cBread, name: 'Хлебчета', sort: 5 }
    ],
    products: [
      P({ categoryId: cSalad, sort: 1, name: 'Салата с черен боб', weight: '350 г', price: 6.10, description: 'Сладки картофи, червен лук, червена чушка, черен боб, магданоз и зеленолистни.', tags: ['vegan', 'gluten_free'],
        addons: [{ id: uid(3), name: 'Лимонов дресинг с мащерка (60 г)', price: 1.70 }, { id: uid(3), name: 'Дресинг със сусамов тахан (60 г)', price: 2.00 }] }),
      P({ categoryId: cSoup, sort: 2, name: 'Родопска супа', weight: '350 г', price: 3.80, description: 'Картофи, моркови, лук и сол.', tags: ['vegan', 'gluten_free', 'oil_free'] }),
      P({ categoryId: cMain, sort: 3, name: 'Просо със зеленчуци', weight: '350 г', price: 6.00, description: 'Просо, морков, тиквичка, червена чушка, лук, чесън, куркума, червен пипер, черен пипер, копър и зелен магданоз.', tags: ['vegan', 'gluten_free'],
        addons: [{ id: uid(3), name: 'Сос от авокадо (50 г)', price: 1.50 }] }),
      P({ categoryId: cDessert, sort: 4, name: 'Бонбони от нахут', weight: '30 г / 1 бр.', price: 1.70, description: 'Нахут, фурми, ленено семе, тахан, кокосови стърготини и рожков на прах.', tags: ['vegan', 'gluten_free', 'sugar_free'], allergens: 'сусам',
        addons: [{ id: uid(3), name: 'Кутия от 10 бр. бонбони от нахут', price: 16.80 }] }),
      P({ categoryId: cBread, sort: 5, name: 'Безглутенова търленка', weight: '100 г', price: 3.80, description: 'Картофи, нишесте тапиока, брашно от кафяв ориз, сол и бакпулвер.', tags: ['vegan', 'gluten_free'] })
    ],
    promos: [],
    orders: []
  };
}

let db;
function load() {
  if (fs.existsSync(DB_FILE)) db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  else { db = seed(); flush(); console.log('Създадена е нова база. Парола за админ: ' + (process.env.ADMIN_PASSWORD ? '(от ADMIN_PASSWORD)' : 'admin123 – СМЕНЕТЕ Я!')); }
  const def = seed();
  db.settings = Object.assign({}, def.settings, db.settings);
  for (const k of ['categories', 'products', 'promos', 'orders']) db[k] = db[k] || [];
}
let saveT = null;
function save() { clearTimeout(saveT); saveT = setTimeout(flush, 150); }
function flush() { const tmp = DB_FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(db)); fs.renameSync(tmp, DB_FILE); }
load();
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { try { flush(); } catch {} process.exit(0); });

/* ---------------- Помощни функции ---------------- */
const r2 = (n) => Math.round(n * 100) / 100;
const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const num = (v, def = 0) => { const n = Number(v); return Number.isFinite(n) ? n : def; };
const normPhone = (p) => String(p || '').replace(/[^\d+]/g, '').replace(/^\+?359/, '0');
const phoneOk = (p) => /^0[2-9]\d{7,8}$/.test(normPhone(p));
const TAGS = ['vegan', 'gluten_free', 'sugar_free', 'oil_free', 'dairy_free', 'raw', 'spicy', 'new', 'hit'];
const ST_BG = { new: 'Нова', confirmed: 'Потвърдена', preparing: 'Приготвя се', delivering: 'На път', delivered: 'Доставена', cancelled: 'Отказана' };
const STATUSES = ['new', 'confirmed', 'preparing', 'delivering', 'delivered', 'cancelled'];

function orderingState() {
  const s = db.settings;
  if (!s.orderingOpen) return { open: false, reason: s.closedMessage };
  if (s.deadline && Date.now() > Date.parse(s.deadline)) return { open: false, reason: 'Срокът за поръчки изтече. Очаквайте следващото меню!' };
  return { open: true };
}
function soldMap(cycle = db.settings.cycleId) {
  const m = {};
  for (const o of db.orders) if (o.cycleId === cycle && o.status !== 'cancelled')
    for (const it of o.items) m[it.productId] = (m[it.productId] || 0) + it.qty;
  return m;
}
function promoCheck(code, subtotal) {
  code = str(code, 30).toUpperCase(); if (!code) return { ok: false, msg: '' };
  const p = db.promos.find(x => x.code === code);
  if (!p || !p.active) return { ok: false, msg: 'Невалиден код' };
  if (p.expires && Date.now() > Date.parse(p.expires + 'T23:59:59')) return { ok: false, msg: 'Кодът е изтекъл' };
  if (p.maxUses && p.used >= p.maxUses) return { ok: false, msg: 'Кодът е изчерпан' };
  if (p.minSubtotal && subtotal < p.minSubtotal) return { ok: false, msg: `Кодът важи при поръчка над ${p.minSubtotal.toFixed(2)} €` };
  return { ok: true, promo: p, msg: p.type === 'pct' ? `−${p.value}%` : p.type === 'fixed' ? `−${p.value.toFixed(2)} €` : 'Безплатна доставка' };
}
function priceOrder(items, method, code) {
  const sold = soldMap(); const lines = []; const errors = [];
  for (const it of Array.isArray(items) ? items.slice(0, 50) : []) {
    const p = db.products.find(x => x.id === it.productId && x.active); if (!p) continue;
    const qty = Math.max(0, Math.min(99, Math.floor(num(it.qty))));
    const addons = [];
    for (const a of Array.isArray(it.addons) ? it.addons : []) {
      const ad = p.addons.find(x => x.id === a.addonId); const q = Math.max(0, Math.min(99, Math.floor(num(a.qty))));
      if (ad && q > 0) addons.push({ addonId: ad.id, name: ad.name, price: ad.price, qty: q });
    }
    if (!qty && !addons.length) continue;
    if (p.limit != null && qty > p.limit - (sold[p.id] || 0)) errors.push(`„${p.name}“: остават само ${Math.max(0, p.limit - (sold[p.id] || 0))} бр.`);
    const lineTotal = r2(p.price * qty + addons.reduce((s, a) => s + a.price * a.qty, 0));
    lines.push({ productId: p.id, name: p.name, weight: p.weight, price: p.price, qty, addons, lineTotal });
  }
  const s = db.settings; const subtotal = r2(lines.reduce((a, l) => a + l.lineTotal, 0));
  let deliveryFee = method === 'delivery' && s.deliveryFee > 0 && !(s.freeDeliveryFrom > 0 && subtotal >= s.freeDeliveryFrom) ? s.deliveryFee : 0;
  let discount = 0; const pc = promoCheck(code, subtotal);
  if (pc.ok) { const p = pc.promo; if (p.type === 'pct') discount = subtotal * p.value / 100; else if (p.type === 'fixed') discount = p.value; else deliveryFee = 0; }
  discount = r2(Math.min(discount, subtotal));
  return { lines, errors, subtotal, discount, deliveryFee: r2(deliveryFee), total: r2(subtotal - discount + deliveryFee), promo: pc };
}
async function notifyTelegram(o) {
  const { telegramToken: t, telegramChatId: c } = db.settings; if (!t || !c || typeof fetch !== 'function') return;
  const lines = o.items.map(i => `• ${i.qty ? i.qty + ' × ' + i.name : i.name}${i.addons.map(a => `\n   + ${a.qty} × ${a.name}`).join('')}`).join('\n');
  const text = `🛎 Нова поръчка ${o.no}\n${o.customer.name} · ${o.customer.phone}\n${o.deliveryMethod === 'pickup' ? 'Вземане от място' : o.customer.address}${o.slot ? '\n⏰ ' + o.slot : ''}\n\n${lines}\n\nОбщо: ${o.total.toFixed(2)} €${o.comment ? '\n💬 ' + o.comment : ''}`;
  try { await fetch(`https://api.telegram.org/bot${t}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: c, text }) }); } catch (e) { console.error('Telegram:', e.message); }
}
function publicSettings() {
  const s = db.settings;
  const pick = ['shopName', 'tagline', 'announcement', 'heroImage', 'email', 'phones', 'deliveryZone', 'deliveryDate', 'deadline', 'deliveryFee', 'freeDeliveryFrom', 'minOrder', 'deliverySlots', 'pickupEnabled', 'pickupAddress', 'payCash', 'payBank', 'bankDetails', 'aboutText', 'faq'];
  return Object.fromEntries(pick.map(k => [k, s[k]]));
}
const fmtDate = (iso) => iso ? new Intl.DateTimeFormat('bg-BG', { timeZone: 'Europe/Sofia', dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso)) : '';

/* ---------------- Сесии и ограничения ---------------- */
const sessions = new Map(); const SESSION_MS = 1000 * 60 * 60 * 12;
const hits = new Map();
function rateLimit(key, max, windowMs) {
  const now = Date.now(); const h = (hits.get(key) || []).filter(t => now - t < windowMs);
  h.push(now); hits.set(key, h); return h.length <= max;
}
setInterval(() => { const now = Date.now(); for (const [k, v] of sessions) if (v < now) sessions.delete(k); hits.clear(); }, 60 * 60 * 1000).unref();
const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(x => x[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
const isAdmin = (req) => { const t = cookies(req).eth_sess; const exp = t && sessions.get(t); if (exp && exp > Date.now()) { sessions.set(t, Date.now() + SESSION_MS); return true; } return false; };
const ip = (req) => (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

/* ---------------- HTTP ---------------- */
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; frame-ancestors 'none'"
};
function send(res, code, body, headers = {}) {
  const isStr = typeof body === 'string' || Buffer.isBuffer(body);
  res.writeHead(code, Object.assign({ 'Content-Type': isStr ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, SEC_HEADERS, headers));
  res.end(isStr ? body : JSON.stringify(body));
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(Object.assign(new Error('Твърде голяма заявка'), { code: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(Object.assign(new Error('Невалиден JSON'), { code: 400 })); } });
    req.on('error', reject);
  });
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' };
function serveFile(res, base, rel, cache) {
  const file = path.normalize(path.join(base, rel));
  if (!file.startsWith(base)) return send(res, 403, 'Forbidden');
  fs.stat(file, (e, st) => {
    if (e || !st.isFile()) return send(res, 404, 'Не е намерено');
    res.writeHead(200, Object.assign({ 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': cache }, SEC_HEADERS));
    fs.createReadStream(file).pipe(res);
  });
}

/* ---------------- Маршрути ---------------- */
const routes = [];
const R = (m, p, h, o = {}) => routes.push({ m, re: new RegExp('^' + p.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), h, o });
const crud = (coll, clean) => {
  R('GET', `/api/admin/${coll}`, () => db[coll], { admin: 1 });
  R('POST', `/api/admin/${coll}`, (q, b) => { const x = clean(b, { id: uid(4) }); db[coll].push(x); save(); return x; }, { admin: 1 });
  R('PUT', `/api/admin/${coll}/:id`, (q, b, p) => { const i = db[coll].findIndex(x => x.id === p.id); if (i < 0) throw { code: 404, message: 'Не е намерено' }; db[coll][i] = clean(b, db[coll][i]); save(); return db[coll][i]; }, { admin: 1 });
  R('DELETE', `/api/admin/${coll}/:id`, (q, b, p) => { db[coll] = db[coll].filter(x => x.id !== p.id); save(); return { ok: true }; }, { admin: 1 });
};

/* ---- Публични ---- */
R('GET', '/api/shop', () => {
  const sold = soldMap();
  return {
    settings: publicSettings(), ordering: orderingState(), serverTime: new Date().toISOString(),
    categories: [...db.categories].sort((a, b) => a.sort - b.sort),
    products: db.products.filter(p => p.active).sort((a, b) => (a.sort || 0) - (b.sort || 0)).map(p => ({
      id: p.id, categoryId: p.categoryId, name: p.name, description: p.description, weight: p.weight, price: p.price, oldPrice: p.oldPrice,
      image: p.image, addons: p.addons, tags: p.tags, allergens: p.allergens, kcal: p.kcal, featured: p.featured,
      remaining: p.limit == null ? null : Math.max(0, p.limit - (sold[p.id] || 0))
    }))
  };
});
R('POST', '/api/quote', (q, b) => { const r = priceOrder(b.items, b.deliveryMethod, b.promo); return { subtotal: r.subtotal, discount: r.discount, deliveryFee: r.deliveryFee, total: r.total, promo: { ok: r.promo.ok, msg: r.promo.msg }, errors: r.errors }; });
R('POST', '/api/orders', (q, b, p, req) => {
  if (!rateLimit('o' + ip(req), 8, 10 * 60 * 1000)) throw { code: 429, message: 'Твърде много опити. Опитайте след малко.' };
  if (b.website) return { ok: true, no: 'OK' }; // honeypot срещу ботове
  const st = orderingState(); if (!st.open) throw { code: 400, message: st.reason };
  const s = db.settings; const method = b.deliveryMethod === 'pickup' && s.pickupEnabled ? 'pickup' : 'delivery';
  const c = b.customer || {}; const errs = {};
  const name = str(c.name, 80), phone = str(c.phone, 20), email = str(c.email, 120), address = str(c.address, 250);
  if (name.length < 2) errs.name = 'Въведете име и фамилия';
  if (!phoneOk(phone)) errs.phone = 'Невалиден телефонен номер';
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errs.email = 'Невалиден имейл';
  if (method === 'delivery' && address.length < 5) errs.address = 'Въведете точен адрес';
  if (!b.consent) errs.consent = 'Необходимо е съгласие';
  const pay = b.payment === 'bank' && s.payBank ? 'bank' : 'cash';
  if (Object.keys(errs).length) throw { code: 422, message: 'Моля, проверете данните.', fields: errs };
  const pr = priceOrder(b.items, method, b.promo);
  if (!pr.lines.length) throw { code: 400, message: 'Поръчката е празна.' };
  if (pr.errors.length) throw { code: 409, message: pr.errors.join(' ') };
  if (s.minOrder > 0 && pr.subtotal < s.minOrder) throw { code: 400, message: `Минималната поръчка е ${s.minOrder.toFixed(2)} €.` };
  const slot = s.deliverySlots.includes(b.slot) ? b.slot : '';
  const now = new Date().toISOString();
  const o = {
    id: uid(6), no: 'ETH-' + (++db.seq), token: uid(10), createdAt: now, cycleId: s.cycleId,
    customer: { name, phone, email, address: method === 'delivery' ? address : '' }, deliveryMethod: method, slot,
    comment: str(b.comment, 600), items: pr.lines, subtotal: pr.subtotal, discount: pr.discount,
    promoCode: pr.promo.ok ? pr.promo.promo.code : '', deliveryFee: pr.deliveryFee, total: pr.total,
    payment: pay, paid: false, status: 'new', history: [{ status: 'new', at: now }], adminNote: ''
  };
  if (pr.promo.ok) pr.promo.promo.used = (pr.promo.promo.used || 0) + 1;
  db.orders.push(o); save(); notifyTelegram(o);
  return { ok: true, no: o.no, token: o.token, total: o.total };
});
R('GET', '/api/track', (q) => {
  const o = db.orders.find(x => x.no === q.get('no') && x.token === q.get('t'));
  if (!o) throw { code: 404, message: 'Поръчката не е намерена' };
  return { no: o.no, status: o.status, createdAt: o.createdAt, items: o.items, subtotal: o.subtotal, discount: o.discount, deliveryFee: o.deliveryFee, total: o.total, slot: o.slot, deliveryMethod: o.deliveryMethod, deliveryDate: db.settings.deliveryDate, history: o.history, payment: o.payment, bankDetails: o.payment === 'bank' ? db.settings.bankDetails : '' };
});

/* ---- Админ: вход ---- */
R('POST', '/api/admin/login', (q, b, p, req, res) => {
  if (!rateLimit('l' + ip(req), 10, 15 * 60 * 1000)) throw { code: 429, message: 'Твърде много опити. Изчакайте 15 минути.' };
  if (!checkPw(b.password, db.admin.password)) throw { code: 401, message: 'Грешна парола' };
  const t = uid(24); sessions.set(t, Date.now() + SESSION_MS);
  const secure = (req.headers['x-forwarded-proto'] || '').includes('https') ? '; Secure' : '';
  res.setHeader('Set-Cookie', `eth_sess=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}${secure}`);
  return { ok: true, mustChange: db.admin.mustChange };
});
R('POST', '/api/admin/logout', (q, b, p, req, res) => { sessions.delete(cookies(req).eth_sess); res.setHeader('Set-Cookie', 'eth_sess=; Path=/; Max-Age=0'); return { ok: true }; });
R('GET', '/api/admin/me', () => ({ ok: true, mustChange: db.admin.mustChange }), { admin: 1 });
R('POST', '/api/admin/password', (q, b) => {
  if (!checkPw(b.current, db.admin.password)) throw { code: 400, message: 'Текущата парола е грешна' };
  if (String(b.next || '').length < 8) throw { code: 400, message: 'Новата парола трябва да е поне 8 символа' };
  db.admin.password = hashPw(b.next); db.admin.mustChange = false; save(); return { ok: true };
}, { admin: 1 });

/* ---- Админ: табло ---- */
R('GET', '/api/admin/stats', () => {
  const valid = db.orders.filter(o => o.status !== 'cancelled'); const cyc = valid.filter(o => o.cycleId === db.settings.cycleId);
  const sum = (a) => r2(a.reduce((s, o) => s + o.total, 0));
  const days = {}; const since = Date.now() - 29 * 864e5;
  for (let i = 0; i < 30; i++) { const d = new Date(since + i * 864e5).toISOString().slice(0, 10); days[d] = 0; }
  for (const o of valid) { const d = o.createdAt.slice(0, 10); if (d in days) days[d] = r2(days[d] + o.total); }
  const top = {}; for (const o of valid) for (const i of o.items) { top[i.name] = top[i.name] || { name: i.name, qty: 0, revenue: 0 }; top[i.name].qty += i.qty; top[i.name].revenue = r2(top[i.name].revenue + i.lineTotal); }
  const customers = new Set(valid.map(o => normPhone(o.customer.phone)));
  return {
    cycle: { orders: cyc.length, revenue: sum(cyc), avg: cyc.length ? r2(sum(cyc) / cyc.length) : 0, unpaid: sum(cyc.filter(o => !o.paid)) },
    all: { orders: valid.length, revenue: sum(valid), customers: customers.size },
    newOrders: db.orders.filter(o => o.status === 'new').length,
    byDay: Object.entries(days).map(([d, v]) => ({ d, v })),
    top: Object.values(top).sort((a, b) => b.revenue - a.revenue).slice(0, 8),
    ordering: orderingState(), deadline: db.settings.deadline, deliveryDate: db.settings.deliveryDate, mustChange: db.admin.mustChange
  };
}, { admin: 1 });

/* ---- Админ: поръчки ---- */
R('GET', '/api/admin/orders', () => [...db.orders].reverse(), { admin: 1 });
R('PATCH', '/api/admin/orders/:id', (q, b, p) => {
  const o = db.orders.find(x => x.id === p.id); if (!o) throw { code: 404, message: 'Не е намерена' };
  if (b.status && STATUSES.includes(b.status) && b.status !== o.status) { o.status = b.status; o.history.push({ status: b.status, at: new Date().toISOString() }); }
  if (typeof b.paid === 'boolean') o.paid = b.paid;
  if (b.adminNote !== undefined) o.adminNote = str(b.adminNote, 1000);
  save(); return o;
}, { admin: 1 });
R('DELETE', '/api/admin/orders/:id', (q, b, p) => { db.orders = db.orders.filter(x => x.id !== p.id); save(); return { ok: true }; }, { admin: 1 });
R('GET', '/api/admin/orders.csv', (q, b, p, req, res) => {
  const cyc = q.get('cycle'); const list = db.orders.filter(o => !cyc || o.cycleId === cyc);
  const esc = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const rows = [['Номер', 'Дата', 'Статус', 'Име', 'Телефон', 'Имейл', 'Адрес', 'Час', 'Продукти', 'Междинна', 'Отстъпка', 'Доставка', 'Общо', 'Плащане', 'Платена', 'Коментар']];
  for (const o of list) rows.push([o.no, fmtDate(o.createdAt), ST_BG[o.status] || o.status, o.customer.name, o.customer.phone, o.customer.email, o.customer.address, o.slot,
    o.items.map(i => (i.qty ? `${i.qty}x ${i.name}` : i.name) + i.addons.map(a => ` +${a.qty}x ${a.name}`).join('')).join('; '),
    o.subtotal, o.discount, o.deliveryFee, o.total, o.payment === 'bank' ? 'банков превод' : 'в брой', o.paid ? 'да' : 'не', o.comment]);
  const csv = '\ufeff' + rows.map(r => r.map(esc).join(';')).join('\r\n');
  send(res, 200, csv, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="porachki-${new Date().toISOString().slice(0, 10)}.csv"` });
  return undefined;
}, { admin: 1, raw: 1 });

/* ---- Админ: каталог ---- */
crud('products', (b, cur) => {
  const addons = (Array.isArray(b.addons) ? b.addons : []).filter(a => str(a.name)).slice(0, 20).map(a => ({ id: a.id || uid(3), name: str(a.name, 120), price: r2(Math.max(0, num(a.price))) }));
  return Object.assign({}, cur, {
    name: str(b.name, 120) || 'Нов продукт', categoryId: str(b.categoryId, 20), description: str(b.description, 1500), weight: str(b.weight, 40),
    price: r2(Math.max(0, num(b.price))), oldPrice: num(b.oldPrice) > 0 ? r2(num(b.oldPrice)) : null, image: str(b.image, 300),
    addons, tags: (Array.isArray(b.tags) ? b.tags : []).filter(t => TAGS.includes(t)), allergens: str(b.allergens, 200),
    kcal: num(b.kcal) > 0 ? Math.round(num(b.kcal)) : null, limit: b.limit === '' || b.limit == null ? null : Math.max(0, Math.floor(num(b.limit))),
    active: !!b.active, featured: !!b.featured, sort: num(b.sort, cur.sort || db.products.length + 1)
  });
});
crud('categories', (b, cur) => Object.assign({}, cur, { name: str(b.name, 60) || 'Категория', sort: num(b.sort, cur.sort || db.categories.length + 1) }));
crud('promos', (b, cur) => {
  const code = str(b.code, 30).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!code) throw { code: 400, message: 'Въведете код' };
  if (db.promos.some(p => p.code === code && p.id !== cur.id)) throw { code: 400, message: 'Кодът вече съществува' };
  return Object.assign({ used: 0 }, cur, { code, type: ['pct', 'fixed', 'delivery'].includes(b.type) ? b.type : 'pct', value: r2(Math.max(0, num(b.value))), minSubtotal: r2(Math.max(0, num(b.minSubtotal))), maxUses: Math.max(0, Math.floor(num(b.maxUses))), expires: /^\d{4}-\d{2}-\d{2}$/.test(b.expires || '') ? b.expires : '', active: !!b.active });
});
R('POST', '/api/admin/products/reorder', (q, b) => { (b.ids || []).forEach((id, i) => { const p = db.products.find(x => x.id === id); if (p) p.sort = i + 1; }); save(); return { ok: true }; }, { admin: 1 });
R('POST', '/api/admin/products/:id/duplicate', (q, b, p) => { const src = db.products.find(x => x.id === p.id); if (!src) throw { code: 404, message: 'Няма продукт' }; const c = JSON.parse(JSON.stringify(src)); c.id = uid(4); c.name += ' (копие)'; c.active = false; c.sort = db.products.length + 1; db.products.push(c); save(); return c; }, { admin: 1 });
R('POST', '/api/admin/upload', (q, b) => {
  const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(b.data || ''); if (!m) throw { code: 400, message: 'Позволени са JPG, PNG или WEBP' };
  const buf = Buffer.from(m[2], 'base64'); const sig = buf.subarray(0, 12).toString('hex');
  const okSig = (m[1] === 'jpeg' && sig.startsWith('ffd8ff')) || (m[1] === 'png' && sig.startsWith('89504e47')) || (m[1] === 'webp' && buf.subarray(8, 12).toString() === 'WEBP');
  if (!okSig) throw { code: 400, message: 'Файлът не е валидно изображение' };
  const name = Date.now().toString(36) + uid(4) + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]);
  fs.writeFileSync(path.join(UPLOADS, name), buf); return { url: '/uploads/' + name };
}, { admin: 1, limit: 12e6 });

/* ---- Админ: клиенти, кухня, настройки ---- */
R('GET', '/api/admin/customers', () => {
  const m = {};
  for (const o of db.orders) {
    const k = normPhone(o.customer.phone); const c = m[k] = m[k] || { phone: o.customer.phone, name: '', email: '', address: '', orders: 0, spent: 0, first: o.createdAt, last: o.createdAt };
    c.name = o.customer.name; c.email = o.customer.email || c.email; c.address = o.customer.address || c.address; c.last = o.createdAt;
    if (o.status !== 'cancelled') { c.orders++; c.spent = r2(c.spent + o.total); }
  }
  return Object.values(m).sort((a, b) => b.spent - a.spent);
}, { admin: 1 });
R('GET', '/api/admin/kitchen', (q) => {
  const cyc = q.get('cycle') || db.settings.cycleId; const list = db.orders.filter(o => o.cycleId === cyc && o.status !== 'cancelled');
  const agg = {};
  for (const o of list) for (const i of o.items) {
    const a = agg[i.productId] = agg[i.productId] || { name: i.name, weight: i.weight, qty: 0, addons: {} }; a.qty += i.qty;
    for (const ad of i.addons) a.addons[ad.name] = (a.addons[ad.name] || 0) + ad.qty;
  }
  const cycles = [...new Set(db.orders.map(o => o.cycleId))].reverse();
  return { cycleId: cyc, current: db.settings.cycleId, cycles, orders: list, products: Object.values(agg) };
}, { admin: 1 });
R('GET', '/api/admin/settings', () => db.settings, { admin: 1 });
R('PUT', '/api/admin/settings', (q, b) => {
  const s = db.settings;
  for (const k of ['shopName', 'tagline', 'announcement', 'heroImage', 'email', 'phones', 'deliveryZone', 'deliveryDate', 'closedMessage', 'pickupAddress', 'bankDetails', 'aboutText', 'telegramToken', 'telegramChatId']) if (b[k] !== undefined) s[k] = str(b[k], 2000);
  for (const k of ['deliveryFee', 'freeDeliveryFrom', 'minOrder']) if (b[k] !== undefined) s[k] = r2(Math.max(0, num(b[k])));
  for (const k of ['orderingOpen', 'pickupEnabled', 'payCash', 'payBank']) if (b[k] !== undefined) s[k] = !!b[k];
  if (b.deadline !== undefined) s.deadline = b.deadline && !isNaN(Date.parse(b.deadline)) ? new Date(b.deadline).toISOString() : '';
  if (Array.isArray(b.deliverySlots)) s.deliverySlots = b.deliverySlots.map(x => str(x, 40)).filter(Boolean).slice(0, 12);
  if (Array.isArray(b.faq)) s.faq = b.faq.map(f => ({ q: str(f.q, 200), a: str(f.a, 1000) })).filter(f => f.q).slice(0, 30);
  if (!s.payCash && !s.payBank) s.payCash = true;
  save(); return s;
}, { admin: 1 });
R('POST', '/api/admin/cycle', (q, b) => {
  const s = db.settings; s.cycleId = 'C' + Date.now().toString(36);
  if (b.deadline && !isNaN(Date.parse(b.deadline))) s.deadline = new Date(b.deadline).toISOString();
  if (b.deliveryDate !== undefined) s.deliveryDate = str(b.deliveryDate, 80);
  s.orderingOpen = true; save(); return s;
}, { admin: 1 });
R('POST', '/api/admin/telegram-test', async () => {
  const { telegramToken: t, telegramChatId: c } = db.settings; if (!t || !c) throw { code: 400, message: 'Попълнете Bot Token и Chat ID и запазете.' };
  const r = await fetch(`https://api.telegram.org/bot${t}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: c, text: '✅ Тест от ' + db.settings.shopName }) });
  if (!r.ok) throw { code: 400, message: 'Telegram върна грешка ' + r.status }; return { ok: true };
}, { admin: 1 });
R('GET', '/api/admin/backup', (q, b, p, req, res) => {
  const copy = Object.assign({}, db, { admin: undefined });
  send(res, 200, JSON.stringify(copy, null, 1), { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="eattoheal-backup-${new Date().toISOString().slice(0, 10)}.json"` });
}, { admin: 1, raw: 1 });
R('POST', '/api/admin/restore', (q, b) => {
  if (!b || !Array.isArray(b.products) || !Array.isArray(b.orders) || !b.settings) throw { code: 400, message: 'Невалиден архив' };
  const admin = db.admin; db = Object.assign(seed(), b, { admin }); flush(); return { ok: true };
}, { admin: 1, limit: 50e6 });

/* ---------------- Сървър ---------------- */
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'); const pth = decodeURIComponent(url.pathname);
  try {
    if (pth.startsWith('/api/')) {
      for (const r of routes) {
        if (r.m !== req.method) continue; const m = r.re.exec(pth); if (!m) continue;
        if (r.o.admin && !isAdmin(req)) return send(res, 401, { error: 'Нужен е вход' });
        if (r.o.admin && req.method !== 'GET') { const o = req.headers.origin; if (o && new URL(o).host !== req.headers.host) return send(res, 403, { error: 'Забранено' }); }
        const body = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await readBody(req, r.o.limit || 200e3) : {};
        const out = await r.h(url.searchParams, body, m.groups || {}, req, res);
        if (r.o.raw) return; return send(res, 200, out);
      }
      return send(res, 404, { error: 'Няма такъв адрес' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    if (pth.startsWith('/uploads/')) return serveFile(res, UPLOADS, pth.slice(9), 'public, max-age=31536000, immutable');
    if (pth === '/admin' || pth === '/admin/') return serveFile(res, PUB, 'admin/index.html', 'no-cache');
    if (pth === '/health') return send(res, 200, 'ok');
    return serveFile(res, PUB, pth === '/' ? 'index.html' : pth, pth.endsWith('.html') || pth === '/' ? 'no-cache' : 'public, max-age=3600');
  } catch (e) {
    const code = e.code && Number.isInteger(e.code) ? e.code : 500;
    if (code === 500) console.error(e);
    if (!res.headersSent) send(res, code, { error: code === 500 ? 'Вътрешна грешка' : e.message, fields: e.fields });
  }
});
server.listen(PORT, () => console.log(`Eat to Heal работи на http://localhost:${PORT}  ·  Админ: /admin`));
