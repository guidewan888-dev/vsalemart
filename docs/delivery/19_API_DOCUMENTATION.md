# 19 — API Documentation

แก้ไข 2026-12-18 (รอบตรวจรับอิสระ): ตรวจเทียบกับ `app/api/store/[...path]/route.ts` ทีละบรรทัดและทดสอบทุก endpoint ที่มีเครื่องหมาย ✔ ผ่าน HTTP จริงด้วย `scripts/business-simulation-test.mjs`

เอกสารเดิมของแค็ตตาล็อก: `docs/catalog-api.md`

## หลักการ

- Base: `/api/store/<path>` รองรับ GET / POST / DELETE
- ยืนยันตัวตน: header `Authorization: Bearer <Supabase access token>` · API ใช้ publishable key + โทเคนผู้ใช้ → RLS ของฐานข้อมูลบังคับสิทธิ์ทุกครั้ง
- รูปแบบข้อผิดพลาด: `{ "error": "<ข้อความภาษาไทย>" }` — ไม่ส่งข้อความดิบจากฐานข้อมูล
- รหัสสถานะ: `401` ไม่ได้ล็อกอิน · `403` ไม่มีสิทธิ์พนักงาน/ไม่อนุญาต · `404` ไม่พบ · `413` ข้อมูลใหญ่เกิน 100 KB · `400` ข้อผิดพลาดอื่นทั้งหมด (รวมกฎธุรกิจ)
- รายการแบบหลายแถวแบ่งหน้า 30 แถว (`?page=`)

## Public (ไม่ต้องล็อกอิน)

| Method | Path | ใช้ทำอะไร |
|---|---|---|
| GET | `/api/products`, `/api/products/[id]` | แค็ตตาล็อกสินค้า |
| GET | `/api/store/config` ✔ | เปิดรับคำสั่งซื้อหรือไม่, VAT, วิธีจัดส่ง (ไม่มีเลขบัญชีธนาคาร) |
| GET | `/api/store/content` | เนื้อหาหน้านโยบาย/ช่วยเหลือ |
| GET | `/api/store/reviews?product=<uuid>` ✔ | รีวิวที่เผยแพร่แล้ว (สูงสุด 50) |
| POST | `/api/newsletter` | สมัครรับข่าวสาร |

## ลูกค้า (ต้องล็อกอิน)

| Method | Path | ใช้ทำอะไร |
|---|---|---|
| GET | `/api/store/me` | ผู้ใช้ โปรไฟล์ บัญชีองค์กร และธงพนักงาน |
| POST | `/api/store/profile` | แก้ชื่อและเบอร์โทร |
| GET/POST/DELETE | `/api/store/addresses[/id]` ✔, `/api/store/tax[/id]` | ที่อยู่และข้อมูลภาษี (รหัสไปรษณีย์ 5 หลัก, เลขผู้เสียภาษี 13 หลัก, สาขา 5 หลัก) |
| GET/POST | `/api/store/business`, `/api/store/support` | สมัครบัญชีองค์กร, ข้อความถึงร้าน (ส่งแล้วแก้ไม่ได้) |
| GET | `/api/store/notifications` ✔ | แจ้งเตือนของตนเอง |
| GET/POST | `/api/store/basket` | อ่าน/บันทึกตะกร้าและรายการโปรด |
| POST | `/api/store/preview` ✔ | คำนวณยอด (ไม่ตัดสต็อก) |
| POST | `/api/store/checkout` ✔ | สั่งซื้อ `{lines:[{product_id, variant_id, quantity}], address_id, shipping_id, tax_id?, coupon?, key, quote_id?, note?, expected_total}` |
| GET | `/api/store/orders[/id]` ✔ | คำสั่งซื้อของตนเองพร้อมรายการสินค้า |
| GET | `/api/store/order-payment/<orderId>` ✔ | บัญชีรับโอนของคำสั่งซื้อ (404 ถ้าไม่ใช่เจ้าของ) |
| POST | `/api/store/submit-slip` ✔ | แจ้งสลิป `{order_id, path, amount, transferred_at}` — ไฟล์อัปโหลดตรงเข้า Supabase Storage bucket `payment-slips` ด้วยสิทธิ์ผู้ใช้ |
| GET | `/api/store/slip/<slipId>` ✔ | ลิงก์ดูสลิปแบบ signed URL อายุ 120 วินาที |
| POST | `/api/store/cancel` ✔ | ยกเลิกก่อนแจ้งชำระ `{id}` |
| POST | `/api/store/confirm-received` ✔ | ยืนยันรับสินค้า `{id}` |
| GET | `/api/store/invoice/<orderId>` ✔ | ใบกำกับภาษีของตนเอง |
| GET/POST | `/api/store/quotes` | ใบเสนอราคา |
| GET/POST | `/api/store/returns` ✔ | คำขอคืนสินค้า `{order_id, reason, resolution: refund\|replacement}` |
| POST | `/api/store/review` ✔ | ส่งรีวิว `{product_id, rating 1–5, excerpt}` |

## พนักงาน (ต้องอยู่ใน `staff_members` มิฉะนั้น 403)

| Method | Path | ใช้ทำอะไร |
|---|---|---|
| GET | `/api/store/admin/dashboard` ✔ | สถิติ รายวัน สินค้าขายดี |
| GET/POST | `/api/store/admin/settings` ✔ | ตั้งค่าร้าน |
| POST | `/api/store/admin/action` ✔ | `{action, id, payload}` — `payment` (อนุมัติ/ปฏิเสธสลิป), `order` (packing/shipped/completed), `return` (ต้องมี `note`), `business`, `quote`, `inventory`, `support` |
| POST | `/api/store/admin/issue-invoice` | ออกใบกำกับภาษี |
| GET / POST | `/api/store/admin/staff-list` ✔, `/api/store/admin/staff-change` ✔ | รายชื่อพนักงาน · ให้/ถอนสิทธิ์ `{change: add\|remove, email}` (ถอนสิทธิ์ตัวเองไม่ได้) |
| POST | `/api/store/admin/promotion-starter` | ติดธงโปรโมชันให้สินค้าขายดี 10 รายการ |
| GET/POST | `/api/store/admin/<resource>[/id]` | `products` ✔, `variants` ✔, `wholesale`, `categories`, `shipping` ✔, `promotions` ✔ (= ตารางคูปอง), `content`, `reviews` ✔ (แก้ได้), `orders` ✔, `payments`, `shipments`, `customers`, `quotes`, `returns`, `support`, `staff`, `audit` (อ่านอย่างเดียว) |

การตรวจสิทธิ์พนักงานทำทั้งที่ API (403) และที่ฐานข้อมูล (`is_store_admin()` ใน RLS และ RPC)

## ระบบ

| Method | Path | การป้องกัน |
|---|---|---|
| GET | `/api/cron/expire-orders` ✔ | ต้องมี `Authorization: Bearer <CRON_SECRET>` (401 ถ้าไม่มี) · ใช้ service-role ฝั่งเซิร์ฟเวอร์เท่านั้น |

## ไม่มี

Webhook ชำระเงิน, API ผู้ขาย/ร้านค้า/ค่าคอมมิชชัน/กระเป๋าเงิน/ถอนเงิน (ทดสอบแล้วตอบ 404), API ขนส่ง, API สาธารณะสำหรับบุคคลที่สาม, API versioning, rate limiting
