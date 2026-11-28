"use client";

import { useState, useRef, useEffect } from "react";

interface KickoffTimePickerProps {
  value: string; // e.g. "20:30"
  onChange: (value: string) => void;
  required?: boolean;
  hideLabel?: boolean;
}

const HOURS = ["17", "18", "19", "20", "21", "22", "23"];
const MINUTES = ["00", "15", "30", "45"];

export default function KickoffTimePicker({
  value,
  onChange,
  required = false,
  hideLabel = false,
}: KickoffTimePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const [currentHour = "", currentMinute = ""] = (value || "").split(":");

  // Close dropdown menu when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleHourSelect = (h: string) => {
    const min = currentMinute || "00";
    onChange(`${h}:${min}`);
  };

  const handleMinuteSelect = (m: string) => {
    const hr = currentHour || "20";
    onChange(`${hr}:${m}`);
  };

  return (
    <div ref={containerRef} className="relative">
      {!hideLabel && (
        <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
          Kick-off Time {required && <span className="text-emerald-400">*</span>}
        </label>
      )}

      {/* Hidden input to satisfy form required checks */}
      <input
        type="text"
        name="kickoff"
        value={value}
        required={required}
        onChange={() => {}}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
      />

      {/* Trigger Button that looks like a clean select input */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="w-full flex items-center justify-between rounded-xl border border-gray-700 bg-black/60 px-4 py-2.5 text-sm text-white focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/40 outline-none transition-all cursor-pointer text-left"
      >
        <span className={value ? "text-white font-medium" : "text-gray-400"}>
          {value ? `⏰ ${value}` : "Select kickoff time"}
        </span>
        <span className="text-gray-400 text-xs transition-transform duration-200">
          {isOpen ? "▲" : "▼"}
        </span>
      </button>

      {/* Popover showing side-by-side dropdown lists for Hour & Minute */}
      {isOpen && (
        <div className="absolute z-30 mt-2 w-full sm:w-80 rounded-2xl border border-gray-800 bg-gray-950 p-3.5 shadow-2xl backdrop-blur-lg">
          <div className="text-xs font-semibold text-gray-400 mb-2 px-1 flex justify-between items-center">
            <span>Select Time</span>
            {value && (
              <span className="text-emerald-400 font-mono font-bold">{value}</span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            {/* Hours Column */}
            <div>
              <span className="block text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5 text-center">
                Hour
              </span>
              <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                {HOURS.map((h) => {
                  const isSelected = currentHour === h;
                  return (
                    <button
                      key={h}
                      type="button"
                      onClick={() => handleHourSelect(h)}
                      className={`w-full py-1.5 px-2 rounded-lg text-xs font-mono font-semibold transition-all cursor-pointer text-center ${
                        isSelected
                          ? "bg-emerald-500 text-black shadow-md font-bold"
                          : "bg-gray-900/80 hover:bg-gray-800 text-gray-200 border border-gray-800"
                      }`}
                    >
                      {h}:00
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Minutes Column */}
            <div>
              <span className="block text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5 text-center">
                Minute
              </span>
              <div className="space-y-1">
                {MINUTES.map((m) => {
                  const isSelected = currentMinute === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleMinuteSelect(m)}
                      className={`w-full py-1.5 px-2 rounded-lg text-xs font-mono font-semibold transition-all cursor-pointer text-center ${
                        isSelected
                          ? "bg-emerald-500 text-black shadow-md font-bold"
                          : "bg-gray-900/80 hover:bg-gray-800 text-gray-200 border border-gray-800"
                      }`}
                    >
                      :{m}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Action footer */}
          <div className="mt-3 pt-2.5 border-t border-gray-800/80 flex items-center justify-between">
            {value ? (
              <button
                type="button"
                onClick={() => onChange("")}
                className="text-xs text-red-400 hover:text-red-300 font-semibold cursor-pointer"
              >
                Clear
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
