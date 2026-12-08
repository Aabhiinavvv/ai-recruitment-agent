import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Briefcase,
  CheckCircle2,
  Clock,
  FileText,
  Lock,
  MapPin,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  fetchPublicJobPosting,
  PublicJobPosting,
  submitPublicJobApplication,
} from '../services/publicJobApplyService';
import { extractTextFromResumeFile } from '../services/resumeFileReader';
import { extractNameFromFileName, parseResumeText } from '../services/resumeParser';

interface PublicJobApplyPageProps {
  companyId: string;
  jobSlug: string;
  previewMode?: boolean;
  onExitPreview?: () => void;
  onApplicationSubmitted?: (info: { applicationId: string; applicantName: string }) => void;
}

export const PublicJobApplyPage: React.FC<PublicJobApplyPageProps> = ({
  companyId,
  jobSlug,
  previewMode = false,
  onExitPreview,
  onApplicationSubmitted,
}) => {
  const [job, setJob] = useState<PublicJobPosting | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Applicant Form State
  const [applicantName, setApplicantName] = useState<string>('');
  const [applicantEmail, setApplicantEmail] = useState<string>('');
  const [applicantPhone, setApplicantPhone] = useState<string>('');
  const [linkedinUrl, setLinkedinUrl] = useState<string>('');
  const [githubUrl, setGithubUrl] = useState<string>('');
  const [portfolioUrl, setPortfolioUrl] = useState<string>('');
  const [workHighlights, setWorkHighlights] = useState<string>('');
  const [resumeText, setResumeText] = useState<string>('');
  const [sourceFileName, setSourceFileName] = useState<string>('');

  const [isReadingFile, setIsReadingFile] = useState<boolean>(false);
  const [fileNotice, setFileNotice] = useState<string | null>(null);
  const [consentAutomatedEvaluation, setConsentAutomatedEvaluation] = useState<boolean>(false);
  const [consentTalentPoolRetention, setConsentTalentPoolRetention] = useState<boolean>(true);

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    applicationId: string;
    submittedAt: string;
    applicantName: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    fetchPublicJobPosting(companyId, jobSlug)
      .then((fetched) => {
        if (cancelled) return;
        setJob(fetched);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(
          err instanceof Error ? err.message : 'Could not load this job posting right now.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [companyId, jobSlug]);

  const requiredSkills = useMemo(() => {
    if (!job?.requirements) return [];
    return job.requirements
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }, [job?.requirements]);

  const liveParsed = useMemo(() => {
    if (resumeText.trim().length < 20) return null;
    return parseResumeText(resumeText, requiredSkills, sourceFileName || undefined);
  }, [resumeText, requiredSkills, sourceFileName]);

  const handleResumeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsReadingFile(true);
    setFileNotice(null);
    setSubmitError(null);
    try {
      const extracted = await extractTextFromResumeFile(file);
      if (extracted.usedFallback || !extracted.text.trim()) {
        setSourceFileName(file.name);
        if (!applicantName.trim()) {
          setApplicantName(extractNameFromFileName(file.name));
        }
        setSubmitError(
          extracted.errorReason ||
            `Could not extract text automatically from "${file.name}". Please paste your resume text below.`
        );
        return;
      }

      setSourceFileName(file.name);
      setResumeText(extracted.text);

      const parsed = parseResumeText(extracted.text, requiredSkills, file.name);
      if (parsed.candidateName && !applicantName.trim()) {
        setApplicantName(parsed.candidateName);
      }
      if (parsed.candidateEmail && !applicantEmail.trim()) {
        setApplicantEmail(parsed.candidateEmail);
      }
      if (parsed.candidatePhone && !applicantPhone.trim()) {
        setApplicantPhone(parsed.candidatePhone);
      }
      if (parsed.linkedinUrl && !linkedinUrl.trim()) {
        setLinkedinUrl(parsed.linkedinUrl);
      }
      if (parsed.githubUrl && !githubUrl.trim()) {
        setGithubUrl(parsed.githubUrl);
      }
      if (parsed.portfolioUrl && !portfolioUrl.trim()) {
        setPortfolioUrl(parsed.portfolioUrl);
      }
      if (parsed.workHighlights && !workHighlights.trim()) {
        setWorkHighlights(parsed.workHighlights);
      }

      setFileNotice(`Loaded "${file.name}" (${extracted.fileType}) and extracted contact details.`);
    } finally {
      setIsReadingFile(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!job || !job.isActive) return;

    setSubmitError(null);
    setIsSubmitting(true);
    try {
      const result = await submitPublicJobApplication({
        job,
        applicantName,
        applicantEmail,
        applicantPhone,
        linkedinUrl,
        githubUrl,
        portfolioUrl,
        workHighlights,
        resumeText,
        sourceFileName,
        consentAutomatedEvaluation,
        consentTalentPoolRetention,
      });

      setReceipt({
        applicationId: result.applicationId,
        submittedAt: result.submittedAt,
        applicantName: applicantName.trim(),
      });
      if (onApplicationSubmitted) {
        onApplicationSubmitted({
          applicationId: result.applicationId,
          applicantName: applicantName.trim(),
        });
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Submission failed. Please verify your details and try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetFormForAnother = () => {
    setApplicantName('');
    setApplicantEmail('');
    setApplicantPhone('');
    setLinkedinUrl('');
    setGithubUrl('');
    setPortfolioUrl('');
    setWorkHighlights('');
    setResumeText('');
    setSourceFileName('');
    setFileNotice(null);
    setSubmitError(null);
    setConsentAutomatedEvaluation(false);
    setReceipt(null);
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      {previewMode && onExitPreview && (
        <div className="bg-slate-900 text-white px-4 py-2.5 text-xs">
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <span className="font-medium">
              Recruiter Preview · External applicants view this page when opening your public apply link.
            </span>
            <button
              type="button"
              onClick={onExitPreview}
              className="px-3 py-1 bg-white text-slate-900 hover:bg-slate-100 rounded-md font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Return to Workspace</span>
            </button>
          </div>
        </div>
      )}

      <header className="bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between gap-6">
          <div className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            {job?.companyName || 'Careers Portal'}
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              Encrypted Direct Application
            </span>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-8">
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4">
            <div className="h-6 w-1/3 bg-slate-200 rounded animate-pulse" />
            <div className="h-4 w-1/2 bg-slate-100 rounded animate-pulse" />
            <div className="h-48 w-full bg-slate-100 rounded-lg animate-pulse mt-4" />
          </div>
        ) : loadError ? (
          <div className="bg-white border border-rose-200 rounded-xl p-8 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-rose-600 mx-auto" />
            <h1 className="text-lg font-semibold text-slate-900">Unable to load job posting</h1>
            <p className="text-xs text-slate-600 max-w-md mx-auto">{loadError}</p>
          </div>
        ) : !job ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
            <Briefcase className="w-8 h-8 text-slate-400 mx-auto" />
            <h1 className="text-lg font-semibold text-slate-900">Position Not Found</h1>
            <p className="text-xs text-slate-600 max-w-md mx-auto">
              This public job link does not exist or may have been removed by the hiring team.
            </p>
            {previewMode && onExitPreview && (
              <button
                type="button"
                onClick={onExitPreview}
                className="mt-2 px-4 py-2 bg-[#6743ee] text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Back to Workspace
              </button>
            )}
          </div>
        ) : receipt ? (
          <section className="bg-white border border-slate-200 rounded-xl p-8 max-w-2xl mx-auto space-y-5">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-7 h-7 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h1 className="text-xl font-bold text-slate-900">Application Received</h1>
                <p className="text-xs text-slate-600">
                  Thank you, <span className="font-semibold text-slate-900">{receipt.applicantName}</span>. Your application for{' '}
                  <span className="font-semibold text-slate-900">{job.jobTitle}</span> at{' '}
                  <span className="font-semibold text-slate-900">{job.companyName}</span> has been securely submitted to the hiring team.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs">
              <div>
                <div className="text-slate-500">Reference ID</div>
                <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                  {receipt.applicationId}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Submitted</div>
                <div className="font-medium text-slate-900 mt-0.5 tabular-nums">
                  {new Date(receipt.submittedAt).toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Data Retention</div>
                <div className="font-medium text-slate-900 mt-0.5 tabular-nums">
                  {consentTalentPoolRetention
                    ? `${job.retentionDays}-day window`
                    : 'Active role review only'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={handleResetFormForAnother}
                className="px-4 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-medium rounded-lg cursor-pointer"
              >
                Submit Another Application
              </button>
              {previewMode && onExitPreview && (
                <button
                  type="button"
                  onClick={onExitPreview}
                  className="px-4 py-2 bg-[#6743ee] hover:bg-[#5637d2] text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Return &amp; View Applicant in Pipeline
                </button>
              )}
            </div>
          </section>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left 5 columns: Job Overview & Full Description */}
            <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="space-y-2 pb-4 border-b border-slate-200">
                <div className="text-xs font-medium text-[#6743ee]">{job.companyName}</div>
                <h1 className="text-2xl font-bold text-slate-900 tracking-tight text-balance">
                  {job.jobTitle}
                </h1>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 pt-1">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    {job.location || 'Remote / Hybrid'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{job.salaryBudget || 'Competitive compensation'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {job.headcount} open role{job.headcount === 1 ? '' : 's'}
                  </span>
                </div>
                {job.timeline && (
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 pt-0.5">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <span>Target hiring timeline: {job.timeline}</span>
                  </div>
                )}
              </div>

              {!job.isActive && (
                <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-start gap-2">
                  <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">Applications Paused</div>
                    <p className="mt-0.5">
                      {job.companyName} is not accepting new applications for this role right now.
                    </p>
                  </div>
                </div>
              )}

              {requiredSkills.length > 0 && (
                <div className="space-y-2">
                  <h2 className="text-xs font-semibold text-slate-800">Core Qualifications</h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {requiredSkills.join(' · ')}
                  </p>
                </div>
              )}

              <div className="space-y-2">
                <h2 className="text-xs font-semibold text-slate-800">About the Role</h2>
                <div className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap max-h-[460px] overflow-y-auto pr-1">
                  {job.jd ||
                    `${job.companyName} is hiring for ${job.jobTitle} (${job.location}). Apply with your resume to be reviewed directly by our hiring team.`}
                </div>
              </div>
            </aside>

            {/* Right 7 columns: Application Form */}
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="pb-4 border-b border-slate-200">
                <h2 className="text-base font-semibold text-slate-900">Apply for this Position</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Upload your resume (.pdf, .docx, .txt, .md) or paste your experience below. No account sign-in required.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {/* Resume File Upload */}
                <div className="p-4 bg-slate-50 border border-dashed border-slate-300 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-[#6743ee] shrink-0" />
                      <span className="truncate">
                        {sourceFileName ? `Attached: ${sourceFileName}` : 'Upload Resume File'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      Automatically populates contact info and skills from PDF, DOCX, TXT, or MD.
                    </p>
                  </div>
                  <label className="px-4 py-2 bg-[#6743ee] hover:bg-[#5637d2] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isReadingFile ? 'Reading...' : sourceFileName ? 'Replace File' : 'Choose File'}</span>
                    <input
                      type="file"
                      accept=".pdf,.txt,.md,.docx,.doc,.rtf"
                      disabled={!job.isActive || isReadingFile}
                      onChange={handleResumeUpload}
                      className="sr-only"
                    />
                  </label>
                </div>

                {fileNotice && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{fileNotice}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      disabled={!job.isActive}
                      value={applicantName}
                      onChange={(e) => setApplicantName(e.target.value)}
                      placeholder="Jordan Lee"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-[#6743ee]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      disabled={!job.isActive}
                      value={applicantEmail}
                      onChange={(e) => setApplicantEmail(e.target.value)}
                      placeholder="jordan.lee@example.com"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-[#6743ee]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Phone Number
                    </label>
                    <input
                      type="text"
                      disabled={!job.isActive}
                      value={applicantPhone}
                      onChange={(e) => setApplicantPhone(e.target.value)}
                      placeholder="+1-555-010-2030"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-[#6743ee]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      LinkedIn Profile
                    </label>
                    <input
                      type="text"
                      disabled={!job.isActive}
                      value={linkedinUrl}
                      onChange={(e) => setLinkedinUrl(e.target.value)}
                      placeholder="https://linkedin.com/in/..."
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-[#6743ee]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      GitHub URL
                    </label>
                    <input
                      type="text"
                      disabled={!job.isActive}
                      value={githubUrl}
                      onChange={(e) => setGithubUrl(e.target.value)}
                      placeholder="https://github.com/..."
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-[#6743ee]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Portfolio / Website
                    </label>
                    <input
                      type="text"
                      disabled={!job.isActive}
                      value={portfolioUrl}
                      onChange={(e) => setPortfolioUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-[#6743ee]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Notable Project or Impact Note
                  </label>
                  <input
                    type="text"
                    disabled={!job.isActive}
                    value={workHighlights}
                    onChange={(e) => setWorkHighlights(e.target.value)}
                    placeholder="Briefly highlight a shipped project or key impact..."
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-[#6743ee]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-slate-700">
                      Resume Text *
                    </label>
                    {liveParsed && requiredSkills.length > 0 && (
                      <span className="text-xs text-[#6743ee] font-medium tabular-nums">
                        {liveParsed.matchedSkills.length}/{requiredSkills.length} role skills detected
                      </span>
                    )}
                  </div>
                  <textarea
                    required
                    rows={7}
                    disabled={!job.isActive}
                    value={resumeText}
                    onChange={(e) => setResumeText(e.target.value)}
                    placeholder="Upload a resume file above or paste your full resume text here..."
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:border-[#6743ee]"
                  />
                </div>

                <div className="space-y-2.5 pt-2 border-t border-slate-200 text-xs text-slate-600">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!job.isActive}
                      checked={consentAutomatedEvaluation}
                      onChange={(e) => setConsentAutomatedEvaluation(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      I consent to automated resume evaluation and review by{' '}
                      <strong className="text-slate-800">{job.companyName}</strong> for the{' '}
                      <strong className="text-slate-800">{job.jobTitle}</strong> role. *
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!job.isActive}
                      checked={consentTalentPoolRetention}
                      onChange={(e) => setConsentTalentPoolRetention(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span className="tabular-nums">
                      Retain my application for future matching openings (auto-expires after{' '}
                      {job.retentionDays} days; you may request deletion at any time).
                    </span>
                  </label>
                </div>

                {submitError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{submitError}</span>
                  </div>
                )}

                <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-slate-500">
                    Your details are only visible to {job.companyName}&apos;s hiring team.
                  </span>
                  <button
                    type="submit"
                    disabled={
                      !job.isActive ||
                      isSubmitting ||
                      !applicantName.trim() ||
                      !applicantEmail.trim() ||
                      resumeText.trim().length < 20 ||
                      !consentAutomatedEvaluation
                    }
                    className="px-5 py-2.5 bg-[#6743ee] hover:bg-[#5637d2] text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isSubmitting ? 'Submitting Application...' : 'Submit Application'}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}
      </main>
    </div>
  );
};
