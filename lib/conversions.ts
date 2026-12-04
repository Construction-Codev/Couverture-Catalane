import { track } from "@vercel/analytics";

/*
 * Actions de conversion Google Ads. Le compte Couverture Catalane utilise
 * le suivi des conversions du compte administrateur Codev (AW-18366446985) :
 * les deux actions doivent donc appartenir à ce compte, sinon elles ne sont
 * ni comptées dans la campagne ni utilisées pour l'optimisation.
 *  - « Lead par téléphone » (objectif Leads par téléphone)
 *  - « Formulaire de devis (site) » (objectif Envois de formulaires de lead)
 */
const ADS_PHONE_CONVERSION = "AW-18366446985/yGpHCMjW0docEIn75rVE";
const ADS_FORM_CONVERSION = "AW-18366446985/TeJ3CJC44qQdEIn75rVE";

/** Comptes à configurer dans gtag.js (dédoublonnés : une seule balise). */
export const GOOGLE_ADS_IDS = [
  ...new Set([
    ADS_PHONE_CONVERSION.split("/")[0],
    ADS_FORM_CONVERSION.split("/")[0],
  ]),
];

const PHONE_SENT_KEY = "cc-ads-phone-sent";
let phoneSentInMemory = false;

type Gtag = (...args: unknown[]) => void;

declare global {
  interface Window {
    gtag?: Gtag;
    dataLayer?: unknown[];
  }
}

function sendAdsConversion(params: Record<string, unknown>) {
  // Mode de consentement avancé : la conversion part dès que la balise est
  // chargée. Sans accord aux cookies publicitaires, gtag l'envoie sans cookie
  // (Google la modélise) ; aucune donnée saisie n'est jamais transmise.
  if (!window.gtag) return false;

  window.gtag("event", "conversion", params);
  return true;
}

/*
 * Un appel = un prospect : une seule conversion téléphone par visite,
 * même si le visiteur clique plusieurs fois sur un numéro.
 */
function phoneConversionAlreadySent() {
  try {
    return window.sessionStorage.getItem(PHONE_SENT_KEY) === "1";
  } catch {
    return phoneSentInMemory;
  }
}

function markPhoneConversionSent() {
  phoneSentInMemory = true;
  try {
    window.sessionStorage.setItem(PHONE_SENT_KEY, "1");
  } catch {
    // Stockage indisponible : la mémoire de la page suffit.
  }
}

function uniqueId() {
  try {
    return window.crypto.randomUUID();
  } catch {
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
}

/** Clic sur un numéro de téléphone (Vercel Analytics + conversion Google Ads). */
export function trackPhoneClick(source: string) {
  track("clic_telephone", { source });

  if (phoneConversionAlreadySent()) return;

  if (sendAdsConversion({ send_to: ADS_PHONE_CONVERSION })) {
    markPhoneConversionSent();
  }
}

/** Clic vers la page de devis (Vercel Analytics uniquement). */
export function trackQuoteClick(source: string) {
  track("clic_devis", { source });
}

/**
 * Demande réellement transmise par le serveur (Vercel Analytics +
 * conversion Google Ads). `transactionId` : identifiant de l'e-mail
 * envoyé, qui permet à Google Ads d'ignorer un éventuel doublon.
 */
export function trackFormSuccess(source: string, transactionId?: string) {
  track("devis_envoye", { source });

  sendAdsConversion({
    send_to: ADS_FORM_CONVERSION,
    value: 1.0,
    currency: "EUR",
    transaction_id: transactionId || uniqueId(),
  });
}
