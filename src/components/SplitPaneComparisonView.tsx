import React, { useState, useMemo } from 'react';
import {
  Candidate,
  CandidatePersona,
  DimensionScores,
  HiringBrief,
} from '../types';
import { generateCandidatePersona } from '../services/personaGenerator';
import { getCandidateATSScore } from '../services/atsScoringEngine';
import { getCandidateStage } from './HiringWorkflowTab';
import { DualCandidateComparisonGraphs } from './CandidateComparisonCharts';
import {
  ArrowLeftRight,
  CheckCircle2,
  AlertCircle,
  Scale,
  Calendar,
  Eye,
  BarChart3,
  ListFilter,
  Award,
  Layers,
  Table2,
  UserCheck,
  Copy,
  Check,
} from 'lucide-react';

interface SplitPaneComparisonViewProps {
  candidates: Candidate[];
  candidateAId: string | null;
  candidateBId: string | null;
  onSelectCandidateA: (candidateId: string) => void;
  onSelectCandidateB: (candidateId: string) => void;
  onSelectPair?: (candidateAId: string, candidateBId: string) => void;
  onSwapCandidates: () => void;
  brief: HiringBrief | null;
  cutoffScore?: number;
  onInspectCandidate?: (candidateId: string) => void;
  onOpenScheduler?: (candidate: Candidate) => void;
  onOpenPersona?: (candidate: Candidate) => void;
  onAdvanceCandidate?: (candidateId: string) => void;
  onBackToList?: () => void;
}

interface RubricDimensionSpec {
  key: keyof DimensionScores;
  label: string;
  defaultCriterion: string;
  defaultWeight: number;
}

const RUBRIC_DIMENSIONS: RubricDimensionSpec[] = [
  {
    key: 'technical',
    label: 'Technical',
    defaultCriterion: 'Technical proficiency in required skill stack',
    defaultWeight: 30,
  },
  {
    key: 'experience',
    label: 'Experience',
    defaultCriterion: 'Demonstrated production experience and career progression',
    defaultWeight: 20,
  },
  {
    key: 'education',
    label: 'Education',
    defaultCriterion: 'Education credentials or recognized technical degree',
    defaultWeight: 10,
  },
  {
    key: 'projects',
    label: 'Projects',
    defaultCriterion: 'Practical project outcomes, open-source or system impact',
    defaultWeight: 15,
  },
  {
    key: 'domain',
    label: 'Domain',
    defaultCriterion: 'Target industry domain knowledge & architecture concepts',
    defaultWeight: 15,
  },
  {
    key: 'communication',
    label: 'Communication',
    defaultCriterion: 'Clear communication, documentation, and structured thought',
    defaultWeight: 10,
  },
];

type ComparisonSectionTab = 'graphs' | 'matrix' | 'rubric' | 'strengths' | 'all';

