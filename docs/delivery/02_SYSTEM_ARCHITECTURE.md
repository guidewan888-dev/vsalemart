# 02 — สถาปัตยกรรมระบบ

## Tech Stack ที่ใช้จริง

| ชั้น | เทคโนโลยี |
|---|---|
| Frontend / Server | Next.js 16.5.3 (App Router), React 19, TypeScript, Tailwind CSS 4 |
| Backend logic | PostgreSQL functions (SECURITY DEFINER RPC) บน Supabase |
| Database / Auth / Storage | Supabase (Postgres + Row Level Security + Auth + Storage) |
| Hosting | Vercel (deploy Production อัตโนมัติจากสาขา `main`) |
| งานตามเวลา | pg_cron ทุก 10 นาที หรือ `/api/cron/expire-orders` (ป้องกันด้วย `CRON_SECRET`) |

## แผนภาพ

```
เบราว์เซอร์
  │  (Supabase Auth: อีเมล+รหัสผ่าน → access token)
  ▼
Next.js บน Vercel
  ├─ หน้าเว็บ: app/page.tsx, app/[...path]/page.tsx, app/products/[slug]/page.tsx
  ├─ API เดียว: app/api/store/[...path]/route.ts   ← ใช้ publishable key + Bearer token ของผู้ใช้
  ├─ app/api/products, app/api/newsletter, app/api/cron/expire-orders
  ▼
Supabase Postgres
  ├─ RLS ทุกตาราง (ลูกค้าเห็นเฉพาะของตนเอง, พนักงานผ่าน is_store_admin())
  ├─ RPC: store_checkout, cancel_store_order, submit_store_slip, confirm_store_order_received,
  │       store_admin_action, issue_store_invoice, expire_store_orders, store_dashboard ...
  └─ Storage: bucket ส่วนตัว payment-slips
```

## หลักการออกแบบที่สำคัญ

- **ยอดเงินคำนวณที่ฐานข้อมูลเท่านั้น** — ฝั่งเว็บส่งรายการและ “ยอดที่ลูกค้าเห็น” ไป หากไม่ตรงกับที่เซิร์ฟเวอร์คำนวณ คำสั่งซื้อจะถูกปฏิเสธ
- **กันสั่งซ้ำ** ด้วย idempotency key + advisory lock
- **กันขายเกินสต็อก** ด้วย `select … for update` และ check constraint `stock >= 0`
- **API ไม่ถือ service-role key** — ทุกคำขอใช้สิทธิ์ของผู้ใช้เอง RLS บังคับใช้เสมอ (service-role ใช้เฉพาะ cron หมดเวลาคำสั่งซื้อ)
- เงินเก็บเป็น `numeric(12,2)`

## โครงสร้างโฟลเดอร์

| ที่อยู่ | หน้าที่ |
|---|---|
| `app/` | หน้าเว็บและ API |
| `components/store/` | UI จริงที่ใช้งาน (catalog, transactions, pages, admin, forms, ui, provider) |
| `lib/store/` | routes (55 เส้นทาง), client, resources (ตารางที่แอดมินแก้ได้), catalog-server |
| `supabase/migrations/` | Schema และ RPC ทั้งหมด |
| `scripts/` | ชุดทดสอบ integration, สคริปต์นำเข้าแค็ตตาล็อก |
| `components/home`, `components/layout`, `components/commerce` | โค้ดรุ่นเก่า ไม่ถูกใช้งาน (ดู Known Issues) |
