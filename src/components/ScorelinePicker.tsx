"use client";

import { useState, useRef, useEffect } from "react";

interface ScorelinePickerProps {
  goalIndex: number; // 1-based index (1 for FC Mierda's 1st goal, 2 for 2nd, etc.)
  value: string; // e.g. "1-0", "2-1"
  onChange: (value: string) => void;
  teamGoals?: number; // Total match FC Mierda goals (e.g. goalsFCMierda)
  opponentGoals?: number; // Total match opponent goals (e.g. goalsOpponent)
  minOpponentGoals?: number; // Minimum opponent goals from previous goal in match
  className?: string;
  compact?: boolean;
}

export default function ScorelinePicker({
  goalIndex,
  value,
  onChange,
  teamGoals,
  opponentGoals,
  minOpponentGoals = 0,
  className = "",
  compact = false,
}: ScorelinePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close dropdown menu when clicking outside or pressing Escape
  useEffect(() => {
    function handleClickOutside(event: MouseEvent | TouchEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("touchstart", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  // Check if final score has been specified (at least one side is non-zero or explicitly set)
  const isFinalScoreKnown =
    teamGoals !== undefined &&
    opponentGoals !== undefined &&
    (teamGoals > 0 || opponentGoals > 0);

  // When final score is known, opponent score at this moment cannot exceed opponentGoals.
  // Also cannot be lower than the opponent tally reached in preceding goals.
  const maxOpp = isFinalScoreKnown ? (opponentGoals ?? 0) : Math.max(opponentGoals ?? 0, 3);
  const minOpp = isFinalScoreKnown ? Math.min(minOpponentGoals, maxOpp) : minOpponentGoals;

  // Extract current FC Mierda goals and Opponent goals from value (strictly numbers)
  const match = (value || "").match(/^(\d+)\s*[-:]\s*(\d+)/);
  const currentFc = match ? parseInt(match[1], 10) : goalIndex;
  const currentOpp = match ? parseInt(match[2], 10) : minOpp;

  // Generate targeted quick score options
  const quickOptions: string[] = [];
  for (let opp = minOpp; opp <= maxOpp; opp++) {
    quickOptions.push(`${goalIndex}-${opp}`);
  }
  if (quickOptions.length === 0) {
    quickOptions.push(`${goalIndex}-${minOpp}`);
  }

  const handleSelectScore = (score: string) => {
    onChange(score);
    setIsOpen(false);
  };

  const handleNumericScoreChange = (newFc: number, newOpp: number) => {
    const safeFc = Math.max(0, isNaN(newFc) ? 0 : newFc);
    const safeOpp = Math.max(0, isNaN(newOpp) ? 0 : newOpp);
    onChange(`${safeFc}-${safeOpp}`);
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {/* Trigger Button: Styled like an input field with interactive visual cues */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between rounded-lg border border-gray-700 bg-black/60 px-3 py-2 text-left transition-all cursor-pointer hover:border-emerald-500/60 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/30 outline-none ${
          compact ? "py-1.5 px-2.5 text-xs" : "text-xs sm:text-sm"
        }`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="shrink-0 text-[10px] font-bold uppercase font-mono px-1.5 py-0.5 rounded bg-gray-800 text-gray-300 border border-gray-700">
            Goal #{goalIndex}
          </span>
          {value ? (
            <span className="font-mono font-black text-emerald-400 text-xs sm:text-sm truncate">
              {value}
            </span>
          ) : (
            <span className="text-gray-400 text-xs truncate">
              Set score ({goalIndex}-{minOpp})...
            </span>
          )}
        </div>
        <span className="text-gray-400 text-[10px] shrink-0 ml-1">
          {isOpen ? "▲" : "▼"}
        </span>
      </button>

      {/* Popover Dropdown Picker */}
      {isOpen && (
        <div className="absolute z-50 left-0 sm:left-auto right-0 top-full mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-gray-800 bg-gray-950 p-3 shadow-2xl backdrop-blur-xl space-y-2.5">
          {/* Header */}
          <div className="flex items-center justify-between pb-2 border-b border-gray-800">
            <div>
              <span className="text-xs font-bold text-white flex items-center gap-1">
                <span>⚽</span> FC Mierda Goal #{goalIndex}
              </span>
              <p className="text-[10px] text-gray-400">
                {isFinalScoreKnown
                  ? `Filtered for final score ${teamGoals} - ${opponentGoals}`
                  : "Scoreline when this goal was scored"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-gray-400 hover:text-white text-xs px-1.5 py-0.5 rounded hover:bg-gray-800 transition-colors"
            >
              ✕
            </button>
          </div>

          {/* Targeted Quick Scoreline Pills */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider">
                Quick Select
              </span>
              {isFinalScoreKnown && (
                <span className="text-[10px] font-mono text-emerald-400 font-semibold">
                  max {maxOpp} opp {maxOpp === 1 ? "goal" : "goals"}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {quickOptions.map((opt) => {
                const isSelected = value.trim() === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleSelectScore(opt)}
                    className={`py-1.5 px-3 rounded-lg font-mono font-bold text-xs transition-all cursor-pointer text-center ${
                      isSelected
                        ? "bg-emerald-600 text-white shadow-md shadow-emerald-950 ring-1 ring-emerald-400"
                        : "bg-gray-900/90 hover:bg-gray-800 text-gray-200 border border-gray-800 hover:border-gray-700"
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Score: Strictly Numbers (FC Mierda goals & Opponent goals) */}
          <div className="pt-2 border-t border-gray-800/80 space-y-2">
            <div className="flex items-center justify-between text-[10px] font-semibold text-gray-400 uppercase tracking-wider">
              <span>Custom Score</span>
              <span className="text-gray-500 font-mono">Numbers only</span>
            </div>

            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 p-2.5 rounded-xl bg-black/60 border border-gray-800">
              {/* FC Mierda Goals */}
              <div className="flex flex-col items-center min-w-0">
                <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider mb-1 truncate">
                  FC Mierda
                </span>
                <div className="flex items-center gap-1 w-full justify-center">
                  <button
                    type="button"
                    onClick={() => handleNumericScoreChange(Math.max(0, currentFc - 1), currentOpp)}
                    className="w-7 h-7 rounded-lg bg-gray-800 hover:bg-gray-700 active:scale-95 text-white font-bold text-xs flex items-center justify-center transition-all cursor-pointer shrink-0"
                    title="Decrease FC Mierda score"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={currentFc}
                    onChange={(e) => {
                      const val = e.target.value === "" ? 0 : parseInt(e.target.value, 10);
                      handleNumericScoreChange(val, currentOpp);
                    }}
                    className="w-10 h-7 rounded-lg bg-gray-900 border border-gray-700 text-center font-mono font-black text-emerald-400 text-sm focus:border-emerald-500 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleNumericScoreChange(currentFc + 1, currentOpp)}
                    className="w-7 h-7 rounded-lg bg-gray-800 hover:bg-gray-700 active:scale-95 text-white font-bold text-xs flex items-center justify-center transition-all cursor-pointer shrink-0"
                    title="Increase FC Mierda score"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Colon Separator */}
              <div className="flex flex-col items-center justify-center pt-3 text-gray-500 font-mono font-black text-base select-none">
                :
              </div>

              {/* Opponent Goals */}
              <div className="flex flex-col items-center min-w-0">
                <span className="text-[10px] font-bold text-gray-300 uppercase tracking-wider mb-1 truncate">
                  Opponent
                </span>
                <div className="flex items-center gap-1 w-full justify-center">
                  <button
                    type="button"
                    onClick={() => handleNumericScoreChange(currentFc, Math.max(0, currentOpp - 1))}
                    disabled={isFinalScoreKnown && currentOpp <= minOpp}
                    className={`w-7 h-7 rounded-lg text-xs flex items-center justify-center transition-all shrink-0 font-bold ${
                      isFinalScoreKnown && currentOpp <= minOpp
                        ? "opacity-30 cursor-not-allowed bg-gray-900 text-gray-600"
                        : "bg-gray-800 hover:bg-gray-700 active:scale-95 text-white cursor-pointer"
                    }`}
                    title={isFinalScoreKnown && currentOpp <= minOpp ? `Cannot be lower than previous goal (${minOpp})` : "Decrease opponent score"}
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={isFinalScoreKnown ? maxOpp : undefined}
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={currentOpp}
                    onChange={(e) => {
                      const val = e.target.value === "" ? 0 : parseInt(e.target.value, 10);
                      handleNumericScoreChange(currentFc, val);
                    }}
                    className="w-10 h-7 rounded-lg bg-gray-900 border border-gray-700 text-center font-mono font-black text-white text-sm focus:border-emerald-500 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleNumericScoreChange(currentFc, currentOpp + 1)}
                    disabled={isFinalScoreKnown && currentOpp >= maxOpp}
                    className={`w-7 h-7 rounded-lg text-xs flex items-center justify-center transition-all shrink-0 font-bold ${
                      isFinalScoreKnown && currentOpp >= maxOpp
                        ? "opacity-30 cursor-not-allowed bg-gray-900 text-gray-600"
                        : "bg-gray-800 hover:bg-gray-700 active:scale-95 text-white cursor-pointer"
                    }`}
                    title={isFinalScoreKnown && currentOpp >= maxOpp ? `Cannot exceed final opponent score (${maxOpp})` : "Increase opponent score"}
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            {/* Set Scoreline confirmation */}
            <button
              type="button"
              onClick={() => {
                if (!value) {
                  handleNumericScoreChange(currentFc, currentOpp);
                }
                setIsOpen(false);
              }}
              className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:scale-98 text-white text-xs font-bold transition-all cursor-pointer text-center"
            >
              ✓ Set Scoreline ({currentFc} - {currentOpp})
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
