# 18 — Database Documentation

PostgreSQL บน Supabase · Schema ทั้งหมดอยู่ใน `supabase/migrations/` · ทุกตารางเปิด Row Level Security

## Migration (เรียงตามลำดับ)

| ไฟล์ | เนื้อหา | สถานะบน Production |
|---|---|---|
| `20260907010000_*` | Schema พื้นฐาน (สินค้า หมวดหมู่ คำสั่งซื้อ รีวิว ฯลฯ) | ไม่สามารถตรวจได้* |
| `20260907020000_*` | แค็ตตาล็อกจาก Shopee | ไม่สามารถตรวจได้* |
| `20260908010000_complete_commerce` | Checkout, สลิป, คูปอง, ใบเสนอราคา, ภาษี, RPC หลัก | ไม่สามารถตรวจได้* |
| `20260908011000_*` | pg_cron หมดอายุคำสั่งซื้อ | ไม่สามารถตรวจได้* |
| `20261209091244_*`, `20261209092626_*` | ปรับปรุงของผู้พัฒนาเดิม | ไม่สามารถตรวจได้* |
| `20261209084244_refresh_shopee_catalog_20261209` | งานค้างของผู้พัฒนาเดิม (ยังไม่ commit) | ไม่ทราบ — ไม่ได้แตะ |
| `20261218090000_delivery_hardening` | **งานนี้** | **ยังไม่ได้ apply** |

\* เครื่องมือ Supabase ที่ใช้ในงานนี้ไม่มีสิทธิ์อ่านสถานะ migration ของ Production · หน้าเว็บ Production อ่านสินค้าและการตั้งค่าได้ปกติ จึงอนุมานได้เพียงว่า schema หลักมีอยู่

## ตาราง (30)

| กลุ่ม | ตาราง |
|---|---|
| สินค้า | `products`, `product_variants`, `product_images`, `categories`, `wholesale_prices`, `catalog_sync_runs` |
| ลูกค้า | `profiles`, `addresses`, `tax_profiles`, `business_accounts`, `favorites`, `cart_items`, `notifications`, `newsletter_subscribers` |
| คำสั่งซื้อ | `orders`, `order_items`, `payment_slips`, `tax_documents`, `quotes`, `return_requests`, `private.order_bank_instructions` |
| การตลาด | `coupons`, `promotions`, `reviews` |
| ร้าน/ระบบ | `store_settings`, `shipping_methods`, `staff_members`, `content_pages`, `support_tickets`, `audit_log` |

## สิ่งที่ migration `20261218090000` เพิ่ม

| วัตถุ | รายละเอียด |
|---|---|
| `coupons.usage_limit`, `per_user_limit` | จำกัดสิทธิ์รวม/ต่อบัญชี (null = ไม่จำกัด) |
| `orders.coupon_id`, `refunded_at`, `completed_at` | อ้างอิงคูปองและเวลาสำคัญ |
| index `orders_live_quote` | แทน unique เดิมบน `quote_id` (นับเฉพาะคำสั่งซื้อที่ไม่ยกเลิก) |
| `return_requests.restocked`, `resolved_at` + unique index คำขอที่เปิดอยู่ | |
| function `store_checkout` (แทนที่) | ตรรกะเดิม + ล็อกและนับสิทธิ์คูปอง |
| function `confirm_store_order_received` | ลูกค้ายืนยันรับสินค้า |
| function `store_admin_action` (แทนที่ wrapper) | State machine คืนสินค้า/คืนเงิน/คืนสต็อก |
| function `store_dashboard` (แทนที่) | สถิติเพิ่ม, รายวัน, สินค้าขายดี |
| triggers | `order_status_effects`, `stamp_order_times`, `guard_return_request`, `guard_review`, `refresh_product_rating` |

Migration นี้เป็นแบบ **เพิ่มเติม (additive)**: ไม่ลบตาราง/คอลัมน์/ข้อมูล · การเปลี่ยนที่ย้อนกลับต้องใช้ความระวังคือการแทนที่ function 3 ตัวและการ drop constraint `orders_quote_id_key` (ดูแผนย้อนกลับในเอกสาร 21)

## Data Integrity ที่บังคับ

- `stock >= 0` (check constraint) · จำนวนสั่ง > 0 · rating 1–5 · คูปอง % ≤ 100
- อ้างอิงคำสั่งซื้อ (`reference`) ไม่ซ้ำ · idempotency key ไม่ซ้ำต่อผู้ใช้
- Invariant ที่ทดสอบ: ไม่มีสต็อกติดลบ, ไม่มียอดติดลบ, ยอดคำสั่งซื้อ = ผลรวมรายการ (IT “invariants…” ผ่าน)

## ข้อควรตรวจบน Production (ยังไม่ได้ทำ — ไม่มีสิทธิ์)

Supabase → Advisors (Security / Performance), รายการ migration ที่ apply แล้ว, ข้อมูลกำพร้า, สถานะ pg_cron job
