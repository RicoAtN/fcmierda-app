"use client";

import React, { useState, useRef } from "react";
import Link from "next/link";
import { robotoSlab, montserrat } from "@/lib/fonts";

type GuideRole = "viewers" | "players" | "captains";

interface GuideStep {
  icon: string;
  title: string;
  badge: string;
  summary: string;
  bullets: string[];
  href?: string;
  linkLabel?: string;
}

interface RoleConfig {
  id: GuideRole;
  tabLabel: string;
  shortLabel: string;
  icon: string;
  accentBg: string;
  accentBorder: string;
  hoverBorder: string;
  accentText: string;
  badgeClass: string;
  headline: string;
  intro: string;
  steps: GuideStep[];
}

const ROLE_ORDER: GuideRole[] = ["viewers", "players", "captains"];

const ROLE_CONFIGS: Record<GuideRole, RoleConfig> = {
  viewers: {
    id: "viewers",
    tabLabel: "Kijkers & Supporters",
    shortLabel: "Kijkers",
    icon: "👀",
    accentBg: "bg-emerald-600",
    accentBorder: "border-emerald-500/40",
    hoverBorder: "hover:border-emerald-500/50",
    accentText: "text-emerald-300",
    badgeClass: "bg-emerald-950/80 border-emerald-500/40 text-emerald-300",
    headline: "Welkom supporter! Zo volg je FC Mierda op de voet",
    intro:
      "Of je nu langs de lijn staat of vanaf de bank meekijkt: hier vind je direct wanneer we spelen, wat de uitslagen zijn en wie de sterren van de avond waren.",
    steps: [
      {
        icon: "🏠",
        title: "Home & Recente Vorm",
        badge: "Startpagina",
        summary:
          "Op de homepagina zie je in één oogopslag de eerstvolgende wedstrijd, onze recente vorm (W/D/L van de laatste 5 duels), de prijzenkast en onze sponsors.",
        bullets: [
          "Klik op de Next Fixture-kaart om direct naar de volledige wedstrijddetails te gaan.",
          "Met de luidspreker-knop linksboven kun je de clubmuziek aan- of uitzetten.",
        ],
        href: "/",
        linkLabel: "Naar Home →",
      },
      {
        icon: "📅",
        title: "Fixtures & Matchday Info",
        badge: "Programma",
        summary:
          "Bekijk datum, aftraptijd, verzameltijd (altijd 30 minuten voor aftrap), de onderlinge historie (H2H) tegen de tegenstander en wie er aanwezig zijn.",
        bullets: [
          "Klik op de locatie-knop om het adres direct in Google Maps te openen.",
          "Staat er TBD? Dan wachten we nog op het definitieve schema van Powerleague.",
        ],
        href: "/fixtures",
        linkLabel: "Bekijk Fixtures →",
      },
      {
        icon: "⚽",
        title: "Results & Wedstrijdverslagen",
        badge: "Uitslagen",
        summary:
          "Alle gespeelde wedstrijden met eindstand, doelpuntenmakers, assists, Man of the Match, korte samenvatting en YouTube-highlights.",
        bullets: [
          "Filter per competitie of bekijk onze historische balans tegen specifieke tegenstanders.",
          "Klik op een speler bij een doelpunt of MOTM om direct zijn profiel te bekijken.",
        ],
        href: "/results",
        linkLabel: "Bekijk Results →",
      },
      {
        icon: "👥",
        title: "Selectie & Statistieken",
        badge: "Team & Stats",
        summary:
          "Leer alle spelers kennen via hun persoonlijke spelerskaart en volg de topscorers, assistkoningen en clean sheets.",
        bullets: [
          "Op Team zie je rugnummers, callsigns, posities en bio's van de volledige selectie.",
          "Op Statistics kun je zowel All-Time als per losse competitie filteren.",
        ],
        href: "/team",
        linkLabel: "Ontmoet het Team →",
      },
      {
        icon: "🔔",
        title: "Gratis Push Meldingen",
        badge: "Matchday Alerts",
        summary:
          "Ontvang automatisch een melding op je telefoon of desktop zodra de nieuwe wedstrijd bekend is of wanneer een uitslag online staat.",
        bullets: [
          "Android & Desktop: klik op 'Notify Me / Set Notification' en sta meldingen toe.",
          "iPhone / iPad (Safari): tik eerst op Deel (⬆️) → 'Zet op beginscherm', open de app vanaf je homescreen en zet daarna meldingen aan.",
        ],
        href: "/fixtures",
        linkLabel: "Meldingen instellen →",
      },
    ],
  },
  players: {
    id: "players",
    tabLabel: "Spelers",
    shortLabel: "Spelers",
    icon: "⚽",
    accentBg: "bg-cyan-600",
    accentBorder: "border-cyan-500/40",
    hoverBorder: "hover:border-cyan-500/50",
    accentText: "text-cyan-300",
    badgeClass: "bg-cyan-950/80 border-cyan-500/40 text-cyan-300",
    headline: "Voor de selectie: binnen 10 seconden aangemeld voor matchday",
    intro:
      "Geen gedoe meer met eindeloze WhatsApp-lijstjes. Geef direct je beschikbaarheid door, check de verzameltijd en volg je eigen statistieken.",
    steps: [
      {
        icon: "📋",
        title: "1. Beschikbaarheid doorgeven",
        badge: "Elke week",
        summary:
          "Via de beschikbaarheidspagina geef je zonder admin-wachtwoord direct aan of je erbij bent voor de volgende wedstrijd.",
        bullets: [
          "Kies uit Present (aanwezig), Not sure (twijfel), Absent (afwezig) of Supporter / Coach.",
          "Klik onderaan op opslaan — de lijst op de Fixtures-pagina werkt direct live bij.",
        ],
        href: "/cms/nextgameplayeravailability",
        linkLabel: "Beschikbaarheid invullen →",
      },
      {
        icon: "🏥",
        title: "2. Langdurige afwezigheid (Blessure / Vakantie)",
        badge: "Automatisch onthouden",
        summary:
          "Ben je meerdere weken geblesseerd of in het buitenland? Selecteer dan een langdurige afwezigheidsstatus.",
        bullets: [
          "Je status blijft automatisch actief bij volgende wedstrijden — je hoeft dit niet elke week opnieuw in te vullen.",
          "Zodra je weer fit of terug bent, zet je jezelf gewoon weer op Present.",
        ],
        href: "/cms/nextgameplayeravailability",
        linkLabel: "Status bekijken →",
      },
      {
        icon: "🔄",
        title: "3. Invallers toevoegen",
        badge: "Gastspelers",
        summary:
          "Hebben we een invaller geregeld? Onderaan de beschikbaarheidslijst kun je eenvoudig gastspelers toevoegen.",
        bullets: [
          "Vul de naam van de invaller in en kies zijn status (meestal Present).",
          "Invallers verschijnen netjes mee in het totale spelersaantal op de Fixtures-pagina.",
        ],
        href: "/cms/nextgameplayeravailability",
        linkLabel: "Naar Invallers →",
      },
      {
        icon: "⏰",
        title: "4. Verzameltijd & Route checken",
        badge: "Matchday",
        summary:
          "Op de Fixtures-pagina staat de aftraptijd én automatisch de verzameltijd (30 minuten eerder) plus de opstelling per linie.",
        bullets: [
          "Spelers worden automatisch gegroepeerd op positie: Keeper (gk) → Verdediging (v) → Middenveld (m) → Aanval (a).",
          "Check de matchday note voor kleedkamer-, shirt- of extra instructies van de captain.",
        ],
        href: "/fixtures",
        linkLabel: "Check Matchday →",
      },
      {
        icon: "📊",
        title: "5. Je eigen stats & Man of the Match",
        badge: "Prestaties",
        summary:
          "Na elke wedstrijd worden gespeelde duels, goals, assists, clean sheets en MOTM-awards bijgewerkt.",
        bullets: [
          "Klik op je eigen naam in de Fixtures-lijst om direct naar jouw spelerskaart op /team te springen.",
          "Vergelijk jouw seizoen met het team via de filters op /statistics.",
        ],
        href: "/statistics",
        linkLabel: "Bekijk Statistieken →",
      },
    ],
  },
  captains: {
    id: "captains",
    tabLabel: "Team Captains & Admins",
    shortLabel: "Captains",
    icon: "👑",
    accentBg: "bg-amber-600",
    accentBorder: "border-amber-500/40",
    hoverBorder: "hover:border-amber-500/50",
    accentText: "text-amber-300",
    badgeClass: "bg-amber-950/80 border-amber-500/40 text-amber-300",
    headline: "Voor Team Captains: de wekelijkse flow in 2 simpele stappen",
    intro:
      "Het beheer (CMS) is speciaal ingericht rond de twee acties die je elke week doet: de aankomende wedstrijd instellen en na afloop de uitslag plaatsen.",
    steps: [
      {
        icon: "🔐",
        title: "Inloggen & Snelmenu rechtsboven",
        badge: "Toegang",
        summary:
          "Klik rechtsboven in de menubalk op het admin-icoon om in te loggen. Eenmaal ingelogd staan de twee belangrijkste acties altijd bovenaan in het uitklapmenu.",
        bullets: [
          "Via het menu rechtsboven spring je vanaf elke pagina direct naar Stap 1 of Stap 2.",
          "Op de Club Management Hub (/cms) staan de twee weekacties groot uitgelicht en het overige beheer rustig ingeklapt.",
        ],
        href: "/cms",
        linkLabel: "Open Admin Hub →",
      },
      {
        icon: "📅",
        title: "Stap 1 · Voor de wedstrijd: Volgende Wedstrijd instellen",
        badge: "Wekelijkse taak 1",
        summary:
          "Vul de datum, aftraptijd en tegenstander in, of zet onderdelen apart op TBD als het definitieve schema nog ontbreekt.",
        bullets: [
          "Zowel Datum, Aftraptijd als Tegenstander kunnen afzonderlijk op 'Unknown (TBD)' worden gezet (of in 1 klik via 'Set All to TBD').",
          "Vink 'Reset player availability' aan bij een nieuwe speelronde (langdurig afwezigen blijven automatisch staan).",
          "Vink 'Broadcast Push Notification' aan om het hele team en supporters direct een melding te sturen.",
        ],
        href: "/cms/nextgamedetails",
        linkLabel: "Wedstrijd instellen →",
      },
      {
        icon: "⚽",
        title: "Stap 2 · Na de wedstrijd: Uitslag & Verslag plaatsen",
        badge: "Wekelijkse taak 2",
        summary:
          "Kies de eindstand, vul doelpuntenmakers, assists, Man of the Match en een kort wedstrijdverslag in — en sla op.",
        bullets: [
          "De aanmeldingen van de gespeelde wedstrijd worden automatisch vooraf ingevuld.",
          "De optie 'Zet volgende wedstrijd automatisch op TBD' staat standaard aan: na het opslaan springt /fixtures direct netjes naar TBD (tegenstander, datum & tijd onbekend) en wordt de opkomst opgeschoond.",
          "Moet je later een YouTube-link of scorer aanpassen? Onderaan dezelfde pagina bewerk je elke eerdere uitslag.",
        ],
        href: "/cms/postmatchresult",
        linkLabel: "Uitslag invoeren →",
      },
      {
        icon: "🧰",
        title: "Overig Beheer (Seizoen & Club)",
        badge: "Minder vaak nodig",
        summary:
          "Voor taken die je maar eens per paar weken of per seizoen doet — netjes onder 'Overig Beheer' in het menu en de CMS Hub.",
        bullets: [
          "Team & Spelers (/cms/teammanagement): nieuwe spelers toevoegen, rugnummers, posities, foto's en bio's aanpassen.",
          "Competities (/cms/competition): nieuw seizoen aanmaken, tegenstanders toevoegen en de Powerleague-standlink instellen.",
          "Sponsors (/cms/sponsors): sponsorlogo's en links beheren.",
        ],
        href: "/cms",
        linkLabel: "Naar Overig Beheer →",
      },
      {
        icon: "📈",
        title: "Analytics, Audit Logs & Cloud Monitor",
        badge: "Inzicht & Limieten",
        summary:
          "Bekijk bezoekersaantallen, push-abonnees, beheerderslogs en live Neon + Vercel Free Tier verbruik op één plek.",
        bullets: [
          "Tab 'Cloud & Resources' toont live je Neon Compute, Network Transfer, Storage en Vercel Blob/Hobby verbruik met een 'Live vernieuwen'-knop.",
          "Zo zie je altijd op tijd hoeveel gratis capaciteit er nog over is binnen de Free Tier.",
        ],
        href: "/cms/analytics",
        linkLabel: "Open Analytics & Cloud →",
      },
    ],
  },
};

