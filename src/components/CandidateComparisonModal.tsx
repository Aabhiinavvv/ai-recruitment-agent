import React, { useState, useEffect, useMemo } from 'react';
import { Candidate, DimensionScores, HiringBrief, CandidatePersona } from '../types';
import { generateCandidatePersona } from '../services/personaGenerator';
import { getCandidateATSScore } from '../services/atsScoringEngine';
import { DualCandidateComparisonGraphs } from './CandidateComparisonCharts';
import { getCandidateStage } from './HiringWorkflowTab';
import {
  X,
  ArrowLeftRight,
  CheckCircle2,
  Scale,
  Copy,
  Check,
  BarChart3,
  Layers,
  Table2,
  UserCheck,
  HelpCircle,
  Target,
} from 'lucide-react';

interface CandidateComparisonModalProps {
  candidateA: Candidate;
  candidateB: Candidate;
  allCandidates: Candidate[];
  onSelectCandidateA: (candidate: Candidate) => void;
  onSelectCandidateB: (candidate: Candidate) => void;
  onClose: () => void;
  cutoffScore?: number;
  brief?: HiringBrief | null;
  onOpenPersonaModal?: (candidate: Candidate) => void;
}

export const DIMENSION_CONFIG = [
  { key: 'technical', label: 'Technical', fullName: 'Technical Competency', weight: '30%', weightVal: 0.30, benchmark: 75 },
  { key: 'experience', label: 'Experience', fullName: 'Relevant Experience', weight: '20%', weightVal: 0.20, benchmark: 70 },
  { key: 'education', label: 'Education', fullName: 'Education & Degree', weight: '10%', weightVal: 0.10, benchmark: 70 },
  { key: 'projects', label: 'Projects', fullName: 'Practical Projects', weight: '15%', weightVal: 0.15, benchmark: 75 },
  { key: 'domain', label: 'Domain', fullName: 'Domain Knowledge', weight: '15%', weightVal: 0.15, benchmark: 70 },
  { key: 'communication', label: 'Communication', fullName: 'Communication Clarity', weight: '10%', weightVal: 0.10, benchmark: 75 },
] as const;

type ModalComparisonTab = 'overview-graphs' | 'aspect-matrix' | 'split-persona' | 'all-in-one';

