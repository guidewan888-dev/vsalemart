# 27 — Handover Document

วันที่: 2026-12-18

## สิ่งที่ส่งมอบ

| รายการ | ที่อยู่ | สถานะ |
|---|---|---|
| โค้ดที่แก้ไข | สาขา `delivery/final-audit` (working tree) | **ยังไม่ commit** รอเจ้าของอนุมัติ |
| Migration ใหม่ | `supabase/migrations/20261218090000_delivery_hardening.sql` | ยังไม่ apply |
| ชุดทดสอบ | `scripts/commerce-integration-test.mjs` (31 รายการ) | ผ่าน |
| เอกสาร 28 ฉบับ + MASTER_PROGRESS | `docs/delivery/` | ครบ |
| หลักฐาน | `docs/delivery/evidence/`, `docs/delivery/screenshots/` | 5 ไฟล์ผลตรวจ, 5 ภาพ |
| จุดย้อนกลับ | git tag `pre-final-delivery-audit-20261218` | มีแล้ว |

## ไฟล์ที่เปลี่ยน

**แก้ไข (13):** `app/[...path]/page.tsx`, `app/api/store/[...path]/route.ts`, `app/robots.ts`, `components/store/admin.tsx`, `components/store/catalog.tsx`, `components/store/pages.tsx`, `components/store/transactions.tsx`, `components/store/ui.tsx`, `lib/store/resources.ts`, `next.config.ts`, `package.json`, `package-lock.json`, `scripts/commerce-integration-test.mjs`

**สร้างใหม่ (2 + เอกสาร):** `app/products/[slug]/page.tsx`, `supabase/migrations/20261218090000_delivery_hardening.sql`, `docs/delivery/**`

**นอก repo:** `D:\vsalemart\.claude\launch.json` (ตั้งค่าเปิด preview ในเครื่อง ลบได้)

**ไม่ได้แตะ (งานค้างของผู้พัฒนาเดิม):** `scripts/build-shopee-catalog.py`, `scripts/shopee-catalog-merge.sql`, `supabase/migrations/20261209084244_refresh_shopee_catalog_20261209.sql`

## สิ่งที่ไม่ได้ทำ และเหตุผล

| รายการ | เหตุผล |
|---|---|
| Commit / push / deploy | `main` deploy Production อัตโนมัติ — ต้องได้รับอนุญาต |
| Apply migration บน Production | ต้องได้รับอนุญาตและมี backup |
| ทดสอบแบบล็อกอินผ่านเบราว์เซอร์ | ไม่มี Test Database; จะต้องสร้างบัญชี/คำสั่งซื้อจริงใน Production |
| ตรวจสถานะฐานข้อมูล Production | เครื่องมือไม่มีสิทธิ์ |
| Lighthouse | ยังไม่ได้รัน |
| ฟีเจอร์ Marketplace ทั้งหมด | ไม่มีในระบบเดิม เป็นงานพัฒนาใหม่ที่ต้องมีข้อกำหนดทางธุรกิจ |

## ขั้นตอนถัดไปตามลำดับ

1. เจ้าของอ่าน `28_FINAL_ACCEPTANCE_REPORT.md` และ `26_BUSINESS_DECISIONS.md`
2. อนุมัติ commit → Pull Request
3. สร้าง Staging → apply migration → ทดสอบ E2E ตาม `24_PRODUCTION_CHECKLIST.md`
4. สำรอง Production → apply migration → merge → ตรวจหลัง deploy (`21_DEPLOYMENT_GUIDE.md`)
5. ตั้งค่าร้านให้ครบ → เปิดรับคำสั่งซื้อ
6. วางแผนงานค้างใน `25_KNOWN_ISSUES.md` และตัดสินใจเรื่อง Marketplace

## แผนที่เอกสาร

| ต้องการรู้ | อ่าน |
|---|---|
| ระบบคืออะไร / โครงสร้าง | 01, 02 |
| มี/ไม่มีฟีเจอร์อะไร | 03 |
| ทดสอบอะไร ผลเป็นอย่างไร | 04 |
| แก้อะไรไป / เหลืออะไร | 05, 25 |
| วิธีใช้งาน | 06 (ผู้ซื้อ), 08 (พนักงาน), 09 (เจ้าของระบบ) |
| ขั้นตอนธุรกิจ | 10, 11, 12, 15, 16 |
| ส่วนที่ไม่มีในระบบ | 07, 13, 14, 17 |
| เทคนิค | 18, 19, 20, 21, 22, 23 |
| ก่อนเปิดขาย | 24 |
| เรื่องที่ต้องตัดสินใจ | 26 |
| ผลตรวจรับ | 28 |
