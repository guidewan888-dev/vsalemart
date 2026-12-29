<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## งานจาก Codex Cloud

- อ่าน `docs/cloud-deploy-check.md` ก่อนงาน Cloud และตรวจ repo ให้เป็น `guidewan888-dev/vsalemart` เท่านั้น
- ตรวจผู้ใช้ GitHub ที่เชื่อมต่อ (login และ numeric ID) และสิทธิ์จริงของ repo; ห้ามถือว่า clone ได้เท่ากับ push ได้
- ตรวจ origin, branch, SHA ล่าสุดของ `origin/main`, Vercel project/deployment และโดเมน production ให้ตรงกับงาน ใช้ clean worktree จาก main และรักษางานเดิม
- ใช้ git identity แบบรายคำสั่งของเจ้าของที่ยืนยันตรงบัญชีเท่านั้น ห้ามเปลี่ยน global config หรือใช้บัญชีอื่น
- ทดสอบและตรวจ diff/author/committer ก่อนส่ง ต้องมีอนุมัติ push main ในงานนั้น ใช้ non-force push ตามขอบเขตที่อนุมัติ
- หลัง push ตรวจ GitHub Actions, Vercel deployment/source commit และโดเมนจริงก่อนรายงานว่า production สำเร็จ ถ้าติด network policy ให้แจ้งข้อจำกัดและส่ง SHA/nonce ให้เจ้าของตรวจ ห้าม bypass หรือ deploy ซ้ำ
- ห้ามใช้ secrets จริง ข้อมูลลูกค้า รัน migration หรืองานจริงโดยไม่มีคำสั่งเฉพาะ
