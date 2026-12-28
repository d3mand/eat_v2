(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const eur = (v) => (Number(v) || 0).toFixed(2).replace('.', ',') + ' €';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dt = (iso, o = { dateStyle: 'short', timeStyle: 'short' }) => iso ? new Intl.DateTimeFormat('bg-BG', Object.assign({ timeZone: 'Europe/Sofia' }, o)).format(new Date(iso)) : '—';
const toLocalInput = (iso) => { if (!iso) return ''; const d = new Date(iso); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
const TAGS = { vegan: '🌱 Веган', gluten_free: '🌾 Без глутен', sugar_free: '🍯 Без захар', oil_free: '💧 Без олио', dairy_free: '🥛 Без мляко', raw: '🥗 Сурово', spicy: '🌶️ Люто', new: '✨ Ново', hit: '⭐ Хит' };
const ST = { new: 'Нова', confirmed: 'Потвърдена', preparing: 'Приготвя се', delivering: 'На път', delivered: 'Доставена', cancelled: 'Отказана' };
const stBadge = (s) => `<span class="st st-${s}">${ST[s] || s}</span>`;

let view = 'dash', cache = {}, lastNew = null, poll;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), 2500); }
async function api(method, url, body) {
  const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
  if (r.status === 401 && !url.endsWith('/login')) { showLogin(); throw new Error('Нужен е вход'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Грешка ' + r.status);
  return j;
}
const run = (fn) => async (...a) => { try { await fn(...a); } catch (e) { if (e.message !== 'Нужен е вход') toast('⚠️ ' + e.message); } };

/* ---------- Вход ---------- */
function showLogin() { $('#app').hidden = true; $('#login').hidden = false; clearInterval(poll); }
$('#loginForm').onsubmit = async (e) => {
  e.preventDefault(); $('#loginErr').textContent = '';
  try { await api('POST', '/api/admin/login', { password: e.target.password.value }); e.target.reset(); start(); }
  catch (err) { $('#loginErr').textContent = err.message; }
};
$('#logout').onclick = run(async () => { await api('POST', '/api/admin/logout'); showLogin(); });
async function start() {
  $('#login').hidden = true; $('#app').hidden = false; go(view); clearInterval(poll); poll = setInterval(checkNew, 30000); checkNew();
}
(async () => { try { await api('GET', '/api/admin/me'); start(); } catch { showLogin(); } })();

/* ---------- Навигация ---------- */
const TITLES = { dash: 'Табло', orders: 'Поръчки', kitchen: 'Кухня – производствен лист', delivery: 'Доставки', products: 'Продукти', categories: 'Категории', promos: 'Промо кодове', customers: 'Клиенти', settings: 'Настройки', security: 'Сигурност и архив' };
$('#nav').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { go(b.dataset.v); $('#nav').classList.remove('open'); } });
$('#menuBtn').onclick = () => $('#nav').classList.toggle('open');
function go(v) {
  view = v; $('#view').onclick = null; $('#view').onchange = null; $$('#nav [data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $('#title').textContent = TITLES[v]; $('#topActions').innerHTML = ''; $('#view').innerHTML = '<div class="empty">Зареждане…</div>';
  run(VIEWS[v])();
}
async function checkNew() {
  try {
    const orders = await api('GET', '/api/admin/orders'); cache.orders = orders;
    const n = orders.filter(o => o.status === 'new').length;
    $('#newCnt').hidden = !n; $('#newCnt').textContent = n; document.title = (n ? `(${n}) ` : '') + 'Админ панел · Eat to Heal';
    const newest = orders[0]?.id;
    if (lastNew !== null && newest && newest !== lastNew) { toast('🛎 Нова поръчка ' + orders[0].no); beep(); if (view === 'orders' || view === 'dash') go(view); }
    lastNew = newest || '';
  } catch {}
}
function beep() { try { const c = new AudioContext(), o = c.createOscillator(), g = c.createGain(); o.connect(g); g.connect(c.destination); o.frequency.value = 880; g.gain.value = .08; o.start(); setTimeout(() => { o.frequency.value = 1320; }, 150); setTimeout(() => { o.stop(); c.close(); }, 320); } catch {} }

/* ---------- Диалог ---------- */
function dialog(title, body, foot = '') {
  $('#dlgBody').innerHTML = `<div class="dh"><h2>${title}</h2><button class="btn sec sm" data-x type="button">✕</button></div><div class="db">${body}</div>${foot ? `<div class="df">${foot}</div>` : ''}`;
  $('#dlg').showModal(); return $('#dlgBody');
}
$('#dlg').addEventListener('click', e => { if (e.target.closest('[data-x]') || e.target === $('#dlg')) $('#dlg').close(); });

/* ================= ТАБЛО ================= */
const VIEWS = {};
VIEWS.dash = async () => {
  const s = await api('GET', '/api/admin/stats'); const max = Math.max(1, ...s.byDay.map(d => d.v));
  $('#view').innerHTML = `
  ${s.mustChange ? `<div class="banner red">🔒 Използвате паролата по подразбиране. <a href="#" data-go="security">Сменете я сега</a>.</div>` : ''}
  <div class="banner ${s.ordering.open ? 'green' : 'red'} row"><span>${s.ordering.open ? '🟢 Приемат се поръчки' : '🔴 ' + esc(s.ordering.reason)}${s.deadline ? ' · краен срок: <b>' + dt(s.deadline) + '</b>' : ''}${s.deliveryDate ? ' · доставка: <b>' + esc(s.deliveryDate) + '</b>' : ''}</span><span class="spacer"></span>
   <button class="btn sm ${s.ordering.open ? 'danger' : ''}" id="toggleOpen" type="button">${s.ordering.open ? 'Спри поръчките' : 'Отвори поръчките'}</button><button class="btn sm sec" data-go="settings" type="button">Настрой срок</button></div>
  <div class="kpis">
   <div class="kpi ${s.newOrders ? 'alert' : ''}"><small>Нови поръчки</small><b>${s.newOrders}</b></div>
   <div class="kpi"><small>Поръчки (текущ цикъл)</small><b>${s.cycle.orders}</b></div>
   <div class="kpi"><small>Оборот (текущ цикъл)</small><b>${eur(s.cycle.revenue)}</b></div>
   <div class="kpi"><small>Средна поръчка</small><b>${eur(s.cycle.avg)}</b></div>
   <div class="kpi"><small>За събиране (неплатени)</small><b>${eur(s.cycle.unpaid)}</b></div>
   <div class="kpi"><small>Общо оборот / клиенти</small><b>${eur(s.all.revenue)}</b><span class="small muted">${s.all.orders} поръчки · ${s.all.customers} клиенти</span></div>
  </div>
  <div class="grid2">
   <div class="card"><h2>Оборот за последните 30 дни</h2><div class="chart">${s.byDay.map(d => `<div style="height:${d.v / max * 100}%" data-t="${dt(d.d + 'T12:00:00Z', { day: 'numeric', month: 'short' })}: ${eur(d.v)}"></div>`).join('')}</div></div>
   <div class="card"><h2>Най-продавани</h2>${s.top.length ? `<table><tr><th>Продукт</th><th>Бр.</th><th>Оборот</th></tr>${s.top.map(t => `<tr><td>${esc(t.name)}</td><td>${t.qty}</td><td>${eur(t.revenue)}</td></tr>`).join('')}</table>` : '<p class="muted">Още няма продажби.</p>'}</div>
  </div>
  <div class="card"><h2>Последни поръчки <button class="btn sm sec" data-go="orders" type="button">Всички →</button></h2><div id="lastOrders"></div></div>`;
  const orders = cache.orders || await api('GET', '/api/admin/orders');
  $('#lastOrders').innerHTML = ordersTable(orders.slice(0, 8));
  $('#toggleOpen').onclick = run(async () => { const expired = s.deadline && Date.now() > Date.parse(s.deadline); await api('PUT', '/api/admin/settings', { orderingOpen: !s.ordering.open }); if (!s.ordering.open && expired) { toast('Срокът е изтекъл – задайте нов краен срок'); go('settings'); return; } go('dash'); });
};
$('#view').addEventListener('click', e => { const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); go(g.dataset.go); } });

