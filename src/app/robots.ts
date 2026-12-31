import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/login", "/signup", "/forgot-password", "/help", "/privacy", "/terms"],
        disallow: [
          "/workspace/",
          "/dashboard",
          "/settings/",
          "/onboarding",
          "/invite/",
          "/launch",
          "/offline",
          "/share-target",
          "/api/",
          "/_next/",
        ],
      },
    ],
    sitemap: `${siteConfig.url}/sitemap.xml`,
    host: siteConfig.url,
  };
}
