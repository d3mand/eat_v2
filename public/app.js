(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const eur = (v) => (Number(v) || 0).toFixed(2).replace('.', ',') + ' €';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('eth_' + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('eth_' + k, JSON.stringify(v)); } catch {} } };
const TAGS = { vegan: '🌱 Веган', gluten_free: '🌾 Без глутен', sugar_free: '🍯 Без захар', oil_free: '💧 Без олио', dairy_free: '🥛 Без мляко', raw: '🥗 Сурово', spicy: '🌶️ Люто', new: '✨ Ново', hit: '⭐ Хит' };
const STATUS = { new: ['📝', 'Получена'], confirmed: ['✅', 'Потвърдена'], preparing: ['👩‍🍳', 'Приготвя се'], delivering: ['🚚', 'На път към вас'], delivered: ['🏡', 'Доставена'], cancelled: ['✖', 'Отказана'] };
const fmtDT = (iso) => iso ? new Intl.DateTimeFormat('bg-BG', { timeZone: 'Europe/Sofia', weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '';

let SHOP = null, cart = store.get('cart', {}), cat = 'all', tagF = new Set(), q = '', method = 'delivery', promo = store.get('promo', ''), quote = null, skew = 0;

function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), 2600); }
async function api(url, body) {
  const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Грешка при връзката'), { fields: j.fields });
  return j;
}

/* ---------- Зареждане ---------- */
async function load() {
  try { SHOP = await api('/api/shop'); }
  catch { $('#grid').innerHTML = '<div class="empty">Менюто не може да се зареди. Проверете връзката и опитайте отново.</div>'; return; }
  skew = Date.parse(SHOP.serverTime) - Date.now();
  // чистим количката от продукти, които вече ги няма
  for (const id of Object.keys(cart)) if (!SHOP.products.some(p => p.id === id)) delete cart[id];
  header(); filters(); render(); formSetup(); refresh(); track();
}

