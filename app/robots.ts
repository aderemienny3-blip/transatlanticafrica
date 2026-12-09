import type { MetadataRoute } from "next"

const siteUrl = "https://transatlanticafrica.vercel.app"

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/studio", "/api", "/account"],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
  }
}
