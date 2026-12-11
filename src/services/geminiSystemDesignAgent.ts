import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  SystemDesignEdge,
  SystemDesignEvaluationReport,
  SystemDesignNode,
  SystemDesignPrompt,
} from '../types/index.ts';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured; using deterministic architecture evaluator.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getModelName(): string {
  const configured = process.env.GEMINI_MODEL?.trim();
  if (
    configured &&
    !configured.includes('1.5') &&
    !configured.includes('2.0') &&
    !configured.includes('gemini-pro')
  ) {
    return configured;
  }
  return 'gemini-4-hydrogen';
}

function buildFallbackPrompt(targetRole: string): SystemDesignPrompt {
  const lower = targetRole.toLowerCase();
  if (/\b(data|ml|ai|analytics|feature)\b/.test(lower)) {
    return {
      id: `sd-prompt-ml-${Date.now()}`,
      title: 'Design a Real-Time ML Feature Store & Low-Latency Inference Pipeline',
      domainLabel: 'ML Platform & Data Infrastructure',
      targetScale: '50M active entities · Online + Offline feature parity',
      qpsEstimate: '120k feature reads/sec · 45k streaming events/sec',
      slaTarget: 'p99 < 18ms online lookup · 99.99% availability',
      functionalRequirements: [
        'Ingest streaming user/transaction events and materialize sliding-window aggregations.',
        'Serve low-latency feature vectors to online inference APIs with point-in-time correctness.',
        'Backfill historical feature snapshots to object storage for model training without skew.',
      ],
      nonFunctionalRequirements: [
        'Strict read-after-write bounded staleness (< 2s for hot fraud/ranking features).',
        'No single point of failure across cache, stream processor, and feature registry.',
        'Graceful degradation with fallback defaults if Redis or downstream stores spike.',
      ],
      keyBottlenecksToAddress: [
        'Hot-key thundering herd on viral entities in Redis',
        'Online/offline training-serving feature drift',
        'Consumer lag during traffic bursts',
      ],
      engine: 'Deterministic Architecture Prompt Bank',
    };
  }

  return {
    id: `sd-prompt-be-${Date.now()}`,
    title: 'Design a Multi-Region Distributed Rate Limiter & Webhook Delivery Engine',
    domainLabel: 'Senior Backend & Distributed Systems',
    targetScale: '100M daily events · 250k tenant webhooks',
    qpsEstimate: '180k API RPS · 60k outbound webhook deliveries/sec',
    slaTarget: 'p99 < 25ms ingress check · Zero silent webhook drops',
    functionalRequirements: [
      'Enforce per-tenant sliding-window rate limits across distributed API gateways.',
      'Persistently enqueue accepted webhook payloads and dispatch with exponential backoff + jitter.',
      'Route poisoned or repeatedly failing endpoints to a Dead-Letter Queue (DLQ) with replay UI.',
    ],
    nonFunctionalRequirements: [
      'High availability across multiple availability zones with resilient failover.',
      'At-least-once delivery semantics with idempotency keys preventing duplicate downstream side effects.',
      'Isolation between noisy-neighbor tenants and tier-1 webhook traffic.',
    ],
    keyBottlenecksToAddress: [
      'Gateway-to-cache round-trip latency and split-brain quota drift',
      'Slow webhook consumer backpressure starving healthy tenants',
      'Database write contention under retry storms',
    ],
    engine: 'Deterministic Architecture Prompt Bank',
  };
}

