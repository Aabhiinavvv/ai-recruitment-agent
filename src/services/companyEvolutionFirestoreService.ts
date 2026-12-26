import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import type { AgentEvolutionState } from '../types';

function cleanUndefined<T>(val: T): T {
  if (val === null || val === undefined) return null as unknown as T;
  if (typeof val === 'number') return (Number.isFinite(val) ? val : 0) as unknown as T;
  if (typeof val !== 'object') return val;
  if (Array.isArray(val)) {
    return val.filter((x) => x !== undefined).map((x) => cleanUndefined(x)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (v === undefined) continue;
    out[k] = cleanUndefined(v);
  }
  return out as T;
}

export async function loadCompanyAgentEvolution(
  companyId: string
): Promise<AgentEvolutionState | null> {
  const path = `companies/${companyId}/agentEvolution/current`;
  try {
    const snap = await getDoc(doc(db, 'companies', companyId, 'agentEvolution', 'current'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      companyId: d.companyId,
      mode: d.mode === 'adaptive_auto' ? 'adaptive_auto' : 'human_gated',
      activeGeneration: Number(d.activeGeneration) || 1,
      activeWeights: d.activeWeights,
      stageRecommendationThreshold: Number(d.stageRecommendationThreshold) || 75,
      experienceCurveBoost: Number(d.experienceCurveBoost) || 1,
      evolvedPromptDirectives: Array.isArray(d.evolvedPromptDirectives)
        ? d.evolvedPromptDirectives
        : [],
      learnedSkillAliases: Array.isArray(d.learnedSkillAliases) ? d.learnedSkillAliases : [],
      generations: Array.isArray(d.generations) ? d.generations : [],
      outcomeSignalsCount: Number(d.outcomeSignalsCount) || 0,
      lastEvolvedAt: d.lastEvolvedAt || null,
      lastAutoTriggeredAt: null,
      totalCyclesRun: Number(d.totalCyclesRun) || 0,
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveCompanyAgentEvolution(
  companyId: string,
  userUid: string,
  state: AgentEvolutionState
): Promise<void> {
  const path = `companies/${companyId}/agentEvolution/current`;
  const ref = doc(db, 'companies', companyId, 'agentEvolution', 'current');
  const clampedThreshold = Math.max(58, Math.min(90, Math.round(state.stageRecommendationThreshold || 75)));
  const clampedBoost = Math.max(0.5, Math.min(2.0, Number(state.experienceCurveBoost) || 1));

  const mutableFields = cleanUndefined({
    mode: state.mode === 'adaptive_auto' ? 'adaptive_auto' : 'human_gated',
    activeGeneration: Math.max(1, Math.min(10000, Math.round(state.activeGeneration || 1))),
    activeWeights: state.activeWeights,
    stageRecommendationThreshold: clampedThreshold,
    experienceCurveBoost: clampedBoost,
    evolvedPromptDirectives: (state.evolvedPromptDirectives || []).slice(0, 10),
    learnedSkillAliases: (state.learnedSkillAliases || []).slice(0, 25),
    generations: (state.generations || []).slice(0, 20),
    outcomeSignalsCount: Math.max(0, Math.min(100000, Math.round(state.outcomeSignalsCount || 0))),
    totalCyclesRun: Math.max(0, Math.min(100000, Math.round(state.totalCyclesRun || 0))),
    lastEvolvedAt: state.lastEvolvedAt ? String(state.lastEvolvedAt).slice(0, 40) : null,
    updatedByUid: userUid,
    updatedAt: serverTimestamp(),
  });

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        companyId,
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, mutableFields);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