export const SplitPaneComparisonView: React.FC<SplitPaneComparisonViewProps> = ({
  candidates,
  candidateAId,
  candidateBId,
  onSelectCandidateA,
  onSelectCandidateB,
  onSelectPair,
  onSwapCandidates,
  brief,
  cutoffScore = 75,
  onInspectCandidate,
  onOpenScheduler,
  onOpenPersona,
  onAdvanceCandidate,
  onBackToList,
}) => {
  const [activeSection, setActiveSection] = useState<ComparisonSectionTab>('all');
  const [copiedSummary, setCopiedSummary] = useState<boolean>(false);

  const sortedByScore = useMemo(
    () => [...candidates].sort((a, b) => b.overall_score - a.overall_score),
    [candidates]
  );

  const candidateA = useMemo(() => {
    return (
      candidates.find((c) => c.candidate_id === candidateAId) ||
      sortedByScore[0] ||
      candidates[0] ||
      null
    );
  }, [candidates, candidateAId, sortedByScore]);

  const candidateB = useMemo(() => {
    const found = candidates.find((c) => c.candidate_id === candidateBId);
    if (found && found.candidate_id !== candidateA?.candidate_id) {
      return found;
    }
    return (
      sortedByScore.find((c) => c.candidate_id !== candidateA?.candidate_id) ||
      sortedByScore[1] ||
      null
    );
  }, [candidates, candidateBId, candidateA, sortedByScore]);

  const rubricDimensions = useMemo(() => {
    const criteriaList = brief?.evaluation_rubric?.criteria || [];
    return RUBRIC_DIMENSIONS.map((spec, idx) => {
      const matchedCriterion =
        criteriaList.find((c) => c.criterion.toLowerCase().includes(spec.key)) ||
        criteriaList[idx];
      return {
        key: spec.key,
        label: spec.label,
        criterion: matchedCriterion?.criterion || spec.defaultCriterion,
        weightPercent: matchedCriterion?.weight_percent ?? spec.defaultWeight,
      };
    });
  }, [brief]);

  const personaA: CandidatePersona | null = useMemo(() => {
    if (!candidateA) return null;
    return candidateA.persona || generateCandidatePersona(candidateA, brief);
  }, [candidateA, brief]);

  const personaB: CandidatePersona | null = useMemo(() => {
    if (!candidateB) return null;
    return candidateB.persona || generateCandidatePersona(candidateB, brief);
  }, [candidateB, brief]);

  const atsA = useMemo(() => {
    if (!candidateA) return null;
    return candidateA.ats_analysis || getCandidateATSScore(candidateA, brief);
  }, [candidateA, brief]);

  const atsB = useMemo(() => {
    if (!candidateB) return null;
    return candidateB.ats_analysis || getCandidateATSScore(candidateB, brief);
  }, [candidateB, brief]);

  const handleChangeA = (newId: string) => {
    if (candidateB && newId === candidateB.candidate_id && candidateA) {
      onSwapCandidates();
      return;
    }
    onSelectCandidateA(newId);
  };

  const handleChangeB = (newId: string) => {
    if (candidateA && newId === candidateA.candidate_id && candidateB) {
      onSwapCandidates();
      return;
    }
    onSelectCandidateB(newId);
  };

  const handleSelectTopTwo = () => {
    if (sortedByScore.length >= 2) {
      const topA = sortedByScore[0].candidate_id;
      const topB = sortedByScore[1].candidate_id;
      if (onSelectPair) {
        onSelectPair(topA, topB);
      } else {
        onSelectCandidateA(topA);
        onSelectCandidateB(topB);
      }
    }
  };

  if (candidates.length < 2 || !candidateA || !candidateB) {
    return (
      <div className="p-8 text-center space-y-3">
        <Scale className="w-7 h-7 text-slate-400 mx-auto" />
        <h3 className="text-sm font-semibold text-slate-900">
          Add at least two candidates to compare side-by-side
        </h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Upload two or more candidate resumes so you can compare scores, skill graphs, and hiring aspects side-by-side.
        </p>
        {onBackToList && (
          <button
            type="button"
            onClick={onBackToList}
            className="px-3.5 py-1.5 bg-indigo-600 text-white text-xs font-semibold rounded-lg hover:bg-indigo-700 cursor-pointer"
          >
            Back to Candidate List
          </button>
        )}
      </div>
    );
  }

  const dimensionComparisons = rubricDimensions.map((dim) => {
    const scoreA = candidateA.dimension_scores?.[dim.key] ?? 0;
    const scoreB = candidateB.dimension_scores?.[dim.key] ?? 0;
    const weightedA = Number(((scoreA * dim.weightPercent) / 100).toFixed(1));
    const weightedB = Number(((scoreB * dim.weightPercent) / 100).toFixed(1));
    const diff = scoreA - scoreB;
    const leader: 'A' | 'B' | 'tie' = diff > 0 ? 'A' : diff < 0 ? 'B' : 'tie';
    const evidenceA =
      candidateA.dimension_evidence?.[dim.key] ||
      candidateA.dimension_evidence?.[dim.label] ||
      '';
    const evidenceB =
      candidateB.dimension_evidence?.[dim.key] ||
      candidateB.dimension_evidence?.[dim.label] ||
      '';

    return {
      ...dim,
      scoreA,
      scoreB,
      weightedA,
      weightedB,
      diff,
      leader,
      evidenceA,
      evidenceB,
    };
  });

  const weightedTotalA = dimensionComparisons.reduce((sum, d) => sum + d.weightedA, 0).toFixed(1);
  const weightedTotalB = dimensionComparisons.reduce((sum, d) => sum + d.weightedB, 0).toFixed(1);
  const winsA = dimensionComparisons.filter((d) => d.leader === 'A').length;
  const winsB = dimensionComparisons.filter((d) => d.leader === 'B').length;
  const tiesCount = dimensionComparisons.filter((d) => d.leader === 'tie').length;
  const overallDelta = candidateA.overall_score - candidateB.overall_score;

  const bestEdgeA = [...dimensionComparisons]
    .filter((d) => d.diff > 0)
    .sort((x, y) => y.diff - x.diff)[0];
  const bestEdgeB = [...dimensionComparisons]
    .filter((d) => d.diff < 0)
    .sort((x, y) => x.diff - y.diff)[0];

  const atsScoreA = candidateA.ats_score ?? atsA?.overall_ats_score ?? 0;
  const atsScoreB = candidateB.ats_score ?? atsB?.overall_ats_score ?? 0;

  const getCodingSummary = (cand: Candidate): string => {
    const evalScore = cand.rounds?.coding?.evaluation?.score;
    const decision = cand.rounds?.coding?.decision;
    if (evalScore !== undefined) {
      return `${evalScore}%${decision ? ` · ${decision === 'pass' ? 'Passed' : 'Not advancing'}` : ''}`;
    }
    if (cand.rounds?.coding?.challenge) return 'Challenge assigned (awaiting score)';
    return 'Not taken yet';
  };

  const getInterviewSummary = (cand: Candidate): string => {
    const latestFeedback = cand.interview_feedback_reports?.[0];
    if (latestFeedback) {
      const comp = latestFeedback.conclusion?.compositeScore;
      return `${latestFeedback.overallRecommendation}${comp ? ` (${comp}%)` : ''}`;
    }
    if (cand.rounds?.technical?.decision) {
      return `Technical: ${cand.rounds.technical.decision === 'pass' ? 'Pass' : 'Hold'}`;
    }
    return 'No interview feedback logged';
  };

  const getSkillsCount = (cand: Candidate): number =>
    Object.keys(cand.skill_scores || {}).length;

  const aspectRows: Array<{
    aspect: string;
    helper: string;
    valueA: string;
    valueB: string;
    winner: 'A' | 'B' | 'tie' | 'neutral';
  }> = [
    {
      aspect: 'Overall Role Match',
      helper: 'Weighted rubric alignment against job brief',
      valueA: `${candidateA.overall_score}% (${weightedTotalA} weighted pts)`,
      valueB: `${candidateB.overall_score}% (${weightedTotalB} weighted pts)`,
      winner:
        candidateA.overall_score > candidateB.overall_score
          ? 'A'
          : candidateB.overall_score > candidateA.overall_score
            ? 'B'
            : 'tie',
    },
    {
      aspect: 'ATS Resume Compatibility',
      helper: 'Keyword coverage, sections & measurable impact',
      valueA: `${atsScoreA}% · ${atsA?.tier || 'Evaluated'}`,
      valueB: `${atsScoreB}% · ${atsB?.tier || 'Evaluated'}`,
      winner: atsScoreA > atsScoreB ? 'A' : atsScoreB > atsScoreA ? 'B' : 'tie',
    },
    {
      aspect: 'Pipeline Stage & Status',
      helper: 'Current workflow progress & recruiter decision',
      valueA: `${getCandidateStage(candidateA)} · ${candidateA.decision_status}`,
      valueB: `${getCandidateStage(candidateB)} · ${candidateB.decision_status}`,
      winner: 'neutral',
    },
    {
      aspect: 'Experience & Seniority',
      helper: 'Years of experience & detected role title',
      valueA: `${candidateA.experience_years || 'Not specified'} · ${candidateA.detected_title || candidateA.role}`,
      valueB: `${candidateB.experience_years || 'Not specified'} · ${candidateB.detected_title || candidateB.role}`,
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
      aspect: 'Education Background',
      helper: 'Academic credentials & degree relevance',
      valueA: candidateA.education_summary || `${candidateA.dimension_scores?.education ?? 0}% education score`,
      valueB: candidateB.education_summary || `${candidateB.dimension_scores?.education ?? 0}% education score`,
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
      aspect: 'Coding Round',
      helper: 'Live coding challenge score & verdict',
      valueA: getCodingSummary(candidateA),
      valueB: getCodingSummary(candidateB),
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
      aspect: 'Interview Debrief Verdict',
      helper: 'Latest structured panel or AI interview recommendation',
      valueA: getInterviewSummary(candidateA),
      valueB: getInterviewSummary(candidateB),
      winner: 'neutral',
    },
    {
      aspect: 'Evaluated Technical Skills',
      helper: 'Number of scored stack competencies',
      valueA: `${getSkillsCount(candidateA)} skills scored`,
      valueB: `${getSkillsCount(candidateB)} skills scored`,
      winner:
        getSkillsCount(candidateA) > getSkillsCount(candidateB)
          ? 'A'
          : getSkillsCount(candidateB) > getSkillsCount(candidateA)
            ? 'B'
            : 'tie',
    },
    {
      aspect: 'Missing Required Skills',
      helper: 'Skills from job brief not evidenced in profile',
      valueA:
        candidateA.missing_skills.length > 0
          ? `${candidateA.missing_skills.length} gap(s): ${candidateA.missing_skills.slice(0, 3).join(', ')}`
          : 'Zero skill gaps',
      valueB:
        candidateB.missing_skills.length > 0
          ? `${candidateB.missing_skills.length} gap(s): ${candidateB.missing_skills.slice(0, 3).join(', ')}`
          : 'Zero skill gaps',
      winner:
        candidateA.missing_skills.length < candidateB.missing_skills.length
          ? 'A'
          : candidateB.missing_skills.length < candidateA.missing_skills.length
            ? 'B'
            : 'tie',
    },
    {
      aspect: 'Work Style & Archetype',
      helper: 'Candidate persona & collaboration profile',
      valueA: personaA ? `${personaA.archetype} · ${personaA.fitSignal}` : 'Profile pending',
      valueB: personaB ? `${personaB.archetype} · ${personaB.fitSignal}` : 'Profile pending',
      winner: 'neutral',
    },
  ];

  const handleCopyPlainComparison = () => {
    const summaryText = [
      `Candidate Comparison: ${candidateA.name} (${candidateA.overall_score}%) vs ${candidateB.name} (${candidateB.overall_score}%)`,
      `Target Role: ${brief?.job_title || candidateA.role} (Cutoff ${cutoffScore}%)`,
      `Dimensions Led: ${candidateA.name} (${winsA}) | ${candidateB.name} (${winsB}) | Tied (${tiesCount})`,
      '',
      ...aspectRows.map(
        (r) => `${r.aspect}: ${candidateA.name}: ${r.valueA} | ${candidateB.name}: ${r.valueB}`
      ),
    ].join('\n');
    navigator.clipboard.writeText(summaryText);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2000);
  };

  const renderPaneHeaderCard = (
    paneSide: 'A' | 'B',
    cand: Candidate,
    otherCand: Candidate,
    persona: CandidatePersona | null,
    weightedTotal: string,
    atsScore: number,
    onSelectId: (id: string) => void
  ) => {
    const isLeft = paneSide === 'A';
    const accentText = isLeft ? 'text-indigo-700' : 'text-teal-700';
    const paneDelta = isLeft ? overallDelta : -overallDelta;

    return (
      <div
        data-testid={`compare-pane-${paneSide}`}
        className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
      >
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
            <span className={`font-semibold ${accentText}`}>
              {isLeft ? 'Candidate A' : 'Candidate B'} · {getCandidateStage(cand)}
            </span>
            <span className="font-mono tabular-nums">ATS: {atsScore}%</span>
          </div>

          <div>
            <label htmlFor={`compare-select-${paneSide}`} className="sr-only">
              {isLeft ? 'Select Candidate A' : 'Select Candidate B'}
            </label>
            <select
              id={`compare-select-${paneSide}`}
              value={cand.candidate_id}
              onChange={(e) => onSelectId(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-semibold text-slate-900 focus:outline-none focus:border-indigo-500 cursor-pointer"
            >
              {candidates.map((item) => (
                <option key={item.candidate_id} value={item.candidate_id}>
                  {item.name} — {item.overall_score}% ({getCandidateStage(item)})
                  {item.candidate_id === otherCand.candidate_id ? ' [Swap Side]' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1 text-xs">
              <div className="text-slate-600 truncate">
                {cand.email}
                {cand.location ? ` · ${cand.location}` : ''}
              </div>
              {persona && (
                <div className="font-medium text-slate-800 truncate">
                  {persona.archetype} · {persona.fitSignal}
                </div>
              )}
              <div
                className={`font-medium ${
                  cand.decision_status.includes('Not proceeding')
                    ? 'text-rose-700'
                    : cand.decision_status.includes('Advanced') ||
                        cand.decision_status.includes('Hired')
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                }`}
              >
                {cand.decision_status}
              </div>
            </div>

            <div className="text-right shrink-0">
              <div className={`text-2xl font-bold tabular-nums leading-none ${accentText}`}>
                {cand.overall_score}%
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums mt-1">
                {weightedTotal} weighted pts
              </div>
              <div className="text-[11px] font-semibold mt-0.5 tabular-nums">
                {paneDelta > 0 ? (
                  <span className="text-emerald-700">+{paneDelta}% ahead</span>
                ) : paneDelta < 0 ? (
                  <span className="text-slate-500">{paneDelta}% behind</span>
                ) : (
                  <span className="text-slate-500">Tied overall</span>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
          {onInspectCandidate && (
            <button
              type="button"
              onClick={() => onInspectCandidate(cand.candidate_id)}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>View Details</span>
            </button>
          )}
          {onOpenPersona && (
            <button
              type="button"
              onClick={() => onOpenPersona(cand)}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <UserCheck className="w-3.5 h-3.5 text-indigo-600" />
              <span>Persona</span>
            </button>
          )}
          {onOpenScheduler && (
            <button
              type="button"
              onClick={() => onOpenScheduler(cand)}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Schedule</span>
            </button>
          )}
          {onAdvanceCandidate &&
            !cand.decision_status.includes('Advanced') &&
            !cand.decision_status.includes('Hired') && (
              <button
                type="button"
                onClick={() => onAdvanceCandidate(cand.candidate_id)}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ml-auto"
              >
                Advance
              </button>
            )}
        </div>
      </div>
    );
  };

  return (
    <div id="split-pane-comparison-view" className="p-5 sm:p-6 space-y-6 bg-slate-50/50">
      {/* Top Control Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Scale className="w-4 h-4 text-indigo-600" />
            <span>Side-by-Side Candidate Comparison</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Compare scores visually with bar and radar graphs, review every hiring aspect, and make clear decisions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onSwapCandidates}
            className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-slate-500" />
            <span>Swap Sides</span>
          </button>

          <button
            type="button"
            onClick={handleSelectTopTwo}
            className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Award className="w-3.5 h-3.5 text-indigo-600" />
            <span>Compare Top 2</span>
          </button>

          <button
            type="button"
            onClick={handleCopyPlainComparison}
            className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            {copiedSummary ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-slate-500" />
            )}
            <span>{copiedSummary ? 'Copied Summary' : 'Copy Summary'}</span>
          </button>

          {onBackToList && (
            <button
              type="button"
              onClick={onBackToList}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <ListFilter className="w-3.5 h-3.5 text-slate-500" />
              <span>List View</span>
            </button>
          )}
        </div>
      </div>

      {/* Candidate Selector Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        {renderPaneHeaderCard(
          'A',
          candidateA,
          candidateB,
          personaA,
          weightedTotalA,
          atsScoreA,
          handleChangeA
        )}
        {renderPaneHeaderCard(
          'B',
          candidateB,
          candidateA,
          personaB,
          weightedTotalB,
          atsScoreB,
          handleChangeB
        )}
      </div>

      {/* Plain-English Decision & Advantage Summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-900">
            At-a-Glance Comparison Takeaway
          </span>
          <span className="text-xs text-slate-500 tabular-nums">
            Dimensions led: {candidateA.name.split(' ')[0]} ({winsA}) · {candidateB.name.split(' ')[0]} ({winsB})
            {tiesCount > 0 ? ` · Tied (${tiesCount})` : ''}
          </span>
        </div>
        <p className="text-sm text-slate-700 leading-relaxed">
          {overallDelta > 0 ? (
            <>
              <strong className="text-indigo-700">{candidateA.name}</strong> holds a{' '}
              <strong className="tabular-nums">+{overallDelta}%</strong> overall lead ({candidateA.overall_score}% vs{' '}
              {candidateB.overall_score}%).
            </>
          ) : overallDelta < 0 ? (
            <>
              <strong className="text-teal-700">{candidateB.name}</strong> holds a{' '}
              <strong className="tabular-nums">+{Math.abs(overallDelta)}%</strong> overall lead ({candidateB.overall_score}% vs{' '}
              {candidateA.overall_score}%).
            </>
          ) : (
            <>
              Both candidates are evenly matched overall at{' '}
              <strong className="tabular-nums">{candidateA.overall_score}%</strong>.
            </>
          )}{' '}
          {bestEdgeA && (
            <>
              {candidateA.name.split(' ')[0]}&apos;s strongest relative edge is{' '}
              <strong>{bestEdgeA.label}</strong> (+{bestEdgeA.diff}%).{' '}
            </>
          )}
          {bestEdgeB && (
            <>
              {candidateB.name.split(' ')[0]}&apos;s strongest relative edge is{' '}
              <strong>{bestEdgeB.label}</strong> (+{Math.abs(bestEdgeB.diff)}%).
            </>
          )}
        </p>
      </div>

      {/* Clean Section Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg text-xs font-medium w-fit">
        {[
          { id: 'all', label: 'Complete Comparison', icon: Layers },
          { id: 'graphs', label: 'Graphs & Skills', icon: BarChart3 },
          { id: 'matrix', label: 'All Aspects Table', icon: Table2 },
          { id: 'rubric', label: '6-Dimension Breakdown', icon: Scale },
          { id: 'strengths', label: 'Strengths & Fit', icon: CheckCircle2 },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveSection(id as ComparisonSectionTab)}
            className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === id
                ? 'bg-white text-slate-900 font-semibold shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* SECTION 1: VISUAL BAR, RADAR & SKILL GRAPHS */}
      {(activeSection === 'all' || activeSection === 'graphs') && (
        <DualCandidateComparisonGraphs
          candidateA={candidateA}
          candidateB={candidateB}
          cutoffScore={cutoffScore}
          initialLayout="both"
        />
      )}

      {/* SECTION 2: COMPREHENSIVE ASPECT-BY-ASPECT COMPARISON MATRIX */}
      {(activeSection === 'all' || activeSection === 'matrix') && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">
                Complete Aspect-by-Aspect Comparison
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Clear side-by-side matrix covering resume ATS score, experience, education, coding tests, interviews, and skill gaps.
              </p>
            </div>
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
                  <th className="py-3 px-4 font-semibold text-right w-[14%]">Advantage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {aspectRows.map((row) => (
                  <tr key={row.aspect} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 align-top">
                      <div className="font-semibold text-slate-900">{row.aspect}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{row.helper}</div>
                    </td>
                    <td
                      className={`py-3 px-4 align-top tabular-nums ${
                        row.winner === 'A'
                          ? 'bg-indigo-50/40 font-semibold text-slate-900'
                          : 'text-slate-700'
                      }`}
                    >
                      {row.valueA}
                    </td>
                    <td
                      className={`py-3 px-4 align-top tabular-nums ${
                        row.winner === 'B'
                          ? 'bg-teal-50/40 font-semibold text-slate-900'
                          : 'text-slate-700'
                      }`}
                    >
                      {row.valueB}
                    </td>
                    <td className="py-3 px-4 align-top text-right font-semibold whitespace-nowrap">
                      {row.winner === 'A' ? (
                        <span className="text-indigo-700">
                          {candidateA.name.split(' ')[0]} leads
                        </span>
                      ) : row.winner === 'B' ? (
                        <span className="text-teal-700">
                          {candidateB.name.split(' ')[0]} leads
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
      )}

      {/* SECTION 3: 6-DIMENSION RUBRIC SCORES & EVIDENCE */}
      {(activeSection === 'all' || activeSection === 'rubric') && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">
                6-Dimension Weighted Rubric Breakdown &amp; Evidence
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Dimension score, rubric weight contribution, and verified resume evidence for every category
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs tabular-nums">
              <span className="font-semibold text-indigo-700">
                {candidateA.name}: {weightedTotalA} / 100 pts
              </span>
              <span className="text-slate-300">|</span>
              <span className="font-semibold text-teal-700">
                {candidateB.name}: {weightedTotalB} / 100 pts
              </span>
            </div>
          </div>

          <div className="divide-y divide-slate-200">
            {dimensionComparisons.map((dim, idx) => {
              const absDiff = Math.abs(dim.diff);
              const leadsA = dim.leader === 'A';
              const leadsB = dim.leader === 'B';

              return (
                <div key={dim.key} className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                        0{idx + 1}.
                      </span>
                      <span className="text-xs font-bold text-slate-900">{dim.label}</span>
                      <span className="text-xs text-slate-500 tabular-nums">
                        ({dim.weightPercent}% weight)
                      </span>
                      <span className="text-slate-300 hidden sm:inline">·</span>
                      <span className="text-xs text-slate-600">{dim.criterion}</span>
                    </div>

                    <div className="text-xs font-semibold tabular-nums shrink-0">
                      {leadsA ? (
                        <span className="text-indigo-700">
                          {candidateA.name.split(' ')[0]} +{absDiff}%
                        </span>
                      ) : leadsB ? (
                        <span className="text-teal-700">
                          {candidateB.name.split(' ')[0]} +{absDiff}%
                        </span>
                      ) : (
                        <span className="text-slate-500">Tied ({dim.scoreA}%)</span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div
                      className={`p-3.5 rounded-lg border ${
                        leadsA
                          ? 'bg-indigo-50/40 border-indigo-200'
                          : 'bg-slate-50/60 border-slate-200'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-800 truncate">
                          {candidateA.name}
                        </span>
                        <div className="flex items-baseline gap-1.5 shrink-0 tabular-nums">
                          <span className={`text-sm font-bold ${leadsA ? 'text-indigo-700' : 'text-slate-900'}`}>
                            {dim.scoreA}%
                          </span>
                          <span className="text-[11px] text-slate-500">
                            (+{dim.weightedA}/{dim.weightPercent} pts)
                          </span>
                        </div>
                      </div>
                      <div className="relative w-full h-2 bg-slate-200 rounded-full overflow-hidden mt-2">
                        <div
                          className={`h-full rounded-full ${leadsA ? 'bg-indigo-600' : 'bg-slate-400'}`}
                          style={{ width: `${dim.scoreA}%` }}
                        />
                        <div
                          title={`Cutoff (${cutoffScore}%)`}
                          style={{ left: `${cutoffScore}%` }}
                          className="absolute top-0 bottom-0 w-0.5 bg-slate-700/50"
                        />
                      </div>
                      {dim.evidenceA && (
                        <p className="text-[11px] text-slate-600 mt-2 leading-relaxed">
                          {dim.evidenceA}
                        </p>
                      )}
                    </div>

                    <div
                      className={`p-3.5 rounded-lg border ${
                        leadsB
                          ? 'bg-teal-50/40 border-teal-200'
                          : 'bg-slate-50/60 border-slate-200'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-800 truncate">
                          {candidateB.name}
                        </span>
                        <div className="flex items-baseline gap-1.5 shrink-0 tabular-nums">
                          <span className={`text-sm font-bold ${leadsB ? 'text-teal-700' : 'text-slate-900'}`}>
                            {dim.scoreB}%
                          </span>
                          <span className="text-[11px] text-slate-500">
                            (+{dim.weightedB}/{dim.weightPercent} pts)
                          </span>
                        </div>
                      </div>
                      <div className="relative w-full h-2 bg-slate-200 rounded-full overflow-hidden mt-2">
                        <div
                          className={`h-full rounded-full ${leadsB ? 'bg-teal-600' : 'bg-slate-400'}`}
                          style={{ width: `${dim.scoreB}%` }}
                        />
                        <div
                          title={`Cutoff (${cutoffScore}%)`}
                          style={{ left: `${cutoffScore}%` }}
                          className="absolute top-0 bottom-0 w-0.5 bg-slate-700/50"
                        />
                      </div>
                      {dim.evidenceB && (
                        <p className="text-[11px] text-slate-600 mt-2 leading-relaxed">
                          {dim.evidenceB}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SECTION 4: STRENGTHS, GAPS & PERSONA FIT */}
      {(activeSection === 'all' || activeSection === 'strengths') && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
          {[
            { side: 'A', cand: candidateA, persona: personaA, accent: 'text-indigo-700' },
            { side: 'B', cand: candidateB, persona: personaB, accent: 'text-teal-700' },
          ].map(({ side, cand, persona, accent }) => (
            <div
              key={side}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <span className="font-semibold text-slate-900 text-sm">
                  {cand.name} — Strengths, Gaps &amp; Interview Probes
                </span>
                {persona && (
                  <span className={`font-medium ${accent}`}>{persona.archetype}</span>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Verified Strengths</span>
                </div>
                <ul className="list-disc list-inside space-y-1 text-slate-600">
                  {cand.strengths.slice(0, 4).map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>

              <div className="space-y-1">
                <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>Skill Gaps vs Job Brief</span>
                </div>
                {cand.missing_skills.length > 0 ? (
                  <p className="text-slate-600">{cand.missing_skills.join(', ')}</p>
                ) : (
                  <p className="text-emerald-700">All required role competencies evidenced.</p>
                )}
              </div>

              {persona && (
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="font-semibold text-slate-800">
                    Working Style &amp; Core Superpower
                  </div>
                  <p className="text-slate-700 font-medium">{persona.tagline}</p>
                  <p className="text-slate-600 leading-relaxed">{persona.superpower}</p>
                  <div className="text-[11px] text-slate-500">
                    Execution: {persona.workingStyle.paceAndExecution} · Collaboration:{' '}
                    {persona.workingStyle.collaborationStyle}
                  </div>
                  {persona.growthAreas[0]?.interviewProbe && (
                    <div className="pt-1 text-[11px] text-amber-900">
                      <strong>Recommended Interview Probe:</strong> &ldquo;
                      {persona.growthAreas[0].interviewProbe}&rdquo;
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
