# 09 — คู่มือผู้ดูแลระบบสูงสุด (Super Admin)

## สถานะ

ระบบ **ไม่มีบทบาท Super Admin แยก** มีบทบาท `admin` เดียว งานระดับ “Super Admin” ในระบบนี้คือ งานของเจ้าของระบบที่ทำผ่าน Supabase Dashboard และ Vercel โดยตรง ดังนี้

## 1. เพิ่ม/ถอนสิทธิ์พนักงาน

ทำใน Supabase → SQL Editor (ยังไม่มีหน้าจอ)

```sql
-- ให้ผู้ใช้ที่สมัครแล้วเป็นพนักงาน
insert into public.staff_members (user_id, role)
select id, 'admin' from auth.users where email = '<อีเมลพนักงาน>';

-- ถอนสิทธิ์
delete from public.staff_members
where user_id = (select id from auth.users where email = '<อีเมลพนักงาน>');
```

ตรวจชื่อคอลัมน์จริงของ `staff_members` ใน Table Editor ก่อนรัน · ควรเปิด MFA ให้บัญชีพนักงานทุกคน

## 2. ตั้งค่าร้าน (ต้องทำก่อนเปิดขาย)

`/admin` → ตั้งค่า: ชื่อผู้ขาย/เลขผู้เสียภาษี/ที่อยู่, จด VAT หรือไม่ + อัตรา + ราคารวมหรือแยก VAT, บัญชีธนาคารรับโอน, เวลาหมดอายุการชำระ, เปิดรับคำสั่งซื้อ · ระบบจะไม่เปิด checkout จนกว่าข้อมูลครบ (ตรวจด้วย `store_settings_issues`)

## 3. งานระบบ

| งาน | ที่ทำ |
|---|---|
| Environment variables | Vercel → Project → Settings |
| Deploy / Rollback | Vercel → Deployments (ดูเอกสาร 21) |
| Migration ฐานข้อมูล | Supabase CLI / SQL Editor (ดูเอกสาร 21) |
| สำรอง/กู้คืน | Supabase → Database → Backups (ดูเอกสาร 22) |
| ตัวตั้งเวลาหมดอายุคำสั่งซื้อ | pg_cron ใน Supabase หรือ cron เรียก `/api/cron/expire-orders` |
| Auth (อีเมลยืนยัน, Redirect URL, rate limit) | Supabase → Authentication |
| ตรวจ log การกระทำของพนักงาน | ตาราง `audit_log` |

## 4. สิ่งที่ไม่มีในระบบ

จัดการผู้ขาย, อนุมัติร้าน/สินค้าผู้ขาย, กำหนด Commission, อนุมัติถอนเงิน, Settlement, จัดการข้อพิพาท, ตั้งค่า AI — ดูเอกสาร 26
