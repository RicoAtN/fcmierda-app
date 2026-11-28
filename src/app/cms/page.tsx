"use client";

import { robotoSlab, montserrat } from "@/lib/fonts";
import Menu from "@/components/Menu";
import Footer from "@/components/Footer";
import Link from "next/link";

const SECONDARY_MODULES = [
  {
    title: "Spelersbeschikbaarheid",
    description: "Aanwezigheid per speler & langdurige afwezigheid",
    href: "/cms/nextgameplayeravailability",
    icon: "📋",
  },
  {
    title: "Team & Spelers",
    description: "Selectie, rugnummers, foto's & bio's",
    href: "/cms/teammanagement",
    icon: "👥",
  },
  {
    title: "Competities & Standen",
    description: "Seizoenen, tegenstanders & competitielink",
    href: "/cms/competition",
    icon: "🏆",
  },
  {
    title: "Sponsors & Partners",
    description: "Sponsorlogo's, badges & websites",
    href: "/cms/sponsors",
    icon: "🤝",
  },
  {
    title: "Analytics, Logs & Cloud",
    description: "Bezoekers, push-abonnees, Neon & Vercel verbruik",
    href: "/cms/analytics",
    icon: "📈",
  },
];

export default function CMSPage() {
  return (
    <div className="relative min-h-screen flex flex-col items-center w-full bg-gray-900 text-white overflow-x-hidden">
      <Menu />

      <main className="w-full flex-1 flex flex-col items-center pt-24 sm:pt-36 pb-16 sm:pb-20 px-3.5 sm:px-6">
        {/* Compact Intro Header */}
        <div className="max-w-3xl w-full text-center mb-8 sm:mb-10">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/80 border border-emerald-500/35 text-emerald-300 text-[11px] font-bold uppercase tracking-widest mb-3">
            <span>⚡</span>
            <span>Wekelijkse Matchday Flow</span>
          </span>
          <h1
            className={`text-3xl sm:text-5xl font-extrabold tracking-tight text-white mb-2.5 drop-shadow-[0_4px_16px_rgba(0,0,0,0.85)] ${robotoSlab.className}`}
          >
            Club Management Hub
          </h1>
          <p
            className={`text-sm sm:text-base text-gray-300 font-medium max-w-xl mx-auto leading-relaxed ${montserrat.className}`}
          >
            De twee belangrijkste acties van de week direct bovenaan: plan de aankomende wedstrijd of voer de gespeelde uitslag in.
          </p>
        </div>

        {/* PRIMARY SECTION: The 2 Most-Used Weekly Actions */}
        <section
          aria-label="Wekelijkse hoofdacties"
          className="max-w-4xl w-full grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 mb-8"
        >
          {/* Primary Action 1: Next Match */}
          <div className="relative rounded-3xl p-6 sm:p-7 bg-gradient-to-b from-emerald-950/60 via-gray-950/95 to-gray-950 border-2 border-emerald-500/50 hover:border-emerald-400 shadow-[0_12px_40px_rgba(16,185,129,0.14)] transition-all duration-300 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-4">
                <span className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 text-2xl shadow-inner">
                  📅
                </span>
                <span className="px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-extrabold uppercase tracking-wider">
                  Stap 1 · Voor de wedstrijd
                </span>
              </div>

              <h2
                className={`text-xl sm:text-2xl font-black text-white mb-2 ${robotoSlab.className}`}
              >
                Aankomende Wedstrijd
              </h2>
              <p
                className={`text-xs sm:text-sm text-gray-300 leading-relaxed mb-6 ${montserrat.className}`}
              >
                Vul de tegenstander, datum en aftraptijd in (of zet op TBD als het schema nog niet bekend is) en stuur eventueel direct een push-melding.
              </p>
            </div>

            <div className="space-y-2.5">
              <Link
                href="/cms/nextgamedetails"
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-lg shadow-emerald-950/60 transition-all hover:-translate-y-0.5"
              >
                <span>Wedstrijd plannen / wijzigen</span>
                <span aria-hidden="true">→</span>
              </Link>
              <Link
                href="/cms/nextgameplayeravailability"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-gray-900/90 hover:bg-gray-800 border border-gray-700/80 text-gray-200 hover:text-emerald-300 font-semibold text-xs transition-colors"
              >
                <span>📋</span>
                <span>Spelersbeschikbaarheid bijwerken</span>
              </Link>
            </div>
          </div>

          {/* Primary Action 2: Post Match Result */}
          <div className="relative rounded-3xl p-6 sm:p-7 bg-gradient-to-b from-amber-950/45 via-gray-950/95 to-gray-950 border-2 border-amber-500/45 hover:border-amber-400 shadow-[0_12px_40px_rgba(245,158,11,0.12)] transition-all duration-300 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-4">
                <span className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-400/40 text-2xl shadow-inner">
                  ⚽
                </span>
                <span className="px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] font-extrabold uppercase tracking-wider">
                  Stap 2 · Na de wedstrijd
                </span>
              </div>

              <h2
                className={`text-xl sm:text-2xl font-black text-white mb-2 ${robotoSlab.className}`}
              >
                Wedstrijduitslag Invoeren
              </h2>
              <p
                className={`text-xs sm:text-sm text-gray-300 leading-relaxed mb-6 ${montserrat.className}`}
              >
                Plaats de eindstand, doelpuntenmakers, Man of the Match en een kort verslag. De volgende wedstrijd wordt daarna automatisch op <strong>TBD</strong> gezet.
              </p>
            </div>

            <div className="space-y-2.5">
              <Link
                href="/cms/postmatchresult"
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-extrabold text-sm shadow-lg shadow-amber-950/60 transition-all hover:-translate-y-0.5"
              >
                <span>Uitslag &amp; verslag plaatsen</span>
                <span aria-hidden="true">→</span>
              </Link>
              <Link
                href="/cms/postmatchresult#edit-match-results"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-gray-900/90 hover:bg-gray-800 border border-gray-700/80 text-gray-200 hover:text-amber-300 font-semibold text-xs transition-colors"
              >
                <span>✏️</span>
                <span>Eerdere uitslag aanpassen</span>
              </Link>
            </div>
          </div>
        </section>

        {/* SECONDARY SECTION: Less-frequently used tools collapsed by default for a calm, focused hub */}
        <section aria-label="Overig clubbeheer" className="max-w-4xl w-full mb-8">
          <details className="group rounded-2xl bg-gray-950/75 border border-gray-800/90 shadow-lg overflow-hidden">
            <summary className="list-none cursor-pointer px-5 py-4 flex items-center justify-between gap-3 hover:bg-gray-900/60 transition-colors select-none">
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-lg shrink-0">🧰</span>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-gray-100">
                    Overig Beheer
                  </div>
                  <div className="text-[11px] text-gray-400 truncate">
                    Beschikbaarheid · Team &amp; Spelers · Competities · Sponsors · Analytics &amp; Cloud
                  </div>
                </div>
              </div>
              <span className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gray-900 border border-gray-700 text-[11px] font-semibold text-gray-300 group-open:text-emerald-300 group-open:border-emerald-500/40">
                <span className="group-open:hidden">Toon ({SECONDARY_MODULES.length})</span>
                <span className="hidden group-open:inline">Verberg</span>
                <span className="transition-transform duration-200 group-open:rotate-180" aria-hidden="true">
                  ▾
                </span>
              </span>
            </summary>

            <div className="px-4 pb-4 pt-2 border-t border-gray-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {SECONDARY_MODULES.map((mod) => (
                <Link
                  key={mod.href}
                  href={mod.href}
                  className="group/item flex items-start gap-3 p-3.5 rounded-xl bg-gray-900/60 hover:bg-gray-800/90 border border-gray-800 hover:border-emerald-500/40 transition-all"
                >
                  <span className="text-xl p-1.5 rounded-lg bg-black/50 border border-gray-800 shrink-0">
                    {mod.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs sm:text-sm font-bold text-gray-100 group-hover/item:text-emerald-300 transition-colors truncate">
                      {mod.title}
                    </div>
                    <div className="text-[11px] text-gray-400 leading-snug mt-0.5">
                      {mod.description}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </details>
        </section>

        {/* Quick Public Site Navigation */}
        <div className="max-w-4xl w-full flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-gray-950/60 border border-gray-800/70">
          <span className="text-[11px] text-gray-400 font-semibold uppercase tracking-wider">
            Publieke Website
          </span>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <Link
              href="/fixtures"
              className="px-3 py-1 rounded-full bg-gray-900 hover:bg-gray-800 text-gray-300 hover:text-emerald-300 border border-gray-700 transition-colors"
            >
              Fixtures ↗
            </Link>
            <Link
              href="/results"
              className="px-3 py-1 rounded-full bg-gray-900 hover:bg-gray-800 text-gray-300 hover:text-emerald-300 border border-gray-700 transition-colors"
            >
              Results ↗
            </Link>
            <Link
              href="/team"
              className="px-3 py-1 rounded-full bg-gray-900 hover:bg-gray-800 text-gray-300 hover:text-emerald-300 border border-gray-700 transition-colors"
            >
              Team ↗
            </Link>
            <Link
              href="/statistics"
              className="px-3 py-1 rounded-full bg-gray-900 hover:bg-gray-800 text-gray-300 hover:text-emerald-300 border border-gray-700 transition-colors"
            >
              Statistics ↗
            </Link>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
