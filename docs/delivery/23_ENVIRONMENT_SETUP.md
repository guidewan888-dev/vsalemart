# 23 — Environment Setup

## สิ่งที่ต้องมี

Node.js 20+ และ npm · บัญชี Supabase · (ทางเลือก) Supabase CLI

## Environment variables

ดูตัวอย่างใน `.env.example` — **ห้ามใส่ค่าจริงในเอกสารหรือ commit เข้า git**

| ตัวแปร | ใช้ที่ | หมายเหตุ |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | client + server | URL โปรเจกต์ |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | client + server | publishable key (เปิดเผยได้ ถูกจำกัดด้วย RLS) |
| `NEXT_PUBLIC_SITE_URL` | server | โดเมนจริง ใช้ใน canonical, sitemap, robots |
| `SUPABASE_SERVICE_ROLE_KEY` | server เท่านั้น | ใช้เฉพาะ cron หมดอายุคำสั่งซื้อ **ห้ามขึ้นต้นด้วย `NEXT_PUBLIC_`** |
| `CRON_SECRET` | server เท่านั้น | ป้องกัน `/api/cron/expire-orders` |

## ⚠️ ข้อควรระวังที่พบ

1. `.env.local` ถูก ignore โดย `.gitignore` และไม่เคยอยู่ในประวัติ git (ตรวจแล้ว) · ไฟล์ในเครื่องมีเฉพาะตัวแปร `NEXT_PUBLIC_*` 3 ตัว ไม่มี service-role key — งานนี้ไม่ได้เปิดเผยหรือคัดลอกค่าในไฟล์
2. `.env.local` ปัจจุบันชี้ไปที่ **ฐานข้อมูล Production** การรัน `npm run dev` แล้วสมัครสมาชิก/สั่งซื้อคือการเขียนข้อมูลจริง ควรสร้างโปรเจกต์ Supabase สำหรับพัฒนา/Staging แยก

## รันในเครื่อง

```powershell
npm install
npm run dev
```
เปิด http://localhost:3000

## ตรวจคุณภาพ

```powershell
npx tsc --noEmit
npm run lint
npm run build
```

## ชุดทดสอบ integration (ไม่แตะฐานข้อมูลจริง)

ใช้ PGlite (Postgres ในหน่วยความจำ) รัน migration ทั้งหมดแล้วทดสอบตรรกะธุรกิจ

```powershell
$env:PGLITE_MODULE='file:///D:/vsalemart/.tmp-pglite/node_modules/@electric-sql/pglite/dist/index.js'
node scripts/commerce-integration-test.mjs
```
บนเครื่องอื่น: ติดตั้ง `@electric-sql/pglite` แล้วชี้ `PGLITE_MODULE` ไปยัง `dist/index.js` (บน Windows ต้องเป็น URL แบบ `file:///`)

## Next.js รุ่นนี้

อ่าน `AGENTS.md`: Next.js 16 มีการเปลี่ยนแปลงจากรุ่นก่อน (เช่น `params` เป็น Promise) ให้อ่านเอกสารใน `node_modules/next/dist/docs/` ก่อนแก้โค้ด
