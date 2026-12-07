import { ScheduledInterview } from '../types';

export type MeetAccessType = 'OPEN' | 'TRUSTED' | 'RESTRICTED';

export interface GoogleMeetSpaceInfo {
  name: string;
  meetingUri: string;
  meetingCode: string;
  accessType: MeetAccessType;
}

export interface GoogleCalendarBusyWindow {
  start: string;
  end: string;
}

export interface GoogleCalendarEventSummary {
  id: string;
  summary: string;
  description?: string;
  startIso: string;
  endIso: string;
  htmlLink?: string;
  meetUri?: string;
  attendeesCount: number;
  status?: string;
  organizerEmail?: string;
}

export interface GoogleCalendarAvailabilityResponse {
  busyIntervals: GoogleCalendarBusyWindow[];
  upcomingEvents: GoogleCalendarEventSummary[];
  timeZone: string;
}

export interface CreatedGoogleCalendarEvent {
  eventId: string;
  htmlLink: string;
  meetUri?: string;
  summary: string;
  startIso: string;
  endIso: string;
}

export class GoogleWorkspaceAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GoogleWorkspaceAuthError';
  }
}

export function toSafeHttpUrl(rawUrl?: string | null): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function extractIanaTimezone(tzLabel?: string): string {
  if (tzLabel) {
    const firstToken = tzLabel.split(' ')[0]?.trim();
    if (firstToken && firstToken.includes('/')) {
      return firstToken;
    }
  }
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York';
  } catch {
    return 'America/New_York';
  }
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

async function parseGoogleApiError(res: Response, fallbackMessage: string): Promise<never> {
  const payload = (await res.json().catch(() => ({}))) as {
    error?: { message?: string; status?: string; code?: number };
  };
  const message = payload?.error?.message || fallbackMessage;

  if (res.status === 401 || res.status === 403) {
    throw new GoogleWorkspaceAuthError(
      `Google Calendar / Meet authorization required (${res.status}): ${message}`
    );
  }
  throw new Error(`${fallbackMessage}: ${message}`);
}

export async function createGoogleMeetSpace(params: {
  accessToken: string;
  accessType?: MeetAccessType;
}): Promise<GoogleMeetSpaceInfo> {
  if (!params.accessToken) {
    throw new GoogleWorkspaceAuthError(
      'Please connect your Google account to create a real Google Meet space.'
    );
  }

  const accessType: MeetAccessType = params.accessType || 'TRUSTED';
  const res = await fetch('https://meet.googleapis.com/v2/spaces', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      config: {
        accessType,
      },
    }),
  });

  if (!res.ok) {
    await parseGoogleApiError(res, 'Failed to create Google Meet space');
  }

  const data = (await res.json()) as {
    name?: string;
    meetingUri?: string;
    meetingCode?: string;
    config?: { accessType?: MeetAccessType };
  };

  if (!data.meetingUri || !data.name) {
    throw new Error('Google Meet API did not return a valid meeting URI.');
  }

  return {
    name: data.name,
    meetingUri: data.meetingUri,
    meetingCode: data.meetingCode || data.meetingUri.replace('https://meet.google.com/', ''),
    accessType: data.config?.accessType || accessType,
  };
}

export async function updateGoogleMeetSpaceAccess(params: {
  accessToken: string;
  spaceName: string;
  accessType: MeetAccessType;
}): Promise<GoogleMeetSpaceInfo> {
  if (!params.accessToken) {
    throw new GoogleWorkspaceAuthError(
      'Please connect your Google account to update Meet space settings.'
    );
  }

  const normalizedName = params.spaceName.startsWith('spaces/')
    ? params.spaceName
    : `spaces/${params.spaceName}`;

  const res = await fetch(
    `https://meet.googleapis.com/v2/${normalizedName}?updateMask=config.accessType`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        config: {
          accessType: params.accessType,
        },
      }),
    }
  );

  if (!res.ok) {
    await parseGoogleApiError(res, 'Failed to update Google Meet space settings');
  }

  const data = (await res.json()) as {
    name?: string;
    meetingUri?: string;
    meetingCode?: string;
    config?: { accessType?: MeetAccessType };
  };

  return {
    name: data.name || normalizedName,
    meetingUri: data.meetingUri || '',
    meetingCode: data.meetingCode || '',
    accessType: data.config?.accessType || params.accessType,
  };
}