function header() {
  const s = SHOP.settings;
  document.title = `${s.shopName} – поръчай онлайн`;
  $('#shopName').textContent = s.shopName;
  if (s.heroImage) { const i = $('#heroImg'); i.src = s.heroImage; i.alt = s.shopName; i.hidden = false; $('#heroFallback').hidden = true; }
  if (s.announcement) { $('#announce').textContent = s.announcement; $('#announce').hidden = false; }
  $('#tagline').textContent = s.tagline;
  $('#aboutText').textContent = s.aboutText;
  const phones = String(s.phones || '').split(/[,;]/).map(x => x.trim()).filter(Boolean);
  const contacts = [...phones.map(p => `<a href="tel:${esc(p.replace(/\s/g, ''))}">${esc(p)}</a>`), s.email ? `<a href="mailto:${esc(s.email)}">${esc(s.email)}</a>` : ''].filter(Boolean).join(' · ');
  $('#contactTxt').innerHTML = contacts; $('#footContacts').innerHTML = contacts;
  $('#deliveryTxt').textContent = [s.deliveryDate, s.deliveryZone ? 'до адрес в ' + s.deliveryZone : ''].filter(Boolean).join(', ') || '—';
  if (s.deadline) { $('#deadlineTxt').textContent = fmtDT(s.deadline); $('#stepDeadline').textContent = 'до ' + fmtDT(s.deadline); }
  else $('#deadlinePill').hidden = true;
  if (s.deliveryDate) $('#stepDelivery').textContent = 'прясно сготвено на ' + s.deliveryDate;
  if (!SHOP.ordering.open) { $('#closedMsg').textContent = '⛔ ' + SHOP.ordering.reason; $('#closedMsg').hidden = false; }
  $('#faq').innerHTML = (s.faq || []).map(f => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('') || '<p class="muted">Няма въпроси.</p>';
  tick(); setInterval(tick, 1000);
}
function tick() {
  const d = SHOP.settings.deadline; if (!d) return;
  const ms = Date.parse(d) - (Date.now() + skew), el = $('#countdown');
  if (ms <= 0) { el.textContent = 'изтече'; if (SHOP.ordering.open) { SHOP.ordering = { open: false, reason: 'Срокът за поръчки изтече. Очаквайте следващото меню!' }; $('#closedMsg').textContent = '⛔ ' + SHOP.ordering.reason; $('#closedMsg').hidden = false; refresh(); } return; }
  const dd = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60, s = Math.floor(ms / 1e3) % 60;
  el.textContent = 'остават ' + (dd ? dd + ' д ' : '') + `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  el.classList.toggle('urgent', ms < 3 * 36e5);
}

/* ---------- Меню ---------- */
function filters() {
  const used = new Set(SHOP.products.map(p => p.categoryId));
  const cats = SHOP.categories.filter(c => used.has(c.id));
  $('#cats').innerHTML = `<button class="chip on" data-c="all" type="button">Всички</button>` + cats.map(c => `<button class="chip" data-c="${esc(c.id)}" type="button">${esc(c.name)}</button>`).join('');
  $('#cats').hidden = cats.length < 2;
  const tags = Object.keys(TAGS).filter(t => SHOP.products.some(p => p.tags.includes(t)));
  $('#tagFilters').innerHTML = tags.map(t => `<button class="chip" data-t="${t}" type="button" aria-pressed="false">${TAGS[t]}</button>`).join('');
  $('#cats').onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; cat = b.dataset.c; $$('#cats .chip').forEach(x => x.classList.toggle('on', x === b)); render(); };
  $('#tagFilters').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; const t = b.dataset.t; tagF.has(t) ? tagF.delete(t) : tagF.add(t); b.classList.toggle('on'); b.setAttribute('aria-pressed', tagF.has(t)); render(); };
  let to; $('#q').oninput = e => { clearTimeout(to); to = setTimeout(() => { q = e.target.value.trim().toLowerCase(); render(); }, 150); };
}
const line = (id) => cart[id] || { qty: 0, addons: {} };
function stepper(kind, pid, aid, val, max, label) {
  const dis = !SHOP.ordering.open;
  return `<div class="step" data-k="${kind}" data-p="${esc(pid)}"${aid ? ` data-a="${esc(aid)}"` : ''}>
    <button type="button" data-d="-1" aria-label="Намали ${esc(label)}" ${dis || val <= 0 ? 'disabled' : ''}>−</button>
    <input type="number" inputmode="numeric" min="0" max="${max}" value="${val}" aria-label="Количество ${esc(label)}" ${dis ? 'disabled' : ''}>
    <button type="button" data-d="1" aria-label="Увеличи ${esc(label)}" ${dis || val >= max ? 'disabled' : ''}>+</button></div>`;
}
function card(p, i) {
  const l = line(p.id), max = p.remaining == null ? 99 : p.remaining, out = p.remaining === 0;
  const inCart = l.qty > 0 || Object.values(l.addons).some(Boolean);
  const badges = [out ? '<span class="bdg out">Изчерпано</span>' : '', p.oldPrice ? `<span class="bdg hot">−${Math.round((1 - p.price / p.oldPrice) * 100)}%</span>` : '', ...p.tags.slice(0, 3).map(t => `<span class="bdg">${TAGS[t] || ''}</span>`)].join('');
  return `<article class="prod${inCart ? ' inCart' : ''}${out ? ' soldout' : ''}" data-id="${esc(p.id)}">
   <div class="ph" data-zoom="${esc(p.id)}" role="button" tabindex="0" aria-label="Виж детайли за ${esc(p.name)}">${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" decoding="async" width="640" height="400">` : '🍲'}<div class="badges">${badges}</div></div>
   <div class="pb">
    <div class="pt"><h3>${i + 1}. ${esc(p.name)}</h3><span class="price">${eur(p.price)}${p.oldPrice ? `<s>${eur(p.oldPrice)}</s>` : ''}</span></div>
    ${p.weight ? `<div class="wt">${esc(p.weight)}</div>` : ''}
    <p class="desc">${esc(p.description)}</p>
    <div class="meta">${p.kcal ? `<span>🔥 ${p.kcal} kcal</span>` : ''}${p.allergens ? `<span>⚠️ Алергени: ${esc(p.allergens)}</span>` : ''}</div>
    ${p.remaining != null && !out && p.remaining <= 10 ? `<div class="left">Остават само ${p.remaining} бр.</div>` : ''}
    <div class="qrow"><div class="lbl">Количество</div>${stepper('p', p.id, '', l.qty, max, p.name)}</div>
    ${p.addons.length ? `<div class="qrow"><div class="lbl">Добавки <span>избери количество за всяка</span></div>${p.addons.map(a => `<div class="addon"><div><b>${esc(a.name)}</b><small>${eur(a.price)} / бр.</small></div>${stepper('a', p.id, a.id, l.addons[a.id] || 0, 99, a.name)}</div>`).join('')}</div>` : ''}
   </div></article>`;
}
function visible() {
  return SHOP.products.filter(p => (cat === 'all' || p.categoryId === cat) && [...tagF].every(t => p.tags.includes(t)) && (!q || (p.name + ' ' + p.description).toLowerCase().includes(q)));
}
function render() {
  const list = visible();
  $('#grid').innerHTML = list.length ? list.map(p => card(p, SHOP.products.indexOf(p))).join('') : '<div class="empty">Няма ястия по избраните критерии.</div>';
}
function setQty(pid, aid, v) {
  const p = SHOP.products.find(x => x.id === pid); if (!p) return;
  const max = aid ? 99 : (p.remaining == null ? 99 : p.remaining);
  v = Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));
  const l = cart[pid] = cart[pid] || { qty: 0, addons: {} };
  if (aid) { if (v) l.addons[aid] = v; else delete l.addons[aid]; } else l.qty = v;
  if (!l.qty && !Object.keys(l.addons).length) delete cart[pid];
  store.set('cart', cart);
  const el = $(`.prod[data-id="${CSS.escape(pid)}"]`);
  if (el) { const idx = SHOP.products.indexOf(p); el.outerHTML = card(p, idx); }
  refresh();
}
$('#grid').addEventListener('click', e => {
  const b = e.target.closest('.step button'); if (b) { const s = b.closest('.step'); const cur = Number($('input', s).value) || 0; setQty(s.dataset.p, s.dataset.a, cur + Number(b.dataset.d)); return; }
  const z = e.target.closest('[data-zoom]'); if (z) details(z.dataset.zoom);
});
$('#grid').addEventListener('change', e => { const s = e.target.closest('.step'); if (s) setQty(s.dataset.p, s.dataset.a, e.target.value); });
$('#grid').addEventListener('keydown', e => { const z = e.target.closest('[data-zoom]'); if (z && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); details(z.dataset.zoom); } });

function details(id) {
  const p = SHOP.products.find(x => x.id === id); if (!p) return;
  openDlg(`<button class="dlg-close" data-close aria-label="Затвори">✕</button>
   <div class="dlg-img">${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.name)}">` : '🍲'}</div>
   <div class="dlg-b"><div class="pt"><h3 style="font-size:1.7rem">${esc(p.name)}</h3><span class="price">${eur(p.price)}</span></div>
   <div class="wt">${esc(p.weight)}</div><p style="margin:10px 0">${esc(p.description)}</p>
   <div class="meta">${p.tags.map(t => `<span>${TAGS[t] || ''}</span>`).join('')}${p.kcal ? `<span>🔥 ${p.kcal} kcal</span>` : ''}</div>
   ${p.allergens ? `<p class="small" style="margin-top:8px"><b>Алергени:</b> ${esc(p.allergens)}</p>` : ''}
   <button class="btn" style="margin-top:16px;width:100%" data-close data-add="${esc(p.id)}" ${!SHOP.ordering.open || p.remaining === 0 ? 'disabled' : ''}>Добави 1 бр. към поръчката</button></div>`);
}
function openDlg(html) { const d = $('#dlg'); $('#dlgBody').innerHTML = html; d.showModal(); }
$('#dlg').addEventListener('click', e => {
  const a = e.target.closest('[data-add]'); if (a) { setQty(a.dataset.add, '', line(a.dataset.add).qty + 1); toast('Добавено към поръчката'); }
  if (e.target.closest('[data-close]') || e.target === $('#dlg')) $('#dlg').close();
});

/* ---------- Количка ---------- */
function items() { return Object.entries(cart).map(([productId, l]) => ({ productId, qty: l.qty, addons: Object.entries(l.addons).map(([addonId, qty]) => ({ addonId, qty })) })); }
function localTotals() {
  let sub = 0, rows = [], count = 0;
  for (const [pid, l] of Object.entries(cart)) {
    const p = SHOP.products.find(x => x.id === pid); if (!p) continue;
    if (l.qty) { rows.push({ pid, aid: '', name: p.name, qty: l.qty, sum: p.price * l.qty }); sub += p.price * l.qty; count += l.qty; }
    for (const [aid, q] of Object.entries(l.addons)) { const a = p.addons.find(x => x.id === aid); if (!a) continue; rows.push({ pid, aid, name: a.name, sub: p.name, qty: q, sum: a.price * q }); sub += a.price * q; count += q; }
  }
  return { rows, sub: Math.round(sub * 100) / 100, count };
}
let qT;
function refresh(fromQuote) {
  const s = SHOP.settings, t = localTotals();
  $('#cartLines').innerHTML = t.rows.length ? t.rows.map(r => `<div class="cl"><span>${r.qty} × ${esc(r.name)}</span><b>${eur(r.sum)}</b>${r.sub ? `<small>добавка към ${esc(r.sub)}</small>` : ''}<button type="button" class="x" data-rm="${esc(r.pid)}" data-a="${esc(r.aid)}">премахни</button></div>`).join('')
    : '<p class="muted small">Избери количество от менюто или от добавките, за да видиш поръчката си.</p>';
  const fee = method === 'delivery' && s.deliveryFee > 0 && !(s.freeDeliveryFrom > 0 && t.sub >= s.freeDeliveryFrom) ? s.deliveryFee : 0;
  const fb = method === 'delivery' && s.deliveryFee > 0 && s.freeDeliveryFrom > 0 && t.sub > 0;
  $('#freeBar').hidden = !fb;
  if (fb) { const left = s.freeDeliveryFrom - t.sub; $('#freeTxt').innerHTML = left > 0 ? `Още <b>${eur(left)}</b> до безплатна доставка` : '🎉 Доставката е безплатна!'; $('#freeFill').style.width = Math.min(100, t.sub / s.freeDeliveryFrom * 100) + '%'; }
  const useQ = quote && promo;
  const disc = useQ ? quote.discount : 0, feeF = useQ ? quote.deliveryFee : fee, total = useQ ? quote.total : t.sub + fee;
  $('#totals').innerHTML = (t.count ? `<div class="trow"><span>Междинна сума</span><span>${eur(t.sub)}</span></div>` +
    (disc ? `<div class="trow ok"><span>Отстъпка (${esc(promo)})</span><span>−${eur(disc)}</span></div>` : '') +
    (method === 'delivery' && (s.deliveryFee > 0) ? `<div class="trow"><span>Доставка</span><span>${feeF ? eur(feeF) : 'Безплатна'}</span></div>` : '') : '') +
    `<div class="trow big"><span>Общо</span><b>${eur(t.count ? total : 0)}</b></div>` +
    (s.minOrder > 0 && t.count && t.sub < s.minOrder ? `<p class="small" style="color:var(--rust)">Минимална поръчка: ${eur(s.minOrder)}</p>` : '');
  $('#mbar').hidden = !t.count; $('#mbarCount').textContent = t.count + ' бр.'; $('#mbarTotal').textContent = eur(t.count ? total : 0);
  const btn = $('#submitBtn'); btn.disabled = !SHOP.ordering.open; btn.textContent = SHOP.ordering.open ? 'Изпрати поръчката' : 'Поръчките са затворени';
  if (!fromQuote && promo && t.count) { clearTimeout(qT); qT = setTimeout(getQuote, 300); }
}
async function getQuote() {
  try { quote = await api('/api/quote', { items: items(), deliveryMethod: method, promo }); const m = $('#promoMsg'); m.textContent = quote.promo.ok ? '✓ Кодът е приложен: ' + quote.promo.msg : quote.promo.msg; m.style.color = quote.promo.ok ? 'var(--ok)' : 'var(--red)'; if (!quote.promo.ok) quote = null; refresh(true); } catch {}
}
$('#cartLines').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (!b) return; setQty(b.dataset.rm, b.dataset.a, 0); });
$('#mbar').onclick = () => $('#side').scrollIntoView({ behavior: 'smooth' });

/* ---------- Форма ---------- */
function formSetup() {
  const s = SHOP.settings, f = $('#orderForm');
  const saved = store.get('customer', null);
  if (saved) for (const k of ['name', 'phone', 'email', 'address']) if (saved[k]) f[k].value = saved[k];
  if (s.pickupEnabled) { $('#methodSeg').hidden = false; $('#pickupInfo').textContent = s.pickupAddress ? '📍 Адрес за вземане: ' + s.pickupAddress : ''; }
  $('#methodSeg').onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; method = b.dataset.m; $$('#methodSeg button').forEach(x => x.classList.toggle('on', x === b)); $('#addrBox').hidden = method === 'pickup'; $('#pickupInfo').hidden = method !== 'pickup'; refresh(); };
  if (s.deliverySlots?.length) { $('#slotBox').hidden = false; f.slot.innerHTML = '<option value="">Без значение</option>' + s.deliverySlots.map(x => `<option>${esc(x)}</option>`).join(''); }
  const pays = [s.payCash && ['cash', '💵 В брой при получаване'], s.payBank && ['bank', '🏦 Банков превод']].filter(Boolean);
  $('#payBox').innerHTML = '<legend>Плащане</legend>' + pays.map((p, i) => `<label class="radio"><input type="radio" name="payment" value="${p[0]}" ${i ? '' : 'checked'}> <span>${p[1]}</span></label>`).join('');
  $('#payBox').hidden = pays.length < 2 && !s.payBank;
  if (promo) { f.promo.value = promo; }
  $('#promoBtn').onclick = () => { promo = f.promo.value.trim().toUpperCase(); store.set('promo', promo); quote = null; if (!promo) { $('#promoMsg').textContent = ''; refresh(); return; } if (!localTotals().count) { $('#promoMsg').textContent = 'Първо добавете продукти.'; return; } getQuote(); };
  f.promo.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#promoBtn').click(); } };
  f.addEventListener('input', e => { if (e.target.name) { e.target.classList.remove('invalid'); const er = $(`.err[data-for="${e.target.name}"]`); if (er) er.textContent = ''; } });
  f.onsubmit = submit;
}
function fieldErr(name, msg) { const f = $('#orderForm'); const el = f[name]; if (el && el.classList) el.classList.toggle('invalid', !!msg); const er = $(`.err[data-for="${name}"]`); if (er) er.textContent = msg || ''; }
async function submit(e) {
  e.preventDefault(); const f = e.target, s = SHOP.settings, t = localTotals();
  $('#formErr').textContent = '';
  const v = { name: f.name.value.trim(), phone: f.phone.value.trim(), email: f.email.value.trim(), address: f.address.value.trim() };
  const errs = {};
  if (!t.count) { $('#formErr').textContent = 'Изберете поне едно ястие или добавка.'; $('#menu').scrollIntoView({ behavior: 'smooth' }); return; }
  if (v.name.length < 2) errs.name = 'Въведете име и фамилия';
  if (!/^0[2-9]\d{7,8}$/.test(v.phone.replace(/[^\d+]/g, '').replace(/^\+?359/, '0'))) errs.phone = 'Невалиден телефонен номер';
  if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) errs.email = 'Невалиден имейл';
  if (method === 'delivery' && v.address.length < 5) errs.address = 'Въведете точен адрес';
  if (!f.consent.checked) errs.consent = 'Необходимо е съгласие';
  if (s.minOrder > 0 && t.sub < s.minOrder) { $('#formErr').textContent = `Минималната поръчка е ${eur(s.minOrder)}.`; return; }
  ['name', 'phone', 'email', 'address', 'consent'].forEach(k => fieldErr(k, errs[k]));
  if (Object.keys(errs).length) { const first = f[Object.keys(errs)[0]]; first.focus(); return; }
  const btn = $('#submitBtn'); btn.disabled = true; btn.textContent = 'Изпращане…';
  try {
    const r = await api('/api/orders', { customer: v, items: items(), deliveryMethod: method, slot: f.slot.value, payment: (f.payment && f.payment.value) || 'cash', comment: f.comment.value, promo, consent: true, website: f.website.value });
    if (f.remember.checked) store.set('customer', v); else localStorage.removeItem('eth_customer');
    const orders = store.get('orders', []); orders.unshift({ no: r.no, t: r.token, at: Date.now() }); store.set('orders', orders.slice(0, 10));
    cart = {}; store.set('cart', cart); promo = ''; store.set('promo', ''); quote = null; render(); refresh();
    const link = `${location.origin}/?track=${encodeURIComponent(r.no)}&t=${encodeURIComponent(r.token)}`;
    f.hidden = true; $('#formTitle').hidden = true;
    $('#success').hidden = false;
    $('#success').innerHTML = `<div class="big">🌿</div><h3>Благодарим, ${esc(v.name.split(' ')[0])}!</h3><p>Поръчка <b>${esc(r.no)}</b> на стойност <b>${eur(r.total)}</b> е приета.</p>
      <p class="small muted" style="margin:8px 0">${s.deliveryDate ? 'Доставка: ' + esc(s.deliveryDate) + '. ' : ''}Ще се свържем с вас по телефона при нужда.</p>
      ${(f.payment && f.payment.value === 'bank' && s.bankDetails) ? `<p class="small" style="background:#f7efea;padding:10px;border-radius:10px;text-align:left;white-space:pre-line"><b>Данни за превод:</b>\n${esc(s.bankDetails)}\nОснование: ${esc(r.no)}</p>` : ''}
      <a class="btn" href="${esc(link)}" style="margin-top:10px">Проследи поръчката</a>
      <button class="btn ghost" type="button" id="copyLink" style="margin-top:8px">Копирай линка</button>
      <button class="btn ghost" type="button" id="newOrder" style="margin-top:8px">Нова поръчка</button>`;
    $('#copyLink').onclick = () => navigator.clipboard?.writeText(link).then(() => toast('Линкът е копиран'));
    $('#newOrder').onclick = () => { f.hidden = false; $('#formTitle').hidden = false; $('#success').hidden = true; f.comment.value = ''; };
    $('#checkoutCard').scrollIntoView({ behavior: 'smooth' });
    SHOP = await api('/api/shop'); render();
  } catch (err) {
    $('#formErr').textContent = err.message;
    if (err.fields) Object.entries(err.fields).forEach(([k, m]) => fieldErr(k, m));
    try { SHOP = await api('/api/shop'); render(); } catch {}
  } finally { btn.disabled = !SHOP.ordering.open; btn.textContent = SHOP.ordering.open ? 'Изпрати поръчката' : 'Поръчките са затворени'; }
}

/* ---------- Проследяване ---------- */
async function track() {
  const u = new URLSearchParams(location.search); const no = u.get('track'), t = u.get('t'); if (!no || !t) return;
  try {
    const o = await api(`/api/track?no=${encodeURIComponent(no)}&t=${encodeURIComponent(t)}`);
    const flow = o.status === 'cancelled' ? ['new', 'cancelled'] : ['new', 'confirmed', 'preparing', 'delivering', 'delivered'];
    const idx = flow.indexOf(o.status);
    openDlg(`<button class="dlg-close" data-close aria-label="Затвори">✕</button><div class="dlg-b"><h3 style="font-size:1.7rem">Поръчка ${esc(o.no)}</h3>
      <p class="muted small">Направена: ${fmtDT(o.createdAt)}${o.deliveryDate ? ' · Доставка: ' + esc(o.deliveryDate) : ''}${o.slot ? ', ' + esc(o.slot) : ''}</p>
      <div class="timeline">${flow.map((s, i) => `<div class="tl${i <= idx ? ' on' : ''}"><i>${STATUS[s][0]}</i><b>${STATUS[s][1]}</b></div>`).join('')}</div>
      ${o.items.map(i => `<div class="cl"><span>${i.qty ? i.qty + ' × ' + esc(i.name) : esc(i.name)}${i.addons.map(a => `<br><small>+ ${a.qty} × ${esc(a.name)}</small>`).join('')}</span><b>${eur(i.lineTotal)}</b></div>`).join('')}
      <div class="totals">${o.discount ? `<div class="trow ok"><span>Отстъпка</span><span>−${eur(o.discount)}</span></div>` : ''}${o.deliveryFee ? `<div class="trow"><span>Доставка</span><span>${eur(o.deliveryFee)}</span></div>` : ''}<div class="trow big"><span>Общо</span><b>${eur(o.total)}</b></div></div>
      ${o.bankDetails ? `<p class="small" style="white-space:pre-line;margin-top:10px"><b>Данни за превод:</b>\n${esc(o.bankDetails)}\nОснование: ${esc(o.no)}</p>` : ''}</div>`);
  } catch (e) { toast(e.message); }
}

load();
})();
