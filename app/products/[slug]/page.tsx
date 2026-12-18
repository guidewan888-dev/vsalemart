import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { StorePage } from "@/components/store/pages";
import { getProductBySlug } from "@/lib/store/catalog-server";

type Props = { params: Promise<{ slug: string }> };
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://vsalemart.com";

async function load(slug: string) {
  try {
    return { product: await getProductBySlug(decodeURIComponent(slug)), failed: false };
  } catch {
    // The client component retries through the public catalog API.
    return { product: undefined, failed: true };
  }
}
const summary = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 155);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const { product } = await load(slug);
  if (!product) return { title: "รายละเอียดสินค้า" };
  const description =
    summary(product.description ?? "") ||
    `${product.name} ราคา ${Number(product.price).toLocaleString("th-TH")} บาท สั่งซื้อออนไลน์ที่ VSaleMart`;
  const path = "/products/" + encodeURIComponent(product.slug);
  return {
    title: product.name,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      url: path,
      title: product.name,
      description,
      images: product.cover_image ? [{ url: product.cover_image, alt: product.name }] : undefined,
    },
  };
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const { product, failed } = await load(slug);
  if (product === null) notFound();
  const path = "/products/" + slug;
  if (!product || failed) return <StorePage key={path} path={path} />;
  const url = siteUrl + "/products/" + encodeURIComponent(product.slug);
  const category = Array.isArray(product.categories) ? product.categories[0] : product.categories;
  const variants: { price: number | string; stock: number }[] = product.product_variants ?? [];
  const prices = variants.length ? variants.map((v) => Number(v.price)) : [Number(product.price)];
  const inStock = variants.length ? variants.some((v) => v.stock > 0) : product.stock > 0;
  const structured = [
    {
      "@context": "https://schema.org",
      "@type": "Product",
      name: product.name,
      description: summary(product.description ?? "") || undefined,
      image: product.cover_image || undefined,
      sku: product.parent_sku || undefined,
      category: category?.name,
      ...(product.rating && product.review_count > 0
        ? {
            aggregateRating: {
              "@type": "AggregateRating",
              ratingValue: Number(product.rating),
              reviewCount: product.review_count,
            },
          }
        : {}),
      offers: {
        "@type": variants.length > 1 ? "AggregateOffer" : "Offer",
        url,
        priceCurrency: "THB",
        ...(variants.length > 1
          ? { lowPrice: Math.min(...prices), highPrice: Math.max(...prices), offerCount: variants.length }
          : { price: prices[0] }),
        availability: inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "หน้าร้าน", item: siteUrl },
        { "@type": "ListItem", position: 2, name: "สินค้าทั้งหมด", item: siteUrl + "/products" },
        ...(category
          ? [{ "@type": "ListItem", position: 3, name: category.name, item: siteUrl + "/products?category=" + category.slug }]
          : []),
        { "@type": "ListItem", position: category ? 4 : 3, name: product.name, item: url },
      ],
    },
  ];
  return (
    <>
      <script
        type="application/ld+json"
        // "<" is escaped so catalog text can never close the script element.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replace(/</g, "\\u003c") }}
      />
      <StorePage key={path} path={path} initialProduct={product} />
    </>
  );
}
