# 04 — QA Test Report

> **UPDATE 2026-12-18:** ผล BLOCKED / NOT TESTED in this file is superseded by `INDEPENDENT_ACCEPTANCE_REPORT.md` (re-tested on a local Supabase stack through the real API and browser; new findings F1-F5).

วันที่ทดสอบ: 2026-12-18 · ผู้ทดสอบ: Claude (AI) · สาขา `delivery/final-audit`

## สภาพแวดล้อมและข้อจำกัด

| สภาพแวดล้อม | ใช้ทำอะไร |
|---|---|
| PGlite (Postgres จำลองในเครื่อง, รัน migration ทั้งหมด) | ทดสอบตรรกะธุรกิจที่มีการเขียนข้อมูล — `scripts/commerce-integration-test.mjs` |
| Next.js dev (พอร์ต 3040) และ production build (พอร์ต 3041) ในเครื่อง ต่อกับ Supabase Production แบบ **อ่านอย่างเดียว** | ทดสอบหน้า public, API, Responsive, SEO |

**ข้อจำกัดที่ทำให้บางรายการ BLOCKED:** โปรเจกต์ไม่มี Test Database / Staging การทดสอบแบบล็อกอินผ่านเบราว์เซอร์จะต้องสร้างบัญชีและคำสั่งซื้อในฐานข้อมูล Production ซึ่งขัดกับกฎ “ห้ามเขียนทับข้อมูลจริง” จึงไม่ได้ทำ · PGlite เป็น single-connection จึงทดสอบ “พร้อมกันจริง” (concurrency) ไม่ได้ ทดสอบได้เฉพาะแบบเรียงลำดับ

## สถานะที่ใช้

✅ PASS · ✅ PASS (DB) = ผ่านที่ระดับฐานข้อมูล/RPC ยังไม่ได้กดผ่านหน้าจอ · 🔧 FIXED & VERIFIED · ❌ FAIL · ⚠️ BLOCKED · ⬜ NOT TESTED · ➖ N/A

หลักฐาน: `evidence/integration-test.txt` (อ้างเป็น **IT: “ชื่อบรรทัด”**), `evidence/build.txt`, `evidence/lint.txt`, `evidence/typecheck.txt`, `evidence/npm-audit.txt`, `screenshots/`

## TEST 001–050 ตามเอกสารขอบเขต

