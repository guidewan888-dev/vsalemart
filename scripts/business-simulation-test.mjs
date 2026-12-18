// End-to-end business simulation through the real HTTP API against a LOCAL Supabase stack.
// Refuses to run against anything but 127.0.0.1. Ten buyers, one staff account, 100 real
// catalogue products, 60+ orders, coupons, cancellations, expiry, slip review, shipping,
// receipt, reviews, returns and refunds. Every figure is reconciled against a ledger kept
// by this script (not read back from the system under test).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';

const url = process.env.VSALE_QA_API, service = process.env.VSALE_QA_ADMIN, anon = process.env.VSALE_QA_ANON;
const site = process.env.VSALE_QA_SITE || 'http://localhost:3050';
assert.match(url ?? '', /^http:\/\/127\.0\.0\.1:/, 'This simulation only runs against a local Supabase stack');
assert.match(site, /^http:\/\/localhost:/, 'This simulation only runs against a local site');
const container = process.env.VSALE_QA_DB_CONTAINER || 'supabase_db_vsalemart';
const db = createClient(url, service, { auth: { persistSession: false } });
const unwrap = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
const money = (n) => Math.round(n * 100) / 100;
const results = []; const pass = (name, detail = '') => { results.push({ name, detail }); console.log('PASS ' + name + (detail ? ' — ' + detail : '')); };
let seed = 20261218; const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = (n) => Math.floor(rand() * n);

