"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { logout } from "@/app/cms/actions";

interface PrimaryNavItem {
  href: string;
  label: string;
  description: string;
  icon: string;
  stepBadge: string;
  accent: "emerald" | "amber";
}

interface SecondaryNavItem {
  href: string;
  label: string;
  icon: string;
}

const PRIMARY_NAV_ITEMS: PrimaryNavItem[] = [
  {
    href: "/cms/nextgamedetails",
    label: "Aankomende Wedstrijd",
    description: "Tegenstander, datum, tijd & push",
    icon: "📅",
    stepBadge: "Stap 1",
    accent: "emerald",
  },
  {
    href: "/cms/postmatchresult",
    label: "Wedstrijduitslag Invoeren",
    description: "Uitslag, scorers, MOTM & auto-TBD",
    icon: "⚽",
    stepBadge: "Stap 2",
    accent: "amber",
  },
];

const SECONDARY_NAV_ITEMS: SecondaryNavItem[] = [
  { href: "/cms", label: "Management Hub", icon: "🎛️" },
  { href: "/cms/nextgameplayeravailability", label: "Spelersbeschikbaarheid", icon: "📋" },
  { href: "/cms/teammanagement", label: "Team & Spelers", icon: "👥" },
  { href: "/cms/competition", label: "Competities & Standen", icon: "🏆" },
  { href: "/cms/sponsors", label: "Sponsors & Partners", icon: "🤝" },
  { href: "/cms/analytics", label: "Analytics, Logs & Cloud", icon: "📈" },
];

