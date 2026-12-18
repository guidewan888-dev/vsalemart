/* eslint-disable @typescript-eslint/no-explicit-any -- Request payloads are allowlisted and database/RPC validated. */
import { createClient } from "@supabase/supabase-js";
import { resources } from "@/lib/store/resources";
import { NextRequest } from "next/server";
import { clientKey, overLimit } from "@/lib/store/rate-limit";
const privateHeaders = { "Cache-Control": "private, no-store" };
const sensitiveWrites = new Set([
  "checkout",
  "submit-slip",
  "cancel",
  "review",
  "returns",
  "support",
  "quotes",
  "business",
]);
const response = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: privateHeaders });
// Only messages written for customers leave the server. Database and storage
// internals (constraint names, SQL state, stack text) are logged, never returned.
const databaseMessages: Record<string, string> = {
  "23505": "มีรายการนี้อยู่แล้ว กรุณาตรวจสอบข้อมูลที่ซ้ำ",
  "23503": "รายการที่อ้างถึงไม่มีอยู่หรือถูกใช้งานอยู่",
  "23514": "ข้อมูลไม่ผ่านเงื่อนไขที่กำหนด กรุณาตรวจสอบอีกครั้ง",
  "23502": "กรุณากรอกข้อมูลให้ครบ",
  "22P02": "รูปแบบข้อมูลไม่ถูกต้อง",
  "42501": "บัญชีนี้ไม่มีสิทธิ์ดำเนินการ",
  PGRST116: "ไม่พบรายการ",
};
function publicMessage(e: unknown) {
  const fallback = "ไม่สามารถดำเนินการได้ กรุณาลองอีกครั้ง";
  if (e instanceof SyntaxError) return "รูปแบบข้อมูลไม่ถูกต้อง";
  const error = (typeof e === "object" && e ? e : {}) as { message?: unknown; code?: unknown };
  const message = typeof error.message === "string" ? error.message : "";
  const code = typeof error.code === "string" ? error.code : "";
  // Messages raised deliberately (route validation or `raise exception`) are written in Thai.
  if (/[\u0E00-\u0E7F]/.test(message) && (!code || code === "P0001")) return message.slice(0, 500);
  console.error("Store API error", code, message);
  return databaseMessages[code] ?? fallback;
}
async function handle(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  try {
    const path = (await params).path;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
      key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key)
      return response({ error: "ยังไม่ได้เชื่อมต่อระบบข้อมูล" }, 503);
    const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
    const db = createClient(url, key, {
      auth: { persistSession: false },
      global: { headers: token ? { Authorization: "Bearer " + token } : {} },
    });
    if (req.method === "GET" && path[0] === "config") {
      const [cfg, ship] = await Promise.all([
        db.rpc("checkout_config"),
        db.from("shipping_methods").select("*").eq("active", true),
      ]);
      if (cfg.error || ship.error)
        throw new Error("ร้านยังไม่พร้อมรับคำสั่งซื้อ");
      return response({ config: cfg.data, shipping: ship.data });
    }
    if (req.method === "GET" && path[0] === "content") {
      const { data, error } = await db
        .from("content_pages")
        .select("title,body")
        .eq("id", path[1])
        .eq("published", true)
        .maybeSingle();
      if (error) throw error;
      return response({ data });
    }
    if (req.method === "GET" && path[0] === "reviews") {
      const product = req.nextUrl.searchParams.get("product") ?? "";
      if (!/^[0-9a-f-]{36}$/i.test(product)) return response({ data: [] });
      const { data, error } = await db
        .from("reviews")
        .select("id,rating,excerpt,author_initial,is_verified,created_at")
        .eq("product_id", product)
        .eq("is_published", true)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return response({ data });
    }
    if (!token) return response({ error: "กรุณาเข้าสู่ระบบ" }, 401);
    const { data: auth, error: authError } = await db.auth.getUser(token);
    if (authError || !auth.user)
      return response({ error: "กรุณาเข้าสู่ระบบใหม่" }, 401);
    const uid = auth.user.id;
    const { data: isAdmin, error: roleError } = await db.rpc("is_store_admin");
    if (roleError) throw new Error("ยังไม่ได้ติดตั้งโครงสร้างระบบใหม่");
    if (path[0] === "me") {
      const [profile, business] = await Promise.all([
        db.from("profiles").select("*").eq("id", uid).maybeSingle(),
        db
          .from("business_accounts")
          .select("*")
          .eq("user_id", uid)
          .maybeSingle(),
      ]);
      return response({
        user: { id: uid, email: auth.user.email },
        admin: !!isAdmin,
        profile: profile.data,
        business: business.data,
      });
    }
    const admin = path[0] === "admin";
    if (admin && !isAdmin)
      return response({ error: "บัญชีนี้ไม่มีสิทธิ์จัดการร้าน" }, 403);
    if (req.method === "GET" && admin && path[1] === "dashboard") {
      const r = await db.rpc("store_dashboard");
      if (r.error) throw r.error;
      return response(r.data);
    }
    if (req.method === "GET" && admin && path[1] === "staff-list") {
      const r = await db.rpc("store_staff_list");
      if (r.error) throw r.error;
      return response({ data: r.data });
    }
    if (req.method === "GET" && admin && path[1] === "settings") {
      const { data, error } = await db
        .from("store_settings")
        .select("value")
        .eq("id", "store")
        .single();
      if (error) throw error;
      const [issues, shipping] = await Promise.all([
        db.rpc("store_settings_issues", { settings: data.value }),
        db.from("shipping_methods").select("id", { count: "exact", head: true }).eq("active", true),
      ]);
      if (issues.error || shipping.error) throw issues.error ?? shipping.error;
      return response({ data: data.value, issues: issues.data, shippingReady: (shipping.count ?? 0) > 0 });
    }
    if (req.method === "GET" && path[0] === "order-payment" && path[1]) {
      const { data, error } = await db.rpc("order_bank_instructions", { order_ref: path[1] });
      if (error) throw error;
      if (!data) return response({ error: "ไม่พบข้อมูลบัญชีของคำสั่งซื้อนี้" }, 404);
      return response({ data });
    }
    if (req.method === "GET" && path[0] === "slip") {
      const { data, error } = await db
        .from("payment_slips")
        .select("storage_path")
        .eq("id", path[1])
        .single();
      if (error) throw error;
      const signed = await db.storage
        .from("payment-slips")
        .createSignedUrl(data.storage_path, 120);
      if (signed.error) throw signed.error;
      return response({ url: signed.data.signedUrl });
    }
    if (req.method === "GET" && path[0] === "invoice") {
      const { data, error } = await db
        .from("tax_documents")
        .select("*")
        .eq("order_id", path[1])
        .maybeSingle();
      if (error) throw error;
      return response({ data });
    }
    if (req.method === "GET" && path[0] === "basket") {
      const [cart, fav] = await Promise.all([
        db
          .from("cart_items")
          .select("*,products(*,categories(slug,name)),product_variants(*)")
          .eq("user_id", uid),
        db
          .from("favorites")
          .select("product_id,products(*,categories(slug,name))")
          .eq("user_id", uid),
      ]);
      if (cart.error || fav.error)
        throw new Error("โหลดรายการที่บันทึกไม่สำเร็จ");
      return response({ cart: cart.data, favorites: fav.data });
    }
    if (req.method !== "GET") {
      // Order, payment and message submissions get a tight per-client budget.
      const guarded = sensitiveWrites.has(path[0]);
      const wait = overLimit(
        clientKey(req.headers) + ":" + (guarded ? path[0] : "write"),
        guarded ? 20 : 600,
      );
      if (wait)
        return Response.json(
          { error: "ส่งคำขอถี่เกินไป กรุณารอสักครู่แล้วลองใหม่" },
          { status: 429, headers: { ...privateHeaders, "Retry-After": String(wait) } },
        );
    }
    let body: Record<string, any> = {};
    if (req.method === "POST") {
      const raw = await req.text();
      if (raw.length > 100000)
        return response({ error: "ข้อมูลมีขนาดใหญ่เกินไป" }, 413);
      body = JSON.parse(raw);
      if (path[0] === "basket") {
        const { error } = await db.rpc("save_store_basket", {
          lines: body.lines,
          favorite_ids: body.favorites,
        });
        if (error) throw error;
        return response({ ok: true });
      }

      if (admin && path[1] === "issue-invoice") {
        const { data, error } = await db.rpc("issue_store_invoice", {
          order_ref: body.id,
        });
        if (error) throw error;
        return response({ id: data });
      }

      if (path[0] === "checkout" || path[0] === "preview") {
        if (body.tax_id) {
          const { data: config, error } = await db.rpc("checkout_config");
          if (error) throw error;
          if (!config?.vat_registered) throw new Error("ร้านยังไม่เปิดให้ขอใบกำกับภาษี");
        }
        const { data, error } = await db.rpc("store_checkout", {
          lines: body.lines,
          address_id: body.address_id,
          shipping_id: body.shipping_id,
          billing_id: body.tax_id || null,
          coupon_code: body.coupon || "",
          request_key: body.key,
          quote_ref: body.quote_id || null,
          note: body.note || "",
          commit_order: path[0] === "checkout",
          expected_total: body.expected_total ?? null,
        });
        if (error) throw error;
        return response(data);
      }
      if (path[0] === "cancel") {
        const { error } = await db.rpc("cancel_store_order", {
          order_ref: body.id,
        });
        if (error) throw error;
        return response({ ok: true });
      }
      if (path[0] === "confirm-received") {
        const { error } = await db.rpc("confirm_store_order_received", {
          order_ref: body.id,
        });
        if (error) throw error;
        return response({ ok: true });
      }
      if (path[0] === "submit-slip") {
        const { error } = await db.rpc("submit_store_slip", {
          order_ref: body.order_id,
          path: body.path,
          paid_amount: Number(body.amount),
          paid_at: body.transferred_at,
        });
        if (error) throw error;
        return response({ ok: true });
      }
      if (admin && path[1] === "action") {
        const { error } = await db.rpc("store_admin_action", {
          action: body.action,
          entity: body.id,
          payload: body.payload ?? {},
        });
        if (error) throw error;
        return response({ ok: true });
      }
      if (path[0] === "profile") {
        const { error } = await db
          .from("profiles")
          .update({
            display_name: String(body.display_name ?? "").slice(0, 100),
            phone: String(body.phone ?? "").slice(0, 30),
          })
          .eq("id", uid);
        if (error) throw error;
        return response({ ok: true });
      }
      if (admin && path[1] === "settings") {
        const allowed = [
          "name",
          "tax_id",
          "branch",
          "address",
          "bank_name",
          "bank_account",
          "bank_holder",
          "vat_rate",
          "vat_registered",
          "prices_include_vat",
          "checkout_enabled",
          "payment_hours",
        ];
        const value: Record<string, unknown> = {};
        for (const field of allowed) {
          if (body[field] === undefined) continue;
          const input: unknown = body[field];
          if (["vat_registered", "prices_include_vat", "checkout_enabled"].includes(field)) {
            if (typeof input !== "boolean" && !(field === "vat_registered" && input === null))
              throw new Error("กรุณาเลือกสถานะการตั้งค่าร้านใหม่");
            value[field] = input;
          } else if (field === "vat_rate" || field === "payment_hours") {
            const raw = typeof input === "string" ? input.trim() : input;
            const number = raw === "" || raw === null ? null : Number(raw);
            if (number !== null && ((typeof raw !== "string" && typeof raw !== "number") || !Number.isFinite(number)))
              throw new Error("กรุณากรอกอัตรา VAT และเวลาชำระเงินเป็นตัวเลข");
            value[field] = number;
          } else {
            if (typeof input !== "string") throw new Error("กรุณาตรวจข้อมูลร้านและบัญชีรับเงิน");
            value[field] = (field === "bank_account" ? input.replace(/[\s-]/g, "") : input.trim()).slice(0, 2000);
          }
        }
        if (value.vat_registered === false) value.vat_rate = 0;
        const { data: merged, error } = await db.rpc("save_store_settings", { changes: value });
        if (error) throw error;
        const { data: issues, error: issuesError } = await db.rpc("store_settings_issues", { settings: merged });
        if (issuesError) throw issuesError;
        return response({ ok: true, issues });
      }
      if (admin && path[1] === "staff-change") {
        const { error } = await db.rpc("store_staff_change", {
          change: String(body.change ?? ""),
          staff_email: String(body.email ?? ""),
        });
        if (error) throw error;
        return response({ ok: true });
      }
      if (admin && path[1] === "promotion-starter") {
        const { data: candidates, error: candidateError } = await db
          .from("products")
          .select("id")
          .eq("is_active", true)
          .eq("is_demo", false)
          .gt("stock", 0)
          .eq("is_flash_sale", false)
          .order("sold_count", { ascending: false, nullsFirst: false })
          .order("price", { ascending: true })
          .limit(10);
        if (candidateError) throw candidateError;
        const ids = (candidates ?? []).map((item) => item.id);
        if (!ids.length) return response({ ok: true, count: 0 });
        const { error } = await db
          .from("products")
          .update({ is_flash_sale: true, badge: "recommended" })
          .in("id", ids);
        if (error) throw error;
        return response({ ok: true, count: ids.length });
      }
      if (path[0] === "quotes") {
        if (!Array.isArray(body.items) || !body.items.length)
          throw new Error("กรุณาเลือกสินค้า");
        const items = body.items
          .slice(0, 100)
          .map(
            (l: {
              product_id: string;
              variant_id?: string;
              quantity: number;
              name?: string;
            }) => ({
              product_id: l.product_id,
              variant_id: l.variant_id ?? null,
              quantity: Number(l.quantity),
              name: String(l.name ?? "").slice(0, 200),
            }),
          );
        if (
          items.some(
            (l: { quantity: number }) =>
              !Number.isInteger(l.quantity) || l.quantity < 1,
          )
        )
          throw new Error("จำนวนไม่ถูกต้อง");
        const { data, error } = await db
          .from("quotes")
          .insert({
            user_id: uid,
            items,
            note: String(body.note ?? "").slice(0, 2000),
          })
          .select("id")
          .single();
        if (error) throw error;
        return response({ id: data.id });
      }
      if (path[0] === "returns") {
        if (!["refund", "replacement"].includes(body.resolution))
          throw new Error("กรุณาเลือกสิ่งที่ต้องการให้ร้านดำเนินการ");
        const { error } = await db.from("return_requests").insert({
          user_id: uid,
          order_id: body.order_id,
          reason: String(body.reason ?? "").slice(0, 2000),
          resolution: body.resolution,
        });
        if (error?.code === "42501")
          throw new Error("แจ้งคืนสินค้าได้เฉพาะคำสั่งซื้อของคุณที่ชำระเงินแล้ว");
        if (error) throw error;
        return response({ ok: true });
      }
      if (path[0] === "review") {
        const rating = Number(body.rating);
        if (!Number.isInteger(rating) || rating < 1 || rating > 5)
          throw new Error("กรุณาให้คะแนน 1–5 ดาว");
        if (!String(body.excerpt ?? "").trim()) throw new Error("กรุณาเขียนรีวิว");
        const { error } = await db.from("reviews").insert({
          user_id: uid,
          product_id: body.product_id,
          rating,
          excerpt: String(body.excerpt ?? "").trim().slice(0, 2000),
          author_initial: auth.user.email?.slice(0, 1) ?? "ลูกค้า",
          is_verified: false,
          is_published: false,
        });
        if (error?.code === "42501")
          throw new Error("รีวิวได้เฉพาะสินค้าในคำสั่งซื้อที่สำเร็จแล้ว");
        if (error) throw error;
        return response({ ok: true });
      }
    }
    const name = admin ? path[1] : path[0],
      id = admin ? path[2] : path[1],
      resource = resources[name];
    if (!resource) return response({ error: "ไม่พบรายการ" }, 404);
    if (
      !admin &&
      ![
        "addresses",
        "tax",
        "business",
        "orders",
        "quotes",
        "returns",
        "notifications",
        "support",
      ].includes(name)
    )
      return response({ error: "ไม่มีสิทธิ์" }, 403);
    if (req.method === "GET") {
      const page = Math.max(
        1,
        Number(req.nextUrl.searchParams.get("page")) || 1,
      );
      let query = db
        .from(resource.table)
        .select(
          name === "orders" || name === "shipments" ? "*,order_items(*)" : "*",
          { count: "exact" },
        );
      if (!admin) query = query.eq("user_id", uid);
      if (id) query = query.eq("id", id);
      if (name === "shipments")
        query = query.in("status", ["paid", "packing", "shipped", "completed"]);
      const status = req.nextUrl.searchParams.get("status");
      if (status) query = query.eq("status", status);
      if (
        admin &&
        name === "products" &&
        req.nextUrl.searchParams.get("promotion") === "true"
      )
        query = query.eq("is_flash_sale", true);
      if (
        admin &&
        name === "products" &&
        req.nextUrl.searchParams.get("storefront") === "true"
      )
        query = query.eq("is_demo", false);
      const search = req.nextUrl.searchParams
        .get("q")
        ?.replace(/[%_]/g, "")
        .slice(0, 120);
      if (search && ["products", "categories", "customers"].includes(name))
        query = query.ilike(
          name === "customers" ? "display_name" : "name",
          "%" + search + "%",
        );
      if (admin && name === "products")
        query = query.order("is_flash_sale", { ascending: false });
      const { data, error, count } = await query
        .order(name === "import" ? "started_at" : "created_at", { ascending: false })
        .range((page - 1) * 30, page * 30 - 1);
      if (error) throw error;
      return response({
        data: id ? (data?.[0] ?? null) : data,
        total: count,
        page,
      });
    }
    if (req.method === "POST") {
      if (!admin && !["addresses", "tax", "business", "support"].includes(name))
        return response({ error: "ไม่มีสิทธิ์" }, 403);
      if (!resource.fields.length)
        return response({ error: "ใช้ขั้นตอนจัดการรายการนี้โดยเฉพาะ" }, 400);
      if (!admin && id && ["business", "support"].includes(name))
        return response({ error: "แก้ไขรายการที่ส่งแล้วไม่ได้" }, 403);
      const values: Record<string, unknown> = {};
      for (const field of resource.fields) {
        if (body[field.key] !== undefined) {
          let val = body[field.key];
          if (field.type === "number")
            val = val === "" || val === null ? null : Number(val);
          if (
            field.required &&
            (val === null || val === "") &&
            field.type !== "checkbox"
          )
            throw new Error("กรุณากรอก " + field.label);
          values[field.key] =
            typeof val === "string" ? val.slice(0, 10000) : val;
        }
      }
      if (!admin) values.user_id = uid;
      if (!admin && (name === "addresses" || name === "tax")) {
        for (const field of resource.fields) {
          const input = values[field.key];
          if (typeof input !== "string" || !input.trim())
            throw new Error("กรุณากรอก " + field.label);
          values[field.key] = input.trim();
        }
        if (name === "addresses" && !/^\d{5}$/.test(String(values.postcode)))
          throw new Error("กรุณากรอกรหัสไปรษณีย์ 5 หลัก");
        if (name === "tax" && !/^\d{13}$/.test(String(values.tax_id)))
          throw new Error("กรุณากรอกเลขประจำตัวผู้เสียภาษี 13 หลัก");
        if (name === "tax" && !/^\d{5}$/.test(String(values.branch)))
          throw new Error("กรุณากรอกรหัสสาขา 5 หลัก สำนักงานใหญ่ใช้ 00000");
      }
      if (admin && name === "shipping") {
        if (typeof values.name !== "string" || !values.name.trim()) throw new Error("กรุณากรอกชื่อบริการจัดส่ง");
        if (values.mode !== "flat" && values.mode !== "weight") throw new Error("กรุณาเลือกวิธีคิดค่าส่ง");
        values.name = values.name.trim().slice(0, 160);
        if (values.mode === "flat") values.per_kg = null;
        if (values.mode === "weight" && values.per_kg == null) throw new Error("กรุณากรอกค่าจัดส่งต่อกิโลกรัม");
        for (const field of ["base_fee", "per_kg", "free_over"]) {
          const amount = values[field];
          if ((field === "base_fee" || amount != null) && (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0))
            throw new Error("ค่าจัดส่งและยอดส่งฟรีต้องเป็นตัวเลขตั้งแต่ 0 บาทขึ้นไป");
        }
      }
      const query = id
        ? db.from(resource.table).update(values).eq("id", id)
        : db.from(resource.table).insert(values);
      const { data, error } = await query.select("id").single();
      if (error) throw error;
      return response({ id: data.id });
    }
    if (
      req.method === "DELETE" &&
      !admin &&
      ["addresses", "tax"].includes(name) &&
      id
    ) {
      const { error } = await db
        .from(resource.table)
        .delete()
        .eq("id", id)
        .eq("user_id", uid);
      if (error) throw error;
      return response({ ok: true });
    }
    return response({ error: "ไม่รองรับคำสั่งนี้" }, 405);
  } catch (e) {
    return response({ error: publicMessage(e) }, 400);
  }
}
export const GET = handle;
export const POST = handle;
export const DELETE = handle;
