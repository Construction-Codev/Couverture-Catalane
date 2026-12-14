import type { MetadataRoute } from "next";
import { articles } from "@/data/articles";
import { remoteArticles } from "@/lib/codev-os";
import realisationsData from "@/data/realisations.json";
import { isIndexable } from "@/lib/realisations";
import type { Realisation } from "@/types/realisation";

const realisations = (realisationsData as Realisation[]).filter(isIndexable);

import { SITE_URL as BASE_URL } from "@/lib/seo";

export const revalidate = 900;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const remote = (await remoteArticles()).filter(
    (article) => !articles.some((local) => local.slug === article.slug)
  );

  const routes = [
    "",
    "/a-propos",
    "/couverture",
    "/reparations",
    "/fuites",
    "/zinguerie",
    "/nettoyage",
    "/charpente",
    "/realisations",
    "/conseils",
    "/contact",
  ];

  const staticPages: MetadataRoute.Sitemap = routes.map((route) => ({
    url: `${BASE_URL}${route}`,
  }));

  const articlePages: MetadataRoute.Sitemap = [...remote, ...articles].map((article) => ({
    url: `${BASE_URL}/conseils/${article.slug}`,
    lastModified: article.updatedAt || article.publishedAt,
  }));

  const realisationPages: MetadataRoute.Sitemap = realisations.map(
    (realisation) => ({
      url: `${BASE_URL}/realisations/${realisation.slug}`,
      ...(realisation.date ? { lastModified: realisation.date } : {}),
    })
  );

  return [
    ...staticPages,
    ...articlePages,
    ...realisationPages,
  ];
}