# 24 — Production Checklist

> **UPDATE 2026-12-18:** ผล BLOCKED / NOT TESTED in this file is superseded by `INDEPENDENT_ACCEPTANCE_REPORT.md` (re-tested on a local Supabase stack through the real API and browser; new findings F1-F5).

☑ = ยืนยันแล้วในงานนี้ · ☐ = ต้องดำเนินการ/ยืนยันโดยผู้รับผิดชอบ

## โค้ดและคุณภาพ

- ☑ TypeScript ผ่าน · ESLint 0 error · Production build ผ่าน (Next 16.5.3)
- ☑ Integration test 31/31 ผ่าน
- ☑ `npm audit --omit=dev` 0 ช่องโหว่
- ☑ ไม่มี secret ในโค้ดหรือเอกสารส่งมอบ
- ☐ Commit + Pull Request + ตรวจ Vercel Preview — *เจ้าของอนุมัติ*
- ☐ ตัดสินใจเรื่องงานค้าง 3 ไฟล์ของผู้พัฒนาเดิม — *ผู้พัฒนาเดิม/เจ้าของ*

## ฐานข้อมูล

- ☐ ตรวจรายการ migration ที่ apply แล้วบน Production — *ผู้ดูแลระบบ*
- ☐ สำรองข้อมูลก่อน apply — *ผู้ดูแลระบบ*
- ☐ Apply `20261218090000_delivery_hardening.sql` (Staging → Production) **ก่อน deploy โค้ด**
- ☐ ตรวจ Supabase Security/Performance Advisor
- ☐ ยืนยัน pg_cron job หมดอายุคำสั่งซื้อทำงาน

## การตั้งค่าร้าน (ปัจจุบันยังไม่ครบ — เว็บยังไม่เปิดรับคำสั่งซื้อ)

- ☐ ข้อมูลผู้ขาย เลขผู้เสียภาษี ที่อยู่ — *เจ้าของร้าน*
- ☐ VAT: จด/ไม่จด อัตรา รวม/แยก — *เจ้าของร้าน + ผู้ทำบัญชี*
- ☐ บัญชีธนาคารรับโอน
- ☐ วิธีจัดส่งและค่าส่ง
- ☐ บัญชีพนักงานอย่างน้อย 1 บัญชี + MFA
- ☐ ตรวจราคา/สต็อกสินค้าที่นำเข้าจาก Shopee ว่าตรงกับของจริง
- ☐ เนื้อหานโยบาย (จัดส่ง คืนสินค้า ความเป็นส่วนตัว เงื่อนไข) ผ่านการตรวจ
- ☐ เปิด `checkout_enabled`

## Environment / Auth

- ☐ ตัวแปรบน Vercel ครบ (เอกสาร 23); `SUPABASE_SERVICE_ROLE_KEY` และ `CRON_SECRET` เป็น server-only
- ☐ Supabase Auth: Site URL, Redirect URLs, SMTP สำหรับอีเมลยืนยัน/รีเซ็ตรหัสผ่าน, rate limit
- ☐ โดเมน + HTTPS (HSTS ถูกส่งจากแอปแล้ว)

## การทดสอบที่ยังต้องทำบน Staging

- ☐ E2E ลูกค้า: สมัคร → ที่อยู่ → สั่งซื้อ → แนบสลิป → ติดตาม → ยืนยันรับ → รีวิว → ขอคืน
- ☐ E2E แอดมิน: ตรวจสลิป → แพ็ก → จัดส่ง → คืนเงิน → Dashboard/รายงาน → Export CSV → แก้แบนเนอร์
- ☐ มือถือครบวงจร (ลูกค้าและแอดมิน)
- ☐ ซื้อพร้อมกันหลายคน (สต็อกชิ้นสุดท้าย)
- ☐ อีเมลรีเซ็ตรหัสผ่าน
- ☐ Lighthouse (Performance / Accessibility / Best Practices / SEO)

## ปฏิบัติการ

- ☐ Backup + ซ้อมกู้คืน (เอกสาร 22)
- ☐ Monitoring/แจ้งเตือนข้อผิดพลาด (Vercel logs, Supabase logs)
- ☐ ขั้นตอนตรวจสลิปเทียบ statement ธนาคารประจำวัน
- ☐ ผู้รับผิดชอบตอบลูกค้าและคำขอคืนสินค้า
