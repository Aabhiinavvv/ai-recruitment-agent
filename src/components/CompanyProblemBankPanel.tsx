import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Play,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  CodingChallengeExample,
  CodingChallengeTestCase,
  CodingDifficulty,
  CodingProblemDomain,
  CompanyCustomProblem,
  HiringBrief,
} from '../types';
import {
  draftProblemWithAiApi,
  testRunProblemBankDraftApi,
} from '../services/companyProblemBankService';
import type { RealSandboxExecutionResult } from '../services/codeVerifierAgentApi';

interface CompanyProblemBankPanelProps {
  problems: CompanyCustomProblem[];
  brief?: HiringBrief | null;
  companyId: string | null;
  isLoading?: boolean;
  canManageBank?: boolean;
  onSaveProblem: (
    draft: Omit<
      CompanyCustomProblem,
      'problemId' | 'companyId' | 'createdByUid' | 'createdAt' | 'updatedAt'
    > & {
      problemId?: string;
      createdByUid?: string;
      createdAt?: string;
    }
  ) => Promise<CompanyCustomProblem>;
  onDeleteProblem: (problemId: string) => Promise<void>;
  onLaunchArenaWithProblem?: () => void;
}

const DOMAIN_OPTIONS: Array<{ value: CodingProblemDomain; label: string }> = [
  { value: 'data_science', label: 'Data Science & Statistics' },
  { value: 'ml_ai', label: 'Machine Learning & AI' },
  { value: 'backend_systems', label: 'Backend & Distributed' },
  { value: 'frontend_ui', label: 'Frontend & UI Systems' },
  { value: 'algorithms', label: 'Algorithms & Data Structures' },
];

const LEVEL_OPTIONS: Array<{ level: 1 | 2 | 3 | 4; difficulty: CodingDifficulty; defaultTime: number; defaultPoints: number }> = [
  { level: 1, difficulty: 'Easy', defaultTime: 420, defaultPoints: 100 },
  { level: 2, difficulty: 'Medium', defaultTime: 600, defaultPoints: 200 },
  { level: 3, difficulty: 'Hard', defaultTime: 840, defaultPoints: 350 },
  { level: 4, difficulty: 'Expert', defaultTime: 1080, defaultPoints: 500 },
];

function createBlankDraft(jobTitle: string): Omit<
  CompanyCustomProblem,
  'problemId' | 'companyId' | 'createdByUid' | 'createdAt' | 'updatedAt'
> & { problemId?: string } {
  return {
    jobTitle: jobTitle || 'All Roles',
    title: '',
    domain: 'data_science',
    difficulty: 'Medium',
    difficultyLevel: 2,
    timeLimitSec: 600,
    pointsWeight: 200,
    problemStatement: '',
    functionSignature: 'function solve(input: number[]): number[]',
    constraints: ['0 <= input.length <= 10^4'],
    examples: [{ input: '[1, 2, 3]', output: '[1, 2, 3]', explanation: 'Example walkthrough' }],
    starterTemplates: {
      typescript: 'function solve(input: number[]): number[] {\n  return input;\n}',
      javascript: 'function solve(input) {\n  return input;\n}',
    },
    referenceSolution: 'function solve(input: number[]): number[] {\n  return input;\n}',
    visibleTests: [
      {
        id: `vis-${Date.now()}`,
        description: 'Sample baseline case',
        input: '([1, 2, 3])',
        expected: '[1, 2, 3]',
        isHidden: false,
        runnerCode:
          'const actual = solve([1, 2, 3]); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, [1, 2, 3]) };',
      },
    ],
    hiddenTests: [
      {
        id: `hid-${Date.now()}`,
        description: 'Empty array boundary case',
        input: '([])',
        expected: '[]',
        isHidden: true,
        isEdgeCase: true,
        runnerCode:
          'const actual = solve([]); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, []) };',
      },
    ],
    interviewerHint: '',
    isActive: true,
  };
}

