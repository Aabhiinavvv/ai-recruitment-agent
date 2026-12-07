import React, { useState, useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  ReferenceLine,
} from 'recharts';
import { Candidate, DimensionScores } from '../types';
import { BarChart3, Radar as RadarIcon, Layers } from 'lucide-react';

export const CANDIDATE_CHART_SERIES_COLORS = [
  '#4F46E5', // Indigo (Candidate A / 1)
  '#0D9488', // Teal (Candidate B / 2)
  '#D97706', // Amber (Candidate 3)
  '#E11D48', // Rose (Candidate 4)
];

const CORE_DIMENSIONS: Array<{ key: keyof DimensionScores; label: string; weight: number }> = [
  { key: 'technical', label: 'Technical', weight: 30 },
  { key: 'experience', label: 'Experience', weight: 20 },
  { key: 'education', label: 'Education', weight: 10 },
  { key: 'projects', label: 'Projects', weight: 15 },
  { key: 'domain', label: 'Domain', weight: 15 },
  { key: 'communication', label: 'Communication', weight: 10 },
];

interface DualCandidateComparisonGraphsProps {
  candidateA: Candidate;
  candidateB: Candidate;
  cutoffScore?: number;
  initialLayout?: 'both' | 'bar' | 'radar' | 'skills';
}