async function call(route, token, body, method) {
  const response = await fetch(site + '/api/store/' + route, {
    method: method ?? (body ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: body && JSON.stringify(body),
  });
  let json = null; try { json = await response.json(); } catch { /* non-JSON */ }
  return { status: response.status, json };
}
async function ok(route, token, body) {
  const r = await call(route, token, body);
  assert.equal(r.status, 200, route + ' → ' + r.status + ' ' + JSON.stringify(r.json));
  return r.json;
}
async function refused(route, token, body, status, pattern) {
  const r = await call(route, token, body);
  assert.equal(r.status, status, route + ' expected ' + status + ' got ' + r.status + ' ' + JSON.stringify(r.json));
  if (pattern) assert.match(r.json?.error ?? '', pattern, route);
  return r.json;
}

const label = Date.now(), password = 'Local-QA-only-' + label;
async function login(prefix, staff = false) {
  const email = prefix + label + '@example.com';
  const user = unwrap(await db.auth.admin.createUser({ email, password, email_confirm: true })).user;
  // staff membership is written by the local database owner, the way an operator would grant it
  if (staff) execFileSync('docker', ['exec', container, 'psql', '-U', 'postgres', '-qc', `insert into public.staff_members(user_id) values('${user.id}')`]);
  const client = createClient(url, anon, { auth: { persistSession: false } });
  const { session } = unwrap(await client.auth.signInWithPassword({ email, password }));
  return { id: user.id, email, token: session.access_token, client };
}
const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aCWQAAAAASUVORK5CYII=', 'base64');

// ---------------------------------------------------------------- setup
const staff = await login('staff', true);
const buyers = []; for (let i = 0; i < 10; i++) buyers.push(await login('buyer' + i + '-'));
pass('accounts', '1 staff + 10 buyers signed in through Supabase Auth');

await ok('admin/settings', staff.token, { name: 'QA Shop', tax_id: '1234567890123', branch: '00000', address: 'QA Bangkok', bank_name: 'QA Bank', bank_account: '0012345678', bank_holder: 'QA shop', vat_registered: true, vat_rate: '7', prices_include_vat: true, payment_hours: '24' });
unwrap(await db.from('shipping_methods').update({ active: false }).neq('name', ''));
const FREE_OVER = 800, FEE = 40;
const shipping = await ok('admin/shipping', staff.token, { name: 'QA Flat ' + label, mode: 'flat', base_fee: String(FEE), free_over: String(FREE_OVER), active: true });
await ok('admin/settings', staff.token, { checkout_enabled: true });
const config = await ok('config');
assert.equal(config.config.checkout_enabled, true);
assert.equal(JSON.stringify(config).includes('0012345678'), false, 'public config must not expose the bank account');
pass('store setup through the admin API', 'VAT 7% inclusive, flat shipping ' + FEE + ' free over ' + FREE_OVER);

// 100 real catalogue products (each sold through its single catalogue variant), plus 2 for the concurrency checks
const psql =(query) => JSON.parse(execFileSync('docker', ['exec', container, 'psql', '-U', 'postgres', '-Atc', query], { maxBuffer: 1 << 26 }).toString() || 'null');
const pool = psql(`select coalesce(json_agg(t),'[]') from (select p.id, p.slug, p.name, p.sold_count, v.id as variant_id, v.price from public.products p join public.product_variants v on v.product_id = p.id
  where p.is_active and not p.is_demo and v.price between 5 and 400 and coalesce(v.minimum_purchase_quantity,1) = 1
  and (select count(*) from public.product_variants x where x.product_id = p.id) = 1 order by p.slug limit 102) t`);
assert.ok(pool.length >= 102, 'catalogue has enough single-variant products: ' + pool.length);
const START = 30, products = pool.slice(0, 100), raceA = pool[100], raceB = pool[101];
const setStock = async (list, stock) => {
  unwrap(await db.from('products').update({ stock }).in('id', list.map((p) => p.id)));
  unwrap(await db.from('product_variants').update({ stock }).in('id', list.map((p) => p.variant_id)));
};
const stockOf = async (p) => [unwrap(await db.from('products').select('stock').eq('id', p.id).single()).stock, unwrap(await db.from('product_variants').select('stock').eq('id', p.variant_id).single()).stock];
await setStock(products, START);
for (const p of products) p.price = Number(p.price);
pass('catalogue', '100 real products from the imported catalogue, stock set to ' + START + ' each');

const dashBefore = (await ok('admin/dashboard', staff.token)).stats;

// admin edits reach the storefront and the checkout
{
  const p = products[0], newPrice = money(p.price + 1.5);
  await ok('admin/products/' + p.id, staff.token, { price: newPrice });
  await ok('admin/variants/' + p.variant_id, staff.token, { price: newPrice });
  const html = await (await fetch(site + '/products/' + encodeURIComponent(p.slug), { cache: 'no-store' })).text();
  assert.ok(html.includes('"price":' + newPrice) || html.includes('"price":"' + newPrice) || html.includes(String(newPrice)), 'storefront page shows the price the admin just saved');
  p.price = newPrice;
  pass('admin price change is visible on the storefront product page', p.slug + ' → ' + newPrice);
}

for (const b of buyers) b.address = (await ok('addresses', b.token, { name: 'QA Buyer', phone: '0800000000', address: '1 Sample Road', province: 'Bangkok', postcode: '10100' })).id;
await refused('addresses', buyers[0].token, { name: 'x', phone: '1', address: 'a', province: 'b', postcode: '12' }, 400, /รหัสไปรษณีย์/);
pass('addresses saved for 10 buyers; invalid postcode refused');

const coupons = {
  PCT10: { kind: 'percent', amount: 10, minimum_total: 0, per_user_limit: 1, usage_limit: null },
  FIX50: { kind: 'fixed', amount: 50, minimum_total: 300, per_user_limit: null, usage_limit: null },
  LTD20: { kind: 'fixed', amount: 20, minimum_total: 0, per_user_limit: null, usage_limit: 3 },
};
const codes = {};
for (const [name, c] of Object.entries(coupons)) {
  codes[name] = name + label;
  await ok('admin/promotions', staff.token, { code: codes[name], kind: c.kind, amount: c.amount, minimum_total: c.minimum_total, usage_limit: c.usage_limit ?? '', per_user_limit: c.per_user_limit ?? '', active: true });
}
await ok('admin/promotions', staff.token, { code: 'OLD' + label, kind: 'fixed', amount: 10, minimum_total: 0, ends_at: '2020-01-01T00:00', active: true });
pass('coupons created through the admin API', 'percent with per-account limit, fixed with minimum spend, fixed with total limit, expired');

// ---------------------------------------------------------------- 60 orders
const ledger = []; const couponUse = { PCT10: [], FIX50: [], LTD20: [] }; let couponRefusals = 0;
function price(lines, coupon) {
  const subtotal = money(lines.reduce((s, l) => s + l.product.price * l.quantity, 0));
  let discount = 0;
  if (coupon) { const c = coupons[coupon]; discount = c.kind === 'fixed' ? Math.min(c.amount, subtotal) : money(subtotal * c.amount / 100); }
  const fee = subtotal - discount >= FREE_OVER ? 0 : FEE;
  return { subtotal, discount: money(discount), fee, total: money(subtotal - discount + fee) };
}
for (let k = 0; k < 60; k++) {
  const buyer = buyers[k % 10], count = 1 + pick(3), chosen = new Set();
  while (chosen.size < count) chosen.add(pick(100));
  const lines = [...chosen].map((i) => ({ product: products[i], quantity: 1 + pick(3) }));
  const wire = lines.map((l) => ({ product_id: l.product.id, variant_id: l.product.variant_id, quantity: l.quantity }));
  let coupon = k % 6 === 1 ? 'PCT10' : k % 6 === 3 ? 'FIX50' : k % 10 === 5 ? 'LTD20' : null;
  const base = { lines: wire, address_id: buyer.address, shipping_id: shipping.id };
  if (coupon) {
    const c = coupons[coupon], sub = price(lines, null).subtotal;
    const allowed = sub >= c.minimum_total
      && (c.usage_limit == null || couponUse[coupon].length < c.usage_limit)
      && (c.per_user_limit == null || couponUse[coupon].filter((u) => u === buyer.id).length < c.per_user_limit);
    if (!allowed) {
      await refused('preview', buyer.token, { ...base, coupon: codes[coupon], key: crypto.randomUUID() }, 400, /คูปอง|ขั้นต่ำ|สิทธิ์/);
      couponRefusals++; coupon = null;
    }
  }
  const expected = price(lines, coupon), key = crypto.randomUUID();
  const body = { ...base, coupon: coupon ? codes[coupon] : '', key };
  const preview = await ok('preview', buyer.token, body);
  assert.equal(Number(preview.subtotal), expected.subtotal, 'order ' + k + ' subtotal');
  assert.equal(Number(preview.discount), expected.discount, 'order ' + k + ' discount');
  assert.equal(Number(preview.shipping_fee), expected.fee, 'order ' + k + ' shipping');
  assert.equal(Number(preview.total), expected.total, 'order ' + k + ' total');
  assert.equal(Number(preview.vat_amount), money(expected.total * 7 / 107), 'order ' + k + ' VAT');
  const order = await ok('checkout', buyer.token, { ...body, expected_total: expected.total });
  if (coupon) couponUse[coupon].push(buyer.id);
  ledger.push({ k, id: order.id, buyer, lines, ...expected, coupon, status: 'pending', payment: 'pending', holdsStock: true });
}
await refused('preview', buyers[0].token, { lines: [{ product_id: products[5].id, variant_id: products[5].variant_id, quantity: 1 }], address_id: buyers[0].address, shipping_id: shipping.id, coupon: 'OLD' + label, key: crypto.randomUUID() }, 400, /คูปอง/);
await refused('checkout', buyers[0].token, { lines: [{ product_id: products[5].id, variant_id: products[5].variant_id, quantity: 1 }], address_id: buyers[0].address, shipping_id: shipping.id, key: crypto.randomUUID(), expected_total: 1 }, 400, /ยอดชำระเปลี่ยน/);
await refused('checkout', buyers[0].token, { lines: [{ product_id: products[5].id, variant_id: products[5].variant_id, quantity: -2 }], address_id: buyers[0].address, shipping_id: shipping.id, key: crypto.randomUUID(), expected_total: 0 }, 400);
await refused('checkout', buyers[0].token, { lines: [{ product_id: products[5].id, variant_id: products[5].variant_id, quantity: 1 }], address_id: buyers[1].address, shipping_id: shipping.id, key: crypto.randomUUID() }, 400);
pass('60 orders placed through /api/store/checkout', 'subtotal, discount, shipping, VAT and total matched the script’s own arithmetic on every order; ' + couponRefusals + ' over-limit/under-minimum coupon attempts refused; expired coupon, tampered total, negative quantity and another buyer’s address refused');

const byK = (from, to) => ledger.filter((o) => o.k >= from && o.k <= to);
// 8 cancelled by the buyer
for (const o of byK(0, 7)) { await ok('cancel', o.buyer.token, { id: o.id }); await ok('cancel', o.buyer.token, { id: o.id }); o.status = 'cancelled'; o.holdsStock = false; }
pass('8 orders cancelled by their buyers (each cancelled twice to prove stock returns once)');
// 4 expire unpaid
{
  const ids = byK(8, 11).map((o) => o.id);
  unwrap(await db.from('orders').update({ payment_due_at: new Date(Date.now() - 3600e3).toISOString() }).in('id', ids));
  assert.equal((await fetch(site + '/api/cron/expire-orders')).status, 401);
  const run = await (await fetch(site + '/api/cron/expire-orders', { headers: { Authorization: 'Bearer local-qa-cron-secret' } })).json();
  assert.equal(run.expired, 4, 'expired ' + JSON.stringify(run));
  for (const o of byK(8, 11)) { o.status = 'cancelled'; o.holdsStock = false; }
  pass('4 unpaid orders expired by the scheduler endpoint; endpoint refuses callers without the secret');
}
// 48 paid by slip
const slipFor = async (o) => unwrap(await db.from('payment_slips').select('id').eq('order_id', o.id).eq('status', 'submitted').order('created_at', { ascending: false }).limit(1).single()).id;
async function submitSlip(o, amount = o.total) {
  const path = o.buyer.id + '/' + crypto.randomUUID() + '.png';
  unwrap(await o.buyer.client.storage.from('payment-slips').upload(path, pixel, { contentType: 'image/png' }));
  await ok('submit-slip', o.buyer.token, { order_id: o.id, path, amount, transferred_at: new Date().toISOString() });
}
for (const o of byK(12, 59)) {
  await submitSlip(o);
  if (o.k <= 14) {
    const first = await slipFor(o);
    await ok('admin/action', staff.token, { action: 'payment', id: first, payload: { status: 'rejected', note: 'Replace the slip' } });
    await submitSlip(o);
    await refused('admin/action', staff.token, { action: 'payment', id: first, payload: { status: 'approved' } }, 400);
  }
  await refused('cancel', o.buyer.token, { id: o.id }, 400);
  await ok('admin/action', staff.token, { action: 'payment', id: await slipFor(o), payload: { status: 'approved' } });
  o.status = 'paid'; o.payment = 'paid';
}
{
  const o = ledger[20], other = buyers[(o.k + 1) % 10];
  const signed = await ok('slip/' + unwrap(await db.from('payment_slips').select('id').eq('order_id', o.id).limit(1).single()).id, staff.token);
  assert.equal((await fetch(signed.url)).status, 200);
  await refused('admin/action', o.buyer.token, { action: 'payment', id: o.id, payload: { status: 'approved' } }, 403);
  await refused('submit-slip', other.token, { order_id: ledger[0].id, path: other.id + '/x.png', amount: 1, transferred_at: new Date().toISOString() }, 400);
}
pass('48 orders paid by uploaded slip and staff approval', '3 slips rejected and resubmitted; stale slip cannot be approved; buyers cannot approve payments or cancel after submitting');

async function refund(o, restock) {
  await ok('returns', o.buyer.token, { order_id: o.id, reason: 'QA return', resolution: 'refund' });
  await refused('returns', o.buyer.token, { order_id: o.id, reason: 'again', resolution: 'refund' }, 400);
  const id = unwrap(await db.from('return_requests').select('id').eq('order_id', o.id).eq('status', 'requested').single()).id;
  await refused('admin/action', staff.token, { action: 'return', id, payload: { note: 'QA note', status: 'refunded' } }, 400);
  await ok('admin/action', staff.token, { action: 'return', id, payload: { note: 'QA note', status: 'approved' } });
  await ok('admin/action', staff.token, { action: 'return', id, payload: { note: 'QA note', status: 'refunded', restock } });
  await refused('admin/action', staff.token, { action: 'return', id, payload: { note: 'QA note', status: 'refunded', restock } }, 400);
  await ok('admin/action', staff.token, { action: 'return', id, payload: { note: 'QA note', status: 'closed' } });
}
// 4 refunded before shipment
for (const o of byK(12, 15)) { await refund(o, false); o.status = 'cancelled'; o.payment = 'refunded'; o.holdsStock = false; await refused('admin/action', staff.token, { action: 'order', id: o.id, payload: { status: 'packing' } }, 400); }
pass('4 paid orders refunded before shipment', 'order closes as cancelled, stock returns, fulfilment is blocked, second refund refused');
// 40 packed and shipped
for (const o of byK(20, 59)) {
  await refused('admin/action', staff.token, { action: 'order', id: o.id, payload: { status: 'shipped' } }, 400);
  await ok('admin/action', staff.token, { action: 'order', id: o.id, payload: { status: 'packing' } });
  await refused('admin/action', staff.token, { action: 'order', id: o.id, payload: { status: 'shipped', carrier: 'QA' } }, 400);
  await ok('admin/action', staff.token, { action: 'order', id: o.id, payload: { status: 'shipped', carrier: 'QA Flat', tracking_number: 'QA' + String(o.k).padStart(4, '0') } });
  o.status = 'shipped';
}
assert.equal((await ok('orders/' + ledger[20].id, ledger[20].buyer.token)).data.tracking_number, 'QA0020');
await refused('confirm-received', ledger[16].buyer.token, { id: ledger[16].id }, 400);
pass('40 orders packed and shipped', 'tracking number required and visible to the buyer; unshipped order cannot be confirmed');
// 34 received
for (const o of byK(26, 59)) {
  await refused('confirm-received', buyers[(o.k + 1) % 10].token, { id: o.id }, 400);
  await ok('confirm-received', o.buyer.token, { id: o.id }); await ok('confirm-received', o.buyer.token, { id: o.id });
  o.status = 'completed';
}
pass('34 orders confirmed received by their own buyers only');
// refunds after delivery: 2 with goods returned to stock, 2 without; 2 returns rejected
for (const o of byK(26, 27)) { await refund(o, true); o.payment = 'refunded'; o.holdsStock = false; }
for (const o of byK(28, 29)) { await refund(o, false); o.payment = 'refunded'; }
for (const o of byK(30, 31)) {
  await ok('returns', o.buyer.token, { order_id: o.id, reason: 'QA', resolution: 'replacement' });
  const id = unwrap(await db.from('return_requests').select('id').eq('order_id', o.id).single()).id;
  await ok('admin/action', staff.token, { action: 'return', id, payload: { note: 'QA note', status: 'rejected', reason: 'x' } });
}
await refused('returns', buyers[1].token, { order_id: ledger[40].id, reason: 'not mine', resolution: 'refund' }, 400);
pass('returns', '4 full refunds after delivery (2 restocked, 2 not), 2 rejected, duplicate and foreign requests refused');
// partial refunds: two parts, never more than was paid, the rest then closes the order
{
  const o = ledger[45];
  const fileReturn = async () => {
    await ok('returns', o.buyer.token, { order_id: o.id, reason: 'one item only', resolution: 'refund' });
    const id = unwrap(await db.from('return_requests').select('id').eq('order_id', o.id).eq('status', 'requested').single()).id;
    await ok('admin/action', staff.token, { action: 'return', id, payload: { note: 'QA note', status: 'approved' } });
    return id;
  };
  const stockOf = async () => unwrap(await db.from('products').select('stock,sold_count').eq('id', o.lines[0].product.id).single());
  const before = await stockOf();
  const first = money(o.total / 4), second = money(o.total / 5);
  let id = await fileReturn();
  await refused('admin/action', staff.token, { action: 'return', id, payload: { note: 'QA note', status: 'refunded', amount: money(o.total + 0.01) } }, 400);
  await refused('admin/action', staff.token, { action: 'return', id, payload: { note: 'QA note', status: 'refunded', amount: 0 } }, 400);
  await refused('admin/action', staff.token, { action: 'return', id, payload: { note: 'QA note', status: 'refunded', amount: '-5' } }, 400);
  await refused('admin/action', staff.token, { action: 'return', id, payload: { note: 'QA note', status: 'refunded', amount: first, restock: true } }, 400);
  await ok('admin/action', staff.token, { action: 'return', id, payload: { note: 'QA note', status: 'refunded', amount: first } });
  await refused('admin/action', staff.token, { action: 'return', id, payload: { note: 'QA note', status: 'refunded', amount: first } }, 400);
  let row = unwrap(await db.from('orders').select('payment_status,status,total,refunded_amount').eq('id', o.id).single());
  assert.deepEqual([row.payment_status, row.status, money(row.refunded_amount)], ['paid', 'completed', first]);
  id = await fileReturn();
  await refused('admin/action', staff.token, { action: 'return', id, payload: { note: 'QA note', status: 'refunded', amount: money(o.total - first + 0.01) } }, 400);
  await ok('admin/action', staff.token, { action: 'return', id, payload: { note: 'QA note', status: 'refunded', amount: second } });
  row = unwrap(await db.from('orders').select('payment_status,refunded_amount').eq('id', o.id).single());
  assert.deepEqual([row.payment_status, money(row.refunded_amount)], ['paid', money(first + second)]);
  assert.deepEqual(await stockOf(), before, 'a partial refund leaves stock and sold counters alone');
  const mine = (await ok('orders/' + o.id, o.buyer.token));
  assert.equal(money(mine.data.refunded_amount), money(first + second), 'the buyer sees the refunded amount');
  o.refunded = money(first + second);
  pass('partial refunds', 'two partial refunds (' + first + ' + ' + second + ' of ' + o.total + ') keep the order paid; over-refund, zero, negative, repeat and restock-on-partial refused');
}

// reviews
const reviewed = new Map();
for (const o of byK(32, 41)) {
  const p = o.lines[0].product, rating = 1 + pick(5);
  await ok('review', o.buyer.token, { product_id: p.id, rating, excerpt: 'QA review ' + o.k });
  await refused('review', o.buyer.token, { product_id: p.id, rating: 5, excerpt: 'again' }, 400);
  if (!reviewed.has(p.id)) reviewed.set(p.id, []);
  reviewed.get(p.id).push({ rating, buyer: o.buyer.id });
}
await refused('review', ledger[16].buyer.token, { product_id: ledger[16].lines[0].product.id, rating: 5, excerpt: 'not received yet' }, 400);
await refused('review', buyers[0].token, { product_id: products[0].id, rating: 9, excerpt: 'x' }, 400);
for (const [productId, list] of reviewed) {
  const publishedBefore = unwrap(await db.from('reviews').select('id').eq('product_id', productId).eq('is_published', true)).length;
  assert.equal((await ok('reviews?product=' + productId)).data.length, publishedBefore, 'unpublished reviews stay hidden');
  const rows = unwrap(await db.from('reviews').select('id,rating').eq('product_id', productId).in('user_id', list.map((r) => r.buyer)));
  for (const row of rows) await ok('admin/reviews/' + row.id, staff.token, { is_published: true });
  const all = unwrap(await db.from('reviews').select('rating').eq('product_id', productId).eq('is_published', true));
  const product = unwrap(await db.from('products').select('rating,review_count').eq('id', productId).single());
  assert.equal(product.review_count, all.length);
  assert.equal(Number(product.rating), Math.round(all.reduce((s, r) => s + r.rating, 0) / all.length * 10) / 10);
  const shown = (await ok('reviews?product=' + productId)).data;
  assert.equal(shown.length, all.length); assert.ok(shown.every((r) => r.is_verified === true));
}
pass('10 reviews', 'only for received orders, one per buyer and product, hidden until staff publish, product rating equals the average of published reviews');

// ---------------------------------------------------------------- isolation
{
  const mine = ledger[50], stranger = buyers[(mine.k + 3) % 10];
  assert.equal((await ok('orders/' + mine.id, stranger.token)).data, null);
  await refused('order-payment/' + mine.id, stranger.token, null, 404);
  assert.equal((await ok('invoice/' + mine.id, stranger.token)).data, null);
  await refused('admin/dashboard', stranger.token, null, 403);
  await refused('admin/orders', stranger.token, null, 403);
  await refused('orders', null, null, 401);
  const list = (await ok('orders', stranger.token)).data;
  assert.ok(list.length > 0 && list.every((o) => o.user_id === stranger.id));
  const direct = unwrap(await stranger.client.from('orders').select('id').eq('id', mine.id));
  assert.equal(direct.length, 0, 'RLS hides another buyer’s order even when the database is queried directly');
  const slips = unwrap(await stranger.client.from('payment_slips').select('id').eq('order_id', mine.id));
  assert.equal(slips.length, 0);
  const write = await stranger.client.from('orders').update({ payment_status: 'paid' }).eq('id', ledger.find((o) => o.buyer === stranger && o.status === 'cancelled')?.id ?? mine.id).select('id');
  assert.ok(write.error || write.data.length === 0, 'a buyer cannot mark an order paid by writing to the table');
  const stock = await stranger.client.from('products').update({ price: 1 }).eq('id', products[1].id).select('id');
  assert.ok(stock.error || stock.data.length === 0, 'a buyer cannot change prices');
  pass('isolation', 'another buyer sees no order, bank details, slip or invoice through the API or directly through the database; buyers cannot reach staff endpoints, mark orders paid or change prices');
}

// ---------------------------------------------------------------- real concurrency
{
  await setStock([raceA], 1);
  await setStock([raceB], 3);
  const attempt = async (buyer, product, key = crypto.randomUUID()) => {
    const body = { lines: [{ product_id: product.id, variant_id: product.variant_id, quantity: 1 }], address_id: buyer.address, shipping_id: shipping.id, key };
    return call('checkout', buyer.token, { ...body, expected_total: money(Number(product.price) + FEE) });
  };
  const last = await Promise.all([attempt(buyers[0], raceA), attempt(buyers[1], raceA)]);
  assert.equal(last.filter((r) => r.status === 200).length, 1, 'exactly one buyer gets the last unit: ' + JSON.stringify(last.map((r) => r.status)));
  assert.deepEqual(await stockOf(raceA), [0, 0]);
  const six = await Promise.all(buyers.slice(2, 8).map((b) => attempt(b, raceB)));
  assert.equal(six.filter((r) => r.status === 200).length, 3, 'three units, six simultaneous buyers: ' + JSON.stringify(six.map((r) => r.status)));
  assert.deepEqual(await stockOf(raceB), [0, 0]);
  await setStock([raceA], 5);
  const key = crypto.randomUUID(), clicks = await Promise.all([1, 2, 3, 4, 5].map(() => attempt(buyers[9], raceA, key)));
  const ids = new Set(clicks.filter((r) => r.status === 200).map((r) => r.json.id));
  assert.equal(ids.size, 1, 'five simultaneous clicks create one order: ' + JSON.stringify(clicks.map((r) => r.status)));
  assert.deepEqual(await stockOf(raceA), [4, 4]);
  const made = [...last, ...six].filter((r) => r.status === 200).map((r) => r.json.id).concat([...ids]);
  const rows = unwrap(await db.from('orders').select('id,user_id,total').in('id', made));
  for (const row of rows) {
    const buyer = buyers.find((b) => b.id === row.user_id);
    await ok('cancel', buyer.token, { id: row.id });
    ledger.push({ k: 'race', id: row.id, buyer, lines: [], subtotal: 0, discount: 0, fee: 0, total: Number(row.total), status: 'cancelled', payment: 'pending', holdsStock: false });
  }
  assert.deepEqual(await stockOf(raceA), [6, 6]); // 5 set + the two cancelled orders
  assert.deepEqual(await stockOf(raceB), [3, 3]);
  pass('real concurrency over HTTP', 'last unit: 1 of 2 simultaneous buyers; 3 units: 3 of 6; five simultaneous clicks with one key: 1 order; stock back to the start after cancelling');
}

// ---------------------------------------------------------------- reconciliation
const expectedStock = new Map(products.map((p) => [p.id, START])), expectedSold = new Map(products.map((p) => [p.id, 0]));
for (const o of ledger) for (const l of o.lines) {
  if (o.holdsStock) expectedStock.set(l.product.id, expectedStock.get(l.product.id) - l.quantity);
  if (o.payment === 'paid') expectedSold.set(l.product.id, expectedSold.get(l.product.id) + l.quantity);
}
const now = unwrap(await db.from('products').select('id,stock,sold_count').in('id', products.map((p) => p.id)));
const variantNow = new Map(unwrap(await db.from('product_variants').select('id,stock').in('id', products.map((p) => p.variant_id))).map((v) => [v.id, v.stock]));
let units = 0;
for (const row of now) {
  const p = products.find((x) => x.id === row.id);
  assert.equal(row.stock, expectedStock.get(row.id), 'stock of ' + p.slug);
  assert.equal(variantNow.get(p.variant_id), expectedStock.get(row.id), 'variant stock of ' + p.slug);
  assert.equal(row.sold_count - p.sold_count, expectedSold.get(row.id), 'sold counter of ' + p.slug);
  units += START - row.stock;
}
pass('stock reconciliation', 'all 100 products: stock = ' + START + ' − units in orders still holding goods (' + units + ' units out); sold counter = units in paid orders');

const sum = (f) => money(ledger.filter(f).reduce((s, o) => s + o.total, 0)), count = (f) => ledger.filter(f).length;
const dash = (await ok('admin/dashboard', staff.token)), s = dash.stats;
const delta = (key) => money(Number(s[key]) - Number(dashBefore[key]));
const partiallyRefunded = money(ledger.reduce((t, o) => t + (o.payment === 'paid' ? o.refunded ?? 0 : 0), 0));
const expectedDash = {
  orders: ledger.length,
  paidTotal: money(sum((o) => o.payment === 'paid') - partiallyRefunded),
  refundedTotal: money(sum((o) => o.payment === 'refunded') + partiallyRefunded),
  cancelled: count((o) => o.status === 'cancelled'), completed: count((o) => o.status === 'completed'),
  awaitingPayment: count((o) => o.status === 'pending'), toShip: count((o) => ['paid', 'packing'].includes(o.status)),
};
for (const [key, value] of Object.entries(expectedDash)) assert.equal(delta(key), value, 'dashboard ' + key);
const dbOrders = unwrap(await db.from('orders').select('id,total,status,payment_status,subtotal,discount,shipping_fee,order_items(unit_price,quantity)').in('id', ledger.map((o) => o.id)));
assert.equal(dbOrders.length, ledger.length);
for (const row of dbOrders) {
  const o = ledger.find((x) => x.id === row.id);
  assert.equal(row.status, o.status, 'status of order ' + o.k); assert.equal(row.payment_status, o.payment, 'payment of order ' + o.k);
  assert.equal(Number(row.total), o.total, 'total of order ' + o.k);
  if (o.lines.length) assert.equal(money(row.order_items.reduce((t, i) => t + Number(i.unit_price) * i.quantity, 0)), o.subtotal, 'lines of order ' + o.k);
}
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
pass('money reconciliation', 'dashboard paid ' + expectedDash.paidTotal + ' / refunded ' + expectedDash.refundedTotal + ' / ' + expectedDash.orders + ' orders / ' + expectedDash.cancelled + ' cancelled / ' + expectedDash.completed + ' completed all equal the script ledger; every order row and its lines match');
for (const [name, c] of Object.entries(coupons)) {
  const used = unwrap(await db.from('orders').select('id,user_id,coupons!inner(code)').eq('coupons.code', codes[name]).neq('status', 'cancelled'));
  if (c.usage_limit != null) assert.ok(used.length <= c.usage_limit, name + ' total limit');
  if (c.per_user_limit != null) for (const b of buyers) assert.ok(used.filter((u) => u.user_id === b.id).length <= c.per_user_limit, name + ' per-account limit');
}
pass('coupon limits hold in the final data');

// notifications reach the right buyer
{
  const o = ledger[26], notes = (await ok('notifications', o.buyer.token)).data;
  assert.ok(notes.length > 0 && notes.every((n) => n.user_id === o.buyer.id));
  pass('notifications', 'buyers receive in-app notices for their own orders and returns only');
}

// staff are granted and revoked from the admin API
{
  const b = buyers[9], staffEmail = 'staff' + label + '@example.com';
  await refused('admin/staff-change', b.token, { change: 'add', email: b.email }, 403);
  await refused('admin/staff-change', staff.token, { change: 'add', email: 'nobody' + label + '@example.com' }, 400);
  await refused('admin/staff-change', staff.token, { change: 'remove', email: staffEmail }, 400);
  await refused('admin/staff-change', staff.token, { change: 'remove', email: b.email }, 400);
  await ok('admin/staff-change', staff.token, { change: 'add', email: b.email.toUpperCase() });
  await refused('admin/staff-change', staff.token, { change: 'add', email: b.email }, 400);
  await ok('admin/dashboard', b.token);
  const listed = (await ok('admin/staff-list', staff.token)).data;
  assert.ok(listed.some((s) => s.email === b.email && !s.is_me) && listed.some((s) => s.email === staffEmail && s.is_me));
  await ok('admin/staff-change', staff.token, { change: 'remove', email: b.email });
  assert.equal((await call('admin/dashboard', b.token)).status, 403);
  pass('staff management', 'grant and revoke by e-mail through the admin API; buyers, unknown e-mails, duplicates and self-removal refused; access follows membership immediately');
}

// marketplace modules are absent, not hidden
const absent = [];
for (const name of ['sellers', 'shops', 'commissions', 'wallets', 'withdrawals', 'settlements', 'payouts', 'disputes', 'chats']) {
  const r = await call('admin/' + name, staff.token); assert.equal(r.status, 404, name); absent.push(name);
}
results.push({ name: 'ABSENT marketplace modules', detail: absent.join(', ') + ' — no API resource exists' });
console.log('ABSENT ' + absent.join(', '));

const summary = {
  date: today, buyers: buyers.length, products: products.length, orders: ledger.length,
  final: { cancelledByBuyer: 8, expired: 4, refundedBeforeShipment: 4, awaitingPacking: count((o) => o.status === 'paid'), shipped: count((o) => o.status === 'shipped'), completed: expectedDash.completed, refundedAfterDelivery: 4, partiallyRefunded: 1, partialRefundTotal: partiallyRefunded, raceOrdersCancelled: count((o) => o.k === 'race') },
  money: { paidTotal: expectedDash.paidTotal, refundedTotal: expectedDash.refundedTotal, net: expectedDash.paidTotal },
  couponUse: Object.fromEntries(Object.entries(couponUse).map(([k, v]) => [k, v.length])), couponRefusals, unitsOutOfStock: units, results,
};
await writeFile(new URL('../docs/delivery/evidence/business-simulation.json', import.meta.url), JSON.stringify(summary, null, 2));
console.log('ALL BUSINESS SIMULATION CHECKS PASSED');