export const CandidateComparisonModal: React.FC<CandidateComparisonModalProps> = ({
  candidateA,
  candidateB,
  allCandidates,
  onSelectCandidateA,
  onSelectCandidateB,
  onClose,
  cutoffScore = 75,
  brief = null,
  onOpenPersonaModal,
}) => {
  const [activeTab, setActiveTab] = useState<ModalComparisonTab>('overview-graphs');
  const [copiedBrief, setCopiedBrief] = useState(false);
  const [copiedProbeKey, setCopiedProbeKey] = useState<string | null>(null);

  const personaA: CandidatePersona = useMemo(() => {
    return candidateA.persona || generateCandidatePersona(candidateA, brief);
  }, [candidateA, brief]);

  const personaB: CandidatePersona = useMemo(() => {
    return candidateB.persona || generateCandidatePersona(candidateB, brief);
  }, [candidateB, brief]);

  const atsA = useMemo(
    () => candidateA.ats_analysis || getCandidateATSScore(candidateA, brief),
    [candidateA, brief]
  );
  const atsB = useMemo(
    () => candidateB.ats_analysis || getCandidateATSScore(candidateB, brief),
    [candidateB, brief]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, []);

  const dimensionAnalysis = DIMENSION_CONFIG.map(({ key, label, fullName, weight }) => {
    const scoreA = candidateA.dimension_scores[key as keyof DimensionScores] ?? 0;
    const scoreB = candidateB.dimension_scores[key as keyof DimensionScores] ?? 0;
    const delta = scoreA - scoreB;
    const leader = delta > 0 ? 'A' : delta < 0 ? 'B' : 'tie';
    const absDelta = Math.abs(delta);
    const evidenceA =
      candidateA.dimension_evidence?.[key] || 'Evaluated from resume & credentials.';
    const evidenceB =
      candidateB.dimension_evidence?.[key] || 'Evaluated from resume & credentials.';

    return {
      key,
      label,
      fullName,
      weight,
      scoreA,
      scoreB,
      delta,
      leader,
      absDelta,
      evidenceA,
      evidenceB,
    };
  });

  const aWins = dimensionAnalysis.filter((d) => d.leader === 'A').length;
  const bWins = dimensionAnalysis.filter((d) => d.leader === 'B').length;
  const ties = dimensionAnalysis.filter((d) => d.leader === 'tie').length;
  const overallDelta = candidateA.overall_score - candidateB.overall_score;

  const bestEdgeA = [...dimensionAnalysis]
    .filter((d) => d.delta > 0)
    .sort((x, y) => y.delta - x.delta)[0];
  const bestEdgeB = [...dimensionAnalysis]
    .filter((d) => d.delta < 0)
    .sort((x, y) => x.delta - y.delta)[0];

  const allSkills = Array.from(
    new Set([
      ...Object.keys(candidateA.skill_scores || {}),
      ...Object.keys(candidateB.skill_scores || {}),
    ])
  ).sort();

  const atsScoreA = candidateA.ats_score ?? atsA.overall_ats_score;
  const atsScoreB = candidateB.ats_score ?? atsB.overall_ats_score;

  const aspectRows = [
    {
      aspect: 'Overall Match Score',
      detail: 'Weighted alignment with target role requirements',
      valA: `${candidateA.overall_score}%`,
      valB: `${candidateB.overall_score}%`,
      winner:
        candidateA.overall_score > candidateB.overall_score
          ? 'A'
          : candidateB.overall_score > candidateA.overall_score
            ? 'B'
            : 'tie',
    },
    {
      aspect: 'ATS Resume Compatibility',
      detail: 'Keyword match, structure & quantified outcomes',
      valA: `${atsScoreA}% · ${atsA.tier}`,
      valB: `${atsScoreB}% · ${atsB.tier}`,
      winner: atsScoreA > atsScoreB ? 'A' : atsScoreB > atsScoreA ? 'B' : 'tie',
    },
    {
      aspect: 'Pipeline Stage & Decision',
      detail: 'Current stage and hiring review status',
      valA: `${getCandidateStage(candidateA)} · ${candidateA.decision_status}`,
      valB: `${getCandidateStage(candidateB)} · ${candidateB.decision_status}`,
      winner: 'neutral',
    },
    {
      aspect: 'Experience & Role Level',
      detail: 'Years of experience & detected seniority',
      valA: `${candidateA.experience_years || 'Not listed'} · ${candidateA.detected_title || candidateA.role}`,
      valB: `${candidateB.experience_years || 'Not listed'} · ${candidateB.detected_title || candidateB.role}`,
      winner:
        (candidateA.dimension_scores?.experience ?? 0) >
        (candidateB.dimension_scores?.experience ?? 0)
          ? 'A'
          : (candidateB.dimension_scores?.experience ?? 0) >
              (candidateA.dimension_scores?.experience ?? 0)
            ? 'B'
            : 'tie',
    },
    {
      aspect: 'Education & Credentials',
      detail: 'Degree alignment with role bar',
      valA: candidateA.education_summary || `${candidateA.dimension_scores.education}% match`,
      valB: candidateB.education_summary || `${candidateB.dimension_scores.education}% match`,
      winner:
        (candidateA.dimension_scores?.education ?? 0) >
        (candidateB.dimension_scores?.education ?? 0)
          ? 'A'
          : (candidateB.dimension_scores?.education ?? 0) >
              (candidateA.dimension_scores?.education ?? 0)
            ? 'B'
            : 'tie',
    },
    {
      aspect: 'Coding Evaluation',
      detail: 'Automated / live coding round result',
      valA:
        candidateA.rounds?.coding?.evaluation?.score !== undefined
          ? `${candidateA.rounds.coding.evaluation.score}% (${candidateA.rounds.coding.decision || 'reviewed'})`
          : 'Not evaluated yet',
      valB:
        candidateB.rounds?.coding?.evaluation?.score !== undefined
          ? `${candidateB.rounds.coding.evaluation.score}% (${candidateB.rounds.coding.decision || 'reviewed'})`
          : 'Not evaluated yet',
      winner:
        (candidateA.rounds?.coding?.evaluation?.score ?? -1) >
        (candidateB.rounds?.coding?.evaluation?.score ?? -1)
          ? 'A'
          : (candidateB.rounds?.coding?.evaluation?.score ?? -1) >
              (candidateA.rounds?.coding?.evaluation?.score ?? -1)
            ? 'B'
            : 'neutral',
    },
    {
      aspect: 'Interview Debrief Recommendation',
      detail: 'Latest AI or panel interview verdict',
      valA: candidateA.interview_feedback_reports?.[0]
        ? `${candidateA.interview_feedback_reports[0].overallRecommendation} (${candidateA.interview_feedback_reports[0].conclusion?.compositeScore ?? '—'}%)`
        : 'Pending interview',
      valB: candidateB.interview_feedback_reports?.[0]
        ? `${candidateB.interview_feedback_reports[0].overallRecommendation} (${candidateB.interview_feedback_reports[0].conclusion?.compositeScore ?? '—'}%)`
        : 'Pending interview',
      winner: 'neutral',
    },
    {
      aspect: 'Missing Required Skills',
      detail: 'Required brief skills not yet evidenced',
      valA:
        candidateA.missing_skills.length > 0
          ? candidateA.missing_skills.slice(0, 4).join(', ')
          : 'No skill gaps detected',
      valB:
        candidateB.missing_skills.length > 0
          ? candidateB.missing_skills.slice(0, 4).join(', ')
          : 'No skill gaps detected',
      winner:
        candidateA.missing_skills.length < candidateB.missing_skills.length
          ? 'A'
          : candidateB.missing_skills.length < candidateA.missing_skills.length
            ? 'B'
            : 'tie',
    },
  ];

  const handleSwapCandidates = () => {
    const prevA = candidateA;
    onSelectCandidateA(candidateB);
    onSelectCandidateB(prevA);
  };

  const handleCopyProbe = (probeText: string, key: string) => {
    navigator.clipboard.writeText(probeText);
    setCopiedProbeKey(key);
    setTimeout(() => {
      setCopiedProbeKey(null);
    }, 2000);
  };

  const handleCopyComparisonBrief = () => {
    const roleTitle = brief?.job_title || 'Role';
    const briefMarkdown = `## Head-to-Head Candidate Comparison: ${candidateA.name} vs ${candidateB.name}
Target Position: ${roleTitle} (Cutoff: ${cutoffScore}%)

### Overall & Dimension Matchup
- ${candidateA.name}: Overall ${candidateA.overall_score}% | ATS ${atsScoreA}% (Tech: ${candidateA.dimension_scores.technical}%, Exp: ${candidateA.dimension_scores.experience}%)
- ${candidateB.name}: Overall ${candidateB.overall_score}% | ATS ${atsScoreB}% (Tech: ${candidateB.dimension_scores.technical}%, Exp: ${candidateB.dimension_scores.experience}%)
- Dimensions Led: ${candidateA.name} (${aWins}) | ${candidateB.name} (${bWins}) | Tied (${ties})

### Candidate Personas
- ${candidateA.name} (${personaA.archetype} — ${personaA.fitSignal}): ${personaA.superpower}
- ${candidateB.name} (${personaB.archetype} — ${personaB.fitSignal}): ${personaB.superpower}
`;
    navigator.clipboard.writeText(briefMarkdown);
    setCopiedBrief(true);
    setTimeout(() => setCopiedBrief(false), 2200);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 md:p-6 bg-slate-900/75 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-7xl max-h-[94vh] flex flex-col overflow-hidden text-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Top Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600 shrink-0">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base sm:text-lg">
                Candidate Side-by-Side Comparison
              </h3>
              <p className="text-xs text-slate-500">
                Visual bar and radar graphs, full aspect table, verified strengths, and interview probes.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center bg-slate-200/80 p-1 rounded-lg text-xs font-medium">
              {[
                { id: 'overview-graphs', label: 'Graphs & Overview', icon: BarChart3 },
                { id: 'aspect-matrix', label: 'Every Aspect', icon: Table2 },
                { id: 'split-persona', label: 'Personas & Probes', icon: UserCheck },
                { id: 'all-in-one', label: 'All Sections', icon: Layers },
              ].map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id as ModalComparisonTab)}
                  className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTab === id
                      ? 'bg-white text-slate-900 font-semibold shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleCopyComparisonBrief}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                copiedBrief
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-300'
              }`}
            >
              {copiedBrief ? (
                <Check className="w-3.5 h-3.5 text-white" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-600" />
              )}
              <span>{copiedBrief ? 'Copied Brief!' : 'Copy Brief'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              title="Close comparison (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Sticky Candidate Selector Bar */}
        <div className="px-4 sm:px-6 py-3 bg-white border-b border-slate-200 grid grid-cols-1 md:grid-cols-11 gap-3 items-center sticky top-0 z-20">
          <div className="md:col-span-5 flex items-center gap-3 p-2.5 rounded-xl bg-indigo-50/60 border border-indigo-200">
            <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white flex flex-col items-center justify-center shrink-0 tabular-nums">
              <span className="font-bold text-sm leading-tight">{candidateA.overall_score}%</span>
              <span className="text-[9px] font-medium opacity-90">Match</span>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-semibold text-indigo-700">
                  Candidate A · {personaA.archetype}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  ATS {atsScoreA}%
                </span>
              </div>
              <select
                value={candidateA.candidate_id}
                onChange={(e) => {
                  const target = allCandidates.find((c) => c.candidate_id === e.target.value);
                  if (target) onSelectCandidateA(target);
                }}
                className="w-full text-xs font-semibold text-slate-800 bg-white border border-indigo-200 rounded-lg p-1.5 focus:outline-none focus:ring-1 focus:ring-indigo-500 truncate"
              >
                {allCandidates.map((c) => (
                  <option
                    key={c.candidate_id}
                    value={c.candidate_id}
                    disabled={c.candidate_id === candidateB.candidate_id}
                  >
                    {c.name} — {c.overall_score}% (Tech: {c.dimension_scores.technical}%)
                    {c.candidate_id === candidateB.candidate_id ? ' (Selected as B)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="md:col-span-1 flex flex-col items-center justify-center">
            <button
              type="button"
              onClick={handleSwapCandidates}
              className="p-2.5 rounded-full bg-slate-100 hover:bg-indigo-100 text-slate-600 hover:text-indigo-700 border border-slate-200 transition-colors cursor-pointer"
              title="Swap Candidate A and Candidate B sides"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </button>
          </div>

          <div className="md:col-span-5 flex items-center gap-3 p-2.5 rounded-xl bg-teal-50/60 border border-teal-200">
            <div className="w-11 h-11 rounded-xl bg-teal-600 text-white flex flex-col items-center justify-center shrink-0 tabular-nums">
              <span className="font-bold text-sm leading-tight">{candidateB.overall_score}%</span>
              <span className="text-[9px] font-medium opacity-90">Match</span>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-semibold text-teal-800">
                  Candidate B · {personaB.archetype}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  ATS {atsScoreB}%
                </span>
              </div>
              <select
                value={candidateB.candidate_id}
                onChange={(e) => {
                  const target = allCandidates.find((c) => c.candidate_id === e.target.value);
                  if (target) onSelectCandidateB(target);
                }}
                className="w-full text-xs font-semibold text-slate-800 bg-white border border-teal-200 rounded-lg p-1.5 focus:outline-none focus:ring-1 focus:ring-teal-500 truncate"
              >
                {allCandidates.map((c) => (
                  <option
                    key={c.candidate_id}
                    value={c.candidate_id}
                    disabled={c.candidate_id === candidateA.candidate_id}
                  >
                    {c.name} — {c.overall_score}% (Tech: {c.dimension_scores.technical}%)
                    {c.candidate_id === candidateA.candidate_id ? ' (Selected as A)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 bg-slate-50/40">
          {/* Plain-English Head-to-Head Summary */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-900">Quick Decision Summary</span>
              <span className="text-slate-500 tabular-nums">
                {candidateA.name.split(' ')[0]} leads {aWins} dimensions ·{' '}
                {candidateB.name.split(' ')[0]} leads {bWins} dimensions
                {ties > 0 ? ` · ${ties} tied` : ''}
              </span>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed">
              {overallDelta > 0 ? (
                <>
                  <strong className="text-indigo-700">{candidateA.name}</strong> leads overall by{' '}
                  <strong className="tabular-nums">+{overallDelta}%</strong> ({candidateA.overall_score}% vs{' '}
                  {candidateB.overall_score}%).
                </>
              ) : overallDelta < 0 ? (
                <>
                  <strong className="text-teal-700">{candidateB.name}</strong> leads overall by{' '}
                  <strong className="tabular-nums">+{Math.abs(overallDelta)}%</strong> ({candidateB.overall_score}% vs{' '}
                  {candidateA.overall_score}%).
                </>
              ) : (
                <>
                  Both candidates tie at{' '}
                  <strong className="tabular-nums">{candidateA.overall_score}%</strong> overall match.
                </>
              )}{' '}
              {bestEdgeA && (
                <>
                  {candidateA.name.split(' ')[0]} stands out most in{' '}
                  <strong>{bestEdgeA.fullName}</strong> (+{bestEdgeA.delta}%).{' '}
                </>
              )}
              {bestEdgeB && (
                <>
                  {candidateB.name.split(' ')[0]} has the clearest edge in{' '}
                  <strong>{bestEdgeB.fullName}</strong> (+{Math.abs(bestEdgeB.delta)}%).
                </>
              )}
            </p>
          </div>

          {/* VIEW 1: GRAPHS & DIMENSION BARS */}
          {(activeTab === 'overview-graphs' || activeTab === 'all-in-one') && (
            <div className="space-y-6">
              <DualCandidateComparisonGraphs
                candidateA={candidateA}
                candidateB={candidateB}
                cutoffScore={cutoffScore}
                initialLayout="both"
              />

              {/* 6-Dimension Differential Breakdown */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-semibold text-slate-900 text-sm">
                    6-Dimension Differential Breakdown &amp; Evidence
                  </h4>
                  <span className="text-xs text-slate-500">
                    Direct bar comparison with verified resume rationale
                  </span>
                </div>

                <div className="divide-y divide-slate-100">
                  {dimensionAnalysis.map((dim) => {
                    const aIsAhead = dim.leader === 'A';
                    const bIsAhead = dim.leader === 'B';

                    return (
                      <div key={dim.key} className="p-4 hover:bg-slate-50/50 transition-colors">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900 text-sm">
                              {dim.fullName}
                            </span>
                            <span className="text-slate-500 tabular-nums">
                              · Weight: {dim.weight}
                            </span>
                          </div>

                          <div className="font-semibold tabular-nums">
                            {aIsAhead ? (
                              <span className="text-indigo-700">
                                {candidateA.name.split(' ')[0]} leads by +{dim.absDelta}%
                              </span>
                            ) : bIsAhead ? (
                              <span className="text-teal-700">
                                {candidateB.name.split(' ')[0]} leads by +{dim.absDelta}%
                              </span>
                            ) : (
                              <span className="text-slate-500">Tied at {dim.scoreA}%</span>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="space-y-1">
                            <div className="flex justify-between text-xs tabular-nums">
                              <span className="font-medium text-slate-700">{candidateA.name}</span>
                              <span className="font-bold text-indigo-700">{dim.scoreA}%</span>
                            </div>
                            <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                              <div
                                className="bg-indigo-600 h-full rounded-full"
                                style={{ width: `${Math.min(100, Math.max(0, dim.scoreA))}%` }}
                              />
                            </div>
                            <p className="text-[11px] text-slate-500 mt-1">{dim.evidenceA}</p>
                          </div>

                          <div className="space-y-1">
                            <div className="flex justify-between text-xs tabular-nums">
                              <span className="font-medium text-slate-700">{candidateB.name}</span>
                              <span className="font-bold text-teal-700">{dim.scoreB}%</span>
                            </div>
                            <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                              <div
                                className="bg-teal-600 h-full rounded-full"
                                style={{ width: `${Math.min(100, Math.max(0, dim.scoreB))}%` }}
                              />
                            </div>
                            <p className="text-[11px] text-slate-500 mt-1">{dim.evidenceB}</p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* VIEW 2: EVERY ASPECT TABLE & FULL SKILL LIST */}
          {(activeTab === 'aspect-matrix' || activeTab === 'all-in-one') && (
            <div className="space-y-6">
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200">
                  <h4 className="font-semibold text-slate-900 text-sm">
                    Complete Candidate Aspect Matrix
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Every hiring factor compared cleanly side-by-side so nothing is missed.
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600">
                        <th className="py-3 px-4 font-semibold w-[26%]">Hiring Aspect</th>
                        <th className="py-3 px-4 font-semibold text-indigo-700 w-[30%]">
                          {candidateA.name}
                        </th>
                        <th className="py-3 px-4 font-semibold text-teal-700 w-[30%]">
                          {candidateB.name}
                        </th>
                        <th className="py-3 px-4 font-semibold text-right w-[14%]">Edge</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {aspectRows.map((row) => (
                        <tr key={row.aspect} className="hover:bg-slate-50/60">
                          <td className="py-3 px-4 align-top">
                            <div className="font-semibold text-slate-900">{row.aspect}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5">{row.detail}</div>
                          </td>
                          <td
                            className={`py-3 px-4 align-top tabular-nums ${
                              row.winner === 'A'
                                ? 'bg-indigo-50/40 font-semibold text-slate-900'
                                : 'text-slate-700'
                            }`}
                          >
                            {row.valA}
                          </td>
                          <td
                            className={`py-3 px-4 align-top tabular-nums ${
                              row.winner === 'B'
                                ? 'bg-teal-50/40 font-semibold text-slate-900'
                                : 'text-slate-700'
                            }`}
                          >
                            {row.valB}
                          </td>
                          <td className="py-3 px-4 align-top text-right font-semibold whitespace-nowrap">
                            {row.winner === 'A' ? (
                              <span className="text-indigo-700">
                                {candidateA.name.split(' ')[0]}
                              </span>
                            ) : row.winner === 'B' ? (
                              <span className="text-teal-700">
                                {candidateB.name.split(' ')[0]}
                              </span>
                            ) : row.winner === 'tie' ? (
                              <span className="text-slate-500">Even</span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {allSkills.length > 0 && (
                <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 text-sm flex items-center gap-1.5">
                      <Target className="w-4 h-4 text-indigo-600" />
                      <span>All Evaluated Skills Matchup ({allSkills.length} Skills, 1–10 Scale)</span>
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                    {allSkills.map((skill) => {
                      const sA = candidateA.skill_scores?.[skill];
                      const sB = candidateB.skill_scores?.[skill];
                      const diff = (sA ?? 0) - (sB ?? 0);

                      return (
                        <div
                          key={skill}
                          className="p-3 bg-slate-50/70 rounded-lg border border-slate-200 space-y-1.5"
                        >
                          <div className="flex items-center justify-between font-semibold text-slate-900">
                            <span className="truncate">{skill}</span>
                            {diff !== 0 && (
                              <span
                                className={`text-[11px] tabular-nums ${
                                  diff > 0 ? 'text-indigo-700' : 'text-teal-700'
                                }`}
                              >
                                {diff > 0
                                  ? `+${diff} ${candidateA.name.split(' ')[0]}`
                                  : `+${Math.abs(diff)} ${candidateB.name.split(' ')[0]}`}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center justify-between text-[11px] tabular-nums">
                            <span className="text-indigo-700 font-medium">
                              {candidateA.name.split(' ')[0]}:{' '}
                              <strong>{sA !== undefined ? `${sA}/10` : '—'}</strong>
                            </span>
                            <span className="text-teal-700 font-medium">
                              {candidateB.name.split(' ')[0]}:{' '}
                              <strong>{sB !== undefined ? `${sB}/10` : '—'}</strong>
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* VIEW 3: PERSONAS, STRENGTHS & INTERVIEW PROBES */}
          {(activeTab === 'split-persona' || activeTab === 'all-in-one') && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {[
                {
                  side: 'A',
                  cand: candidateA,
                  persona: personaA,
                  accentText: 'text-indigo-700',
                  borderTone: 'border-indigo-200',
                },
                {
                  side: 'B',
                  cand: candidateB,
                  persona: personaB,
                  accentText: 'text-teal-700',
                  borderTone: 'border-teal-200',
                },
              ].map(({ side, cand, persona, accentText, borderTone }) => (
                <div
                  key={side}
                  className={`space-y-4 rounded-xl border ${borderTone} bg-white p-5`}
                >
                  <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <h4 className="font-bold text-slate-900 text-base">{cand.name}</h4>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {persona.archetype} · {persona.fitSignal}
                      </p>
                      <p className="text-xs text-slate-500 italic mt-1">&ldquo;{persona.tagline}&rdquo;</p>
                    </div>
                    {onOpenPersonaModal && (
                      <button
                        type="button"
                        onClick={() => onOpenPersonaModal(cand)}
                        className="px-2.5 py-1 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md text-xs font-medium text-slate-700 whitespace-nowrap cursor-pointer"
                      >
                        Full Persona
                      </button>
                    )}
                  </div>

                  <div className="space-y-1">
                    <span className={`text-xs font-semibold ${accentText}`}>Key Superpower</span>
                    <p className="text-xs text-slate-700 leading-relaxed">{persona.superpower}</p>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Verified Strengths &amp; Business Impact</span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {persona.strengths.map((s, idx) => (
                        <div key={idx} className="py-2 space-y-0.5 text-xs">
                          <div className="font-semibold text-slate-900">{s.trait}</div>
                          <p className="text-[11px] text-slate-600">Evidence: {s.evidence}</p>
                          <p className="text-[11px] text-emerald-700 font-medium">
                            Impact: {s.businessImpact}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      <HelpCircle className="w-3.5 h-3.5 text-amber-600" />
                      <span>Growth Areas &amp; Interview Probes</span>
                    </div>
                    <div className="space-y-2">
                      {persona.growthAreas.map((g, idx) => {
                        const probeKey = `${side}-probe-${idx}`;
                        const isCopied = copiedProbeKey === probeKey;
                        return (
                          <div
                            key={idx}
                            className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5 text-xs"
                          >
                            <div className="font-semibold text-slate-900">{g.area}</div>
                            <p className="text-[11px] text-slate-600">{g.context}</p>
                            <div className="flex items-start justify-between gap-2 pt-1 text-[11px] text-amber-900">
                              <span>
                                <strong>Probe:</strong> &ldquo;{g.interviewProbe}&rdquo;
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyProbe(g.interviewProbe, probeKey)}
                                className="p-1 rounded hover:bg-slate-200 text-slate-600 shrink-0 cursor-pointer"
                                title="Copy interview probe"
                              >
                                {isCopied ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 bg-white border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <span className="text-slate-500">
            Comparing {candidateA.name} vs {candidateB.name} · Target cutoff: {cutoffScore}%
          </span>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSwapCandidates}
              className="px-3 py-1.5 bg-white text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-100 font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Swap Sides</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-lg transition-colors cursor-pointer"
            >
              Done Comparing
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
