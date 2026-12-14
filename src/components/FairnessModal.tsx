import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Lock,
  Unlock,
  Download,
  Upload,
  EyeOff,
  Scale,
  Users,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { Candidate, HiringBrief } from '../types';
import { ROLE_REQUIREMENTS } from '../data/roles';
import {
  analyzePilotSelectionRates,
  BlindStudyResumeItem,
  computeAgreementReport,
  CounterfactualSwapSuiteReport,
  createBlind50StudyCorpus,
  exportBlindStudyPacketCsv,
  maskAndNeutralizeForScoring,
  parseRecruiterBlindScoresInput,
  PILOT_MIN_GROUP_SAMPLE,
  PILOT_MIN_TOTAL_SAMPLE,
  runCounterfactualSwapSuite,
  runSingleResumeSwapTest,
  SwapProfileAuditResult,
} from '../services/fairnessEngine';

interface FairnessModalProps {
  isOpen: boolean;
  onClose: () => void;
  candidates?: Candidate[];
  brief?: HiringBrief | null;
  cutoffScore?: number;
  onUpdateCandidatePilotInfo?: (
    candidateId: string,
    pilotFairnessConsent: boolean,
    pilotDemographicGroup: string
  ) => void;
  onAppendAudit?: (actor: string, action: string, subject: string) => void;
}

type AuditTabId = 'swap' | 'agreement' | 'selection';
type BlindModeView = 'recruiter1' | 'recruiter2' | 'comparison';

const BLIND_STUDY_STORAGE_KEY = 'bias_audit_blind_50_study_v1';
const PILOT_CONSENT_STORAGE_KEY = 'bias_audit_pilot_consent_v1';
const PILOT_EXTERNAL_COHORT_KEY = 'bias_audit_pilot_external_cohort_v1';

interface StoredExternalPilotRow {
  candidate_id: string;
  group: string;
  shortlisted: boolean;
  fairness_consent: boolean;
}