const QUICK_FAQS = [
  {
    q: "Waarom staat er 'TBD' bij de volgende wedstrijd?",
    a: "Zodra een gespeelde wedstrijduitslag is ingevoerd, zet het systeem de aankomende wedstrijd automatisch op TBD (tegenstander, datum en aftraptijd onbekend) totdat het nieuwe speelschema bekend is en door de captain is ingevuld.",
  },
  {
    q: "Hoe ontvang ik push-meldingen op mijn iPhone?",
    a: "Apple ondersteunt web push-notificaties alleen vanuit een app op je beginscherm. Open fcmierda.nl in Safari, tik op de Deel-knop (⬆️), kies 'Zet op beginscherm', open FC Mierda vanaf dat nieuwe icoontje en tik daarna op 'Yes, notify me'.",
  },
  {
    q: "Heb ik een admin-account nodig om mijn aanwezigheid door te geven?",
    a: "Nee! De pagina voor spelersbeschikbaarheid (/cms/nextgameplayeravailability) is direct toegankelijk voor alle spelers zonder in te loggen.",
  },
  {
    q: "Hoe laat verzamelen we voor een wedstrijd?",
    a: "Op de Fixtures-pagina berekent de website de verzameltijd ('Gathering') automatisch op 30 minuten vóór de aftraptijd.",
  },
];

