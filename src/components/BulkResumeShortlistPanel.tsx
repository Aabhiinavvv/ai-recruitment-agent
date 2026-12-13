import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Download,
  FileText,
  ListOrdered,
  Scale,
  Sparkles,
  Upload,
  Users,
} from 'lucide-react';
import type { Candidate, HiringBrief } from '../types';
import { SAMPLE_RESUME_PRESETS } from '../data/sampleResumes';
import { getCandidateATSScore } from '../services/atsScoringEngine';
import {
  expandResumeUploadFiles,
  extractTextFromResumeFile,
  MAX_BULK_RESUMES,
} from '../services/resumeFileReader';
import { parseResumeText } from '../services/resumeParser';
import { recruitmentAgent } from '../services/recruitmentAgent';
import { computeRetentionExpiryIso, DEFAULT_RETENTION_DAYS } from '../types/company';

export type ShortlistRankingMetric = 'composite' | 'match' | 'ats' | 'technical';
export type ShortlistScopeMode = 'batch' | 'all';

interface BulkUploadSkipItem {
  fileName: string;
  reason: string;
}

interface BulkResumeShortlistPanelProps {
  brief: HiringBrief | null;
  candidates: Candidate[];
  cutoffScore: number;
  retentionDays?: number;
  canManageCandidates?: boolean;
  canScheduleInterviews?: boolean;
  remainingScreeningsQuota?: number;
  remainingCandidatesQuota?: number;
  onOpenBilling?: () => void;
  mode?: 'intake' | 'pipeline';
  batchCandidateIds: string[];
  onBatchProcessed: (
    newCandidates: Candidate[],
    meta: { fileCount: number; skippedCount: number }
  ) => void;
  onInspectCandidate: (candidateId: string) => void;
  onOpenScheduler?: (candidate: Candidate) => void;
  onAdvanceShortlisted: (candidateIds: string[]) => void;
  onComparePair?: (idA: string, idB: string) => void;
  onOpenFullPipeline?: () => void;
  onSwitchToPaste?: () => void;
}

function getCompositeScore(cand: Candidate, brief: HiringBrief | null): number {
  const match = Math.max(0, Math.min(100, Number(cand.overall_score) || 0));
  const ats =
    cand.ats_score ?? getCandidateATSScore(cand, brief).overall_ats_score;
  return Math.round(match * 0.6 + ats * 0.4);
}

function getMetricScore(
  cand: Candidate,
  metric: ShortlistRankingMetric,
  brief: HiringBrief | null
): number {
  const ats =
    cand.ats_score ?? getCandidateATSScore(cand, brief).overall_ats_score;
  if (metric === 'match') return Math.round(Number(cand.overall_score) || 0);
  if (metric === 'ats') return Math.round(ats);
  if (metric === 'technical') return Math.round(Number(cand.dimension_scores?.technical) || 0);
  return getCompositeScore(cand, brief);
}

