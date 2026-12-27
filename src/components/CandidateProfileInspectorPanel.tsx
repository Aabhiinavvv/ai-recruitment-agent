import React, { useEffect, useState } from 'react';
import {
  Activity,
  Briefcase,
  CheckCircle2,
  Code2,
  ExternalLink,
  GitBranch,
  Loader2,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Star,
  ThumbsDown,
  ThumbsUp,
  AlertTriangle,
} from 'lucide-react';
import type { Candidate, CandidateDigitalProfileReport, HiringBrief } from '../types';
import {
  extractProfileUrlsFromCandidate,
  inspectCandidateProfileApi,
} from '../services/profileInspectorApi';

interface CandidateProfileInspectorPanelProps {
  candidate: Candidate;
  brief: HiringBrief | null;
  canManageCandidates?: boolean;
  idToken?: string | null;
  companyId?: string | null;
  onSaveProfileReport: (
    candidateId: string,
    report: CandidateDigitalProfileReport,
    updatedUrls: { githubUrl?: string; linkedinUrl?: string }
  ) => void;
}

function getSafeExternalUrl(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function getVerdictStyles(verdict: CandidateDigitalProfileReport['verdict']): string {
  switch (verdict) {
    case 'Strong Builder':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'Solid Contributor':
      return 'bg-teal-50 text-teal-800 border-teal-200';
    case 'Developing Builder':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Low Public Signal':
      return 'bg-slate-100 text-slate-700 border-slate-200';
    default:
      return 'bg-rose-50 text-rose-800 border-rose-200';
  }
}

export const CandidateProfileInspectorPanel: React.FC<CandidateProfileInspectorPanelProps> = ({
  candidate,
  brief,
  canManageCandidates = true,
  idToken,
  companyId,
  onSaveProfileReport,
}) => {
  const detected = extractProfileUrlsFromCandidate(candidate);
  const [githubUrl, setGithubUrl] = useState<string>(detected.githubUrl);
  const [linkedinUrl, setLinkedinUrl] = useState<string>(detected.linkedinUrl);
  const [linkedinText, setLinkedinText] = useState<string>('');
  const [showLinkedinPaste, setShowLinkedinPaste] = useState<boolean>(false);
  const [isInspecting, setIsInspecting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const urls = extractProfileUrlsFromCandidate(candidate);
    setGithubUrl(urls.githubUrl);
    setLinkedinUrl(urls.linkedinUrl);
    setLinkedinText('');
    setErrorMsg(null);
  }, [candidate.candidate_id]);

  const report = candidate.digital_profile_report || null;

  const handleInspect = async () => {
    if (isInspecting) return;
    setIsInspecting(true);
    setErrorMsg(null);
    try {
      const nextReport = await inspectCandidateProfileApi({
        candidate,
        githubUrlOverride: githubUrl.trim() || undefined,
        linkedinUrlOverride: linkedinUrl.trim() || undefined,
        linkedinText: linkedinText.trim() || undefined,
        targetRole: brief?.job_title || candidate.detected_title || candidate.role,
        idToken,
        companyId,
      });
      onSaveProfileReport(candidate.candidate_id, nextReport, {
        githubUrl: nextReport.githubUrl || githubUrl.trim() || undefined,
        linkedinUrl: nextReport.linkedinUrl || linkedinUrl.trim() || undefined,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to inspect GitHub/LinkedIn profile.'
      );
    } finally {
      setIsInspecting(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <Code2 className="w-4 h-4 text-slate-800" />
            <h4 className="text-sm font-semibold text-slate-900">
              GitHub &amp; LinkedIn Profile Inspector Agent
            </h4>
            {report && (
              <span
                className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${getVerdictStyles(
                  report.verdict
                )}`}
              >
                {report.verdict} · {report.profileScore}/100
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500">
            Inspects live public GitHub repos &amp; push cadence, cross-checks resume skills against code, and evaluates optional pasted LinkedIn profile text.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleInspect()}
          disabled={isInspecting || !canManageCandidates}
          className="px-3.5 py-2 bg-[#0D7A5F] hover:bg-[#095E49] text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
        >
          {isInspecting ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Inspecting Profile...</span>
            </>
          ) : (
            <>
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{report ? 'Re-Inspect Profile' : 'Inspect GitHub / LinkedIn'}</span>
            </>
          )}
        </button>
      </div>

      {/* URL Inputs */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div>
          <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600 mb-1">
            <Code2 className="w-3.5 h-3.5" />
            <span>GitHub Profile URL</span>
          </label>
          <input
            type="url"
            value={githubUrl}
            onChange={(e) => setGithubUrl(e.target.value)}
            placeholder="https://github.com/username"
            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-900"
          />
        </div>
        <div>
          <label className="flex items-center justify-between text-[11px] font-medium text-slate-600 mb-1">
            <span className="flex items-center gap-1.5">
              <Briefcase className="w-3.5 h-3.5 text-[#0A66C2]" />
              <span>LinkedIn Profile URL</span>
            </span>
            <button
              type="button"
              onClick={() => setShowLinkedinPaste((v) => !v)}
              className="text-[#0D7A5F] hover:underline font-medium cursor-pointer"
            >
              {showLinkedinPaste ? 'Hide LinkedIn text' : '+ Paste LinkedIn text'}
            </button>
          </label>
          <input
            type="url"
            value={linkedinUrl}
            onChange={(e) => setLinkedinUrl(e.target.value)}
            placeholder="https://www.linkedin.com/in/handle"
            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-900"
          />
        </div>
      </div>

      {showLinkedinPaste && (
        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-slate-600">
            Optional LinkedIn About / Experience Text (LinkedIn blocks automated scraping)
          </label>
          <textarea
            rows={3}
            value={linkedinText}
            onChange={(e) => setLinkedinText(e.target.value)}
            placeholder="Paste the candidate's LinkedIn headline, About, or recent experience bullets so the agent can include them in its verdict, pros, and cons..."
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-900"
          />
        </div>
      )}

      {errorMsg && (
        <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {!report && !isInspecting && (
        <div className="p-4 bg-slate-50 border border-dashed border-slate-300 rounded-lg text-xs text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span>
            No profile inspection run yet for <strong>{candidate.name}</strong>. Click{' '}
            <strong>Inspect GitHub / LinkedIn</strong> to judge what they build, activity regularity, pros &amp; cons, and resume skill proof.
          </span>
        </div>
      )}

      {report && (
        <div className="space-y-4 pt-2 border-t border-slate-100 text-xs">
          {/* Summary + Regularity */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <div className="lg:col-span-2 p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">Agent Profile Summary</span>
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  Score: {report.profileScore}/100 · {report.dataSourceStatus.analysisEngine}
                </span>
              </div>
              <p className="text-slate-700 leading-relaxed">{report.summary}</p>
            </div>
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                <Activity className="w-3.5 h-3.5 text-[#0D7A5F]" />
                <span>Regularity / Consistency</span>
              </div>
              <div
                className={`text-xs font-bold ${
                  report.consistencySignals.isRegular ? 'text-[#0D7A5F]' : 'text-amber-700'
                }`}
              >
                {report.consistencySignals.cadence}
              </div>
              <p className="text-[11px] text-slate-600 leading-snug">{report.regularityVerdict}</p>
            </div>
          </div>

          {/* Objective GitHub Metrics Strip */}
          {report.dataSourceStatus.githubStatus === 'live_fetched' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {[
                { label: 'Public Repos', value: report.consistencySignals.publicRepos },
                {
                  label: 'Original Build %',
                  value: `${report.consistencySignals.originalBuildRatioPercent}%`,
                },
                { label: 'Recent Stars', value: report.consistencySignals.totalStars },
                { label: '90d Push/PRs', value: report.consistencySignals.pushEventsRecent },
                { label: 'Active Days', value: report.consistencySignals.activeDaysRecent },
                { label: 'Account Age', value: `${report.consistencySignals.accountAgeYears}y` },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="px-3 py-2 bg-white border border-slate-200 rounded-lg"
                >
                  <div className="text-[10px] text-slate-500">{stat.label}</div>
                  <div className="text-sm font-bold text-slate-900 font-mono tabular-nums">
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* What They Built + Repos */}
          <div className="space-y-2">
            <h5 className="font-semibold text-slate-900 flex items-center gap-1.5">
              <GitBranch className="w-3.5 h-3.5 text-[#0D7A5F]" />
              <span>What They Build</span>
            </h5>
            <ul className="list-disc pl-5 space-y-1 text-slate-700">
              {report.whatTheyBuilt.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
            {report.recentRepos.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
                {report.recentRepos.slice(0, 6).map((repo) => {
                  const safeUrl = getSafeExternalUrl(repo.url);
                  return (
                    <div
                      key={repo.name}
                      className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-col justify-between gap-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        {safeUrl ? (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-slate-900 hover:text-[#0D7A5F] inline-flex items-center gap-1 truncate"
                          >
                            <span className="truncate">{repo.name}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ) : (
                          <span className="font-semibold text-slate-900 truncate">{repo.name}</span>
                        )}
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600 shrink-0">
                          {repo.isFork ? 'Fork' : 'Original'}
                        </span>
                      </div>
                      {repo.description && (
                        <p className="text-[11px] text-slate-600 line-clamp-2">
                          {repo.description}
                        </p>
                      )}
                      <div className="flex items-center gap-3 text-[10px] text-slate-500 font-mono tabular-nums">
                        {repo.language && <span>{repo.language}</span>}
                        <span className="inline-flex items-center gap-0.5">
                          <Star className="w-3 h-3 text-amber-500" />
                          {repo.stars}
                        </span>
                        {repo.updatedAt && <span>Updated {repo.updatedAt.slice(0, 10)}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Pros & Cons */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-3.5 bg-emerald-50/60 border border-emerald-200 rounded-lg space-y-1.5">
              <div className="font-semibold text-emerald-900 flex items-center gap-1.5">
                <ThumbsUp className="w-3.5 h-3.5 text-emerald-700" />
                <span>Pros / Positive Signals</span>
              </div>
              <ul className="space-y-1 text-emerald-950/90">
                {report.pros.map((p, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="p-3.5 bg-rose-50/60 border border-rose-200 rounded-lg space-y-1.5">
              <div className="font-semibold text-rose-900 flex items-center gap-1.5">
                <ThumbsDown className="w-3.5 h-3.5 text-rose-700" />
                <span>Cons / Gaps to Probe</span>
              </div>
              <ul className="space-y-1 text-rose-950/90">
                {report.cons.map((c, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Resume vs. GitHub Skill Verification */}
          {(report.claimVerification.verifiedSkills.length > 0 ||
            report.claimVerification.bonusRepoSkills.length > 0 ||
            report.claimVerification.unverifiedResumeSkills.length > 0) && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#0D7A5F]" />
                <span>Resume Claim Verification (Cross-Checked vs Public Code)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
                <div>
                  <div className="text-emerald-800 font-semibold mb-1">Verified in Repos</div>
                  <div className="text-slate-700">
                    {report.claimVerification.verifiedSkills.length > 0
                      ? report.claimVerification.verifiedSkills.join(', ')
                      : 'None matched yet'}
                  </div>
                </div>
                <div>
                  <div className="text-indigo-800 font-semibold mb-1">Bonus Skills on GitHub</div>
                  <div className="text-slate-700">
                    {report.claimVerification.bonusRepoSkills.length > 0
                      ? report.claimVerification.bonusRepoSkills.join(', ')
                      : 'None extra detected'}
                  </div>
                </div>
                <div>
                  <div className="text-amber-800 font-semibold mb-1">Not Seen in Public Repos</div>
                  <div className="text-slate-700">
                    {report.claimVerification.unverifiedResumeSkills.length > 0
                      ? report.claimVerification.unverifiedResumeSkills.join(', ')
                      : 'All claimed skills verified'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Suggested Interview Questions */}
          {report.suggestedInterviewQuestions.length > 0 && (
            <div className="p-3.5 bg-white border border-slate-200 rounded-lg space-y-1.5">
              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-[#0D7A5F]" />
                <span>Suggested Interview Questions Grounded in Profile</span>
              </div>
              <ol className="list-decimal pl-5 space-y-1 text-slate-700">
                {report.suggestedInterviewQuestions.map((q, idx) => (
                  <li key={idx}>{q}</li>
                ))}
              </ol>
            </div>
          )}

          {/* Source & Timestamp Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1">
            <span>
              GitHub: {report.dataSourceStatus.githubNote} · LinkedIn:{' '}
              {report.dataSourceStatus.linkedinNote}
            </span>
            <span className="font-mono tabular-nums">
              Inspected {new Date(report.inspectedAt).toLocaleString()}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
