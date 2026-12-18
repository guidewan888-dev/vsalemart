# MASTER PROGRESS — Vsalemart Final Delivery

> **UPDATE 2026-12-18:** ผล BLOCKED / NOT TESTED in this file is superseded by `INDEPENDENT_ACCEPTANCE_REPORT.md` (re-tested on a local Supabase stack through the real API and browser; new findings F1-F5).

อัปเดตล่าสุด: 2026-12-18 · สาขา `delivery/final-audit` · จุดย้อนกลับ: tag `pre-final-delivery-audit-20261218` (commit b630b53 บน `main`)

> ไฟล์นี้ใช้สำหรับทำงานต่อหาก Session ถูกตัด อ่านไฟล์นี้ก่อนเสมอ

## ข้อเท็จจริงสำคัญที่ต้องรู้ก่อน

1. โค้ดจริงเป็น **ร้านค้าออนไลน์ร้านเดียว (Single-Store)** ชื่อ V SALE / VSaleMart ขายเครื่องเขียนและอุปกรณ์สำนักงาน **ไม่ใช่ Multi-Vendor Marketplace** ไม่มีระบบผู้ขาย, ค่าคอมมิชชัน, Wallet, ถอนเงิน, Settlement, แชท, AI, Payment Gateway, Logistics API
2. ฐานข้อมูลใน `.env.local` คือ Supabase **Production** — ไม่มี Test Database แยก จึงทดสอบแบบเขียนข้อมูลด้วย PGlite (Postgres จำลองในเครื่อง) เท่านั้น และอ่านอย่างเดียวจาก Production
3. ยังไม่มีการ commit / push / deploy / apply migration ใด ๆ ทั้งสิ้น

## สถานะตามเฟส

| เฟส | งาน | สถานะ |
|---|---|---|
| 1 | Audit โครงสร้าง, Tech Stack, Git, เอกสารเดิม | เสร็จ |
| 2–3 | หน้าร้าน / บัญชีลูกค้า | ตรวจหน้า public เสร็จ · ส่วนที่ต้องล็อกอิน BLOCKED |
| 4–6 | ตะกร้า / Checkout / Order State Machine | ตรวจและแก้ที่ระดับฐานข้อมูลเสร็จ · UI ที่ต้องล็อกอิน BLOCKED |
| 7 | สินค้า / สต็อก | เสร็จ (ระดับ DB) |
| 8 | การชำระเงิน | โอน+สลิป ตรวจแล้ว · Gateway ไม่มีในระบบ |
| 9–10 | Commission / Wallet / Withdrawal | ไม่มีในระบบ → Out of Scope / Business Decision |
| 11 | Seller Center | ไม่มีในระบบ |
| 12 | Admin | แก้ Dashboard/รายงาน/คืนเงิน · ยังไม่ได้ทดสอบผ่านเบราว์เซอร์ |
| 13 | Shipping | วิธีจัดส่ง+เลขพัสดุแบบกรอกเอง ตรวจแล้ว · ไม่มี API ขนส่ง |
| 14 | Promotion / Coupon | แก้ข้อจำกัดคูปองแล้ว |
| 15 | Return / Refund | แก้ State Machine + คืนเงิน + คืนสต็อกแล้ว |
| 16 | Chat / Notification | แชทไม่มี · แจ้งเตือนในระบบมีบางส่วน |
| 17 | Review | แก้แล้ว |
| 18 | AI | ไม่มีในระบบ |
| 19 | Database / Data Integrity | เพิ่ม invariant test แล้ว · สถานะ Production DB ตรวจไม่ได้ (ไม่มีสิทธิ์) |
| 20 | Security / Privacy | แก้ Next.js CVE, Headers, Error Leakage แล้ว |
| 21 | Responsive | ตรวจ 320 / 390 / 768 / 1440 |
| 22 | Performance / SEO | แก้ SEO สินค้า, robots, รูปใหญ่ · Lighthouse ยังไม่ได้รัน |
| 23 | E2E | ดู `04_QA_TEST_REPORT.md` |
| 24 | Automated Checks | typecheck / lint / integration / build ผ่าน |
| 25–27 | Bug, Readiness, เอกสาร | เสร็จ (เอกสาร 01–28) |
| 28 | Final Verification | เสร็จ |

## ไฟล์ที่แก้ไข (ยังไม่ commit)

แก้ไข 13 ไฟล์: `app/[...path]/page.tsx`, `app/api/store/[...path]/route.ts`, `app/robots.ts`, `components/store/{admin,catalog,pages,transactions,ui}.tsx`, `lib/store/resources.ts`, `next.config.ts`, `package.json`, `package-lock.json`, `scripts/commerce-integration-test.mjs`

สร้างใหม่: `app/products/[slug]/page.tsx`, `supabase/migrations/20261218090000_delivery_hardening.sql`, `docs/delivery/**`

**งานเดิมของผู้พัฒนาที่ค้างอยู่ก่อนแล้ว (ไม่ได้แตะ):** `scripts/build-shopee-catalog.py`, `scripts/shopee-catalog-merge.sql`, `supabase/migrations/20261209084244_refresh_shopee_catalog_20261209.sql`

## งานที่ยังค้าง (ต้องให้เจ้าของระบบตัดสินใจ/ดำเนินการ)

1. อนุมัติ commit และ merge สาขา `delivery/final-audit`
2. Apply migration `20261218090000_delivery_hardening.sql` บน Staging ก่อน แล้วจึง Production (**ต้อง apply ก่อน deploy โค้ด** ดู `21_DEPLOYMENT_GUIDE.md`)
3. ตั้งค่าร้านใน Production ให้ครบ (VAT, บัญชีธนาคาร, วิธีจัดส่ง) — ปัจจุบัน `checkout_enabled = false`
4. สร้าง Supabase โปรเจกต์ Staging เพื่อทดสอบ E2E แบบล็อกอิน (TEST 001, 005, 043, 045, 046)
5. รัน Lighthouse บน Staging/Production
6. ตัดสินใจเรื่องขอบเขต Multi-Vendor (ดู `26_BUSINESS_DECISIONS.md`)

## วิธีรันการตรวจสอบซ้ำ

```powershell
npx tsc --noEmit
npm run lint
$env:PGLITE_MODULE='file:///D:/vsalemart/.tmp-pglite/node_modules/@electric-sql/pglite/dist/index.js'; node scripts/commerce-integration-test.mjs
npm run build
npm audit --omit=dev
```

ผลล่าสุดเก็บที่ `docs/delivery/evidence/`