| ID | รายการ | บทบาท | สถานะ | ผลจริง / หลักฐาน / เหตุผล |
|---|---|---|---|---|
| 001 | สมัคร → Login → เพิ่มที่อยู่ | Buyer | ⚠️ BLOCKED | ต้องสร้างบัญชีใน Production; ไม่มี Staging |
| 002 | สมัครผู้ขาย → อนุมัติ → เปิดร้าน | Seller | ➖ N/A | ไม่มีระบบผู้ขาย |
| 003 | ผู้ขายเพิ่มสินค้า → อนุมัติ | Seller | ➖ N/A | ไม่มีระบบผู้ขาย |
| 004 | ค้นหา → เลือก Variant → ใส่ตะกร้า | Guest | ✅ PASS | ค้น “ปากกา” 45 รายการ, “pen” 8 รายการ; ใส่ตะกร้าได้ คงอยู่หลังรีโหลด · `screenshots/03`, `02`, `04` |
| 005 | ซื้อทันที → Checkout → ชำระ Sandbox | Buyer | ⚠️ BLOCKED | UI ต้องล็อกอิน; ไม่มี Gateway/Sandbox ในระบบ · ตรรกะ checkout+สลิป ผ่านที่ DB (IT: “order placement and idempotent retry”, “payment approval, packing and required tracking”) |
| 006 | ซื้อจาก 3 ร้านในคำสั่งซื้อเดียว | Buyer | ➖ N/A | ร้านเดียว |
| 007 | แยก Order รายร้าน | System | ➖ N/A | ร้านเดียว |
| 008 | คูปองร้าน + คูปองแพลตฟอร์ม | Buyer | ➖ N/A | มีคูปองประเภทเดียว ใช้ได้ทีละ 1 |
| 009 | คูปองส่งฟรี | Buyer | ➖ N/A | ไม่มีคูปองประเภทส่งฟรี (มี “ส่งฟรีเมื่อซื้อครบ” — IT: “free-shipping threshold…” ผ่าน) |
| 010 | Flash Sale | Buyer | ➖ N/A | ไม่มี Flash Sale engine |
| 011 | 2 คนซื้อชิ้นสุดท้าย | Buyer | ✅ PASS (DB) | แบบเรียงลำดับ: คนที่ 2 ถูกปฏิเสธ, สต็อกไม่ติดลบ (IT: “last unit sells once…”) · concurrency จริง ⚠️ ยังไม่ได้ทดสอบ |
| 012 | กดสั่งซ้ำ | Buyer | ✅ PASS (DB) | ได้คำสั่งซื้อเดิม ไม่ตัดสต็อกซ้ำ (IT: “order placement and idempotent retry”) |
| 013 | ชำระล้มเหลว | Buyer/Admin | ✅ PASS (DB) | สลิปถูกปฏิเสธ → payment_status = rejected → ส่งใหม่ได้ (IT: “exact slip review after resubmission”) |
| 014 | Webhook ซ้ำ | System | ➖ N/A | ไม่มี Payment Gateway/Webhook |
| 015 | ไม่ชำระ → หมดเวลา → คืนสต็อก | System | ✅ PASS (DB) | IT: “expiry releases unpaid stock exactly once”, “expiry cannot be invoked by customers” |
| 016 | รับออเดอร์ → แพ็ก → จัดส่ง | Admin | ✅ PASS (DB) | IT: “payment approval, packing and required tracking” (ดำเนินการโดยพนักงานร้าน) |
| 017 | ลูกค้าดูเลข Tracking | Buyer | ✅ PASS (DB) | บังคับกรอกเลขพัสดุก่อนเปลี่ยนเป็นจัดส่ง; หน้าจอลูกค้ายังไม่ได้ทดสอบ |
| 018 | ยืนยันรับสินค้า | Buyer | 🔧 FIXED & VERIFIED (DB) | เดิมไม่มีฟังก์ชัน → เพิ่ม `confirm_store_order_received` (IT: “only the owner confirms receipt…”) |
| 019 | Commission | System | ➖ N/A | ไม่มีในระบบ |
| 020 | Settlement | System | ➖ N/A | ไม่มีในระบบ |
| 021 | ผู้ขายถอนเงิน | Seller | ➖ N/A | ไม่มีในระบบ |
| 022 | อนุมัติถอนเงิน | Finance | ➖ N/A | ไม่มีในระบบ |
| 023 | ปฏิเสธถอนเงิน | Finance | ➖ N/A | ไม่มีในระบบ |
| 024 | ยกเลิกก่อนชำระ | Buyer | ✅ PASS (DB) | IT: “cancellation restores stock once”, “submitted slip locks cancellation…” |
| 025 | ยกเลิกหลังชำระ | Admin | 🔧 FIXED & VERIFIED (DB) | ลูกค้ายกเลิกเองไม่ได้ (ตามออกแบบ) → ร้านคืนเงิน: คำสั่งซื้อถูกยกเลิก คืนสต็อก กันจัดส่งต่อ (IT: “refund after payment and before shipment…”) |
| 026 | คืนบางรายการ หลายร้าน | Buyer | ➖ N/A | ร้านเดียว และไม่มีคืนรายชิ้น |
| 027 | คืนเงินบางส่วน | Admin | ➖ N/A | ไม่มีในระบบ (Missing — ดู Business Decisions) |
| 028 | คืนเงินเต็มจำนวน | Admin | 🔧 FIXED & VERIFIED (DB) | คืนเงินได้ครั้งเดียว, payment_status = refunded, รายงานกระทบยอดตรง (IT: “return state machine, single refund…”) · ส่วน Commission N/A |
| 029 | ข้อพิพาท | Buyer/Admin | ➖ N/A | ไม่มีศูนย์ข้อพิพาท (มีคำขอคืนสินค้าและ support ticket) |
| 030 | รีวิว → คะแนนอัปเดต | Buyer | 🔧 FIXED & VERIFIED (DB) | เดิมรีวิวซ้ำได้และคะแนนไม่เคยอัปเดต → แก้แล้ว (IT: “reviews need a completed purchase…”) · คะแนนร้านค้า N/A |
| 031 | แชท | Buyer/Seller | ➖ N/A | ไม่มีในระบบ |
| 032 | AI ค้นหา | Buyer | ➖ N/A | ไม่มีในระบบ |
| 033 | AI ล่ม ระบบยังขายได้ | System | ➖ N/A | ไม่มี AI จึงไม่มีการพึ่งพา |
| 034 | Admin แก้ Banner | Admin | ⬜ NOT TESTED | ต้องล็อกอินแอดมิน |
| 035 | ระงับสินค้า → สั่งไม่ได้ | Admin | ✅ PASS (DB) | สินค้าที่ไม่เผยแพร่ถูกปฏิเสธที่ checkout (IT: “draft, bank/VAT validation, shipping gates…”) |
| 036 | ระงับร้านค้า | Admin | ➖ N/A | ร้านเดียว |
| 037 | เปลี่ยนราคา → ตะกร้าอัปเดต | Admin | ✅ PASS (DB) | ยอดที่ลูกค้าเห็นไม่ตรงราคาใหม่ → ปฏิเสธและสต็อกย้อนกลับ (IT: “stale total rejects and stock rolls back”) |
| 038 | Seller A/B แยกข้อมูล | Seller | ➖ N/A | ไม่มีผู้ขาย |
| 039 | Buyer A/B แยกข้อมูล | Buyer | ✅ PASS (DB) | IT: “other customer isolation and admin authorization”, “invoice owner isolation” |
| 040 | Dashboard เทียบฐานข้อมูล | Admin | 🔧 FIXED & VERIFIED (DB) | IT: “…dashboard reconciles with orders” |
| 041 | รายงานยอดขาย/ยอดคืนเงิน | Admin | 🔧 FIXED & VERIFIED (DB) | เพิ่มยอดคืนเงิน ยอดขายรายวัน สินค้าขายดี; หน้าจอยังไม่ได้ทดสอบ |
| 042 | Export ข้อมูล | Admin | ⬜ NOT TESTED | เพิ่มปุ่ม Export CSV แล้ว (ผ่าน typecheck/build) แต่ยังไม่ได้กดจริง |
| 043 | ซื้อผ่านมือถือครบวงจร | Buyer | ⚠️ BLOCKED | ดูสินค้า/ตะกร้าที่ 320 และ 390px ผ่าน; ขั้น checkout ต้องล็อกอิน |
| 044 | Seller Center มือถือ | Seller | ➖ N/A | ไม่มีในระบบ |
| 045 | Admin มือถือ | Admin | ⚠️ BLOCKED | ต้องล็อกอินแอดมิน |
| 046 | เน็ตหลุดระหว่าง Checkout | Buyer | ⚠️ BLOCKED | กันสั่งซ้ำเมื่อ retry ผ่านที่ DB (TEST 012); พฤติกรรมหน้าจอยังไม่ได้ทดสอบ |
| 047 | Session หมดอายุ | Buyer | ✅ PASS (API) | ไม่มี/โทเคนไม่ถูกต้อง → 401 พร้อมข้อความภาษาไทย; การพาไปหน้า login ที่หน้าจอยังไม่ได้ทดสอบ |
| 048 | Notification ทุกบทบาท | All | ⬜ NOT TESTED | แจ้งเตือนในระบบสร้างโดย trigger/RPC; ไม่มีอีเมล/SMS |
| 049 | แก้สินค้าหลังมี Order | Admin | ✅ PASS (DB) | `order_items` เก็บชื่อและราคา ณ วันสั่งซื้อ; ใบกำกับ snapshot (IT: “invoice issuance is idempotent and snapshots…”) |
| 050 | ครบวงจรถึงผู้ขายได้รับเงิน | All | ➖ N/A | ไม่มีผู้ขาย/Commission/Settlement |

