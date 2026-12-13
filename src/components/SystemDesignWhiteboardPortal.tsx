import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Database,
  Globe,
  HardDrive,
  Layers,
  Link2,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  Workflow,
  Zap,
} from 'lucide-react';
import type {
  Candidate,
  HiringBrief,
  SystemDesignEdge,
  SystemDesignEvaluationReport,
  SystemDesignNode,
  SystemDesignNodeCategory,
  SystemDesignPrompt,
  SystemDesignProtocol,
  SystemDesignWhiteboardSummary,
} from '../types';
import {
  evaluateSystemDesignWhiteboardApi,
  fetchSystemDesignPromptApi,
} from '../services/systemDesignApi';
import { detectCandidateAdaptiveDomain } from '../services/codingRankingService';

interface SystemDesignWhiteboardPortalProps {
  candidate: Candidate;
  brief?: HiringBrief | null;
  onEvaluated?: (summary: SystemDesignWhiteboardSummary) => void;
  onSpeakPrompt?: (text: string) => void;
  onAppendAudit?: (actor: string, action: string, subject: string) => void;
}

interface PaletteItem {
  typeId: string;
  category: SystemDesignNodeCategory;
  label: string;
  subtitle: string;
  defaultReplicas: string;
}

const PALETTE_ITEMS: PaletteItem[] = [
  { typeId: 'client_app', category: 'client', label: 'Client App', subtitle: 'Web / Mobile SDK', defaultReplicas: 'Global Edge' },
  { typeId: 'cdn_edge', category: 'gateway', label: 'CDN Edge', subtitle: 'Static & Edge Cache', defaultReplicas: 'Multi-Region' },
  { typeId: 'load_balancer', category: 'gateway', label: 'Load Balancer', subtitle: 'L7 Anycast / TLS', defaultReplicas: 'Active-Active' },
  { typeId: 'api_gateway', category: 'gateway', label: 'API Gateway', subtitle: 'Auth & Rate Limit', defaultReplicas: 'Auto-Scale' },
  { typeId: 'api_service', category: 'service', label: 'API Microservice', subtitle: 'Stateless Compute', defaultReplicas: 'Auto-Scale' },
  { typeId: 'worker_pool', category: 'service', label: 'Worker Pool', subtitle: 'Async Consumers', defaultReplicas: 'Auto-Scale' },
  { typeId: 'redis_cache', category: 'cache', label: 'Redis Cache', subtitle: 'In-Memory KV / LRU', defaultReplicas: '3x Multi-AZ' },
  { typeId: 'kafka_queue', category: 'queue', label: 'Kafka Event Bus', subtitle: 'Partitioned Stream', defaultReplicas: '3x Multi-AZ' },
  { typeId: 'dlq_topic', category: 'queue', label: 'Dead-Letter Queue', subtitle: 'Retry & Backpressure', defaultReplicas: '3x Multi-AZ' },
  { typeId: 'postgres_primary', category: 'database', label: 'PostgreSQL Primary', subtitle: 'ACID OLTP Write', defaultReplicas: 'Multi-AZ HA' },
  { typeId: 'read_replica', category: 'database', label: 'Read Replica / Shard', subtitle: 'Horizontal Read Scale', defaultReplicas: 'Sharded Cluster' },
  { typeId: 'nosql_kv', category: 'database', label: 'NoSQL KV Store', subtitle: 'Wide-Column / Dynamo', defaultReplicas: 'Sharded Cluster' },
  { typeId: 'object_storage', category: 'storage', label: 'Object Storage (S3)', subtitle: 'Blobs & Media', defaultReplicas: '11-Nines Durable' },
  { typeId: 'otel_observability', category: 'observability', label: 'Metrics & Tracing', subtitle: 'OTel / P99 Alerts', defaultReplicas: '3x Multi-AZ' },
];

const PROTOCOL_CYCLE: SystemDesignProtocol[] = ['HTTPS', 'gRPC', 'Async', 'SQL/TCP', 'Cache'];

const REPLICA_OPTIONS = [
  '1x Single',
  '3x Multi-AZ',
  'Auto-Scale',
  'Sharded Cluster',
  'Multi-Region',
];

const NODE_WIDTH = 168;
const NODE_HEIGHT = 76;

