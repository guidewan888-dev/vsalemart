-- Catalogue images move from Shopee's CDN to the store's own `product-images`
-- bucket. Each Shopee file id becomes `shopee/<id>.webp`. A link is rewritten
-- only when its file is already in the bucket, so the function is safe to run
-- before, during and after an upload, and again after a later catalogue import.
begin;

create or replace function private.adopt_stored_product_images(storage_base text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare prefix text := rtrim(storage_base, '/') || '/storage/v1/object/public/product-images/shopee/';
  pattern constant text := '^https://cf\.shopee\.co\.th/file/([A-Za-z0-9_-]+)$';
  a integer; b integer; c integer; d integer;
begin
  if storage_base !~ '^https?://[^/]+/?$' then raise exception 'storage_base must be the project URL'; end if;
  drop table if exists stored_ids;
  create temporary table stored_ids on commit drop as
    select regexp_replace(name, '^shopee/(.+)\.webp$', '\1') as id
    from storage.objects where bucket_id = 'product-images' and name ~ '^shopee/[A-Za-z0-9_-]+\.webp$';
  create index on stored_ids(id);

  update public.products t set cover_image = prefix || s.id || '.webp'
    from stored_ids s where t.cover_image ~ pattern and s.id = substring(t.cover_image from pattern);
  get diagnostics a = row_count;
  -- A product can list the same picture once only.
  update public.product_images t set url = prefix || s.id || '.webp'
    from stored_ids s where t.url ~ pattern and s.id = substring(t.url from pattern)
    and not exists (select 1 from public.product_images o
                    where o.product_id = t.product_id and o.url = prefix || s.id || '.webp');
  get diagnostics b = row_count;
  update public.categories t set image_url = prefix || s.id || '.webp'
    from stored_ids s where t.image_url ~ pattern and s.id = substring(t.image_url from pattern);
  get diagnostics c = row_count;
  update public.promotions t set image_url = prefix || s.id || '.webp'
    from stored_ids s where t.image_url ~ pattern and s.id = substring(t.image_url from pattern);
  get diagnostics d = row_count;
  return jsonb_build_object('products', a, 'product_images', b, 'categories', c, 'promotions', d,
    'still_on_shopee', (select count(*) from public.products where cover_image like 'https://cf.shopee.co.th/%')
      + (select count(*) from public.product_images where url like 'https://cf.shopee.co.th/%'));
end;
$$;
revoke all on function private.adopt_stored_product_images(text) from public, anon, authenticated;

-- To return to the original links:
--   update ... set <column> = 'https://cf.shopee.co.th/file/' || substring(<column> from '/shopee/([A-Za-z0-9_-]+)\.webp$')
--   where <column> like '%/product-images/shopee/%';

commit;
