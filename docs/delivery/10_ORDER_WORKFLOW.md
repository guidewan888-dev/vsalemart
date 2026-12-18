# 10 — Order Workflow

## สถานะ

`orders.status`: `pending` → `paid` → `packing` → `shipped` → `completed` · `cancelled`

`orders.payment_status`: `pending` → `submitted` → `paid` / `rejected` → (`refunded`)

```
          ลูกค้าสั่งซื้อ (store_checkout: ตัดสต็อก)
                      │
                  [pending]───ลูกค้ายกเลิกก่อนแจ้งโอน──────────► [cancelled] คืนสต็อก
                      │───หมดเวลาชำระ (expire_store_orders)───► [cancelled] คืนสต็อก
           ลูกค้าแนบสลิป (payment: submitted)
                      │───ร้านปฏิเสธสลิป (payment: rejected) → ลูกค้าแนบใหม่
              ร้านอนุมัติสลิป
                      ▼
                   [paid] ──ร้านคืนเงิน──► [cancelled] + payment refunded + คืนสต็อก
                      ▼
                 [packing] ─ร้านคืนเงิน─► (เช่นเดียวกัน)
                      ▼  ต้องมีเลขพัสดุ
                 [shipped] ──คำขอคืนสินค้า → คืนเงิน (payment refunded, คืนสต็อกถ้าเลือก)
                      ▼  ลูกค้ายืนยันรับ หรือร้านปิดงาน
                [completed] ──คำขอคืนสินค้า → คืนเงิน
```

## กฎที่บังคับที่ฐานข้อมูล

| กฎ | ที่บังคับ |
|---|---|
| ยอดรวมคำนวณฝั่งเซิร์ฟเวอร์ ยอดที่ลูกค้าเห็นไม่ตรง → ปฏิเสธ | `store_checkout` |
| กดสั่งซ้ำ (idempotency key เดิม) → ได้คำสั่งซื้อเดิม | `store_checkout` |
| สต็อกไม่พอ → ปฏิเสธทั้งคำสั่งซื้อ, สต็อกติดลบไม่ได้ | row lock + check constraint |
| สินค้าที่มีตัวเลือกต้องระบุตัวเลือก | `store_checkout` |
| ลูกค้ายกเลิกได้เฉพาะก่อนแจ้งชำระ คืนสต็อกครั้งเดียว | `cancel_store_order` |
| จัดส่งต้องชำระแล้วและมีเลขพัสดุ | `store_admin_action` |
| ยืนยันรับได้เฉพาะเจ้าของ, สถานะ shipped + paid, กดซ้ำไม่มีผล | `confirm_store_order_received` (ใหม่) |
| หมดเวลาชำระ เรียกได้เฉพาะระบบ/พนักงาน | `expire_store_orders` |
| ชื่อและราคาสินค้าในคำสั่งซื้อเป็น snapshot | `order_items.product_name`, `unit_price` |
| บันทึกเวลา completed / refunded | trigger `stamp_order_times` (ใหม่) |
| ยอดขายสินค้า +เมื่อชำระ −เมื่อคืนเงิน | trigger `order_status_effects` (ใหม่) |

## สิ่งที่ไม่มี

คำสั่งซื้อย่อยรายร้าน, การจัดส่งบางส่วน, การยกเลิกรายชิ้น, ปิดงานอัตโนมัติหลัง N วัน (BD-07)
