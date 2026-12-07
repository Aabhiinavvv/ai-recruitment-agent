import React, { useState, useEffect, useMemo } from 'react';
import { 
  Candidate, 
  HiringBrief, 
  InterviewerMember, 
  AISlotSuggestion, 
  ScheduledInterview, 
  RoundType, 
  InterviewFormatType,
  AuditEvent 
} from '../types';
import { 
  DEFAULT_INTERVIEWERS, 
  ROUND_CONFIGS, 
  generateAISlotSuggestions, 
  generateGoogleCalendarUrl, 
  downloadICSFile, 
  generateMeetingLink, 
  generateZoomCredentials,
  getFormatDisplayLabel,
  generateInterviewEmailConfirmation,
  formatTime12h,
  formatTimezoneDual
} from '../services/interviewSchedulerService';
import {
  useAuth,
} from '../contexts/AuthContext';
import {
  createGoogleCalendarInterviewEvent,
  createGoogleMeetSpace,
  fetchPrimaryCalendarAvailability,
  GoogleCalendarBusyWindow,
  GoogleCalendarEventSummary,
  GoogleMeetSpaceInfo,
  GoogleWorkspaceAuthError,
  MeetAccessType,
  toSafeHttpUrl,
  updateGoogleMeetSpaceAccess,
} from '../services/googleCalendarMeetService';
import {
  doesSlotOverlapBusyWindows,
} from '../services/interviewSchedulerService';
import { 
  X, 
  Calendar, 
  Clock, 
  Users, 
  Sparkles, 
  CheckCircle2, 
  AlertCircle, 
  Video, 
  Send, 
  Download, 
  ExternalLink, 
  Copy, 
  Check, 
  ChevronRight, 
  ArrowRight, 
  CalendarCheck, 
  RotateCcw, 
  Layers, 
  Flame, 
  Link2,
  ShieldCheck,
  Loader2,
  RefreshCw
} from 'lucide-react';

interface InterviewSchedulerModalProps {
  isOpen: boolean;
  onClose: () => void;
  candidate: Candidate;
  candidatesList?: Candidate[];
  onSelectCandidate?: (candidate: Candidate) => void;
  brief: HiringBrief | null;
  onConfirmSchedule: (scheduledInterview: ScheduledInterview) => void;
  onLaunchOnlineInterview?: (scheduledInterview: ScheduledInterview) => void;
}

