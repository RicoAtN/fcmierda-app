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
    tabLabel: "Viewers & Supporters",
    shortLabel: "Viewers",
    icon: "👀",
    accentBg: "bg-emerald-600",
    accentBorder: "border-emerald-500/40",
    hoverBorder: "hover:border-emerald-500/50",
    accentText: "text-emerald-300",
    badgeClass: "bg-emerald-950/80 border-emerald-500/40 text-emerald-300",
    headline: "Welcome supporter! Follow FC Mierda every matchday",
    intro:
      "Whether you are cheering from the sideline or following from home, here is where to find upcoming fixtures, match results, highlights, and Man of the Match voting.",
    steps: [
      {
        icon: "🏠",
        title: "Home & Recent Form",
        badge: "Home Page",
        summary:
          "See the next scheduled match, our recent form (W/D/L across the last 5 matches), trophy cabinet, and club sponsors at a glance.",
        bullets: [
          "Click the Next Fixture tile to jump directly to full matchday details.",
          "Use the speaker icon in the top-left corner to mute or unmute the club anthem.",
        ],
        href: "/",
        linkLabel: "Go to Home →",
      },
      {
        icon: "📅",
        title: "Fixtures & Matchday Info",
        badge: "Schedule",
        summary:
          "Check match date, kickoff time, gathering time (always 30 minutes before kickoff), head-to-head history against the opponent, and live squad attendance.",
        bullets: [
          "Click the venue location to open directions directly in Google Maps.",
          "Seeing TBD? We are waiting for the official Powerleague schedule to be published.",
        ],
        href: "/fixtures",
        linkLabel: "View Fixtures →",
      },
      {
        icon: "⚽",
        title: "Results & Match Recaps",
        badge: "Results",
        summary:
          "Browse every played match with final scores, goal scorers, assists, Man of the Match Top 3 podium, match recaps, and YouTube highlights.",
        bullets: [
          "Filter by competition or explore our all-time record against specific opponents.",
          "Click any player's name on a goal or Man of the Match card to open their bio.",
        ],
        href: "/results",
        linkLabel: "View Results →",
      },
      {
        icon: "🗳️",
        title: "Vote for Man of the Match (1.5x Weight!)",
        badge: "Supporter Vote",
        summary:
          "Attended the match on the sideline as a supporter or coach? As soon as the match result is posted, you can vote for FC Mierda's Man of the Match!",
        bullets: [
          "Votes from attending supporters and coaches count 1.5x (1.5 points vs 1 point for players) — making your vote decisive in tight races.",
          "Tap 'Vote MotM' on the Results page and enter the 4-digit PIN once (your device remembers it automatically; ask Jordy, Alon, Victor, or Rico if you don't have it).",
          "Once everyone present has voted — or by 12:00 PM the next day — the winner and Top 3 podium are announced automatically!",
        ],
        href: "/results",
        linkLabel: "Go to Voting →",
      },
      {
        icon: "👥",
        title: "Squad & Statistics",
        badge: "Team & Stats",
        summary:
          "Get to know the squad through individual player cards and track top goal scorers, assist leaders, clean sheets, and Man of the Match awards.",
        bullets: [
          "Visit Team to view jersey numbers, callsigns, positions, and player bios.",
          "Visit Statistics to filter all-time records or individual competition seasons.",
        ],
        href: "/team",
        linkLabel: "Meet the Team →",
      },
      {
        icon: "🔔",
        title: "Free Push Notifications",
        badge: "Matchday Alerts",
        summary:
          "Receive instant alerts on your phone or desktop as soon as the next match is scheduled, a result is posted, or Man of the Match voting opens and closes.",
        bullets: [
          "Android & Desktop: click 'Enable Match Notifications' and allow alerts.",
          "iPhone / iPad (Safari): tap Share (⬆️) → 'Add to Home Screen', open FC Mierda from your Home Screen, then enable notifications.",
        ],
        href: "/fixtures",
        linkLabel: "Enable Notifications →",
      },
    ],
  },
  players: {
    id: "players",
    tabLabel: "Players",
    shortLabel: "Players",
    icon: "⚽",
    accentBg: "bg-cyan-600",
    accentBorder: "border-cyan-500/40",
    hoverBorder: "hover:border-cyan-500/50",
    accentText: "text-cyan-300",
    badgeClass: "bg-cyan-950/80 border-cyan-500/40 text-cyan-300",
    headline: "For the squad: confirm attendance in 10 seconds",
    intro:
      "No more messy WhatsApp polls. Submit your availability, check gathering times, vote for Man of the Match, and track your career stats.",
    steps: [
      {
        icon: "📋",
        title: "1. Submit Matchday Availability",
        badge: "Every Week",
        summary:
          "Use the availability page without needing an admin login to let the team know if you can play in the upcoming fixture.",
        bullets: [
          "Choose from Present, Not sure, Absent, or Supporter / Coach.",
          "Hit Save at the bottom — the squad lineup on Fixtures updates immediately.",
        ],
        href: "/cms/nextgameplayeravailability",
        linkLabel: "Update Availability →",
      },
      {
        icon: "🏥",
        title: "2. Long-Term Absence (Injury / Holiday)",
        badge: "Auto-Saved",
        summary:
          "Out for several weeks due to injury or travel? Set a long-term absence status once.",
        bullets: [
          "Your long-term status carries over automatically to future matches — no need to re-enter it every week.",
          "Once you are fit or back, simply switch yourself back to Present.",
        ],
        href: "/cms/nextgameplayeravailability",
        linkLabel: "Manage Status →",
      },
      {
        icon: "🔄",
        title: "3. Add Reserve / Guest Players",
        badge: "Substitutes",
        summary:
          "Bringing a ringer or substitute? Add guest players directly at the bottom of the availability form.",
        bullets: [
          "Enter the guest player's name and set their status (usually Present).",
          "Reserves are automatically included in the total matchday headcount on Fixtures.",
        ],
        href: "/cms/nextgameplayeravailability",
        linkLabel: "Add Reserves →",
      },
      {
        icon: "⏰",
        title: "4. Gathering Time & Matchday Lineup",
        badge: "Matchday",
        summary:
          "The Fixtures page shows kickoff time, automatically calculates gathering time (30 minutes prior), and groups attending players by position.",
        bullets: [
          "Players are grouped automatically: Goalkeeper (gk) → Defense (v) → Midfield (m) → Attack (a).",
          "Check the captain's matchday note for kit, pitch, or extra instructions.",
        ],
        href: "/fixtures",
        linkLabel: "Check Matchday →",
      },
      {
        icon: "⭐",
        title: "5. Vote for Man of the Match",
        badge: "Post-Match",
        summary:
          "Right after a captain submits the match result, you receive a push alert and can vote for your Man of the Match directly on Results.",
        bullets: [
          "Tap 'Vote MotM' on /results, enter the 4-digit team PIN once (remembered automatically on your phone), pick your name, and vote for a teammate (no self-voting). Changed your mind? Simply tap your name again while voting is open to update your vote.",
          "Player votes count 1x; attending coach/supporter votes count 1.5x (selectable directly under Supporters & Coaches). If tied on points, the player with the fewest prior MOTM awards wins!",
          "The winner and Top 3 are announced automatically via push alert once everyone has voted, or at the deadline (default: next day at 12:00 PM).",
        ],
        href: "/results",
        linkLabel: "Vote on Results →",
      },
      {
        icon: "📊",
        title: "6. Track Your Stats & Awards",
        badge: "Performance",
        summary:
          "Matches played, goals, assists, clean sheets, and Man of the Match awards are updated automatically after every match.",
        bullets: [
          "Click your name in the Fixtures list to jump straight to your player profile on /team.",
          "Compare your season performance with teammates using the filters on /statistics.",
        ],
        href: "/statistics",
        linkLabel: "View Statistics →",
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
    headline: "For Team Captains: the weekly flow in 2 simple steps",
    intro:
      "The Club Management Hub (CMS) is designed around the two tasks you perform every week: setting up the upcoming match and posting the final result.",
    steps: [
      {
        icon: "🔐",
        title: "Sign In & Top-Right Quick Menu",
        badge: "Access",
        summary:
          "Click the admin icon in the top-right navigation bar to log in. Once signed in, the two weekly actions always sit right at the top of the dropdown.",
        bullets: [
          "Jump directly to Step 1 or Step 2 from any page via the top-right admin menu.",
          "On the Club Management Hub (/cms), the two weekly actions are highlighted prominently while less-frequent tools stay neatly collapsed.",
        ],
        href: "/cms",
        linkLabel: "Open Admin Hub →",
      },
      {
        icon: "📅",
        title: "Step 1 · Pre-Match: Schedule Upcoming Match",
        badge: "Weekly Task 1",
        summary:
          "Enter the date, kickoff time, and opponent — or toggle individual fields to TBD if the official schedule isn't confirmed yet.",
        bullets: [
          "Date, Kickoff Time, and Opponent can each be set to 'Unknown (TBD)' individually (or all at once via 'Set All to TBD').",
          "Enable 'Reset player availability' for a new round (long-term absences stay intact automatically).",
          "Check 'Broadcast Push Notification' to alert the squad and supporters right away.",
        ],
        href: "/cms/nextgamedetails",
        linkLabel: "Schedule Match →",
      },
      {
        icon: "⚽",
        title: "Step 2 · Post-Match: Result & MotM Voting",
        badge: "Weekly Task 2",
        summary:
          "Submit the final score, log goal scorers and assists, and automatically launch the Man of the Match team vote.",
        bullets: [
          "Team voting is enabled by default with the active 4-digit PIN clearly displayed & editable (stays valid for future matches) and a configurable deadline (default: next day 12:00 PM).",
          "Under 'Past Match Results History & Editor', monitor live standings, see who voted for whom, close/reopen voting, or manually override the winner (all vote records remain stored in the database).",
          "The 'Reset upcoming match to TBD' checkbox is checked by default so /fixtures resets cleanly to TBD right after saving.",
        ],
        href: "/cms/postmatchresult",
        linkLabel: "Post Match Result →",
      },
      {
        icon: "🧰",
        title: "Other Management (Season & Club)",
        badge: "Occasional Tasks",
        summary:
          "For occasional updates like new players, seasons, or sponsors — neatly tucked under 'Other Management' in the menu and CMS Hub.",
        bullets: [
          "Team & Players (/cms/teammanagement): add new players and edit jersey numbers, positions, photos, and bios.",
          "Competitions (/cms/competition): create new seasons, add opponents, and set the Powerleague standings link.",
          "Sponsors (/cms/sponsors): manage sponsor logos and website links.",
        ],
        href: "/cms",
        linkLabel: "Go to Other Management →",
      },
      {
        icon: "📈",
        title: "Analytics, Audit Logs & Cloud Monitor",
        badge: "Insights & Quotas",
        summary:
          "Monitor website traffic, push subscribers, admin audit logs, and live Neon + Vercel Free Tier usage in one dashboard.",
        bullets: [
          "The 'Cloud & Resources' tab displays live Neon Compute, Network Transfer, Storage, and Vercel Blob/Hobby limits with a 'Live Refresh' button.",
          "Helps ensure the club stays comfortably within Free Tier caps at all times.",
        ],
        href: "/cms/analytics",
        linkLabel: "Open Analytics & Cloud →",
      },
    ],
  },
};

const QUICK_FAQS = [
  {
    q: "How does FC Mierda Man of the Match voting work?",
    a: "Once a team admin (Jordy, Alon, Victor, or Rico) submits the match result, attending players (1x vote weight) and attending coaches/supporters (1.5x vote weight) can vote on the Results page (no self-voting). You can change or override your vote anytime while voting is open by tapping your name again. If two players tie on points, the player with the fewest prior Man of the Match awards wins. The winner and Top 3 are announced automatically as soon as everyone has voted or when the deadline passes (default: next day at 12:00 PM).",
  },
  {
    q: "I don't know the 4-digit PIN code to vote — who should I ask?",
    a: "Reach out to one of the team admins: Jordy, Alon, Victor, or Rico. You only need to enter the 4-digit PIN once — the app remembers it on your device for all future matches!",
  },
  {
    q: "Why does the next match say 'TBD'?",
    a: "As soon as a concluded match result is posted, the system automatically resets the upcoming fixture to TBD (opponent, date, and kickoff unknown) until the new Powerleague schedule is confirmed by a team captain.",
  },
  {
    q: "How do I receive push notifications on my iPhone?",
    a: "Apple only supports web push notifications from apps saved to your Home Screen. Open the FC Mierda website in Safari, tap the Share button (⬆️), choose 'Add to Home Screen', open FC Mierda from that icon, and then tap 'Enable Match Notifications'.",
  },
  {
    q: "Do I need an admin account to submit my match availability?",
    a: "No! The Player Availability page (/cms/nextgameplayeravailability) is open to all players without logging in.",
  },
  {
    q: "What time do we gather before kickoff?",
    a: "The Fixtures page automatically calculates gathering time as 30 minutes before the scheduled kickoff time.",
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
          <span>Website Guide</span>
        </span>
        <h1
          className={`text-3xl sm:text-5xl font-extrabold tracking-tight text-white mb-3 drop-shadow-[0_4px_16px_rgba(0,0,0,0.85)] ${robotoSlab.className}`}
        >
          How FC Mierda Works
        </h1>
        <p className="text-sm sm:text-base text-gray-300 leading-relaxed">
          Choose your role below to see how every feature of the site works — from following matches and voting for Man of the Match to submitting availability and managing the CMS.
        </p>
      </div>

      {/* Role Selector Tablist (Single non-wrapping row, accessible keyboard & screen-reader support) */}
      <div className="w-full flex items-center justify-center">
        <div
          role="tablist"
          aria-label="Choose your role for the website guide"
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
                className={`analytics-tab flex-none flex items-center gap-2 px-3.5 sm:px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-colors cursor-pointer whitespace-nowrap ${isSelected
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
              className={`rounded-2xl p-5 bg-gray-950/80 border border-gray-800 ${activeConfig.hoverBorder} shadow-lg flex flex-col justify-between gap-4 transition-colors ${idx === activeConfig.steps.length - 1 &&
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
      <section aria-label="Frequently asked questions" className="w-full space-y-2.5 pt-2">
        <h2
          className={`text-lg sm:text-xl font-bold text-white px-1 ${robotoSlab.className}`}
        >
          ❓ Frequently Asked Questions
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
