import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { HiringBrief } from '../types';
import {
  buildPublicApplyUrl,
  LOCAL_PREVIEW_COMPANY_ID,
  PublicJobApplication,
  PublicJobPosting,
} from '../services/publicJobApplyService';

interface PublicApplyLinkPanelProps {
  brief: HiringBrief | null;
  companyId: string | null;
  canManageLinks: boolean;
  publishedJobs: PublicJobPosting[];
  inboundApplications: PublicJobApplication[];
  isPublishing: boolean;
  isSyncingApplications: boolean;
  syncError: string | null;
  onPublishJobLink: (existingSlug?: string) => Promise<PublicJobPosting | null>;
  onToggleJobActive: (jobSlug: string, nextActive: boolean) => Promise<void>;
  onDeleteJobLink: (jobSlug: string) => Promise<void>;
  onSyncApplications: () => Promise<number>;
  onPreviewJobLink: (companyId: string, jobSlug: string) => void;
  onInspectCandidate?: (candidateId: string) => void;
}

export const PublicApplyLinkPanel: React.FC<PublicApplyLinkPanelProps> = ({
  brief,
  companyId,
  canManageLinks,
  publishedJobs,
  inboundApplications,
  isPublishing,
  isSyncingApplications,
  syncError,
  onPublishJobLink,
  onToggleJobActive,
  onDeleteJobLink,
  onSyncApplications,
  onPreviewJobLink,
  onInspectCandidate,
}) => {
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const effectiveCompanyId = companyId || LOCAL_PREVIEW_COMPANY_ID;
  const activeBriefSlugJob = publishedJobs.find(
    (j) =>
      brief &&
      j.jobTitle.trim().toLowerCase() === brief.job_title.trim().toLowerCase()
  ) || publishedJobs[0];

  const handleCopyUrl = async (job: PublicJobPosting) => {
    const url = buildPublicApplyUrl(job.companyId, job.jobSlug);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedSlug(job.jobSlug);
      setStatusNotice(`Copied public apply link for "${job.jobTitle}".`);
      setTimeout(() => {
        setCopiedSlug((curr) => (curr === job.jobSlug ? null : curr));
      }, 2200);
    } catch {
      setStatusNotice(`Share this link: ${url}`);
    }
  };

  const handlePublishOrRefresh = async (existingSlug?: string) => {
    setStatusNotice(null);
    const created = await onPublishJobLink(existingSlug);
    if (created) {
      setStatusNotice(
        existingSlug
          ? `Updated live public posting for "${created.jobTitle}".`
          : `Published public apply link for "${created.jobTitle}".`
      );
    }
  };

  const handleManualSync = async () => {
    setStatusNotice(null);
    const count = await onSyncApplications();
    setStatusNotice(
      count > 0
        ? `Imported and screened ${count} new public application${count === 1 ? '' : 's'} into your pipeline.`
        : 'Checked public inbox — all submitted applications are already up to date.'
    );
  };

  const getAppCountForSlug = (slug: string) =>
    inboundApplications.filter((a) => a.jobSlug === slug).length;

  return (
    <section
      id="public-job-apply-link-section"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#6743ee]" />
            <h3 className="text-base font-semibold text-slate-900">Public Job Apply Link</h3>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Share a public URL so external candidates can read the job description, upload their resume, consent, and enter your screened pipeline automatically.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => void handleManualSync()}
            disabled={isSyncingApplications}
            className="px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingApplications ? 'animate-spin' : ''}`} />
            <span>{isSyncingApplications ? 'Checking...' : 'Check New Applications'}</span>
          </button>

          {canManageLinks && (
            <button
              type="button"
              disabled={!brief || isPublishing}
              onClick={() => void handlePublishOrRefresh()}
              className="px-4 py-2 bg-[#6743ee] hover:bg-[#5637d2] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>
                {isPublishing
                  ? 'Publishing...'
                  : activeBriefSlugJob
                  ? 'Create Another Apply Link'
                  : 'Create Public Apply Link'}
              </span>
            </button>
          )}
        </div>
      </div>

      {!companyId && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
          Session preview mode active: links created before signing in work in this browser session. Sign in to a Company Workspace to save persistent public links in Firestore.
        </div>
      )}

      {syncError && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{syncError}</span>
        </div>
      )}

      {statusNotice && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{statusNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-emerald-800 font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {publishedJobs.length === 0 ? (
        <div className="p-6 bg-slate-50 border border-slate-200 rounded-xl text-center space-y-2.5">
          <p className="text-xs font-medium text-slate-700">
            No public job apply link has been published yet for{' '}
            <span className="font-semibold text-slate-900">
              {brief?.job_title || 'this role'}
            </span>
            .
          </p>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            Only the role title, location, compensation range, skills, and job description are visible publicly. Applicant submissions stay strictly isolated for Recruiter &amp; Admin review.
          </p>
          {canManageLinks && brief && (
            <button
              type="button"
              disabled={isPublishing}
              onClick={() => void handlePublishOrRefresh()}
              className="mt-1 px-4 py-2 bg-[#6743ee] hover:bg-[#5637d2] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Publish Public Apply Link</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {publishedJobs.map((job) => {
            const shareUrl = buildPublicApplyUrl(job.companyId || effectiveCompanyId, job.jobSlug);
            const appCount = getAppCountForSlug(job.jobSlug);
            const isCopied = copiedSlug === job.jobSlug;

            return (
              <div
                key={job.jobSlug}
                className="p-4 border border-slate-200 rounded-xl space-y-3 bg-slate-50/40"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-sm font-semibold text-slate-900">
                        {job.jobTitle}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-medium ${
                          job.isActive ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {job.isActive ? 'Accepting Applications' : 'Paused'}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-xs text-slate-600 tabular-nums">
                        {appCount} applicant{appCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      {job.location} · {job.salaryBudget} · {job.retentionDays}-day data retention
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <button
                      type="button"
                      onClick={() => onPreviewJobLink(job.companyId, job.jobSlug)}
                      className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-medium rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-[#6743ee]" />
                      <span>Preview Page</span>
                    </button>

                    {canManageLinks && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handlePublishOrRefresh(job.jobSlug)}
                          disabled={!brief || isPublishing}
                          className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                          title="Sync your latest edits in the Hiring Brief & JD into this public link"
                        >
                          Sync JD Edits
                        </button>

                        <button
                          type="button"
                          onClick={() => void onToggleJobActive(job.jobSlug, !job.isActive)}
                          className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-medium rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {job.isActive ? (
                            <>
                              <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
                              <span>Pause</span>
                            </>
                          ) : (
                            <>
                              <PlayCircle className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Reopen</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => void onDeleteJobLink(job.jobSlug)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                          title="Delete public apply link"
                          aria-label={`Delete apply link for ${job.jobTitle}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Copyable URL row */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={shareUrl}
                    aria-label={`Public apply link for ${job.jobTitle}`}
                    onFocus={(e) => e.currentTarget.select()}
                    className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-mono text-slate-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl(job)}
                    className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {inboundApplications.length > 0 && (
        <div className="pt-2 space-y-2">
          <h4 className="text-xs font-semibold text-slate-800">
            Recent Public Applications ({inboundApplications.length})
          </h4>
          <div className="border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2 px-3 font-semibold">Applicant</th>
                  <th className="py-2 px-3 font-semibold">Role</th>
                  <th className="py-2 px-3 font-semibold">Submitted</th>
                  <th className="py-2 px-3 font-semibold">Pipeline Status</th>
                  <th className="py-2 px-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {inboundApplications.slice(0, 10).map((app) => (
                  <tr key={app.applicationId} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900">{app.applicantName}</div>
                      <div className="text-slate-500">{app.applicantEmail}</div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{app.jobTitle}</td>
                    <td className="py-2.5 px-3 text-slate-500 tabular-nums">
                      {app.submittedAt ? new Date(app.submittedAt).toLocaleDateString() : 'Just now'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">
                      {app.status === 'imported' ? 'Screened in Pipeline' : 'Pending Import'}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {app.importedCandidateId && onInspectCandidate ? (
                        <button
                          type="button"
                          onClick={() => onInspectCandidate(app.importedCandidateId!)}
                          className="text-xs font-semibold text-[#6743ee] hover:underline cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Inspect Candidate
                        </button>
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
    </section>
  );
};
