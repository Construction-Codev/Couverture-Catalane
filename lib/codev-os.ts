import type { Article, ArticleQuestion, ArticleSection } from "@/types/articles";

/**
 * Liaison avec CODE-V OS (l'outil de l'agence) : les articles publiés par l'Agent Blog
 * s'ajoutent aux conseils du site (/conseils), à côté des articles de data/articles.ts.
 *
 * Tout est facultatif : si CODE-V OS ne répond pas, la page affiche seulement les articles du site.
 */

const CLIENT_ID = "0f430bd9-d0f7-4663-bfaa-5ce360cb4a86";
export const CODEV_BLOG_URL =
  process.env.CODEV_BLOG_URL ?? `https://os.code-v.fr/api/public/blog/${CLIENT_ID}`;
const TIMEOUT_MS = 5000;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CATEGORY = "Conseil toiture";

type RemoteArticle = {
  slug: string;
  title: string;
  description?: string | null;
  excerpt?: string | null;
  service?: string | null;
  image?: { url: string; alt?: string } | null;
  publishedAt: string;
  updatedAt?: string;
  readingMinutes?: number;
  markdown?: string;
};

/** Prestation du site la plus proche de l'article (lien « En savoir plus »). */
const SERVICES: { test: RegExp; label: string; href: string }[] = [
  { test: /fuite|infiltration/i, label: "Fuite de toiture", href: "/fuites" },
  { test: /d[ée]mouss|nettoy|hydrofuge/i, label: "Nettoyage et démoussage de toiture", href: "/nettoyage" },
  { test: /zingu|goutti[èe]re/i, label: "Zinguerie", href: "/zinguerie" },
  { test: /charpent/i, label: "Charpente", href: "/charpente" },
  { test: /r[ée]par/i, label: "Réparation de toiture", href: "/reparations" },
];
const DEFAULT_SERVICE = { label: "Travaux de couverture", href: "/couverture" };

function relatedService(text: string) {
  const found = SERVICES.find((service) => service.test.test(text));
  return found ? { label: found.label, href: found.href } : DEFAULT_SERVICE;
}

const clean = (text: string) =>
  text.replace(/\*\*|__/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim();

/**
 * Markdown de l'Agent Blog → introduction, sections (titre, paragraphes, puces) et questions fréquentes
 * du rendu des conseils. Sous « ## Questions fréquentes », chaque « ### » devient une question ; ce qui suit
 * la dernière réponse forme une section « En résumé ». Le titre principal, les images et le HTML sont écartés.
 */
export function markdownToArticleBody(markdown: string): {
  intro: string[];
  sections: ArticleSection[];
  questions: ArticleQuestion[];
} {
  const intro: string[] = [];
  const sections: ArticleSection[] = [];
  const questions: ArticleQuestion[] = [];
  const closing: string[] = [];
  let paragraph: string[] = [];
  let inFaq = false;
  const current = () => sections[sections.length - 1];
  const flush = () => {
    if (!paragraph.length) return;
    const text = clean(paragraph.join(" "));
    paragraph = [];
    if (!text) return;
    if (inFaq) {
      const last = questions[questions.length - 1];
      if (last && !last.answer) last.answer = text;
      else closing.push(text);
    } else if (current()) current().paragraphs.push(text);
    else intro.push(text);
  };
  for (const raw of markdown.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line || /^!\[/.test(line) || /^</.test(line) || /^(-{3,}|\*{3,})$/.test(line)) {
      flush();
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      flush();
      const title = clean(heading[2]);
      if (heading[1].length === 1) continue;
      if (heading[1].length === 2) {
        inFaq = /^questions?\s+fr[ée]quentes|^faq\b/i.test(title);
        if (!inFaq) sections.push({ title, paragraphs: [] });
      } else if (inFaq) questions.push({ question: title, answer: "" });
      else sections.push({ title, paragraphs: [] });
      continue;
    }
    const item = line.match(/^(?:[-*+]|\d+[.)])\s+(.+)$/);
    if (item && !inFaq) {
      flush();
      if (!current()) sections.push({ title: "", paragraphs: [] });
      (current().bullets ??= []).push(clean(item[1]));
      continue;
    }
    paragraph.push((item ? item[1] : line).replace(/^>\s?/, ""));
  }
  flush();
  // Puces placées avant le premier intertitre : elles rejoignent l'introduction.
  if (sections[0] && !sections[0].title) {
    const first = sections.shift()!;
    intro.push(...first.paragraphs, ...(first.bullets ?? []).map((bullet) => `• ${bullet}`));
  }
  if (closing.length) sections.push({ title: "En résumé", paragraphs: closing });
  return { intro, sections, questions: questions.filter((item) => item.answer) };
}

const day = (iso?: string) => (iso && !Number.isNaN(Date.parse(iso)) ? new Date(iso).toISOString().slice(0, 10) : "");

function toArticle(remote: RemoteArticle): Article | null {
  if (!remote?.slug || !SLUG.test(remote.slug) || !remote.title) return null;
  const publishedAt = day(remote.publishedAt);
  if (!publishedAt) return null;
  const body = remote.markdown
    ? markdownToArticleBody(remote.markdown)
    : { intro: [], sections: [], questions: [] };
  return {
    slug: remote.slug,
    title: remote.title,
    description: remote.description || remote.excerpt || "",
    category: CATEGORY,
    publishedAt,
    updatedAt: day(remote.updatedAt) || undefined,
    readingTime: `${Math.max(1, remote.readingMinutes ?? 1)} min`,
    image: remote.image?.url || undefined,
    intro: body.intro,
    sections: body.sections,
    questions: body.questions,
    relatedService: relatedService(`${remote.service ?? ""} ${remote.title}`),
  };
}

async function getJson(url: string): Promise<unknown> {
  try {
    const response = await fetch(url, { next: { revalidate: 900 }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

/** Articles publiés par l'Agent Blog (liste, sans contenu). Liste vide si CODE-V OS ne répond pas. */
export async function remoteArticles(): Promise<Article[]> {
  const data = (await getJson(`${CODEV_BLOG_URL}?limit=50`)) as { articles?: RemoteArticle[] } | null;
  return (data?.articles ?? []).map(toArticle).filter((article): article is Article => article !== null);
}

/** Un article publié par l'Agent Blog, avec son contenu ; null s'il n'existe pas. */
export async function remoteArticle(slug: string): Promise<Article | null> {
  if (!SLUG.test(slug) || slug.length > 90) return null;
  const data = (await getJson(`${CODEV_BLOG_URL}/${slug}`)) as { article?: RemoteArticle } | null;
  const article = data?.article ? toArticle(data.article) : null;
  return article && (article.sections.length || article.intro.length) ? article : null;
}

/** Image absolue (photo de l'Agent Blog) ou relative au site (photos du dossier public). */
export const absoluteImage = (image: string, siteUrl: string) => (/^https?:\/\//.test(image) ? image : `${siteUrl}${image}`);
