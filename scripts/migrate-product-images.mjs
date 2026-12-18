// Downloads the catalogue's Shopee-hosted images and writes resized WebP copies,
// one file per Shopee file id, ready to upload to the `product-images` bucket
// under `shopee/`. Resumable: files already written are skipped.
//
//   node scripts/migrate-product-images.mjs <file-containing-urls> <output-dir> [limit]
//
// The first argument is any text file that contains the image URLs (a database
// dump works). After uploading, run `select private.adopt_stored_product_images(...)`.
import { readFileSync, existsSync, mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const [source, out, limitArg] = process.argv.slice(2);
if (!source || !out) throw new Error('usage: migrate-product-images.mjs <file-containing-urls> <output-dir> [limit]');
mkdirSync(out, { recursive: true });
const ids = [...new Set([...readFileSync(source, 'utf8').matchAll(/https:\/\/cf\.shopee\.co\.th\/file\/([A-Za-z0-9_-]+)/g)].map((m) => m[1]))];
const todo = ids.slice(0, limitArg ? Number(limitArg) : ids.length).filter((id) => !existsSync(join(out, id + '.webp')));
console.log(ids.length + ' images referenced, ' + todo.length + ' to fetch');

const failed = [];
let done = 0, bytesIn = 0, bytesOut = 0;
async function one(id) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch('https://cf.shopee.co.th/file/' + id, { signal: AbortSignal.timeout(60000) });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const input = Buffer.from(await response.arrayBuffer());
      const output = await sharp(input).rotate().resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
      const target = join(out, id + '.webp');
      writeFileSync(target + '.part', output);
      renameSync(target + '.part', target);
      bytesIn += input.length; bytesOut += output.length;
      return;
    } catch (error) {
      if (attempt === 3) { failed.push(id + '\t' + error.message); return; }
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
}
const queue = [...todo];
await Promise.all(Array.from({ length: 8 }, async () => {
  for (let id; (id = queue.shift()); ) {
    await one(id);
    if (++done % 500 === 0) console.log(done + '/' + todo.length);
  }
}));
writeFileSync(join(out, '..', 'image-migration-failed.txt'), failed.join('\n'));
console.log('fetched ' + (todo.length - failed.length) + ', failed ' + failed.length + ', ' + Math.round(bytesIn / 1048576) + ' MB in → ' + Math.round(bytesOut / 1048576) + ' MB out');