export const DualCandidateComparisonGraphs: React.FC<DualCandidateComparisonGraphsProps> = ({
  candidateA,
  candidateB,
  cutoffScore = 75,
  initialLayout = 'both',
}) => {
  const [chartLayout, setChartLayout] = useState<'both' | 'bar' | 'radar' | 'skills'>(initialLayout);
  const [showBenchmarkLine, setShowBenchmarkLine] = useState<boolean>(true);

  const dimensionData = useMemo(() => {
    return CORE_DIMENSIONS.map((dim) => {
      const aScore = candidateA.dimension_scores?.[dim.key] ?? 0;
      const bScore = candidateB.dimension_scores?.[dim.key] ?? 0;
      return {
        dimension: dim.label,
        [candidateA.name]: aScore,
        [candidateB.name]: bScore,
        Target: cutoffScore,
        delta: aScore - bScore,
      };
    });
  }, [candidateA, candidateB, cutoffScore]);

  const skillComparisonData = useMemo(() => {
    const allSkills = Array.from(
      new Set([
        ...Object.keys(candidateA.skill_scores || {}),
        ...Object.keys(candidateB.skill_scores || {}),
      ])
    );

    return allSkills
      .map((skill) => {
        const aVal = candidateA.skill_scores?.[skill] ?? 0;
        const bVal = candidateB.skill_scores?.[skill] ?? 0;
        return {
          skill,
          [candidateA.name]: aVal,
          [candidateB.name]: bVal,
          combined: aVal + bVal,
          gap: Math.abs(aVal - bVal),
        };
      })
      .sort((a, b) => b.combined - a.combined || b.gap - a.gap)
      .slice(0, 12);
  }, [candidateA, candidateB]);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
      {/* Section Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div>
          <h4 className="text-sm font-semibold text-slate-900">
            Visual Score &amp; Skill Comparison Graphs
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">
            Compare score levels across the 6 hiring dimensions and individual technical skills at a glance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs font-medium">
            <button
              type="button"
              onClick={() => setChartLayout('both')}
              className={`px-3 py-1.5 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                chartLayout === 'both'
                  ? 'bg-white text-slate-900 font-semibold shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Bar + Radar</span>
            </button>
            <button
              type="button"
              onClick={() => setChartLayout('bar')}
              className={`px-3 py-1.5 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                chartLayout === 'bar'
                  ? 'bg-white text-slate-900 font-semibold shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Bar Graph</span>
            </button>
            <button
              type="button"
              onClick={() => setChartLayout('radar')}
              className={`px-3 py-1.5 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                chartLayout === 'radar'
                  ? 'bg-white text-slate-900 font-semibold shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <RadarIcon className="w-3.5 h-3.5" />
              <span>Radar Profile</span>
            </button>
            {skillComparisonData.length > 0 && (
              <button
                type="button"
                onClick={() => setChartLayout('skills')}
                className={`px-3 py-1.5 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  chartLayout === 'skills'
                    ? 'bg-white text-slate-900 font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Skill Breakdown ({skillComparisonData.length})</span>
              </button>
            )}
          </div>

          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={showBenchmarkLine}
              onChange={(e) => setShowBenchmarkLine(e.target.checked)}
              className="accent-indigo-600 rounded cursor-pointer"
            />
            <span className="tabular-nums">Show {cutoffScore}% Cutoff Line</span>
          </label>
        </div>
      </div>

      {/* Candidate Legend Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-2 font-semibold text-slate-900">
            <span
              className="w-3 h-3 rounded-sm inline-block shrink-0"
              style={{ backgroundColor: CANDIDATE_CHART_SERIES_COLORS[0] }}
            />
            <span>{candidateA.name}</span>
            <span className="font-mono tabular-nums text-indigo-700">
              {candidateA.overall_score}% overall
            </span>
          </span>
          <span className="text-slate-300" aria-hidden="true">vs</span>
          <span className="flex items-center gap-2 font-semibold text-slate-900">
            <span
              className="w-3 h-3 rounded-sm inline-block shrink-0"
              style={{ backgroundColor: CANDIDATE_CHART_SERIES_COLORS[1] }}
            />
            <span>{candidateB.name}</span>
            <span className="font-mono tabular-nums text-teal-700">
              {candidateB.overall_score}% overall
            </span>
          </span>
        </div>
        <span className="text-[11px] text-slate-500">
          Hover any bar or vertex to inspect exact scores
        </span>
      </div>

      {/* Primary Charts Grid */}
      {(chartLayout === 'both' || chartLayout === 'bar' || chartLayout === 'radar') && (
        <div
          className={`grid gap-6 ${
            chartLayout === 'both' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {(chartLayout === 'both' || chartLayout === 'bar') && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">
                  Side-by-Side Dimension Scores (0–100%)
                </span>
                <span className="text-[11px] text-slate-500">Higher bar = stronger fit</span>
              </div>
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={dimensionData}
                    margin={{ top: 12, right: 12, left: -12, bottom: 4 }}
                    barGap={4}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="dimension"
                      tick={{ fill: '#334155', fontSize: 11, fontWeight: 500 }}
                      axisLine={{ stroke: '#CBD5E1' }}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fill: '#64748B', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(val) => `${val}%`}
                    />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => [`${val}%`, String(name)]}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: '8px',
                        border: '1px solid #E2E8F0',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
                    {showBenchmarkLine && (
                      <ReferenceLine
                        y={cutoffScore}
                        stroke="#64748B"
                        strokeDasharray="4 4"
                        label={{
                          value: `Cutoff ${cutoffScore}%`,
                          position: 'insideTopRight',
                          fill: '#475569',
                          fontSize: 10,
                          fontWeight: 600,
                        }}
                      />
                    )}
                    <Bar
                      dataKey={candidateA.name}
                      fill={CANDIDATE_CHART_SERIES_COLORS[0]}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={32}
                    />
                    <Bar
                      dataKey={candidateB.name}
                      fill={CANDIDATE_CHART_SERIES_COLORS[1]}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={32}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {(chartLayout === 'both' || chartLayout === 'radar') && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">
                  Competency Shape Overlay (Balance Across Dimensions)
                </span>
                <span className="text-[11px] text-slate-500">Wider polygon = broader strength</span>
              </div>
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart cx="50%" cy="50%" outerRadius="72%" data={dimensionData}>
                    <PolarGrid stroke="#E2E8F0" strokeDasharray="3 3" />
                    <PolarAngleAxis
                      dataKey="dimension"
                      tick={{ fill: '#334155', fontSize: 11, fontWeight: 600 }}
                    />
                    <PolarRadiusAxis
                      angle={30}
                      domain={[0, 100]}
                      tick={{ fill: '#94A3B8', fontSize: 10 }}
                      stroke="#E2E8F0"
                    />
                    {showBenchmarkLine && (
                      <Radar
                        name={`Cutoff (${cutoffScore}%)`}
                        dataKey="Target"
                        stroke="#94A3B8"
                        strokeDasharray="4 4"
                        strokeWidth={1.5}
                        fill="#94A3B8"
                        fillOpacity={0.05}
                      />
                    )}
                    <Radar
                      name={candidateA.name}
                      dataKey={candidateA.name}
                      stroke={CANDIDATE_CHART_SERIES_COLORS[0]}
                      strokeWidth={2.5}
                      fill={CANDIDATE_CHART_SERIES_COLORS[0]}
                      fillOpacity={0.22}
                    />
                    <Radar
                      name={candidateB.name}
                      dataKey={candidateB.name}
                      stroke={CANDIDATE_CHART_SERIES_COLORS[1]}
                      strokeWidth={2.5}
                      fill={CANDIDATE_CHART_SERIES_COLORS[1]}
                      fillOpacity={0.2}
                    />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => [`${val}%`, String(name)]}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: '8px',
                        border: '1px solid #E2E8F0',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Skill-by-Skill Horizontal Bar Chart */}
      {(chartLayout === 'skills' || chartLayout === 'both') && skillComparisonData.length > 0 && (
        <div className="pt-4 border-t border-slate-100 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800">
              Individual Technical &amp; Domain Skills Comparison (1–10 Scale)
            </span>
            <span className="text-[11px] text-slate-500">
              Top {skillComparisonData.length} skills compared side-by-side
            </span>
          </div>
          <div
            className="w-full"
            style={{ height: Math.max(240, skillComparisonData.length * 36) }}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={skillComparisonData}
                layout="vertical"
                margin={{ top: 6, right: 20, left: 20, bottom: 6 }}
                barGap={3}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis
                  type="number"
                  domain={[0, 10]}
                  ticks={[0, 2, 4, 6, 8, 10]}
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="skill"
                  width={130}
                  tick={{ fill: '#1E293B', fontSize: 11, fontWeight: 500 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(val: unknown, name: unknown) => [`${val} / 10`, String(name)]}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar
                  dataKey={candidateA.name}
                  fill={CANDIDATE_CHART_SERIES_COLORS[0]}
                  radius={[0, 4, 4, 0]}
                  barSize={11}
                />
                <Bar
                  dataKey={candidateB.name}
                  fill={CANDIDATE_CHART_SERIES_COLORS[1]}
                  radius={[0, 4, 4, 0]}
                  barSize={11}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
};

export interface MultiInterviewGraphCandidate {
  candidateId: string;
  candidateName: string;
  compositeScore: number;
  integrityTrustIndex: number;
  ratings: {
    technicalDepth: number;
    systemArchitecture: number;
    problemSolvingSpeed: number;
    communicationClarity: number;
    cultureAndLeadership: number;
  };
}

export const MultiCandidateInterviewGraphs: React.FC<{
  candidates: MultiInterviewGraphCandidate[];
}> = ({ candidates }) => {
  const [chartMode, setChartMode] = useState<'both' | 'bar' | 'radar'>('both');

  const interviewCompetencyData = useMemo(() => {
    const metrics: Array<{
      key: keyof MultiInterviewGraphCandidate['ratings'];
      label: string;
    }> = [
      { key: 'technicalDepth', label: 'Technical Depth' },
      { key: 'systemArchitecture', label: 'Architecture' },
      { key: 'problemSolvingSpeed', label: 'Problem Solving' },
      { key: 'communicationClarity', label: 'Communication' },
      { key: 'cultureAndLeadership', label: 'Leadership' },
    ];

    return metrics.map((metric) => {
      const row: Record<string, string | number> = { competency: metric.label };
      candidates.forEach((cand) => {
        row[cand.candidateName] = Number((cand.ratings[metric.key] * 10).toFixed(1));
      });
      return row;
    });
  }, [candidates]);

  const compositeSummaryData = useMemo(() => {
    return candidates.map((cand) => ({
      name: cand.candidateName.split(' ')[0],
      fullName: cand.candidateName,
      'Interview Score (%)': cand.compositeScore,
      'Trust Index (%)': cand.integrityTrustIndex,
    }));
  }, [candidates]);

  if (candidates.length < 2) return null;

  return (
    <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div>
          <h4 className="text-sm font-semibold text-slate-900">
            Interview Performance &amp; Competency Graphs ({candidates.length} Candidates)
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">
            All rubric dimensions normalized to 0–100% so you can visually spot the strongest candidate across every skill.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg text-xs font-medium self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setChartMode('both')}
            className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              chartMode === 'both'
                ? 'bg-white text-slate-900 font-semibold shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Graphs
          </button>
          <button
            type="button"
            onClick={() => setChartMode('bar')}
            className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              chartMode === 'bar'
                ? 'bg-white text-slate-900 font-semibold shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Bar Graph
          </button>
          <button
            type="button"
            onClick={() => setChartMode('radar')}
            className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              chartMode === 'radar'
                ? 'bg-white text-slate-900 font-semibold shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Radar Chart
          </button>
        </div>
      </div>

      {/* Candidate Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs">
        {candidates.map((cand, idx) => (
          <div key={cand.candidateId} className="flex items-center gap-2 font-medium text-slate-800">
            <span
              className="w-3 h-3 rounded-sm shrink-0"
              style={{
                backgroundColor:
                  CANDIDATE_CHART_SERIES_COLORS[idx % CANDIDATE_CHART_SERIES_COLORS.length],
              }}
            />
            <span>{cand.candidateName}</span>
            <span className="font-mono tabular-nums text-slate-500">
              ({cand.compositeScore}%)
            </span>
          </div>
        ))}
      </div>

      <div
        className={`grid gap-6 ${
          chartMode === 'both' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
        }`}
      >
        {(chartMode === 'both' || chartMode === 'bar') && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <span className="text-xs font-semibold text-slate-800 block">
              5-Competency Interview Score Breakdown (%)
            </span>
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={interviewCompetencyData}
                  margin={{ top: 10, right: 10, left: -14, bottom: 4 }}
                  barGap={3}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="competency"
                    tick={{ fill: '#334155', fontSize: 11, fontWeight: 500 }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <Tooltip
                    formatter={(val: unknown, name: unknown) => [`${val}%`, String(name)]}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  {candidates.map((cand, idx) => (
                    <Bar
                      key={cand.candidateId}
                      dataKey={cand.candidateName}
                      fill={
                        CANDIDATE_CHART_SERIES_COLORS[idx % CANDIDATE_CHART_SERIES_COLORS.length]
                      }
                      radius={[4, 4, 0, 0]}
                      maxBarSize={26}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {(chartMode === 'both' || chartMode === 'radar') && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <span className="text-xs font-semibold text-slate-800 block">
              Multi-Candidate Competency Shape Radar
            </span>
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart cx="50%" cy="50%" outerRadius="72%" data={interviewCompetencyData}>
                  <PolarGrid stroke="#E2E8F0" strokeDasharray="3 3" />
                  <PolarAngleAxis
                    dataKey="competency"
                    tick={{ fill: '#334155', fontSize: 11, fontWeight: 600 }}
                  />
                  <PolarRadiusAxis
                    angle={30}
                    domain={[0, 100]}
                    tick={{ fill: '#94A3B8', fontSize: 9 }}
                    stroke="#E2E8F0"
                  />
                  {candidates.map((cand, idx) => {
                    const color =
                      CANDIDATE_CHART_SERIES_COLORS[idx % CANDIDATE_CHART_SERIES_COLORS.length];
                    return (
                      <Radar
                        key={cand.candidateId}
                        name={cand.candidateName}
                        dataKey={cand.candidateName}
                        stroke={color}
                        strokeWidth={2.2}
                        fill={color}
                        fillOpacity={0.14}
                      />
                    );
                  })}
                  <Tooltip
                    formatter={(val: unknown, name: unknown) => [`${val}%`, String(name)]}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>

      {/* Composite Score vs Integrity Overview Bar Chart */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-800">
            Overall Composite Score vs. Session Integrity Index (%)
          </span>
          <span className="text-[11px] text-slate-500">
            Compares final calibrated score alongside assessment trust rating
          </span>
        </div>
        <div className="h-[200px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={compositeSummaryData}
              margin={{ top: 10, right: 16, left: -12, bottom: 2 }}
              barGap={6}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fill: '#334155', fontSize: 11, fontWeight: 600 }}
                axisLine={{ stroke: '#CBD5E1' }}
                tickLine={false}
              />
              <YAxis
                domain={[0, 100]}
                tick={{ fill: '#64748B', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `${v}%`}
              />
              <Tooltip
                formatter={(val: unknown, name: unknown) => [`${val}%`, String(name)]}
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: '8px',
                  border: '1px solid #E2E8F0',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Bar dataKey="Interview Score (%)" fill="#4F46E5" radius={[4, 4, 0, 0]} maxBarSize={36} />
              <Bar dataKey="Trust Index (%)" fill="#10B981" radius={[4, 4, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