export async function fetchPrimaryCalendarAvailability(params: {
  accessToken: string;
  daysAhead?: number;
  maxResults?: number;
}): Promise<GoogleCalendarAvailabilityResponse> {
  if (!params.accessToken) {
    throw new GoogleWorkspaceAuthError(
      'Please connect your Google account to inspect Google Calendar.'
    );
  }

  const now = new Date();
  const end = new Date(now);
  end.setDate(end.getDate() + (params.daysAhead ?? 7));

  const timeMin = now.toISOString();
  const timeMax = end.toISOString();
  const timeZone = extractIanaTimezone();

  const [freeBusyRes, eventsRes] = await Promise.all([
    fetch('https://www.googleapis.com/calendar/v3/freeBusy', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        timeMin,
        timeMax,
        timeZone,
        items: [{ id: 'primary' }],
      }),
    }),
    fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(
        timeMin
      )}&timeMax=${encodeURIComponent(
        timeMax
      )}&singleEvents=true&orderBy=startTime&maxResults=${params.maxResults ?? 20}`,
      {
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
        },
      }
    ),
  ]);

  if (!freeBusyRes.ok) {
    await parseGoogleApiError(freeBusyRes, 'Failed to query Google Calendar free/busy');
  }
  if (!eventsRes.ok) {
    await parseGoogleApiError(eventsRes, 'Failed to list upcoming Google Calendar events');
  }

  const freeBusyData = (await freeBusyRes.json()) as {
    calendars?: {
      primary?: {
        busy?: Array<{ start?: string; end?: string }>;
      };
    };
  };

  const eventsData = (await eventsRes.json()) as {
    timeZone?: string;
    items?: Array<{
      id?: string;
      summary?: string;
      description?: string;
      status?: string;
      htmlLink?: string;
      hangoutLink?: string;
      conferenceData?: {
        entryPoints?: Array<{ entryPointType?: string; uri?: string }>;
      };
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
      attendees?: Array<{ email?: string }>;
      organizer?: { email?: string };
    }>;
  };

  const busyIntervals: GoogleCalendarBusyWindow[] = (
    freeBusyData?.calendars?.primary?.busy || []
  )
    .filter((b): b is { start: string; end: string } => Boolean(b.start && b.end))
    .map((b) => ({ start: b.start, end: b.end }));

  const upcomingEvents: GoogleCalendarEventSummary[] = (eventsData.items || [])
    .filter((ev) => Boolean(ev.id) && ev.status !== 'cancelled')
    .map((ev) => {
      const videoEntry = ev.conferenceData?.entryPoints?.find(
        (ep) => ep.entryPointType === 'video' && ep.uri
      )?.uri;
      return {
        id: ev.id!,
        summary: ev.summary || '(Untitled Event)',
        description: ev.description,
        startIso: ev.start?.dateTime || ev.start?.date || timeMin,
        endIso: ev.end?.dateTime || ev.end?.date || timeMin,
        htmlLink: ev.htmlLink,
        meetUri: ev.hangoutLink || videoEntry,
        attendeesCount: ev.attendees?.length || 0,
        status: ev.status,
        organizerEmail: ev.organizer?.email,
      };
    });

  return {
    busyIntervals,
    upcomingEvents,
    timeZone: eventsData.timeZone || timeZone,
  };
}

export async function createGoogleCalendarInterviewEvent(params: {
  accessToken: string;
  interview: ScheduledInterview;
  attendeeEmails?: string[];
  sendUpdates?: 'all' | 'externalOnly' | 'none';
  attachMeetConference?: boolean;
}): Promise<CreatedGoogleCalendarEvent> {
  if (!params.accessToken) {
    throw new GoogleWorkspaceAuthError(
      'Please connect your Google account to create a Google Calendar event.'
    );
  }

  const { interview } = params;
  const timeZone = extractIanaTimezone(interview.timezone);
  const startDateTime = `${interview.dateStr}T${interview.startTime}:00`;
  const endDateTime = `${interview.dateStr}T${interview.endTime}:00`;

  const attendeeList = Array.from(
    new Set(
      [interview.candidateEmail, ...(params.attendeeEmails || [])]
        .map((e) => (e || '').trim())
        .filter((e) => isValidEmail(e) && !e.endsWith('@anthropictech.io'))
    )
  ).map((email) => ({ email }));

  const shouldProvisionCalendarMeet =
    params.attachMeetConference !== false &&
    interview.format === 'video_meet' &&
    !interview.isRealGoogleMeetSpace;

  const summary = `Interview: ${interview.roundName} — ${interview.candidateName} (${interview.companyName})`;
  const descriptionLines = [
    `Candidate: ${interview.candidateName} (${interview.candidateId})`,
    `Role: ${interview.jobTitle} at ${interview.companyName}`,
    `Round: ${interview.roundName} (${interview.durationMinutes} minutes)`,
    `Panel: ${interview.panelInterviewerNames.join(', ')}`,
    interview.meetingLink ? `Meeting Link: ${interview.meetingLink}` : '',
    interview.zoomMeetingId
      ? `Zoom ID: ${interview.zoomMeetingId}${
          interview.zoomPasscode ? ` | Passcode: ${interview.zoomPasscode}` : ''
        }`
      : '',
  ].filter(Boolean);

  const bodyPayload: Record<string, unknown> = {
    summary,
    description: descriptionLines.join('\n'),
    location: interview.meetingLink || undefined,
    start: {
      dateTime: startDateTime,
      timeZone,
    },
    end: {
      dateTime: endDateTime,
      timeZone,
    },
    ...(attendeeList.length > 0 ? { attendees: attendeeList } : {}),
    reminders: {
      useDefault: false,
      overrides: [
        { method: 'email', minutes: 24 * 60 },
        { method: 'popup', minutes: 15 },
      ],
    },
  };

  if (shouldProvisionCalendarMeet) {
    bodyPayload.conferenceData = {
      createRequest: {
        requestId: `recruiter-meet-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        conferenceSolutionKey: { type: 'hangoutsMeet' },
      },
    };
  }

  const sendUpdates = params.sendUpdates || (attendeeList.length > 0 ? 'all' : 'none');
  const query = new URLSearchParams({
    sendUpdates,
    ...(shouldProvisionCalendarMeet ? { conferenceDataVersion: '1' } : {}),
  });

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${query.toString()}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(bodyPayload),
    }
  );

  if (!res.ok) {
    await parseGoogleApiError(res, 'Failed to create Google Calendar event');
  }

  const data = (await res.json()) as {
    id?: string;
    htmlLink?: string;
    hangoutLink?: string;
    summary?: string;
    conferenceData?: {
      entryPoints?: Array<{ entryPointType?: string; uri?: string }>;
    };
    start?: { dateTime?: string };
    end?: { dateTime?: string };
  };

  if (!data.id || !data.htmlLink) {
    throw new Error('Google Calendar API returned an incomplete event response.');
  }

  const meetEntryUri = data.conferenceData?.entryPoints?.find(
    (ep) => ep.entryPointType === 'video' && ep.uri
  )?.uri;

  return {
    eventId: data.id,
    htmlLink: data.htmlLink,
    meetUri: data.hangoutLink || meetEntryUri || (interview.isRealGoogleMeetSpace ? interview.meetingLink : undefined),
    summary: data.summary || summary,
    startIso: data.start?.dateTime || startDateTime,
    endIso: data.end?.dateTime || endDateTime,
  };
}

