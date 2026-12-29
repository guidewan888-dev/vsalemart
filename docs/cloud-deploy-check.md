# ตรวจเส้นทางมือถือ → Codex Cloud → Production

ไฟล์ `public/cloud-deploy-check.json` ถูกเสิร์ฟที่ `/cloud-deploy-check.json` โดย Next.js public folder ใช้ยืนยันการส่งโค้ดจาก Cloud เท่านั้น ไม่ได้ยืนยันว่าระบบร้านค้า ฐานข้อมูล หรือการชำระเงินพร้อมใช้งาน

1. ตรวจ GitHub login, numeric ID และสิทธิ์ push จริงของ `guidewan888-dev/vsalemart` ผ่าน connection ที่อนุญาต งานนี้เจ้าของคือ `guidewan888-dev` ID `280291757` ห้ามเดาหรือใช้บัญชีอื่น
2. ตรวจ origin และ fetch main ล่าสุด สร้าง clean worktree จาก `origin/main` โดยไม่ทับงานเดิม ตรวจ Vercel project `vsalemart`, production branch `main`, deployment source SHA และ `https://vsalemart.com` ให้ตรงกันก่อนเริ่ม
3. ตั้ง `baseCommit` เป็น SHA เต็มของ main ที่เริ่มงานและสร้าง UUID v4 ใหม่เป็น `nonce` คง `project` และ `source` ตาม schema ไฟล์นี้เป็นข้อมูลสาธารณะ ห้ามใส่คีย์ อีเมล ข้อมูลลูกค้า หรือค่าระบบ
4. ทดสอบโดยไม่ใช้ production keys:

   ```sh
   npm ci --ignore-scripts --no-audit --no-fund
   node --test scripts/cloud-deploy-check.test.mjs
   npm run lint
   npm run typecheck -- --incremental false
   git diff --check
   ```

   GitHub Actions ทำ checks ชุดเดียวกันบน GitHub runner ใช้ `contents: read` และไม่มี secrets, migrations, live transactions หรือ Next build ซ้ำกับ Vercel
5. ตรวจ diff และ SHA main ล่าสุดอีกครั้ง หาก main เปลี่ยนให้หยุดและทบทวนฐานใหม่ ต้องมีอนุมัติ push main ของงานนั้นก่อน commit/push ใช้ identity แบบรายคำสั่งหลังยืนยันบัญชีตรงเจ้าของเท่านั้น:

   ```sh
   git -c user.name=guidewan888-dev -c user.email=280291757+guidewan888-dev@users.noreply.github.com commit -m "Verify delivery from Codex Cloud" -m "Generated-by: Codex Cloud"
   git log -1 --format=fuller
   git push origin HEAD:main
   ```

   ห้าม force, push branch อื่น หรือเปลี่ยน git global config หาก workflow/push ถูกปฏิเสธให้หยุด รายงาน error และ diff workflow ห้ามหลบสิทธิ์
6. หลัง push บันทึก SHA และ nonce ตรวจ Actions ของ SHA นั้นผ่าน, Vercel production deployment เป็น Ready และ source SHA ตรงกัน จากนั้นอ่าน `https://vsalemart.com/cloud-deploy-check.json?nonce=<nonce>` ให้ JSON ตรงกับ commit ที่ส่ง การเห็น marker อย่างเดียวไม่พิสูจน์ source SHA ของ deployment ต้องตรวจทั้งสองอย่าง

ถ้า Cloud ถูก network policy ปิดโดเมน/API ให้ใช้หลักฐาน HTTP/deployment ที่เจ้าของตรวจไว้พร้อมระบุผู้ตรวจและ SHA ส่ง SHA/nonce ให้เจ้าของตรวจซ้ำ ห้าม bypass, deploy เพิ่ม หรืออ้างว่า production ผ่านโดยยังไม่มีหลักฐาน การอนุมัติ push ครั้งนี้ไม่ครอบคลุมงานครั้งถัดไป
