# 25 — Known Issues (ปัญหาที่ยังเหลือ)

> **UPDATE 2026-12-18:** ผล BLOCKED / NOT TESTED in this file is superseded by `INDEPENDENT_ACCEPTANCE_REPORT.md` (re-tested on a local Supabase stack through the real API and browser; new findings F1-F5).

| ID | ระดับ | ปัญหา | ผลกระทบ | แนวทาง | ผู้รับผิดชอบ |
|---|---|---|---|---|---|
| K01 | P1 | Production ยังไม่เปิดรับคำสั่งซื้อ (`checkout_enabled=false`, ไม่มี VAT, ไม่มีวิธีจัดส่ง) | ลูกค้าสั่งซื้อไม่ได้ | ตั้งค่าร้านให้ครบในหน้า แอดมิน → ตั้งค่า | เจ้าของร้าน |
| K02 | P1 | Migration `20261218090000_delivery_hardening.sql` ยังไม่ได้ apply บน Production และโค้ดใหม่พึ่งพา migration นี้ | หาก deploy โค้ดก่อน: ปุ่มยืนยันรับสินค้า, Dashboard ใหม่, ฟิลด์คูปองใหม่ จะ error | Apply migration **ก่อน** deploy (ดูเอกสาร 21) | เจ้าของ/ผู้ดูแลระบบ |
| K03 | P2 | Soft 404 — URL ที่ไม่มีอยู่ตอบ HTTP 200 | SEO (มี noindex ช่วยแล้ว) | ปรับ catch-all ให้ตรวจเส้นทางก่อน streaming หรือเอา `app/loading.tsx` ออกจากเส้นทางนี้ | ผู้พัฒนา |
| K04 | P2 | ไม่มี Rate limiting (login, newsletter, checkout) | เสี่ยง brute force / spam | Vercel Firewall หรือ Supabase Auth rate limit + captcha | ผู้พัฒนา |
| K05 | P2 | รูปสินค้าใช้ `<img>` โหลดจาก CDN ของ Shopee โดยตรง | พึ่งพาโดเมนภายนอก, ไม่ถูกย่อขนาด | ย้ายรูปเข้า Supabase Storage + `next/image` | ผู้พัฒนา |
| K06 | P2 | ไม่มีอีเมลแจ้งลูกค้า (ยืนยันคำสั่งซื้อ, จัดส่ง, คืนเงิน) | ลูกค้าต้องเข้าเว็บดูเอง | เชื่อมผู้ให้บริการอีเมล | Business Decision |
| K07 | P2 | เพิ่ม/ลบพนักงานต้องใช้ SQL และมีบทบาทเดียว | ไม่มีการแบ่งหน้าที่ (เช่น การเงิน/คลัง) | พัฒนาหน้าจัดการพนักงาน + บทบาท | Business Decision |
| K08 | P2 | เมื่อ Supabase ล่ม/ว่าง หน้าแรกแสดงสินค้าสาธิต 12 รายการ (`lib/commerce/home.ts`) | ลูกค้าอาจเห็นสินค้าที่ไม่มีจริง | เปลี่ยนเป็นข้อความ “ระบบขัดข้องชั่วคราว” | ผู้พัฒนา (ไม่ได้แก้ในงานนี้เพราะเปลี่ยนพฤติกรรมเดิมที่ผู้พัฒนาตั้งใจ — ขอให้เจ้าของยืนยัน) |
| K09 | P3 | ESLint 14 warning (`<img>`, `location.assign`) | ไม่กระทบการทำงาน | ทยอยแก้ | ผู้พัฒนา |
| K10 | P3 | โค้ดรุ่นเก่าไม่ถูกใช้ (`components/home`, `layout`, `commerce`) | ภาระดูแล | ลบหลังยืนยัน | ผู้พัฒนา |
| K11 | P3 | ฟอร์มแก้คูปอง: ช่องวันเวลาไม่เติมค่าเดิม | ต้องกรอกใหม่เมื่อแก้ไข | แปลงรูปแบบวันที่ | ผู้พัฒนา |

## สิ่งที่ยังไม่ได้ยืนยัน (ไม่ใช่บั๊ก แต่เป็นความเสี่ยง)

- การทดสอบ E2E แบบล็อกอินผ่านหน้าจอ (ลูกค้าและแอดมิน) — ต้องมี Staging
- สถานะ migration และ Security Advisor ของฐานข้อมูล Production — เครื่องมือไม่มีสิทธิ์เข้าถึง
- การซื้อพร้อมกันจริงหลาย connection — ตรรกะใช้ row lock ถูกต้องตามหลัก แต่ยังไม่ได้ทดสอบโหลดจริง
- Lighthouse / Core Web Vitals
- การส่งอีเมลของ Supabase Auth (ยืนยันอีเมล, รีเซ็ตรหัสผ่าน) และ Redirect URL
