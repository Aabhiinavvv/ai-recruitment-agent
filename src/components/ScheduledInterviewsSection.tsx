import React, { useState, useEffect } from 'react';
import { ScheduledInterview, Candidate } from '../types';
import { useAuth } from '../contexts/AuthContext';
import {
  createGoogleMeetSpace,
  deleteGoogleCalendarEvent,
  fetchPrimaryCalendarAvailability,
  GoogleCalendarEventSummary,
  GoogleMeetSpaceInfo,
  GoogleWorkspaceAuthError,
  MeetAccessType,
  toSafeHttpUrl,
  updateGoogleCalendarEvent,
} from '../services/googleCalendarMeetService';
import {
  Calendar,
  Clock,
  Users,
  Video,
  Download,
  Plus,
  CalendarCheck,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  Sparkles,
  ExternalLink,
  RefreshCw,
  Trash2,
  Edit3,
  ShieldCheck,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import {
  downloadICSFile,
  generateGoogleCalendarUrl,
  formatTime12h,
  formatTimezoneDual,
  getFormatDisplayLabel,
} from '../services/interviewSchedulerService';

interface ScheduledInterviewsSectionProps {
  scheduledInterviews: ScheduledInterview[];
  onOpenScheduler: (candidate?: Candidate) => void;
  candidates: Candidate[];
  selectedCandidateId?: string | null;
  onLaunchOnlineInterview?: (interview: ScheduledInterview) => void;
  onUpdateScheduledInterview?: (updated: ScheduledInterview) => void;
  onCancelScheduledInterview?: (interviewId: string) => void;
}

export const ScheduledInterviewsSection: React.FC<ScheduledInterviewsSectionProps> = ({
  scheduledInterviews,
  onOpenScheduler,
  candidates,
  selectedCandidateId,
  onLaunchOnlineInterview,
  onUpdateScheduledInterview,
  onCancelScheduledInterview,
}) => {
  const {
    user,
    workspaceAccessToken,
    connectWorkspace,
    clearWorkspaceAccessToken,
    isSigningIn,
  } = useAuth();

  const [isExpanded, setIsExpanded] = useState<boolean>(true);
  const [copiedLinkIndex, setCopiedLinkIndex] = useState<string | null>(null);
  const [pickerCandidateId, setPickerCandidateId] = useState<string>(
    selectedCandidateId || candidates[0]?.candidate_id || ''
  );

  // Live Google Calendar & Google Meet management state
  const [upcomingCalendarEvents, setUpcomingCalendarEvents] = useState<GoogleCalendarEventSummary[]>([]);
  const [isSyncingCalendar, setIsSyncingCalendar] = useState<boolean>(false);
  const [calendarSyncedAt, setCalendarSyncedAt] = useState<string | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  // Instant Meet space creation with mandatory confirmation
  const [confirmInstantMeet, setConfirmInstantMeet] = useState<boolean>(false);
  const [instantMeetAccessType, setInstantMeetAccessType] = useState<MeetAccessType>('TRUSTED');
  const [isCreatingMeet, setIsCreatingMeet] = useState<boolean>(false);
  const [createdMeetRoom, setCreatedMeetRoom] = useState<GoogleMeetSpaceInfo | null>(null);

  // Cancel / Delete confirmation state
  const [confirmDeleteInterview, setConfirmDeleteInterview] = useState<ScheduledInterview | null>(null);
  const [isDeletingEvent, setIsDeletingEvent] = useState<boolean>(false);

  // Reschedule confirmation state
  const [rescheduleTarget, setRescheduleTarget] = useState<ScheduledInterview | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState<string>('');
  const [rescheduleStartTime, setRescheduleStartTime] = useState<string>('');
  const [confirmRescheduleStep, setConfirmRescheduleStep] = useState<boolean>(false);
  const [isUpdatingEvent, setIsUpdatingEvent] = useState<boolean>(false);

  useEffect(() => {
    if (selectedCandidateId && candidates.some((c) => c.candidate_id === selectedCandidateId)) {
      setPickerCandidateId(selectedCandidateId);
    } else if (!candidates.some((c) => c.candidate_id === pickerCandidateId) && candidates[0]) {
      setPickerCandidateId(candidates[0].candidate_id);
    }
  }, [selectedCandidateId, candidates]);

  const chosenCandidate =
    candidates.find((c) => c.candidate_id === pickerCandidateId) || candidates[0];

  const handleCopyLink = (link: string, id: string) => {
    navigator.clipboard.writeText(link);
    setCopiedLinkIndex(id);
    setTimeout(() => setCopiedLinkIndex(null), 2000);
  };

  const handleSyncCalendar = async (tokenOverride?: string) => {
    const token = tokenOverride || workspaceAccessToken;
    if (!token) return;
    setIsSyncingCalendar(true);
    setWorkspaceError(null);
    try {
      const avail = await fetchPrimaryCalendarAvailability({
        accessToken: token,
        daysAhead: 14,
        maxResults: 12,
      });
      setUpcomingCalendarEvents(avail.upcomingEvents);
      setCalendarSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    } catch (err: unknown) {
      if (err instanceof GoogleWorkspaceAuthError) {
        clearWorkspaceAccessToken();
      }
      setWorkspaceError(
        err instanceof Error ? err.message : 'Unable to load Google Calendar events.'
      );
    } finally {
      setIsSyncingCalendar(false);
    }
  };

  useEffect(() => {
    if (workspaceAccessToken) {
      void handleSyncCalendar(workspaceAccessToken);
    }
  }, [workspaceAccessToken]);

  const handleConnectGoogle = async () => {
    setWorkspaceError(null);
    try {
      const token = await connectWorkspace(true);
      if (token) {
        await handleSyncCalendar(token);
      }
    } catch (err: unknown) {
      setWorkspaceError(
        err instanceof Error ? err.message : 'Could not authorize Google Calendar & Meet.'
      );
    }
  };

  const handleConfirmCreateInstantMeet = async () => {
    setWorkspaceError(null);
    setIsCreatingMeet(true);
    try {
      const token = workspaceAccessToken || (await connectWorkspace(false));
      if (!token) {
        setConfirmInstantMeet(false);
        return;
      }
      const space = await createGoogleMeetSpace({
        accessToken: token,
        accessType: instantMeetAccessType,
      });
      setCreatedMeetRoom(space);
      setConfirmInstantMeet(false);
    } catch (err: unknown) {
      if (err instanceof GoogleWorkspaceAuthError) {
        clearWorkspaceAccessToken();
      }
      setWorkspaceError(
        err instanceof Error ? err.message : 'Failed to create Google Meet room.'
      );
      setConfirmInstantMeet(false);
    } finally {
      setIsCreatingMeet(false);
    }
  };

  const handleConfirmDeleteInterview = async () => {
    if (!confirmDeleteInterview) return;
    setWorkspaceError(null);
    setIsDeletingEvent(true);
    try {
      if (confirmDeleteInterview.isRealGoogleCalendarEvent && confirmDeleteInterview.googleCalendarEventId) {
        const token = workspaceAccessToken || (await connectWorkspace(false));
        if (!token) {
          setConfirmDeleteInterview(null);
          return;
        }
        await deleteGoogleCalendarEvent({
          accessToken: token,
          eventId: confirmDeleteInterview.googleCalendarEventId,
          sendUpdates: 'all',
        });
        void handleSyncCalendar(token);
      }

      if (onCancelScheduledInterview) {
        onCancelScheduledInterview(confirmDeleteInterview.id);
      } else if (onUpdateScheduledInterview) {
        onUpdateScheduledInterview({
          ...confirmDeleteInterview,
          status: 'Cancelled',
        });
      }
      setConfirmDeleteInterview(null);
    } catch (err: unknown) {
      if (err instanceof GoogleWorkspaceAuthError) {
        clearWorkspaceAccessToken();
      }
      setWorkspaceError(
        err instanceof Error ? err.message : 'Failed to cancel Google Calendar event.'
      );
      setConfirmDeleteInterview(null);
    } finally {
      setIsDeletingEvent(false);
    }
  };

  const openRescheduleFlow = (interview: ScheduledInterview) => {
    setRescheduleTarget(interview);
    setRescheduleDate(interview.dateStr);
    setRescheduleStartTime(interview.startTime);
    setConfirmRescheduleStep(false);
  };

  const computeEndTime = (startStr: string, durationMins: number): string => {
    const [h, m] = startStr.split(':').map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return startStr;
    const total = h * 60 + m + durationMins;
    return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  };

  const handleConfirmReschedule = async () => {
    if (!rescheduleTarget) return;
    setWorkspaceError(null);
    setIsUpdatingEvent(true);
    const nextEndTime = computeEndTime(rescheduleStartTime, rescheduleTarget.durationMinutes);

    try {
      if (rescheduleTarget.isRealGoogleCalendarEvent && rescheduleTarget.googleCalendarEventId) {
        const token = workspaceAccessToken || (await connectWorkspace(false));
        if (!token) {
          setRescheduleTarget(null);
          return;
        }
        await updateGoogleCalendarEvent({
          accessToken: token,
          eventId: rescheduleTarget.googleCalendarEventId,
          dateStr: rescheduleDate,
          startTime: rescheduleStartTime,
          endTime: nextEndTime,
          timezone: rescheduleTarget.timezone,
          sendUpdates: 'all',
        });
        void handleSyncCalendar(token);
      }

      onUpdateScheduledInterview?.({
        ...rescheduleTarget,
        dateStr: rescheduleDate,
        startTime: rescheduleStartTime,
        endTime: nextEndTime,
      });

      setRescheduleTarget(null);
      setConfirmRescheduleStep(false);
    } catch (err: unknown) {
      if (err instanceof GoogleWorkspaceAuthError) {
        clearWorkspaceAccessToken();
      }
      setWorkspaceError(
        err instanceof Error ? err.message : 'Failed to update Google Calendar event.'
      );
      setConfirmRescheduleStep(false);
    } finally {
      setIsUpdatingEvent(false);
    }
  };

  const activeScheduled = scheduledInterviews.filter((s) => s.status !== 'Cancelled');

  return (
    <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0 shadow-2xs">
            <CalendarCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-bold text-slate-900 text-sm sm:text-base">
                Google Calendar, Google Meet &amp; Interview Scheduler
              </h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                {activeScheduled.length} {activeScheduled.length === 1 ? 'Session' : 'Sessions'} Active
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Sync live Google Calendar events, create real Google Meet spaces, and dispatch candidate invites.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-end lg:self-auto">
          {candidates.length > 0 && (
            <select
              aria-label="Choose candidate to schedule interview"
              value={pickerCandidateId}
              onChange={(e) => setPickerCandidateId(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 max-w-[220px]"
            >
              {candidates.map((c) => (
                <option key={c.candidate_id} value={c.candidate_id}>
                  {c.name} ({c.overall_score}%){c.source_file_name ? ` — Resume` : ''}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => onOpenScheduler(chosenCandidate)}
            className="px-3.5 py-1.5 bg-[#00897b] hover:bg-[#007568] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-all active:scale-95 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Schedule Interview{chosenCandidate ? `: ${chosenCandidate.name.split(' ')[0]}` : ''}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            title={isExpanded ? 'Collapse list' : 'Expand list'}
          >
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Live Google Calendar & Google Meet Integration Bar */}
      <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 text-xs">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                workspaceAccessToken ? 'bg-emerald-500' : 'bg-amber-400'
              }`}
            />
            <div>
              <span className="font-bold text-slate-900">
                {workspaceAccessToken
                  ? `Connected to Google Calendar & Meet (${user?.email || 'Primary'})`
                  : 'Google Calendar & Meet Disconnected'}
              </span>
              {calendarSyncedAt && workspaceAccessToken && (
                <span className="text-[11px] text-slate-500 ml-2">
                  · Synced {calendarSyncedAt} ({upcomingCalendarEvents.length} upcoming event{upcomingCalendarEvents.length === 1 ? '' : 's'})
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {workspaceAccessToken ? (
              <>
                <button
                  type="button"
                  onClick={() => setConfirmInstantMeet(true)}
                  className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 shadow-2xs cursor-pointer"
                >
                  <Video className="w-3.5 h-3.5" />
                  <span>New Instant Google Meet</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSyncCalendar(workspaceAccessToken)}
                  disabled={isSyncingCalendar}
                  className="px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-lg text-[11px] font-semibold flex items-center gap-1 shadow-2xs cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncingCalendar ? 'animate-spin' : ''}`} />
                  <span>{isSyncingCalendar ? 'Syncing...' : 'Refresh Calendar'}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void handleConnectGoogle()}
                disabled={isSigningIn}
                className="px-3.5 py-1.5 bg-white hover:bg-slate-50 text-[#1F1F1F] border border-[#747775] rounded-lg text-xs font-semibold flex items-center gap-2 shadow-2xs cursor-pointer disabled:opacity-60"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z" />
                  <path fill="#34A853" d="M12 24c3.3 0 6.08-1.09 8.11-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.23 1.18-3.26 0-6.02-2.2-7-5.16H1.01v3.14C3.03 21.15 7.21 24 12 24z" />
                  <path fill="#FBBC05" d="M5 14.01c-.25-.74-.39-1.54-.39-2.36 0-.82.14-1.62.39-2.36V6.15H1.01C.37 7.43 0 8.87 0 11.65s.37 4.22 1.01 5.5l3.99-3.14z" />
                  <path fill="#EA4335" d="M12 4.75c1.79 0 3.4.62 4.67 1.82l3.5-3.5C18.07 1.19 15.3 0 12 0 7.21 0 3.03 2.85 1.01 6.15l3.99 3.14c.98-2.96 3.74-5.16 7-5.16z" />
                </svg>
                <span>{isSigningIn ? 'Connecting...' : 'Sign in with Google'}</span>
              </button>
            )}
          </div>
        </div>

        {workspaceError && (
          <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg flex items-center justify-between gap-2 text-xs text-rose-800">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{workspaceError}</span>
            </div>
            <button
              type="button"
              onClick={() => setWorkspaceError(null)}
              className="font-semibold text-rose-600 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Confirmation Dialog: Create Instant Google Meet Space */}
        {confirmInstantMeet && (
          <div className="p-3.5 bg-emerald-50 border-2 border-emerald-300 rounded-xl space-y-2.5 text-xs">
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <div className="space-y-1.5 flex-1">
                <p className="font-bold text-emerald-950">
                  Confirm Creating Instant Google Meet Room
                </p>
                <p className="text-[11px] text-emerald-800">
                  This creates a real Google Meet space in your account ({user?.email || 'signed-in user'}).
                </p>
                <div className="flex items-center gap-2 pt-0.5">
                  <span className="font-semibold text-emerald-950">Access setting:</span>
                  <select
                    value={instantMeetAccessType}
                    onChange={(e) => setInstantMeetAccessType(e.target.value as MeetAccessType)}
                    className="px-2 py-1 bg-white border border-emerald-300 rounded text-[11px] font-semibold"
                  >
                    <option value="TRUSTED">TRUSTED (Org & Invited)</option>
                    <option value="OPEN">OPEN (Anyone with link)</option>
                    <option value="RESTRICTED">RESTRICTED (Knock required)</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmInstantMeet(false)}
                className="px-3 py-1 bg-white border border-slate-300 text-slate-700 rounded-lg text-[11px] font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmCreateInstantMeet()}
                disabled={isCreatingMeet}
                className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
              >
                {isCreatingMeet && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>{isCreatingMeet ? 'Creating...' : 'Confirm & Create Meet Room'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Newly created instant Google Meet room */}
        {createdMeetRoom && (
          <div className="p-3 bg-white border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <span className="font-bold text-emerald-900">Instant Google Meet Space Ready: </span>
              <span className="font-mono text-slate-700">{createdMeetRoom.meetingUri}</span>
              <span className="ml-2 text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                {createdMeetRoom.accessType}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleCopyLink(createdMeetRoom.meetingUri, 'instant-meet')}
                className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                {copiedLinkIndex === 'instant-meet' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                <span>{copiedLinkIndex === 'instant-meet' ? 'Copied' : 'Copy'}</span>
              </button>
              <a
                href={createdMeetRoom.meetingUri}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1"
              >
                <Video className="w-3 h-3" />
                <span>Join Meet</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            </div>
          </div>
        )}

        {/* Live Upcoming Google Calendar Events preview */}
        {workspaceAccessToken && upcomingCalendarEvents.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <span className="text-[11px] font-bold text-slate-700 block">
              Your Live Google Calendar Events (Next 14 Days):
            </span>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
              {upcomingCalendarEvents.slice(0, 6).map((ev) => (
                <div
                  key={ev.id}
                  className="p-2.5 bg-white border border-slate-200 rounded-lg flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{ev.summary}</div>
                    <div className="text-[11px] text-slate-500">
                      {new Date(ev.startIso).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      {ev.attendeesCount > 0 ? ` · ${ev.attendeesCount} attendee(s)` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {ev.meetUri && (
                      <a
                        href={ev.meetUri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[10px] font-bold flex items-center gap-1"
                      >
                        <Video className="w-3 h-3" />
                        <span>Meet</span>
                      </a>
                    )}
                    {ev.htmlLink && (
                      <a
                        href={ev.htmlLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[10px] font-semibold"
                      >
                        Open
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Confirmation Dialog: Cancel / Delete Calendar Event */}
      {confirmDeleteInterview && (
        <div className="p-4 bg-rose-50 border-2 border-rose-300 rounded-xl space-y-3 text-xs">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h4 className="font-bold text-rose-950 text-sm">
                Confirm Canceling Scheduled Interview
              </h4>
              <p className="text-rose-800">
                {confirmDeleteInterview.isRealGoogleCalendarEvent
                  ? `This will permanently delete "${confirmDeleteInterview.roundName} — ${confirmDeleteInterview.candidateName}" (${confirmDeleteInterview.dateStr} at ${formatTime12h(confirmDeleteInterview.startTime)}) from your Google Calendar and notify invited attendees.`
                  : `This will cancel the locally scheduled interview for ${confirmDeleteInterview.candidateName} on ${confirmDeleteInterview.dateStr}.`}
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmDeleteInterview(null)}
              disabled={isDeletingEvent}
              className="px-3 py-1.5 bg-white border border-slate-300 text-slate-700 rounded-lg font-semibold cursor-pointer"
            >
              Keep Interview
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmDeleteInterview()}
              disabled={isDeletingEvent}
              className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {isDeletingEvent && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isDeletingEvent ? 'Canceling Event...' : 'Confirm Cancel & Delete Event'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Reschedule Modal / Inline Panel with Explicit Confirmation */}
      {rescheduleTarget && (
        <div className="p-4 bg-amber-50/90 border-2 border-amber-300 rounded-xl space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-900 text-sm">
              Reschedule: {rescheduleTarget.candidateName} — {rescheduleTarget.roundName}
            </span>
            <button
              type="button"
              onClick={() => setRescheduleTarget(null)}
              className="text-slate-500 hover:text-slate-800 font-semibold"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">New Date</label>
              <input
                type="date"
                value={rescheduleDate}
                onChange={(e) => {
                  setRescheduleDate(e.target.value);
                  setConfirmRescheduleStep(false);
                }}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">New Start Time</label>
              <input
                type="time"
                value={rescheduleStartTime}
                onChange={(e) => {
                  setRescheduleStartTime(e.target.value);
                  setConfirmRescheduleStep(false);
                }}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
              />
            </div>
          </div>

          {confirmRescheduleStep ? (
            <div className="p-3 bg-white border border-amber-300 rounded-lg space-y-2">
              <p className="font-bold text-slate-900">
                Confirm Google Calendar Update
              </p>
              <p className="text-slate-700">
                Move interview from <strong>{rescheduleTarget.dateStr} at {formatTime12h(rescheduleTarget.startTime)}</strong> to{' '}
                <strong>{rescheduleDate} at {formatTime12h(rescheduleStartTime)}</strong>
                {rescheduleTarget.isRealGoogleCalendarEvent ? ' and email updated Google Calendar notifications to attendees?' : '?'}
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmRescheduleStep(false)}
                  className="px-3 py-1 bg-slate-100 text-slate-700 rounded-lg font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmReschedule()}
                  disabled={isUpdatingEvent}
                  className="px-3.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                >
                  {isUpdatingEvent && <Loader2 className="w-3 h-3 animate-spin" />}
                  <span>{isUpdatingEvent ? 'Updating...' : 'Confirm & Update Event'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="px-3 py-1.5 bg-white border border-slate-300 text-slate-700 rounded-lg font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => setConfirmRescheduleStep(true)}
                className="px-3.5 py-1.5 bg-[#6743ee] hover:bg-[#5637d2] text-white rounded-lg font-bold cursor-pointer"
              >
                Review Reschedule
              </button>
            </div>
          )}
        </div>
      )}

      {/* List of scheduled interviews */}
      {isExpanded && activeScheduled.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {activeScheduled.map((interview) => {
            const dualTime = formatTimezoneDual(interview.startTime, interview.durationMinutes);
            const isCopied = copiedLinkIndex === interview.id;
            const isZoom = interview.format === 'video_zoom' || interview.meetingLink.includes('zoom.us');

            return (
              <div
                key={interview.id}
                className="p-4 bg-slate-50/80 hover:bg-white rounded-xl border border-slate-200 hover:border-purple-300 transition-all shadow-2xs space-y-3"
              >
                {/* Candidate name & status */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                    <span className="font-bold text-slate-900 text-sm truncate">{interview.candidateName}</span>
                    <span className="text-[11px] text-slate-400 font-mono shrink-0">({interview.candidateId})</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                    {interview.isRealGoogleCalendarEvent && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-[#5b43d6] border border-purple-200">
                        Google Cal Live
                      </span>
                    )}
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        isZoom
                          ? 'bg-blue-50 text-[#2d8cff] border-blue-200'
                          : 'bg-teal-50 text-teal-700 border-teal-200'
                      }`}
                    >
                      {isZoom ? 'Zoom' : 'Meet'}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                      {interview.status}
                    </span>
                  </div>
                </div>

                {/* Round & Date */}
                <div className="space-y-1">
                  <div className="text-xs font-bold text-[#5b43d6]">
                    {interview.roundName} ({interview.durationMinutes} min)
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-slate-700 font-semibold">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    <span>{interview.dateStr}</span>
                    <span className="text-slate-300">·</span>
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <span>{formatTime12h(interview.startTime)} – {formatTime12h(interview.endTime)}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {dualTime}
                  </div>
                  {isZoom && interview.zoomMeetingId && (
                    <div className="text-[11px] font-mono text-slate-600 bg-blue-50/70 border border-blue-100 rounded px-2 py-0.5 inline-block">
                      Zoom ID: <strong className="text-slate-800">{interview.zoomMeetingId}</strong>
                      {interview.zoomPasscode ? ` · Passcode: ${interview.zoomPasscode}` : ''}
                    </div>
                  )}
                </div>

                {/* Panel Interviewers */}
                <div className="text-[11px] text-slate-600 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="font-medium truncate">
                    Panel: <strong className="text-slate-800">{interview.panelInterviewerNames.join(', ')}</strong>
                  </span>
                </div>

                {/* Actions row */}
                <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {toSafeHttpUrl(interview.meetingLink) ? (
                      <a
                        href={toSafeHttpUrl(interview.meetingLink)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`px-2.5 py-1 text-white rounded-lg font-bold flex items-center gap-1 transition-colors shadow-2xs text-[11px] ${
                          isZoom
                            ? 'bg-[#2d8cff] hover:bg-[#1a7ae8]'
                            : 'bg-emerald-600 hover:bg-emerald-700'
                        }`}
                      >
                        <Video className="w-3 h-3" />
                        <span>{isZoom ? 'Join Zoom' : 'Join Meet'}</span>
                        <ExternalLink className="w-2.5 h-2.5 opacity-80" />
                      </a>
                    ) : (
                      <span className="px-2.5 py-1 bg-slate-100 text-slate-600 rounded-lg font-semibold text-[11px]">
                        {interview.meetingLink}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => handleCopyLink(interview.meetingLink, interview.id)}
                      className="p-1 text-slate-500 hover:text-slate-800 hover:bg-slate-200 rounded transition-colors cursor-pointer"
                      title="Copy meeting link"
                    >
                      {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>

                    {onLaunchOnlineInterview && (
                      <button
                        type="button"
                        onClick={() => onLaunchOnlineInterview(interview)}
                        className="px-2.5 py-1 bg-[#6743ee] hover:bg-[#5637d2] text-white rounded-lg font-bold flex items-center gap-1 transition-colors shadow-2xs text-[11px] cursor-pointer"
                        title="Open AI Online Interview Room pre-loaded for this candidate"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Setup Online Room</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <a
                      href={interview.googleCalendarHtmlLink || generateGoogleCalendarUrl(interview)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2 py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-[11px] font-semibold flex items-center gap-1 shadow-2xs"
                      title="Open in Google Calendar"
                    >
                      <Calendar className="w-3 h-3 text-[#6743ee]" />
                      <span>{interview.isRealGoogleCalendarEvent ? 'Open Cal' : 'Google Cal'}</span>
                    </a>

                    <button
                      type="button"
                      onClick={() => openRescheduleFlow(interview)}
                      className="p-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg shadow-2xs cursor-pointer"
                      title="Reschedule interview"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-amber-600" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setConfirmDeleteInterview(interview)}
                      className="p-1 bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-300 rounded-lg shadow-2xs cursor-pointer"
                      title="Cancel interview"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                    </button>

                    <button
                      type="button"
                      onClick={() => downloadICSFile(interview)}
                      className="p-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg shadow-2xs cursor-pointer"
                      title="Download .ics Calendar Invite"
                    >
                      <Download className="w-3.5 h-3.5 text-emerald-600" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
