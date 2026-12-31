import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ExternalLink,
  GitBranch,
  Loader2,
  Plus,
  RefreshCw,
  SearchCheck,
  ShieldAlert,
  Sparkles,
  Zap,
} from 'lucide-react';
import type { Candidate, CandidateDigitalProfileReport } from '../types';
import {
  AI_PANEL_INTERVIEWERS,
  type OnlineInterviewQuestion,
} from '../services/onlineInterviewService';
import {
  extractProfileUrlsFromCandidate,
  inspectCandidateProfileApi,
} from '../services/profileInspectorApi';
import {
  mapCrossExamItemToQuestion,
  requestCrossExamQuestions,
  type CrossExamQuestionItem,
} from '../services/crossExamApi';

interface CrossExamPanelProps {
  candidate: Candidate | null;
  profileReport: CandidateDigitalProfileReport | null;
  targetRole: string;
  roundType: 'technical' | 'system_design' | 'coding' | 'behavioral';
  currentQueue: OnlineInterviewQuestion[];
  idToken?: string | null;
  companyId?: string | null;
  onProfileInspected: (report: CandidateDigitalProfileReport) => void;
  onInjectQuestions: (questions: OnlineInterviewQuestion[], mode: 'prepend' | 'replace') => void;
}

const SOURCE_KIND_META: Record<
  string,
  { label: string; badgeClass: string }