function getCategoryStyle(category: SystemDesignNodeCategory): {
  border: string;
  badge: string;
  accent: string;
} {
  switch (category) {
    case 'client':
      return {
        border: 'border-sky-500/60 bg-slate-900',
        badge: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
        accent: 'text-sky-400',
      };
    case 'gateway':
      return {
        border: 'border-indigo-500/60 bg-slate-900',
        badge: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30',
        accent: 'text-indigo-400',
      };
    case 'service':
      return {
        border: 'border-violet-500/60 bg-slate-900',
        badge: 'bg-violet-500/20 text-violet-300 border-violet-500/30',
        accent: 'text-violet-400',
      };
    case 'cache':
      return {
        border: 'border-amber-500/60 bg-slate-900',
        badge: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
        accent: 'text-amber-400',
      };
    case 'queue':
      return {
        border: 'border-fuchsia-500/60 bg-slate-900',
        badge: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/30',
        accent: 'text-fuchsia-400',
      };
    case 'database':
      return {
        border: 'border-emerald-500/60 bg-slate-900',
        badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
        accent: 'text-emerald-400',
      };
    case 'storage':
      return {
        border: 'border-teal-500/60 bg-slate-900',
        badge: 'bg-teal-500/20 text-teal-300 border-teal-500/30',
        accent: 'text-teal-400',
      };
    case 'observability':
      return {
        border: 'border-cyan-500/60 bg-slate-900',
        badge: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
        accent: 'text-cyan-400',
      };
  }
}

function renderCategoryIcon(category: SystemDesignNodeCategory, className = 'w-3.5 h-3.5') {
  switch (category) {
    case 'client':
      return <Globe className={className} />;
    case 'gateway':
      return <ShieldCheck className={className} />;
    case 'service':
      return <Cpu className={className} />;
    case 'cache':
      return <Zap className={className} />;
    case 'queue':
      return <Workflow className={className} />;
    case 'database':
      return <Database className={className} />;
    case 'storage':
      return <HardDrive className={className} />;
    case 'observability':
      return <Activity className={className} />;
  }
}

function buildStarterTopology(): { nodes: SystemDesignNode[]; edges: SystemDesignEdge[] } {
  const nodes: SystemDesignNode[] = [
    {
      id: 'node-client',
      typeId: 'client_app',
      category: 'client',
      label: 'Client App',
      subtitle: 'Web / Mobile SDK',
      x: 28,
      y: 180,
      replicas: 'Global Edge',
    },
    {
      id: 'node-gateway',
      typeId: 'api_gateway',
      category: 'gateway',
      label: 'API Gateway',
      subtitle: 'Auth & Rate Limit',
      x: 235,
      y: 180,
      replicas: 'Auto-Scale',
      strategy: 'Token bucket rate limiting + JWT verification',
    },
    {
      id: 'node-service',
      typeId: 'api_service',
      category: 'service',
      label: 'Core API Service',
      subtitle: 'Stateless Compute',
      x: 455,
      y: 180,
      replicas: 'Auto-Scale',
      strategy: 'Idempotency keys on write endpoints',
    },
    {
      id: 'node-cache',
      typeId: 'redis_cache',
      category: 'cache',
      label: 'Redis Cache',
      subtitle: 'In-Memory KV / LRU',
      x: 685,
      y: 55,
      replicas: '3x Multi-AZ',
      strategy: 'Cache-aside hot reads (TTL 60s)',
    },
    {
      id: 'node-db',
      typeId: 'postgres_primary',
      category: 'database',
      label: 'PostgreSQL Primary',
      subtitle: 'ACID OLTP Write',
      x: 685,
      y: 205,
      replicas: '3x Multi-AZ',
      strategy: 'Partitioned by tenant_id + WAL replication',
    },
    {
      id: 'node-queue',
      typeId: 'kafka_queue',
      category: 'queue',
      label: 'Kafka Event Bus',
      subtitle: 'Async Fanout Stream',
      x: 685,
      y: 350,
      replicas: '3x Multi-AZ',
      strategy: 'Outbox pattern + consumer group backpressure',
    },
  ];
  const edges: SystemDesignEdge[] = [
    { id: 'edge-1', fromId: 'node-client', toId: 'node-gateway', protocol: 'HTTPS' },
    { id: 'edge-2', fromId: 'node-gateway', toId: 'node-service', protocol: 'gRPC' },
    { id: 'edge-3', fromId: 'node-service', toId: 'node-cache', protocol: 'Cache' },
    { id: 'edge-4', fromId: 'node-service', toId: 'node-db', protocol: 'SQL/TCP' },
    { id: 'edge-5', fromId: 'node-service', toId: 'node-queue', protocol: 'Async' },
  ];
  return { nodes, edges };
}

