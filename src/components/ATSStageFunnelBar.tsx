import React, { useState } from 'react';
import {
  Bot,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Clock,
  Sparkles,
  ArrowRight,
  ArrowUpRight,
  Users,
} from 'lucide-react';
import type { Candidate, HiringStage } from '../types';
import {
  HIRING_STAGE_BLUEPRINTS,
  StageBlueprintConfig,
  getStageSlaMetrics,
} from '../services/stageAutomationBlueprint';

interface ATSStageFunnelBarProps {
  candidates: Candidate[];
  activeStageFilter: string;
  onSelectStageFilter: (stage: HiringStage | 'all') => void;
  onInspectCandidate?: (candidateId: string) => void;
  getCandidateStageFn: (cand: Candidate) => HiringStage;
  blueprintConfig: StageBlueprintConfig;
  onUpdateBlueprintConfig: (next: StageBlueprintConfig) => void;
  isSystemAutopilot: boolean;
  lastAgentStageEvent?: {
    candidateName: string;
    stage: HiringStage;
    summary: string;
  } | null;
}

export const ATSStageFunnelBar: React.FC<ATSStageFunnelBarProps> = ({
  candidates,
  activeStageFilter,
  onSelectStageFilter,
  onInspectCandidate,
  getCandidateStageFn,
  blueprintConfig,
  onUpdateBlueprintConfig,
  isSystemAutopilot,
  lastAgentStageEvent,
}) => {
  const [showBlueprintDrawer, setShowBlueprintDrawer] = useState<boolean>(false);

  const stageStats = HIRING_STAGE_BLUEPRINTS.map((bp) => {
    const inStage = candidates
      .filter((c) => getCandidateStageFn(c) === bp.stage)
      .sort((a, b) => b.overall_score - a.overall_score);
    const overdueCount = inStage.filter((c) => getStageSlaMetrics(c, bp.stage).isOverdue).length;
    const avgScore =
      inStage.length > 0
        ? Math.round(inStage.reduce((sum, c) => sum + c.overall_score, 0) / inStage.length)
        : 0;
    const pct = candidates.length > 0 ? Math.round((inStage.length / candidates.length) * 100) : 0;
    return {
      blueprint: bp,
      inStage,
      count: inStage.length,
      overdueCount,
      avgScore,
      pct,
    };
  });

  const activeAutoCount = HIRING_STAGE_BLUEPRINTS.filter(
    (bp) => blueprintConfig.autoExecuteOnTransition[bp.stage]
  ).length;

  const toggleStageAuto = (stage: HiringStage) => {
    onUpdateBlueprintConfig({
      ...blueprintConfig,
      autoExecuteOnTransition: {
        ...blueprintConfig.autoExecuteOnTransition,
        [stage]: !blueprintConfig.autoExecuteOnTransition[stage],
      },
    });
  };

  return (
    <section
      aria-label="Requisition stage funnel and agent blueprint"
      className="bg-white border border-slate-200 rounded-lg overflow-hidden"
    >
      {/* Top Funnel Header Strip */}
      <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xs font-bold text-slate-900 tracking-tight">
            Pipeline Stage Funnel
          </span>
          <button
            type="button"
            onClick={() => onSelectStageFilter('all')}
            className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
              activeStageFilter === 'all'
                ? 'bg-[#0F172A] text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
            }`}
          >
            All ({candidates.length})
          </button>
          {lastAgentStageEvent && (
            <span className="hidden xl:inline-flex items-center gap-1.5 text-[11px] text-[#0D7A5F] font-medium truncate max-w-md">
              <Sparkles className="w-3 h-3 shrink-0" />
              <span className="truncate">
                {lastAgentStageEvent.candidateName} → {lastAgentStageEvent.stage}:{' '}
                {lastAgentStageEvent.summary}
              </span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowBlueprintDrawer((prev) => !prev)}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors flex items-center gap-1.5 cursor-pointer ${
              showBlueprintDrawer
                ? 'bg-[#0D7A5F] text-white border-[#0D7A5F]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>
              Stage Blueprint ({activeAutoCount}/5 Auto)
            </span>
            {showBlueprintDrawer ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Horizontal Funnel Segments (Greenhouse / Workable / Zoho Style) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        {stageStats.map(({ blueprint, inStage, count, overdueCount, avgScore, pct }, idx) => {
          const isSelected = activeStageFilter === blueprint.stage;
          const isAutoArmed =
            isSystemAutopilot && blueprintConfig.autoExecuteOnTransition[blueprint.stage];
          const previewCandidates = inStage.slice(0, 3);
          const extraCount = Math.max(0, inStage.length - previewCandidates.length);

          return (
            <div
              key={blueprint.stage}
              role="button"
              tabIndex={0}
              onClick={() =>
                onSelectStageFilter(isSelected ? 'all' : blueprint.stage)
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectStageFilter(isSelected ? 'all' : blueprint.stage);
                }
              }}
              className={`group text-left p-3.5 transition-colors relative cursor-pointer flex flex-col justify-between ${
                isSelected
                  ? 'bg-emerald-50/60'
                  : 'bg-white hover:bg-slate-50/90'
              }`}
            >
              <div>
                {/* Crisp 3px Top Stage Bar */}
                <div
                  className={`absolute top-0 left-0 right-0 h-[3px] ${
                    isSelected ? blueprint.topBarClass : 'bg-transparent group-hover:bg-slate-200'
                  }`}
                />

                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 truncate">
                    <span
                      className={`w-2 h-2 rounded-xs shrink-0 ${blueprint.topBarClass}`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{blueprint.atsLabel}</span>
                  </span>
                  {idx < 3 && (
                    <ArrowRight className="w-3 h-3 text-slate-300 hidden lg:block shrink-0" />
                  )}
                </div>

                <div className="flex items-baseline justify-between gap-2 mt-1.5">
                  <span className="text-xl font-bold font-mono tabular-nums text-slate-900 leading-none">
                    {count}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                    {pct}% share{avgScore > 0 ? ` · ${avgScore}% avg` : ''}
                  </span>
                </div>

                {onInspectCandidate && previewCandidates.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-slate-100 space-y-1">
                    {previewCandidates.map((cand) => (
                      <button
                        key={cand.candidate_id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onInspectCandidate(cand.candidate_id);
                        }}
                        title={`Open profile for ${cand.name} (${cand.candidate_id})`}
                        className="w-full flex items-center justify-between gap-1.5 px-1.5 py-1 rounded text-left hover:bg-emerald-50/70 transition-colors cursor-pointer group/cand"
                      >
                        <span className="min-w-0 truncate text-[11px]">
                          <span className="font-semibold text-slate-800 group-hover/cand:text-[#0D7A5F]">
                            {cand.name}
                          </span>
                          <span className="ml-1 font-mono text-[10px] text-slate-400">
                            {cand.candidate_id}
                          </span>
                        </span>
                        <ArrowUpRight className="w-3 h-3 text-slate-400 group-hover/cand:text-[#0D7A5F] shrink-0" />
                      </button>
                    ))}
                    {extraCount > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowBlueprintDrawer(true);
                        }}
                        className="w-full text-left px-1.5 text-[10px] font-semibold text-[#0D7A5F] hover:underline cursor-pointer"
                      >
                        +{extraCount} more in {blueprint.shortLabel}
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-1 text-[10px]">
                <span
                  className={`flex items-center gap-1 font-semibold truncate ${
                    isAutoArmed ? 'text-[#0D7A5F]' : 'text-slate-400'
                  }`}
                >
                  <Bot className="w-3 h-3 shrink-0" />
                  <span className="truncate">
                    {isAutoArmed ? blueprint.agentName : 'Manual review'}
                  </span>
                </span>

                {overdueCount > 0 ? (
                  <span className="text-amber-700 font-semibold font-mono tabular-nums shrink-0 flex items-center gap-0.5">
                    <Clock className="w-2.5 h-2.5" />
                    {overdueCount} SLA
                  </span>
                ) : (
                  <span className="text-slate-400 font-mono tabular-nums shrink-0">
                    SLA {blueprint.slaDays}d
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Expandable Zoho Recruit-style Stage Transition Blueprint */}
      {showBlueprintDrawer && (
        <div className="border-t border-slate-200 bg-slate-50 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-slate-900">
                AI Agent Stage Blueprint &amp; Entry Triggers
              </h3>
              <p className="text-[11px] text-slate-500">
                Configure which AI engineering playbooks automatically execute when a candidate enters a stage.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={blueprintConfig.autoMintGuestOnTechnical}
                  onChange={(e) =>
                    onUpdateBlueprintConfig({
                      ...blueprintConfig,
                      autoMintGuestOnTechnical: e.target.checked,
                    })
                  }
                  className="accent-[#0D7A5F]"
                />
                <span>Mint Guest Coding Portal on Technical</span>
              </label>
              <label className="flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={blueprintConfig.autoDraftOutreachOnMove}
                  onChange={(e) =>
                    onUpdateBlueprintConfig({
                      ...blueprintConfig,
                      autoDraftOutreachOnMove: e.target.checked,
                    })
                  }
                  className="accent-[#0D7A5F]"
                />
                <span>Queue Stage Outreach Draft</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {stageStats.map(({ blueprint: bp, inStage }) => {
              const enabled = blueprintConfig.autoExecuteOnTransition[bp.stage];
              return (
                <div
                  key={bp.stage}
                  className="bg-white border border-slate-200 rounded-md p-3 flex flex-col justify-between space-y-2.5"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">{bp.shortLabel}</span>
                      <button
                        type="button"
                        onClick={() => toggleStageAuto(bp.stage)}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                          enabled
                            ? 'bg-emerald-50 text-[#0D7A5F] border-emerald-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                      >
                        {enabled ? 'AUTO ON' : 'MANUAL'}
                      </button>
                    </div>
                    <div className="text-[11px] font-semibold text-slate-700">
                      {bp.agentName}
                    </div>
                    <ul className="space-y-1">
                      {bp.playbookSteps.map((step, i) => (
                        <li
                          key={i}
                          className="text-[10px] text-slate-500 flex items-start gap-1 leading-snug"
                        >
                          <CheckCircle2 className="w-3 h-3 text-[#0D7A5F] shrink-0 mt-0.5" />
                          <span>{step}</span>
                        </li>
                      ))}
                    </ul>

                    {/* Candidates currently in this stage with direct profile jump */}
                    <div className="pt-2 mt-2 border-t border-slate-100 space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-semibold text-slate-700">
                        <span className="flex items-center gap-1">
                          <Users className="w-3 h-3 text-[#0D7A5F]" />
                          <span>Candidates in Stage</span>
                        </span>
                        <span className="font-mono tabular-nums text-slate-500">
                          {inStage.length}
                        </span>
                      </div>

                      {inStage.length === 0 ? (
                        <p className="text-[10px] text-slate-400 italic py-0.5">
                          No candidates currently in {bp.shortLabel}.
                        </p>
                      ) : (
                        <div className="max-h-44 overflow-y-auto pr-0.5 space-y-1">
                          {inStage.map((cand) => (
                            <button
                              key={cand.candidate_id}
                              type="button"
                              onClick={() => onInspectCandidate?.(cand.candidate_id)}
                              title={`Jump to ${cand.name}'s profile (${cand.candidate_id})`}
                              className="w-full text-left px-2 py-1.5 rounded border border-slate-100 bg-slate-50/70 hover:bg-emerald-50/70 hover:border-emerald-200 transition-colors cursor-pointer group/row flex items-start justify-between gap-2"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="text-[11px] font-semibold text-slate-900 group-hover/row:text-[#0D7A5F] truncate">
                                    {cand.name}
                                  </span>
                                  <span className="text-[10px] font-mono tabular-nums font-semibold text-[#0D7A5F] shrink-0">
                                    {cand.overall_score}%
                                  </span>
                                </div>
                                <div className="text-[10px] text-slate-500 truncate mt-0.5">
                                  <span className="font-mono text-slate-600">{cand.candidate_id}</span>
                                  <span className="mx-1 text-slate-300">·</span>
                                  <span>{cand.detected_title || cand.role}</span>
                                </div>
                              </div>
                              <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover/row:text-[#0D7A5F] shrink-0 mt-0.5" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400 font-mono">
                    <span>Target SLA</span>
                    <span>{bp.slaDays} days</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