> = {
  github_repo: {
    label: 'GitHub Repo',
    badgeClass: 'bg-slate-900 text-white border-slate-800',
  },
  linkedin_claim: {
    label: 'LinkedIn / Profile',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  resume_gap: {
    label: 'Resume Gap',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  resume_project: {
    label: 'Resume Bullet',
    badgeClass: 'bg-purple-50 text-[#6743ee] border-purple-200',
  },
};

export const CrossExamPanel: React.FC<CrossExamPanelProps> = ({
  candidate,
  profileReport,
  targetRole,
  roundType,
  currentQueue,
  idToken,
  companyId,
  onProfileInspected,
  onInjectQuestions,
}) => {
  const [aiQuestions, setAiQuestions] = useState<CrossExamQuestionItem[]>([]);
  const [evidenceSummary, setEvidenceSummary] = useState<string | null>(null);
  const [engineLabel, setEngineLabel] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [customFocusNote, setCustomFocusNote] = useState<string>('');
  const [notice, setNotice] = useState<string | null>(null);

  const [showInspectInputs, setShowInspectInputs] = useState<boolean>(false);
  const [githubInput, setGithubInput] = useState<string>('');
  const [linkedinInput, setLinkedinInput] = useState<string>('');
  const [isInspecting, setIsInspecting] = useState<boolean>(false);

  const extractedUrls = useMemo(
    () => (candidate ? extractProfileUrlsFromCandidate(candidate) : { githubUrl: '', linkedinUrl: '' }),
    [candidate]
  );

  const originalReposCount = useMemo(
    () => (profileReport?.recentRepos || []).filter((r) => !r.isFork).length,
    [profileReport]
  );
  const unverifiedClaims = profileReport?.claimVerification?.unverifiedResumeSkills || [];
  const missingSkills = candidate?.missing_skills || [];
  const totalGapsCount = useMemo(
    () => new Set([...unverifiedClaims, ...missingSkills].map((s) => s.toLowerCase())).size,
    [unverifiedClaims, missingSkills]
  );

  const queuedQuestionsSet = useMemo(
    () => new Set(currentQueue.map((q) => q.question.trim().toLowerCase())),
    [currentQueue]
  );

  const existingCrossExamCount = useMemo(
    () => currentQueue.filter((q) => q.isCrossExamination).length,
    [currentQueue]
  );

  if (!candidate) return null;

  const handleOpenInspect = () => {
    setGithubInput(extractedUrls.githubUrl || '');
    setLinkedinInput(extractedUrls.linkedinUrl || '');
    setShowInspectInputs((v) => !v);
    setErrorMsg(null);
  };

  const handleRunInspect = async () => {
    setIsInspecting(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const report = await inspectCandidateProfileApi({
        candidate,
        githubUrlOverride: githubInput.trim() || extractedUrls.githubUrl || undefined,
        linkedinUrlOverride: linkedinInput.trim() || extractedUrls.linkedinUrl || undefined,
        targetRole,
        idToken,
        companyId,
      });
      onProfileInspected(report);
      setShowInspectInputs(false);
      setNotice(
        `Inspected ${report.recentRepos.length} repo(s) and updated ${candidate.name}'s profile evidence. Generate cross-exam questions below.`
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to inspect GitHub/LinkedIn profile.');
    } finally {
      setIsInspecting(false);
    }
  };

  const handleGenerateAiCrossExam = async () => {
    setIsGenerating(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await requestCrossExamQuestions({
        candidate,
        reportOverride: profileReport,
        targetRole,
        roundType,
        customFocusNote: customFocusNote.trim(),
      });
      setAiQuestions(res.questions);
      setEvidenceSummary(res.evidenceSummary);
      setEngineLabel(res.engine);
      setNotice(
        `Generated ${res.questions.length} cross-examination questions grounded in ${candidate.name}'s repos, profile claims, and resume gaps.`
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate cross-exam questions.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleInjectSingle = (item: CrossExamQuestionItem) => {
    const q = mapCrossExamItemToQuestion(item, roundType);
    onInjectQuestions([q], 'prepend');
    setNotice(`Added "${item.sourceLabel}" to the front of the live panel queue.`);
  };

  const handleInjectAll = (mode: 'prepend' | 'replace') => {
    const mapped = aiQuestions.map((item) => mapCrossExamItemToQuestion(item, roundType));
    onInjectQuestions(mapped, mode);
    setNotice(
      mode === 'replace'
        ? `Replaced live panel queue with ${mapped.length} cross-examination questions.`
        : `Prepended ${mapped.length} cross-examination questions into the live panel queue.`
    );
  };

  const displayedQueuePreview =
    aiQuestions.length > 0
      ? aiQuestions.map((q) => ({
          key: q.id,
          item: q,
          sourceKind: q.sourceKind,
          sourceLabel: q.sourceLabel,
          sourceEvidence: q.sourceEvidence,
          question: q.question,
          interviewerId: q.interviewerId,
          depthProbeOnVague: q.depthProbeOnVague,
          isQueued: queuedQuestionsSet.has(q.question.trim().toLowerCase()),
        }))
      : currentQueue
          .filter((q) => q.isCrossExamination)
          .map((q) => ({
            key: q.id,
            item: null as CrossExamQuestionItem | null,
            sourceKind: q.sourceKind || 'resume_gap',
            sourceLabel: q.sourceLabel || q.category,
            sourceEvidence: q.sourceEvidence || '',
            question: q.question,
            interviewerId: q.interviewerId || 'sarah',
            depthProbeOnVague: q.depthProbeOnVague || q.suggestedFollowUps?.[0] || '',
            isQueued: true,
          }));

  const linkedinStatus = profileReport?.dataSourceStatus?.linkedinStatus || 'not_provided';

  return (
    <div className="p-4 bg-slate-50/80 border border-slate-200 rounded-xl space-y-3 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 font-bold text-slate-900">
            <SearchCheck className="w-4 h-4 text-[#6743ee]" />
            <span>Resume &amp; GitHub Live Cross-Examination</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Feeds inspected GitHub repos, LinkedIn claims, and resume bullet gaps directly into the panel queue—and auto-triggers depth probes when answers sound vague or rehearsed.
          </p>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-purple-100 text-[#6743ee] text-[10px] font-bold shrink-0 tabular-nums">
          {existingCrossExamCount} active in queue
        </span>
      </div>

      {/* Evidence Status Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="p-2.5 bg-white border border-slate-200 rounded-lg flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <GitBranch className="w-3.5 h-3.5 text-slate-700 shrink-0" />
            <span className="font-semibold text-slate-800 truncate">
              {profileReport
                ? `${originalReposCount || profileReport.recentRepos.length} GitHub repo(s)`
                : extractedUrls.githubUrl
                  ? 'GitHub URL found'
                  : 'No GitHub fetched'}
            </span>
          </div>
          {profileReport?.githubUrl && /^https?:\/\//i.test(profileReport.githubUrl) && (
            <a
              href={profileReport.githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-400 hover:text-slate-700 shrink-0"
              title="Open GitHub"
            >
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>

        <div className="p-2.5 bg-white border border-slate-200 rounded-lg flex items-center justify-between gap-2">
          <span className="font-semibold text-slate-800 truncate">
            LinkedIn:{' '}
            <span className="font-normal text-slate-600">
              {linkedinStatus === 'parsed_text'
                ? 'Parsed'
                : linkedinStatus === 'url_only'
                  ? 'URL linked'
                  : extractedUrls.linkedinUrl
                    ? 'URL found'
                    : 'Not provided'}
            </span>
          </span>
          {profileReport?.linkedinUrl && /^https?:\/\//i.test(profileReport.linkedinUrl) && (
            <a
              href={profileReport.linkedinUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-400 hover:text-slate-700 shrink-0"
              title="Open LinkedIn"
            >
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>

        <div className="p-2.5 bg-white border border-slate-200 rounded-lg flex items-center gap-1.5">
          <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span className="font-semibold text-slate-800 truncate tabular-nums">
            {totalGapsCount} gap{totalGapsCount === 1 ? '' : 's'} / unverified claim{totalGapsCount === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      {/* Inline Quick Inspect GitHub / LinkedIn */}
      {showInspectInputs && (
        <div className="p-3 bg-white border border-indigo-200 rounded-lg space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="url"
              value={githubInput}
              onChange={(e) => setGithubInput(e.target.value)}
              placeholder="https://github.com/username"
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-900 focus:outline-none focus:border-[#6743ee]"
            />
            <input
              type="url"
              value={linkedinInput}
              onChange={(e) => setLinkedinInput(e.target.value)}
              placeholder="https://www.linkedin.com/in/username"
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-900 focus:outline-none focus:border-[#6743ee]"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowInspectInputs(false)}
              className="px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isInspecting}
              onClick={() => void handleRunInspect()}
              className="px-3 py-1 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white rounded-lg text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              {isInspecting ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Inspecting...</span>
                </>
              ) : (
                <>
                  <GitBranch className="w-3 h-3" />
                  <span>Inspect &amp; Pull Evidence</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Optional Custom Focus + Action Bar */}
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={customFocusNote}
          onChange={(e) => setCustomFocusNote(e.target.value)}
          placeholder="Optional probe focus (e.g., Redis vs LRU, production outages, ownership)..."
          className="flex-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-[11px] text-slate-900 focus:outline-none focus:border-[#6743ee]"
        />
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleOpenInspect}
            className="px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-[11px] font-semibold text-slate-700 flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>{profileReport ? 'Re-Inspect' : 'Inspect Profile'}</span>
          </button>
          <button
            type="button"
            disabled={isGenerating}
            onClick={() => void handleGenerateAiCrossExam()}
            className="px-3 py-1.5 bg-[#6743ee] hover:bg-[#5635d6] disabled:opacity-60 text-white rounded-lg text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer shadow-2xs"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>Generating...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3 h-3" />
                <span>Generate AI Cross-Exam</span>
              </>
            )}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-[11px] text-rose-900 flex items-start gap-2">
          <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {notice && (
        <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-[11px] text-emerald-900 flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="font-semibold text-emerald-800 cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Bulk inject controls when fresh AI questions are ready */}
      {aiQuestions.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="text-[11px] text-slate-600 min-w-0">
            <strong className="text-slate-900">{engineLabel || 'Cross-Exam Agent'}:</strong>{' '}
            {evidenceSummary}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => handleInjectAll('prepend')}
              className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-md text-[11px] font-semibold cursor-pointer"
            >
              Inject All into Queue
            </button>
            <button
              type="button"
              onClick={() => handleInjectAll('replace')}
              className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 rounded-md text-[11px] font-semibold cursor-pointer"
            >
              Replace Queue
            </button>
          </div>
        </div>
      )}

      {/* Grounded Cross-Examination Questions List */}
      {displayedQueuePreview.length > 0 && (
        <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
          {displayedQueuePreview.map((q) => {
            const meta = SOURCE_KIND_META[q.sourceKind] || SOURCE_KIND_META.resume_gap;
            const panelist =
              AI_PANEL_INTERVIEWERS.find((p) => p.id === q.interviewerId) || AI_PANEL_INTERVIEWERS[0];

            return (
              <div
                key={q.key}
                className="p-3 bg-white border border-slate-200 rounded-lg space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${meta.badgeClass}`}
                    >
                      {q.sourceLabel}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${panelist.badgeColor}`}>
                      {panelist.name}
                    </span>
                  </div>
                  {q.item ? (
                    <button
                      type="button"
                      disabled={q.isQueued}
                      onClick={() => handleInjectSingle(q.item!)}
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold flex items-center gap-1 cursor-pointer ${
                        q.isQueued
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                          : 'bg-slate-900 hover:bg-slate-800 text-white'
                      }`}
                    >
                      {q.isQueued ? (
                        <>
                          <Check className="w-2.5 h-2.5" />
                          <span>In Queue</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-2.5 h-2.5" />
                          <span>Ask First</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                      Active in Queue
                    </span>
                  )}
                </div>
                <p className="text-[11px] font-semibold text-slate-900 leading-snug">
                  &ldquo;{q.question}&rdquo;
                </p>
                {q.sourceEvidence && (
                  <p className="text-[10px] text-slate-500">
                    Evidence: {q.sourceEvidence}
                  </p>
                )}
                {q.depthProbeOnVague && (
                  <p className="text-[10px] text-amber-800 bg-amber-50/80 border border-amber-200/70 rounded px-2 py-1 flex items-start gap-1">
                    <Zap className="w-3 h-3 shrink-0 mt-0.5 text-amber-600" />
                    <span>
                      <strong>If vague / rehearsed:</strong> {q.depthProbeOnVague}
                    </span>
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
