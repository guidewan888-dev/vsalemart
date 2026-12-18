# 21 — Deployment Guide

เอกสารเดิม: `docs/deployment-runbook.md` · **ในงานนี้ยังไม่มีการ commit, push, deploy หรือ apply migration ใด ๆ**

## ข้อควรรู้

- Vercel deploy Production อัตโนมัติเมื่อมี push เข้า `main`
- โค้ดชุดนี้ **พึ่งพา** migration `20261218090000_delivery_hardening.sql` → ต้อง apply ฐานข้อมูล **ก่อน** deploy โค้ด (migration เข้ากันได้กับโค้ดเก่า: เพิ่มคอลัมน์/ฟังก์ชัน ไม่ลบของเดิม)
- งานค้างของผู้พัฒนาเดิม 3 ไฟล์ (สคริปต์และ migration แค็ตตาล็อก Shopee) ยังไม่ได้ commit — ตัดสินใจแยกต่างหาก อย่ารวมโดยไม่ตั้งใจ

## ขั้นตอนที่แนะนำ

### 0. เตรียม Staging (แนะนำอย่างยิ่ง)
สร้าง Supabase โปรเจกต์แยก → apply migration ทั้งหมด → ตั้ง Vercel Preview ให้ชี้ไป Staging → ทดสอบ E2E แบบล็อกอิน (TEST 001, 005, 034, 042, 043, 045, 046, 048)

### 1. สำรองฐานข้อมูล Production
Supabase → Database → Backups: ยืนยันว่ามี backup ล่าสุด หรือ `pg_dump` ด้วยตนเอง (ดูเอกสาร 22)

### 2. Apply migration
```powershell
supabase link --project-ref <project-ref>
supabase migration list
supabase db push
```
ตรวจผลจาก `migration list` ก่อนว่าจะมีเฉพาะ migration ที่ตั้งใจถูก apply (ระวัง `20261209084244_refresh_shopee_catalog_20261209` ของผู้พัฒนาเดิม — ถ้ายังไม่พร้อมให้ย้ายไฟล์ออกชั่วคราวหรือ apply ไฟล์เดียวผ่าน SQL Editor)

### 3. ตรวจหลัง apply
```sql
select proname from pg_proc where proname in ('confirm_store_order_received','store_dashboard','store_checkout');
select column_name from information_schema.columns where table_name='coupons' and column_name in ('usage_limit','per_user_limit');
```

### 4. Deploy โค้ด
commit บนสาขา `delivery/final-audit` → เปิด Pull Request → ตรวจ Vercel Preview → merge เข้า `main`

### 5. ตรวจหลัง deploy
หน้าแรก, หน้าสินค้า (ดู title และ JSON-LD), `/robots.txt`, `/sitemap.xml`, response headers, ล็อกอินแอดมิน → Dashboard/รายงานเปิดได้, สั่งซื้อทดสอบ 1 รายการด้วยบัญชีพนักงานแล้วยกเลิก

## Rollback

| ส่วน | วิธี |
|---|---|
| โค้ด | Vercel → Deployments → เลือก deployment ก่อนหน้า → Promote / Instant Rollback · หรือ `git revert` · จุดอ้างอิง: tag `pre-final-delivery-audit-20261218` |
| ฐานข้อมูล | migration เป็นแบบเพิ่มเติม โค้ดเก่าทำงานกับ schema ใหม่ได้ จึง **ปกติไม่ต้องย้อนฐานข้อมูล** เมื่อ rollback โค้ด |
| ย้อนฐานข้อมูลจริง ๆ | รัน `create or replace function` ของ `store_checkout`, `store_admin_action`, `store_dashboard` จาก migration `20260908010000` และไฟล์ `202612090*` อีกครั้ง; drop trigger 5 ตัวและ function `confirm_store_order_received`; คอลัมน์ใหม่ปล่อยไว้ได้ · การคืน unique `orders_quote_id_key` ทำได้เฉพาะเมื่อไม่มี quote ที่มีหลายคำสั่งซื้อ · กรณีร้ายแรง: กู้จาก backup |

## การตั้งค่าที่ต้องทำครั้งแรก

1. Environment variables บน Vercel (เอกสาร 23)
2. Supabase Auth → URL Configuration: Site URL และ Redirect URLs ของโดเมนจริง (สำหรับลิงก์รีเซ็ตรหัสผ่าน)
3. เพิ่มพนักงานคนแรก (เอกสาร 09)
4. ตั้งค่าร้าน VAT บัญชีธนาคาร วิธีจัดส่ง แล้วเปิดรับคำสั่งซื้อ
5. ยืนยันตัวตั้งเวลา: pg_cron job หมดอายุคำสั่งซื้อ หรือ cron ภายนอกเรียก `/api/cron/expire-orders` พร้อม `CRON_SECRET`
