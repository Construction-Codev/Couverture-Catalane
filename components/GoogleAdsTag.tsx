"use client";

import Script from "next/script";
import { useEffect } from "react";

import {
  type ConsentValue,
  clearAdsCookies,
  onConsentChange,
  readConsent,
} from "@/lib/consent";
import { GOOGLE_ADS_IDS } from "@/lib/conversions";
import { GA4_MEASUREMENT_ID, setGA4Active } from "@/lib/ga4";

const DENIED = {
  ad_storage: "denied",
  ad_user_data: "denied",
  ad_personalization: "denied",
  analytics_storage: "denied",
} as const;

const GRANTED = {
  ad_storage: "granted",
  ad_user_data: "granted",
  ad_personalization: "granted",
  analytics_storage: "granted",
} as const;

/**
 * Prépare la file gtag avec le Consent Mode v2 en mode avancé : refus par
 * défaut, puis accord seulement s'il est enregistré. Exécuté une seule fois,
 * juste avant le chargement de gtag.js (qui traite ensuite la file dans l'ordre).
 * Sans accord, Google Ads ne lit ni ne dépose aucun cookie et ne reçoit que des
 * signaux sans cookie, qui lui servent à modéliser les conversions.
 */
function initGtag(granted: boolean) {
  if (window.gtag) return;

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    // gtag.js attend l'objet `arguments`, pas un tableau.
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };

  window.gtag("consent", "default", DENIED);
  window.gtag("set", "ads_data_redaction", true);
  // Sans cookie, le gclid reste dans les liens internes jusqu'à la conversion.
  window.gtag("set", "url_passthrough", true);
  if (granted) window.gtag("consent", "update", GRANTED);
  window.gtag("js", new Date());
  // Les deux comptes Google Ads partagent la même balise gtag.js.
  for (const id of GOOGLE_ADS_IDS) {
    window.gtag("config", id);
  }
  // GA4 (mesure d'audience) seulement après accord : voir configureGA4.
  if (granted) configureGA4();
}

let ga4Configured = false;

/** GA4 partage la même balise ; pages vues envoyées par GA4PageViews (navigation Next.js). */
function configureGA4() {
  if (ga4Configured || !GA4_MEASUREMENT_ID || !window.gtag) return;
  window.gtag("config", GA4_MEASUREMENT_ID, { send_page_view: false });
  ga4Configured = true;
}

/** Supprime les cookies Google Analytics (_ga, _ga_*) lors d'un retrait du consentement. */
function clearAnalyticsCookies() {
  const names = document.cookie
    .split(";")
    .map((cookie) => cookie.split("=")[0]?.trim())
    .filter((name): name is string => !!name && (name === "_ga" || name.startsWith("_ga_") || name === "_gid"));
  const host = window.location.hostname;
  const parts = host.split(".");
  const domains = new Set(["", host, `.${host}`]);
  if (parts.length >= 2) domains.add(`.${parts.slice(-2).join(".")}`);
  for (const name of names) {
    for (const domain of domains) {
      document.cookie = `${name}=; Max-Age=0; path=/${domain ? `; domain=${domain}` : ""}`;
    }
  }
}

/*
 * Balise Google Ads (gtag.js) en mode de consentement avancé : chargée dès
 * l'arrivée, une seule fois par visite, avec les consentements « refusé »
 * tant que le visiteur n'a pas accepté. Aucune conversion n'est déclenchée
 * au chargement des pages.
 */
export default function GoogleAdsTag() {
  useEffect(() => {
    const apply = (value: ConsentValue | null) => {
      if (value === "granted") {
        if (window.gtag) {
          window.gtag("consent", "update", GRANTED);
          configureGA4();
        } else {
          initGtag(true);
        }
        setGA4Active(true);
        return;
      }

      // Retrait du consentement : gtag.js déjà chargé passe en mode
      // refusé (plus de cookie lu ni écrit) et ses cookies sont supprimés.
      if (window.gtag) {
        window.gtag("consent", "update", DENIED);
      }
      setGA4Active(false);
      clearAdsCookies();
      clearAnalyticsCookies();
    };

    const stored = readConsent();
    if (stored === "granted") {
      apply(stored);
    } else {
      initGtag(false);
    }

    return onConsentChange(apply);
  }, []);

  return (
    <Script
      id="google-ads-gtag"
      src={`https://www.googletagmanager.com/gtag/js?id=${GOOGLE_ADS_IDS[0]}`}
      strategy="afterInteractive"
    />
  );
}
