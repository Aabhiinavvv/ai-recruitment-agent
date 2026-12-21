import React, { useState } from 'react';
import {
  Candidate,
  HiringStage,
  HiringBrief,
  AuditEvent,
  EmailDraftType,
} from '../types';
import { getCandidateStage } from './HiringWorkflowTab';
import { getCandidateATSScore } from '../services/atsScoringEngine';
import {
  HIRING_STAGE_BLUEPRINTS,
  getNextProgressionStage,
  getPreviousProgressionStage,
  getStageSlaMetrics,
} from '../services/stageAutomationBlueprint';
import {
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Mail,
  FileText,
  Eye,
  Layers,
  Search,
  Calendar,
  Scale,
  ClipboardCheck,
  Clock,
  XCircle,
} from 'lucide-react';

interface CandidateKanbanBoardProps {
  candidates: Candidate[];
  brief: HiringBrief | null;
  cutoffScore?: number;
  onStageChange: (candidateId: string, newStage: HiringStage) => void;
  onOpenEmailModal: (candidate: Candidate, type?: EmailDraftType) => void;
  onInspectCandidate: (candidateId: string) => void;
  onSaveNotes: (candidateId: string, notes: string) => void;
  auditEvents: AuditEvent[];
  onOpenPersona?: (candidate: Candidate) => void;
  onLaunchCompare?: (candidateAId?: string, candidateBId?: string) => void;
  onOpenScheduler?: (candidate: Candidate) => void;
  onOpenFeedbackModal?: (candidate: Candidate) => void;
}