export const InterviewSchedulerModal: React.FC<InterviewSchedulerModalProps> = ({
  isOpen,
  onClose,
  candidate,
  candidatesList = [],
  onSelectCandidate,
  brief,
  onConfirmSchedule,
  onLaunchOnlineInterview,
}) => {
  // Wizard steps: 1 = Config & Panel, 2 = AI Slot Selection, 3 = Confirmation & Dispatch
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);

  // Selected candidate & optional email verification
  const [selectedCandidateId, setSelectedCandidateId] = useState<string>(candidate.candidate_id);
  const activeCandidate = useMemo(() => {
    return candidatesList.find(c => c.candidate_id === selectedCandidateId) || candidate;
  }, [candidatesList, selectedCandidateId, candidate]);
  const [candidateEmailOverride, setCandidateEmailOverride] = useState<string>(candidate.email || '');

  // Interview round configuration
  const [selectedRoundKey, setSelectedRoundKey] = useState<RoundType>(
    candidate.current_round === 'hr' ? 'hr' : candidate.current_round === 'technical' ? 'technical' : 'coding'
  );
  const [durationMinutes, setDurationMinutes] = useState<number>(45);
  const [formatType, setFormatType] = useState<InterviewFormatType>('video_zoom');
  const [customMeetingLink, setCustomMeetingLink] = useState<string>(() => generateMeetingLink(candidate.name, 'video_zoom'));
  const [zoomMeetingId, setZoomMeetingId] = useState<string>(() => generateZoomCredentials(candidate.name).meetingId);
  const [zoomPasscode, setZoomPasscode] = useState<string>(() => generateZoomCredentials(candidate.name).passcode);
  const [isCustomLinkEdited, setIsCustomLinkEdited] = useState<boolean>(false);

  // Panel Interviewers selection
  const [interviewers] = useState<InterviewerMember[]>(DEFAULT_INTERVIEWERS);
  const [selectedInterviewerIds, setSelectedInterviewerIds] = useState<string[]>(['int-2']); // Default to David Chen (Tech Lead)

  // Custom date/time picker option vs AI Slot
  const [isCustomTimeOverride, setIsCustomTimeOverride] = useState<boolean>(false);
  const [customDate, setCustomDate] = useState<string>(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 2);
    return tomorrow.toISOString().split('T')[0];
  });
  const [customTime, setCustomTime] = useState<string>('14:00');

  // AI-suggested slots
  const [selectedSlot, setSelectedSlot] = useState<AISlotSuggestion | null>(null);
  const [isGeneratingSlots, setIsGeneratingSlots] = useState<boolean>(false);
  const [showCalendarMatrix, setShowCalendarMatrix] = useState<boolean>(false);

  // Google Workspace (Calendar & Meet) integration state
  const {
    user,
    workspaceAccessToken,
    connectWorkspace,
    clearWorkspaceAccessToken,
    isSigningIn,
  } = useAuth();
  const [meetAccessType, setMeetAccessType] = useState<MeetAccessType>('TRUSTED');
  const [realMeetSpace, setRealMeetSpace] = useState<GoogleMeetSpaceInfo | null>(null);
  const [isCreatingMeetSpace, setIsCreatingMeetSpace] = useState<boolean>(false);
  const [confirmCreateMeetModalOpen, setConfirmCreateMeetModalOpen] = useState<boolean>(false);
  const [calendarBusyWindows, setCalendarBusyWindows] = useState<GoogleCalendarBusyWindow[]>([]);
  const [calendarUpcomingEvents, setCalendarUpcomingEvents] = useState<GoogleCalendarEventSummary[]>([]);
  const [isLoadingCalendarSync, setIsLoadingCalendarSync] = useState<boolean>(false);
  const [calendarSyncedAt, setCalendarSyncedAt] = useState<string | null>(null);
  const [workspaceStatusError, setWorkspaceStatusError] = useState<string | null>(null);
  const [syncToGoogleCalendar, setSyncToGoogleCalendar] = useState<boolean>(true);
  const [sendCalendarUpdates, setSendCalendarUpdates] = useState<'all' | 'none'>('all');
  const [showCalendarCreateConfirm, setShowCalendarCreateConfirm] = useState<boolean>(false);
  const [isCreatingCalendarEvent, setIsCreatingCalendarEvent] = useState<boolean>(false);

  // Completed interview object
  const [confirmedInterview, setConfirmedInterview] = useState<ScheduledInterview | null>(null);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [copiedEmailText, setCopiedEmailText] = useState<boolean>(false);
  const [autoSendEmailNotice, setAutoSendEmailNotice] = useState<boolean>(true);

  const loadCalendarAvailability = async (tokenOverride?: string) => {
    const token = tokenOverride || workspaceAccessToken;
    if (!token) return;
    setIsLoadingCalendarSync(true);
    setWorkspaceStatusError(null);
    try {
      const avail = await fetchPrimaryCalendarAvailability({
        accessToken: token,
        daysAhead: 7,
        maxResults: 20,
      });
      setCalendarBusyWindows(avail.busyIntervals);
      setCalendarUpcomingEvents(avail.upcomingEvents);
      setCalendarSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    } catch (err: unknown) {
      if (err instanceof GoogleWorkspaceAuthError) {
        clearWorkspaceAccessToken();
      }
      setWorkspaceStatusError(
        err instanceof Error ? err.message : 'Unable to sync Google Calendar availability.'
      );
    } finally {
      setIsLoadingCalendarSync(false);
    }
  };

  useEffect(() => {
    if (isOpen && workspaceAccessToken) {
      void loadCalendarAvailability(workspaceAccessToken);
    }
  }, [isOpen, workspaceAccessToken]);

  const handleConnectGoogleWorkspace = async () => {
    setWorkspaceStatusError(null);
    try {
      const token = await connectWorkspace(true);
      if (token) {
        await loadCalendarAvailability(token);
      }
    } catch (err: unknown) {
      setWorkspaceStatusError(
        err instanceof Error ? err.message : 'Could not authorize Google Calendar & Meet.'
      );
    }
  };

  const applyGeneratedRoomForCandidate = (candName: string, format: InterviewFormatType) => {
    if (format === 'video_zoom') {
      const creds = generateZoomCredentials(candName);
      setCustomMeetingLink(creds.link);
      setZoomMeetingId(creds.meetingId);
      setZoomPasscode(creds.passcode);
      setRealMeetSpace(null);
    } else if (format === 'video_meet') {
      if (realMeetSpace) {
        setCustomMeetingLink(realMeetSpace.meetingUri);
      } else {
        setCustomMeetingLink('');
      }
    } else {
      setCustomMeetingLink(generateMeetingLink(candName, format));
      setRealMeetSpace(null);
    }
    setIsCustomLinkEdited(false);
  };

  // Reset modal wizard cleanly whenever opened or when the target candidate prop changes
  useEffect(() => {
    if (!isOpen) return;
    setCurrentStep(1);
    setConfirmedInterview(null);
    setIsCustomTimeOverride(false);
    setShowCalendarCreateConfirm(false);
    setConfirmCreateMeetModalOpen(false);
    setWorkspaceStatusError(null);
    setRealMeetSpace(null);
    setSelectedCandidateId(candidate.candidate_id);
    setCandidateEmailOverride(candidate.email || '');
    const initialRound: RoundType =
      candidate.current_round === 'hr' ? 'hr' : candidate.current_round === 'technical' ? 'technical' : 'coding';
    setSelectedRoundKey(initialRound);
    const roundCfg = ROUND_CONFIGS.find(r => r.key === initialRound);
    if (roundCfg) {
      setDurationMinutes(roundCfg.defaultDuration);
      setSelectedInterviewerIds(roundCfg.recommendedInterviewers);
    }
    setFormatType('video_meet');
    setCustomMeetingLink('');
    setIsCustomLinkEdited(false);
  }, [isOpen, candidate.candidate_id]);

  // Round config details
  const activeRoundConfig = useMemo(() => {
    return ROUND_CONFIGS.find(r => r.key === selectedRoundKey) || ROUND_CONFIGS[0];
  }, [selectedRoundKey]);

  // Auto-set duration and recommended interviewers when round changes
  const handleSelectRound = (roundKey: RoundType) => {
    setSelectedRoundKey(roundKey);
    const config = ROUND_CONFIGS.find(r => r.key === roundKey);
    if (config) {
      setDurationMinutes(config.defaultDuration);
      setSelectedInterviewerIds(config.recommendedInterviewers);
    }
  };

  const handleFormatChange = (nextFormat: InterviewFormatType) => {
    setFormatType(nextFormat);
    if (nextFormat === 'video_meet') {
      if (realMeetSpace) {
        setCustomMeetingLink(realMeetSpace.meetingUri);
      } else if (customMeetingLink.includes('zoom.us')) {
        setCustomMeetingLink('');
      }
      setIsCustomLinkEdited(false);
      return;
    }
    if (!isCustomLinkEdited || !customMeetingLink.includes('zoom.us')) {
      applyGeneratedRoomForCandidate(activeCandidate.name, nextFormat);
    }
  };

  const handleCandidateSwitch = (nextCandidateId: string) => {
    setSelectedCandidateId(nextCandidateId);
    const target = candidatesList.find(c => c.candidate_id === nextCandidateId);
    if (target) {
      setCandidateEmailOverride(target.email || '');
      applyGeneratedRoomForCandidate(target.name, formatType);
      if (onSelectCandidate) onSelectCandidate(target);
    }
  };

  const handleConfirmCreateRealMeetSpace = async () => {
    setWorkspaceStatusError(null);
    setIsCreatingMeetSpace(true);
    try {
      const token = workspaceAccessToken || (await connectWorkspace(false));
      if (!token) {
        setConfirmCreateMeetModalOpen(false);
        return;
      }
      const created = await createGoogleMeetSpace({
        accessToken: token,
        accessType: meetAccessType,
      });
      setRealMeetSpace(created);
      setCustomMeetingLink(created.meetingUri);
      setIsCustomLinkEdited(false);
      setConfirmCreateMeetModalOpen(false);
    } catch (err: unknown) {
      if (err instanceof GoogleWorkspaceAuthError) {
        clearWorkspaceAccessToken();
      }
      setWorkspaceStatusError(
        err instanceof Error ? err.message : 'Failed to create Google Meet space.'
      );
      setConfirmCreateMeetModalOpen(false);
    } finally {
      setIsCreatingMeetSpace(false);
    }
  };

  const handleUpdateMeetAccessSetting = async (nextAccess: MeetAccessType) => {
    setMeetAccessType(nextAccess);
    if (!realMeetSpace || !workspaceAccessToken) return;
    setWorkspaceStatusError(null);
    try {
      const updated = await updateGoogleMeetSpaceAccess({
        accessToken: workspaceAccessToken,
        spaceName: realMeetSpace.name,
        accessType: nextAccess,
      });
      setRealMeetSpace((prev) =>
        prev
          ? {
              ...prev,
              accessType: updated.accessType,
            }
          : null
      );
    } catch (err: unknown) {
      if (err instanceof GoogleWorkspaceAuthError) {
        clearWorkspaceAccessToken();
      }
      setWorkspaceStatusError(
        err instanceof Error ? err.message : 'Failed to update Meet access setting.'
      );
    }
  };

  // Toggle panel member
  const handleToggleInterviewer = (id: string) => {
    setSelectedInterviewerIds(prev => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev; // Keep at least one
        return prev.filter(i => i !== id);
      } else {
        return [...prev, id];
      }
    });
  };

  // Filter selected panel members
  const selectedPanelMembers = useMemo(() => {
    return interviewers.filter(i => selectedInterviewerIds.includes(i.id));
  }, [interviewers, selectedInterviewerIds]);

  // Generate AI suggested slots (incorporating real Google Calendar free/busy if synced)
  const aiSlotSuggestions = useMemo(() => {
    if (selectedPanelMembers.length === 0) return [];
    return generateAISlotSuggestions(selectedPanelMembers, durationMinutes, 5, calendarBusyWindows);
  }, [selectedPanelMembers, durationMinutes, calendarBusyWindows]);

  const customSlotHasCalendarConflict = useMemo(() => {
    if (!isCustomTimeOverride || calendarBusyWindows.length === 0) return false;
    const [h, m] = customTime.split(':').map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return false;
    const endMins = h * 60 + m + durationMinutes;
    const endTimeStr = `${String(Math.floor(endMins / 60)).padStart(2, '0')}:${String(endMins % 60).padStart(2, '0')}`;
    return doesSlotOverlapBusyWindows(customDate, customTime, endTimeStr, calendarBusyWindows);
  }, [isCustomTimeOverride, customDate, customTime, durationMinutes, calendarBusyWindows]);

  // Set default selected slot on load or change
  useEffect(() => {
    if (aiSlotSuggestions.length > 0 && (!selectedSlot || !aiSlotSuggestions.some(s => s.id === selectedSlot.id))) {
      setSelectedSlot(aiSlotSuggestions[0]);
    }
  }, [aiSlotSuggestions, selectedSlot]);

  // Re-generate slots animation
  const handleRefreshSlots = () => {
    setIsGeneratingSlots(true);
    if (workspaceAccessToken) {
      void loadCalendarAvailability(workspaceAccessToken);
    }
    setTimeout(() => {
      setIsGeneratingSlots(false);
      if (aiSlotSuggestions.length > 0) {
        setSelectedSlot(aiSlotSuggestions[0]);
      }
    }, 350);
  };

  const buildPendingScheduledInterview = (): ScheduledInterview => {
    const dateStr = isCustomTimeOverride ? customDate : selectedSlot?.dateStr || customDate;
    const startTime = isCustomTimeOverride ? customTime : selectedSlot?.startTime || '14:00';
    const [h, m] = startTime.split(':').map(Number);
    const endMins = h * 60 + m + durationMinutes;
    const endH = Math.floor(endMins / 60);
    const endM = endMins % 60;
    const endTime = `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
    const localIana = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York';

    return {
      id: `interview-${Date.now()}`,
      candidateId: activeCandidate.candidate_id,
      candidateName: activeCandidate.name,
      candidateEmail: candidateEmailOverride.trim() || activeCandidate.email || '',
      candidatePhone: activeCandidate.phone,
      jobTitle: brief?.job_title || activeCandidate.detected_title || activeCandidate.role || 'AI/ML Engineer',
      companyName: brief?.company_name || 'Anthropic Tech',
      roundName: activeRoundConfig.name,
      roundType: selectedRoundKey,
      durationMinutes,
      format: formatType,
      meetingLink:
        customMeetingLink.trim() ||
        (formatType === 'video_meet'
          ? realMeetSpace?.meetingUri || 'Pending Google Meet provisioning'
          : generateMeetingLink(activeCandidate.name, formatType)),
      ...(formatType === 'video_zoom'
        ? {
            zoomMeetingId: zoomMeetingId.trim() || undefined,
            zoomPasscode: zoomPasscode.trim() || undefined,
          }
        : {}),
      ...(realMeetSpace
        ? {
            googleMeetSpaceName: realMeetSpace.name,
            googleMeetCode: realMeetSpace.meetingCode,
            googleMeetAccessType: realMeetSpace.accessType,
            isRealGoogleMeetSpace: true,
          }
        : {}),
      dateStr,
      startTime,
      endTime,
      timezone: localIana,
      panelInterviewerIds: selectedInterviewerIds,
      panelInterviewerNames: selectedPanelMembers.map(m => m.name),
      calendarInviteSent: autoSendEmailNotice,
      calendarInviteSentAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      status: 'Confirmed',
      createdAt: new Date().toISOString()
    };
  };

  // Trigger confirmation modal if syncing to Google Calendar, or save locally when offline/unlinked
  const handleRequestDispatchBooking = () => {
    setWorkspaceStatusError(null);
    if (syncToGoogleCalendar && workspaceAccessToken) {
      setShowCalendarCreateConfirm(true);
      return;
    }
    const localScheduled = buildPendingScheduledInterview();
    setConfirmedInterview(localScheduled);
    onConfirmSchedule(localScheduled);
    setCurrentStep(3);
  };

  // Executed ONLY after user explicitly clicks Confirm in the confirmation modal
  const handleConfirmCreateGoogleCalendarEvent = async () => {
    setWorkspaceStatusError(null);
    setIsCreatingCalendarEvent(true);
    try {
      const token = workspaceAccessToken || (await connectWorkspace(false));
      if (!token) {
        setShowCalendarCreateConfirm(false);
        return;
      }

      const baseInterview = buildPendingScheduledInterview();
      const createdEvent = await createGoogleCalendarInterviewEvent({
        accessToken: token,
        interview: baseInterview,
        attendeeEmails: selectedPanelMembers.map((m) => m.email),
        sendUpdates: sendCalendarUpdates,
        attachMeetConference: baseInterview.format === 'video_meet' && !baseInterview.isRealGoogleMeetSpace,
      });

      const finalMeetUri = createdEvent.meetUri || (realMeetSpace ? realMeetSpace.meetingUri : baseInterview.meetingLink);
      const isRealMeet = Boolean(createdEvent.meetUri || realMeetSpace);

      const syncedInterview: ScheduledInterview = {
        ...baseInterview,
        meetingLink: finalMeetUri,
        googleCalendarEventId: createdEvent.eventId,
        googleCalendarHtmlLink: createdEvent.htmlLink,
        googleCalendarUrl: createdEvent.htmlLink,
        isRealGoogleCalendarEvent: true,
        isRealGoogleMeetSpace: isRealMeet,
        calendarInviteSent: sendCalendarUpdates === 'all',
      };

      setShowCalendarCreateConfirm(false);
      setConfirmedInterview(syncedInterview);
      onConfirmSchedule(syncedInterview);
      setCurrentStep(3);
      void loadCalendarAvailability(token);
    } catch (err: unknown) {
      if (err instanceof GoogleWorkspaceAuthError) {
        clearWorkspaceAccessToken();
      }
      setWorkspaceStatusError(
        err instanceof Error ? err.message : 'Failed to create Google Calendar event.'
      );
      setShowCalendarCreateConfirm(false);
    } finally {
      setIsCreatingCalendarEvent(false);
    }
  };

  const handleCopyMeetingLink = () => {
    if (!customMeetingLink) return;
    navigator.clipboard.writeText(customMeetingLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyEmailText = () => {
    if (!confirmedInterview) return;
    const { subject, body } = generateInterviewEmailConfirmation(confirmedInterview);
    navigator.clipboard.writeText(`Subject: ${subject}\n\n${body}`);
    setCopiedEmailText(true);
    setTimeout(() => setCopiedEmailText(false), 2000);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/75 backdrop-blur-xs animate-in fade-in duration-200">
      <div 
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden text-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-100 border border-purple-200 flex items-center justify-center text-[#6743ee] shrink-0 shadow-2xs">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-slate-900 text-base sm:text-lg">
                  AI Interview Scheduler & Calendar Invites
                </h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-[#5b43d6] border border-purple-200">
                  Shared Team Availability
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Generate AI-suggested time slots based on the hiring team's calendars and send automated calendar invites.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            {/* Step indicators */}
            <div className="flex items-center gap-1.5 text-xs font-semibold mr-2">
              <span className={`px-2 py-0.5 rounded-md ${currentStep === 1 ? 'bg-[#6743ee] text-white font-bold' : 'bg-slate-200 text-slate-600'}`}>
                1. Config
              </span>
              <span className="text-slate-300">›</span>
              <span className={`px-2 py-0.5 rounded-md ${currentStep === 2 ? 'bg-[#6743ee] text-white font-bold' : 'bg-slate-200 text-slate-600'}`}>
                2. AI Slots
              </span>
              <span className="text-slate-300">›</span>
              <span className={`px-2 py-0.5 rounded-md ${currentStep === 3 ? 'bg-emerald-600 text-white font-bold' : 'bg-slate-200 text-slate-600'}`}>
                3. Dispatch
              </span>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-lg transition-colors"
              title="Close scheduler (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* Google Calendar & Google Meet Connection Status Bar */}
          <div className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            workspaceAccessToken
              ? 'bg-emerald-50/70 border-emerald-200'
              : 'bg-slate-50 border-slate-200'
          }`}>
            <div className="flex items-start gap-2.5">
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                workspaceAccessToken
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-600'
              }`}>
                <Calendar className="w-4 h-4" />
              </div>
              <div className="text-xs">
                <div className="font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                  <span>
                    {workspaceAccessToken
                      ? `Google Calendar & Meet Connected${user?.email ? ` (${user.email})` : ''}`
                      : 'Connect Google Calendar & Google Meet'}
                  </span>
                  {calendarSyncedAt && workspaceAccessToken && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                      {calendarBusyWindows.length} calendar conflicts checked · Synced {calendarSyncedAt}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  {workspaceAccessToken
                    ? 'Live free/busy check active. Create real Google Meet rooms and dispatch real Calendar invites directly to your Primary Calendar.'
                    : 'Authorize Google Calendar & Meet to inspect real availability, create real Meet spaces, and schedule live Calendar events.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
              {workspaceAccessToken ? (
                <button
                  type="button"
                  onClick={() => void loadCalendarAvailability(workspaceAccessToken)}
                  disabled={isLoadingCalendarSync}
                  className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-emerald-300 text-emerald-800 rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingCalendarSync ? 'animate-spin' : ''}`} />
                  <span>{isLoadingCalendarSync ? 'Syncing...' : 'Refresh Calendar'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleConnectGoogleWorkspace()}
                  disabled={isSigningIn}
                  className="px-3.5 py-2 bg-white hover:bg-slate-50 text-[#1F1F1F] border border-[#747775] rounded-lg text-xs font-semibold flex items-center gap-2 shadow-2xs transition-colors cursor-pointer disabled:opacity-60"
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

          {workspaceStatusError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start justify-between gap-2 text-xs text-rose-800">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{workspaceStatusError}</span>
              </div>
              <button
                type="button"
                onClick={() => setWorkspaceStatusError(null)}
                className="text-rose-500 hover:text-rose-800 font-semibold"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* STEP 1: INTERVIEW SETUP & PANEL SELECTION */}
          {currentStep === 1 && (
            <div className="space-y-6">
              {/* Candidate Info Selector Strip */}
              <div className="p-4 bg-purple-50/60 border border-purple-200 rounded-xl space-y-3 shadow-2xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-purple-200/60 pb-2.5">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[#6743ee] text-white font-black text-sm flex items-center justify-center shadow-2xs">
                      {activeCandidate.overall_score}%
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900">{activeCandidate.name}</span>
                        {activeCandidate.source_file_name && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 border border-indigo-200">
                            Resume: {activeCandidate.source_file_name}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-500">
                        {candidateEmailOverride || activeCandidate.email || 'Email not listed in resume'} · {activeCandidate.candidate_id}
                      </span>
                    </div>
                  </div>

                  {candidatesList.length > 0 && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-600 font-semibold whitespace-nowrap">Candidate:</span>
                      <select
                        value={selectedCandidateId}
                        onChange={(e) => handleCandidateSwitch(e.target.value)}
                        className="text-xs font-bold bg-white border border-purple-200 rounded-lg px-2.5 py-1.5 text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#6743ee] max-w-[260px]"
                      >
                        {candidatesList.map(c => (
                          <option key={c.candidate_id} value={c.candidate_id}>
                            {c.name} ({c.overall_score}%){c.source_file_name ? ` — ${c.source_file_name}` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="p-2 bg-white rounded-lg border border-purple-100">
                    <span className="text-slate-400 text-[10px] block">Candidate Role / Target</span>
                    <span className="font-bold text-slate-800 truncate block">
                      {activeCandidate.detected_title || brief?.job_title || activeCandidate.role}
                    </span>
                  </div>
                  <div className="p-2 bg-white rounded-lg border border-purple-100">
                    <span className="text-slate-400 text-[10px] block">Technical Competency</span>
                    <span className="font-bold text-[#5b43d6] block">{activeCandidate.dimension_scores?.technical}% Match</span>
                  </div>
                  <div className="p-2 bg-white rounded-lg border border-purple-100">
                    <span className="text-slate-400 text-[10px] block">Current Stage</span>
                    <span className="font-bold text-slate-800 block">{activeCandidate.stage || 'Screening'}</span>
                  </div>
                  <div className="p-2 bg-white rounded-lg border border-purple-100">
                    <span className="text-slate-400 text-[10px] block">Invite Email</span>
                    <input
                      type="email"
                      value={candidateEmailOverride}
                      onChange={(e) => setCandidateEmailOverride(e.target.value)}
                      placeholder="Enter email for invite..."
                      className="w-full text-[11px] font-semibold text-slate-800 bg-transparent border-b border-slate-200 focus:border-[#6743ee] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Round Selection & Duration */}
              <div className="space-y-3">
                <label className="text-xs font-bold text-slate-900 flex items-center justify-between">
                  <span>Select Interview Round & Format:</span>
                  <span className="text-[11px] text-slate-500 font-normal">Pre-configured evaluation agendas</span>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {ROUND_CONFIGS.map((round) => {
                    const isSelected = selectedRoundKey === round.key;
                    return (
                      <div
                        key={round.key}
                        onClick={() => handleSelectRound(round.key)}
                        className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                          isSelected
                            ? 'bg-purple-50/80 border-[#6743ee] ring-2 ring-[#6743ee]/20 shadow-xs'
                            : 'bg-white border-slate-200 hover:border-purple-200 hover:bg-slate-50/50'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-xs font-bold text-slate-900">{round.name}</span>
                          <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                            isSelected ? 'bg-[#6743ee] text-white' : 'bg-slate-100 text-slate-600'
                          }`}>
                            {round.defaultDuration}m
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 line-clamp-2 leading-relaxed">
                          {round.description}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Duration and Format Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Interview Duration
                  </label>
                  <div className="flex items-center gap-2">
                    {[30, 45, 60, 90].map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => setDurationMinutes(mins)}
                        className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
                          durationMinutes === mins
                            ? 'bg-[#6743ee] text-white shadow-2xs'
                            : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {mins} min
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Meeting Format & Online Platform
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleFormatChange('video_zoom')}
                      className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        formatType === 'video_zoom'
                          ? 'bg-[#2d8cff] text-white shadow-2xs'
                          : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Video className="w-3.5 h-3.5" />
                      <span>Zoom Meeting</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFormatChange('video_meet')}
                      className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        formatType === 'video_meet'
                          ? 'bg-[#00897b] text-white shadow-2xs'
                          : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Video className="w-3.5 h-3.5" />
                      <span>Google Meet</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Meeting Link & Google Meet / Zoom Controls */}
              <div className="space-y-3 p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    {formatType === 'video_zoom'
                      ? 'Zoom Meeting Link & Credentials (Paste or Generate)'
                      : 'Google Meet Room (Real Google Meet API Space or Auto-Provision on Calendar Sync)'}
                  </span>

                  {formatType === 'video_zoom' ? (
                    <button
                      type="button"
                      onClick={() => applyGeneratedRoomForCandidate(activeCandidate.name, formatType)}
                      className="text-[11px] font-semibold text-[#6743ee] hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Regenerate Zoom ID</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      {realMeetSpace ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                          Live Google Meet Space ({realMeetSpace.meetingCode})
                        </span>
                      ) : workspaceAccessToken ? (
                        <button
                          type="button"
                          onClick={() => setConfirmCreateMeetModalOpen(true)}
                          disabled={isCreatingMeetSpace}
                          className="px-2.5 py-1 bg-[#00897b] hover:bg-[#007568] text-white rounded-lg text-[11px] font-bold flex items-center gap-1 shadow-2xs cursor-pointer disabled:opacity-60"
                        >
                          <Video className="w-3 h-3" />
                          <span>Create Live Google Meet Space</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-amber-700 font-semibold">
                          Sign in with Google above to create a live Meet room
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {confirmCreateMeetModalOpen && formatType === 'video_meet' && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg space-y-2.5 text-xs">
                    <div className="flex items-start gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold text-emerald-950">
                          Confirm Creating a New Google Meet Space
                        </p>
                        <p className="text-[11px] text-emerald-800 mt-0.5">
                          This will create a real Google Meet room in your Google Workspace account with access level <strong>{meetAccessType}</strong>.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmCreateMeetModalOpen(false)}
                        className="px-2.5 py-1 bg-white border border-slate-300 text-slate-700 rounded-md text-[11px] font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleConfirmCreateRealMeetSpace()}
                        disabled={isCreatingMeetSpace}
                        className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                      >
                        {isCreatingMeetSpace && <Loader2 className="w-3 h-3 animate-spin" />}
                        <span>{isCreatingMeetSpace ? 'Creating Meet Space...' : 'Confirm & Create Space'}</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-slate-400">
                      <Link2 className="w-3.5 h-3.5" />
                    </div>
                    <input
                      type="text"
                      value={customMeetingLink}
                      onChange={(e) => {
                        setCustomMeetingLink(e.target.value);
                        setIsCustomLinkEdited(true);
                      }}
                      placeholder={
                        formatType === 'video_zoom'
                          ? 'https://zoom.us/j/...'
                          : 'Auto-created by Google Calendar on dispatch, or click Create Live Google Meet Space'
                      }
                      className="w-full pl-8 pr-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#6743ee]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyMeetingLink}
                    disabled={!customMeetingLink}
                    className="px-3 py-2 bg-white text-slate-700 border border-slate-300 hover:bg-slate-100 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 shadow-2xs cursor-pointer disabled:opacity-50"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedLink ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                {formatType === 'video_meet' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-600">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">Meet Access Policy:</span>
                      <select
                        value={meetAccessType}
                        onChange={(e) => void handleUpdateMeetAccessSetting(e.target.value as MeetAccessType)}
                        className="px-2 py-1 bg-white border border-slate-300 rounded-md text-[11px] font-semibold text-slate-800"
                      >
                        <option value="TRUSTED">TRUSTED (Org & Invited Guests)</option>
                        <option value="OPEN">OPEN (Anyone with link)</option>
                        <option value="RESTRICTED">RESTRICTED (Knock required)</option>
                      </select>
                    </div>
                    {!realMeetSpace && (
                      <span className="text-slate-500">
                        Calendar sync automatically creates a Meet link if left blank.
                      </span>
                    )}
                  </div>
                )}

                {formatType === 'video_zoom' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Zoom Meeting ID
                      </label>
                      <input
                        type="text"
                        value={zoomMeetingId}
                        onChange={(e) => {
                          setZoomMeetingId(e.target.value);
                          setIsCustomLinkEdited(true);
                        }}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#2d8cff]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Zoom Passcode
                      </label>
                      <input
                        type="text"
                        value={zoomPasscode}
                        onChange={(e) => {
                          setZoomPasscode(e.target.value);
                          setIsCustomLinkEdited(true);
                        }}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#2d8cff]"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Hiring Team Shared Panel Selection */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-xs font-bold text-slate-900 block">
                      Hiring Team Panel Interviewers ({selectedInterviewerIds.length} Selected)
                    </label>
                    <p className="text-[11px] text-slate-500">
                      AI will analyze their shared calendars to find mutual openings.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowCalendarMatrix(prev => !prev)}
                    className="text-xs font-bold text-[#6743ee] hover:underline flex items-center gap-1"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>{showCalendarMatrix ? 'Hide Calendar Matrix' : 'Inspect Team Availability Matrix'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {interviewers.map((member) => {
                    const isSelected = selectedInterviewerIds.includes(member.id);
                    return (
                      <div
                        key={member.id}
                        onClick={() => handleToggleInterviewer(member.id)}
                        className={`p-3 rounded-xl border cursor-pointer transition-all flex items-start gap-3 ${
                          isSelected
                            ? 'bg-purple-50/50 border-[#6743ee]/80 ring-1 ring-[#6743ee]/30 shadow-2xs'
                            : 'bg-white border-slate-200 hover:border-slate-300 opacity-75'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {}}
                          className="mt-1 accent-[#6743ee] rounded cursor-pointer"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-900 truncate">{member.name}</span>
                            <span className="text-[10px] font-semibold text-slate-500 font-mono">
                              {member.timezone.split(' ')[0].replace('America/', '')}
                            </span>
                          </div>
                          <span className="text-[11px] text-purple-800 font-medium block truncate">
                            {member.role}
                          </span>
                          <div className="flex items-center justify-between text-[10px] text-slate-500 mt-1">
                            <span>{member.email}</span>
                            <span className="text-emerald-700 font-semibold bg-emerald-50 px-1 rounded">
                              {member.workingHours.start}–{member.workingHours.end}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Team Calendar Matrix Drawer */}
                {showCalendarMatrix && (
                  <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5 animate-fadeIn">
                    <span className="text-xs font-bold text-slate-900 block">
                      Hiring Team Calendar Commitments (Next 5 Days)
                    </span>
                    <div className="space-y-2 text-xs">
                      {selectedPanelMembers.map(m => (
                        <div key={m.id} className="p-2.5 bg-white rounded-lg border border-slate-200 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-slate-900">{m.name} ({m.role.split('/')[0]})</span>
                            <span className="text-[10px] text-slate-500">{m.busySlots.length} scheduled blocks</span>
                          </div>
                          <div className="flex flex-wrap gap-1 mt-1">
                            {m.busySlots.slice(0, 4).map((s, idx) => (
                              <span key={idx} className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                                Day +{s.dayOffset}: {s.startTime}–{s.endTime} ({s.title})
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 2: AI-SUGGESTED TIME SLOTS */}
          {currentStep === 2 && (
            <div className="space-y-6">
              {/* Top Banner */}
              <div className="p-3.5 bg-gradient-to-r from-purple-50 via-indigo-50 to-teal-50 border border-purple-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-2xs">
                <div className="flex items-center gap-2.5">
                  <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                  <div>
                    <span className="font-bold text-slate-900">
                      AI Generated {aiSlotSuggestions.length} Mutual Time Slots
                    </span>
                    <p className="text-[11px] text-slate-600">
                      Checked across {selectedPanelMembers.length} hiring team calendars
                      {workspaceAccessToken ? ` + ${calendarBusyWindows.length} live Google Calendar busy block(s)` : ''} for {durationMinutes}-min session.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRefreshSlots}
                    disabled={isGeneratingSlots}
                    className="px-2.5 py-1 bg-white text-purple-900 border border-purple-200 hover:bg-purple-100/70 rounded-lg font-semibold flex items-center gap-1 transition-all shadow-2xs disabled:opacity-50"
                  >
                    <RotateCcw className={`w-3 h-3 ${isGeneratingSlots ? 'animate-spin' : ''}`} />
                    <span>Recalculate</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsCustomTimeOverride(prev => !prev)}
                    className="px-2.5 py-1 bg-white text-slate-700 border border-slate-200 hover:bg-slate-100 rounded-lg font-semibold transition-all shadow-2xs"
                  >
                    {isCustomTimeOverride ? 'Use AI Slots' : 'Custom Slot'}
                  </button>
                </div>
              </div>

              {/* AI Slot Suggestions Grid */}
              {!isCustomTimeOverride ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {aiSlotSuggestions.map((slot) => {
                      const isSelected = selectedSlot?.id === slot.id;
                      const dualTime = formatTimezoneDual(slot.startTime, slot.durationMinutes);

                      return (
                        <div
                          key={slot.id}
                          onClick={() => setSelectedSlot(slot)}
                          className={`p-4 rounded-xl border cursor-pointer transition-all space-y-2.5 ${
                            isSelected
                              ? 'bg-purple-50/70 border-[#6743ee] ring-2 ring-[#6743ee]/30 shadow-xs'
                              : 'bg-white border-slate-200 hover:border-purple-200 hover:bg-slate-50/50'
                          }`}
                        >
                          {/* Top Row: Date & Match Score */}
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <Calendar className="w-4 h-4 text-[#6743ee]" />
                              <span className="text-xs font-bold text-slate-900">{slot.dayLabel}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                {slot.matchScore}% Match
                              </span>
                            </div>
                          </div>

                          {/* Time & Recommendation Tag */}
                          <div>
                            <div className="text-sm font-black text-slate-900">
                              {formatTime12h(slot.startTime)} – {formatTime12h(slot.endTime)} EST
                            </div>
                            <div className="text-[11px] text-slate-500 font-medium">
                              {dualTime}
                            </div>
                          </div>

                          {/* Recommendation Tag Pill */}
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-purple-100 text-[#5b43d6] flex items-center gap-1">
                              <Flame className="w-3 h-3 text-amber-500" />
                              {slot.recommendationTag}
                            </span>
                            <span className="text-[11px] text-slate-400">·</span>
                            <span className="text-[11px] text-slate-500 font-medium">
                              All {selectedPanelMembers.length} panel members 100% free
                            </span>
                          </div>

                          {/* AI Rationale */}
                          <p className="text-[11px] text-slate-600 italic bg-white/80 p-2 rounded-lg border border-purple-100/70">
                            "{slot.rationale}"
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  {aiSlotSuggestions.length === 0 && (
                    <div className="p-6 bg-slate-50 rounded-xl border border-slate-200 text-center space-y-2">
                      <AlertCircle className="w-6 h-6 text-amber-500 mx-auto" />
                      <span className="text-xs font-bold text-slate-800 block">No mutual openings found</span>
                      <p className="text-xs text-slate-500 max-w-md mx-auto">
                        The selected panel members have overlapping commitments. Try unselecting 1 panel member or use the custom slot selector below.
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                /* Custom Time Slot Selector */
                <div className="p-4 bg-white rounded-xl border border-purple-200 space-y-4 shadow-2xs">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#6743ee]" />
                    <span className="text-xs font-bold text-slate-900">Set Custom Date and Time</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Interview Date</label>
                      <input
                        type="date"
                        value={customDate}
                        onChange={(e) => setCustomDate(e.target.value)}
                        className="w-full text-xs p-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#6743ee]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Start Time (EST)</label>
                      <input
                        type="time"
                        value={customTime}
                        onChange={(e) => setCustomTime(e.target.value)}
                        className="w-full text-xs p-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#6743ee]"
                      />
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500">
                    Custom slot selected: {customDate} at {formatTime12h(customTime)} EST ({durationMinutes} minutes)
                  </p>
                  {customSlotHasCalendarConflict && (
                    <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg flex items-center gap-2 text-[11px] text-amber-800 font-semibold">
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>
                        Heads up: this custom slot overlaps an existing event on your Google Calendar.
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Selected Slot Summary Card */}
              {(selectedSlot || isCustomTimeOverride) && (
                <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-2xs">
                  <div className="flex items-center gap-2.5">
                    <CalendarCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                    <div>
                      <span className="font-bold text-emerald-950 block">
                        Selected Slot: {isCustomTimeOverride ? customDate : selectedSlot?.dayLabel} at {formatTime12h(isCustomTimeOverride ? customTime : selectedSlot?.startTime || '')} EST
                      </span>
                      <span className="text-[11px] text-emerald-800">
                        {durationMinutes} min session · {getFormatDisplayLabel(formatType)} prepared · {selectedPanelMembers.length} panel members confirmed
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setCurrentStep(3)}
                    className="px-4 py-2 bg-[#6743ee] hover:bg-[#5637d2] text-white rounded-lg font-bold flex items-center gap-1.5 shadow-2xs transition-all self-end sm:self-auto"
                  >
                    <span>Proceed to Dispatch</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* STEP 3: DISPATCH CALENDAR INVITE & CONFIRMATION */}
          {currentStep === 3 && (
            <div className="space-y-6">
              {!confirmedInterview ? (
                /* Pre-Dispatch Review */
                <div className="space-y-5">
                  <div className="p-4 bg-purple-50/60 border border-purple-200 rounded-xl space-y-3">
                    <div className="flex items-center justify-between border-b border-purple-200/80 pb-2">
                      <div className="flex items-center gap-2">
                        <CalendarCheck className="w-4 h-4 text-[#6743ee]" />
                        <span className="text-xs font-bold text-slate-900">Calendar Event Preview</span>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-[#5b43d6]">
                        Ready to Dispatch
                      </span>
                    </div>

                    <div className="space-y-2 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <span className="text-[10px] text-slate-400 block">Candidate</span>
                          <span className="font-bold text-slate-900">
                            {activeCandidate.name} ({candidateEmailOverride || activeCandidate.email || 'No email listed'})
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">Interview Round</span>
                          <span className="font-bold text-[#5b43d6]">{activeRoundConfig.name}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">Scheduled Date & Time</span>
                          <span className="font-bold text-slate-900">
                            {isCustomTimeOverride ? customDate : selectedSlot?.dateStr} · {formatTime12h(isCustomTimeOverride ? customTime : selectedSlot?.startTime || '')} EST ({durationMinutes} mins)
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">
                            {getFormatDisplayLabel(formatType)}
                          </span>
                          <span className="font-bold text-[#2d8cff] font-mono truncate block">
                            {customMeetingLink.trim() || (formatType === 'video_meet' ? 'Auto-provisioned Google Meet conference on creation' : 'TBD')}
                          </span>
                          {formatType === 'video_zoom' && zoomMeetingId && (
                            <span className="text-[11px] text-slate-600 font-mono block mt-0.5">
                              ID: {zoomMeetingId} {zoomPasscode ? `· Passcode: ${zoomPasscode}` : ''}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-purple-100">
                        <span className="text-[10px] text-slate-400 block mb-1">Invited Interview Panel</span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {selectedPanelMembers.map(m => (
                            <span key={m.id} className="px-2 py-0.5 rounded-md bg-white border border-purple-200 text-purple-900 font-semibold text-[11px]">
                              {m.name} ({m.role.split('/')[0]})
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Dispatch Automation & Google Calendar Sync Options */}
                  <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5 text-xs">
                    <span className="font-bold text-slate-900 block">Google Calendar &amp; Dispatch Options:</span>

                    <label className="flex items-start gap-2 cursor-pointer text-slate-700">
                      <input
                        type="checkbox"
                        checked={syncToGoogleCalendar && Boolean(workspaceAccessToken)}
                        disabled={!workspaceAccessToken}
                        onChange={(e) => setSyncToGoogleCalendar(e.target.checked)}
                        className="mt-0.5 accent-[#6743ee] rounded"
                      />
                      <span>
                        <strong className="text-slate-900">Create live event on my Primary Google Calendar</strong>
                        {formatType === 'video_meet' && !realMeetSpace ? ' (automatically attaches a real Google Meet link)' : ''}
                        {!workspaceAccessToken && (
                          <span className="text-amber-700 font-semibold ml-1">
                            — Connect Google above to enable live Calendar sync
                          </span>
                        )}
                      </span>
                    </label>

                    {syncToGoogleCalendar && Boolean(workspaceAccessToken) && (
                      <label className="flex items-center gap-2 cursor-pointer text-slate-700 pl-5">
                        <input
                          type="checkbox"
                          checked={sendCalendarUpdates === 'all'}
                          onChange={(e) => setSendCalendarUpdates(e.target.checked ? 'all' : 'none')}
                          className="accent-[#6743ee] rounded"
                        />
                        <span>
                          Send Google Calendar email invitations to candidate ({candidateEmailOverride || activeCandidate.email || 'none entered'})
                        </span>
                      </label>
                    )}

                    <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                      <input
                        type="checkbox"
                        checked={autoSendEmailNotice}
                        onChange={(e) => setAutoSendEmailNotice(e.target.checked)}
                        className="accent-[#6743ee] rounded"
                      />
                      <span>
                        Prepare outreach confirmation record in Hiring Queue
                      </span>
                    </label>
                  </div>

                  {/* Mandatory Confirmation Dialog Before Mutating Google Calendar */}
                  {showCalendarCreateConfirm && (
                    <div className="p-4 bg-amber-50/90 border-2 border-amber-300 rounded-xl space-y-3 shadow-sm">
                      <div className="flex items-start gap-2.5">
                        <ShieldCheck className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                        <div className="text-xs space-y-1">
                          <h4 className="font-bold text-slate-900 text-sm">
                            Confirm Google Calendar Event Creation
                          </h4>
                          <p className="text-slate-700">
                            Please confirm before creating this event in your Primary Google Calendar ({user?.email || 'signed-in account'}):
                          </p>
                          <ul className="list-disc pl-4 space-y-0.5 text-slate-800 pt-1">
                            <li>
                              <strong>Event Title:</strong> Interview: {activeRoundConfig.name} — {activeCandidate.name} ({brief?.company_name || 'Anthropic Tech'})
                            </li>
                            <li>
                              <strong>Date &amp; Time:</strong> {isCustomTimeOverride ? customDate : selectedSlot?.dateStr} · {formatTime12h(isCustomTimeOverride ? customTime : selectedSlot?.startTime || '')} ({durationMinutes} mins)
                            </li>
                            <li>
                              <strong>Video Room:</strong> {formatType === 'video_meet' ? (realMeetSpace ? realMeetSpace.meetingUri : 'New Google Meet video conference will be generated') : customMeetingLink}
                            </li>
                            <li>
                              <strong>Calendar Notifications:</strong>{' '}
                              {sendCalendarUpdates === 'all' && (candidateEmailOverride || activeCandidate.email)
                                ? `Invite will be emailed to ${candidateEmailOverride || activeCandidate.email}`
                                : 'No external email invites will be sent'}
                            </li>
                          </ul>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setShowCalendarCreateConfirm(false)}
                          disabled={isCreatingCalendarEvent}
                          className="px-3.5 py-1.5 bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-lg text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleConfirmCreateGoogleCalendarEvent()}
                          disabled={isCreatingCalendarEvent}
                          className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-60"
                        >
                          {isCreatingCalendarEvent ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Creating Calendar Event...</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Confirm &amp; Create Event</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2">
                    <button
                      type="button"
                      onClick={() => setCurrentStep(2)}
                      className="px-3 py-1.5 text-slate-600 hover:text-slate-900 text-xs font-semibold"
                    >
                      ← Back to Slot Selection
                    </button>

                    <button
                      type="button"
                      onClick={handleRequestDispatchBooking}
                      disabled={showCalendarCreateConfirm || isCreatingCalendarEvent}
                      className="px-5 py-2.5 bg-gradient-to-r from-[#6743ee] to-teal-600 hover:from-[#5637d2] hover:to-teal-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-xs transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>
                        {syncToGoogleCalendar && workspaceAccessToken
                          ? 'Review & Create Google Calendar Event'
                          : 'Save Local Schedule'}
                      </span>
                    </button>
                  </div>
                </div>
              ) : (
                /* Post-Dispatch Success Screen */
                <div className="space-y-5 animate-fadeIn">
                  <div className="p-5 bg-emerald-50 border border-emerald-200 rounded-2xl text-center space-y-3 shadow-2xs">
                    <div className="w-12 h-12 rounded-full bg-emerald-600 text-white flex items-center justify-center mx-auto shadow-xs">
                      <CheckCircle2 className="w-7 h-7" />
                    </div>
                    <div>
                      <h4 className="font-bold text-emerald-950 text-base">
                        {confirmedInterview.isRealGoogleCalendarEvent
                          ? 'Created in Google Calendar & Google Meet Ready!'
                          : 'Interview Confirmed Locally!'}
                      </h4>
                      <p className="text-xs text-emerald-800 max-w-lg mx-auto mt-1">
                        {confirmedInterview.isRealGoogleCalendarEvent
                          ? `Live event saved on your Google Calendar for ${confirmedInterview.candidateName} on ${confirmedInterview.dateStr} at ${formatTime12h(confirmedInterview.startTime)}.`
                          : `Saved locally for ${confirmedInterview.candidateName} on ${confirmedInterview.dateStr} at ${formatTime12h(confirmedInterview.startTime)}. Use the Google Calendar button below to add it manually if needed.`}
                      </p>
                    </div>
                  </div>

                  {/* Quick Action Buttons */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {/* Open in Google Calendar */}
                    <a
                      href={confirmedInterview.googleCalendarHtmlLink || generateGoogleCalendarUrl(confirmedInterview)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-3 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 flex items-center justify-center gap-2 shadow-2xs hover:shadow-xs transition-all"
                    >
                      <Calendar className="w-4 h-4 text-[#6743ee]" />
                      <span>{confirmedInterview.isRealGoogleCalendarEvent ? 'Open Event in Google Calendar' : 'Add to Google Calendar'}</span>
                      <ExternalLink className="w-3 h-3 text-slate-400" />
                    </a>

                    {/* Download .ics file */}
                    <button
                      type="button"
                      onClick={() => downloadICSFile(confirmedInterview)}
                      className="p-3 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 flex items-center justify-center gap-2 shadow-2xs hover:shadow-xs transition-all"
                    >
                      <Download className="w-4 h-4 text-emerald-600" />
                      <span>Download .ics Calendar File</span>
                    </button>

                    {/* Copy Email text */}
                    <button
                      type="button"
                      onClick={handleCopyEmailText}
                      className="p-3 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 flex items-center justify-center gap-2 shadow-2xs hover:shadow-xs transition-all"
                    >
                      {copiedEmailText ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-purple-600" />}
                      <span>{copiedEmailText ? 'Copied Email Text!' : 'Copy Email Confirmation'}</span>
                    </button>
                  </div>

                  {/* Confirmation Details Card */}
                  <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2 text-xs">
                    <span className="font-bold text-slate-900 block">Meeting & Dial-in Credentials:</span>
                    <div className="text-[11px] text-slate-600 space-y-1 font-mono">
                      <div>
                        Join URL:{' '}
                        {toSafeHttpUrl(confirmedInterview.meetingLink) ? (
                          <a href={toSafeHttpUrl(confirmedInterview.meetingLink)} target="_blank" rel="noreferrer" className="text-[#2d8cff] underline font-semibold">
                            {confirmedInterview.meetingLink}
                          </a>
                        ) : (
                          <span className="font-semibold text-slate-800">{confirmedInterview.meetingLink}</span>
                        )}
                      </div>
                      {confirmedInterview.zoomMeetingId && (
                        <div>
                          Zoom Meeting ID: <strong className="text-slate-900">{confirmedInterview.zoomMeetingId}</strong>
                          {confirmedInterview.zoomPasscode ? ` · Passcode: ${confirmedInterview.zoomPasscode}` : ''}
                        </div>
                      )}
                      <div>Platform: {getFormatDisplayLabel(confirmedInterview.format)}</div>
                      <div>Panel: {confirmedInterview.panelInterviewerNames.join(', ')}</div>
                      <div>Candidate: {confirmedInterview.candidateName}{confirmedInterview.candidateEmail ? ` (${confirmedInterview.candidateEmail})` : ''}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    {toSafeHttpUrl(confirmedInterview.meetingLink) ? (
                      <a
                        href={toSafeHttpUrl(confirmedInterview.meetingLink)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`px-4 py-2 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors ${
                          confirmedInterview.format === 'video_zoom'
                            ? 'bg-[#2d8cff] hover:bg-[#1a7ae8]'
                            : 'bg-emerald-600 hover:bg-emerald-700'
                        }`}
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span>{confirmedInterview.format === 'video_zoom' ? 'Open Zoom Meeting' : 'Open Google Meet'}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <span className="text-xs text-slate-500 font-medium">
                        {confirmedInterview.meetingLink}
                      </span>
                    )}

                    <div className="flex items-center gap-2">
                      {onLaunchOnlineInterview && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onLaunchOnlineInterview(confirmedInterview);
                          }}
                          className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-purple-300" />
                          <span>Setup AI Online Interview Room</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onClose}
                        className="px-5 py-2 bg-[#6743ee] hover:bg-[#5637d2] text-white rounded-xl text-xs font-bold shadow-2xs transition-colors cursor-pointer"
                      >
                        Done & Return
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer Controls (when step 1 or 2) */}
        {currentStep < 3 && (
          <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs">
            {currentStep === 1 ? (
              <span className="text-slate-500">
                Step 1 of 3: Select interview round and panel interviewers
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setCurrentStep(1)}
                className="px-3 py-1.5 text-slate-600 hover:text-slate-900 font-semibold"
              >
                ← Back to Config
              </button>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 bg-white text-slate-700 border border-slate-300 hover:bg-slate-100 rounded-lg font-semibold transition-colors"
              >
                Cancel
              </button>

              {currentStep === 1 ? (
                <button
                  type="button"
                  onClick={() => setCurrentStep(2)}
                  className="px-4 py-1.5 bg-[#6743ee] hover:bg-[#5637d2] text-white rounded-lg font-bold flex items-center gap-1.5 shadow-2xs transition-colors"
                >
                  <span>Generate AI Slots</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setCurrentStep(3)}
                  disabled={!selectedSlot && !isCustomTimeOverride}
                  className="px-4 py-1.5 bg-[#6743ee] hover:bg-[#5637d2] text-white rounded-lg font-bold flex items-center gap-1.5 shadow-2xs transition-colors disabled:opacity-50"
                >
                  <span>Next: Review & Dispatch</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