export default function AdminMenuDropdown() {
  const [username, setUsername] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    const match = document.cookie.match(new RegExp("(^| )admin_username=([^;]+)"));
    if (match) setUsername(decodeURIComponent(match[2]));
  }, []);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    setIsOpen(false);
  }, [pathname]);

  if (!username) {
    return (
      <Link
        href="/cms/login"
        className="relative flex flex-col items-center group"
        aria-label="Admin Login"
        title="Admin Login"
      >
        <div className="relative w-8 h-8 sm:w-10 sm:h-10 md:w-12 md:h-12">
          <Image
            src="/admin-logo.png"
            alt="Admin"
            fill
            className="object-contain transition-transform duration-200 group-hover:scale-105"
            sizes="(max-width: 640px) 32px, (max-width: 768px) 40px, 48px"
            priority
          />
        </div>
      </Link>
    );
  }

  const initial = (username || "A").charAt(0).toUpperCase();

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        className="flex items-center gap-1.5 sm:gap-2 bg-gray-900/90 hover:bg-gray-800 backdrop-blur-xl p-1 sm:px-3.5 sm:py-1.5 md:px-4 md:py-2 rounded-full text-white hover:text-emerald-400 transition-all shadow-lg border border-gray-700/80 hover:border-emerald-500/50 focus-visible:outline-2 focus-visible:outline-emerald-400 shrink-0 cursor-pointer group"
        title={`Admin: ${username}`}
      >
        <div className="w-7 h-7 sm:w-6 sm:h-6 rounded-full bg-emerald-500/20 border border-emerald-400/60 text-emerald-300 flex items-center justify-center text-xs font-black shadow-inner shrink-0">
          {initial}
        </div>
        <span className="hidden sm:inline font-bold text-xs md:text-sm truncate sm:max-w-[120px] md:max-w-[180px]">
          <span className="hidden md:inline text-gray-300 font-medium">Welcome, </span>
          <span className="text-white group-hover:text-emerald-300">{username}</span>
        </span>
        <svg
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className={`hidden sm:block h-3.5 w-3.5 md:h-4 md:w-4 text-gray-400 group-hover:text-emerald-300 transition-transform duration-200 shrink-0 ${
            isOpen ? "rotate-180" : ""
          }`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* Mobile Backdrop Overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-40 sm:hidden"
          onClick={() => setIsOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Dropdown Navigation Panel */}
      {isOpen && (
        <nav
          aria-label="Admin navigatie"
          className="fixed inset-x-2.5 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 w-auto sm:w-80 max-h-[calc(100dvh-5rem)] sm:max-h-[85vh] overflow-y-auto overscroll-contain bg-gray-950/98 backdrop-blur-2xl border border-gray-700/90 rounded-2xl shadow-[0_16px_50px_rgba(0,0,0,0.95)] z-50 p-2.5 space-y-1.5"
        >
          {/* Compact User Header */}
          <div className="px-2.5 py-2 rounded-xl bg-gray-900/90 border border-gray-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 flex items-center justify-center text-xs font-black shrink-0">
                {initial}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">{username}</div>
                <span className="text-[10px] text-emerald-400 font-medium block">Club Admin</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="sm:hidden px-2 py-1 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-300 hover:text-white text-xs font-bold"
              aria-label="Sluit menu"
            >
              ✕
            </button>
          </div>

          {/* Primary Weekly Actions */}
          <div className="px-1.5 pt-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-400 flex items-center gap-1">
            <span>⚡</span>
            <span>Wekelijkse Acties</span>
          </div>

          <div className="space-y-1.5">
            {PRIMARY_NAV_ITEMS.map((item) => {
              const isActive = pathname === item.href;
              const isEmerald = item.accent === "emerald";
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setIsOpen(false)}
                  className={`group flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-xs transition-all border ${
                    isActive
                      ? isEmerald
                        ? "bg-emerald-950/80 border-emerald-400/70 text-emerald-200 shadow-md"
                        : "bg-amber-950/75 border-amber-400/70 text-amber-200 shadow-md"
                      : isEmerald
                      ? "bg-emerald-950/35 hover:bg-emerald-950/65 border-emerald-500/35 hover:border-emerald-400/60 text-white"
                      : "bg-amber-950/25 hover:bg-amber-950/55 border-amber-500/35 hover:border-amber-400/60 text-white"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`text-base shrink-0 w-8 h-8 rounded-lg flex items-center justify-center border ${
                        isEmerald
                          ? "bg-emerald-500/15 border-emerald-500/35"
                          : "bg-amber-500/15 border-amber-500/35"
                      }`}
                    >
                      {item.icon}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold truncate text-xs text-white">
                        {item.label}
                      </div>
                      <div className="text-[10px] text-gray-300/90 truncate">
                        {item.description}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 border ${
                      isEmerald
                        ? "bg-emerald-900/70 text-emerald-200 border-emerald-500/40"
                        : "bg-amber-900/70 text-amber-200 border-amber-500/40"
                    }`}
                  >
                    {item.stepBadge}
                  </span>
                </Link>
              );
            })}
          </div>

          <hr className="my-1.5 border-gray-800/80" />

          {/* Secondary Compact Links */}
          <div className="px-1.5 text-[10px] font-bold uppercase tracking-wider text-gray-500">
            Overig Beheer
          </div>

          <div className="space-y-0.5">
            {SECONDARY_NAV_ITEMS.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setIsOpen(false)}
                  className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                    isActive
                      ? "bg-gray-800/90 text-emerald-300 font-bold"
                      : "text-gray-300 hover:text-white hover:bg-gray-900"
                  }`}
                >
                  <span className="text-sm w-5 text-center shrink-0" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>

          <hr className="my-1.5 border-gray-800/80" />

          {/* Logout Action */}
          <form action={logout} className="w-full">
            <button
              type="submit"
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-bold text-rose-400 hover:text-rose-200 hover:bg-rose-950/40 border border-transparent hover:border-rose-900/60 transition-all cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <span aria-hidden="true">🚪</span>
                <span>Uitloggen</span>
              </div>
              <span className="text-[10px] text-rose-400/80" aria-hidden="true">
                →
              </span>
            </button>
          </form>
        </nav>
      )}
    </div>
  );
}
