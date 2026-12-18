-- Point catalogue image links at the files now stored in the product-images
-- bucket. Links whose file is not in the bucket are left untouched, so this is
-- a no-op on a database that has not received the upload.
select private.adopt_stored_product_images('https://hrcjowrlmcxvofnsmlcu.supabase.co');