export const CompanyProblemBankPanel: React.FC<CompanyProblemBankPanelProps> = ({
  problems,
  brief,
  isLoading = false,
  canManageBank = true,
  onSaveProblem,
  onDeleteProblem,
  onLaunchArenaWithProblem,
}) => {
  const activeBriefTitle = brief?.job_title || 'All Roles';
  const [searchTerm, setSearchTerm] = useState('');
  const [domainFilter, setDomainFilter] = useState<'all' | CodingProblemDomain>('all');
  const [roleScopeFilter, setRoleScopeFilter] = useState<'all' | 'current_brief'>('all');

  const [selectedProblemId, setSelectedProblemId] = useState<string | null>(
    problems[0]?.problemId || null
  );
  const [draft, setDraft] = useState<
    Omit<
      CompanyCustomProblem,
      'problemId' | 'companyId' | 'createdByUid' | 'createdAt' | 'updatedAt'
    > & {
      problemId?: string;
      createdByUid?: string;
      createdAt?: string;
    }
  >(() => (problems[0] ? { ...problems[0] } : createBlankDraft(activeBriefTitle)));

  const [codeTab, setCodeTab] = useState<'reference' | 'typescript' | 'javascript'>('reference');
  const [testSuiteTab, setTestSuiteTab] = useState<'hidden' | 'visible'>('hidden');

  const [isSaving, setIsSaving] = useState(false);
  const [isDraftingAi, setIsDraftingAi] = useState(false);
  const [isTestingVm, setIsTestingVm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [vmExecution, setVmExecution] = useState<RealSandboxExecutionResult | null>(null);

  const filteredProblems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return problems.filter((p) => {
      if (domainFilter !== 'all' && p.domain !== domainFilter) return false;
      if (roleScopeFilter === 'current_brief' && brief?.job_title) {
        const pRole = p.jobTitle.trim().toLowerCase();
        const bRole = brief.job_title.trim().toLowerCase();
        if (pRole !== bRole && pRole !== 'all roles' && pRole !== '*') return false;
      }
      if (q) {
        const hay = `${p.title} ${p.jobTitle} ${p.domain} ${p.difficulty}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [problems, searchTerm, domainFilter, roleScopeFilter, brief?.job_title]);

  const handleSelectExisting = (prob: CompanyCustomProblem) => {
    setSelectedProblemId(prob.problemId);
    setDraft({
      ...prob,
      visibleTests: prob.visibleTests.map((t) => ({ ...t })),
      hiddenTests: prob.hiddenTests.map((t) => ({ ...t })),
      constraints: [...(prob.constraints || [])],
      examples: (prob.examples || []).map((ex) => ({ ...ex })),
      starterTemplates: { ...prob.starterTemplates },
    });
    setVmExecution(null);
    setStatusMessage(null);
  };

  const handleCreateNew = () => {
    setSelectedProblemId(null);
    setDraft(createBlankDraft(activeBriefTitle));
    setVmExecution(null);
    setStatusMessage(null);
  };

  const handleLevelChange = (levelNum: 1 | 2 | 3 | 4) => {
    const match = LEVEL_OPTIONS.find((o) => o.level === levelNum) || LEVEL_OPTIONS[1];
    setDraft((prev) => ({
      ...prev,
      difficultyLevel: match.level,
      difficulty: match.difficulty,
      timeLimitSec: match.defaultTime,
      pointsWeight: match.defaultPoints,
    }));
  };

  const handleAddTestCase = (isHidden: boolean) => {
    const fnMatch = draft.functionSignature.match(/function\s+([a-zA-Z0-9_]+)/);
    const fnName = fnMatch?.[1] || 'solve';
    const nextCase: CodingChallengeTestCase = {
      id: `${isHidden ? 'hid' : 'vis'}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      description: isHidden ? 'Hidden edge-case assertion' : 'Sample visible case',
      input: '([])',
      expected: '[]',
      isHidden,
      isEdgeCase: isHidden,
      runnerCode: `const actual = ${fnName}([]); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, []) };`,
    };
    setDraft((prev) => ({
      ...prev,
      visibleTests: isHidden ? prev.visibleTests : [...prev.visibleTests, nextCase],
      hiddenTests: isHidden ? [...prev.hiddenTests, nextCase] : prev.hiddenTests,
    }));
  };

  const updateTestCaseField = (
    isHidden: boolean,
    idx: number,
    patch: Partial<CodingChallengeTestCase>
  ) => {
    setDraft((prev) => {
      const list = isHidden ? [...prev.hiddenTests] : [...prev.visibleTests];
      if (!list[idx]) return prev;
      list[idx] = { ...list[idx], ...patch };
      return isHidden ? { ...prev, hiddenTests: list } : { ...prev, visibleTests: list };
    });
  };

  const removeTestCase = (isHidden: boolean, idx: number) => {
    setDraft((prev) => ({
      ...prev,
      visibleTests: isHidden
        ? prev.visibleTests
        : prev.visibleTests.filter((_, i) => i !== idx),
      hiddenTests: isHidden
        ? prev.hiddenTests.filter((_, i) => i !== idx)
        : prev.hiddenTests,
    }));
  };

  const handleDraftWithAi = async () => {
    setIsDraftingAi(true);
    setStatusMessage(null);
    setVmExecution(null);
    try {
      const aiProb = await draftProblemWithAiApi({
        targetRole: draft.jobTitle || activeBriefTitle,
        domain: draft.domain,
        difficultyLevel: draft.difficultyLevel,
      });
      const visible = aiProb.testCases.filter((t) => !t.isHidden);
      const hidden = aiProb.testCases.filter((t) => t.isHidden);
      setDraft((prev) => ({
        ...prev,
        title: aiProb.title,
        problemStatement: aiProb.problemStatement,
        functionSignature: aiProb.functionSignature,
        constraints: aiProb.constraints,
        examples: aiProb.examples,
        starterTemplates: aiProb.starterTemplates,
        referenceSolution: prev.referenceSolution || aiProb.starterTemplates.typescript,
        visibleTests: visible.length > 0 ? visible : aiProb.testCases.slice(0, 2),
        hiddenTests: hidden.length > 0 ? hidden : aiProb.testCases.slice(2),
        interviewerHint: aiProb.interviewerHint || '',
      }));
      setStatusMessage({
        type: 'success',
        text: 'Generated customizable draft from role & domain. Review starter code, add proprietary hidden edge cases, and save.',
      });
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to generate starter problem.',
      });
    } finally {
      setIsDraftingAi(false);
    }
  };

  const handleVerifyInVm = async () => {
    const codeToTest =
      draft.referenceSolution?.trim() || draft.starterTemplates.typescript.trim();
    if (!codeToTest) {
      setStatusMessage({
        type: 'error',
        text: 'Provide a Reference Solution (or TypeScript starter template) before running verification.',
      });
      return;
    }
    setIsTestingVm(true);
    setStatusMessage(null);
    try {
      const execution = await testRunProblemBankDraftApi({
        code: codeToTest,
        language: 'typescript',
        visibleTests: draft.visibleTests,
        hiddenTests: draft.hiddenTests,
      });
      setVmExecution(execution);
      setStatusMessage({
        type: execution.totalPassed === execution.totalTests && execution.totalTests > 0 ? 'success' : 'error',
        text: `VM Verification: ${execution.totalPassed}/${execution.totalTests} assertions passed in ${execution.executionTimeMs}ms.`,
      });
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'VM verification failed.',
      });
    } finally {
      setIsTestingVm(false);
    }
  };

  const handleSave = async () => {
    if (!canManageBank) return;
    if (!draft.title.trim() || !draft.problemStatement.trim()) {
      setStatusMessage({
        type: 'error',
        text: 'Problem title and statement are required before saving.',
      });
      return;
    }
    if (draft.visibleTests.length === 0 && draft.hiddenTests.length === 0) {
      setStatusMessage({
        type: 'error',
        text: 'Add at least one unit test case (visible or hidden edge case).',
      });
      return;
    }
    setIsSaving(true);
    setStatusMessage(null);
    try {
      const saved = await onSaveProblem(draft);
      setSelectedProblemId(saved.problemId);
      setDraft({ ...saved });
      setStatusMessage({
        type: 'success',
        text: `Saved "${saved.title}" (${saved.visibleTests.length} visible · ${saved.hiddenTests.length} hidden edge-case tests) for ${saved.jobTitle}.`,
      });
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save problem bank entry.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedProblemId || !canManageBank) return;
    setIsDeleting(true);
    setStatusMessage(null);
    try {
      await onDeleteProblem(selectedProblemId);
      const remaining = problems.filter((p) => p.problemId !== selectedProblemId);
      if (remaining[0]) {
        handleSelectExisting(remaining[0]);
      } else {
        handleCreateNew();
      }
      setStatusMessage({ type: 'success', text: 'Removed custom problem from company bank.' });
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to delete problem.',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const activeTestsList = testSuiteTab === 'hidden' ? draft.hiddenTests : draft.visibleTests;

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-slate-900">Proprietary Assessment Authoring</span>
            <span aria-hidden="true">&middot;</span>
            <span className="font-mono tabular-nums">{problems.length} saved challenges</span>
            <span aria-hidden="true">&middot;</span>
            <span>Active brief: {activeBriefTitle}</span>
          </div>
          <h3 className="text-base font-bold text-slate-900">
            Custom Company Problem Bank &amp; Hidden Test Suite
          </h3>
          <p className="text-xs text-slate-600 max-w-2xl">
            Author proprietary Coding and Data Science problems bound to specific job briefs. Hidden edge-case assertions stay protected on the server and run automatically alongside visible tests in the Live Coding Arena.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onLaunchArenaWithProblem && (
            <button
              type="button"
              onClick={onLaunchArenaWithProblem}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Test in Coding Arena</span>
            </button>
          )}
          {canManageBank && (
            <button
              type="button"
              onClick={handleCreateNew}
              className="px-4 py-2 bg-[#6743ee] hover:bg-[#5637d2] text-white rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Custom Problem</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Split Workspace: Problem Directory + Authoring Studio */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Directory */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search custom problems or roles..."
              className="w-full pl-8 pr-3 py-2 border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => setRoleScopeFilter('all')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  roleScopeFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Briefs
              </button>
              <button
                type="button"
                onClick={() => setRoleScopeFilter('current_brief')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  roleScopeFilter === 'current_brief'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Current Brief
              </button>
            </div>

            <select
              value={domainFilter}
              onChange={(e) => setDomainFilter(e.target.value as 'all' | CodingProblemDomain)}
              className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs text-slate-700 bg-white"
            >
              <option value="all">All Domains</option>
              {DOMAIN_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {isLoading ? (
            <div className="space-y-2 py-2">
              {[1, 2, 3].map((row) => (
                <div key={row} className="h-16 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : filteredProblems.length === 0 ? (
            <div className="p-6 text-center border border-dashed border-slate-200 rounded-lg space-y-2">
              <Code2 className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-xs font-semibold text-slate-800">
                No custom problems match this filter
              </p>
              <p className="text-[11px] text-slate-500">
                Create a proprietary problem or click Draft with AI on the right to start building your hidden edge-case suite.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg max-h-[620px] overflow-y-auto">
              {filteredProblems.map((prob) => {
                const isSelected = selectedProblemId === prob.problemId;
                return (
                  <button
                    key={prob.problemId}
                    type="button"
                    onClick={() => handleSelectExisting(prob)}
                    className={`w-full text-left p-3 transition-colors cursor-pointer space-y-1 ${
                      isSelected ? 'bg-indigo-50/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 line-clamp-1">
                        {prob.title}
                      </span>
                      <span
                        className={`text-[11px] font-mono font-semibold shrink-0 ${
                          prob.isActive ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {prob.isActive ? 'Active' : 'Draft'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 font-mono tabular-nums">
                      <span>L{prob.difficultyLevel} {prob.difficulty}</span>
                      <span aria-hidden="true">&middot;</span>
                      <span>{prob.domain.replace('_', ' ')}</span>
                      <span aria-hidden="true">&middot;</span>
                      <span>{prob.visibleTests.length}V / {prob.hiddenTests.length}H</span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">
                      Brief: {prob.jobTitle}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Problem & Hidden Test Suite Editor */}
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          {!canManageBank && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                Read-only view: Only Recruiters and Company Admins can create, edit, or delete proprietary problems and hidden tests.
              </span>
            </div>
          )}

          {statusMessage && (
            <div
              className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
                statusMessage.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              {statusMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{statusMessage.text}</span>
            </div>
          )}

          {/* Top Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="font-semibold text-slate-900">
                {selectedProblemId ? 'Editing Saved Problem' : 'New Problem Draft'}
              </span>
              {selectedProblemId && (
                <>
                  <span aria-hidden="true">&middot;</span>
                  <span className="font-mono">{selectedProblemId}</span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canManageBank && (
                <button
                  type="button"
                  onClick={handleDraftWithAi}
                  disabled={isDraftingAi}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {isDraftingAi ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                  )}
                  <span>{isDraftingAi ? 'Drafting...' : 'Draft with AI'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleVerifyInVm}
                disabled={isTestingVm}
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {isTestingVm ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
                <span>{isTestingVm ? 'Running VM...' : 'Verify Solution & Tests'}</span>
              </button>

              {canManageBank && selectedProblemId && (
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={isDeleting}
                  className="px-3 py-1.5 bg-white hover:bg-rose-50 text-rose-700 border border-slate-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              )}

              {canManageBank && (
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={isSaving}
                  className="px-4 py-1.5 bg-[#6743ee] hover:bg-[#5637d2] disabled:bg-slate-300 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  {isSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>{isSaving ? 'Saving...' : 'Save Problem'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Core Metadata Inputs */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
            <div className="md:col-span-6 space-y-1">
              <label className="font-semibold text-slate-700 block">Problem Title</label>
              <input
                type="text"
                disabled={!canManageBank}
                value={draft.title}
                onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="e.g. Time-Weighted CTR Anomaly & Null Imputer"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-900"
              />
            </div>

            <div className="md:col-span-4 space-y-1">
              <label className="font-semibold text-slate-700 block">Target Job Brief</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  disabled={!canManageBank}
                  value={draft.jobTitle}
                  onChange={(e) => setDraft((prev) => ({ ...prev, jobTitle: e.target.value }))}
                  placeholder="Role title or All Roles"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-900"
                />
                {canManageBank && brief?.job_title && (
                  <button
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, jobTitle: brief.job_title }))}
                    title={`Bind strictly to ${brief.job_title}`}
                    className="px-2.5 py-1.5 border border-slate-200 hover:bg-slate-50 rounded-lg text-[11px] font-semibold text-slate-700 shrink-0 cursor-pointer"
                  >
                    Use Active Brief
                  </button>
                )}
              </div>
            </div>

            <div className="md:col-span-2 space-y-1">
              <label className="font-semibold text-slate-700 block">Status</label>
              <button
                type="button"
                disabled={!canManageBank}
                onClick={() => setDraft((prev) => ({ ...prev, isActive: !prev.isActive }))}
                className={`w-full px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                  draft.isActive
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : 'bg-slate-100 border-slate-300 text-slate-600'
                }`}
              >
                {draft.isActive ? 'Active in Arena' : 'Draft Only'}
              </button>
            </div>

            <div className="md:col-span-4 space-y-1">
              <label className="font-semibold text-slate-700 block">Domain Track</label>
              <select
                disabled={!canManageBank}
                value={draft.domain}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, domain: e.target.value as CodingProblemDomain }))
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-900 bg-white"
              >
                {DOMAIN_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-4 space-y-1">
              <label className="font-semibold text-slate-700 block">Adaptive Tier</label>
              <select
                disabled={!canManageBank}
                value={draft.difficultyLevel}
                onChange={(e) =>
                  handleLevelChange(Number(e.target.value) as 1 | 2 | 3 | 4)
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-900 bg-white font-mono"
              >
                {LEVEL_OPTIONS.map((opt) => (
                  <option key={opt.level} value={opt.level}>
                    Level {opt.level} · {opt.difficulty}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2 space-y-1">
              <label className="font-semibold text-slate-700 block">Time (sec)</label>
              <input
                type="number"
                disabled={!canManageBank}
                min={60}
                max={7200}
                value={draft.timeLimitSec}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, timeLimitSec: Number(e.target.value) || 600 }))
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono tabular-nums text-slate-900"
              />
            </div>

            <div className="md:col-span-2 space-y-1">
              <label className="font-semibold text-slate-700 block">Points</label>
              <input
                type="number"
                disabled={!canManageBank}
                min={50}
                max={2000}
                value={draft.pointsWeight}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, pointsWeight: Number(e.target.value) || 200 }))
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono tabular-nums text-slate-900"
              />
            </div>
          </div>

          {/* Prompt & Signature */}
          <div className="grid grid-cols-1 gap-3 text-xs">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700 block">Function Signature</label>
              <input
                type="text"
                disabled={!canManageBank}
                value={draft.functionSignature}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, functionSignature: e.target.value }))
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs text-slate-900"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700 block">
                Problem Prompt &amp; Specification
              </label>
              <textarea
                rows={4}
                disabled={!canManageBank}
                value={draft.problemStatement}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, problemStatement: e.target.value }))
                }
                placeholder="Describe exact input schemas, statistical or algorithmic formulas, tie-breaking rules, and boundary requirements..."
                className="w-full p-3 border border-slate-300 rounded-lg text-xs text-slate-800 leading-relaxed"
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">
                  Constraints (one per line)
                </label>
                <textarea
                  rows={2}
                  disabled={!canManageBank}
                  value={draft.constraints.join('\n')}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      constraints: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean),
                    }))
                  }
                  className="w-full p-2.5 border border-slate-300 rounded-lg font-mono text-[11px] text-slate-800"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">
                  Interviewer / Agent Follow-Up Hint
                </label>
                <textarea
                  rows={2}
                  disabled={!canManageBank}
                  value={draft.interviewerHint || ''}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, interviewerHint: e.target.value }))
                  }
                  placeholder="Optional hint or complexity bar note..."
                  className="w-full p-2.5 border border-slate-300 rounded-lg text-xs text-slate-800"
                />
              </div>
            </div>
          </div>

          {/* Code Editors: Reference Solution vs TS / JS Starter Templates */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                {[
                  { id: 'reference' as const, label: 'Reference Solution (VM Verify)' },
                  { id: 'typescript' as const, label: 'TypeScript Starter' },
                  { id: 'javascript' as const, label: 'JavaScript Starter' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCodeTab(tab.id)}
                    className={`px-3 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      codeTab === tab.id
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-slate-500">
                Reference solution runs against both visible and hidden tests on verify
              </span>
            </div>

            <textarea
              rows={7}
              disabled={!canManageBank}
              spellCheck={false}
              value={
                codeTab === 'reference'
                  ? draft.referenceSolution || ''
                  : codeTab === 'typescript'
                    ? draft.starterTemplates.typescript
                    : draft.starterTemplates.javascript
              }
              onChange={(e) => {
                const val = e.target.value;
                setDraft((prev) => {
                  if (codeTab === 'reference') return { ...prev, referenceSolution: val };
                  if (codeTab === 'typescript') {
                    return { ...prev, starterTemplates: { ...prev.starterTemplates, typescript: val } };
                  }
                  return { ...prev, starterTemplates: { ...prev.starterTemplates, javascript: val } };
                });
              }}
              className="w-full p-3 bg-slate-950 text-slate-100 border border-slate-800 rounded-lg font-mono text-xs leading-relaxed"
            />
          </div>

          {/* Visible vs Hidden Edge-Case Test Suite Builder */}
          <div className="space-y-3 border-t border-slate-200 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setTestSuiteTab('hidden')}
                  className={`px-3 py-1.5 rounded-md font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    testSuiteTab === 'hidden'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <EyeOff className="w-3.5 h-3.5 text-amber-600" />
                  <span>Hidden Edge-Case Tests ({draft.hiddenTests.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTestSuiteTab('visible')}
                  className={`px-3 py-1.5 rounded-md font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    testSuiteTab === 'visible'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Visible Sample Tests ({draft.visibleTests.length})</span>
                </button>
              </div>

              {canManageBank && (
                <button
                  type="button"
                  onClick={() => handleAddTestCase(testSuiteTab === 'hidden')}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    Add {testSuiteTab === 'hidden' ? 'Hidden Edge Case' : 'Visible Test'}
                  </span>
                </button>
              )}
            </div>

            {testSuiteTab === 'hidden' && (
              <p className="text-[11px] text-slate-500">
                Hidden edge cases never expose assertion code or inputs during candidate sample runs; they execute strictly server-side on final submission.
              </p>
            )}

            <div className="space-y-3">
              {activeTestsList.map((tc, idx) => (
                <div
                  key={tc.id}
                  className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-slate-700">
                      {testSuiteTab === 'hidden' ? `Hidden #${idx + 1}` : `Sample #${idx + 1}`}
                    </span>
                    {canManageBank && (
                      <button
                        type="button"
                        onClick={() => removeTestCase(testSuiteTab === 'hidden', idx)}
                        className="text-rose-600 hover:text-rose-800 text-[11px] font-semibold cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                    <input
                      type="text"
                      disabled={!canManageBank}
                      value={tc.description}
                      onChange={(e) =>
                        updateTestCaseField(testSuiteTab === 'hidden', idx, {
                          description: e.target.value,
                        })
                      }
                      placeholder="Test description"
                      className="px-2.5 py-1.5 border border-slate-300 rounded bg-white text-xs text-slate-900"
                    />
                    <input
                      type="text"
                      disabled={!canManageBank}
                      value={tc.input}
                      onChange={(e) =>
                        updateTestCaseField(testSuiteTab === 'hidden', idx, {
                          input: e.target.value,
                        })
                      }
                      placeholder="Input summary"
                      className="px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono text-xs text-slate-900"
                    />
                    <input
                      type="text"
                      disabled={!canManageBank}
                      value={tc.expected}
                      onChange={(e) =>
                        updateTestCaseField(testSuiteTab === 'hidden', idx, {
                          expected: e.target.value,
                        })
                      }
                      placeholder="Expected output"
                      className="px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono text-xs text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                      VM Assertion Runner (`__deepEqual` available, return {'{ actual, passed }'})
                    </label>
                    <input
                      type="text"
                      disabled={!canManageBank}
                      value={tc.runnerCode}
                      onChange={(e) =>
                        updateTestCaseField(testSuiteTab === 'hidden', idx, {
                          runnerCode: e.target.value,
                        })
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-slate-950 text-slate-100 font-mono text-[11px]"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* VM Verification Results Table */}
          {vmExecution && (
            <div className="border-t border-slate-200 pt-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-900">
                  Recruiter Sandbox Verification Results
                </span>
                <span className="font-mono font-bold tabular-nums text-slate-700">
                  {vmExecution.totalPassed}/{vmExecution.totalTests} Passed &middot;{' '}
                  {vmExecution.executionTimeMs}ms
                </span>
              </div>
              {vmExecution.compileError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded text-xs font-mono text-rose-800">
                  {vmExecution.compileError}
                </div>
              )}
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                      <th className="py-2 px-3">Case</th>
                      <th className="py-2 px-3">Visibility</th>
                      <th className="py-2 px-3">Expected</th>
                      <th className="py-2 px-3">Actual</th>
                      <th className="py-2 px-3 text-right">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {vmExecution.testResults.map((tr) => (
                      <tr key={tr.id}>
                        <td className="py-2 px-3 text-slate-900 font-medium">{tr.description}</td>
                        <td className="py-2 px-3 font-mono text-[11px] text-slate-500">
                          {tr.isEdgeCase ? 'Hidden Edge' : 'Visible'}
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px] text-slate-600">
                          {tr.expected}
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px] text-slate-800">
                          {tr.actual}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold">
                          <span className={tr.passed ? 'text-emerald-700' : 'text-rose-700'}>
                            {tr.passed ? 'PASS' : 'FAIL'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