export const CandidateKanbanBoard: React.FC<CandidateKanbanBoardProps> = ({
  candidates,
  brief,
  cutoffScore = 75,
  onStageChange,
  onOpenEmailModal,
  onInspectCandidate,
  onOpenPersona,
  onLaunchCompare,
  onOpenScheduler,
  onOpenFeedbackModal,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [draggedCandidateId, setDraggedCandidateId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<HiringStage | null>(null);
  const [hideRejectedColumn, setHideRejectedColumn] = useState<boolean>(false);

  const filteredCandidates = candidates.filter((cand) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      cand.name.toLowerCase().includes(q) ||
      cand.email.toLowerCase().includes(q) ||
      cand.role.toLowerCase().includes(q) ||
      cand.candidate_id.toLowerCase().includes(q) ||
      Object.keys(cand.skill_scores || {}).some((s) => s.toLowerCase().includes(q))
    );
  });

  const handleDragStart = (e: React.DragEvent, candidateId: string) => {
    e.dataTransfer.setData('text/plain', candidateId);
    e.dataTransfer.effectAllowed = 'move';
    setDraggedCandidateId(candidateId);
  };

  const handleDragOver = (e: React.DragEvent, stage: HiringStage) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverStage !== stage) {
      setDragOverStage(stage);
    }
  };

  const handleDragLeave = (e: React.DragEvent, stage: HiringStage) => {
    e.preventDefault();
    if (dragOverStage === stage) {
      setDragOverStage(null);
    }
  };

  const handleDrop = (e: React.DragEvent, targetStage: HiringStage) => {
    e.preventDefault();
    const candidateId = e.dataTransfer.getData('text/plain') || draggedCandidateId;
    setDragOverStage(null);
    setDraggedCandidateId(null);

    if (!candidateId) return;
    const cand = candidates.find((c) => c.candidate_id === candidateId);
    if (!cand) return;

    const currentStage = getCandidateStage(cand);
    if (currentStage !== targetStage) {
      onStageChange(candidateId, targetStage);
    }
  };

  const visibleBlueprints = HIRING_STAGE_BLUEPRINTS.filter(
    (bp) => !hideRejectedColumn || bp.stage !== 'Rejected'
  );

  return (
    <div className="space-y-4">
      {/* Board Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs">
        <div className="relative flex-1 max-w-md">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
            <Search className="w-3.5 h-3.5" />
          </div>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter board cards by name, skill, role, or ID..."
            className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-md text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0D7A5F]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {onLaunchCompare && candidates.length >= 2 && (
            <button
              type="button"
              onClick={() => onLaunchCompare()}
              className="px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Open head-to-head candidate comparison"
            >
              <Scale className="w-3.5 h-3.5 text-[#0D7A5F]" />
              <span>Compare Candidates</span>
            </button>
          )}

          <label className="flex items-center gap-1.5 text-slate-600 font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={hideRejectedColumn}
              onChange={(e) => setHideRejectedColumn(e.target.checked)}
              className="accent-[#0D7A5F] rounded"
            />
            <span>Hide Archived</span>
          </label>

          <span className="text-slate-300">|</span>

          <span className="text-slate-500 font-medium font-mono tabular-nums">
            {filteredCandidates.length}/{candidates.length} active
          </span>
        </div>
      </div>

      {/* Kanban Columns */}
      <div
        className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 ${
          hideRejectedColumn ? 'xl:grid-cols-4' : 'xl:grid-cols-5'
        } gap-3 items-start pb-2`}
      >
        {visibleBlueprints.map((bp) => {
          const stage = bp.stage;
          const stageCandidates = filteredCandidates.filter(
            (c) => getCandidateStage(c) === stage
          );
          const isOver = dragOverStage === stage;
          const avgScore =
            stageCandidates.length > 0
              ? Math.round(
                  stageCandidates.reduce((acc, c) => acc + c.overall_score, 0) /
                    stageCandidates.length
                )
              : 0;

          return (
            <div
              key={stage}
              onDragOver={(e) => handleDragOver(e, stage)}
              onDragLeave={(e) => handleDragLeave(e, stage)}
              onDrop={(e) => handleDrop(e, stage)}
              className={`rounded-lg border transition-colors flex flex-col min-h-[500px] overflow-hidden ${
                isOver
                  ? 'border-2 border-dashed border-[#0D7A5F] bg-emerald-50/40'
                  : 'border-slate-200 bg-slate-100/70'
              }`}
            >
              {/* Crisp 3px Top Accent Bar */}
              <div className={`h-[3px] w-full ${bp.topBarClass}`} />

              {/* Column Header */}
              <div className="px-3.5 py-3 bg-white border-b border-slate-200 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-xs text-slate-900 truncate">
                    {bp.atsLabel}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200 text-[11px] font-mono font-bold tabular-nums shrink-0">
                    {stageCandidates.length}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[10px] text-slate-500">
                  <span className="truncate">{bp.agentName}</span>
                  {avgScore > 0 && (
                    <span className="font-mono tabular-nums font-semibold text-slate-700 shrink-0">
                      {avgScore}% avg
                    </span>
                  )}
                </div>
              </div>

              {/* Column Cards */}
              <div className="p-2.5 flex-1 space-y-2.5 overflow-y-auto max-h-[660px]">
                {stageCandidates.length === 0 ? (
                  <div
                    className={`h-32 rounded-md border border-dashed flex flex-col items-center justify-center text-center p-3 transition-colors ${
                      isOver
                        ? 'border-[#0D7A5F] bg-emerald-50/50 text-[#0D7A5F]'
                        : 'border-slate-300/80 text-slate-400'
                    }`}
                  >
                    <Layers className="w-4 h-4 mb-1 opacity-60" />
                    <span className="text-[11px] font-medium">
                      {isOver ? `Drop to move to ${bp.shortLabel}` : 'No candidates'}
                    </span>
                    <span className="text-[10px] text-slate-400 mt-0.5">
                      Drag card here to trigger stage agent
                    </span>
                  </div>
                ) : (
                  stageCandidates.map((cand) => {
                    const isTopScore = cand.overall_score >= cutoffScore;
                    const isDragging = draggedCandidateId === cand.candidate_id;
                    const ats = getCandidateATSScore(cand, brief);
                    const sla = getStageSlaMetrics(cand, stage);
                    const nextStage = getNextProgressionStage(stage);
                    const prevStage = getPreviousProgressionStage(stage);

                    return (
                      <div
                        key={cand.candidate_id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, cand.candidate_id)}
                        onClick={() => onInspectCandidate(cand.candidate_id)}
                        className={`bg-white rounded-md border p-3 transition-all space-y-2.5 cursor-grab active:cursor-grabbing group ${
                          isDragging
                            ? 'opacity-40 scale-95 border-[#0D7A5F]'
                            : 'border-slate-200 hover:border-slate-300 hover:shadow-xs'
                        }`}
                      >
                        {/* Top Row: Identity & Scores */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <span className="font-bold text-xs text-slate-900 block truncate group-hover:text-[#0D7A5F] transition-colors">
                              {cand.name}
                            </span>
                            <div className="text-[10px] text-slate-500 truncate mt-0.5">
                              {cand.detected_title || cand.role}
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div
                              className={`text-xs font-mono font-bold tabular-nums ${
                                isTopScore
                                  ? 'text-[#0D7A5F]'
                                  : cand.overall_score >= 60
                                    ? 'text-amber-700'
                                    : 'text-rose-700'
                              }`}
                              title="Role Match Score"
                            >
                              {cand.overall_score}%
                            </div>
                            <div
                              className="text-[10px] font-mono tabular-nums text-slate-400"
                              title={`Resume ATS Score: ${ats.overall_ats_score}%`}
                            >
                              ATS {ats.overall_ats_score}%
                            </div>
                          </div>
                        </div>

                        {/* Metadata & Feedback Signals */}
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span
                            className={`inline-flex items-center gap-1 font-mono tabular-nums ${
                              sla.isOverdue ? 'text-amber-700 font-semibold' : 'text-slate-400'
                            }`}
                          >
                            <Clock className="w-2.5 h-2.5" />
                            {sla.label}
                          </span>

                          {cand.interview_feedback_reports &&
                            cand.interview_feedback_reports.length > 0 && (
                              <>
                                <span className="text-slate-300">·</span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenFeedbackModal?.(cand);
                                  }}
                                  className="text-[#0D7A5F] font-semibold hover:underline cursor-pointer"
                                >
                                  {cand.interview_feedback_reports[0].overallRecommendation}
                                </button>
                              </>
                            )}

                          {cand.persona && (
                            <>
                              <span className="text-slate-300">·</span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenPersona?.(cand);
                                }}
                                className="text-slate-600 hover:text-slate-900 truncate max-w-[115px] cursor-pointer"
                                title={cand.persona.archetype}
                              >
                                {cand.persona.archetype}
                              </button>
                            </>
                          )}
                        </div>

                        {/* Top Evaluated Skills */}
                        {cand.skill_scores && Object.keys(cand.skill_scores).length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {Object.entries(cand.skill_scores)
                              .sort((a, b) => b[1] - a[1])
                              .slice(0, 3)
                              .map(([sk, sc]) => (
                                <span
                                  key={sk}
                                  className="px-1.5 py-0.5 rounded text-[10px] bg-slate-50 text-slate-700 border border-slate-200 font-medium"
                                >
                                  {sk}{' '}
                                  <span className="font-mono font-semibold text-slate-900">
                                    {sc}
                                  </span>
                                </span>
                              ))}
                          </div>
                        )}

                        {/* Private Note Snippet */}
                        {cand.private_notes && (
                          <div className="px-2 py-1 bg-slate-50 border border-slate-200 rounded text-[10px] text-slate-600 flex items-center gap-1.5">
                            <FileText className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="truncate italic">
                              {cand.private_notes.replace(/\n/g, ' ')}
                            </span>
                          </div>
                        )}

                        {/* Card Footer: 1-Click Stage Progression & Recruiter Tools */}
                        <div
                          className="pt-2 border-t border-slate-100 flex items-center justify-between gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center gap-1">
                            {prevStage && (
                              <button
                                type="button"
                                onClick={() => onStageChange(cand.candidate_id, prevStage)}
                                className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                                title={`Move back to ${prevStage}`}
                              >
                                <ArrowLeft className="w-3 h-3" />
                              </button>
                            )}

                            {nextStage && (
                              <button
                                type="button"
                                onClick={() => onStageChange(cand.candidate_id, nextStage)}
                                className="px-2 py-0.5 bg-emerald-50 hover:bg-[#0D7A5F] text-[#0D7A5F] hover:text-white border border-emerald-200 hover:border-[#0D7A5F] rounded text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                                title={`Advance to ${nextStage} (runs Stage Blueprint Agent)`}
                              >
                                <span>{nextStage}</span>
                                <ArrowRight className="w-2.5 h-2.5" />
                              </button>
                            )}

                            {stage !== 'Rejected' && stage !== 'Offered' && (
                              <button
                                type="button"
                                onClick={() => onStageChange(cand.candidate_id, 'Rejected')}
                                className="p-1 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                                title="Archive / Reject candidate"
                              >
                                <XCircle className="w-3 h-3" />
                              </button>
                            )}
                          </div>

                          <div className="flex items-center gap-0.5">
                            {onOpenPersona && (
                              <button
                                type="button"
                                onClick={() => onOpenPersona(cand)}
                                className="p-1 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded transition-colors cursor-pointer"
                                title="AI Persona Summary"
                              >
                                <Sparkles className="w-3 h-3" />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                onOpenEmailModal(cand, stage === 'Rejected' ? 'rejection' : 'progress')
                              }
                              className="p-1 text-slate-400 hover:text-[#0D7A5F] hover:bg-emerald-50 rounded transition-colors cursor-pointer"
                              title="Draft email"
                            >
                              <Mail className="w-3 h-3" />
                            </button>

                            {onOpenScheduler && (
                              <button
                                type="button"
                                onClick={() => onOpenScheduler(cand)}
                                className="p-1 text-slate-400 hover:text-blue-700 hover:bg-blue-50 rounded transition-colors cursor-pointer"
                                title="Schedule interview"
                              >
                                <Calendar className="w-3 h-3" />
                              </button>
                            )}

                            {onOpenFeedbackModal && (
                              <button
                                type="button"
                                onClick={() => onOpenFeedbackModal(cand)}
                                className="p-1 text-slate-400 hover:text-[#0D7A5F] hover:bg-emerald-50 rounded transition-colors cursor-pointer"
                                title="Scorecard & Feedback"
                              >
                                <ClipboardCheck className="w-3 h-3" />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => onInspectCandidate(cand.candidate_id)}
                              className="p-1 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                              title="Inspect candidate dossier"
                            >
                              <Eye className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Column Footer */}
              <div className="px-3 py-2 border-t border-slate-200 text-[10px] text-slate-500 flex items-center justify-between bg-white">
                <span>{bp.shortLabel}</span>
                <span className="font-mono tabular-nums">
                  {candidates.length > 0
                    ? `${Math.round((stageCandidates.length / candidates.length) * 100)}%`
                    : '0%'}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
