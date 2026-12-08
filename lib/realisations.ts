import type { Realisation } from "@/types/realisation";

/**
 * Une fiche réalisation n'est proposée à Google (sitemap + index) que
 * lorsqu'elle comporte au moins une photo du chantier. Sans photo, le
 * texte seul est trop proche d'une fiche à l'autre et Google le classe
 * en « Détectée, actuellement non indexée », ce qui pénalise
 * l'exploration du reste du site.
 */
export function isIndexable(realisation: Pick<Realisation, "image">): boolean {
  return Boolean(realisation.image && realisation.image.trim());
}
