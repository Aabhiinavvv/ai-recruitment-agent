import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Plus,
  Scale,
  Sparkles,
  Unlock,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  Candidate,
  CandidatePanelConsensusState,
  HumanPanelScorecard,
  LockedPanelDecision,
  PanelCompetencyKey,
  PanelScorecardRecommendation,
  PanelSeatInvite,
} from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useCompany } from '../contexts/CompanyContext';
import {
  computePanelAlignmentMatrix,
  createInitialPanelConsensusState,
  PANEL_COMPETENCIES,
  requestPanelDebriefApi,
} from '../services/panelConsensusApi';

interface PanelConsensusPanelProps {
  candidate: Candidate;
  targetRole?: string;
  compact?: boolean;
  canLockDecision?: boolean;
  onSavePanelConsensus?: (
    candidateId: string,
    nextState: CandidatePanelConsensusState,
    decisionAction?: {
      outcome: LockedPanelDecision['outcome'];
      rationale: string;
    }
  ) => void;
  onAppendAudit?: (actor: string, action: string, subject: string) => void;
}

const REC_OPTIONS: PanelScorecardRecommendation[] = [
  'Strong Hire',
  'Hire',
  'Lean Hire',
  'No Hire',
];

const REC_STYLES: Record<PanelScorecardRecommendation, string> = {
  'Strong Hire': 'bg-emerald-100 text-emerald-900 border-emerald-300',
  Hire: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'Lean Hire': 'bg-amber-50 text-amber-900 border-amber-200',
  'No Hire': 'bg-rose-50 text-rose-800 border-rose-200',
};

const DEFAULT_RATINGS: Record<PanelCompetencyKey, number> = {
  systemDesign: 3,
  codingExecution: 3,
  technicalDepth: 3,
  ownershipLeadership: 3,
  communication: 3,
};