function analyzeTopologyDeterministically(params: {
  prompt: SystemDesignPrompt;
  targetRole: string;
  nodes: SystemDesignNode[];
  edges: SystemDesignEdge[];
  candidateRationale: string;
}): SystemDesignEvaluationReport {
  const nodes = params.nodes;
  const edges = params.edges;
  const rationale = params.candidateRationale.trim();
  const rationaleLower = rationale.toLowerCase();

  const hasClient = nodes.some((n) => n.category === 'client');
  const hasGatewayOrLb = nodes.some((n) => n.category === 'gateway');
  const serviceNodes = nodes.filter((n) => n.category === 'service');
  const cacheNodes = nodes.filter((n) => n.category === 'cache');
  const queueNodes = nodes.filter((n) => n.category === 'queue');
  const dbNodes = nodes.filter((n) => n.category === 'database');
  const storageNodes = nodes.filter((n) => n.category === 'storage');
  const obsNodes = nodes.filter((n) => n.category === 'observability');

  // Connectivity graph analysis
  const connectedNodeIds = new Set<string>();
  for (const e of edges) {
    connectedNodeIds.add(e.fromId);
    connectedNodeIds.add(e.toId);
  }
  const isolatedNodes = nodes.filter((n) => !connectedNodeIds.has(n.id));
  const asyncEdgeCount = edges.filter((e) => e.protocol === 'Async').length;
  const multiReplicaCount = nodes.filter((n) =>
    /(2x|3x|multi|auto|cluster|shard|replica)/i.test(n.replicas || '')
  ).length;

  let scalability = 35;
  if (hasGatewayOrLb) scalability += 16;
  if (serviceNodes.length >= 2) scalability += 14;
  else if (serviceNodes.length === 1) scalability += 7;
  if (cacheNodes.length >= 1) scalability += 16;
  if (queueNodes.length >= 1 && asyncEdgeCount >= 1) scalability += 12;
  if (multiReplicaCount >= 2) scalability += 7;

  let reliability = 35;
  if (hasGatewayOrLb) reliability += 12;
  if (multiReplicaCount >= 2) reliability += 15;
  if (queueNodes.length >= 1) reliability += 12;
  if (obsNodes.length >= 1) reliability += 14;
  if (dbNodes.length >= 2 || /replica|failover|multi-az/i.test(rationaleLower)) {
    reliability += 12;
  }

  let dataModeling = 35;
  if (dbNodes.length >= 1) dataModeling += 22;
  if (dbNodes.length >= 2 || storageNodes.length >= 1) dataModeling += 15;
  if (cacheNodes.length >= 1) dataModeling += 10;
  if (/shard|partition|index|ttl|evict|consistency|idempoten|schema|acid/i.test(rationaleLower)) {
    dataModeling += 18;
  }

  let tradeoff = 32;
  if (rationale.length >= 60) tradeoff += 16;
  if (rationale.length >= 160) tradeoff += 14;
  if (/latency|throughput|trade-?off|cap|eventual|strong|consistency|cost|backpressure|dlq|jitter|rate/i.test(rationaleLower)) {
    tradeoff += 28;
  }
  if (isolatedNodes.length === 0 && edges.length >= Math.max(2, nodes.length - 1)) {
    tradeoff += 10;
  }

  // Penalize severely under-designed canvases cleanly
  if (nodes.length < 3 || edges.length < 2) {
    scalability = Math.min(scalability, 48);
    reliability = Math.min(reliability, 45);
    dataModeling = Math.min(dataModeling, 45);
  }

  scalability = Math.max(15, Math.min(100, Math.round(scalability)));
  reliability = Math.max(15, Math.min(100, Math.round(reliability)));
  dataModeling = Math.max(15, Math.min(100, Math.round(dataModeling)));
  tradeoff = Math.max(15, Math.min(100, Math.round(tradeoff)));

  const totalScore = Math.round(
    scalability * 0.3 + reliability * 0.25 + dataModeling * 0.25 + tradeoff * 0.2
  );

  const calibratedLevel =
    totalScore >= 86
      ? 'Staff / Principal Architect Bar'
      : totalScore >= 74
        ? 'Senior Engineer Bar'
        : totalScore >= 58
          ? 'Mid-Level Systems Bar'
          : 'Foundational / Needs Depth';

  const strengths: string[] = [];
  if (hasGatewayOrLb && hasClient) {
    strengths.push('Separated ingress/API gateway routing cleanly in front of application services.');
  }
  if (cacheNodes.length > 0) {
    strengths.push('Included dedicated caching tier to absorb hot reads and protect database p99 latency.');
  }
  if (queueNodes.length > 0) {
    strengths.push('Decoupled bursty workloads with asynchronous queuing for backpressure isolation.');
  }
  if (obsNodes.length > 0) {
    strengths.push('Explicitly modeled observability/telemetry for bottleneck & SLA alerting.');
  }
  if (strengths.length === 0) {
    strengths.push(`Placed ${nodes.length} architectural component(s) with ${edges.length} data flow connection(s).`);
  }

  const risks: string[] = [];
  if (!hasGatewayOrLb) {
    risks.push('Missing API Gateway / Load Balancer ingress layer — traffic distribution and TLS/rate-limiting boundaries unclear.');
  }
  if (cacheNodes.length === 0) {
    risks.push('No caching layer modeled — database faces full QPS directly under burst load.');
  }
  if (queueNodes.length === 0) {
    risks.push('No async message queue/broker — synchronous spikes may cascade downstream failures.');
  }
  if (dbNodes.length < 2 && storageNodes.length === 0) {
    risks.push('Single storage node without visible read replica, sharding, or cold storage tier.');
  }
  if (!obsNodes.length) {
    risks.push('No observability/metrics/DLQ alerting node attached to monitor p99 SLA regressions.');
  }
  if (isolatedNodes.length > 0) {
    risks.push(
      `${isolatedNodes.length} disconnected node(s) on canvas (${isolatedNodes.map((n) => n.label).slice(0, 3).join(', ')}).`
    );
  }

  const critiques: string[] = [];
  if (rationale.length < 60) {
    critiques.push('Architectural trade-off narrative is brief — articulate consistency vs availability, partitioning keys, and failover choices.');
  } else {
    critiques.push('Trade-off notes reference concrete design reasoning; probe deeper into failure blast radius and schema/partition skew.');
  }
  if (multiReplicaCount < 2) {
    critiques.push('Specify horizontal replication / Multi-AZ redundancy on stateful databases and stateless service tiers.');
  }

  const recommendedNextProbe =
    cacheNodes.length === 0
      ? 'At 10x peak traffic, how would you prevent database CPU saturation without serving stale quota or entity state?'
      : queueNodes.length === 0
        ? 'If a downstream dependency degrades to 5s latency, how do you stop thread/connection pool exhaustion across callers?'
        : 'Walk through how your storage partitioning strategy handles a 1% hot tenant generating 40% of total write QPS.';

  return {
    totalScore,
    scalabilityScore: scalability,
    reliabilityScore: reliability,
    dataModelingScore: dataModeling,
    tradeoffScore: tradeoff,
    calibratedLevel,
    summaryVerdict: `${calibratedLevel} (${totalScore}/100): Evaluated ${nodes.length} nodes & ${edges.length} edges against ${params.prompt.qpsEstimate}.`,
    strengthHighlights: strengths.slice(0, 4),
    bottleneckRisks: risks.slice(0, 4),
    tradeoffCritiques: critiques.slice(0, 3),
    recommendedNextProbe,
    engine: 'Deterministic Graph & Scalability Analyzer',
    evaluatedAt: new Date().toISOString(),
  };
}