export async function updateGoogleCalendarEvent(params: {
  accessToken: string;
  eventId: string;
  dateStr: string;
  startTime: string;
  endTime: string;
  timezone?: string;
  summary?: string;
  description?: string;
  location?: string;
  sendUpdates?: 'all' | 'externalOnly' | 'none';
}): Promise<{ id: string; htmlLink?: string }> {
  if (!params.accessToken) {
    throw new GoogleWorkspaceAuthError(
      'Please connect your Google account to reschedule this Calendar event.'
    );
  }

  const timeZone = extractIanaTimezone(params.timezone);
  const query = new URLSearchParams({
    sendUpdates: params.sendUpdates || 'all',
  });

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(
      params.eventId
    )}?${query.toString()}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...(params.summary ? { summary: params.summary } : {}),
        ...(params.description ? { description: params.description } : {}),
        ...(params.location ? { location: params.location } : {}),
        start: {
          dateTime: `${params.dateStr}T${params.startTime}:00`,
          timeZone,
        },
        end: {
          dateTime: `${params.dateStr}T${params.endTime}:00`,
          timeZone,
        },
      }),
    }
  );

  if (!res.ok) {
    await parseGoogleApiError(res, 'Failed to update Google Calendar event');
  }

  const data = (await res.json()) as { id: string; htmlLink?: string };
  return data;
}

export async function deleteGoogleCalendarEvent(params: {
  accessToken: string;
  eventId: string;
  sendUpdates?: 'all' | 'externalOnly' | 'none';
}): Promise<void> {
  if (!params.accessToken) {
    throw new GoogleWorkspaceAuthError(
      'Please connect your Google account to cancel this Calendar event.'
    );
  }

  const query = new URLSearchParams({
    sendUpdates: params.sendUpdates || 'all',
  });

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(
      params.eventId
    )}?${query.toString()}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
      },
    }
  );

  if (!res.ok && res.status !== 404 && res.status !== 410) {
    await parseGoogleApiError(res, 'Failed to delete Google Calendar event');
  }
}