/* ================= ПОРЪЧКИ ================= */
function ordersTable(list) {
  if (!list.length) return '<div class="empty">Няма поръчки.</div>';
  return `<div class="tbl-wrap"><table><thead><tr><th>№</th><th>Дата</th><th>Клиент</th><th>Телефон</th><th>Адрес / час</th><th>Сума</th><th>Плащане</th><th>Статус</th></tr></thead><tbody>
  ${list.map(o => `<tr class="click${o.status === 'new' ? ' isnew' : ''}" data-order="${o.id}"><td><b>${esc(o.no)}</b></td><td>${dt(o.createdAt)}</td><td>${esc(o.customer.name)}</td><td><a href="tel:${esc(o.customer.phone)}" data-stop>${esc(o.customer.phone)}</a></td>
  <td class="small">${o.deliveryMethod === 'pickup' ? '🏠 Вземане' : esc(o.customer.address)}${o.slot ? '<br><span class="muted">⏰ ' + esc(o.slot) + '</span>' : ''}</td><td><b>${eur(o.total)}</b></td>
  <td class="small">${o.payment === 'bank' ? 'Превод' : 'В брой'}<br><span class="${o.paid ? 'paid' : 'unpaid'}">${o.paid ? '✓ платена' : 'неплатена'}</span></td><td>${stBadge(o.status)}</td></tr>`).join('')}</tbody></table></div>`;
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-stop]')) return;
  const r = e.target.closest('[data-order]'); if (r && !$('#dlg').open) run(orderDetail)(r.dataset.order);
});
let oFilter = { status: '', q: '', scope: 'cycle' };
VIEWS.orders = async () => {
  const [orders, settings] = await Promise.all([api('GET', '/api/admin/orders'), api('GET', '/api/admin/settings')]); cache.orders = orders; cache.settings = settings;
  $('#topActions').innerHTML = `<a class="btn sec" href="/api/admin/orders.csv?cycle=${oFilter.scope === 'cycle' ? encodeURIComponent(settings.cycleId) : ''}">⬇ Excel (CSV)</a>`;
  $('#view').innerHTML = `<div class="card"><div class="filters">
    <input type="search" id="oq" placeholder="Търси по име, телефон, №, адрес…" value="${esc(oFilter.q)}">
    <select id="ost"><option value="">Всички статуси</option>${Object.entries(ST).map(([k, v]) => `<option value="${k}" ${oFilter.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
    <select id="osc"><option value="cycle" ${oFilter.scope === 'cycle' ? 'selected' : ''}>Текущ цикъл</option><option value="all" ${oFilter.scope === 'all' ? 'selected' : ''}>Всички периоди</option></select>
    <select id="opaid"><option value="">Платени и неплатени</option><option value="0">Само неплатени</option><option value="1">Само платени</option></select>
  </div><div id="otbl"></div><p class="small muted" id="osum" style="margin-top:10px"></p></div>`;
  const draw = () => {
    const q = oFilter.q.toLowerCase(), paid = $('#opaid').value;
    const list = orders.filter(o => (!oFilter.status || o.status === oFilter.status) && (oFilter.scope === 'all' || o.cycleId === settings.cycleId) && (paid === '' || o.paid === (paid === '1')) &&
      (!q || [o.no, o.customer.name, o.customer.phone, o.customer.address, o.customer.email].join(' ').toLowerCase().includes(q)));
    $('#otbl').innerHTML = ordersTable(list);
    const valid = list.filter(o => o.status !== 'cancelled');
    $('#osum').textContent = `${list.length} поръчки · оборот ${eur(valid.reduce((s, o) => s + o.total, 0))}`;
  };
  $('#oq').oninput = e => { oFilter.q = e.target.value; draw(); };
  $('#ost').onchange = e => { oFilter.status = e.target.value; draw(); };
  $('#osc').onchange = e => { oFilter.scope = e.target.value; go('orders'); };
  $('#opaid').onchange = draw; draw();
};
async function orderDetail(id) {
  const orders = cache.orders || await api('GET', '/api/admin/orders'); const o = orders.find(x => x.id === id); if (!o) return;
  const maps = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(o.customer.address + ', ' + ((cache.settings || {}).deliveryZone || 'София'));
  const b = dialog(`Поръчка ${esc(o.no)} ${stBadge(o.status)}`, `
   <div class="grid-form">
    <div><b>${esc(o.customer.name)}</b><br><a href="tel:${esc(o.customer.phone)}">📞 ${esc(o.customer.phone)}</a>${o.customer.email ? `<br><a href="mailto:${esc(o.customer.email)}">✉️ ${esc(o.customer.email)}</a>` : ''}</div>
    <div>${o.deliveryMethod === 'pickup' ? '🏠 Вземане от място' : `📍 ${esc(o.customer.address)}<br><a href="${maps}" target="_blank" rel="noopener">Отвори в Google Maps ↗</a>`}${o.slot ? `<br>⏰ ${esc(o.slot)}` : ''}<br><span class="small muted">Направена: ${dt(o.createdAt)}</span></div>
   </div>
   ${o.comment ? `<div class="banner">💬 ${esc(o.comment)}</div>` : ''}
   <table class="items"><tr><th>Продукт</th><th>Бр.</th><th>Ед. цена</th><th>Сума</th></tr>
   ${o.items.map(i => `${i.qty ? `<tr><td>${esc(i.name)} <span class="muted small">${esc(i.weight || '')}</span></td><td>${i.qty}</td><td>${eur(i.price)}</td><td>${eur(i.price * i.qty)}</td></tr>` : `<tr><td colspan="4" class="muted small">${esc(i.name)} – само добавки:</td></tr>`}
     ${i.addons.map(a => `<tr><td style="padding-left:22px">+ ${esc(a.name)}</td><td>${a.qty}</td><td>${eur(a.price)}</td><td>${eur(a.price * a.qty)}</td></tr>`).join('')}`).join('')}
   <tr><td colspan="3">Междинна сума</td><td>${eur(o.subtotal)}</td></tr>
   ${o.discount ? `<tr><td colspan="3">Отстъпка ${esc(o.promoCode)}</td><td>−${eur(o.discount)}</td></tr>` : ''}
   ${o.deliveryFee ? `<tr><td colspan="3">Доставка</td><td>${eur(o.deliveryFee)}</td></tr>` : ''}
   <tr><td colspan="3"><b>Общо</b></td><td><b>${eur(o.total)}</b></td></tr></table>
   <div><b class="small">Статус</b><div class="statusbar" id="stbar">${Object.entries(ST).map(([k, v]) => `<button type="button" data-st="${k}" class="${o.status === k ? 'on' : ''}">${v}</button>`).join('')}</div></div>
   <label class="switch"><input type="checkbox" id="paidChk" ${o.paid ? 'checked' : ''}> Платена (${o.payment === 'bank' ? 'банков превод' : 'в брой'})</label>
   <label>Вътрешна бележка (вижда се само тук)<textarea id="anote" rows="2">${esc(o.adminNote)}</textarea></label>
   <p class="small muted">История: ${o.history.map(h => `${ST[h.status]} – ${dt(h.at)}`).join(' → ')}</p>`,
   `<button class="btn danger sm" id="odel" type="button">Изтрий</button><span class="spacer"></span><button class="btn sec" id="oprint" type="button">🖨 Печат</button><button class="btn" id="osave" type="button">Запази бележката</button>`);
  const patch = run(async (body, msg) => { const u = await api('PATCH', '/api/admin/orders/' + o.id, body); Object.assign(o, u); toast(msg || 'Запазено'); checkNew(); if (['orders', 'dash', 'delivery'].includes(view)) go(view); });
  $('#stbar', b).onclick = e => { const x = e.target.closest('[data-st]'); if (!x) return; $$('#stbar button', b).forEach(y => y.classList.toggle('on', y === x)); patch({ status: x.dataset.st }, 'Статус: ' + ST[x.dataset.st]); };
  $('#paidChk', b).onchange = e => patch({ paid: e.target.checked }, e.target.checked ? 'Маркирана като платена' : 'Маркирана като неплатена');
  $('#osave', b).onclick = () => patch({ adminNote: $('#anote', b).value });
  $('#odel', b).onclick = run(async () => { if (!confirm(`Изтриване на ${o.no}? Действието е необратимо. (За отказ по-добре сменете статуса на „Отказана“.)`)) return; await api('DELETE', '/api/admin/orders/' + o.id); $('#dlg').close(); toast('Изтрита'); go(view); });
  $('#oprint', b).onclick = () => printHtml(`<h2>${esc(o.no)} · ${esc(o.customer.name)} · ${esc(o.customer.phone)}</h2><p>${esc(o.customer.address)} ${esc(o.slot)}</p>${o.comment ? `<p><i>${esc(o.comment)}</i></p>` : ''}${$('.items', b).outerHTML}`);
}
function printHtml(html) {
  const w = window.open('', '_blank', 'width=800,height=900'); if (!w) return toast('Разрешете изскачащите прозорци');
  w.document.write(`<!doctype html><html lang="bg"><head><meta charset="utf-8"><title>Печат</title><style>body{font-family:system-ui,sans-serif;font-size:13px;padding:20px}table{width:100%;border-collapse:collapse;margin:10px 0}td,th{border:1px solid #ccc;padding:6px;text-align:left}h2{margin:0 0 6px}.pb{page-break-after:always}</style></head><body>${html}</body></html>`);
  w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
}

/* ================= КУХНЯ ================= */
VIEWS.kitchen = async (cyc) => {
  const k = await api('GET', '/api/admin/kitchen' + (typeof cyc === 'string' ? '?cycle=' + encodeURIComponent(cyc) : ''));
  $('#topActions').innerHTML = `<button class="btn sec" id="kprint" type="button">🖨 Печат</button>`;
  $('#view').innerHTML = `<div class="card"><div class="filters"><select id="kcyc">${(k.cycles.includes(k.current) ? k.cycles : [k.current, ...k.cycles]).map(c => `<option value="${c}" ${c === k.cycleId ? 'selected' : ''}>${c === k.current ? 'Текущ цикъл' : 'Цикъл ' + c}</option>`).join('')}</select></div>
   <div id="kbody"><h2>Какво да се приготви (${k.orders.length} поръчки, без отказаните)</h2>
   ${k.products.length ? `<table><tr><th>Продукт</th><th>Порции</th><th>Добавки</th></tr>${k.products.map(p => `<tr><td><b>${esc(p.name)}</b> <span class="muted small">${esc(p.weight || '')}</span></td><td style="font-size:1.2rem"><b>${p.qty}</b></td><td>${Object.entries(p.addons).map(([n, q]) => `${q} × ${esc(n)}`).join('<br>') || '—'}</td></tr>`).join('')}</table>` : '<div class="empty">Няма поръчки в този цикъл.</div>'}
   ${k.orders.some(o => o.comment) ? `<h2 style="margin-top:18px">Бележки от клиенти</h2><table>${k.orders.filter(o => o.comment).map(o => `<tr><td>${esc(o.no)} · ${esc(o.customer.name)}</td><td>${esc(o.comment)}</td></tr>`).join('')}</table>` : ''}</div></div>`;
  $('#kcyc').onchange = e => run(VIEWS.kitchen)(e.target.value);
  $('#kprint').onclick = () => printHtml($('#kbody').innerHTML);
};

/* ================= ДОСТАВКИ ================= */
VIEWS.delivery = async () => {
  const [k, s] = await Promise.all([api('GET', '/api/admin/kitchen'), api('GET', '/api/admin/settings')]);
  const list = k.orders.filter(o => o.status !== 'delivered');
  const groups = {}; for (const o of list) { const g = o.deliveryMethod === 'pickup' ? '🏠 Вземане от място' : (o.slot || 'Без предпочитан час'); (groups[g] = groups[g] || []).push(o); }
  $('#topActions').innerHTML = `<button class="btn sec" id="dprint" type="button">🖨 Печат на маршрутен лист</button>`;
  $('#view').innerHTML = `<div class="card" id="dbody"><h2>Предстоящи доставки – ${list.length} бр.${s.deliveryDate ? ' · ' + esc(s.deliveryDate) : ''}</h2>
   ${Object.keys(groups).length ? Object.entries(groups).map(([g, os]) => `<h3 style="margin:14px 0 6px">${esc(g)} (${os.length})</h3><table><tr><th>№</th><th>Клиент</th><th>Адрес</th><th>За събиране</th><th>Продукти</th><th class="no-print"></th></tr>
   ${os.map(o => `<tr><td>${esc(o.no)}</td><td>${esc(o.customer.name)}<br><a href="tel:${esc(o.customer.phone)}">${esc(o.customer.phone)}</a></td><td>${o.deliveryMethod === 'pickup' ? '—' : `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.customer.address + ', ' + s.deliveryZone)}" target="_blank" rel="noopener">${esc(o.customer.address)}</a>`}${o.comment ? `<br><i class="small">${esc(o.comment)}</i>` : ''}</td>
   <td><b>${o.paid ? '✓ платена' : eur(o.total)}</b></td><td class="small">${o.items.map(i => (i.qty ? i.qty + '× ' + esc(i.name) : '') + i.addons.map(a => ` +${a.qty}× ${esc(a.name)}`).join('')).join('<br>')}</td>
   <td class="no-print"><button class="btn sm" data-deliver="${o.id}" type="button">✓ Доставена</button></td></tr>`).join('')}</table>`).join('') : '<div class="empty">Няма предстоящи доставки 🎉</div>'}
   <p style="margin-top:12px"><b>Общо за събиране в брой: ${eur(list.filter(o => !o.paid).reduce((a, o) => a + o.total, 0))}</b></p></div>`;
  $('#dprint').onclick = () => printHtml($('#dbody').innerHTML.replace(/<td class="no-print">[\s\S]*?<\/td>/g, '').replace(/<th class="no-print"><\/th>/g, ''));
  $('#view').onclick = run(async e => { const b = e.target.closest('[data-deliver]'); if (!b) return; await api('PATCH', '/api/admin/orders/' + b.dataset.deliver, { status: 'delivered', paid: true }); toast('Маркирана като доставена и платена'); go('delivery'); });
};

/* ================= ПРОДУКТИ ================= */
VIEWS.products = async () => {
  const [products, cats, k] = await Promise.all([api('GET', '/api/admin/products'), api('GET', '/api/admin/categories'), api('GET', '/api/admin/kitchen')]);
  cache.cats = cats; const sold = {}; for (const o of k.orders) for (const i of o.items) sold[i.productId] = (sold[i.productId] || 0) + i.qty;
  products.sort((a, b) => (a.sort || 0) - (b.sort || 0));
  $('#topActions').innerHTML = `<button class="btn" id="padd" type="button">＋ Нов продукт</button>`;
  $('#padd').onclick = () => productForm(null, cats);
  $('#view').innerHTML = `<div class="card"><div class="tbl-wrap"><table><thead><tr><th>Ред</th><th></th><th>Продукт</th><th>Категория</th><th>Цена</th><th>Продадени / лимит</th><th>Видим</th><th></th></tr></thead><tbody>
   ${products.map((p, i) => `<tr><td class="row"><button class="btn sec sm" data-up="${i}" type="button" ${i ? '' : 'disabled'} aria-label="Нагоре">↑</button><button class="btn sec sm" data-down="${i}" type="button" ${i < products.length - 1 ? '' : 'disabled'} aria-label="Надолу">↓</button></td>
   <td>${p.image ? `<img class="thumb" src="${esc(p.image)}" alt="">` : '<div class="thumb">🍲</div>'}</td><td><b>${esc(p.name)}</b><br><span class="small muted">${esc(p.weight)}${p.addons.length ? ' · ' + p.addons.length + ' добавки' : ''}</span></td>
   <td>${esc((cats.find(c => c.id === p.categoryId) || {}).name || '—')}</td><td>${eur(p.price)}${p.oldPrice ? `<br><s class="small muted">${eur(p.oldPrice)}</s>` : ''}</td>
   <td>${sold[p.id] || 0} / ${p.limit == null ? '∞' : p.limit}${p.limit != null && (sold[p.id] || 0) >= p.limit ? ' <span class="st st-cancelled">изчерпан</span>' : ''}</td>
   <td><label class="switch"><input type="checkbox" data-act="${p.id}" ${p.active ? 'checked' : ''}></label></td>
   <td class="row"><button class="btn sec sm" data-edit="${p.id}" type="button">Редактирай</button><button class="btn sec sm" data-dup="${p.id}" type="button" title="Дублирай">⧉</button><button class="btn sec sm" data-del="${p.id}" type="button" title="Изтрий">🗑</button></td></tr>`).join('')}
   </tbody></table></div>${products.length ? '' : '<div class="empty">Няма продукти.</div>'}</div>`;
  $('#view').onclick = run(async e => {
    const t = e.target.closest('button'); if (!t) return; const d = t.dataset;
    if (d.edit) productForm(products.find(p => p.id === d.edit), cats);
    if (d.dup) { await api('POST', `/api/admin/products/${d.dup}/duplicate`); toast('Копието е създадено (скрито)'); go('products'); }
    if (d.del) { const p = products.find(x => x.id === d.del); if (confirm(`Изтриване на „${p.name}“?`)) { await api('DELETE', '/api/admin/products/' + p.id); toast('Изтрит'); go('products'); } }
    if (d.up || d.down) { const i = Number(d.up ?? d.down), j = d.up ? i - 1 : i + 1; const ids = products.map(p => p.id); [ids[i], ids[j]] = [ids[j], ids[i]]; await api('POST', '/api/admin/products/reorder', { ids }); go('products'); }
  });
  $('#view').onchange = run(async e => { const a = e.target.dataset.act; if (!a) return; const p = products.find(x => x.id === a); await api('PUT', '/api/admin/products/' + a, Object.assign({}, p, { active: e.target.checked })); toast(e.target.checked ? 'Продуктът е видим' : 'Продуктът е скрит'); });
};
function productForm(p, cats) {
  p = p || { name: '', categoryId: cats[0]?.id || '', description: '', weight: '', price: '', oldPrice: '', image: '', addons: [], tags: [], allergens: '', kcal: '', limit: '', active: true, featured: false };
  const b = dialog(p.id ? 'Редакция: ' + esc(p.name) : 'Нов продукт', `<form id="pf" class="grid-form">
   <label class="full">Име *<input name="name" required value="${esc(p.name)}"></label>
   <label>Категория<select name="categoryId">${cats.map(c => `<option value="${c.id}" ${c.id === p.categoryId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
   <label>Грамаж / разфасовка<input name="weight" value="${esc(p.weight)}" placeholder="350 г"></label>
   <label>Цена (€) *<input name="price" type="number" step="0.01" min="0" required value="${p.price}"></label>
   <label>Стара цена (€) <span class="muted">– за промоция</span><input name="oldPrice" type="number" step="0.01" min="0" value="${p.oldPrice ?? ''}"></label>
   <label>Лимит порции за цикъла <span class="muted">– празно = без лимит</span><input name="limit" type="number" min="0" value="${p.limit ?? ''}"></label>
   <label>Калории (kcal)<input name="kcal" type="number" min="0" value="${p.kcal ?? ''}"></label>
   <label class="full">Съставки / описание<textarea name="description" rows="3">${esc(p.description)}</textarea></label>
   <label class="full">Алергени<input name="allergens" value="${esc(p.allergens)}" placeholder="напр. сусам, ядки"></label>
   <div class="full"><b class="small">Етикети</b><div class="tags">${Object.entries(TAGS).map(([k, v]) => `<label><input type="checkbox" name="tags" value="${k}" ${p.tags.includes(k) ? 'checked' : ''}> ${v}</label>`).join('')}</div></div>
   <div class="full"><b class="small">Снимка</b><div class="imgbox"><div class="prev" id="prev" style="${p.image ? `background-image:url('${esc(p.image)}')` : ''}">${p.image ? '' : 'няма снимка'}</div>
     <div class="row"><input type="file" id="pimg" accept="image/jpeg,image/png,image/webp"><button class="btn sec sm" type="button" id="pimgDel">Премахни</button></div><input type="hidden" name="image" value="${esc(p.image)}"></div>
     <p class="small muted">Снимката автоматично се оразмерява до 1400 px и се компресира за бързо зареждане.</p></div>
   <div class="full"><b class="small">Добавки</b> <span class="small muted">(клиентът избира количество за всяка)</span><div id="addons" style="margin-top:6px">${p.addons.map(addonRow).join('')}</div><button class="btn sec sm" type="button" id="addAddon">＋ Добави добавка</button></div>
   <label class="switch"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}> Видим в магазина</label>
   <label class="switch"><input type="checkbox" name="featured" ${p.featured ? 'checked' : ''}> Препоръчан</label>
  </form>`, `<button class="btn sec" data-x type="button">Отказ</button><button class="btn" id="psave" type="button">Запази</button>`);
  const f = $('#pf', b);
  $('#addAddon', b).onclick = () => $('#addons', b).insertAdjacentHTML('beforeend', addonRow({ name: '', price: '' }));
  $('#addons', b).onclick = e => { const x = e.target.closest('[data-rmaddon]'); if (x) x.closest('.addon-row').remove(); };
  $('#pimgDel', b).onclick = () => { f.image.value = ''; $('#prev', b).style.backgroundImage = ''; $('#prev', b).textContent = 'няма снимка'; };
  $('#pimg', b).onchange = run(async e => { const file = e.target.files[0]; if (!file) return; $('#prev', b).textContent = 'качване…'; const url = await upload(file); f.image.value = url; $('#prev', b).style.backgroundImage = `url('${url}')`; $('#prev', b).textContent = ''; });
  $('#psave', b).onclick = run(async () => {
    if (!f.name.value.trim() || f.price.value === '') return toast('Попълнете име и цена');
    const body = { name: f.name.value, categoryId: f.categoryId.value, weight: f.weight.value, price: f.price.value, oldPrice: f.oldPrice.value, limit: f.limit.value, kcal: f.kcal.value, description: f.description.value, allergens: f.allergens.value, image: f.image.value,
      tags: $$('[name=tags]:checked', f).map(x => x.value), active: f.active.checked, featured: f.featured.checked, sort: p.sort,
      addons: $$('.addon-row', b).map(r => ({ id: r.dataset.id || undefined, name: $('[data-an]', r).value, price: $('[data-ap]', r).value })) };
    if (p.id) await api('PUT', '/api/admin/products/' + p.id, body); else await api('POST', '/api/admin/products', body);
    $('#dlg').close(); toast('Продуктът е запазен'); go('products');
  });
}
const addonRow = (a) => `<div class="addon-row" data-id="${esc(a.id || '')}"><input data-an placeholder="Име, напр. Сос от авокадо (50 г)" value="${esc(a.name)}"><input data-ap type="number" step="0.01" min="0" placeholder="Цена €" value="${a.price}"><button class="btn sec sm" type="button" data-rmaddon aria-label="Премахни">✕</button></div>`;
async function upload(file) {
  if (file.size > 25e6) throw new Error('Файлът е твърде голям');
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Неподдържано изображение')); i.src = URL.createObjectURL(file); });
  const scale = Math.min(1, 1400 / Math.max(img.width, img.height)); const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  let data = c.toDataURL('image/webp', 0.84); if (!data.startsWith('data:image/webp')) data = c.toDataURL('image/jpeg', 0.85);
  URL.revokeObjectURL(img.src); return (await api('POST', '/api/admin/upload', { data })).url;
}

/* ================= КАТЕГОРИИ ================= */
VIEWS.categories = async () => {
  const [cats, products] = await Promise.all([api('GET', '/api/admin/categories'), api('GET', '/api/admin/products')]);
  cats.sort((a, b) => a.sort - b.sort);
  $('#view').innerHTML = `<div class="card"><h2>Категории <span class="small muted">Показват се като филтри в менюто</span></h2><table><tr><th>Име</th><th>Подредба</th><th>Продукти</th><th></th></tr>
   ${cats.map(c => `<tr><td><input data-cn="${c.id}" value="${esc(c.name)}"></td><td><input data-cs="${c.id}" type="number" value="${c.sort}" style="width:90px"></td><td>${products.filter(p => p.categoryId === c.id).length}</td><td class="row"><button class="btn sm" data-csave="${c.id}" type="button">Запази</button><button class="btn sec sm" data-cdel="${c.id}" type="button">🗑</button></td></tr>`).join('')}
   <tr><td><input id="newCat" placeholder="Нова категория"></td><td></td><td></td><td><button class="btn sm" id="addCat" type="button">＋ Добави</button></td></tr></table></div>`;
  $('#addCat').onclick = run(async () => { const n = $('#newCat').value.trim(); if (!n) return; await api('POST', '/api/admin/categories', { name: n }); go('categories'); });
  $('#view').onclick = run(async e => {
    const s = e.target.closest('[data-csave]'), d = e.target.closest('[data-cdel]');
    if (s) { const id = s.dataset.csave; await api('PUT', '/api/admin/categories/' + id, { name: $(`[data-cn="${id}"]`).value, sort: $(`[data-cs="${id}"]`).value }); toast('Запазено'); go('categories'); }
    if (d) { const n = products.filter(p => p.categoryId === d.dataset.cdel).length; if (n && !confirm(`Категорията има ${n} продукта. Те ще останат без категория. Продължаване?`)) return; await api('DELETE', '/api/admin/categories/' + d.dataset.cdel); go('categories'); }
  });
};

/* ================= ПРОМО КОДОВЕ ================= */
VIEWS.promos = async () => {
  const promos = await api('GET', '/api/admin/promos');
  $('#topActions').innerHTML = `<button class="btn" id="prAdd" type="button">＋ Нов код</button>`;
  $('#prAdd').onclick = () => promoForm();
  const typeTxt = (p) => p.type === 'pct' ? `−${p.value}%` : p.type === 'fixed' ? `−${eur(p.value)}` : 'Безплатна доставка';
  $('#view').innerHTML = `<div class="card">${promos.length ? `<table><tr><th>Код</th><th>Отстъпка</th><th>Мин. поръчка</th><th>Използван</th><th>Валиден до</th><th>Активен</th><th></th></tr>
   ${promos.map(p => `<tr><td><b>${esc(p.code)}</b></td><td>${typeTxt(p)}</td><td>${p.minSubtotal ? eur(p.minSubtotal) : '—'}</td><td>${p.used || 0}${p.maxUses ? ' / ' + p.maxUses : ''}</td><td>${p.expires || '—'}</td><td>${p.active ? '✅' : '⛔'}</td>
   <td class="row"><button class="btn sec sm" data-pe="${p.id}" type="button">Редактирай</button><button class="btn sec sm" data-pd="${p.id}" type="button">🗑</button></td></tr>`).join('')}</table>` : '<div class="empty">Няма промо кодове. Създайте първия, напр. ДОБРЕДОШЛИ −10%.</div>'}</div>`;
  $('#view').onclick = run(async e => { const ed = e.target.closest('[data-pe]'), dl = e.target.closest('[data-pd]');
    if (ed) promoForm(promos.find(p => p.id === ed.dataset.pe));
    if (dl && confirm('Изтриване на кода?')) { await api('DELETE', '/api/admin/promos/' + dl.dataset.pd); go('promos'); } });
};
function promoForm(p) {
  p = p || { code: '', type: 'pct', value: 10, minSubtotal: 0, maxUses: 0, expires: '', active: true };
  const b = dialog(p.id ? 'Промо код ' + esc(p.code) : 'Нов промо код', `<form id="prf" class="grid-form">
   <label>Код *<input name="code" value="${esc(p.code)}" placeholder="EAT10" style="text-transform:uppercase"></label>
   <label>Вид<select name="type"><option value="pct" ${p.type === 'pct' ? 'selected' : ''}>Процент (%)</option><option value="fixed" ${p.type === 'fixed' ? 'selected' : ''}>Сума (€)</option><option value="delivery" ${p.type === 'delivery' ? 'selected' : ''}>Безплатна доставка</option></select></label>
   <label>Стойност<input name="value" type="number" step="0.01" min="0" value="${p.value}"></label>
   <label>Мин. поръчка (€)<input name="minSubtotal" type="number" step="0.01" min="0" value="${p.minSubtotal}"></label>
   <label>Макс. използвания <span class="muted">(0 = без лимит)</span><input name="maxUses" type="number" min="0" value="${p.maxUses}"></label>
   <label>Валиден до<input name="expires" type="date" value="${esc(p.expires)}"></label>
   <label class="switch"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}> Активен</label></form>`,
   `<button class="btn sec" data-x type="button">Отказ</button><button class="btn" id="prSave" type="button">Запази</button>`);
  $('#prSave', b).onclick = run(async () => { const f = $('#prf', b); const body = { code: f.code.value, type: f.type.value, value: f.value.value, minSubtotal: f.minSubtotal.value, maxUses: f.maxUses.value, expires: f.expires.value, active: f.active.checked };
    if (p.id) await api('PUT', '/api/admin/promos/' + p.id, body); else await api('POST', '/api/admin/promos', body); $('#dlg').close(); toast('Запазено'); go('promos'); });
}

/* ================= КЛИЕНТИ ================= */
VIEWS.customers = async () => {
  const list = await api('GET', '/api/admin/customers');
  $('#topActions').innerHTML = `<button class="btn sec" id="cCopy" type="button">📋 Копирай имейлите</button>`;
  $('#cCopy').onclick = () => { const m = list.map(c => c.email).filter(Boolean).join(', '); navigator.clipboard?.writeText(m).then(() => toast(`Копирани ${m ? m.split(',').length : 0} имейла`)); };
  $('#view').innerHTML = `<div class="card"><div class="filters"><input type="search" id="cq" placeholder="Търси клиент…"></div><div id="ctbl"></div></div>`;
  const draw = (q = '') => { const l = list.filter(c => !q || [c.name, c.phone, c.email, c.address].join(' ').toLowerCase().includes(q));
    $('#ctbl').innerHTML = l.length ? `<div class="tbl-wrap"><table><tr><th>Име</th><th>Телефон</th><th>Имейл</th><th>Адрес</th><th>Поръчки</th><th>Похарчено</th><th>Последна</th></tr>${l.map(c => `<tr><td><b>${esc(c.name)}</b>${c.orders >= 3 ? ' ⭐' : ''}</td><td><a href="tel:${esc(c.phone)}">${esc(c.phone)}</a></td><td>${esc(c.email || '—')}</td><td class="small">${esc(c.address || '—')}</td><td>${c.orders}</td><td><b>${eur(c.spent)}</b></td><td>${dt(c.last, { dateStyle: 'short' })}</td></tr>`).join('')}</table></div>` : '<div class="empty">Няма клиенти.</div>'; };
  $('#cq').oninput = e => draw(e.target.value.toLowerCase()); draw();
};

/* ================= НАСТРОЙКИ ================= */
VIEWS.settings = async () => {
  const s = await api('GET', '/api/admin/settings'); cache.settings = s;
  $('#topActions').innerHTML = `<button class="btn" id="sSave" type="button">💾 Запази настройките</button>`;
  const tx = (n, l, ph = '', rows = 0) => rows ? `<label class="full">${l}<textarea name="${n}" rows="${rows}" placeholder="${esc(ph)}">${esc(s[n])}</textarea></label>` : `<label>${l}<input name="${n}" value="${esc(s[n])}" placeholder="${esc(ph)}"></label>`;
  const nm = (n, l) => `<label>${l}<input name="${n}" type="number" step="0.01" min="0" value="${s[n]}"></label>`;
  const sw = (n, l) => `<label class="switch"><input type="checkbox" name="${n}" ${s[n] ? 'checked' : ''}> ${l}</label>`;
  $('#view').innerHTML = `<form id="sf" style="display:grid;gap:18px">
   <div class="card"><h2>📅 Цикъл на поръчките</h2><div class="grid-form">
     ${sw('orderingOpen', 'Приемай поръчки')}
     <label>Краен срок за поръчки<input name="deadline" type="datetime-local" value="${toLocalInput(s.deadline)}"></label>
     ${tx('deliveryDate', 'Дата на доставка (текст)', 'напр. четвъртък, 18 декември')}
     ${tx('closedMessage', 'Съобщение, когато поръчките са спрени', '', 2)}
     <div class="full banner">Всяка седмица натиснете <b>„Започни нов цикъл“</b> – кухнята, доставките и лимитите на продуктите се нулират, а старите поръчки остават в историята. <button class="btn sm" type="button" id="newCycle">🔄 Започни нов цикъл</button></div></div></div>
   <div class="card"><h2>🏪 Магазин</h2><div class="grid-form">
     ${tx('shopName', 'Име на магазина')}${tx('announcement', 'Лента с обявление (горе)', 'напр. Коледно меню – поръчки до 20.12!')}
     ${tx('tagline', 'Кратко описание под заглавието', '', 2)}${tx('aboutText', 'Текст „За нас“', '', 3)}
     <div class="full"><b class="small">Банер (горна снимка)</b><div class="imgbox"><div class="prev" id="hprev" style="${s.heroImage ? `background-image:url('${esc(s.heroImage)}')` : ''}">${s.heroImage ? '' : 'стандартен'}</div><div class="row"><input type="file" id="himg" accept="image/jpeg,image/png,image/webp"><button class="btn sec sm" type="button" id="himgDel">Премахни</button></div><input type="hidden" name="heroImage" value="${esc(s.heroImage)}"></div></div></div></div>
   <div class="card"><h2>📞 Контакти</h2><div class="grid-form">${tx('email', 'Имейл')}${tx('phones', 'Телефони (разделени със запетая)')}</div></div>
   <div class="card"><h2>🚚 Доставка</h2><div class="grid-form">
     ${tx('deliveryZone', 'Зона на доставка', 'гр. София')}${nm('deliveryFee', 'Цена на доставка (€, 0 = безплатна)')}${nm('freeDeliveryFrom', 'Безплатна доставка над (€, 0 = изкл.)')}${nm('minOrder', 'Минимална поръчка (€, 0 = няма)')}
     <label class="full">Часови интервали за доставка (по един на ред, празно = без избор)<textarea name="deliverySlots" rows="3">${esc((s.deliverySlots || []).join('\n'))}</textarea></label>
     ${sw('pickupEnabled', 'Разреши вземане от място')}${tx('pickupAddress', 'Адрес за вземане')}</div></div>
   <div class="card"><h2>💳 Плащане</h2><div class="grid-form">${sw('payCash', 'В брой при получаване')}${sw('payBank', 'Банков превод')}${tx('bankDetails', 'Банкови данни (показват се на клиента)', 'IBAN, титуляр, банка', 3)}</div></div>
   <div class="card"><h2>❓ Често задавани въпроси</h2><label>Всеки въпрос на нов ред във формат: Въпрос | Отговор<textarea name="faq" rows="6">${esc((s.faq || []).map(f => f.q + ' | ' + f.a).join('\n'))}</textarea></label></div>
   <div class="card"><h2>🔔 Известия за нови поръчки в Telegram</h2><p class="small muted" style="margin-bottom:10px">1) В Telegram пишете на @BotFather → /newbot и копирайте токена. 2) Пишете нещо на новия бот. 3) Отворете https://api.telegram.org/bot&lt;ТОКЕН&gt;/getUpdates и копирайте „chat“ → „id“.</p>
     <div class="grid-form">${tx('telegramToken', 'Bot Token')}${tx('telegramChatId', 'Chat ID')}<div><button class="btn sec" type="button" id="tgTest">Изпрати тест</button></div></div></div>
  </form>`;
  const f = $('#sf');
  const collect = () => ({
    orderingOpen: f.orderingOpen.checked, deadline: f.deadline.value ? new Date(f.deadline.value).toISOString() : '', deliveryDate: f.deliveryDate.value, closedMessage: f.closedMessage.value,
    shopName: f.shopName.value, announcement: f.announcement.value, tagline: f.tagline.value, aboutText: f.aboutText.value, heroImage: f.heroImage.value, email: f.email.value, phones: f.phones.value,
    deliveryZone: f.deliveryZone.value, deliveryFee: f.deliveryFee.value, freeDeliveryFrom: f.freeDeliveryFrom.value, minOrder: f.minOrder.value,
    deliverySlots: f.deliverySlots.value.split('\n').map(x => x.trim()).filter(Boolean), pickupEnabled: f.pickupEnabled.checked, pickupAddress: f.pickupAddress.value,
    payCash: f.payCash.checked, payBank: f.payBank.checked, bankDetails: f.bankDetails.value,
    faq: f.faq.value.split('\n').map(l => { const [q, ...a] = l.split('|'); return { q: (q || '').trim(), a: a.join('|').trim() }; }).filter(x => x.q),
    telegramToken: f.telegramToken.value, telegramChatId: f.telegramChatId.value
  });
  $('#sSave').onclick = run(async () => { await api('PUT', '/api/admin/settings', collect()); toast('✅ Настройките са запазени'); });
  $('#himg').onchange = run(async e => { const file = e.target.files[0]; if (!file) return; $('#hprev').textContent = 'качване…'; const u = await upload(file); f.heroImage.value = u; $('#hprev').style.backgroundImage = `url('${u}')`; $('#hprev').textContent = ''; toast('Качено – натиснете „Запази“'); });
  $('#himgDel').onclick = () => { f.heroImage.value = ''; $('#hprev').style.backgroundImage = ''; $('#hprev').textContent = 'стандартен'; };
  $('#tgTest').onclick = run(async () => { await api('PUT', '/api/admin/settings', collect()); await api('POST', '/api/admin/telegram-test'); toast('Тестовото съобщение е изпратено'); });
  $('#newCycle').onclick = () => {
    const b = dialog('Нов цикъл на поръчките', `<p>Текущите поръчки остават в историята, а кухнята, доставките и лимитите започват от нула.</p>
      <label>Нов краен срок<input type="datetime-local" id="ncD" value="${toLocalInput(new Date(Date.now() + 7 * 864e5).toISOString()).slice(0, 11)}16:00"></label>
      <label>Дата на доставка (текст)<input id="ncDel" placeholder="напр. четвъртък, 25 декември"></label>`, `<button class="btn sec" data-x type="button">Отказ</button><button class="btn" id="ncGo" type="button">Започни</button>`);
    $('#ncGo', b).onclick = run(async () => { const v = $('#ncD', b).value; await api('POST', '/api/admin/cycle', { deadline: v ? new Date(v).toISOString() : '', deliveryDate: $('#ncDel', b).value }); $('#dlg').close(); toast('🔄 Новият цикъл започна'); go('settings'); });
  };
};

/* ================= СИГУРНОСТ ================= */
VIEWS.security = async () => {
  $('#view').innerHTML = `<div class="card"><h2>🔒 Смяна на паролата</h2><form id="pw" class="grid-form" style="max-width:640px">
    <label>Текуща парола<input type="password" name="current" autocomplete="current-password" required></label>
    <label>Нова парола (мин. 8 символа)<input type="password" name="next" autocomplete="new-password" minlength="8" required></label>
    <label>Повторете новата<input type="password" name="next2" autocomplete="new-password" required></label><div><button class="btn" type="submit">Смени паролата</button></div></form></div>
   <div class="card"><h2>💾 Архив на данните</h2><p class="small muted" style="margin-bottom:10px">Свалете архив (продукти, поръчки, настройки) поне веднъж седмично. Снимките се пазят отделно в папката <code>uploads</code>.</p>
    <div class="row"><a class="btn" href="/api/admin/backup">⬇ Свали архив (.json)</a><label class="btn sec" style="cursor:pointer">⬆ Възстанови от архив<input type="file" id="restore" accept="application/json" hidden></label></div></div>`;
  $('#pw').onsubmit = run(async e => { e.preventDefault(); const f = e.target; if (f.next.value !== f.next2.value) return toast('Новите пароли не съвпадат'); await api('POST', '/api/admin/password', { current: f.current.value, next: f.next.value }); f.reset(); toast('✅ Паролата е сменена'); });
  $('#restore').onchange = run(async e => { const file = e.target.files[0]; if (!file) return; if (!confirm('Всички текущи данни ще бъдат заменени с тези от архива. Продължаване?')) return; const data = JSON.parse(await file.text()); await api('POST', '/api/admin/restore', data); toast('✅ Данните са възстановени'); });
};
})();