function buildLocalFallbackPrompt(roleTitle: string): SystemDesignPrompt {
  return {
    id: `sd-prompt-${roleTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    title: `Design a Fault-Tolerant Distributed Architecture for ${roleTitle}`,
    domainLabel: 'High-Throughput Distributed Systems',
    targetScale: '50M MAU / 25,000 Peak RPS',
    qpsEstimate: '25k reads/s, 4k writes/s',
    slaTarget: '99.99% Availability, P99 < 80ms',
    functionalRequirements: [
      'Low-latency read/write API endpoints with strict idempotency.',
      'Asynchronous fanout pipeline for heavy background processing & notifications.',
      'Real-time telemetry & graceful degradation under regional spikes.',
    ],
    nonFunctionalRequirements: [
      'No single point of failure across ingress, compute, or storage tiers.',
      'Clear caching invalidation and database partitioning strategy.',
      'Predictable backpressure handling when downstream workers lag.',
    ],
    keyBottlenecksToAddress: [
      'Hot-key cache stampede mitigation',
      'Write-path saturation on primary OLTP database',
      'Idempotent queue retries & dead-letter isolation',
    ],
    engine: 'Architecture Scenario Engine',
  };
}

export const SystemDesignWhiteboardPortal: React.FC<SystemDesignWhiteboardPortalProps> = ({
  candidate,
  brief,
  onEvaluated,
  onSpeakPrompt,
  onAppendAudit,
}) => {
  const adaptiveProfile = useMemo(
    () =>
      detectCandidateAdaptiveDomain({
        detectedTitle: candidate.detected_title,
        role: candidate.role,
        extractedSkills: candidate.extracted_skills,
        skillScores: candidate.skill_scores,
        resumeText: candidate.resume_text,
        workHighlights: candidate.work_highlights,
        briefTitle: brief?.job_title,
        briefRequirements: brief?.requirements,
      }),
    [
      brief?.job_title,
      brief?.requirements,
      candidate.detected_title,
      candidate.extracted_skills,
      candidate.resume_text,
      candidate.role,
      candidate.skill_scores,
      candidate.work_highlights,
    ]
  );
  const targetRole = adaptiveProfile.effectiveFocusRole || brief?.job_title || candidate.detected_title || candidate.role || 'Senior Backend Engineer';
  const savedSummary = candidate.rounds?.system_design?.whiteboardSummary;

  const [prompt, setPrompt] = useState<SystemDesignPrompt>(() =>
    buildLocalFallbackPrompt(targetRole)
  );
  const [isLoadingPrompt, setIsLoadingPrompt] = useState(false);

  const [nodes, setNodes] = useState<SystemDesignNode[]>(() => {
    if (savedSummary?.nodes?.length) return savedSummary.nodes;
    return buildStarterTopology().nodes;
  });
  const [edges, setEdges] = useState<SystemDesignEdge[]>(() => {
    if (savedSummary?.edges?.length) return savedSummary.edges;
    return buildStarterTopology().edges;
  });
  const [candidateRationale, setCandidateRationale] = useState<string>(
    savedSummary?.candidateRationale ||
      'Cache-aside Redis layer shields PostgreSQL primary from read spikes. Writes emit idempotent Kafka events via transactional outbox so worker pools absorb bursts without blocking user latency.'
  );
  const [evaluation, setEvaluation] = useState<SystemDesignEvaluationReport | null>(
    savedSummary?.evaluation || null
  );

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [connectFromNodeId, setConnectFromNodeId] = useState<string | null>(null);
  const [activeProtocol, setActiveProtocol] = useState<SystemDesignProtocol>('HTTPS');
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState<number>(savedSummary?.durationSec || 0);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<{
    nodeId: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const loadRolePrompt = useCallback(async () => {
    setIsLoadingPrompt(true);
    setEvalError(null);
    try {
      const nextPrompt = await fetchSystemDesignPromptApi({
        targetRole,
        requirements: brief?.requirements || undefined,
        candidateSkills: candidate.extracted_skills || Object.keys(candidate.skill_scores || {}),
      });
      setPrompt(nextPrompt);
    } catch {
      setPrompt(buildLocalFallbackPrompt(targetRole));
    } finally {
      setIsLoadingPrompt(false);
    }
  }, [targetRole, brief?.requirements, candidate.extracted_skills, candidate.skill_scores]);

  useEffect(() => {
    loadRolePrompt();
  }, [loadRolePrompt]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) || null,
    [nodes, selectedNodeId]
  );

  const clampNodeCoords = useCallback((x: number, y: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const maxX = Math.max(120, (rect?.width || 880) - NODE_WIDTH - 12);
    const maxY = Math.max(100, (rect?.height || 500) - NODE_HEIGHT - 12);
    return {
      x: Math.max(12, Math.min(maxX, Math.round(x))),
      y: Math.max(12, Math.min(maxY, Math.round(y))),
    };
  }, []);

  const addNodeAtPosition = useCallback(
    (item: PaletteItem, rawX?: number, rawY?: number) => {
      const idx = nodes.length;
      const defaultX = 40 + ((idx * 55) % 520);
      const defaultY = 40 + ((idx * 45) % 320);
      const coords = clampNodeCoords(rawX ?? defaultX, rawY ?? defaultY);
      const newNode: SystemDesignNode = {
        id: `node-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        typeId: item.typeId,
        category: item.category,
        label: item.label,
        subtitle: item.subtitle,
        x: coords.x,
        y: coords.y,
        replicas: item.defaultReplicas,
      };
      setNodes((prev) => [...prev, newNode]);
      setSelectedNodeId(newNode.id);
    },
    [nodes.length, clampNodeCoords]
  );

  const handleCanvasDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleCanvasDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const typeId = e.dataTransfer.getData('application/x-sysdesign-type');
    const item = PALETTE_ITEMS.find((p) => p.typeId === typeId);
    if (!item || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left - NODE_WIDTH / 2;
    const y = e.clientY - rect.top - NODE_HEIGHT / 2;
    addNodeAtPosition(item, x, y);
  };

  const handleNodePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    node: SystemDesignNode
  ) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.stopPropagation();

    if (connectFromNodeId) {
      if (connectFromNodeId !== node.id) {
        const duplicate = edges.some(
          (edge) => edge.fromId === connectFromNodeId && edge.toId === node.id
        );
        if (!duplicate) {
          setEdges((prev) => [
            ...prev,
            {
              id: `edge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              fromId: connectFromNodeId,
              toId: node.id,
              protocol: activeProtocol,
            },
          ]);
        }
      }
      setConnectFromNodeId(null);
      setSelectedNodeId(node.id);
      return;
    }

    setSelectedNodeId(node.id);
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    draggingRef.current = {
      nodeId: node.id,
      offsetX: e.clientX - rect.left - node.x,
      offsetY: e.clientY - rect.top - node.y,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleNodePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const nextX = e.clientX - rect.left - draggingRef.current.offsetX;
    const nextY = e.clientY - rect.top - draggingRef.current.offsetY;
    const clamped = clampNodeCoords(nextX, nextY);
    const activeId = draggingRef.current.nodeId;
    setNodes((prev) =>
      prev.map((n) => (n.id === activeId ? { ...n, x: clamped.x, y: clamped.y } : n))
    );
  };

  const handleNodePointerUp = () => {
    draggingRef.current = null;
  };

  const handleDeleteNode = (nodeId: string) => {
    setNodes((prev) => prev.filter((n) => n.id !== nodeId));
    setEdges((prev) => prev.filter((edge) => edge.fromId !== nodeId && edge.toId !== nodeId));
    if (selectedNodeId === nodeId) setSelectedNodeId(null);
    if (connectFromNodeId === nodeId) setConnectFromNodeId(null);
  };

  const handleCycleEdgeProtocol = (edgeId: string) => {
    setEdges((prev) =>
      prev.map((edge) => {
        if (edge.id !== edgeId) return edge;
        const nextIdx = (PROTOCOL_CYCLE.indexOf(edge.protocol) + 1) % PROTOCOL_CYCLE.length;
        return { ...edge, protocol: PROTOCOL_CYCLE[nextIdx] };
      })
    );
  };

  const handleDeleteEdge = (edgeId: string) => {
    setEdges((prev) => prev.filter((edge) => edge.id !== edgeId));
  };

  const handleEvaluateWhiteboard = async () => {
    if (nodes.length < 2) {
      setEvalError('Place at least 2 connected architecture components on the canvas before evaluation.');
      return;
    }
    setIsEvaluating(true);
    setEvalError(null);
    try {
      const report = await evaluateSystemDesignWhiteboardApi({
        prompt,
        targetRole,
        candidateName: candidate.name,
        nodes,
        edges,
        candidateRationale,
      });
      setEvaluation(report);

      const summary: SystemDesignWhiteboardSummary = {
        promptId: prompt.id,
        promptTitle: prompt.title,
        targetRole,
        nodes,
        edges,
        candidateRationale,
        evaluation: report,
        durationSec: Math.max(1, elapsedSec),
        completedAt: new Date().toISOString(),
      };

      if (onEvaluated) {
        onEvaluated(summary);
      }
      if (onAppendAudit) {
        onAppendAudit(
          'System Design Agent',
          `Evaluated whiteboard architecture (${report.totalScore}/100 — ${report.calibratedLevel})`,
          `${candidate.name} (${nodes.length} nodes, ${edges.length} links)`
        );
      }
    } catch (err) {
      setEvalError(
        err instanceof Error ? err.message : 'Unable to evaluate architecture diagram.'
      );
    } finally {
      setIsEvaluating(false);
    }
  };

  const formattedTime = `${String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:${String(
    elapsedSec % 60
  ).padStart(2, '0')}`;

  return (
    <div className="space-y-5">
      {/* Prompt & Scale Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-700 text-[11px] font-bold">
                Interactive System Design Whiteboard
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-mono font-semibold">
                {prompt.targetScale}
              </span>
              <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-mono font-semibold">
                {prompt.slaTarget}
              </span>
            </div>
            <h3 className="text-base font-bold text-slate-900">{prompt.title}</h3>
            <p className="text-xs text-slate-600">
              Candidate: <span className="font-semibold text-slate-900">{candidate.name}</span> &bull; Target Role:{' '}
              <span className="font-semibold text-slate-900">{targetRole}</span> &bull; Expected Traffic:{' '}
              <span className="font-mono text-slate-800">{prompt.qpsEstimate}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="px-2.5 py-1.5 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono font-bold tabular-nums">
              Elapsed {formattedTime}
            </span>
            <button
              type="button"
              onClick={loadRolePrompt}
              disabled={isLoadingPrompt}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingPrompt ? 'animate-spin' : ''}`} />
              <span>{isLoadingPrompt ? 'Generating...' : 'New Role Prompt'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const starter = buildStarterTopology();
                setNodes(starter.nodes);
                setEdges(starter.edges);
                setSelectedNodeId(null);
                setConnectFromNodeId(null);
              }}
              className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-semibold cursor-pointer"
            >
              Seed 3-Tier Starter
            </button>
            <button
              type="button"
              onClick={() => {
                setNodes([]);
                setEdges([]);
                setSelectedNodeId(null);
                setConnectFromNodeId(null);
              }}
              className="px-3 py-1.5 bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 rounded-lg text-xs font-semibold cursor-pointer"
            >
              Clear Canvas
            </button>
          </div>
        </div>

        {/* Requirements Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl space-y-1">
            <span className="font-bold text-slate-800 uppercase tracking-wider text-[10px] block">
              Functional Requirements
            </span>
            <ul className="space-y-1 text-slate-600 list-disc pl-4">
              {prompt.functionalRequirements.slice(0, 3).map((req, idx) => (
                <li key={idx}>{req}</li>
              ))}
            </ul>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl space-y-1">
            <span className="font-bold text-slate-800 uppercase tracking-wider text-[10px] block">
              Non-Functional Targets
            </span>
            <ul className="space-y-1 text-slate-600 list-disc pl-4">
              {prompt.nonFunctionalRequirements.slice(0, 3).map((req, idx) => (
                <li key={idx}>{req}</li>
              ))}
            </ul>
          </div>
          <div className="p-3 bg-amber-50/70 border border-amber-200/80 rounded-xl space-y-1">
            <span className="font-bold text-amber-900 uppercase tracking-wider text-[10px] block">
              Bottlenecks Agent Will Probe
            </span>
            <ul className="space-y-1 text-amber-900 list-disc pl-4">
              {prompt.keyBottlenecksToAddress.slice(0, 3).map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Main Studio Grid: Component Palette + Interactive Canvas */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Architecture Components Palette */}
        <div className="xl:col-span-3 bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-600" />
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Component Library
              </h4>
            </div>
            <span className="text-[11px] font-mono text-slate-500">Drag or Click</span>
          </div>

          <div className="grid grid-cols-2 xl:grid-cols-1 gap-1.5 max-h-[420px] overflow-y-auto pr-1">
            {PALETTE_ITEMS.map((item) => {
              const style = getCategoryStyle(item.category);
              return (
                <button
                  key={item.typeId}
                  type="button"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-sysdesign-type', item.typeId);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  onClick={() => addNodeAtPosition(item)}
                  className="w-full text-left px-2.5 py-2 rounded-xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 transition-colors flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing group"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`p-1.5 rounded-lg bg-slate-900 ${style.accent} shrink-0`}>
                      {renderCategoryIcon(item.category, 'w-3.5 h-3.5')}
                    </span>
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-slate-900 block truncate">
                        {item.label}
                      </span>
                      <span className="text-[10px] text-slate-500 block truncate">
                        {item.subtitle}
                      </span>
                    </div>
                  </div>
                  <Plus className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-600 shrink-0" />
                </button>
              );
            })}
          </div>

          {/* Connection Protocol Selector */}
          <div className="pt-2 border-t border-slate-100 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-slate-700">New Link Protocol</span>
              <span className="text-slate-500 font-mono">{edges.length} links</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {PROTOCOL_CYCLE.map((proto) => (
                <button
                  key={proto}
                  type="button"
                  onClick={() => setActiveProtocol(proto)}
                  className={`px-2 py-1 rounded text-[11px] font-mono font-semibold border cursor-pointer transition-colors ${
                    activeProtocol === proto
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {proto}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Click <span className="font-semibold text-slate-700">Link</span> on any canvas block, then click a target block to wire data flow. Click an edge label to cycle protocol.
            </p>
          </div>
        </div>

        {/* Right: Interactive Whiteboard Canvas + Node Inspector */}
        <div className="xl:col-span-9 space-y-3">
          {/* Canvas Toolbar / Node Inspector */}
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            {connectFromNodeId ? (
              <div className="flex items-center gap-2 text-indigo-700 font-semibold">
                <Link2 className="w-4 h-4 animate-pulse" />
                <span>
                  Wiring <span className="font-mono">{activeProtocol}</span> link from{' '}
                  <strong>{nodes.find((n) => n.id === connectFromNodeId)?.label}</strong> — click destination node on canvas
                </span>
                <button
                  type="button"
                  onClick={() => setConnectFromNodeId(null)}
                  className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : selectedNode ? (
              <div className="flex flex-wrap items-center gap-2.5 w-full">
                <span className="font-bold text-slate-700 uppercase text-[10px] tracking-wider">
                  Selected:
                </span>
                <input
                  type="text"
                  value={selectedNode.label}
                  onChange={(e) =>
                    setNodes((prev) =>
                      prev.map((n) => (n.id === selectedNode.id ? { ...n, label: e.target.value } : n))
                    )
                  }
                  className="px-2.5 py-1 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 w-40"
                />
                <select
                  value={selectedNode.replicas || 'Auto-Scale'}
                  onChange={(e) =>
                    setNodes((prev) =>
                      prev.map((n) =>
                        n.id === selectedNode.id ? { ...n, replicas: e.target.value } : n
                      )
                    )
                  }
                  className="px-2.5 py-1 border border-slate-300 rounded-lg text-xs font-mono text-slate-800 bg-white"
                >
                  {REPLICA_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                  {selectedNode.replicas && !REPLICA_OPTIONS.includes(selectedNode.replicas) && (
                    <option value={selectedNode.replicas}>{selectedNode.replicas}</option>
                  )}
                </select>
                <input
                  type="text"
                  value={selectedNode.strategy || ''}
                  placeholder="Partition key, TTL, or failover note..."
                  onChange={(e) =>
                    setNodes((prev) =>
                      prev.map((n) =>
                        n.id === selectedNode.id ? { ...n, strategy: e.target.value } : n
                      )
                    )
                  }
                  className="px-2.5 py-1 border border-slate-300 rounded-lg text-xs text-slate-700 flex-1 min-w-[180px]"
                />
                <button
                  type="button"
                  onClick={() => handleDeleteNode(selectedNode.id)}
                  className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between w-full text-slate-500">
                <span>
                  Drag blocks to arrange topology &bull; Drop components from the left library &bull; Click any block to edit replicas &amp; sharding notes
                </span>
                <span className="font-mono font-semibold text-slate-700 tabular-nums">
                  {nodes.length} Components &bull; {edges.length} Connections
                </span>
              </div>
            )}
          </div>

          {/* Interactive Dark Architecture Whiteboard Canvas */}
          <div
            ref={canvasRef}
            onDragOver={handleCanvasDragOver}
            onDrop={handleCanvasDrop}
            onClick={() => {
              setSelectedNodeId(null);
              if (connectFromNodeId) setConnectFromNodeId(null);
            }}
            className="relative h-[500px] w-full rounded-2xl border border-slate-800 bg-slate-950 overflow-hidden select-none shadow-inner"
            style={{
              backgroundImage: 'radial-gradient(rgba(148, 163, 184, 0.22) 1px, transparent 1px)',
              backgroundSize: '20px 20px',
            }}
          >
            {/* SVG Edges Layer */}
            <svg className="absolute inset-0 w-full h-full pointer-events-none">
              <defs>
                <marker
                  id="sysdesign-arrow"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#818cf8" />
                </marker>
              </defs>
              {edges.map((edge) => {
                const fromNode = nodes.find((n) => n.id === edge.fromId);
                const toNode = nodes.find((n) => n.id === edge.toId);
                if (!fromNode || !toNode) return null;

                const x1 = fromNode.x + NODE_WIDTH / 2;
                const y1 = fromNode.y + NODE_HEIGHT / 2;
                const x2 = toNode.x + NODE_WIDTH / 2;
                const y2 = toNode.y + NODE_HEIGHT / 2;
                const dx = (x2 - x1) * 0.45;
                const pathD = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

                return (
                  <path
                    key={edge.id}
                    d={pathD}
                    fill="none"
                    stroke={edge.protocol === 'Async' ? '#e879f9' : edge.protocol === 'Cache' ? '#fbbf24' : '#818cf8'}
                    strokeWidth={2}
                    strokeDasharray={edge.protocol === 'Async' ? '6 4' : undefined}
                    markerEnd="url(#sysdesign-arrow)"
                    opacity={0.85}
                  />
                );
              })}
            </svg>

            {/* Interactive Edge Labels Overlay */}
            {edges.map((edge) => {
              const fromNode = nodes.find((n) => n.id === edge.fromId);
              const toNode = nodes.find((n) => n.id === edge.toId);
              if (!fromNode || !toNode) return null;
              const midX = (fromNode.x + toNode.x + NODE_WIDTH) / 2;
              const midY = (fromNode.y + toNode.y + NODE_HEIGHT) / 2;
              return (
                <div
                  key={`label-${edge.id}`}
                  style={{ left: midX, top: midY }}
                  onClick={(e) => e.stopPropagation()}
                  className="absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-0.5 bg-slate-900/95 border border-slate-700 rounded-md px-1.5 py-0.5 shadow-sm z-10"
                >
                  <button
                    type="button"
                    onClick={() => handleCycleEdgeProtocol(edge.id)}
                    title="Click to cycle protocol"
                    className="text-[10px] font-mono font-bold text-indigo-300 hover:text-white cursor-pointer"
                  >
                    {edge.protocol}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteEdge(edge.id)}
                    title="Remove connection"
                    className="text-slate-500 hover:text-rose-400 ml-1 text-[10px] leading-none cursor-pointer"
                  >
                    &times;
                  </button>
                </div>
              );
            })}

            {/* Architecture Nodes */}
            {nodes.map((node) => {
              const style = getCategoryStyle(node.category);
              const isSelected = selectedNodeId === node.id;
              const isSource = connectFromNodeId === node.id;
              return (
                <div
                  key={node.id}
                  onPointerDown={(e) => handleNodePointerDown(e, node)}
                  onPointerMove={handleNodePointerMove}
                  onPointerUp={handleNodePointerUp}
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    left: node.x,
                    top: node.y,
                    width: NODE_WIDTH,
                    minHeight: NODE_HEIGHT,
                  }}
                  className={`absolute rounded-xl border p-2.5 cursor-move transition-shadow z-20 ${
                    style.border
                  } ${
                    isSource
                      ? 'ring-2 ring-amber-400 shadow-lg shadow-amber-500/20'
                      : isSelected
                        ? 'ring-2 ring-indigo-400 shadow-lg shadow-indigo-500/20'
                        : 'hover:border-slate-500'
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={`${style.accent} shrink-0`}>
                        {renderCategoryIcon(node.category, 'w-3.5 h-3.5')}
                      </span>
                      <span className="text-[11px] font-bold text-slate-100 truncate">
                        {node.label}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConnectFromNodeId(
                          connectFromNodeId === node.id ? null : node.id
                        );
                      }}
                      title="Connect to another component"
                      className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border cursor-pointer shrink-0 ${
                        isSource
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-indigo-400 hover:text-white'
                      }`}
                    >
                      {isSource ? 'Source' : 'Link'}
                    </button>
                  </div>

                  <p className="text-[10px] text-slate-400 truncate mt-1">{node.subtitle}</p>

                  <div className="flex items-center justify-between gap-1 mt-1.5">
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[9px] font-mono font-semibold truncate ${style.badge}`}
                    >
                      {node.replicas || 'Auto-Scale'}
                    </span>
                    {node.strategy && (
                      <span
                        title={node.strategy}
                        className="text-[9px] text-emerald-300 font-mono truncate max-w-[68px]"
                      >
                        annotated
                      </span>
                    )}
                  </div>
                </div>
              );
            })}

            {nodes.length === 0 && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-400 text-xs pointer-events-none">
                <Server className="w-7 h-7 text-slate-600 mb-2" />
                <p className="font-semibold text-slate-300">
                  Drag components from the left palette or click Seed 3-Tier Starter
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Wire APIs, caches, queues, and replicated DBs to evaluate scalability
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Trade-off Narrative + Submit for AI Agent Evaluation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
              <MessageSquare className="w-4 h-4 text-indigo-600" />
              <span>Trade-Off &amp; Capacity Rationale</span>
            </h4>
            <span className="text-[11px] text-slate-500 font-mono">
              Evaluated alongside diagram
            </span>
          </div>
          <textarea
            value={candidateRationale}
            onChange={(e) => setCandidateRationale(e.target.value)}
            rows={5}
            placeholder="Explain CAP theorem trade-offs, DB sharding key, cache invalidation, backpressure handling, and multi-AZ failover..."
            className="w-full p-3 border border-slate-300 rounded-xl text-xs text-slate-800 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 leading-relaxed"
          />

          {evalError && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{evalError}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleEvaluateWhiteboard}
            disabled={isEvaluating}
            className="w-full py-3 bg-[#6743ee] hover:bg-[#5637d2] disabled:bg-slate-300 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
          >
            {isEvaluating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Evaluating Architecture &amp; Trade-Offs...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Evaluate Trade-Offs &amp; Score Scalability</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>

        {/* AI Evaluation Report Panel */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
          {!evaluation ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-8 space-y-2">
              <Sparkles className="w-7 h-7 text-indigo-400" />
              <p className="text-sm font-bold text-slate-800">
                Agent Scalability Scorecard Ready
              </p>
              <p className="text-xs text-slate-500 max-w-md">
                Arrange nodes, connect data flows, annotate sharding/caching rules, and click Evaluate Trade-Offs to compute Scalability, Reliability, Data Modeling, and Trade-Off scores.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-700 text-[11px] font-bold">
                      {evaluation.calibratedLevel}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">
                      {evaluation.engine}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 font-medium mt-1.5">
                    {evaluation.summaryVerdict}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">
                    Architecture Score
                  </span>
                  <span
                    className={`text-2xl font-black font-mono tabular-nums ${
                      evaluation.totalScore >= 80
                        ? 'text-emerald-600'
                        : evaluation.totalScore >= 60
                          ? 'text-indigo-600'
                          : 'text-amber-600'
                    }`}
                  >
                    {evaluation.totalScore}
                    <span className="text-xs text-slate-400 font-semibold">/100</span>
                  </span>
                </div>
              </div>

              {/* 4 Dimension Bars */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: 'Scalability', score: evaluation.scalabilityScore },
                  { label: 'Reliability / HA', score: evaluation.reliabilityScore },
                  { label: 'Data Modeling', score: evaluation.dataModelingScore },
                  { label: 'Trade-Offs', score: evaluation.tradeoffScore },
                ].map((metric) => (
                  <div
                    key={metric.label}
                    className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-700">{metric.label}</span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {metric.score}%
                      </span>
                    </div>
                    <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          metric.score >= 80
                            ? 'bg-emerald-500'
                            : metric.score >= 60
                              ? 'bg-indigo-500'
                              : 'bg-amber-500'
                        }`}
                        style={{ width: `${Math.max(4, Math.min(100, metric.score))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Strengths & Bottleneck Risks */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-1.5">
                  <span className="font-bold text-emerald-900 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Strength Highlights</span>
                  </span>
                  <ul className="space-y-1 text-emerald-900 list-disc pl-4">
                    {evaluation.strengthHighlights.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl space-y-1.5">
                  <span className="font-bold text-amber-900 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                    <span>Bottlenecks &amp; Trade-Off Critiques</span>
                  </span>
                  <ul className="space-y-1 text-amber-900 list-disc pl-4">
                    {[...evaluation.bottleneckRisks, ...evaluation.tradeoffCritiques]
                      .slice(0, 4)
                      .map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                  </ul>
                </div>
              </div>

              {/* Recommended Live Follow-up Probe */}
              <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 block">
                    Agent Next Follow-Up Probe
                  </span>
                  <p className="text-indigo-950 font-medium mt-0.5">
                    &ldquo;{evaluation.recommendedNextProbe}&rdquo;
                  </p>
                </div>
                {onSpeakPrompt && (
                  <button
                    type="button"
                    onClick={() => onSpeakPrompt(evaluation.recommendedNextProbe)}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Ask Candidate Aloud</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
