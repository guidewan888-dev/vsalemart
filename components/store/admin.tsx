"use client";
import Link from "next/link";
import { useState } from "react";
import {
  useData,
  DataForm,
  Fields,
  ResourceView,
  formatValue,
  type Row,
} from "./forms";
import { api } from "@/lib/store/client";
import { money } from "@/lib/store/routes";
import { AsyncButton, Badge, Empty } from "./ui";
import { columnLabels, type Field } from "@/lib/store/resources";
export function AdminDashboard({ reports = false }: { reports?: boolean }) {
  const { data, error, busy } = useData("admin/dashboard");
  if (busy) return <div className="skeleton" />;
  if (error) return <div className="alert error">{error}</div>;
  const stats = data?.stats ?? {};
  return (
    <div className="stack">
      <div className="grid4">
        {[
          ["สินค้าที่เปิดขาย", stats.products ?? 0],
          ["รอตรวจสลิป", stats.slips ?? 0],
          ["รอจัดส่ง", stats.toShip ?? 0],
          ["ยอดรับชำระ", money(stats.paidTotal ?? 0)],
        ].map(([t, v]) => (
          <div className="panel stat" key={t}>
            <span className="small muted">{t}</span>
            <strong>{v}</strong>
            <span className="small muted">
              {t === "ยอดรับชำระ"
                ? "รวมออเดอร์ที่ยืนยันชำระแล้ว"
                : "ข้อมูลจากระบบร้าน"}
            </span>
          </div>
        ))}
      </div>
      {!reports && (
        <div className="grid3">
          {[
            [
              "/admin/payments",
              "ตรวจการชำระเงิน",
              "ตรวจสลิปเทียบกับยอดเงินจริง",
            ],
            ["/admin/orders", "จัดการคำสั่งซื้อ", "เตรียมสินค้าและอัปเดตสถานะ"],
            ["/admin/inventory", "ปรับสต็อก", "บันทึกยอดขายจาก Shopee"],
            [
              "/admin/business",
              "อนุมัติองค์กร",
              "ตรวจข้อมูลเพื่อเปิดสิทธิ์ราคาส่ง",
            ],
            ["/admin/quotes", "ออกใบเสนอราคา", "กำหนดราคาและอายุใบเสนอราคา"],
            [
              "/admin/import",
              "ข้อมูลนำเข้าจาก Shopee",
              "ตรวจข้อมูลเดิมและประวัตินำเข้า",
            ],
          ].map(([h, t, d]) => (
            <Link href={h} key={h} className="panel">
              <h3>{t} →</h3>
              <p className="small muted">{d}</p>
            </Link>
          ))}
        </div>
      )}
      <section className="panel">
        <div className="section-head">
          <h2>คำสั่งซื้อล่าสุด</h2>
          <Link className="link" href="/admin/orders">
            ดูทั้งหมด →
          </Link>
        </div>
        {data?.recent?.length ? (
          <div className="tablewrap">
            <table className="table">
              <thead>
                <tr>
                  <th>คำสั่งซื้อ</th>
                  <th>วันที่</th>
                  <th>ยอดรวม</th>
                  <th>สถานะ</th>
                </tr>
              </thead>
              <tbody>
                {data.recent.map((o: Row) => (
                  <tr key={o.id}>
                    <td>
                      <Link className="link" href={"/admin/orders/" + o.id}>
                        {o.reference}
                      </Link>
                    </td>
                    <td>
                      {new Date(o.created_at).toLocaleDateString("th-TH")}
                    </td>
                    <td>{money(o.total)}</td>
                    <td>
                      <Badge status={o.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="ยังไม่มีคำสั่งซื้อ" />
        )}
      </section>
      <div className="grid4">
        {[
          ["คำสั่งซื้อทั้งหมด", stats.orders ?? 0],
          ["รอชำระเงิน", stats.awaitingPayment ?? 0],
          ["สำเร็จ", stats.completed ?? 0],
          ["ยกเลิก", stats.cancelled ?? 0],
          ["ยอดคืนเงิน", money(stats.refundedTotal ?? 0)],
          ["คำขอคืนสินค้าที่เปิดอยู่", stats.openReturns ?? 0],
          ["ข้อความรอตอบ", stats.openTickets ?? 0],
          ["สินค้าเหลือ ≤ 10 ชิ้น", stats.lowStock ?? 0],
        ].map(([t, v]) => (
          <div className="panel stat" key={t}>
            <span className="small muted">{t}</span>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      {reports && (
        <>
          <section className="panel">
            <div className="section-head">
              <h2>ยอดขายรายวัน (90 วันล่าสุด)</h2>
              <button
                type="button"
                className="btn ghost no-print"
                disabled={!data?.daily?.length}
                onClick={() => exportCsv(data?.daily ?? [])}
              >
                ส่งออก CSV
              </button>
            </div>
            {data?.daily?.length ? (
              <div className="tablewrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>วันที่</th>
                      <th>คำสั่งซื้อ</th>
                      <th>ยอดรับชำระ</th>
                      <th>ยอดคืนเงิน</th>
                      <th>ยกเลิก</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.daily.map((d: Row) => (
                      <tr key={d.day}>
                        <td>{new Date(d.day).toLocaleDateString("th-TH")}</td>
                        <td>{d.orders}</td>
                        <td>{money(d.paid)}</td>
                        <td>{money(d.refunded)}</td>
                        <td>{d.cancelled}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title="ยังไม่มีคำสั่งซื้อในช่วงนี้" />
            )}
          </section>
          <section className="panel">
            <h2>สินค้าขายดี (จากคำสั่งซื้อที่ชำระแล้ว)</h2>
            {data?.topProducts?.length ? (
              <div className="tablewrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>สินค้า</th>
                      <th>จำนวน</th>
                      <th>ยอดขาย</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.topProducts.map((p: Row) => (
                      <tr key={p.name}>
                        <td>{p.name}</td>
                        <td>{p.quantity}</td>
                        <td>{money(p.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title="ยังไม่มีข้อมูลยอดขาย" />
            )}
          </section>
          <p className="alert">
            ยอดรับชำระรวมเฉพาะคำสั่งซื้อที่ร้านตรวจยอดเงินเข้าแล้ว
            คำสั่งซื้อที่บันทึกคืนเงินแล้วจะย้ายไปอยู่ในยอดคืนเงิน
            ตัวเลขทั้งหมดคำนวณจากคำสั่งซื้อในระบบ ควรกระทบยอดกับรายการเดินบัญชีธนาคารก่อนปิดบัญชี
          </p>
        </>
      )}
    </div>
  );
}
function exportCsv(rows: Row[]) {
  const lines = [
    ["วันที่", "คำสั่งซื้อ", "ยอดรับชำระ", "ยอดคืนเงิน", "ยกเลิก"],
    ...rows.map((d) => [d.day, d.orders, d.paid, d.refunded, d.cancelled]),
  ];
  // BOM keeps Thai headers readable when the file is opened in Excel.
  const blob = new Blob(["\uFEFF" + lines.map((l) => l.join(",")).join("\r\n")], {
    type: "text/csv;charset=utf-8",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "vsalemart-daily-sales.csv";
  link.click();
  URL.revokeObjectURL(link.href);
}
export function Inventory() {
  const [tab, setTab] = useState("products"),
    [values, setValues] = useState<Row>({}),
    [page, setPage] = useState(1),
    [q, setQ] = useState("");
  const { data, error, busy, reload } = useData(
    "admin/" + tab + "?page=" + page + "&q=" + encodeURIComponent(q),
  );
  return (
    <div className="stack">
      <p className="alert">
        ใช้สต็อกร่วมกับ Shopee พนักงานต้องปรับยอดเองเมื่อมีการขายนอกเว็บ
        หากสินค้ามีตัวเลือก ให้ปรับที่ตัวเลือกเพื่อให้ยอดรวมตรงกัน
      </p>
      <div className="tabs">
        <button
          className={tab === "products" ? "active" : ""}
          onClick={() => {
            setTab("products");
            setPage(1);
          }}
        >
          สินค้าหลัก
        </button>
        <button
          className={tab === "variants" ? "active" : ""}
          onClick={() => {
            setTab("variants");
            setPage(1);
          }}
        >
          ตัวเลือกสินค้า
        </button>
      </div>
      {error && <p className="alert error">{error}</p>}
      <div className="panel">
        <h2>ปรับยอดสต็อก</h2>
        <Fields
          fields={[
            { key: "id", label: "รหัสสินค้า", required: true },
            { key: "variant_id", label: "รหัสตัวเลือก (ถ้ามี)" },
            {
              key: "delta",
              label: "จำนวนเปลี่ยนแปลง เช่น 10 หรือ -3",
              type: "number",
              required: true,
            },
            {
              key: "reason",
              label: "เหตุผล เช่น ยอดขายจาก Shopee / รับสินค้าเข้า",
              type: "textarea",
              required: true,
            },
          ]}
          values={values}
          setValues={setValues}
        />
        <AsyncButton
          run={async () => {
            await api("admin/action", {
              action: "inventory",
              id: values.id,
              payload: values,
            });
            setValues({});
            reload();
          }}
        >
          บันทึกการปรับสต็อก
        </AsyncButton>
      </div>
      <div className="panel">
        <input
          aria-label="ค้นหาสินค้า"
          placeholder="ค้นหาชื่อสินค้า"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
        {busy ? (
          <div className="skeleton" />
        ) : (
          <div className="tablewrap">
            <table className="table">
              <thead>
                <tr>
                  <th>สินค้า / ตัวเลือก</th>
                  <th>รหัส</th>
                  <th>คงเหลือ</th>
                  <th>จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {data?.data?.map((p: Row) => (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td>{p.id}</td>
                    <td>
                      <Badge
                        status={p.stock <= 10 ? "เหลือน้อย" : "พร้อมขาย"}
                      />{" "}
                      {p.stock}
                    </td>
                    <td>
                      <button
                        className="btn ghost"
                        onClick={() => {
                          setValues({
                            id: p.product_id ?? p.id,
                            variant_id: p.product_id ? p.id : "",
                          });
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                      >
                        เลือกปรับยอด
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="row">
          <button
            className="btn ghost"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            ก่อนหน้า
          </button>
          <span>หน้า {page}</span>
          <button
            className="btn ghost"
            disabled={page * 30 >= (data?.total ?? 0)}
            onClick={() => setPage((p) => p + 1)}
          >
            ถัดไป
          </button>
        </div>
      </div>
    </div>
  );
}
const settingsFields: Field[] = [
  { key: "name", label: "ชื่อร้าน / ชื่อนิติบุคคล" },
  { key: "tax_id", label: "เลขประจำตัวผู้เสียภาษี 13 หลัก" },
  { key: "branch", label: "รหัสสาขา 5 หลัก", hint: "สำนักงานใหญ่ใช้ 00000" },
  {
    key: "address",
    label: "ที่อยู่ร้านตามเอกสาร",
    type: "textarea",
  },
  { key: "bank_name", label: "ธนาคาร" },
  { key: "bank_account", label: "เลขบัญชีรับเงิน" },
  { key: "bank_holder", label: "ชื่อบัญชี" },
  {
    key: "vat_registered",
    label: "สถานะการจดทะเบียนภาษีมูลค่าเพิ่ม (VAT)",
    type: "select",
    options: ["yes", "no"],
    optionLabels: { yes: "จด VAT แล้ว", no: "ยังไม่ได้จด VAT" },
  },
  {
    key: "vat_rate",
    label: "อัตรา VAT (%)",
    hint: "หากเลือกว่ายังไม่ได้จด VAT ระบบบันทึกเป็น 0 ให้",
    type: "number",
  },
  {
    key: "payment_hours",
    label: "เวลาชำระเงิน (ชั่วโมง 1–168)",
    type: "number",
  },
  {
    key: "prices_include_vat",
    label: "ราคาสินค้ารวม VAT แล้ว",
    type: "checkbox",
  },
];
export function Settings() {
  const { data, error, busy, reload } = useData("admin/settings");
  const [savedIssues, setSavedIssues] = useState<string[] | null>(null);
  if (busy) return <div className="skeleton" />;
  if (error) return <p className="alert error">{error}</p>;
  const issues = (savedIssues ?? data?.issues ?? []) as string[];
  const enabled = data?.data?.checkout_enabled;
  const vatRegistered = data?.data?.vat_registered;
  const open = enabled && issues.length === 0 && data?.shippingReady;
  const formValues = Object.fromEntries(settingsFields.map(({ key }) => [key, data?.data?.[key]]));
  return (
    <div className="stack">
      <section className="panel stack">
        <div className="row between">
          <h2>สถานะการรับคำสั่งซื้อ</h2>
          <Badge status={open ? "เปิดรับคำสั่งซื้อ" : "ยังไม่เปิดรับคำสั่งซื้อ"} />
        </div>
        {issues.length > 0 && (
          <p className="small muted">ข้อมูลที่ยังต้องกรอกหรือตรวจแก้: {issues.join(" · ")}</p>
        )}
        <Link className="link" href="/admin/shipping">
          {data?.shippingReady ? "จัดการวิธีจัดส่ง →" : "เปิดใช้วิธีจัดส่งอย่างน้อยหนึ่งวิธี →"}
        </Link>
        <div>
          <AsyncButton disabled={!enabled && (issues.length > 0 || !data?.shippingReady)} run={async () => {
            await api("admin/settings", { checkout_enabled: !enabled });
            setSavedIssues(null);
            reload();
          }}>
            {enabled ? "ปิดรับคำสั่งซื้อ" : "เปิดรับคำสั่งซื้อ"}
          </AsyncButton>
          {!enabled && (issues.length > 0 || !data?.shippingReady) && (
            <p className="small muted">บันทึกข้อมูลร้านและเปิดใช้การจัดส่งก่อนเปิดรับคำสั่งซื้อ</p>
          )}
        </div>
      </section>
      <div className="panel">
        <h2>ข้อมูลร้านและรับชำระเงิน</h2>
        <p className="small muted">บันทึกทีละส่วนได้ขณะที่ปิดรับคำสั่งซื้อ</p>
        <DataForm
          fields={settingsFields}
          initial={{ ...formValues, vat_registered: vatRegistered === true ? "yes" : vatRegistered === false ? "no" : "" }}
          label="บันทึกข้อมูลร้าน"
          onSave={async (v) => {
            const result = await api("admin/settings", {
              ...v,
              vat_registered: v.vat_registered === "" ? null : v.vat_registered === "yes",
            });
            setSavedIssues(result.issues);
          }}
        />
      </div>
      <div className="panel">
        <h2>บริการรับเงิน</h2>
        <div className="row between">
          <span>โอนเงินและแนบสลิป</span>
          <Badge status="ตั้งค่าบัญชีด้านบน" />
        </div>
        <div className="row between">
          <span>QR อัตโนมัติ / บัตร</span>
          <Badge status="ยังไม่เชื่อมผู้ให้บริการ" />
        </div>
        <p className="small muted">
          ช่องทางอัตโนมัติจะเปิดได้หลังเชื่อมบัญชีร้านค้าและทดสอบยืนยันการชำระเงิน
        </p>
      </div>
    </div>
  );
}
export function AdminDetail({ name, id }: { name: string; id: string }) {
  const { data, error, busy, reload } = useData("admin/" + name + "/" + id);
  const [slip, setSlip] = useState("");
  if (busy) return <div className="skeleton" />;
  if (error) return <p className="alert error">{error}</p>;
  const r = data?.data;
  if (!r) return <Empty title="ไม่พบรายการ" />;
  const action = {
    payments: "payment",
    business: "business",
    returns: "return",
    support: "support",
  }[name];
  let fields: Field[] = [];
  if (name === "payments" || name === "business")
    fields = [
      {
        key: "status",
        label: "ผลตรวจ",
        type: "select",
        options: ["approved", "rejected"],
        required: true,
      },
      {
        key: "note",
        label: "หมายเหตุ / เหตุผลเมื่อไม่อนุมัติ",
        type: "textarea",
      },
    ];
  if (name === "returns")
    fields = [
      {
        key: "status",
        label: "ผลดำเนินการ",
        type: "select",
        options: ["approved", "rejected", "refunded", "closed"],
        required: true,
      },
      {
        key: "note",
        label: "รายละเอียดและหลักฐานอ้างอิงการดำเนินการ",
        type: "textarea",
        required: true,
      },
      {
        key: "amount",
        label:
          "ยอดคืนเงิน (บาท) — เว้นว่างเพื่อคืนเต็มจำนวนที่เหลือ ใช้เมื่อเลือก “คืนเงินแล้ว”",
        type: "number",
      },
      {
        key: "restock",
        label: "รับสินค้าคืนแล้ว สภาพพร้อมขาย — คืนเข้าสต็อกทั้งคำสั่งซื้อ (เฉพาะการคืนเงินเต็มจำนวน)",
        type: "checkbox",
      },
    ];
  if (name === "support")
    fields = [
      {
        key: "reply",
        label: "คำตอบถึงลูกค้า",
        type: "textarea",
        required: true,
      },
    ];
  return (
    <div className="stack">
      <div className="panel">
        <h2>รายละเอียดรายการ</h2>
        <dl className="stack">
          {Object.entries(r)
            .filter(([k]) => !["storage_path", "user_id"].includes(k))
            .map(([k, v]) => (
              <div className="grid2" key={k}>
                <dt className="small muted">{columnLabels[k] ?? k}</dt>
                <dd>{formatValue(k, v)}</dd>
              </div>
            ))}
        </dl>
        {r.order_id && (
          <Link className="link" href={"/admin/orders/" + r.order_id}>
            เปิดคำสั่งซื้อ →
          </Link>
        )}
      </div>
      {name === "payments" && (
        <div className="panel stack">
          <p className="alert">
            ตรวจยอดเงินเข้าบัญชีจริงให้ตรงกับคำสั่งซื้อก่อนอนุมัติ
            รูปสลิปอย่างเดียวไม่ใช่การยืนยันยอดเงินเข้า
          </p>
          <AsyncButton
            run={async () => {
              setSlip((await api("slip/" + id)).url);
            }}
          >
            เปิดสลิป
          </AsyncButton>
          {slip && (
            <img
              src={slip}
              alt="หลักฐานการโอนเงิน"
              style={{ maxWidth: 480, margin: "auto" }}
            />
          )}
        </div>
      )}
      {action && (name !== "payments" || r.status === "submitted") && (
        <div className="panel">
          <h2>ดำเนินการ</h2>
          {name === "payments" && !slip && <p className="small muted">เปิดสลิปด้านบนก่อนบันทึกผลตรวจ</p>}
          {name === "returns" && (
            <p className="alert">
              ลำดับ: อนุมัติ → คืนเงินแล้ว → ปิดเรื่อง · เลือก “คืนเงินแล้ว”
              หลังโอนคืนจริงเท่านั้น ระบบจะบันทึกคำสั่งซื้อเป็นคืนเงินแล้วและหักออกจากยอดรับชำระ
              หากยังไม่ได้จัดส่ง ระบบยกเลิกคำสั่งซื้อและคืนสต็อกให้อัตโนมัติ
            </p>
          )}
          {(name !== "payments" || slip) && <DataForm
            fields={fields}
            onSave={async (payload) => {
              await api("admin/action", { action, id, payload });
              reload();
            }}
          />}
        </div>
      )}
    </div>
  );
}
export function StaffManagement() {
  const [email, setEmail] = useState(""),
    [message, setMessage] = useState("");
  const { data, error, busy, reload } = useData("admin/staff-list");
  const staff: Row[] = data?.data ?? [];
  return (
    <div className="stack">
      <p className="alert">
        พนักงานทุกคนมีสิทธิ์จัดการร้านเท่ากัน
        เพิ่มได้เฉพาะอีเมลที่สมัครสมาชิกและยืนยันอีเมลแล้ว
      </p>
      {error && <p className="alert error">{error}</p>}
      {message && (
        <p className="alert" role="status">
          {message}
        </p>
      )}
      <div className="panel stack">
        <h2>เพิ่มพนักงาน</h2>
        <label>
          อีเมลของบัญชีสมาชิก
          <input
            type="email"
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <AsyncButton
          className="btn"
          run={async () => {
            setMessage("");
            await api("admin/staff-change", { change: "add", email });
            setMessage("เพิ่ม " + email.trim() + " เป็นพนักงานแล้ว");
            setEmail("");
            reload();
          }}
        >
          ให้สิทธิ์พนักงาน
        </AsyncButton>
      </div>
      <div className="panel">
        <h2>พนักงานปัจจุบัน</h2>
        {busy ? (
          <div className="skeleton" />
        ) : staff.length ? (
          <div style={{ overflowX: "auto" }}>
            <table className="table">
              <thead>
                <tr>
                  <th>อีเมล</th>
                  <th>ชื่อ</th>
                  <th>ได้รับสิทธิ์เมื่อ</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {staff.map((s) => (
                  <tr key={s.user_id}>
                    <td>{s.email}</td>
                    <td>{s.name ?? "-"}</td>
                    <td>
                      {s.created_at
                        ? new Date(s.created_at).toLocaleDateString("th-TH")
                        : "-"}
                    </td>
                    <td>
                      {s.is_me ? (
                        <span className="small muted">บัญชีของคุณ</span>
                      ) : (
                        <AsyncButton
                          className="btn secondary"
                          run={async () => {
                            if (!confirm("ถอนสิทธิ์พนักงานของ " + s.email + " ?"))
                              return;
                            setMessage("");
                            await api("admin/staff-change", {
                              change: "remove",
                              email: s.email,
                            });
                            setMessage("ถอนสิทธิ์ " + s.email + " แล้ว");
                            reload();
                          }}
                        >
                          ถอนสิทธิ์
                        </AsyncButton>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="ยังไม่มีพนักงาน" />
        )}
      </div>
    </div>
  );
}
export function ProductManagement({ initialQ = "" }: { initialQ?: string }) {
  const [tab, setTab] = useState("products");
  return (
    <div className="stack">
      <div className="tabs">
        {[
          ["products", "สินค้าหลัก"],
          ["variants", "ตัวเลือกสินค้า"],
          ["wholesale", "ราคาส่งองค์กร"],
        ].map(([key, title]) => (
          <button
            className={tab === key ? "active" : ""}
            key={key}
            onClick={() => setTab(key)}
          >
            {title}
          </button>
        ))}
      </div>
      <ResourceView key={tab} name={tab} admin initialQ={initialQ} />
    </div>
  );
}

export function PromotionManagement() {
  const [mode, setMode] = useState<"active" | "all">("active");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [message, setMessage] = useState("");
  const path =
    "admin/products?page=" +
    page +
    "&q=" +
    encodeURIComponent(q) +
    "&storefront=true" +
    (mode === "active" ? "&promotion=true" : "");
  const { data, error, busy, reload } = useData(path);
  const rows = data?.data ?? [];

  async function toggle(product: Row) {
    setMessage("");
    const enabled = !product.is_flash_sale;
    await api("admin/products/" + product.id, {
      is_flash_sale: enabled,
      ...(enabled && !product.badge ? { badge: "recommended" } : {}),
    });
    setMessage(enabled ? "เพิ่มสินค้าเข้าโปรโมชั่นแล้ว" : "นำสินค้าออกจากโปรโมชั่นแล้ว");
    reload();
  }

  return (
    <div className="stack promotion-admin">
      <section className="panel promotion-admin-hero">
        <div>
          <p className="eyebrow">PROMOTION PRODUCTS</p>
          <h2>สินค้าโปรโมชั่นหน้าร้าน</h2>
          <p className="small muted">
            เลือกสินค้าที่ต้องการแสดงทั้งหน้าแรกและหน้าโปรโมชั่น
            ราคาใช้ราคาขายจริงของสินค้า
          </p>
        </div>
        <AsyncButton
          className="btn"
          run={async () => {
            const result = await api("admin/promotion-starter", {});
            setMode("active");
            setPage(1);
            setMessage(
              result.count
                ? `เพิ่มสินค้าแนะนำ ${result.count} รายการแล้ว`
                : "สินค้าที่พร้อมขายถูกกำหนดเป็นโปรโมชั่นแล้ว",
            );
            reload();
          }}
        >
          จัดชุดโปรโมชั่นเริ่มต้น 10 รายการ
        </AsyncButton>
      </section>
      <section className="panel">
        <div className="section-head promotion-admin-tools">
          <div className="tabs" aria-label="ตัวกรองสินค้าโปรโมชั่น">
            <button
              className={mode === "active" ? "active" : ""}
              onClick={() => {
                setMode("active");
                setPage(1);
              }}
            >
              กำลังแสดง ({mode === "active" ? (data?.total ?? 0) : "ดูรายการ"})
            </button>
            <button
              className={mode === "all" ? "active" : ""}
              onClick={() => {
                setMode("all");
                setPage(1);
              }}
            >
              เลือกจากสินค้าทั้งหมด
            </button>
          </div>
          <input
            aria-label="ค้นหาสินค้าที่จะทำโปรโมชั่น"
            type="search"
            placeholder="ค้นหาชื่อสินค้า"
            value={q}
            onChange={(event) => {
              setQ(event.target.value);
              setPage(1);
            }}
          />
        </div>
        {message && <p className="alert success">{message}</p>}
        {error && <p className="alert error">{error}</p>}
        {busy ? (
          <div className="skeleton" />
        ) : rows.length ? (
          <div className="promotion-admin-list">
            {rows.map((product: Row) => (
              <article className="promotion-admin-item" key={product.id}>
                <img src={product.cover_image} alt="" />
                <div className="promotion-admin-copy">
                  <h3>{product.name}</h3>
                  <p>
                    <strong>{money(product.price)}</strong>
                    <span className="muted small">คงเหลือ {product.stock}</span>
                  </p>
                </div>
                <span className={product.is_flash_sale ? "promo-state on" : "promo-state"}>
                  {product.is_flash_sale ? "กำลังแสดง" : "ยังไม่แสดง"}
                </span>
                <AsyncButton
                  className={product.is_flash_sale ? "btn ghost" : "btn"}
                  run={() => toggle(product)}
                >
                  {product.is_flash_sale ? "นำออก" : "เพิ่มเข้าโปรโมชั่น"}
                </AsyncButton>
              </article>
            ))}
          </div>
        ) : (
          <Empty
            title={mode === "active" ? "ยังไม่มีสินค้าโปรโมชั่น" : "ไม่พบสินค้า"}
            description={
              mode === "active"
                ? "กดจัดชุดโปรโมชั่นเริ่มต้น หรือเลือกจากสินค้าทั้งหมด"
                : "ลองค้นหาด้วยชื่อสินค้าอื่น"
            }
          />
        )}
        {(data?.total ?? 0) > 30 && (
          <div className="row promotion-admin-pages">
            <button className="btn ghost" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>
              ← ก่อนหน้า
            </button>
            <span>หน้า {page}</span>
            <button
              className="btn ghost"
              disabled={page * 30 >= Number(data?.total ?? 0)}
              onClick={() => setPage((value) => value + 1)}
            >
              ถัดไป →
            </button>
          </div>
        )}
      </section>
      <section>
        <h2>คูปองส่วนลด</h2>
        <p className="small muted">สร้างรหัสคูปองและกำหนดช่วงเวลาที่ลูกค้าใช้ได้</p>
        <ResourceView name="promotions" admin />
      </section>
    </div>
  );
}
export function ImportPage() {
  return (
    <div className="stack">
      <div className="panel">
        <h2>แคตตาล็อกจาก Shopee</h2>
        <p>
          ระบบใช้สินค้าที่นำเข้าไว้ใน Supabase เดิม รวมรายละเอียด ราคา ตัวเลือก
          น้ำหนัก รูปภาพ และข้อมูลแหล่งที่มา
        </p>
        <p className="alert">
          การนำเข้าไฟล์ใหม่อาจเปลี่ยนยอดสต็อก
          ควรตรวจสอบร่วมกับคำสั่งซื้อบนเว็บที่ยังกันสินค้าอยู่ก่อนใช้สคริปต์นำเข้าเดิม
        </p>
        <a
          className="btn secondary"
          href="https://seller.shopee.co.th/portal/product-mass/mass-update/download"
          target="_blank"
          rel="noreferrer"
        >
          เปิดหน้าส่งออกข้อมูล Shopee
        </a>
      </div>
      <ResourceView name="import" admin />
    </div>
  );
}