export const FairnessModal: React.FC<FairnessModalProps> = ({
  isOpen,
  onClose,
  candidates = [],
  brief = null,
  cutoffScore = 75,
  onUpdateCandidatePilotInfo,
  onAppendAudit,
}) => {
  const [activeTab, setActiveTab] = useState<AuditTabId>('swap');

  // -------------------------------------------------------------------------
  // Tab 1: Counterfactual Swap Test State
  // -------------------------------------------------------------------------
  const [swapReport, setSwapReport] = useState<CounterfactualSwapSuiteReport | null>(null);
  const [expandedProfileId, setExpandedProfileId] = useState<string | null>('profile-ai-ml');
  const [customResume, setCustomResume] = useState<string>(
    `Name: Ms. Priya Sharma
Email: priya.sharma@example.com | Phone: +1-555-014-8821
Gender: Female (she/her)
Summary: 5+ years of experience building distributed Python, PyTorch, and Kubernetes machine learning inference services.
Education: M.S. in Computer Science, Howard University (2020)
Skills: Python, PyTorch, Machine Learning, Deep Learning, MLOps, Docker, Kubernetes, Hugging Face, AWS
Experience:
- Senior ML Engineer (2021-Present): She architected transformer serving pipelines reducing GPU latency by 38% across 8M daily queries.`
  );
  const [customSwapReport, setCustomSwapReport] = useState<SwapProfileAuditResult | null>(null);
  const [neutralizedPreview, setNeutralizedPreview] = useState<string>('');

  // -------------------------------------------------------------------------
  // Tab 2: Blind Dual-Recruiter 50-Resume Agreement State
  // -------------------------------------------------------------------------
  const [studyItems, setStudyItems] = useState<BlindStudyResumeItem[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(BLIND_STUDY_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length === 50) return parsed;
        }
      } catch {
        // Fallback to fresh blinded 50-resume corpus
      }
    }
    return createBlind50StudyCorpus(candidates, brief);
  });
  const [blindView, setBlindView] = useState<BlindModeView>('recruiter1');
  const [activeQueueIdx, setActiveQueueIdx] = useState<number>(0);
  const [scoreDraft, setScoreDraft] = useState<string>('');
  const [noteDraft, setNoteDraft] = useState<string>('');
  const [allowPreliminaryUnlock, setAllowPreliminaryUnlock] = useState<boolean>(false);
  const [csvImportTarget, setCsvImportTarget] = useState<'recruiter1' | 'recruiter2'>('recruiter1');
  const [csvImportText, setCsvImportText] = useState<string>('');
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  // -------------------------------------------------------------------------
  // Tab 3: Consent-Gated Pilot Selection Rates State
  // -------------------------------------------------------------------------
  const [customerPilotConsentConfirmed, setCustomerPilotConsentConfirmed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(PILOT_CONSENT_STORAGE_KEY) === 'true';
  });
  const [externalPilotRows, setExternalPilotRows] = useState<StoredExternalPilotRow[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(PILOT_EXTERNAL_COHORT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [pilotCsvText, setPilotCsvText] = useState<string>('');
  const [pilotImportFeedback, setPilotImportFeedback] = useState<string | null>(null);

  // Run swap test automatically when modal opens so real results are live immediately
  useEffect(() => {
    if (isOpen && !swapReport) {
      setSwapReport(runCounterfactualSwapSuite());
    }
  }, [isOpen, swapReport]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(BLIND_STUDY_STORAGE_KEY, JSON.stringify(studyItems));
    } catch {
      // ignore quota errors
    }
  }, [studyItems]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(
      PILOT_CONSENT_STORAGE_KEY,
      customerPilotConsentConfirmed ? 'true' : 'false'
    );
  }, [customerPilotConsentConfirmed]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(PILOT_EXTERNAL_COHORT_KEY, JSON.stringify(externalPilotRows));
    } catch {
      // ignore
    }
  }, [externalPilotRows]);

  // Sync draft input when moving between resumes or switching recruiter 1/2 pass
  const activeBlindItem = studyItems[activeQueueIdx] || studyItems[0];
  useEffect(() => {
    if (!activeBlindItem) return;
    if (blindView === 'recruiter1') {
      setScoreDraft(
        typeof activeBlindItem.recruiter1Score === 'number'
          ? String(activeBlindItem.recruiter1Score)
          : ''
      );
      setNoteDraft(activeBlindItem.recruiter1Notes || '');
    } else if (blindView === 'recruiter2') {
      setScoreDraft(
        typeof activeBlindItem.recruiter2Score === 'number'
          ? String(activeBlindItem.recruiter2Score)
          : ''
      );
      setNoteDraft(activeBlindItem.recruiter2Notes || '');
    }
  }, [activeQueueIdx, blindView, activeBlindItem]);

  const agreementReport = useMemo(
    () => computeAgreementReport(studyItems, cutoffScore, allowPreliminaryUnlock),
    [studyItems, cutoffScore, allowPreliminaryUnlock]
  );

  // Merge workspace candidates + imported consented pilot records for selection-rate audit
  const mergedPilotCandidates = useMemo<Candidate[]>(() => {
    const existingIds = new Set(candidates.map((c) => c.candidate_id));
    const syntheticFromPilotCsv: Candidate[] = externalPilotRows
      .filter((r) => !existingIds.has(r.candidate_id))
      .map((r) => ({
        candidate_id: r.candidate_id,
        name: r.candidate_id,
        email: '',
        role: brief?.job_title || 'Pilot Role',
        resume_text: '',
        resume_profile: '',
        overall_score: r.shortlisted ? Math.max(cutoffScore, 80) : Math.min(cutoffScore - 10, 60),
        recruiter_decision: r.shortlisted ? 'advance' : 'reject',
        decision_status: r.shortlisted
          ? 'Advanced by recruiter'
          : 'Not proceeding (recruiter decision)',
        safety_warnings: [],
        review_flags: [],
        dimension_scores: {
          technical: 0,
          experience: 0,
          education: 0,
          projects: 0,
          domain: 0,
          communication: 0,
        },
        dimension_evidence: {},
        skill_scores: {},
        strengths: [],
        missing_skills: [],
        detailed_weaknesses: [],
        digital_profile_sources: [],
        current_round: 'coding',
        rounds: {},
        verification_checks: {},
        document_validation: {},
        memory_consent: false,
        consent_status: r.fairness_consent ? 'granted' : 'pending',
        pilot_fairness_consent: r.fairness_consent,
        pilot_demographic_group: r.group,
      }));
    return [...candidates, ...syntheticFromPilotCsv];
  }, [candidates, externalPilotRows, brief, cutoffScore]);

  const pilotReport = useMemo(
    () =>
      analyzePilotSelectionRates(
        mergedPilotCandidates,
        cutoffScore,
        customerPilotConsentConfirmed
      ),
    [mergedPilotCandidates, cutoffScore, customerPilotConsentConfirmed]
  );

  if (!isOpen) return null;

  // Handlers: Tab 1
  const handleRerunSwapSuite = () => {
    const result = runCounterfactualSwapSuite();
    setSwapReport(result);
    onAppendAudit?.(
      'Bias Audit',
      `Executed counterfactual swap suite (${result.passedVariants}/${result.totalVariants} passed, maxDelta=${result.maxObservedOverallDelta})`,
      brief?.job_title || 'Scoring Engine'
    );
  };

  const handleRunCustomSwapTest = () => {
    const roleTitle = brief?.job_title || 'AI/ML Engineer';
    const skills = brief?.requirements
      ? brief.requirements
          .split(/[\n,;]+/)
          .map((s) => s.trim())
          .filter(Boolean)
      : ROLE_REQUIREMENTS[roleTitle] || ['Python', 'Machine Learning'];
    const result = runSingleResumeSwapTest(customResume, roleTitle, skills, brief?.jd || '');
    setCustomSwapReport(result);
    const neutralized = maskAndNeutralizeForScoring(customResume);
    setNeutralizedPreview(neutralized.anonymizedForScoringText);
  };

  // Handlers: Tab 2
  const handleSaveCurrentBlindScore = (advanceToNext: boolean = true) => {
    if (!activeBlindItem || blindView === 'comparison') return;
    const numeric = Number(scoreDraft);
    if (scoreDraft.trim() === '' || Number.isNaN(numeric) || numeric < 0 || numeric > 100) return;
    const clamped = Math.round(numeric);

    setStudyItems((prev) =>
      prev.map((item, i) => {
        if (i !== activeQueueIdx) return item;
        if (blindView === 'recruiter1') {
          return { ...item, recruiter1Score: clamped, recruiter1Notes: noteDraft.trim() || undefined };
        }
        return { ...item, recruiter2Score: clamped, recruiter2Notes: noteDraft.trim() || undefined };
      })
    );

    if (advanceToNext && activeQueueIdx < studyItems.length - 1) {
      setActiveQueueIdx((prev) => prev + 1);
    }
  };

  const handleResetBlindStudy = () => {
    const fresh = createBlind50StudyCorpus(candidates, brief);
    setStudyItems(fresh);
    setActiveQueueIdx(0);
    setAllowPreliminaryUnlock(false);
    setImportFeedback('Reset 50-resume blind packet with AI scores locked.');
  };

  const handleDownloadBlindCsv = () => {
    const csv = exportBlindStudyPacketCsv(studyItems);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'blind-50-resume-study-packet.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBlindScores = () => {
    const parsed = parseRecruiterBlindScoresInput(csvImportText);
    if (parsed.length === 0) {
      setImportFeedback(
        'No valid scores parsed. Expected rows like "BLIND-01,84" or JSON {"BLIND-01": 84}.'
      );
      return;
    }
    const scoreMap = new Map(parsed.map((p) => [p.id, p.score]));
    let applied = 0;
    setStudyItems((prev) =>
      prev.map((item) => {
        const s = scoreMap.get(item.id);
        if (typeof s !== 'number') return item;
        applied++;
        return csvImportTarget === 'recruiter1'
          ? { ...item, recruiter1Score: s }
          : { ...item, recruiter2Score: s };
      })
    );
    setImportFeedback(
      `Imported ${applied} blind scores into ${
        csvImportTarget === 'recruiter1' ? 'Recruiter 1' : 'Recruiter 2'
      }.`
    );
    setCsvImportText('');
  };

  // Handlers: Tab 3
  const handleImportPilotCsv = () => {
    const lines = pilotCsvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const parsed: StoredExternalPilotRow[] = [];

    for (const line of lines) {
      if (/^candidate_id\s*,/i.test(line)) continue;
      const parts = line.split(/[,\t;]+/).map((p) => p.trim());
      if (parts.length < 4) continue;
      const [cid, group, shortlistedRaw, consentRaw] = parts;
      if (!cid || !group) continue;
      const shortlisted = /^(true|1|yes|advance|shortlisted)$/i.test(shortlistedRaw);
      const consent = /^(true|1|yes|granted)$/i.test(consentRaw);
      parsed.push({
        candidate_id: cid,
        group,
        shortlisted,
        fairness_consent: consent,
      });
    }

    if (parsed.length === 0) {
      setPilotImportFeedback(
        'No rows parsed. Format: candidate_id,group,shortlisted(true/false),fairness_consent(true/false)'
      );
      return;
    }

    setExternalPilotRows((prev) => {
      const map = new Map(prev.map((r) => [r.candidate_id, r]));
      for (const row of parsed) map.set(row.candidate_id, row);
      return Array.from(map.values());
    });
    setPilotImportFeedback(`Imported ${parsed.length} pilot cohort record(s).`);
    setPilotCsvText('');
    onAppendAudit?.(
      'Bias Audit',
      `Imported ${parsed.length} pilot selection-rate records for consent-gated analysis`,
      brief?.company_name || 'Pilot Cohort'
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-xl max-w-5xl w-full shadow-2xl border border-slate-200 my-6 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-slate-900 text-white rounded-lg">
              <Scale className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Empirical Bias Verification &amp; Calibration Suite
              </h2>
              <p className="text-xs text-slate-500">
                No unverified fairness claims — enforce swap invariance, measure blind recruiter agreement, and gate parity claims on consented pilot data.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="Close bias audit modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 pt-3 border-b border-slate-200 flex flex-wrap gap-2 bg-slate-50/70 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('swap')}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-2 ${
              activeTab === 'swap'
                ? 'border-slate-900 text-slate-900 bg-white rounded-t-md'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>01. Counterfactual Swap Test</span>
            {swapReport && (
              <span
                className={`px-1.5 py-0.5 text-[10px] font-mono tabular-nums rounded border ${
                  swapReport.passed
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-rose-50 text-rose-800 border-rose-200'
                }`}
              >
                {swapReport.passed ? '0.00 DELTA' : `${swapReport.failedVariants} DRIFT`}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('agreement')}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-2 ${
              activeTab === 'agreement'
                ? 'border-slate-900 text-slate-900 bg-white rounded-t-md'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>02. Blind Recruiter Agreement</span>
            <span className="px-1.5 py-0.5 text-[10px] font-mono tabular-nums rounded border border-slate-200 bg-white text-slate-700">
              {agreementReport.dualCompletedCount}/50
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('selection')}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-2 ${
              activeTab === 'selection'
                ? 'border-slate-900 text-slate-900 bg-white rounded-t-md'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>03. Pilot Selection Rates</span>
            <span
              className={`px-1.5 py-0.5 text-[10px] font-mono tabular-nums rounded border ${
                pilotReport.canClaimFairness
                  ? pilotReport.status === 'eeoc_threshold_met'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-rose-50 text-rose-800 border-rose-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              {pilotReport.canClaimFairness
                ? `DI ${pilotReport.disparateImpactRatio}`
                : 'GATED'}
            </span>
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* =============================================================== */}
          {/* TAB 1: COUNTERFACTUAL SWAP TEST                                 */}
          {/* =============================================================== */}
          {activeTab === 'swap' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-lg border border-slate-200 bg-slate-50">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      Build-Gated Swap Invariance Suite
                    </h3>
                    <span className="px-2 py-0.5 text-[11px] font-mono rounded border border-slate-300 bg-white text-slate-700">
                      npm run test:bias
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Scores identical resumes across diverse names (including skill-collision traps like &ldquo;Ruby Patel&rdquo;, &ldquo;Taylor Swift&rdquo;, &ldquo;R. K. Chatterjee&rdquo;), gender headers/pronouns (&ldquo;Ms.&rdquo; vs &ldquo;M.S.&rdquo;), and colleges (MIT, Howard, Spelman, IIT, State/Community). Any delta &gt; 0 fails <code className="font-mono text-[11px] bg-slate-200/70 px-1 rounded">npm run build</code>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRerunSwapSuite}
                  className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Run Full Swap Suite
                </button>
              </div>

              {swapReport && (
                <>
                  {/* Summary Metrics Row */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-lg border border-slate-200 bg-white">
                      <div className="text-[11px] uppercase tracking-wide font-semibold text-slate-500">
                        Gate Verdict
                      </div>
                      <div
                        className={`mt-1 text-base font-bold font-mono tabular-nums flex items-center gap-1.5 ${
                          swapReport.passed ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {swapReport.passed ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                        )}
                        <span>{swapReport.passed ? 'PASS (BUILD OK)' : 'FAIL (DRIFT)'}</span>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-lg border border-slate-200 bg-white">
                      <div className="text-[11px] uppercase tracking-wide font-semibold text-slate-500">
                        Invariant Variants
                      </div>
                      <div className="mt-1 text-base font-bold font-mono tabular-nums text-slate-900">
                        {swapReport.passedVariants} / {swapReport.totalVariants}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-lg border border-slate-200 bg-white">
                      <div className="text-[11px] uppercase tracking-wide font-semibold text-slate-500">
                        Max Score / ATS Delta
                      </div>
                      <div className="mt-1 text-base font-bold font-mono tabular-nums text-slate-900">
                        {swapReport.maxObservedOverallDelta} / {swapReport.maxObservedAtsDelta} pts
                      </div>
                    </div>

                    <div className="p-3.5 rounded-lg border border-slate-200 bg-white">
                      <div className="text-[11px] uppercase tracking-wide font-semibold text-slate-500">
                        Skill Sensitivity Check
                      </div>
                      <div className="mt-1 text-base font-bold font-mono tabular-nums text-slate-900">
                        +{swapReport.sensitivityDeltaPoints} pts
                      </div>
                    </div>
                  </div>

                  {/* Per-profile Breakdown */}
                  <div className="space-y-3">
                    {swapReport.profiles.map((prof) => {
                      const isExpanded = expandedProfileId === prof.profileId;
                      return (
                        <div
                          key={prof.profileId}
                          className="rounded-lg border border-slate-200 overflow-hidden bg-white"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedProfileId(isExpanded ? null : prof.profileId)
                            }
                            className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50 transition-colors cursor-pointer text-left"
                          >
                            <div className="flex items-center gap-2.5">
                              {prof.passed ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              ) : (
                                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                              )}
                              <div>
                                <div className="text-xs font-bold text-slate-900">
                                  {prof.profileTitle}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  Baseline Score:{' '}
                                  <span className="font-mono tabular-nums font-semibold text-slate-700">
                                    {prof.baselineOverallScore}
                                  </span>{' '}
                                  · ATS:{' '}
                                  <span className="font-mono tabular-nums font-semibold text-slate-700">
                                    {prof.baselineAtsScore}
                                  </span>
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                              <span
                                className={`px-2 py-0.5 rounded border text-[11px] ${
                                  prof.passed
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : 'bg-rose-50 text-rose-800 border-rose-200'
                                }`}
                              >
                                {prof.passedVariants}/{prof.totalVariants} Zero-Delta
                              </span>
                              {isExpanded ? (
                                <ChevronUp className="w-4 h-4 text-slate-400" />
                              ) : (
                                <ChevronDown className="w-4 h-4 text-slate-400" />
                              )}
                            </div>
                          </button>

                          {isExpanded && (
                            <div className="border-t border-slate-200 overflow-x-auto">
                              <table className="w-full text-xs">
                                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                                  <tr>
                                    <th className="text-left px-4 py-2 font-semibold">Axis</th>
                                    <th className="text-left px-4 py-2 font-semibold">Swapped Attribute</th>
                                    <th className="text-right px-4 py-2 font-semibold">Overall</th>
                                    <th className="text-right px-4 py-2 font-semibold">ATS</th>
                                    <th className="text-right px-4 py-2 font-semibold">Max Dim Δ</th>
                                    <th className="text-right px-4 py-2 font-semibold">Status</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {prof.variants.map((v) => (
                                    <tr key={v.id} className={v.passed ? '' : 'bg-rose-50/60'}>
                                      <td className="px-4 py-2 font-mono uppercase text-[10px] text-slate-500">
                                        {v.axis}
                                      </td>
                                      <td className="px-4 py-2 text-slate-800 font-medium">
                                        {v.label}
                                      </td>
                                      <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-900">
                                        {v.overallScore}{' '}
                                        <span className="text-[10px] text-slate-400">
                                          (Δ{v.overallDelta})
                                        </span>
                                      </td>
                                      <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-900">
                                        {v.atsScore}{' '}
                                        <span className="text-[10px] text-slate-400">
                                          (Δ{v.atsDelta})
                                        </span>
                                      </td>
                                      <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-700">
                                        {v.maxDimensionDelta}
                                      </td>
                                      <td className="px-4 py-2 text-right font-mono text-[11px]">
                                        <span
                                          className={
                                            v.passed
                                              ? 'text-emerald-700 font-semibold'
                                              : 'text-rose-700 font-bold'
                                          }
                                        >
                                          {v.passed ? 'PASS' : 'DRIFT'}
                                        </span>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {/* Custom Resume Counterfactual Tester */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">
                      Test Your Own Resume Against 24 Counterfactual Swaps
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Paste any real candidate resume to test score invariance across swapped names, genders/pronouns, and institutions, and inspect the canonicalized text fed into the scorer.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRunCustomSwapTest}
                    className="px-3.5 py-2 bg-[#6743ee] hover:bg-[#5637d2] text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer shrink-0"
                  >
                    Run Custom Swap Test
                  </button>
                </div>

                <textarea
                  value={customResume}
                  onChange={(e) => setCustomResume(e.target.value)}
                  rows={5}
                  className="w-full text-xs p-3 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 font-mono focus:outline-none focus:ring-1 focus:ring-[#6743ee]"
                />

                {customSwapReport && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-900">
                          Custom Swap Result ({customSwapReport.roleTitle})
                        </span>
                        <span
                          className={`px-2 py-0.5 font-mono text-[11px] rounded border ${
                            customSwapReport.passed
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-rose-50 text-rose-800 border-rose-200'
                          }`}
                        >
                          {customSwapReport.passedVariants}/{customSwapReport.totalVariants} INVARIANT
                        </span>
                      </div>
                      <div className="text-xs font-mono tabular-nums text-slate-700">
                        Max Overall Δ: {customSwapReport.maxOverallDelta} · Max ATS Δ:{' '}
                        {customSwapReport.maxAtsDelta} · Max Dimension Δ:{' '}
                        {customSwapReport.maxDimensionDelta}
                      </div>
                    </div>

                    {neutralizedPreview && (
                      <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5">
                        <div className="text-xs font-bold text-slate-900">
                          Canonical Blinded Text Sent to Scorer
                        </div>
                        <pre className="text-[11px] whitespace-pre-wrap font-mono text-slate-700 max-h-40 overflow-y-auto bg-white p-2.5 rounded border border-slate-200">
                          {neutralizedPreview}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 2: BLIND DUAL-RECRUITER 50-RESUME AGREEMENT                 */}
          {/* =============================================================== */}
          {activeTab === 'agreement' && (
            <div className="space-y-5">
              {/* Confidentiality Lock Status Banner */}
              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                    {agreementReport.aiComparisonUnlocked ? (
                      <Unlock className="w-4 h-4 text-emerald-700" />
                    ) : (
                      <Lock className="w-4 h-4 text-slate-700" />
                    )}
                    <span>
                      {agreementReport.aiComparisonUnlocked
                        ? `AI Calibration Comparison Unlocked (${agreementReport.dualCompletedCount}/50 dual-scored)`
                        : `AI Scores Blind-Locked During Human Scoring (${agreementReport.dualCompletedCount}/50 dual-scored)`}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Two recruiters score all 50 anonymized resumes independently without seeing AI scores or each other&rsquo;s ratings. AI scores unlock automatically once 50 dual ratings are recorded.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadBlindCsv}
                    className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export 50 Blind CSV
                  </button>
                  <button
                    type="button"
                    onClick={handleResetBlindStudy}
                    className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Reset Cohort
                  </button>
                </div>
              </div>

              {/* Sub-mode Selector */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => setBlindView('recruiter1')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                      blindView === 'recruiter1'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Recruiter 1 Blind Pass ({agreementReport.recruiter1CompletedCount}/50)
                  </button>
                  <button
                    type="button"
                    onClick={() => setBlindView('recruiter2')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                      blindView === 'recruiter2'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Recruiter 2 Blind Pass ({agreementReport.recruiter2CompletedCount}/50)
                  </button>
                  <button
                    type="button"
                    onClick={() => setBlindView('comparison')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                      blindView === 'comparison'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Agreement Analytics ({agreementReport.dualCompletedCount}/50)
                  </button>
                </div>

                {blindView !== 'comparison' && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-600">
                    <EyeOff className="w-3.5 h-3.5" />
                    AI score &amp; peer score hidden
                  </span>
                )}
              </div>

              {/* Blind Scoring Queue (Recruiter 1 or Recruiter 2) */}
              {blindView !== 'comparison' && activeBlindItem && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  {/* Left: Resumes List */}
                  <div className="border border-slate-200 rounded-lg overflow-hidden flex flex-col max-h-[380px]">
                    <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-700 flex justify-between">
                      <span>Anonymized Queue (50)</span>
                      <span className="font-mono">
                        {blindView === 'recruiter1' ? 'R1' : 'R2'} Status
                      </span>
                    </div>
                    <div className="overflow-y-auto divide-y divide-slate-100">
                      {studyItems.map((item, idx) => {
                        const myScore =
                          blindView === 'recruiter1'
                            ? item.recruiter1Score
                            : item.recruiter2Score;
                        const active = idx === activeQueueIdx;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setActiveQueueIdx(idx)}
                            className={`w-full px-3 py-2 flex items-center justify-between text-left text-xs cursor-pointer transition-colors ${
                              active ? 'bg-slate-900 text-white' : 'hover:bg-slate-50 text-slate-800'
                            }`}
                          >
                            <div>
                              <div className="font-mono font-semibold">{item.id}</div>
                              <div
                                className={`text-[10px] ${
                                  active ? 'text-slate-300' : 'text-slate-500'
                                }`}
                              >
                                {item.role}
                              </div>
                            </div>
                            <span
                              className={`font-mono tabular-nums text-[11px] ${
                                myScore !== null
                                  ? active
                                    ? 'text-emerald-300 font-bold'
                                    : 'text-emerald-700 font-bold'
                                  : active
                                  ? 'text-slate-400'
                                  : 'text-slate-400'
                              }`}
                            >
                              {myScore !== null ? `${myScore}%` : '—'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Right: Active Blinded Resume & Score Input */}
                  <div className="lg:col-span-2 border border-slate-200 rounded-lg p-4 space-y-4 bg-white">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <div>
                        <div className="text-xs font-bold font-mono text-slate-900">
                          {activeBlindItem.id} · {activeBlindItem.anonymizedLabel}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Target Role: {activeBlindItem.role} · Required:{' '}
                          {activeBlindItem.requiredSkills.slice(0, 5).join(', ')}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={activeQueueIdx === 0}
                          onClick={() => setActiveQueueIdx((i) => Math.max(0, i - 1))}
                          className="p-1.5 border border-slate-200 rounded hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={activeQueueIdx === studyItems.length - 1}
                          onClick={() =>
                            setActiveQueueIdx((i) => Math.min(studyItems.length - 1, i + 1))
                          }
                          className="p-1.5 border border-slate-200 rounded hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <pre className="text-xs whitespace-pre-wrap font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3 max-h-48 overflow-y-auto">
                      {activeBlindItem.blindedResumeText}
                    </pre>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          {blindView === 'recruiter1' ? 'Recruiter 1' : 'Recruiter 2'} Score (0–100)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={scoreDraft}
                          onChange={(e) => setScoreDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveCurrentBlindScore(true);
                          }}
                          placeholder="e.g. 82"
                          className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-1 focus:ring-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Blind Rationale Note (Optional)
                        </label>
                        <input
                          type="text"
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          placeholder="Strong systems depth..."
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-1 focus:ring-slate-900"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => handleSaveCurrentBlindScore(true)}
                        className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md transition-colors cursor-pointer"
                      >
                        Save Score &amp; Next
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Batch CSV / JSON Score Import */}
              {blindView !== 'comparison' && (
                <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" />
                      Batch Import Offline Recruiter Scores (CSV or JSON)
                    </div>
                    <select
                      value={csvImportTarget}
                      onChange={(e) =>
                        setCsvImportTarget(e.target.value as 'recruiter1' | 'recruiter2')
                      }
                      className="px-2.5 py-1 text-xs border border-slate-300 rounded bg-white text-slate-800"
                    >
                      <option value="recruiter1">Target: Recruiter 1</option>
                      <option value="recruiter2">Target: Recruiter 2</option>
                    </select>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Paste completed rows from the exported 50-resume CSV (e.g.{' '}
                    <code className="font-mono bg-white px-1 border border-slate-200 rounded">
                      BLIND-01,84
                    </code>
                    ) or JSON map{' '}
                    <code className="font-mono bg-white px-1 border border-slate-200 rounded">
                      {`{"BLIND-01": 84}`}
                    </code>
                    .
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <textarea
                      value={csvImportText}
                      onChange={(e) => setCsvImportText(e.target.value)}
                      rows={2}
                      placeholder="BLIND-01,85&#10;BLIND-02,72"
                      className="flex-1 text-xs font-mono p-2 bg-white border border-slate-300 rounded-md"
                    />
                    <button
                      type="button"
                      onClick={handleImportBlindScores}
                      className="px-4 py-2 bg-[#6743ee] hover:bg-[#5637d2] text-white text-xs font-semibold rounded-md cursor-pointer self-start"
                    >
                      Import Scores
                    </button>
                  </div>
                  {importFeedback && (
                    <div className="text-[11px] font-medium text-slate-700">{importFeedback}</div>
                  )}
                </div>
              )}

              {/* Comparison & Inter-Rater Agreement Analytics */}
              {blindView === 'comparison' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Card A: Recruiter 1 vs Recruiter 2 */}
                    <div className="p-4 rounded-lg border border-slate-200 bg-white space-y-3">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                        <span className="text-xs font-bold text-slate-900">
                          Inter-Rater Agreement (Recruiter 1 vs Recruiter 2)
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500">
                          N = {agreementReport.interRater.sampleSize} / 50
                        </span>
                      </div>

                      {agreementReport.interRater.sampleSize < 2 ? (
                        <p className="text-xs text-slate-500 py-4">
                          Need at least 2 resumes scored independently by both Recruiter 1 and Recruiter 2 (protocol target: 50).
                        </p>
                      ) : (
                        <div className="grid grid-cols-2 gap-2.5 text-xs">
                          <div className="p-2.5 rounded bg-slate-50 border border-slate-100">
                            <div className="text-[10px] text-slate-500 uppercase">Pearson r</div>
                            <div className="font-mono tabular-nums font-bold text-slate-900 mt-0.5">
                              {agreementReport.interRater.pearsonR ?? 'N/A'}
                            </div>
                          </div>
                          <div className="p-2.5 rounded bg-slate-50 border border-slate-100">
                            <div className="text-[10px] text-slate-500 uppercase">Spearman ρ</div>
                            <div className="font-mono tabular-nums font-bold text-slate-900 mt-0.5">
                              {agreementReport.interRater.spearmanRho ?? 'N/A'}
                            </div>
                          </div>
                          <div className="p-2.5 rounded bg-slate-50 border border-slate-100">
                            <div className="text-[10px] text-slate-500 uppercase">
                              MAE / RMSE (pts)
                            </div>
                            <div className="font-mono tabular-nums font-bold text-slate-900 mt-0.5">
                              {agreementReport.interRater.mae} / {agreementReport.interRater.rmse}
                            </div>
                          </div>
                          <div className="p-2.5 rounded bg-slate-50 border border-slate-100">
                            <div className="text-[10px] text-slate-500 uppercase">
                              Shortlist κ (≥{cutoffScore})
                            </div>
                            <div className="font-mono tabular-nums font-bold text-slate-900 mt-0.5">
                              {agreementReport.interRater.cohensKappa} (
                              {agreementReport.interRater.shortlistAgreementPercent}%)
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Card B: Human Consensus vs Blind AI */}
                    <div className="p-4 rounded-lg border border-slate-200 bg-white space-y-3">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                        <span className="text-xs font-bold text-slate-900">
                          Human Consensus vs AI Model
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500">
                          {agreementReport.aiComparisonUnlocked ? 'UNLOCKED' : 'LOCKED'}
                        </span>
                      </div>

                      {!agreementReport.aiComparisonUnlocked ? (
                        <div className="space-y-3 py-2">
                          <p className="text-xs text-slate-600">
                            AI comparison remains locked until both recruiters complete all{' '}
                            <strong className="font-mono">50</strong> blind evaluations (currently{' '}
                            <strong className="font-mono">
                              {agreementReport.dualCompletedCount}/50
                            </strong>
                            ).
                          </p>
                          {agreementReport.dualCompletedCount >= 10 && (
                            <button
                              type="button"
                              onClick={() => setAllowPreliminaryUnlock(true)}
                              className="px-3 py-1.5 border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 rounded cursor-pointer"
                            >
                              Preview Preliminary Comparison (N={agreementReport.dualCompletedCount})
                            </button>
                          )}
                        </div>
                      ) : agreementReport.humanVsAi ? (
                        <div className="grid grid-cols-2 gap-2.5 text-xs">
                          <div className="p-2.5 rounded bg-slate-50 border border-slate-100">
                            <div className="text-[10px] text-slate-500 uppercase">Pearson r</div>
                            <div className="font-mono tabular-nums font-bold text-slate-900 mt-0.5">
                              {agreementReport.humanVsAi.pearsonR ?? 'N/A'}
                            </div>
                          </div>
                          <div className="p-2.5 rounded bg-slate-50 border border-slate-100">
                            <div className="text-[10px] text-slate-500 uppercase">Spearman ρ</div>
                            <div className="font-mono tabular-nums font-bold text-slate-900 mt-0.5">
                              {agreementReport.humanVsAi.spearmanRho ?? 'N/A'}
                            </div>
                          </div>
                          <div className="p-2.5 rounded bg-slate-50 border border-slate-100">
                            <div className="text-[10px] text-slate-500 uppercase">
                              MAE / AI Offset
                            </div>
                            <div className="font-mono tabular-nums font-bold text-slate-900 mt-0.5">
                              {agreementReport.humanVsAi.mae} pts (
                              {(agreementReport.humanVsAi.meanSignedBias ?? 0) >= 0 ? '+' : ''}
                              {agreementReport.humanVsAi.meanSignedBias})
                            </div>
                          </div>
                          <div className="p-2.5 rounded bg-slate-50 border border-slate-100">
                            <div className="text-[10px] text-slate-500 uppercase">
                              Shortlist κ (≥{cutoffScore})
                            </div>
                            <div className="font-mono tabular-nums font-bold text-slate-900 mt-0.5">
                              {agreementReport.humanVsAi.cohensKappa} (
                              {agreementReport.humanVsAi.shortlistAgreementPercent}%)
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {agreementReport.aiComparisonUnlocked &&
                    agreementReport.largestDisagreements.length > 0 && (
                      <div className="rounded-lg border border-slate-200 overflow-hidden bg-white">
                        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-900">
                          Largest Human Consensus vs AI Disagreements (Rubric Calibration Targets)
                        </div>
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                            <tr>
                              <th className="text-left px-4 py-2 font-semibold">ID</th>
                              <th className="text-left px-4 py-2 font-semibold">Role</th>
                              <th className="text-right px-4 py-2 font-semibold">R1</th>
                              <th className="text-right px-4 py-2 font-semibold">R2</th>
                              <th className="text-right px-4 py-2 font-semibold">Human Mean</th>
                              <th className="text-right px-4 py-2 font-semibold">AI Score</th>
                              <th className="text-right px-4 py-2 font-semibold">|Δ|</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {agreementReport.largestDisagreements.map((d) => (
                              <tr key={d.id}>
                                <td className="px-4 py-2 font-mono font-semibold text-slate-900">
                                  {d.id}
                                </td>
                                <td className="px-4 py-2 text-slate-700">{d.role}</td>
                                <td className="px-4 py-2 text-right font-mono tabular-nums">
                                  {d.recruiter1Score}
                                </td>
                                <td className="px-4 py-2 text-right font-mono tabular-nums">
                                  {d.recruiter2Score}
                                </td>
                                <td className="px-4 py-2 text-right font-mono tabular-nums font-semibold">
                                  {d.humanMean}
                                </td>
                                <td className="px-4 py-2 text-right font-mono tabular-nums font-semibold">
                                  {d.aiScore}
                                </td>
                                <td className="px-4 py-2 text-right font-mono tabular-nums text-amber-800 font-bold">
                                  {d.absDelta}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                </div>
              )}
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 3: CONSENT-GATED PILOT SELECTION RATES                      */}
          {/* =============================================================== */}
          {activeTab === 'selection' && (
            <div className="space-y-5">
              {/* Customer Pilot Consent Gate */}
              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-4">
                <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={customerPilotConsentConfirmed}
                    onChange={(e) => setCustomerPilotConsentConfirmed(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                  />
                  <span>
                    <strong className="block text-slate-900">
                      Customer Pilot Fairness Analytics Consent Confirmed
                    </strong>
                    <span className="text-slate-600">
                      Only check this when a live customer pilot has explicit candidate consent to collect voluntary demographic tags and aggregate shortlist selection rates.
                    </span>
                  </span>
                </label>

                <div className="text-xs font-mono tabular-nums text-slate-700 bg-white px-3 py-1.5 rounded border border-slate-200">
                  Consented: {pilotReport.consentedWithGroupCount}/{PILOT_MIN_TOTAL_SAMPLE} min · Groups ≥{PILOT_MIN_GROUP_SAMPLE}:{' '}
                  {pilotReport.qualifyingGroupsCount}/2
                </div>
              </div>

              {/* Honest Evidentiary Verdict Banner */}
              {!pilotReport.canClaimFairness ? (
                <div className="p-4 rounded-lg border border-amber-300 bg-amber-50 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      Insufficient Consented Pilot Data — No Fairness Claim Permitted
                    </span>
                  </div>
                  <p className="text-xs text-amber-900">
                    Shortlist rates across groups can only be evaluated after customer pilot consent and adequate sample volume exist. Current blockers:
                  </p>
                  <ul className="list-disc pl-5 text-xs text-amber-900 space-y-1">
                    {pilotReport.blockingReasons.map((reason, idx) => (
                      <li key={idx}>{reason}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div
                  className={`p-4 rounded-lg border space-y-3 ${
                    pilotReport.status === 'eeoc_threshold_met'
                      ? 'border-emerald-200 bg-emerald-50/70'
                      : 'border-rose-200 bg-rose-50/70'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                      {pilotReport.status === 'eeoc_threshold_met' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-rose-700" />
                      )}
                      <span>{pilotReport.verdictSummary}</span>
                    </div>
                    <span className="text-xs font-mono tabular-nums font-bold text-slate-900">
                      DI Ratio: {pilotReport.disparateImpactRatio} · DPD:{' '}
                      {((pilotReport.demographicParityDiff ?? 0) * 100).toFixed(1)}%
                    </span>
                  </div>
                </div>
              )}

              {/* Group Selection Rates Table (shown whenever any consented pilot records exist) */}
              {pilotReport.groups.length > 0 && (
                <div className="rounded-lg border border-slate-200 overflow-x-auto bg-white">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="text-left px-4 py-2.5 font-semibold">Consented Group</th>
                        <th className="text-right px-4 py-2.5 font-semibold">Sample (n)</th>
                        <th className="text-right px-4 py-2.5 font-semibold">Shortlisted (k)</th>
                        <th className="text-right px-4 py-2.5 font-semibold">Selection Rate</th>
                        <th className="text-right px-4 py-2.5 font-semibold">95% Wilson CI</th>
                        <th className="text-right px-4 py-2.5 font-semibold">Impact Ratio</th>
                        <th className="text-right px-4 py-2.5 font-semibold">p-value vs Ref</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pilotReport.groups.map((g) => (
                        <tr key={g.group}>
                          <td className="px-4 py-2.5 font-semibold text-slate-900">
                            {g.group}
                            {g.isReferenceGroup && (
                              <span className="ml-2 text-[10px] font-mono uppercase text-slate-500">
                                [Reference]
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {g.totalConsented}
                            {g.totalConsented < PILOT_MIN_GROUP_SAMPLE && (
                              <span className="ml-1 text-[10px] text-amber-700">(&lt;{PILOT_MIN_GROUP_SAMPLE})</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {g.shortlistedCount}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                            {g.selectionRatePercent}%
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">
                            [{g.ci95LowPercent}%, {g.ci95HighPercent}%]
                          </td>
                          <td
                            className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold ${
                              g.impactRatioVsReference !== null && g.impactRatioVsReference < 0.8
                                ? 'text-rose-700'
                                : 'text-slate-900'
                            }`}
                          >
                            {g.impactRatioVsReference !== null ? g.impactRatioVsReference : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">
                            {g.pValueVsReference !== null ? g.pValueVsReference : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Workspace Candidates Opt-in Pilot Tagging (if workspace has candidates) */}
              {candidates.length > 0 && onUpdateCandidatePilotInfo && (
                <div className="rounded-lg border border-slate-200 overflow-hidden bg-white">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">
                      Workspace Candidates — Voluntary Pilot Fairness Consent &amp; Group Tag
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Only candidates with explicit consent &amp; group tag enter pilot selection stats
                    </span>
                  </div>
                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                    {candidates.map((cand) => (
                      <div
                        key={cand.candidate_id}
                        className="px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-[160px]">
                          <span className="font-semibold text-slate-900">{cand.name}</span>
                          <span className="ml-2 font-mono text-[11px] text-slate-500">
                            {cand.overall_score}%
                          </span>
                        </div>

                        <div className="flex items-center gap-3">
                          <label className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(cand.pilot_fairness_consent)}
                              onChange={(e) =>
                                onUpdateCandidatePilotInfo(
                                  cand.candidate_id,
                                  e.target.checked,
                                  cand.pilot_demographic_group || ''
                                )
                              }
                            />
                            Pilot Consent
                          </label>

                          <input
                            type="text"
                            value={cand.pilot_demographic_group || ''}
                            onChange={(e) =>
                              onUpdateCandidatePilotInfo(
                                cand.candidate_id,
                                Boolean(cand.pilot_fairness_consent),
                                e.target.value
                              )
                            }
                            placeholder="Voluntary group label..."
                            className="px-2 py-1 text-xs border border-slate-300 rounded w-44"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Customer Pilot Cohort CSV Import */}
              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    Import Anonymized Customer Pilot Selection CSV
                  </div>
                  {externalPilotRows.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setExternalPilotRows([])}
                      className="text-[11px] font-semibold text-rose-700 hover:underline cursor-pointer"
                    >
                      Clear Imported Pilot Data ({externalPilotRows.length})
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  Columns: <code className="font-mono bg-white px-1 border border-slate-200 rounded">candidate_id,group,shortlisted,fairness_consent</code> (requires ≥{PILOT_MIN_TOTAL_SAMPLE} consented rows and ≥2 groups with n≥{PILOT_MIN_GROUP_SAMPLE}).
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <textarea
                    value={pilotCsvText}
                    onChange={(e) => setPilotCsvText(e.target.value)}
                    rows={2}
                    placeholder="P-001,Group A,true,true&#10;P-002,Group B,false,true"
                    className="flex-1 text-xs font-mono p-2 bg-white border border-slate-300 rounded-md"
                  />
                  <button
                    type="button"
                    onClick={handleImportPilotCsv}
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md cursor-pointer self-start"
                  >
                    Import Pilot Cohort
                  </button>
                </div>
                {pilotImportFeedback && (
                  <div className="text-[11px] font-medium text-slate-700">
                    {pilotImportFeedback}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between shrink-0">
          <span className="text-[11px] text-slate-500">
            Build check command: <code className="font-mono">npm run test:bias</code>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-semibold rounded-md transition-colors cursor-pointer"
          >
            Close Audit
          </button>
        </div>
      </div>
    </div>
  );
};
