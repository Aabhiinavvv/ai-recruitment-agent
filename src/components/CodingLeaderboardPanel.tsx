import React, { useMemo, useState } from 'react';
import { Award, CheckCircle2, Code2, ShieldAlert, Trophy, XCircle } from 'lucide-react';
import type { Candidate } from '../types';
import {
  rankCandidatesByCodingRound,
  type RankedCodingCandidate,
} from '../services/codingRankingService';

interface CodingLeaderboardPanelProps {
  candidates: Candidate[];
  jobTitle?: string | null;
  activeCandidateId?: string | null;
  onSelectCandidate?: (candidateId: string) => void;
}

export const CodingLeaderboardPanel: React.FC<CodingLeaderboardPanelProps> = ({
  candidates,
  jobTitle,
  activeCandidateId,
  onSelectCandidate,
}) => {
  const [expandedCandidateId, setExpandedCandidateId] = useState<string | null>(null);
  const rankedRows = useMemo(
    () => rankCandidatesByCodingRound(candidates, jobTitle),
    [candidates, jobTitle]
  );

  const verifiedCount = rankedRows.filter(
    (r) => r.status === 'verified' || r.status === 'legacy_coding'
  ).length;
  const cancelledCount = rankedRows.filter((r) => r.status === 'cancelled_cheating').length;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2.5">
          <Trophy className="w-5 h-5 text-indigo-600 shrink-0" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Coding Round Performance Ranking
            </h3>
            <p className="text-xs text-slate-500">
              Ranked by Arena Points, Peak Difficulty Cleared, Test Pass Rate &amp; Solve Speed. Cheating cancellations are disqualified.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
          <span className="px-2 py-1 bg-emerald-50 border border-emerald-200 rounded text-emerald-800 font-semibold">
            {verifiedCount} Ranked
          </span>
          {cancelledCount > 0 && (
            <span className="px-2 py-1 bg-rose-50 border border-rose-200 rounded text-rose-800 font-semibold">
              {cancelledCount} Cancelled (Cheating)
            </span>
          )}
        </div>
      </div>

      {rankedRows.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-500">
          No candidates available in this hiring cohort yet.
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                <th className="py-2.5 px-3">Rank</th>
                <th className="py-2.5 px-3">Candidate</th>
                <th className="py-2.5 px-3">Domain</th>
                <th className="py-2.5 px-3">Peak Tier</th>
                <th className="py-2.5 px-3">Solved</th>
                <th className="py-2.5 px-3">Pass %</th>
                <th className="py-2.5 px-3">Points</th>
                <th className="py-2.5 px-3">Coding</th>
                <th className="py-2.5 px-3">Sys Design</th>
                <th className="py-2.5 px-3">Proctor Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rankedRows.map((row: RankedCodingCandidate) => {
                const isActive = activeCandidateId === row.candidateId;
                const isExpanded = expandedCandidateId === row.candidateId;
                return (
                  <React.Fragment key={row.candidateId}>
                    <tr
                      onClick={() => {
                        setExpandedCandidateId(isExpanded ? null : row.candidateId);
                        if (onSelectCandidate) onSelectCandidate(row.candidateId);
                      }}
                      className={`cursor-pointer transition-colors ${
                        row.status === 'cancelled_cheating'
                          ? 'bg-rose-50/40 hover:bg-rose-50/70'
                          : isActive
                            ? 'bg-indigo-50/60 hover:bg-indigo-50'
                            : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono font-bold tabular-nums">
                        {row.status === 'cancelled_cheating' ? (
                          <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px]">
                            DQ
                          </span>
                        ) : row.rank !== null ? (
                          <span className="text-slate-900">#{row.rank}</span>
                        ) : (
                          <span className="text-slate-400">--</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{row.candidateName}</div>
                        <div className="text-[11px] text-slate-500">{row.role}</div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{row.domainLabel}</td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-slate-800">
                        {row.highestDifficultyCleared}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-800">
                        {row.solvedCount}/{row.attemptedCount}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-800">
                        {row.testPassRatePercent}%
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold tabular-nums text-indigo-700">
                        {row.arenaPoints}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold tabular-nums">
                        <span
                          className={
                            row.status === 'cancelled_cheating'
                              ? 'text-rose-700'
                              : row.totalScore >= 80
                                ? 'text-emerald-700'
                                : 'text-slate-900'
                          }
                        >
                          {row.totalScore}/100
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold tabular-nums">
                        {typeof row.systemDesignScore === 'number' ? (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 text-[11px]">
                            {row.systemDesignScore}/100
                          </span>
                        ) : (
                          <span className="text-[11px] font-normal text-slate-400">--</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        {row.status === 'cancelled_cheating' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 border border-rose-300 text-rose-800 text-[10px] font-bold">
                            <XCircle className="w-3 h-3" />
                            <span>Cancelled</span>
                          </span>
                        ) : row.status === 'verified' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-semibold">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Verified ({row.integrityTrustIndex}%)</span>
                          </span>
                        ) : row.status === 'legacy_coding' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-semibold">
                            <Code2 className="w-3 h-3" />
                            <span>Sandbox Scored</span>
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">Not started</span>
                        )}
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-slate-50/80">
                        <td colSpan={10} className="px-4 py-3 text-xs space-y-2">
                          {row.status === 'cancelled_cheating' && row.cancellationReason && (
                            <div className="p-2.5 bg-rose-50 border border-rose-200 rounded text-rose-900 flex items-center gap-2">
                              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                              <span>
                                <strong>Cancellation Reason:</strong> {row.cancellationReason}
                              </span>
                            </div>
                          )}

                          {row.attempts.length > 0 ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                              {row.attempts.map((att) => (
                                <div
                                  key={att.problemId}
                                  className="p-2.5 bg-white border border-slate-200 rounded flex items-center justify-between gap-2"
                                >
                                  <div>
                                    <span className="font-semibold text-slate-900 block">
                                      L{att.difficultyLevel} {att.difficulty}: {att.title}
                                    </span>
                                    <span className="text-[11px] font-mono text-slate-500">
                                      {att.passedTests}/{att.totalTests} tests &bull; {att.elapsedSec}s &bull;{' '}
                                      {att.estimatedTimeComplexity}
                                    </span>
                                  </div>
                                  <span
                                    className={`font-mono text-[11px] font-bold ${
                                      att.solved ? 'text-emerald-700' : 'text-amber-700'
                                    }`}
                                  >
                                    +{att.pointsAwarded} pts
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                              <Award className="w-3.5 h-3.5 text-slate-400" />
                              <span>
                                Launch the Live Coding Arena for {row.candidateName} to record adaptive multi-tier attempts.
                              </span>
                            </p>
                          )}

                          {typeof row.systemDesignScore === 'number' && (
                            <div className="p-2.5 bg-indigo-50/70 border border-indigo-200 rounded flex items-center justify-between gap-2">
                              <span className="text-[11px] text-indigo-950 font-semibold">
                                System Design Whiteboard: {row.systemDesignLevel || 'Calibrated'} ({row.systemDesignNodeCount || 0} components)
                              </span>
                              <span className="font-mono text-[11px] font-bold text-indigo-800">
                                {row.systemDesignScore}/100 Scalability
                              </span>
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
