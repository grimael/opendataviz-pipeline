import type { APIRoute } from "astro";
import countries from "../../public/data/countries.json";

export const prerender = true;

export const GET: APIRoute = ({ site }) => {
  const base = (site ?? new URL("https://opendataviz-dashboard.onrender.com")).origin;
  const staticPages = [
    { path: "/", priority: "1.0", changefreq: "daily" },
    { path: "/marketplace/", priority: "0.9", changefreq: "weekly" },
    { path: "/api-reference/", priority: "0.9", changefreq: "weekly" },
    { path: "/api-docs/", priority: "0.8", changefreq: "weekly" },
    { path: "/statistiques/", priority: "0.8", changefreq: "weekly" },
    { path: "/resources/", priority: "0.7", changefreq: "monthly" },
  ];

  const urls = [
    ...staticPages.map(
      (page) => `  <url>
    <loc>${base}${page.path}</loc>
    <changefreq>${page.changefreq}</changefreq>
    <priority>${page.priority}</priority>
  </url>`,
    ),
    ...countries.map(
      (country) => `  <url>
    <loc>${base}/country/${country.iso3}/</loc>
    <changefreq>weekly</changefreq>
    <priority>0.6</priority>
  </url>`,
    ),
  ];

  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>`,
    { headers: { "Content-Type": "application/xml; charset=utf-8" } },
  );
};