### สรุป TEST 001–050

| สถานะ | จำนวน |
|---|---|
| ✅ PASS (UI/API) | 2 |
| ✅ PASS (DB) | 11 |
| 🔧 FIXED & VERIFIED (DB) | 6 |
| ❌ FAIL | 0 |
| ⚠️ BLOCKED | 5 |
| ⬜ NOT TESTED | 3 |
| ➖ N/A | 23 |

- อยู่ในขอบเขตระบบจริง: 27 รายการ
- **Test Coverage** = ทดสอบแล้ว 19 / 27 = **70.4%** (หากนับเทียบ 50 รายการตามเอกสารขอบเขต = 38%)
- **Test Pass Rate** = ผ่าน 19 / ทดสอบแล้ว 19 = **100%**
- ข้อควรระวัง: 17 จาก 19 รายการผ่านที่ **ระดับฐานข้อมูล** ยังไม่ใช่ E2E ผ่านหน้าจอ

## Test Cases เพิ่มเติมตามระบบจริง

### ชุดอัตโนมัติ (PGlite) — 31 รายการ ผ่านทั้งหมด

ดูรายชื่อครบใน `evidence/integration-test.txt` (22 รายการเดิมของผู้พัฒนา + 9 รายการที่เพิ่มในงานนี้: sold counter, ข้อจำกัดคูปอง, ชิ้นสุดท้าย/สต็อกติดลบ, ยืนยันรับสินค้า, รีวิว, State Machine การคืนสินค้า, คืนเงินก่อนจัดส่ง, ปล่อยใบเสนอราคาเมื่อหมดเวลา, invariants)

