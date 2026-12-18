import type { MetadataRoute } from "next";

const base = process.env.NEXT_PUBLIC_SITE_URL ?? "https://vsalemart.com";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Private and transactional areas also carry a noindex meta tag.
      disallow: [
        "/api/",
        "/admin",
        "/account",
        "/checkout",
        "/cart",
        "/favorites",
        "/login",
        "/register",
        "/forgot-password",
        "/reset-password",
        "/quotes/",
        "/design-system",
      ],
    },
    sitemap: base + "/sitemap.xml",
  };
}