export async function generateSystemDesignPromptWithGemini(params: {
  targetRole: string;
  requirements?: string;
  candidateSkills?: string[];
}): Promise<SystemDesignPrompt> {
  const fallback = buildFallbackPrompt(params.targetRole);
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return fallback;

  try {
    const ai = getAiClient();
    const model = getModelName();
    const response = await ai.models.generateContent({
      model,
      contents: `Generate a realistic senior-level System Design Whiteboard prompt tailored to this interview role.
Role: ${params.targetRole}
Requirements: ${(params.requirements || '').slice(0, 400)}
Candidate Skills: ${(params.candidateSkills || []).slice(0, 10).join(', ')}

Keep it concise, concrete with realistic QPS / scale / latency SLAs, and focused on distributed architecture trade-offs.`,
      config: {
        systemInstruction:
          'You are a Principal Systems Architect conducting a senior/staff architecture whiteboard round. Return clean JSON matching the schema.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            domainLabel: { type: Type.STRING },
            targetScale: { type: Type.STRING },
            qpsEstimate: { type: Type.STRING },
            slaTarget: { type: Type.STRING },
            functionalRequirements: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            nonFunctionalRequirements: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            keyBottlenecksToAddress: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: [
            'title',
            'domainLabel',
            'targetScale',
            'qpsEstimate',
            'slaTarget',
            'functionalRequirements',
            'nonFunctionalRequirements',
            'keyBottlenecksToAddress',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<SystemDesignPrompt>;
    if (!parsed.title || !Array.isArray(parsed.functionalRequirements)) {
      return fallback;
    }

    return {
      id: `sd-prompt-${Date.now()}`,
      title: parsed.title,
      domainLabel: parsed.domainLabel || fallback.domainLabel,
      targetScale: parsed.targetScale || fallback.targetScale,
      qpsEstimate: parsed.qpsEstimate || fallback.qpsEstimate,
      slaTarget: parsed.slaTarget || fallback.slaTarget,
      functionalRequirements: parsed.functionalRequirements.slice(0, 4),
      nonFunctionalRequirements: (parsed.nonFunctionalRequirements || fallback.nonFunctionalRequirements).slice(0, 4),
      keyBottlenecksToAddress: (parsed.keyBottlenecksToAddress || fallback.keyBottlenecksToAddress).slice(0, 4),
      engine: `Gemini Architect (${model})`,
    };
  } catch {
    return fallback;
  }
}

export async function evaluateSystemDesignWhiteboardWithGemini(params: {
  prompt: SystemDesignPrompt;
  targetRole: string;
  candidateName: string;
  nodes: SystemDesignNode[];
  edges: SystemDesignEdge[];
  candidateRationale: string;
}): Promise<SystemDesignEvaluationReport> {
  const baseline = analyzeTopologyDeterministically(params);
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return baseline;

  try {
    const ai = getAiClient();
    const model = getModelName();

    const topologySummary = {
      nodeCount: params.nodes.length,
      nodes: params.nodes.map((n) => ({
        id: n.id,
        category: n.category,
        label: n.label,
        replicas: n.replicas || '1x',
        strategy: n.strategy || 'default',
      })),
      edges: params.edges.map((e) => {
        const from = params.nodes.find((n) => n.id === e.fromId)?.label || e.fromId;
        const to = params.nodes.find((n) => n.id === e.toId)?.label || e.toId;
        return `${from} --[${e.protocol}${e.label ? ` / ${e.label}` : ''}]--> ${to}`;
      }),
    };

    const response = await ai.models.generateContent({
      model,
      contents: `Evaluate this candidate's interactive architecture diagram and written trade-offs strictly like a Staff Engineering hiring panel.

Candidate: ${params.candidateName} (${params.targetRole})
Prompt: ${params.prompt.title}
Target Scale: ${params.prompt.targetScale} | QPS: ${params.prompt.qpsEstimate} | SLA: ${params.prompt.slaTarget}
Functional Requirements: ${params.prompt.functionalRequirements.join(' ; ')}
Non-Functional Requirements: ${params.prompt.nonFunctionalRequirements.join(' ; ')}

Whiteboard Graph:
${JSON.stringify(topologySummary, null, 2)}

Candidate Trade-Off & Scaling Notes:
"${params.candidateRationale.slice(0, 2500)}"

Score 0-100 accurately across scalabilityScore, reliabilityScore, dataModelingScore, tradeoffScore, and overall totalScore. Identify exact SPOFs, missing caches/queues/replicas if any, concrete trade-off critiques, and 1 sharp live follow-up probe question.`,
      config: {
        systemInstruction:
          'You are a Principal Systems Architect evaluating an interactive system design whiteboard. Be rigorous, constructive, and specific to the nodes and connections present.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            totalScore: { type: Type.INTEGER },
            scalabilityScore: { type: Type.INTEGER },
            reliabilityScore: { type: Type.INTEGER },
            dataModelingScore: { type: Type.INTEGER },
            tradeoffScore: { type: Type.INTEGER },
            calibratedLevel: { type: Type.STRING },
            summaryVerdict: { type: Type.STRING },
            strengthHighlights: { type: Type.ARRAY, items: { type: Type.STRING } },
            bottleneckRisks: { type: Type.ARRAY, items: { type: Type.STRING } },
            tradeoffCritiques: { type: Type.ARRAY, items: { type: Type.STRING } },
            recommendedNextProbe: { type: Type.STRING },
          },
          required: [
            'totalScore',
            'scalabilityScore',
            'reliabilityScore',
            'dataModelingScore',
            'tradeoffScore',
            'calibratedLevel',
            'summaryVerdict',
            'strengthHighlights',
            'bottleneckRisks',
            'tradeoffCritiques',
            'recommendedNextProbe',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<SystemDesignEvaluationReport>;
    if (typeof parsed.totalScore !== 'number') {
      return baseline;
    }

    const clamp = (n: number | undefined, fb: number) =>
      Math.max(10, Math.min(100, Math.round(typeof n === 'number' ? n : fb)));

    return {
      totalScore: clamp(parsed.totalScore, baseline.totalScore),
      scalabilityScore: clamp(parsed.scalabilityScore, baseline.scalabilityScore),
      reliabilityScore: clamp(parsed.reliabilityScore, baseline.reliabilityScore),
      dataModelingScore: clamp(parsed.dataModelingScore, baseline.dataModelingScore),
      tradeoffScore: clamp(parsed.tradeoffScore, baseline.tradeoffScore),
      calibratedLevel: parsed.calibratedLevel || baseline.calibratedLevel,
      summaryVerdict: parsed.summaryVerdict || baseline.summaryVerdict,
      strengthHighlights: (parsed.strengthHighlights || baseline.strengthHighlights).slice(0, 5),
      bottleneckRisks: (parsed.bottleneckRisks || baseline.bottleneckRisks).slice(0, 5),
      tradeoffCritiques: (parsed.tradeoffCritiques || baseline.tradeoffCritiques).slice(0, 4),
      recommendedNextProbe: parsed.recommendedNextProbe || baseline.recommendedNextProbe,
      engine: `Gemini Staff Architect (${model})`,
      evaluatedAt: new Date().toISOString(),
    };
  } catch {
    return baseline;
  }
}