export const BulkResumeShortlistPanel: React.FC<BulkResumeShortlistPanelProps> = ({
  brief,
  candidates,
  cutoffScore,
  retentionDays = DEFAULT_RETENTION_DAYS,
  canManageCandidates = true,
  canScheduleInterviews = true,
  remainingScreeningsQuota,
  remainingCandidatesQuota,
  onOpenBilling,
  mode = 'intake',
  batchCandidateIds,
  onBatchProcessed,
  onInspectCandidate,
  onOpenScheduler,
  onAdvanceShortlisted,
  onComparePair,
  onOpenFullPipeline,
  onSwitchToPaste,
}) => {
  const bulkFileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [progressCurrent, setProgressCurrent] = useState<number>(0);
  const [progressTotal, setProgressTotal] = useState<number>(0);
  const [currentFileName, setCurrentFileName] = useState<string>('');
  const [skippedFiles, setSkippedFiles] = useState<BulkUploadSkipItem[]>([]);
  const [truncationNotice, setTruncationNotice] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  // Consent options for bulk intake
  const [processingConsent, setProcessingConsent] = useState<boolean>(true);
  const [memoryConsent, setMemoryConsent] = useState<boolean>(true);

  // Shortlist ranking controls
  const [scopeMode, setScopeMode] = useState<ShortlistScopeMode>(
    mode === 'intake' && batchCandidateIds.length > 0 ? 'batch' : 'all'
  );
  const [rankingMetric, setRankingMetric] =
    useState<ShortlistRankingMetric>('composite');
  const [topNLimit, setTopNLimit] = useState<number>(5);
  const [onlyAboveCutoff, setOnlyAboveCutoff] = useState<boolean>(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const effectiveScope: ShortlistScopeMode =
    scopeMode === 'batch' && batchCandidateIds.length > 0 ? 'batch' : 'all';

  const sourcePool = useMemo(() => {
    if (effectiveScope === 'batch' && batchCandidateIds.length > 0) {
      const idSet = new Set(batchCandidateIds);
      const batchMatches = candidates.filter((c) => idSet.has(c.candidate_id));
      if (batchMatches.length > 0) return batchMatches;
    }
    return candidates;
  }, [candidates, batchCandidateIds, effectiveScope]);

  const rankedEntries = useMemo(() => {
    const scored = sourcePool.map((cand) => {
      const atsScore =
        cand.ats_score ?? getCandidateATSScore(cand, brief).overall_ats_score;
      const compositeScore = getCompositeScore(cand, brief);
      const primaryScore = getMetricScore(cand, rankingMetric, brief);
      return {
        candidate: cand,
        atsScore,
        compositeScore,
        primaryScore,
        meetsCutoff: cand.overall_score >= cutoffScore,
      };
    });

    scored.sort((a, b) => {
      if (b.primaryScore !== a.primaryScore) return b.primaryScore - a.primaryScore;
      if (b.candidate.overall_score !== a.candidate.overall_score) {
        return b.candidate.overall_score - a.candidate.overall_score;
      }
      return b.atsScore - a.atsScore;
    });

    const filtered = onlyAboveCutoff
      ? scored.filter((item) => item.meetsCutoff)
      : scored;

    return topNLimit > 0 ? filtered.slice(0, topNLimit) : filtered;
  }, [sourcePool, brief, rankingMetric, cutoffScore, onlyAboveCutoff, topNLimit]);

  const shortlistStats = useMemo(() => {
    const aboveCutoffCount = sourcePool.filter((c) => c.overall_score >= cutoffScore).length;
    const avgScore =
      rankedEntries.length > 0
        ? Math.round(
            rankedEntries.reduce((sum, item) => sum + item.primaryScore, 0) /
              rankedEntries.length
          )
        : 0;
    const topScore = rankedEntries[0]?.primaryScore ?? 0;
    return {
      poolCount: sourcePool.length,
      shortlistCount: rankedEntries.length,
      aboveCutoffCount,
      avgScore,
      topScore,
    };
  }, [sourcePool, rankedEntries, cutoffScore]);

  const remainingAllowedCount = Math.min(
    remainingScreeningsQuota ?? MAX_BULK_RESUMES,
    remainingCandidatesQuota ?? MAX_BULK_RESUMES
  );

  const processBatchFiles = async (inputFiles: FileList | File[]) => {
    if (isProcessing) return;
    if (!processingConsent) {
      setTruncationNotice(
        'Please confirm the applicant consent checkbox below before screening resumes.'
      );
      return;
    }

    if (remainingAllowedCount <= 0) {
      setTruncationNotice(
        'Monthly AI screening or active candidate profile limit reached for your company plan. Upgrade your plan in Company Accounts to process more resumes.'
      );
      return;
    }

    setIsProcessing(true);
    setSkippedFiles([]);
    setTruncationNotice(null);
    setActionFeedback(null);

    try {
      const expanded = await expandResumeUploadFiles(inputFiles);
      const nextSkipped: BulkUploadSkipItem[] = [...expanded.skipped];

      const quotaCappedFiles = expanded.files.slice(0, remainingAllowedCount);
      const quotaOmittedCount = expanded.files.length - quotaCappedFiles.length;

      if (quotaOmittedCount > 0) {
        setTruncationNotice(
          `Processed ${quotaCappedFiles.length} resume(s) matching remaining company plan quota (${quotaOmittedCount} additional file(s) paused).`
        );
      } else if (expanded.truncatedCount > 0) {
        setTruncationNotice(
          `Batch capped at ${MAX_BULK_RESUMES} resumes (${expanded.truncatedCount} additional file(s) omitted).`
        );
      }

      if (quotaCappedFiles.length === 0) {
        setSkippedFiles(
          nextSkipped.length > 0
            ? nextSkipped
            : [{ fileName: 'Selection', reason: 'No supported PDF, DOCX, TXT, MD, or RTF files found.' }]
        );
        return;
      }

      const requiredSkills = (brief?.requirements || '')
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      const screenedList: Candidate[] = [];
      setProgressTotal(quotaCappedFiles.length);

      for (let i = 0; i < quotaCappedFiles.length; i++) {
        const file = quotaCappedFiles[i];
        setProgressCurrent(i + 1);
        setCurrentFileName(file.name);

        try {
          const extracted = await extractTextFromResumeFile(file);
          if (extracted.usedFallback || !extracted.text.trim()) {
            nextSkipped.push({
              fileName: file.name,
              reason:
                extracted.errorReason ||
                'No readable text layer found (scanned image PDF or empty file).',
            });
            continue;
          }

          const parsed = parseResumeText(extracted.text, requiredSkills, file.name);
          const rawCandidate = recruitmentAgent.screenResume(
            parsed.candidateName,
            parsed.candidateEmail,
            extracted.text,
            brief?.job_title || 'Candidate',
            requiredSkills,
            [],
            memoryConsent,
            parsed.candidatePhone,
            brief || undefined,
            file.name
          );

          const nowIso = new Date().toISOString();
          const enrichedCandidate: Candidate = {
            ...rawCandidate,
            consent_status: 'granted',
            consent_granted_at: nowIso,
            consent_scope: {
              automatedEvaluation: true,
              recordingAndTranscript: false,
              talentPoolRetention: memoryConsent,
            },
            retention_days: retentionDays,
            retention_expires_at: computeRetentionExpiryIso(nowIso, retentionDays),
            custom_tags: Array.from(
              new Set([...(rawCandidate.custom_tags || []), 'Bulk Shortlist'])
            ),
          };
          screenedList.push(enrichedCandidate);
        } catch {
          nextSkipped.push({
            fileName: file.name,
            reason: 'Unexpected error reading resume file.',
          });
        }
      }

      setSkippedFiles(nextSkipped);

      if (screenedList.length > 0) {
        const sortedNewIds = [...screenedList]
          .sort((a, b) => getCompositeScore(b, brief) - getCompositeScore(a, brief))
          .slice(0, topNLimit > 0 ? topNLimit : screenedList.length)
          .map((c) => c.candidate_id);

        setSelectedIds(sortedNewIds);
        setScopeMode('batch');
        onBatchProcessed(screenedList, {
          fileCount: screenedList.length,
          skippedCount: nextSkipped.length,
        });
        setActionFeedback(
          `Screened ${screenedList.length} resume(s) and ranked the Top ${Math.min(
            topNLimit || screenedList.length,
            screenedList.length
          )} shortlist.`
        );
      }
    } catch (err: unknown) {
      setSkippedFiles([
        {
          fileName: 'Batch Upload',
          reason:
            err instanceof Error
              ? err.message
              : 'Could not read the selected resume files. Try PDF, DOCX, TXT, or paste text directly.',
        },
      ]);
    } finally {
      setIsProcessing(false);
      setCurrentFileName('');
    }
  };

  const handleLoadDemoSampleBatch = () => {
    if (!processingConsent || isProcessing) return;
    if (remainingAllowedCount <= 0) {
      setTruncationNotice(
        'Monthly AI screening or active candidate profile limit reached for your company plan. Upgrade your plan in Company Accounts to add more candidates.'
      );
      return;
    }
    const presetsToProcess = SAMPLE_RESUME_PRESETS.slice(0, remainingAllowedCount);
    const requiredSkills = (brief?.requirements || '')
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const nowIso = new Date().toISOString();

    const sampleCandidates: Candidate[] = presetsToProcess.map((preset) => {
      const digitalSources = [
        preset.githubUrl
          ? {
              source_type: 'GitHub',
              source_ref: 'github',
              source_location: preset.githubUrl,
              content: 'Sample GitHub profile link.',
            }
          : null,
        preset.linkedinUrl
          ? {
              source_type: 'LinkedIn',
              source_ref: 'linkedin',
              source_location: preset.linkedinUrl,
              content: 'Sample LinkedIn profile link.',
            }
          : null,
      ].filter(Boolean) as Candidate['digital_profile_sources'];

      const raw = recruitmentAgent.screenResume(
        preset.candidateName,
        preset.candidateEmail,
        preset.resumeText,
        brief?.job_title || preset.targetRole,
        requiredSkills,
        digitalSources,
        memoryConsent,
        undefined,
        brief || undefined,
        `${preset.id}-sample.pdf`
      );

      return {
        ...raw,
        consent_status: 'granted',
        consent_granted_at: nowIso,
        consent_scope: {
          automatedEvaluation: true,
          recordingAndTranscript: false,
          talentPoolRetention: memoryConsent,
        },
        retention_days: retentionDays,
        retention_expires_at: computeRetentionExpiryIso(nowIso, retentionDays),
        custom_tags: Array.from(new Set([...(raw.custom_tags || []), 'Sample Demo Batch'])),
      };
    });

    const sortedTopIds = [...sampleCandidates]
      .sort((a, b) => getCompositeScore(b, brief) - getCompositeScore(a, brief))
      .slice(0, topNLimit > 0 ? topNLimit : sampleCandidates.length)
      .map((c) => c.candidate_id);

    setSkippedFiles([]);
    setTruncationNotice(null);
    setSelectedIds(sortedTopIds);
    setScopeMode('batch');
    onBatchProcessed(sampleCandidates, {
      fileCount: sampleCandidates.length,
      skippedCount: 0,
    });
    setActionFeedback(
      `Loaded & ranked ${sampleCandidates.length} sample demo resumes into your shortlist.`
    );
  };

  const handleExportShortlistCsv = () => {
    if (rankedEntries.length === 0) return;
    const headers = [
      'Rank',
      'Candidate ID',
      'Name',
      'Email',
      'Source File',
      'Composite Score (%)',
      'Role Match (%)',
      'ATS Score (%)',
      'Technical (%)',
      'Experience',
      'Current Stage',
      'Top Strengths',
      'Missing Skills',
    ];
    const rows = rankedEntries.map((entry, idx) => {
      const c = entry.candidate;
      return [
        idx + 1,
        c.candidate_id,
        `"${(c.name || '').replace(/"/g, '""')}"`,
        `"${(c.email || '').replace(/"/g, '""')}"`,
        `"${(c.source_file_name || 'Pipeline Profile').replace(/"/g, '""')}"`,
        entry.compositeScore,
        Math.round(c.overall_score),
        entry.atsScore,
        Math.round(c.dimension_scores?.technical || 0),
        `"${(c.experience_years || '').replace(/"/g, '""')}"`,
        `"${(c.stage || 'Screening').replace(/"/g, '""')}"`,
        `"${(c.strengths || []).slice(0, 3).join('; ').replace(/"/g, '""')}"`,
        `"${(c.missing_skills || []).slice(0, 3).join('; ').replace(/"/g, '""')}"`,
      ];
    });

    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ranked-shortlist-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const effectiveSelectedIds = useMemo(() => {
    const visibleIdSet = new Set(rankedEntries.map((r) => r.candidate.candidate_id));
    return selectedIds.filter((id) => visibleIdSet.has(id));
  }, [selectedIds, rankedEntries]);

  const targetIdsForAdvance =
    effectiveSelectedIds.length > 0
      ? effectiveSelectedIds
      : rankedEntries.map((r) => r.candidate.candidate_id);

  return (
    <div className="space-y-6">
      {/* 1. Bulk Resume Dropzone & Batch Settings */}
      {canManageCandidates && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Bulk Resume Upload &amp; Automated Shortlisting
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Drop up to {MAX_BULK_RESUMES} resumes (PDF, DOCX, TXT, MD, RTF, or a ZIP bundle) to screen against the rubric and rank the strongest shortlist.
              </p>
            </div>
            <button
              type="button"
              disabled={isProcessing || !processingConsent}
              onClick={handleLoadDemoSampleBatch}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              Run Sample Demo Pack (4)
            </button>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                void processBatchFiles(e.dataTransfer.files);
              }
            }}
            className={`border-2 border-dashed rounded-xl text-center transition-colors ${
              mode === 'pipeline' ? 'p-5' : 'p-7'
            } ${
              isDragging
                ? 'border-[#6743ee] bg-indigo-50/50'
                : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
            }`}
          >
            <div className="max-w-lg mx-auto space-y-3">
              <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center mx-auto text-[#6743ee]">
                <Upload className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-900">
                  {isProcessing
                    ? `Screening ${progressCurrent} of ${progressTotal}: ${currentFileName}`
                    : 'Drag and drop multiple resume files or a ZIP archive here'}
                </p>
                <p className="text-[11px] text-slate-500">
                  Evaluates role fit, ATS completeness, technical depth, and missing skills in one pass.
                </p>
              </div>

              {isProcessing ? (
                <div className="space-y-1.5 max-w-xs mx-auto">
                  <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#6743ee] transition-all duration-150"
                      style={{
                        width: `${
                          progressTotal > 0 ? Math.round((progressCurrent / progressTotal) * 100) : 0
                        }%`,
                      }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    {progressCurrent} / {progressTotal} processed
                  </div>
                </div>
              ) : (
                <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
                  <input
                    ref={bulkFileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.txt,.md,.docx,.doc,.rtf,.zip"
                    onChange={(e) => {
                      const selectedFiles = e.target.files ? Array.from(e.target.files) : [];
                      e.target.value = '';
                      if (selectedFiles.length > 0) {
                        void processBatchFiles(selectedFiles);
                      }
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={!processingConsent}
                    onClick={() => bulkFileInputRef.current?.click()}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      processingConsent
                        ? 'bg-[#6743ee] hover:bg-[#5637d2] text-white cursor-pointer'
                        : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Select Multiple Resumes</span>
                  </button>
                  {onSwitchToPaste && (
                    <button
                      type="button"
                      onClick={onSwitchToPaste}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-slate-500" />
                      <span>Or Paste Resume Text</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Consent Checkboxes for Bulk Intake */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600 pt-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={processingConsent}
                onChange={(e) => setProcessingConsent(e.target.checked)}
              />
              <span>
                Confirmed applicant consent for automated evaluation across all uploaded resumes
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={memoryConsent}
                onChange={(e) => setMemoryConsent(e.target.checked)}
              />
              <span className="tabular-nums">
                Retain for future roles ({retentionDays}d policy)
              </span>
            </label>
          </div>

          {remainingAllowedCount <= 0 && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900 flex flex-wrap items-center justify-between gap-2">
              <span>
                Company screening or candidate profile quota reached. Upgrade your subscription tier to run additional batches.
              </span>
              {onOpenBilling && (
                <button
                  type="button"
                  onClick={onOpenBilling}
                  className="font-semibold text-rose-800 underline cursor-pointer shrink-0"
                >
                  Manage Plan &amp; Limits
                </button>
              )}
            </div>
          )}

          {truncationNotice && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
              <span>{truncationNotice}</span>
              {onOpenBilling && (
                <button
                  type="button"
                  onClick={onOpenBilling}
                  className="font-semibold text-amber-900 underline cursor-pointer shrink-0"
                >
                  View Plans
                </button>
              )}
            </div>
          )}

          {skippedFiles.length > 0 && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900 space-y-1.5">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
                <span>
                  {skippedFiles.length} file{skippedFiles.length === 1 ? '' : 's'} could not be parsed automatically:
                </span>
              </div>
              <ul className="list-disc list-inside space-y-0.5 text-rose-800">
                {skippedFiles.slice(0, 6).map((item, idx) => (
                  <li key={`${item.fileName}-${idx}`}>
                    <span className="font-medium">{item.fileName}</span>: {item.reason}
                  </li>
                ))}
                {skippedFiles.length > 6 && (
                  <li>...and {skippedFiles.length - 6} more skipped file(s)</li>
                )}
              </ul>
            </div>
          )}

          {actionFeedback && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                {actionFeedback}
              </span>
              <button
                type="button"
                onClick={() => setActionFeedback(null)}
                className="font-semibold text-emerald-800 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}
        </section>
      )}

      {/* 2. Ranked Shortlist View */}
      <section className="border-t border-slate-200 pt-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ListOrdered className="w-4 h-4 text-[#6743ee]" />
              <h3 className="text-sm font-semibold text-slate-900">
                Ranked Candidate Shortlist
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">
                ({shortlistStats.shortlistCount} shown of {shortlistStats.poolCount})
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {shortlistStats.aboveCutoffCount} candidate{shortlistStats.aboveCutoffCount === 1 ? '' : 's'} meet {cutoffScore}% cutoff · Top score {shortlistStats.topScore}% · Shortlist avg {shortlistStats.avgScore}%
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {batchCandidateIds.length > 0 && (
              <div
                role="group"
                aria-label="Shortlist source pool"
                className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200"
              >
                <button
                  type="button"
                  onClick={() => setScopeMode('batch')}
                  className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    effectiveScope === 'batch'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Latest Batch ({batchCandidateIds.length})
                </button>
                <button
                  type="button"
                  onClick={() => setScopeMode('all')}
                  className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    effectiveScope === 'all'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All Pipeline ({candidates.length})
                </button>
              </div>
            )}

            <select
              aria-label="Rank shortlist by"
              value={rankingMetric}
              onChange={(e) => setRankingMetric(e.target.value as ShortlistRankingMetric)}
              className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-700 font-medium cursor-pointer"
            >
              <option value="composite">Rank: Composite (60% Match + 40% ATS)</option>
              <option value="match">Rank: Role Match Score</option>
              <option value="ats">Rank: Resume ATS Score</option>
              <option value="technical">Rank: Technical Depth</option>
            </select>

            <select
              aria-label="Shortlist size"
              value={topNLimit}
              onChange={(e) => setTopNLimit(Number(e.target.value))}
              className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-700 font-medium cursor-pointer"
            >
              <option value={3}>Top 3</option>
              <option value={5}>Top 5</option>
              <option value={10}>Top 10</option>
              <option value={0}>All Ranked</option>
            </select>

            <label className="flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyAboveCutoff}
                onChange={(e) => setOnlyAboveCutoff(e.target.checked)}
              />
              <span className="tabular-nums whitespace-nowrap">&ge;{cutoffScore}% only</span>
            </label>
          </div>
        </div>

        {/* Batch Action Controls */}
        {rankedEntries.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 py-2.5 px-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs">
            <div className="text-slate-600 tabular-nums">
              {effectiveSelectedIds.length > 0
                ? `${effectiveSelectedIds.length} shortlisted candidate(s) selected`
                : `Top ${rankedEntries.length} ranked ready for action`}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canManageCandidates && (
                <button
                  type="button"
                  onClick={() => {
                    onAdvanceShortlisted(targetIdsForAdvance);
                    setActionFeedback(
                      `Advanced ${targetIdsForAdvance.length} shortlisted candidate(s) to Technical review.`
                    );
                  }}
                  className="px-3 py-1.5 bg-[#6743ee] hover:bg-[#5637d2] text-white font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span className="tabular-nums">
                    Advance Shortlist ({targetIdsForAdvance.length})
                  </span>
                </button>
              )}

              {onComparePair && rankedEntries.length >= 2 && (
                <button
                  type="button"
                  onClick={() =>
                    onComparePair(
                      rankedEntries[0].candidate.candidate_id,
                      rankedEntries[1].candidate.candidate_id
                    )
                  }
                  className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-medium rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Scale className="w-3.5 h-3.5 text-[#6743ee]" />
                  <span>Compare #1 vs #2</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleExportShortlistCsv}
                className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-medium rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-slate-600" />
                <span>Export Shortlist CSV</span>
              </button>

              {mode === 'intake' && onOpenFullPipeline && (
                <button
                  type="button"
                  onClick={onOpenFullPipeline}
                  className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-medium rounded-lg flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5 text-slate-600" />
                  <span>Open Pipeline</span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Ranked Shortlist Table */}
        {rankedEntries.length === 0 ? (
          <div className="py-10 px-4 text-center border border-slate-200 rounded-xl bg-slate-50/40 space-y-2">
            <FileText className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="text-xs font-medium text-slate-700">
              {sourcePool.length === 0
                ? 'Upload resumes above or run the sample demo pack to generate a ranked shortlist.'
                : `No candidates meet the current ${cutoffScore}% cutoff filter.`}
            </p>
            {onlyAboveCutoff && sourcePool.length > 0 && (
              <button
                type="button"
                onClick={() => setOnlyAboveCutoff(false)}
                className="text-xs font-semibold text-[#6743ee] hover:underline cursor-pointer"
              >
                Show all ranked candidates
              </button>
            )}
          </div>
        ) : (
          <div className="border border-slate-200 rounded-xl overflow-x-auto bg-white">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 pl-3.5 pr-2 w-8">
                    <input
                      type="checkbox"
                      aria-label="Select all shortlisted candidates"
                      checked={
                        rankedEntries.length > 0 &&
                        effectiveSelectedIds.length === rankedEntries.length
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedIds(rankedEntries.map((r) => r.candidate.candidate_id));
                        } else {
                          setSelectedIds([]);
                        }
                      }}
                    />
                  </th>
                  <th className="py-2.5 px-2 font-semibold w-14">Rank</th>
                  <th className="py-2.5 px-3 font-semibold">Candidate &amp; Source</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Composite</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Role Match</th>
                  <th className="py-2.5 px-3 font-semibold text-right">ATS</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Tech</th>
                  <th className="py-2.5 px-3 font-semibold">Evidence &amp; Gaps</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rankedEntries.map((entry, idx) => {
                  const cand = entry.candidate;
                  const rank = idx + 1;
                  const isChecked = effectiveSelectedIds.includes(cand.candidate_id);
                  const isTopPick = rank <= 3 && entry.meetsCutoff;
                  const verdictLabel =
                    entry.compositeScore >= 85
                      ? 'Strong Shortlist'
                      : entry.meetsCutoff
                        ? 'Shortlisted'
                        : 'Below Cutoff';

                  return (
                    <tr
                      key={cand.candidate_id}
                      onClick={() => onInspectCandidate(cand.candidate_id)}
                      className={`hover:bg-slate-50/80 cursor-pointer transition-colors ${
                        isChecked ? 'bg-indigo-50/30' : ''
                      }`}
                    >
                      <td
                        className="py-3 pl-3.5 pr-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select ${cand.name}`}
                          checked={isChecked}
                          onChange={() =>
                            setSelectedIds((prev) =>
                              prev.includes(cand.candidate_id)
                                ? prev.filter((id) => id !== cand.candidate_id)
                                : [...prev, cand.candidate_id]
                            )
                          }
                        />
                      </td>
                      <td className="py-3 px-2 font-mono font-bold tabular-nums text-slate-900">
                        #{rank}
                      </td>
                      <td className="py-3 px-3 min-w-[200px]">
                        <div className="font-semibold text-slate-900 flex items-center gap-2">
                          <span className="truncate">{cand.name}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[260px]">
                          {cand.detected_title || cand.role}
                          {cand.source_file_name ? ` · ${cand.source_file_name}` : ''}
                          {cand.experience_years ? ` · ${cand.experience_years}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-bold tabular-nums text-slate-900">
                        {entry.compositeScore}%
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-semibold tabular-nums ${
                          entry.meetsCutoff ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {Math.round(cand.overall_score)}%
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-slate-700">
                        {entry.atsScore}%
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-slate-700">
                        {Math.round(cand.dimension_scores?.technical || 0)}%
                      </td>
                      <td className="py-3 px-3 min-w-[220px] max-w-[300px]">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                          <span
                            className={
                              isTopPick
                                ? 'text-emerald-700'
                                : entry.meetsCutoff
                                  ? 'text-indigo-700'
                                  : 'text-amber-700'
                            }
                          >
                            {verdictLabel}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="text-slate-500 font-normal">
                            {cand.stage || 'Screening'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 truncate mt-0.5">
                          {(cand.strengths || []).slice(0, 2).join(' · ') ||
                            'Evaluated against rubric'}
                        </div>
                        {cand.missing_skills?.length > 0 && (
                          <div className="text-[11px] text-slate-400 truncate">
                            Gap: {cand.missing_skills.slice(0, 2).join(', ')}
                          </div>
                        )}
                      </td>
                      <td
                        className="py-3 px-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onInspectCandidate(cand.candidate_id)}
                            className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-200 rounded-md font-medium text-slate-700 cursor-pointer"
                          >
                            Inspect
                          </button>
                          {canScheduleInterviews && onOpenScheduler && (
                            <button
                              type="button"
                              onClick={() => onOpenScheduler(cand)}
                              className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-200 rounded-md font-medium text-slate-700 flex items-center gap-1 cursor-pointer"
                              title={`Schedule interview for ${cand.name}`}
                            >
                              <Calendar className="w-3 h-3 text-slate-500" />
                              <span>Schedule</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