export const PanelConsensusPanel: React.FC<PanelConsensusPanelProps> = ({
  candidate,
  targetRole,
  compact = false,
  canLockDecision = true,
  onSavePanelConsensus,
  onAppendAudit,
}) => {
  const { user } = useAuth();
  const { members, activeMembership } = useCompany();

  const companySeats = useMemo<PanelSeatInvite[]>(() => {
    const active = members.filter((m) => m.status === 'active').slice(0, 6);
    if (active.length >= 2) {
      return active.map((m) => ({
        seatId: m.uid,
        name: m.displayName || m.email.split('@')[0],
        email: m.email,
        roleLabel:
          m.role === 'admin'
            ? 'Hiring Manager'
            : m.role === 'recruiter'
              ? 'Recruiter'
              : 'Engineer',
      }));
    }
    return [
      {
        seatId: user?.uid || 'seat-recruiter',
        name: activeMembership?.displayName || user?.displayName || 'Recruiter',
        email: user?.email || undefined,
        roleLabel: 'Recruiter',
      },
      { seatId: 'seat-engineer', name: 'Engineer Reviewer', roleLabel: 'Engineer' },
      { seatId: 'seat-hm', name: 'Hiring Manager', roleLabel: 'Hiring Manager' },
    ];
  }, [members, user, activeMembership]);

  const panelState: CandidatePanelConsensusState = useMemo(() => {
    if (candidate.panel_consensus) return candidate.panel_consensus;
    return createInitialPanelConsensusState(companySeats);
  }, [candidate.panel_consensus, companySeats]);

  const [selectedSeatId, setSelectedSeatId] = useState<string>(
    () => activeMembership?.uid || user?.uid || panelState.invitedSeats[0]?.seatId || 'seat-recruiter'
  );
  const [newSeatName, setNewSeatName] = useState('');
  const [newSeatRole, setNewSeatRole] = useState('Engineer');
  const [showAddSeat, setShowAddSeat] = useState(false);

  const [ratings, setRatings] = useState<Record<PanelCompetencyKey, number>>({
    ...DEFAULT_RATINGS,
  });
  const [recommendation, setRecommendation] = useState<PanelScorecardRecommendation>('Hire');
  const [confidence, setConfidence] = useState<'low' | 'medium' | 'high'>('medium');
  const [strengthEvidence, setStrengthEvidence] = useState('');
  const [concernEvidence, setConcernEvidence] = useState('');

  const [isGeneratingDebrief, setIsGeneratingDebrief] = useState(false);
  const [debriefError, setDebriefError] = useState<string | null>(null);
  const [copiedAgenda, setCopiedAgenda] = useState(false);

  const [decisionOutcome, setDecisionOutcome] = useState<LockedPanelDecision['outcome']>('Hire');
  const [decisionRationale, setDecisionRationale] = useState('');
  const [decisionDissent, setDecisionDissent] = useState('');
  const [decisionError, setDecisionError] = useState<string | null>(null);

  const currentSeat =
    panelState.invitedSeats.find((s) => s.seatId === selectedSeatId) ||
    panelState.invitedSeats[0] || {
      seatId: 'seat-self',
      name: activeMembership?.displayName || user?.displayName || 'Interviewer',
      roleLabel: 'Interviewer',
    };

  const myExistingScorecard = panelState.scorecards.find(
    (s) => s.reviewerId === currentSeat.seatId
  );

  // Blind voting rule: hide other teammates' scores until current seat submits OR chair explicitly unlocks OR final decision is locked
  const isScoresRevealed =
    !panelState.blindModeEnabled ||
    Boolean(panelState.chairUnlockedAt) ||
    Boolean(panelState.finalDecision?.locked) ||
    Boolean(myExistingScorecard);

  const matrix = useMemo(
    () => computePanelAlignmentMatrix(panelState.scorecards),
    [panelState.scorecards]
  );

  const persist = (
    next: CandidatePanelConsensusState,
    decisionAction?: { outcome: LockedPanelDecision['outcome']; rationale: string }
  ) => {
    onSavePanelConsensus?.(candidate.candidate_id, next, decisionAction);
  };

  const handleLoadSeat = (seatId: string) => {
    setSelectedSeatId(seatId);
    const existing = panelState.scorecards.find((s) => s.reviewerId === seatId);
    if (existing) {
      setRatings({ ...existing.ratings });
      setRecommendation(existing.recommendation);
      setConfidence(existing.confidence);
      setStrengthEvidence(existing.strengthEvidence);
      setConcernEvidence(existing.concernEvidence);
    } else {
      setRatings({ ...DEFAULT_RATINGS });
      setRecommendation('Hire');
      setConfidence('medium');
      setStrengthEvidence('');
      setConcernEvidence('');
    }
  };

  const handleAddSeat = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = newSeatName.trim().slice(0, 60);
    if (!cleanedName) return;
    const seatId = `seat-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const nextSeat: PanelSeatInvite = {
      seatId,
      name: cleanedName,
      roleLabel: newSeatRole,
    };
    const nextSeats = [...panelState.invitedSeats, nextSeat].slice(0, 8);
    persist({
      ...panelState,
      invitedSeats: nextSeats,
      expectedPanelSize: Math.max(panelState.expectedPanelSize, nextSeats.length),
      updatedAt: new Date().toISOString(),
    });
    setSelectedSeatId(seatId);
    setRatings({ ...DEFAULT_RATINGS });
    setStrengthEvidence('');
    setConcernEvidence('');
    setNewSeatName('');
    setShowAddSeat(false);
  };

  const handleSubmitScorecard = (e: React.FormEvent) => {
    e.preventDefault();
    if (panelState.finalDecision?.locked) return;

    const now = new Date().toISOString();
    const entry: HumanPanelScorecard = {
      id: myExistingScorecard?.id || `sc-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      reviewerId: currentSeat.seatId,
      reviewerName: currentSeat.name,
      reviewerEmail: currentSeat.email,
      reviewerRoleLabel: currentSeat.roleLabel,
      ratings: { ...ratings },
      recommendation,
      confidence,
      strengthEvidence: strengthEvidence.trim().slice(0, 500),
      concernEvidence: concernEvidence.trim().slice(0, 500),
      submittedAt: now,
    };

    const nextScorecards = myExistingScorecard
      ? panelState.scorecards.map((s) => (s.reviewerId === currentSeat.seatId ? entry : s))
      : [...panelState.scorecards, entry];

    const nextState: CandidatePanelConsensusState = {
      ...panelState,
      scorecards: nextScorecards,
      updatedAt: now,
    };
    persist(nextState);
    onAppendAudit?.(
      `${currentSeat.name} (${currentSeat.roleLabel})`,
      `Submitted blind panel scorecard (${recommendation})`,
      `${candidate.name} (${candidate.candidate_id})`
    );
  };

  const handleUnlockReveal = () => {
    if (!canLockDecision) return;
    const now = new Date().toISOString();
    persist({
      ...panelState,
      chairUnlockedAt: now,
      updatedAt: now,
    });
    onAppendAudit?.(
      activeMembership?.displayName || user?.displayName || 'Hiring Chair',
      'Unlocked blind panel scores for calibration debrief',
      `${candidate.name} (${candidate.candidate_id})`
    );
  };

  const handleGenerateDebrief = async () => {
    if (panelState.scorecards.length < 2 || isGeneratingDebrief) return;
    setIsGeneratingDebrief(true);
    setDebriefError(null);
    try {
      const debrief = await requestPanelDebriefApi({
        candidateName: candidate.name,
        targetRole: targetRole || candidate.role || 'Software Engineer',
        scorecards: panelState.scorecards,
      });
      persist({
        ...panelState,
        chairUnlockedAt: panelState.chairUnlockedAt || new Date().toISOString(),
        debrief,
        updatedAt: new Date().toISOString(),
      });
      onAppendAudit?.(
        'Panel Debrief Resolver',
        `Generated 3 disagreement questions for 10-min debrief (${matrix.consensusLabel})`,
        `${candidate.name} (${candidate.candidate_id})`
      );
    } catch (err: unknown) {
      setDebriefError(
        err instanceof Error ? err.message : 'Failed to generate debrief questions.'
      );
    } finally {
      setIsGeneratingDebrief(false);
    }
  };

  const handleCopyAgenda = () => {
    if (!panelState.debrief) return;
    const lines = [
      `10-Min Panel Debrief Agenda — ${candidate.name} (${targetRole || candidate.role})`,
      `Alignment: ${matrix.consensusLabel} (${matrix.alignmentPercent}%)`,
      panelState.debrief.alignmentSummary,
      '',
      ...panelState.debrief.questions.map(
        (q, i) =>
          `${i + 1}. [${q.timeBoxMinutes}m · ${q.competencyLabel}] ${q.gapSummary}\n   Q: ${q.question}\n   Why it matters: ${q.whyItMatters}`
      ),
    ];
    navigator.clipboard?.writeText(lines.join('\n')).catch(() => {});
    setCopiedAgenda(true);
    setTimeout(() => setCopiedAgenda(false), 2200);
  };

  const handleLockFinalDecision = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canLockDecision) {
      setDecisionError('Only a Hiring Manager, Recruiter, or Admin can lock the final decision.');
      return;
    }
    const cleanRationale = decisionRationale.trim();
    if (cleanRationale.length < 10) {
      setDecisionError('Add a concise decision rationale (at least 10 characters) before locking.');
      return;
    }
    setDecisionError(null);
    const now = new Date().toISOString();
    const actor = activeMembership?.displayName || user?.displayName || user?.email || 'Hiring Chair';
    const actorRole = activeMembership?.role || 'admin';
    const finalDecision: LockedPanelDecision = {
      outcome: decisionOutcome,
      decidedBy: actor,
      decidedByRole: actorRole,
      decidedAt: now,
      rationale: cleanRationale.slice(0, 600),
      dissentNoted: decisionDissent.trim().slice(0, 320) || undefined,
      locked: true,
    };
    persist(
      {
        ...panelState,
        chairUnlockedAt: panelState.chairUnlockedAt || now,
        finalDecision,
        updatedAt: now,
      },
      { outcome: decisionOutcome, rationale: cleanRationale.slice(0, 600) }
    );
    onAppendAudit?.(
      actor,
      `Locked final panel decision: ${decisionOutcome}`,
      `${candidate.name} (${candidate.candidate_id})`
    );
  };

  const handleReopenDecision = () => {
    if (!canLockDecision) return;
    persist({
      ...panelState,
      finalDecision: null,
      updatedAt: new Date().toISOString(),
    });
    onAppendAudit?.(
      activeMembership?.displayName || user?.displayName || 'Hiring Chair',
      'Re-opened locked panel decision',
      `${candidate.name} (${candidate.candidate_id})`
    );
  };

  const isLocked = Boolean(panelState.finalDecision?.locked);

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
      {/* Header */}
      <div className={`${compact ? 'px-4 py-3' : 'px-5 py-4'} bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0 mt-0.5">
            <Users className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-xs font-bold text-slate-900">
                Multi-Human Blind Panel Consensus &amp; Disagreement Resolver
              </h4>
              {isLocked && panelState.finalDecision ? (
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border inline-flex items-center gap-1 ${
                    panelState.finalDecision.outcome === 'Hire'
                      ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                      : panelState.finalDecision.outcome === 'No-Hire'
                        ? 'bg-rose-100 text-rose-900 border-rose-300'
                        : 'bg-amber-100 text-amber-900 border-amber-300'
                  }`}
                >
                  <Lock className="w-3 h-3" />
                  <span>LOCKED: {panelState.finalDecision.outcome}</span>
                </span>
              ) : (
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border inline-flex items-center gap-1 ${
                    isScoresRevealed
                      ? matrix.isSplitRecommendation || matrix.disagreementCount > 0
                        ? 'bg-rose-50 text-rose-800 border-rose-200'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                  }`}
                >
                  {isScoresRevealed ? (
                    <Eye className="w-3 h-3" />
                  ) : (
                    <EyeOff className="w-3 h-3" />
                  )}
                  <span>
                    {isScoresRevealed
                      ? `${matrix.consensusLabel} · ${panelState.scorecards.length} submitted`
                      : `Blind Voting · ${panelState.scorecards.length}/${panelState.invitedSeats.length} sealed`}
                  </span>
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Eliminates anchoring bias — teammates submit independently before seeing scores, surface exact score gaps, and lock the final decision.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isScoresRevealed && canLockDecision && panelState.scorecards.length > 0 && (
            <button
              type="button"
              onClick={handleUnlockReveal}
              className="px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-800 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>Unlock &amp; Reveal</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddSeat((prev) => !prev)}
            disabled={isLocked}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Add Panelist</span>
          </button>
        </div>
      </div>

      <div className={`${compact ? 'p-4' : 'p-5'} space-y-5`}>
        {/* Locked Final Decision Banner */}
        {isLocked && panelState.finalDecision && (
          <div
            className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
              panelState.finalDecision.outcome === 'Hire'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : panelState.finalDecision.outcome === 'No-Hire'
                  ? 'bg-rose-50 border-rose-200 text-rose-950'
                  : 'bg-amber-50 border-amber-200 text-amber-950'
            }`}
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-extrabold">
                <Lock className="w-4 h-4" />
                <span>Final Committee Decision Locked: {panelState.finalDecision.outcome}</span>
              </div>
              <p className="text-xs leading-relaxed">{panelState.finalDecision.rationale}</p>
              {panelState.finalDecision.dissentNoted && (
                <p className="text-[11px] opacity-85">
                  <strong>Dissenting view noted:</strong> {panelState.finalDecision.dissentNoted}
                </p>
              )}
              <p className="text-[10px] opacity-75">
                Decided by {panelState.finalDecision.decidedBy} ({panelState.finalDecision.decidedByRole}) on{' '}
                {new Date(panelState.finalDecision.decidedAt).toLocaleString()}
              </p>
            </div>
            {canLockDecision && (
              <button
                type="button"
                onClick={handleReopenDecision}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
              >
                Re-open
              </button>
            )}
          </div>
        )}

        {/* Add Panelist Mini Form */}
        {showAddSeat && !isLocked && (
          <form
            onSubmit={handleAddSeat}
            className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              value={newSeatName}
              onChange={(e) => setNewSeatName(e.target.value)}
              placeholder="Teammate name (e.g. Priya Nair)"
              maxLength={60}
              className="flex-1 min-w-[160px] text-xs px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
            <select
              value={newSeatRole}
              onChange={(e) => setNewSeatRole(e.target.value)}
              className="text-xs px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-800"
            >
              <option value="Recruiter">Recruiter</option>
              <option value="Engineer">Engineer</option>
              <option value="Hiring Manager">Hiring Manager</option>
              <option value="Bar Raiser">Bar Raiser</option>
            </select>
            <button
              type="submit"
              className="px-3 py-1.5 bg-[#6743ee] hover:bg-[#5637d2] text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </form>
        )}

        {/* Seat Selector Pills */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-slate-700">
              Panel Seats (select your seat to submit blind scorecard):
            </span>
            <span className="text-[10px] text-slate-500 font-semibold">
              {panelState.scorecards.length} of {panelState.invitedSeats.length} submitted
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {panelState.invitedSeats.map((seat) => {
              const sc = panelState.scorecards.find((s) => s.reviewerId === seat.seatId);
              const isSelected = seat.seatId === currentSeat.seatId;
              return (
                <button
                  key={seat.seatId}
                  type="button"
                  onClick={() => handleLoadSeat(seat.seatId)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : sc
                        ? 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {sc ? (
                    <CheckCircle2
                      className={`w-3.5 h-3.5 ${isSelected ? 'text-emerald-200' : 'text-emerald-600'}`}
                    />
                  ) : (
                    <span
                      className={`w-2 h-2 rounded-full ${isSelected ? 'bg-indigo-200' : 'bg-slate-300'}`}
                    />
                  )}
                  <span>{seat.name}</span>
                  <span className={`text-[10px] ${isSelected ? 'text-indigo-200' : 'text-slate-500'}`}>
                    ({seat.roleLabel})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Blind Independent Scorecard Form */}
        {!isLocked && (
          <form
            onSubmit={handleSubmitScorecard}
            className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h5 className="text-xs font-bold text-slate-900">
                  {myExistingScorecard ? 'Update Blind Scorecard' : 'Submit Blind Scorecard'} —{' '}
                  {currentSeat.name} ({currentSeat.roleLabel})
                </h5>
                <p className="text-[11px] text-slate-500">
                  {!isScoresRevealed
                    ? 'Other teammates’ ratings are sealed until you submit yours.'
                    : 'Independent ratings captured. Panel scores are now unlocked.'}
                </p>
              </div>
              {!isScoresRevealed && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
                  <EyeOff className="w-3 h-3" />
                  <span>Anti-Anchoring Blind Mode</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {PANEL_COMPETENCIES.map((comp) => (
                <div
                  key={comp.key}
                  className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-800">{comp.label}</span>
                    <span className="text-[11px] font-extrabold text-indigo-700 tabular-nums">
                      {ratings[comp.key]}/5
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500">{comp.hint}</p>
                  <div className="grid grid-cols-5 gap-1 pt-0.5">
                    {[1, 2, 3, 4, 5].map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setRatings((prev) => ({ ...prev, [comp.key]: val }))}
                        className={`py-1 rounded text-[11px] font-bold border cursor-pointer transition-colors ${
                          ratings[comp.key] === val
                            ? val >= 4
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : val === 3
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-rose-600 text-white border-rose-600'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {val}
                      </button>
                    ))}
                  </div>
                </div>
              ))}

              {/* Recommendation & Confidence */}
              <div className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-2">
                <span className="text-[11px] font-bold text-slate-800 block">
                  Independent Verdict
                </span>
                <div className="grid grid-cols-2 gap-1">
                  {REC_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setRecommendation(opt)}
                      className={`py-1 px-1.5 rounded text-[10px] font-bold border cursor-pointer transition-colors ${
                        recommendation === opt
                          ? REC_STYLES[opt] + ' ring-1 ring-offset-1 ring-indigo-500'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between pt-1 text-[10px]">
                  <span className="font-semibold text-slate-600">Confidence:</span>
                  <div className="inline-flex rounded-md border border-slate-200 overflow-hidden">
                    {(['low', 'medium', 'high'] as const).map((level) => (
                      <button
                        key={level}
                        type="button"
                        onClick={() => setConfidence(level)}
                        className={`px-2 py-0.5 capitalize font-semibold cursor-pointer ${
                          confidence === level
                            ? 'bg-slate-900 text-white'
                            : 'bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {level}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                  Strongest Evidence Observed
                </label>
                <textarea
                  value={strengthEvidence}
                  onChange={(e) => setStrengthEvidence(e.target.value)}
                  rows={2}
                  maxLength={500}
                  placeholder="Specific example, architecture choice, or code quality signal..."
                  className="w-full text-xs p-2 bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                  Biggest Risk / Concern Observed
                </label>
                <textarea
                  value={concernEvidence}
                  onChange={(e) => setConcernEvidence(e.target.value)}
                  rows={2}
                  maxLength={500}
                  placeholder="Where did depth break down or need follow-up verification?"
                  className="w-full text-xs p-2 bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-end">
              <button
                type="submit"
                className="px-4 py-2 bg-[#6743ee] hover:bg-[#5637d2] text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {myExistingScorecard ? 'Update My Scorecard' : 'Submit Blind Scorecard & Reveal'}
                </span>
              </button>
            </div>
          </form>
        )}

        {/* Panel Alignment Matrix */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Scale className="w-4 h-4 text-indigo-600" />
              <h5 className="text-xs font-bold text-slate-900">Panel Alignment Matrix</h5>
              {isScoresRevealed && panelState.scorecards.length > 0 && (
                <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200 tabular-nums">
                  Avg {matrix.overallAvg}/5 · {matrix.alignmentPercent}% aligned
                </span>
              )}
            </div>

            {isScoresRevealed && panelState.scorecards.length >= 2 && (
              <button
                type="button"
                onClick={() => void handleGenerateDebrief()}
                disabled={isGeneratingDebrief}
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {isGeneratingDebrief ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Resolving Gaps...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {panelState.debrief
                        ? 'Regenerate 3 Debrief Questions'
                        : 'Generate 3 Debrief Questions (10 min)'}
                    </span>
                  </>
                )}
              </button>
            )}
          </div>

          {panelState.scorecards.length === 0 ? (
            <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-center text-xs text-slate-500">
              No independent scorecards submitted yet. Submit your seat&apos;s blind scorecard above to start the consensus matrix.
            </div>
          ) : !isScoresRevealed ? (
            <div className="p-5 rounded-xl bg-indigo-50/60 border border-indigo-200 text-center space-y-2">
              <EyeOff className="w-5 h-5 text-indigo-600 mx-auto" />
              <p className="text-xs font-bold text-indigo-950">
                {panelState.scorecards.length} Blind Scorecard(s) Sealed to Prevent Anchoring Bias
              </p>
              <p className="text-[11px] text-indigo-800">
                Submit your independent ratings for <strong>{currentSeat.name}</strong> to reveal teammate scores and highlight exact disagreements.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-3">Competency</th>
                    {panelState.scorecards.map((sc) => (
                      <th key={sc.id} className="py-2.5 px-3 text-center">
                        <div className="text-slate-800 normal-case text-[11px] font-bold">
                          {sc.reviewerName}
                        </div>
                        <div className="font-normal text-[10px] text-slate-500">
                          {sc.reviewerRoleLabel}
                        </div>
                      </th>
                    ))}
                    <th className="py-2.5 px-3 text-center">Avg</th>
                    <th className="py-2.5 px-3 text-center">Gap (Δ)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {matrix.rows.map((row) => (
                    <tr
                      key={row.key}
                      className={
                        row.isSevere
                          ? 'bg-rose-50/60'
                          : row.isDisagreement
                            ? 'bg-amber-50/50'
                            : 'bg-white'
                      }
                    >
                      <td className="py-2.5 px-3 font-semibold text-slate-900">
                        <span>{row.label}</span>
                        {row.isDisagreement && (
                          <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200 text-[9px] font-bold">
                            {row.max} vs {row.min}
                          </span>
                        )}
                      </td>
                      {panelState.scorecards.map((sc) => {
                        const val = sc.ratings[row.key];
                        return (
                          <td key={sc.id} className="py-2.5 px-3 text-center tabular-nums">
                            <span
                              className={`inline-flex items-center justify-center w-7 h-7 rounded-lg font-extrabold text-xs border ${
                                val >= 4
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : val === 3
                                    ? 'bg-slate-50 text-slate-800 border-slate-200'
                                    : 'bg-rose-50 text-rose-800 border-rose-200'
                              }`}
                            >
                              {val}
                            </span>
                          </td>
                        );
                      })}
                      <td className="py-2.5 px-3 text-center font-bold text-slate-800 tabular-nums">
                        {row.avg}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums">
                        {panelState.scorecards.length < 2 ? (
                          <span className="text-slate-400 text-[10px]">—</span>
                        ) : (
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              row.isSevere
                                ? 'bg-rose-100 text-rose-800 border-rose-300'
                                : row.isDisagreement
                                  ? 'bg-amber-100 text-amber-900 border-amber-300'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            Δ {row.spread}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {/* Overall Verdict Row */}
                  <tr className="bg-slate-50/90 border-t border-slate-200">
                    <td className="py-2.5 px-3 font-bold text-slate-900">Final Verdict</td>
                    {panelState.scorecards.map((sc) => (
                      <td key={sc.id} className="py-2.5 px-3 text-center">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-bold ${REC_STYLES[sc.recommendation]}`}
                        >
                          {sc.recommendation}
                        </span>
                      </td>
                    ))}
                    <td colSpan={2} className="py-2.5 px-3 text-center">
                      <span
                        className={`text-[10px] font-bold ${
                          matrix.isSplitRecommendation ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {matrix.consensusLabel}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {/* Reviewer Written Evidence Cards (revealed only) */}
          {isScoresRevealed && panelState.scorecards.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {panelState.scorecards.map((sc) => (
                <div
                  key={sc.id}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 truncate">
                      {sc.reviewerName} ({sc.reviewerRoleLabel})
                    </span>
                    <span className="text-[10px] text-slate-500 capitalize">
                      {sc.confidence} conf
                    </span>
                  </div>
                  {sc.strengthEvidence && (
                    <p className="text-emerald-900">
                      <strong>+:</strong> {sc.strengthEvidence}
                    </p>
                  )}
                  {sc.concernEvidence && (
                    <p className="text-rose-900">
                      <strong>–:</strong> {sc.concernEvidence}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Debrief Error */}
        {debriefError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <span>{debriefError}</span>
          </div>
        )}

        {/* Auto-Generated 3 Biggest Disagreement Questions (10-Min Debrief) */}
        {isScoresRevealed && panelState.debrief && (
          <div className="p-4 rounded-xl bg-indigo-50/50 border border-indigo-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h5 className="text-xs font-extrabold text-indigo-950 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-indigo-700" />
                  <span>10-Minute Debrief: Top 3 Disagreement Questions</span>
                </h5>
                <p className="text-[11px] text-indigo-900 mt-0.5">
                  {panelState.debrief.alignmentSummary}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyAgenda}
                className="px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-[10px] font-bold text-indigo-800 hover:bg-indigo-50 flex items-center gap-1 cursor-pointer shrink-0"
              >
                {copiedAgenda ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600" />
                    <span>Copied Agenda</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy Agenda</span>
                  </>
                )}
              </button>
            </div>

            <div className="space-y-2">
              {panelState.debrief.questions.map((q, idx) => (
                <div
                  key={q.id}
                  className="p-3 rounded-lg bg-white border border-indigo-100 space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-bold">
                    <div className="flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800">
                        #{idx + 1} · {q.competencyLabel}
                      </span>
                      <span className="text-rose-700">{q.gapSummary}</span>
                    </div>
                    <span className="text-slate-600 font-mono">{q.timeBoxMinutes} min</span>
                  </div>
                  <p className="text-xs font-semibold text-slate-900 leading-relaxed">{q.question}</p>
                  <p className="text-[11px] text-slate-600">{q.whyItMatters}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Lock Final Decision Panel */}
        {!isLocked && isScoresRevealed && panelState.scorecards.length > 0 && (
          <form
            onSubmit={handleLockFinalDecision}
            className="p-4 rounded-xl bg-slate-900 text-white space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-emerald-300" />
                <h5 className="text-xs font-bold">Lock Final Hiring Decision</h5>
              </div>
              <div className="inline-flex rounded-lg bg-slate-800 p-0.5 border border-slate-700 text-[11px] font-bold">
                {(['Hire', 'Hold / Extra Round', 'No-Hire'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setDecisionOutcome(opt)}
                    className={`px-3 py-1 rounded-md cursor-pointer transition-colors ${
                      decisionOutcome === opt
                        ? opt === 'Hire'
                          ? 'bg-emerald-600 text-white'
                          : opt === 'No-Hire'
                            ? 'bg-rose-600 text-white'
                            : 'bg-amber-600 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={decisionRationale}
                onChange={(e) => setDecisionRationale(e.target.value)}
                placeholder="Final committee rationale (required to lock)..."
                maxLength={600}
                className="w-full text-xs px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-400"
              />
              <input
                type="text"
                value={decisionDissent}
                onChange={(e) => setDecisionDissent(e.target.value)}
                placeholder="Optional dissenting note or follow-up risk..."
                maxLength={320}
                className="w-full text-xs px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-400"
              />
            </div>

            {decisionError && (
              <p className="text-[11px] text-rose-300 font-semibold">{decisionError}</p>
            )}

            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] text-slate-400">
                Locking syncs candidate stage &amp; writes an immutable audit log entry.
              </span>
              <button
                type="submit"
                disabled={!canLockDecision}
                className="px-4 py-2 bg-emerald-500 hover:bg-emerald-600 disabled:bg-slate-600 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Lock {decisionOutcome} Decision</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