### ผ่านเบราว์เซอร์ / HTTP

| ID | รายการ | สถานะ | ผลจริง |
|---|---|---|---|
| 051 | หน้าแรกโหลดสินค้าจริง | ✅ | 60 สินค้าจาก Supabase ไม่ใช่ข้อมูลสาธิต · `screenshots/01`, `05` |
| 052 | 28 เส้นทาง public/หน้า shell | ✅ | HTTP 200 ทุกเส้นทาง 110–220 ms ไม่มี console error (production build ในเครื่อง) |
| 053 | Security headers | 🔧 | มี CSP frame-ancestors, HSTS, X-Frame-Options, nosniff, Referrer-Policy; ไม่มี x-powered-by |
| 054 | robots.txt | 🔧 | กัน /api, /admin, /account, /checkout, /cart ฯลฯ |
| 055 | sitemap.xml | ✅ | 1,514 URL |
| 056 | API ไม่ล็อกอิน `/api/store/orders` | ✅ | 401 ข้อความไทย |
| 057 | API JSON ผิดรูปแบบ + โทเคนปลอม | ✅ | 401 ไม่ crash |
| 058 | `/api/store/reviews?product=abc` (ไม่ใช่ UUID) | 🔧 | `{data:[]}` ไม่เผย error ฐานข้อมูล |
| 059 | SEO หน้าสินค้า | 🔧 | title, description, canonical, OG, JSON-LD Product + Breadcrumb |
| 060 | `/admin` ไม่ล็อกอิน | ✅ | ถูกกัน + noindex |
| 061 | Responsive 320px | ✅ | 2 คอลัมน์ ไม่มี scroll แนวนอน เมนูมือถือแสดง |
| 062 | Responsive 390px | ✅ | ปุ่มซื้อไม่ถูกบัง |
| 063 | Responsive 768px | ✅ | 4 คอลัมน์ |
| 064 | Responsive 1440px | ✅ | 5 คอลัมน์ |
| 065 | รูปแบนเนอร์/หมวดหมู่หลังปรับ | 🔧 | รวม ~25 KB (เดิม ~2 MB ต่อรูป) |
| 066 | สินค้ามีตัวเลือกเดียว | 🔧 | เลือกให้อัตโนมัติ |
| 067 | URL ไม่มีอยู่จริง | ❌ (คงค้าง) | แสดงหน้าไม่พบ + noindex แต่ HTTP 200 — ดู Known Issues K03 |
| 068 | Responsive 360/375/414/430/1024/1280/1920 | ⬜ | ยังไม่ได้ทดสอบแยกขนาด |
| 069 | Lighthouse | ⬜ | ยังไม่ได้รัน |

## Automated Quality Checks

| รายการ | ผล | หลักฐาน |
|---|---|---|
| TypeScript `tsc --noEmit` | ผ่าน | `evidence/typecheck.txt` |
| ESLint | 0 error, 14 warning | `evidence/lint.txt` |
| Integration test | 31/31 ผ่าน | `evidence/integration-test.txt` |
| Production build (Next 16.5.3) | ผ่าน | `evidence/build.txt` |
| `npm audit --omit=dev` | 0 ช่องโหว่ (เดิม 4 รวม critical) | `evidence/npm-audit.txt` |