export default function GuideClient() {
  const [activeRole, setActiveRole] = useState<GuideRole>("viewers");
  const tabRefs = useRef<Record<GuideRole, HTMLButtonElement | null>>({
    viewers: null,
    players: null,
    captains: null,
  });

  const selectRole = (role: GuideRole, shouldFocus = false) => {
    setActiveRole(role);
    const el = tabRefs.current[role];
    if (el) {
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
      if (shouldFocus) el.focus();
    }
  };

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    current: GuideRole
  ) => {
    const idx = ROLE_ORDER.indexOf(current);
    if (e.key === "ArrowRight") {
      e.preventDefault();
      selectRole(ROLE_ORDER[(idx + 1) % ROLE_ORDER.length], true);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      selectRole(ROLE_ORDER[(idx - 1 + ROLE_ORDER.length) % ROLE_ORDER.length], true);
    } else if (e.key === "Home") {
      e.preventDefault();
      selectRole(ROLE_ORDER[0], true);
    } else if (e.key === "End") {
      e.preventDefault();
      selectRole(ROLE_ORDER[ROLE_ORDER.length - 1], true);
    }
  };

  const activeConfig = ROLE_CONFIGS[activeRole];

  return (
    <div className={`w-full max-w-4xl flex flex-col gap-7 ${montserrat.className}`}>
      {/* Hero Header */}
      <div className="text-center max-w-2xl mx-auto">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/80 border border-emerald-500/35 text-emerald-300 text-[11px] font-bold uppercase tracking-widest mb-3">
          <span>📖</span>
          <span>Website Handleiding</span>
        </span>
        <h1
          className={`text-3xl sm:text-5xl font-extrabold tracking-tight text-white mb-3 drop-shadow-[0_4px_16px_rgba(0,0,0,0.85)] ${robotoSlab.className}`}
        >
          Hoe werkt FC Mierda?
        </h1>
        <p className="text-sm sm:text-base text-gray-300 leading-relaxed">
          Kies hieronder jouw rol om direct te zien hoe alle onderdelen van de website werken — van wedstrijden volgen tot beschikbaarheid doorgeven en het CMS beheren.
        </p>
      </div>

      {/* Role Selector Tablist (Single non-wrapping row, accessible keyboard & screen-reader support) */}
      <div className="w-full flex items-center justify-center">
        <div
          role="tablist"
          aria-label="Kies je rol voor de handleiding"
          className="flex p-1.5 rounded-2xl bg-gray-950/90 border border-gray-800 shadow-xl backdrop-blur-md max-w-full overflow-x-auto hide-scrollbar gap-1.5"
        >
          {ROLE_ORDER.map((roleId) => {
            const cfg = ROLE_CONFIGS[roleId];
            const isSelected = activeRole === roleId;
            return (
              <button
                key={roleId}
                ref={(el) => {
                  tabRefs.current[roleId] = el;
                }}
                id={`guide-tab-${roleId}`}
                role="tab"
                type="button"
                aria-selected={isSelected}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => selectRole(roleId)}
                onKeyDown={(e) => handleTabKeyDown(e, roleId)}
                className={`analytics-tab flex-none flex items-center gap-2 px-3.5 sm:px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-colors cursor-pointer whitespace-nowrap ${
                  isSelected
                    ? `${cfg.accentBg} text-white shadow-lg`
                    : "text-gray-400 hover:text-white hover:bg-gray-900/70"
                }`}
              >
                <span className="text-base" aria-hidden="true">
                  {cfg.icon}
                </span>
                <span className="hidden sm:inline">{cfg.tabLabel}</span>
                <span className="sm:hidden">{cfg.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Role Guide Panel */}
      <section
        role="tabpanel"
        aria-labelledby={`guide-tab-${activeRole}`}
        className="w-full space-y-5"
      >
        {/* Role Intro Banner */}
        <div
          className={`p-5 sm:p-6 rounded-2xl bg-gray-950/85 border ${activeConfig.accentBorder} shadow-xl`}
        >
          <div className="flex items-start gap-3.5">
            <span
              className="w-11 h-11 rounded-2xl bg-black/50 border border-gray-800 flex items-center justify-center text-2xl shrink-0"
              aria-hidden="true"
            >
              {activeConfig.icon}
            </span>
            <div>
              <h2
                className={`text-lg sm:text-2xl font-bold text-white ${robotoSlab.className}`}
              >
                {activeConfig.headline}
              </h2>
              <p className="text-xs sm:text-sm text-gray-300 mt-1 leading-relaxed">
                {activeConfig.intro}
              </p>
            </div>
          </div>
        </div>

        {/* Step Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {activeConfig.steps.map((step, idx) => (
            <article
              key={step.title}
              className={`rounded-2xl p-5 bg-gray-950/80 border border-gray-800 ${activeConfig.hoverBorder} shadow-lg flex flex-col justify-between gap-4 transition-colors ${
                idx === activeConfig.steps.length - 1 &&
                activeConfig.steps.length % 2 === 1
                  ? "md:col-span-2"
                  : ""
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="w-10 h-10 rounded-xl bg-black/60 border border-gray-800 flex items-center justify-center text-xl shrink-0"
                    aria-hidden="true"
                  >
                    {step.icon}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wider ${activeConfig.badgeClass}`}
                  >
                    {step.badge}
                  </span>
                </div>

                <div>
                  <h3
                    className={`text-base sm:text-lg font-bold text-white ${robotoSlab.className}`}
                  >
                    {step.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-gray-300 mt-1 leading-relaxed">
                    {step.summary}
                  </p>
                </div>

                <ul className="space-y-1.5 pt-1">
                  {step.bullets.map((b, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2 text-xs text-gray-300/95 leading-relaxed"
                    >
                      <span
                        className={`mt-1 w-1.5 h-1.5 rounded-full shrink-0 ${activeConfig.accentBg}`}
                        aria-hidden="true"
                      />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {step.href && step.linkLabel && (
                <div className="pt-3 border-t border-gray-800/80">
                  <Link
                    href={step.href}
                    className={`inline-flex items-center gap-1.5 text-xs font-bold ${activeConfig.accentText} hover:text-white transition-colors`}
                  >
                    <span>{step.linkLabel}</span>
                  </Link>
                </div>
              )}
            </article>
          ))}
        </div>
      </section>

      {/* Collapsible Quick FAQ (native <details> for low visual noise) */}
      <section aria-label="Veelgestelde vragen" className="w-full space-y-2.5 pt-2">
        <h2
          className={`text-lg sm:text-xl font-bold text-white px-1 ${robotoSlab.className}`}
        >
          ❓ Veelgestelde vragen
        </h2>
        <div className="space-y-2">
          {QUICK_FAQS.map((item) => (
            <details
              key={item.q}
              className="group rounded-xl bg-gray-950/75 border border-gray-800 overflow-hidden"
            >
              <summary className="list-none cursor-pointer px-4 py-3.5 flex items-center justify-between gap-3 text-xs sm:text-sm font-bold text-gray-100 hover:bg-gray-900/60 transition-colors select-none">
                <span>{item.q}</span>
                <span
                  className="text-gray-400 transition-transform duration-200 group-open:rotate-180 shrink-0"
                  aria-hidden="true"
                >
                  ▾
                </span>
              </summary>
              <div className="px-4 pb-4 pt-1 text-xs sm:text-sm text-gray-300 leading-relaxed border-t border-gray-800/60">
                {item.a}
              </div>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
