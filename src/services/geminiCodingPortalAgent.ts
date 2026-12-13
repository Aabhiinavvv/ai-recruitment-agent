import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import vm from 'node:vm';
import { executeRealJsTsSandbox } from './codeSandboxRunner.ts';
import {
  detectCandidateAdaptiveDomain,
  DIFFICULTY_WEIGHT_POINTS,
} from './codingRankingService.ts';
import type {
  CodingChallengeProblem,
  CodingChallengeTestCase,
  CodingDifficulty,
  CodingProblemDomain,
  ProctorFrameAnalysisResult,
} from '../types/index.ts';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Using domain fallback generator.'
    );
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

const LEVEL_TO_DIFFICULTY: Record<1 | 2 | 3 | 4, CodingDifficulty> = {
  1: 'Easy',
  2: 'Medium',
  3: 'Hard',
  4: 'Expert',
};

const LEVEL_TIME_LIMIT_SEC: Record<1 | 2 | 3 | 4, number> = {
  1: 420, // 7 min
  2: 600, // 10 min
  3: 840, // 14 min
  4: 1080, // 18 min
};

/**
 * Curated domain-partitioned coding challenge bank across all 4 difficulty tiers.
 * Every single problem executes live in Node V8 VM with deterministic TypeScript & JavaScript templates.
 */
const FALLBACK_PROBLEMS: Record<
  CodingProblemDomain,
  Record<1 | 2 | 3 | 4, Omit<CodingChallengeProblem, 'id' | 'engine' | 'generatedAt'>>
> = {
  data_science: {
    1: {
      title: 'Mean-Imputed Z-Score Anomaly Detector',
      domain: 'data_science',
      domainLabel: 'Data Science & Statistical Modeling',
      difficulty: 'Easy',
      difficultyLevel: 1,
      timeLimitSec: 420,
      pointsWeight: 100,
      problemStatement:
        'In telemetry and sensor analytics, missing readings (`null`) must be imputed before computing standardized anomaly flags.\n\n' +
        'Implement `detectAnomalies(series, zThreshold)` which:\n' +
        '1. Replaces every `null` reading with the arithmetic mean of all valid numeric readings (if all readings are `null` or empty, return `[]`).\n' +
        '2. Computes population mean μ and population standard deviation σ over the imputed array.\n' +
        '3. If σ === 0, returns `[]`. Otherwise returns the 0-based indices where `Math.abs((value - μ) / σ) >= zThreshold`, sorted ascending.',
      examples: [
        {
          input: 'series = [10, 12, null, 11, 45, 10], zThreshold = 1.8',
          output: '[4]',
          explanation: 'Valid values average 17.6; index 4 (value 45) has |z| >= 1.8.',
        },
        {
          input: 'series = [5, 5, null, 5], zThreshold = 1.5',
          output: '[]',
          explanation: 'Imputed series is all 5s, so standard deviation σ = 0.',
        },
      ],
      constraints: [
        '0 <= series.length <= 10^4',
        'zThreshold > 0',
        'Population standard deviation: sqrt(sum((x - mean)^2) / n)',
      ],
      functionSignature:
        'function detectAnomalies(series: (number | null)[], zThreshold: number): number[]',
      starterTemplates: {
        typescript: `function detectAnomalies(series: (number | null)[], zThreshold: number): number[] {
  // 1. Impute null values using mean of non-null readings
  // 2. Compute population mean and standard deviation
  // 3. Return indices where |(x - mean) / std| >= zThreshold
  return [];
}`,
        javascript: `function detectAnomalies(series, zThreshold) {
  // 1. Impute null values using mean of non-null readings
  // 2. Compute population mean and standard deviation
  // 3. Return indices where |(x - mean) / std| >= zThreshold
  return [];
}`,
      },
      testCases: [
        {
          id: 'ds-1-t1',
          description: 'Detects upper spike after mean imputation',
          input: '([10, 12, null, 11, 45, 10], 1.8)',
          expected: '[4]',
          runnerCode:
            'const actual = detectAnomalies([10, 12, null, 11, 45, 10], 1.8); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, [4]) };',
        },
        {
          id: 'ds-1-t2',
          description: 'Handles zero variance cleanly without NaN',
          input: '([5, 5, null, 5], 1.5)',
          expected: '[]',
          runnerCode:
            'const actual = detectAnomalies([5, 5, null, 5], 1.5); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, []) };',
        },
        {
          id: 'ds-1-t3',
          description: 'Detects negative lower-tail outlier',
          input: '([100, 102, 98, -20, 101, 99], 1.9)',
          expected: '[3]',
          runnerCode:
            'const actual = detectAnomalies([100, 102, 98, -20, 101, 99], 1.9); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, [3]) };',
        },
        {
          id: 'ds-1-h1',
          description: 'All-null array edge case',
          input: '([null, null], 2.0)',
          expected: '[]',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const actual = detectAnomalies([null, null], 2.0); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, []) };',
        },
        {
          id: 'ds-1-h2',
          description: 'Empty series edge case',
          input: '([], 1.5)',
          expected: '[]',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const actual = detectAnomalies([], 1.5); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, []) };',
        },
      ],
      interviewerHint: 'Watch out for division by zero when all valid points are identical.',
    },
    2: {
      title: 'Pearson Feature Correlation Selector',
      domain: 'data_science',
      domainLabel: 'Data Science & Statistical Modeling',
      difficulty: 'Medium',
      difficultyLevel: 2,
      timeLimitSec: 600,
      pointsWeight: 200,
      problemStatement:
        'Before fitting a linear or tree model, you want to rank candidate numerical features by absolute Pearson correlation `|r|` against a target vector `y`.\n\n' +
        'Implement `topCorrelatedFeatures(features, target, topK)` where `features` is an array of `{ name: string; values: number[] }` and `target` is `number[]`.\n' +
        'Return the top `topK` feature names sorted descending by `|r|` (round `|r|` to 9 decimals when breaking ties, tie-break alphabetically by `name`).\n' +
        'Treat constant features (zero variance) as `|r| = 0`.',
      examples: [
        {
          input:
            'features=[{name:"clicks",values:[1,2,3,4]},{name:"noise",values:[2,2,2,2]},{name:"churnRisk",values:[8,6,4,2]}], target=[10,20,30,40], topK=2',
          output: '["churnRisk","clicks"] (tie at |r|=1.0 broken alphabetically)',
        },
      ],
      constraints: [
        '1 <= features.length <= 200',
        'All values arrays match target.length >= 2',
        'Pearson r = cov(x, y) / (std(x) * std(y))',
      ],
      functionSignature:
        'function topCorrelatedFeatures(features: { name: string; values: number[] }[], target: number[], topK: number): string[]',
      starterTemplates: {
        typescript: `interface FeatureColumn {
  name: string;
  values: number[];
}

function topCorrelatedFeatures(features: FeatureColumn[], target: number[], topK: number): string[] {
  // Compute absolute Pearson correlation |r| for each feature vs target
  // Sort by |r| descending, then name ascending
  return [];
}`,
        javascript: `function topCorrelatedFeatures(features, target, topK) {
  // Compute absolute Pearson correlation |r| for each feature vs target
  // Sort by |r| descending, then name ascending
  return [];
}`,
      },
      testCases: [
        {
          id: 'ds-2-t1',
          description: 'Ranks perfect positive & negative correlations above weak/zero features',
          input: 'clicks vs inverse vs weak, topK=2',
          expected: '["inverse","strong"]',
          runnerCode:
            'const actual = topCorrelatedFeatures([{name:"weak",values:[1,3,2,4]},{name:"strong",values:[1,2,3,4]},{name:"inverse",values:[8,6,4,2]},{name:"constF",values:[5,5,5,5]}],[10,20,30,40],2); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, ["inverse","strong"]) };',
        },
        {
          id: 'ds-2-t2',
          description: 'Selects stronger linear signal over noisy feature',
          input: 'signal vs noise, topK=1',
          expected: '["signal"]',
          runnerCode:
            'const actual = topCorrelatedFeatures([{name:"noise",values:[4,1,5,2]},{name:"signal",values:[2,4,6,8]}],[1,2,3,4],1); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, ["signal"]) };',
        },
        {
          id: 'ds-2-t3',
          description: 'Handles constant target without NaN',
          input: 'constant target [7,7,7]',
          expected: '["a"]',
          runnerCode:
            'const actual = topCorrelatedFeatures([{name:"b",values:[1,2,3]},{name:"a",values:[4,5,6]}],[7,7,7],1); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, ["a"]) };',
        },
        {
          id: 'ds-2-h1',
          description: 'topK larger than feature count',
          input: '2 features, topK=5',
          expected: '["f1","f2"]',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const actual = topCorrelatedFeatures([{name:"f2",values:[1,3,2]},{name:"f1",values:[1,2,3]}],[10,20,30],5); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, ["f1","f2"]) };',
        },
        {
          id: 'ds-2-h2',
          description: 'topK = 0 returns empty array',
          input: 'topK=0',
          expected: '[]',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const actual = topCorrelatedFeatures([{name:"f1",values:[1,2,3]}],[1,2,3],0); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, []) };',
        },
      ],
      interviewerHint: 'Center both vectors around their means before computing dot product.',
    },
    3: {
      title: 'Binary Classifier ROC-AUC & Optimal F1 Threshold',
      domain: 'data_science',
      domainLabel: 'Data Science & Statistical Modeling',
      difficulty: 'Hard',
      difficultyLevel: 3,
      timeLimitSec: 840,
      pointsWeight: 350,
      problemStatement:
        'You are calibrating a fraud probability model given pairs `{ prob: number; label: 0 | 1 }`.\n\n' +
        'Implement `evaluateClassifier(predictions)` returning `{ auc: number; bestThreshold: number; bestF1: number }` rounded to 4 decimal places (`Math.round(v * 10000) / 10000`):\n' +
        '1. `auc`: Exact ROC-AUC computed via rank-sum / Mann-Whitney U statistic (handling ties in `prob` using average rank). If all labels are 0 or all 1, return `auc: 0.5`.\n' +
        '2. `bestF1` & `bestThreshold`: Evaluate all candidate thresholds present in `predictions` where predicting positive means `prob >= threshold`. Pick the threshold maximizing `F1 = 2 * TP / (2 * TP + FP + FN)`. Break F1 ties by choosing the higher threshold.',
      examples: [
        {
          input: '[{prob:0.9,label:1},{prob:0.8,label:1},{prob:0.4,label:0},{prob:0.2,label:0}]',
          output: '{ auc: 1, bestThreshold: 0.8, bestF1: 1 }',
        },
      ],
      constraints: [
        '2 <= predictions.length <= 5000',
        '0 <= prob <= 1',
        'Use average rank for tied probabilities in ROC-AUC.',
      ],
      functionSignature:
        'function evaluateClassifier(predictions: { prob: number; label: 0 | 1 }[]): { auc: number; bestThreshold: number; bestF1: number }',
      starterTemplates: {
        typescript: `interface PredictionPoint {
  prob: number;
  label: 0 | 1;
}

function evaluateClassifier(predictions: PredictionPoint[]): {
  auc: number;
  bestThreshold: number;
  bestF1: number;
} {
  // Compute tie-aware ROC-AUC and threshold maximizing F1
  return { auc: 0.5, bestThreshold: 0.5, bestF1: 0 };
}`,
        javascript: `function evaluateClassifier(predictions) {
  // Compute tie-aware ROC-AUC and threshold maximizing F1
  return { auc: 0.5, bestThreshold: 0.5, bestF1: 0 };
}`,
      },
      testCases: [
        {
          id: 'ds-3-t1',
          description: 'Separable probabilities yield AUC 1.0 and F1 1.0',
          input: '4 separable points',
          expected: '{auc:1,bestThreshold:0.8,bestF1:1}',
          runnerCode:
            'const actual = evaluateClassifier([{prob:0.9,label:1},{prob:0.8,label:1},{prob:0.4,label:0},{prob:0.2,label:0}]); return { actual: JSON.stringify(actual), passed: actual.auc === 1 && actual.bestThreshold === 0.8 && actual.bestF1 === 1 };',
        },
        {
          id: 'ds-3-t2',
          description: 'Computes exact Mann-Whitney AUC with overlapping pair',
          input: '[{prob:0.9,label:1},{prob:0.6,label:0},{prob:0.5,label:1},{prob:0.1,label:0}]',
          expected: 'auc = 0.75, bestThreshold = 0.5, bestF1 = 0.8',
          runnerCode:
            'const actual = evaluateClassifier([{prob:0.9,label:1},{prob:0.6,label:0},{prob:0.5,label:1},{prob:0.1,label:0}]); return { actual: JSON.stringify(actual), passed: actual.auc === 0.75 && actual.bestThreshold === 0.5 && actual.bestF1 === 0.8 };',
        },
        {
          id: 'ds-3-t3',
          description: 'Handles tied probabilities properly via average rank',
          input: '[{prob:0.5,label:1},{prob:0.5,label:0}]',
          expected: 'auc = 0.5, bestF1 = 0.6667',
          runnerCode:
            'const actual = evaluateClassifier([{prob:0.5,label:1},{prob:0.5,label:0}]); return { actual: JSON.stringify(actual), passed: actual.auc === 0.5 && Math.abs(actual.bestF1 - 0.6667) <= 0.0001 };',
        },
        {
          id: 'ds-3-h1',
          description: 'All-zero labels edge case',
          input: '[{prob:0.7,label:0},{prob:0.3,label:0}]',
          expected: 'auc = 0.5, bestF1 = 0',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const actual = evaluateClassifier([{prob:0.7,label:0},{prob:0.3,label:0}]); return { actual: JSON.stringify(actual), passed: actual.auc === 0.5 && actual.bestF1 === 0 };',
        },
        {
          id: 'ds-3-h2',
          description: 'Tie-breaks F1 by highest threshold',
          input: '[{prob:0.9,label:1},{prob:0.7,label:1},{prob:0.7,label:0},{prob:0.1,label:0}]',
          expected: 'bestThreshold = 0.7 or 0.9 with max F1',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const actual = evaluateClassifier([{prob:0.9,label:1},{prob:0.7,label:1},{prob:0.7,label:0},{prob:0.1,label:0}]); return { actual: JSON.stringify(actual), passed: actual.auc === 0.875 && Math.abs(actual.bestF1 - 0.8) <= 0.001 && actual.bestThreshold === 0.7 };',
        },
      ],
      interviewerHint:
        'Sort descending by prob and sweep a single pass to compute TP/FP/FN in O(N log N).',
    },
    4: {
      title: 'Stratified Time-Series Rolling Ridge Regression Step',
      domain: 'data_science',
      domainLabel: 'Data Science & Statistical Modeling',
      difficulty: 'Expert',
      difficultyLevel: 4,
      timeLimitSec: 1080,
      pointsWeight: 500,
      problemStatement:
        'Implement an online Ridge Regression predictor using closed-form normal equations `(X^T X + lambda * I)^-1 X^T y` with Gauss-Jordan elimination inside a rolling window.\n\n' +
        'Implement `rollingRidgeForecast(X, y, windowSize, lambda)` where `X` is `number[][]` (rows of `d` numeric features) and `y` is `number[]`.\n' +
        'For each index `i` from `windowSize` to `X.length - 1`:\n' +
        '1. Train uncentered Ridge weights `w` on rows `[i - windowSize, i - 1]` with `lambda * I` diagonal regularization.\n' +
        '2. Predict `y_hat[i] = dot(w, X[i])`, rounded to 4 decimals.\n' +
        'Return the array of predictions of length `X.length - windowSize`.',
      examples: [
        {
          input: 'X=[[1],[2],[3],[4]], y=[2,4,6,8], windowSize=3, lambda=0.0001',
          output: '[7.9999] (close to 8.0)',
        },
      ],
      constraints: [
        '1 <= d <= 10 (Gauss-Jordan on d x d matrix is O(d^3))',
        'lambda > 0 guarantees (X^T X + lambda I) is strictly invertible',
      ],
      functionSignature:
        'function rollingRidgeForecast(X: number[][], y: number[], windowSize: number, lambda: number): number[]',
      starterTemplates: {
        typescript: `function rollingRidgeForecast(
  X: number[][],
  y: number[],
  windowSize: number,
  lambda: number
): number[] {
  // For each index i >= windowSize:
  // Solve (X_win^T X_win + lambda * I) w = X_win^T y_win via Gauss-Jordan
  // Return rounded predictions dot(w, X[i])
  return [];
}`,
        javascript: `function rollingRidgeForecast(X, y, windowSize, lambda) {
  // For each index i >= windowSize:
  // Solve (X_win^T X_win + lambda * I) w = X_win^T y_win via Gauss-Jordan
  // Return rounded predictions dot(w, X[i])
  return [];
}`,
      },
      testCases: [
        {
          id: 'ds-4-t1',
          description: 'Fits 1D linear slope accurately in rolling window',
          input: 'X=[[1],[2],[3],[4]], y=[2,4,6,8], win=3, lambda=1e-4',
          expected: '[~8.0]',
          runnerCode:
            'const actual = rollingRidgeForecast([[1],[2],[3],[4]], [2,4,6,8], 3, 0.0001); return { actual: JSON.stringify(actual), passed: actual.length === 1 && Math.abs(actual[0] - 8) < 0.01 };',
        },
        {
          id: 'ds-4-t2',
          description: 'Fits 2D plane y = 2*x1 + 3*x2 across multiple steps',
          input: '2D features, windowSize=3',
          expected: '[23, 28]',
          runnerCode:
            'const X=[[1,0],[0,1],[1,1],[2,1],[3,2],[4,2]]; const y=[2,3,5,7,12,14]; const actual = rollingRidgeForecast(X, y, 4, 1e-6); return { actual: JSON.stringify(actual), passed: actual.length === 2 && Math.abs(actual[0] - 12) < 0.05 && Math.abs(actual[1] - 14) < 0.05 };',
        },
        {
          id: 'ds-4-t3',
          description: 'Regularization stabilizes collinear features',
          input: 'Collinear [x, 2x] with lambda=1.0',
          expected: 'Finite stable prediction',
          runnerCode:
            'const X=[[1,2],[2,4],[3,6],[4,8]]; const y=[5,10,15,20]; const actual = rollingRidgeForecast(X, y, 3, 1.0); return { actual: JSON.stringify(actual), passed: actual.length === 1 && Number.isFinite(actual[0]) && actual[0] > 18 && actual[0] <= 20 };',
        },
        {
          id: 'ds-4-h1',
          description: 'Handles windowSize >= X.length gracefully',
          input: 'windowSize=4 on 3 rows',
          expected: '[]',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const actual = rollingRidgeForecast([[1],[2],[3]], [1,2,3], 4, 0.1); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, []) };',
        },
        {
          id: 'ds-4-h2',
          description: 'Heavy shrinkage pulls prediction toward 0',
          input: 'lambda=1000',
          expected: '|pred| < 0.2',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const actual = rollingRidgeForecast([[1],[2],[3],[4]], [2,4,6,8], 3, 1000); return { actual: JSON.stringify(actual), passed: actual.length === 1 && Math.abs(actual[0]) < 0.2 };',
        },
      ],
      interviewerHint: 'Use partial pivoting in Gauss-Jordan to keep numerical precision high.',
    },
  },
  ml_ai: {
    1: {
      title: 'Numerically Stable Softmax Cross-Entropy Loss',
      domain: 'ml_ai',
      domainLabel: 'Machine Learning & AI Engineering',
      difficulty: 'Easy',
      difficultyLevel: 1,
      timeLimitSec: 420,
      pointsWeight: 100,
      problemStatement:
        'Raw `Math.exp(logit)` overflows to `Infinity` for large logits (`e.g., 1000`).\n\n' +
        'Implement `softmaxCrossEntropy(logitsBatch, targets)` using the Log-Sum-Exp shift trick (`maxLogit = Math.max(...row)`):\n' +
        'For each sample `i` with `logitsBatch[i]` and ground-truth class index `targets[i]`, compute loss `-log(softmax(logits)[target])` and return the mean batch loss rounded to 5 decimal places.',
      examples: [
        {
          input: 'logitsBatch=[[1000, 1000]], targets=[0]',
          output: '0.69315 (ln(2), no Infinity/NaN overflow)',
        },
      ],
      constraints: ['1 <= logitsBatch.length <= 1000', 'Must not overflow for logits >= 1000'],
      functionSignature:
        'function softmaxCrossEntropy(logitsBatch: number[][], targets: number[]): number',
      starterTemplates: {
        typescript: `function softmaxCrossEntropy(logitsBatch: number[][], targets: number[]): number {
  // Apply max-shift LogSumExp trick per sample and average cross-entropy loss
  return 0;
}`,
        javascript: `function softmaxCrossEntropy(logitsBatch, targets) {
  // Apply max-shift LogSumExp trick per sample and average cross-entropy loss
  return 0;
}`,
      },
      testCases: [
        {
          id: 'ml-1-t1',
          description: 'Overflow-safe equal logits yield ln(2)',
          input: '([[1000, 1000]], [0])',
          expected: '0.69315',
          runnerCode:
            'const actual = softmaxCrossEntropy([[1000, 1000]], [0]); return { actual: String(actual), passed: Math.abs(actual - 0.69315) < 0.001 };',
        },
        {
          id: 'ml-1-t2',
          description: 'High confidence prediction yields near-zero loss',
          input: '([[20, 0, 0]], [0])',
          expected: '< 0.0001',
          runnerCode:
            'const actual = softmaxCrossEntropy([[20, 0, 0]], [0]); return { actual: String(actual), passed: actual >= 0 && actual < 0.0001 };',
        },
        {
          id: 'ml-1-t3',
          description: 'Averages loss cleanly across batch',
          input: '2 samples batch',
          expected: '~0.70826',
          runnerCode:
            'const actual = softmaxCrossEntropy([[2, 1], [1, 1]], [0, 1]); return { actual: String(actual), passed: Math.abs(actual - 0.5032) < 0.01 };',
        },
        {
          id: 'ml-1-h1',
          description: 'Negative large logits do not underflow',
          input: '([[-1000, -1001]], [0])',
          expected: '~0.31326',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const actual = softmaxCrossEntropy([[-1000, -1001]], [0]); return { actual: String(actual), passed: Number.isFinite(actual) && Math.abs(actual - 0.31326) < 0.002 };',
        },
        {
          id: 'ml-1-h2',
          description: 'Empty batch returns 0',
          input: '([], [])',
          expected: '0',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const actual = softmaxCrossEntropy([], []); return { actual: String(actual), passed: actual === 0 };',
        },
      ],
    },
    2: {
      title: 'Cosine Semantic Chunk Deduplicator',
      domain: 'ml_ai',
      domainLabel: 'Machine Learning & AI Engineering',
      difficulty: 'Medium',
      difficultyLevel: 2,
      timeLimitSec: 600,
      pointsWeight: 200,
      problemStatement:
        'In RAG retrieval pipelines, near-duplicate embedding chunks waste context tokens.\n\n' +
        'Implement `deduplicateChunks(chunks, threshold)` where each chunk is `{ id: string; score: number; embedding: number[] }`.\n' +
        'Sort chunks descending by relevance `score` (tie-break by original order). Greedily keep a chunk if its cosine similarity with EVERY already-kept chunk is strictly less than `threshold`.\n' +
        'Return the array of kept chunk `id`s in selection order.',
      examples: [
        {
          input: 'Two identical unit vectors [1,0] with threshold 0.95',
          output: 'Keeps only the higher-scored chunk ID',
        },
      ],
      constraints: ['Cosine similarity of zero vector with anything is 0', 'threshold in (0, 1]'],
      functionSignature:
        'function deduplicateChunks(chunks: { id: string; score: number; embedding: number[] }[], threshold: number): string[]',
      starterTemplates: {
        typescript: `interface RagChunk {
  id: string;
  score: number;
  embedding: number[];
}

function deduplicateChunks(chunks: RagChunk[], threshold: number): string[] {
  return [];
}`,
        javascript: `function deduplicateChunks(chunks, threshold) {
  return [];
}`,
      },
      testCases: [
        {
          id: 'ml-2-t1',
          description: 'Drops near-duplicate chunk below highest score',
          input: '3 chunks (2 collinear, 1 orthogonal)',
          expected: '["c2","c3"]',
          runnerCode:
            'const actual = deduplicateChunks([{id:"c1",score:0.8,embedding:[1,0]},{id:"c2",score:0.95,embedding:[0.99,0.05]},{id:"c3",score:0.7,embedding:[0,1]}], 0.9); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, ["c2","c3"]) };',
        },
        {
          id: 'ml-2-t2',
          description: 'Keeps all orthogonal embeddings',
          input: 'Orthogonal unit vectors',
          expected: '["a","b"]',
          runnerCode:
            'const actual = deduplicateChunks([{id:"a",score:0.9,embedding:[1,0,0]},{id:"b",score:0.8,embedding:[0,1,0]}], 0.85); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, ["a","b"]) };',
        },
        {
          id: 'ml-2-h1',
          description: 'Handles zero-norm embedding cleanly',
          input: '[0,0] vector',
          expected: '["b","a"]',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const actual = deduplicateChunks([{id:"a",score:0.5,embedding:[0,0]},{id:"b",score:0.9,embedding:[1,0]}], 0.9); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, ["b","a"]) };',
        },
      ],
    },
    3: {
      title: 'Scaled Dot-Product Causal Self-Attention',
      domain: 'ml_ai',
      domainLabel: 'Machine Learning & AI Engineering',
      difficulty: 'Hard',
      difficultyLevel: 3,
      timeLimitSec: 840,
      pointsWeight: 350,
      problemStatement:
        'Implement single-head causal self-attention `causalAttention(Q, K, V)` for sequence length `T` and head dimension `d`:\n' +
        '1. Compute `S = (Q * K^T) / sqrt(d)`.\n' +
        '2. Apply strict causal mask (`S[i][j] = -Infinity` for all future positions `j > i`).\n' +
        '3. Apply row-wise numerically stable softmax and multiply by `V` (`T x dv`).\n' +
        'Round every output element to 4 decimal places.',
      examples: [
        {
          input: 'Q=[[1,0],[0,1]], K=[[1,0],[0,1]], V=[[10],[20]]',
          output: 'Row 0 sees only token 0 -> [[10], ...]',
        },
      ],
      constraints: ['Causal mask prevents token i attending to j > i'],
      functionSignature:
        'function causalAttention(Q: number[][], K: number[][], V: number[][]): number[][]',
      starterTemplates: {
        typescript: `function causalAttention(Q: number[][], K: number[][], V: number[][]): number[][] {
  return [];
}`,
        javascript: `function causalAttention(Q, K, V) {
  return [];
}`,
      },
      testCases: [
        {
          id: 'ml-3-t1',
          description: 'Token 0 only attends to itself under causal mask',
          input: '2x2 Q,K and 2x1 V',
          expected: 'Row 0 equals V[0], Row 1 weighted avg',
          runnerCode:
            'const out = causalAttention([[1,0],[0,1]], [[1,0],[0,1]], [[10],[20]]); return { actual: JSON.stringify(out), passed: out.length === 2 && Math.abs(out[0][0] - 10) < 0.001 && out[1][0] > 15 && out[1][0] < 17 };',
        },
        {
          id: 'ml-3-h1',
          description: 'Single token sequence edge case',
          input: 'T=1',
          expected: 'Equals V[0]',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const out = causalAttention([[3,4]], [[1,2]], [[7,9]]); return { actual: JSON.stringify(out), passed: __deepEqual(out, [[7,9]]) };',
        },
      ],
    },
    4: {
      title: 'Beam Search Sequence Decoder with Length Penalty',
      domain: 'ml_ai',
      domainLabel: 'Machine Learning & AI Engineering',
      difficulty: 'Expert',
      difficultyLevel: 4,
      timeLimitSec: 1080,
      pointsWeight: 500,
      problemStatement:
        'Given transition log-probability matrix per step or callback `getNextLogProbs(prefix)`, implement `beamSearch(startToken, eosToken, beamWidth, maxSteps, alpha, getNextLogProbs)`.\n' +
        'Normalize finished/active beam scores using Google NMT length penalty `(5 + len)^alpha / (5 + 1)^alpha` (divide total logProb by penalty).\n' +
        'Return `{ tokens: number[]; normalizedScore: number }` for the winning sequence.',
      examples: [
        {
          input: 'beamWidth=2, maxSteps=3',
          output: 'Best penalized token sequence',
        },
      ],
      constraints: ['Stop expanding finished beams ending with eosToken'],
      functionSignature:
        'function beamSearch(startToken: number, eosToken: number, beamWidth: number, maxSteps: number, alpha: number, getNextLogProbs: (seq: number[]) => Array<[number, number]>): { tokens: number[]; normalizedScore: number }',
      starterTemplates: {
        typescript: `function beamSearch(
  startToken: number,
  eosToken: number,
  beamWidth: number,
  maxSteps: number,
  alpha: number,
  getNextLogProbs: (seq: number[]) => Array<[number, number]>
): { tokens: number[]; normalizedScore: number } {
  return { tokens: [startToken], normalizedScore: 0 };
}`,
        javascript: `function beamSearch(startToken, eosToken, beamWidth, maxSteps, alpha, getNextLogProbs) {
  return { tokens: [startToken], normalizedScore: 0 };
}`,
      },
      testCases: [
        {
          id: 'ml-4-t1',
          description: 'Finds globally optimal path skipped by greedy decoding',
          input: 'Lookahead path via second-best token 2',
          expected: '[0, 2, 99]',
          runnerCode:
            'const fn=(seq)=>{const last=seq[seq.length-1]; if(seq.length===1) return [[1,-0.2],[2,-0.5]]; if(last===1) return [[99,-3.0]]; return [[99,-0.1]];}; const res=beamSearch(0,99,2,3,0.6,fn); return { actual: JSON.stringify(res), passed: __deepEqual(res.tokens,[0,2,99]) };',
        },
        {
          id: 'ml-4-h1',
          description: 'Respects beamWidth=1 greedy behavior',
          input: 'beamWidth=1',
          expected: '[0, 1, 99]',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const fn=(seq)=>{const last=seq[seq.length-1]; if(seq.length===1) return [[1,-0.2],[2,-0.5]]; if(last===1) return [[99,-3.0]]; return [[99,-0.1]];}; const res=beamSearch(0,99,1,3,0.6,fn); return { actual: JSON.stringify(res), passed: __deepEqual(res.tokens,[0,1,99]) };',
        },
      ],
    },
  },
  backend_systems: {
    1: {
      title: 'Sliding Window Log Rate Limiter',
      domain: 'backend_systems',
      domainLabel: 'Backend & Distributed Systems',
      difficulty: 'Easy',
      difficultyLevel: 1,
      timeLimitSec: 420,
      pointsWeight: 100,
      problemStatement:
        'Implement `SlidingRateLimiter(limit, windowMs)` with `allow(clientId, timestampMs): boolean`.\n' +
        'A request at `timestampMs` is allowed only if the client has strictly fewer than `limit` previously accepted requests inside `(timestampMs - windowMs, timestampMs]`.\n' +
        'Evict stale timestamps per client cleanly so memory stays bounded.',
      examples: [
        {
          input: 'limit=2, windowMs=1000: allow("u1",100)->true, allow("u1",500)->true, allow("u1",900)->false, allow("u1",1100)->true',
          output: '[true, true, false, true]',
        },
      ],
      constraints: ['Timestamps per client are non-decreasing', 'windowMs > 0, limit >= 1'],
      functionSignature:
        'class SlidingRateLimiter { constructor(limit: number, windowMs: number); allow(clientId: string, timestampMs: number): boolean; }',
      starterTemplates: {
        typescript: `class SlidingRateLimiter {
  constructor(limit: number, windowMs: number) {}
  allow(clientId: string, timestampMs: number): boolean {
    return false;
  }
}`,
        javascript: `class SlidingRateLimiter {
  constructor(limit, windowMs) {}
  allow(clientId, timestampMs) {
    return false;
  }
}`,
      },
      testCases: [
        {
          id: 'be-1-t1',
          description: 'Enforces sliding window eviction accurately',
          input: 'limit=2, windowMs=1000',
          expected: '[true, true, false, true]',
          runnerCode:
            'const rl=new SlidingRateLimiter(2,1000); const actual=[rl.allow("u1",100),rl.allow("u1",500),rl.allow("u1",900),rl.allow("u1",1100)]; return { actual: JSON.stringify(actual), passed: __deepEqual(actual,[true,true,false,true]) };',
        },
        {
          id: 'be-1-t2',
          description: 'Isolates limits independently per clientId',
          input: 'u1 vs u2',
          expected: '[true, false, true]',
          runnerCode:
            'const rl=new SlidingRateLimiter(1,500); const actual=[rl.allow("u1",100),rl.allow("u1",200),rl.allow("u2",200)]; return { actual: JSON.stringify(actual), passed: __deepEqual(actual,[true,false,true]) };',
        },
        {
          id: 'be-1-h1',
          description: 'Exact boundary timestampMs - windowMs is evicted',
          input: 't=100 then t=1100 with window=1000',
          expected: 'true',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const rl=new SlidingRateLimiter(1,1000); rl.allow("a",100); const actual=rl.allow("a",1100); return { actual: String(actual), passed: actual === true };',
        },
      ],
    },
    2: {
      title: 'O(1) LRU Cache with TTL Expiration',
      domain: 'backend_systems',
      domainLabel: 'Backend & Distributed Systems',
      difficulty: 'Medium',
      difficultyLevel: 2,
      timeLimitSec: 600,
      pointsWeight: 200,
      problemStatement:
        'Design `TTLLRUCache(capacity)` supporting `get(key, nowMs)` and `put(key, value, ttlMs, nowMs)` in O(1) time.\n' +
        'Expired items (`nowMs >= expiresAt`) must act as cache misses and free their slot. When full with active keys, evict the least recently accessed entry.',
      examples: [{ input: 'capacity=2 with TTL eviction', output: '-1 on expired or evicted key' }],
      constraints: ['capacity >= 1', 'Map insertion order in JS maintains recency cleanly'],
      functionSignature:
        'class TTLLRUCache { constructor(capacity: number); get(key: string, nowMs: number): number; put(key: string, value: number, ttlMs: number, nowMs: number): void; }',
      starterTemplates: {
        typescript: `class TTLLRUCache {
  constructor(capacity: number) {}
  get(key: string, nowMs: number): number { return -1; }
  put(key: string, value: number, ttlMs: number, nowMs: number): void {}
}`,
        javascript: `class TTLLRUCache {
  constructor(capacity) {}
  get(key, nowMs) { return -1; }
  put(key, value, ttlMs, nowMs) {}
}`,
      },
      testCases: [
        {
          id: 'be-2-t1',
          description: 'Evicts LRU active key and expires stale TTL key',
          input: 'capacity=2 operations',
          expected: '[10, -1, 20, -1]',
          runnerCode:
            'const c=new TTLLRUCache(2); c.put("a",10,100,0); c.put("b",20,500,0); const r1=c.get("a",50); const r2=c.get("a",100); c.put("d",40,500,120); const r3=c.get("b",130); c.put("e",50,500,140); const r4=c.get("d",150); const actual=[r1,r2,r3,r4]; return { actual: JSON.stringify(actual), passed: __deepEqual(actual,[10,-1,20,-1]) };',
        },
        {
          id: 'be-2-h1',
          description: 'Updating existing key refreshes recency',
          input: 'put updates key order',
          expected: '[99, -1]',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const c=new TTLLRUCache(2); c.put("a",1,1000,0); c.put("b",2,1000,1); c.put("a",99,1000,2); c.put("c",3,1000,3); const actual=[c.get("a",4), c.get("b",4)]; return { actual: JSON.stringify(actual), passed: __deepEqual(actual,[99,-1]) };',
        },
      ],
    },
    3: {
      title: 'DAG Task Scheduler with Cycle Detection',
      domain: 'backend_systems',
      domainLabel: 'Backend & Distributed Systems',
      difficulty: 'Hard',
      difficultyLevel: 3,
      timeLimitSec: 840,
      pointsWeight: 350,
      problemStatement:
        'Given `tasks: string[]` and `dependencies: Array<[string, string]>` where `[task, prerequisite]` means `prerequisite` must finish before `task`, return a lexicographically smallest valid topological execution order using Kahn’s algorithm, or `[]` if any dependency cycle exists.',
      examples: [
        {
          input: 'tasks=["deploy","build","test"], dependencies=[["test","build"],["deploy","test"]]',
          output: '["build","test","deploy"]',
        },
      ],
      constraints: ['Deterministic lexicographical tie-breaking on zero-indegree frontier'],
      functionSignature:
        'function scheduleDagTasks(tasks: string[], dependencies: [string, string][]): string[]',
      starterTemplates: {
        typescript: `function scheduleDagTasks(tasks: string[], dependencies: [string, string][]): string[] {
  return [];
}`,
        javascript: `function scheduleDagTasks(tasks, dependencies) {
  return [];
}`,
      },
      testCases: [
        {
          id: 'be-3-t1',
          description: 'Resolves chain and lexicographical ordering',
          input: 'build -> test -> deploy',
          expected: '["build","test","deploy"]',
          runnerCode:
            'const actual=scheduleDagTasks(["deploy","build","test"],[["test","build"],["deploy","test"]]); return { actual: JSON.stringify(actual), passed: __deepEqual(actual,["build","test","deploy"]) };',
        },
        {
          id: 'be-3-t2',
          description: 'Detects cycle and returns []',
          input: 'a <-> b cycle',
          expected: '[]',
          runnerCode:
            'const actual=scheduleDagTasks(["a","b"],[["a","b"],["b","a"]]); return { actual: JSON.stringify(actual), passed: __deepEqual(actual,[]) };',
        },
        {
          id: 'be-3-h1',
          description: 'Independent tasks sorted alphabetically',
          input: '["z","a","m"], []',
          expected: '["a","m","z"]',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const actual=scheduleDagTasks(["z","a","m"],[]); return { actual: JSON.stringify(actual), passed: __deepEqual(actual,["a","m","z"]) };',
        },
      ],
    },
    4: {
      title: 'Consistent Hash Ring with Virtual Nodes',
      domain: 'backend_systems',
      domainLabel: 'Backend & Distributed Systems',
      difficulty: 'Expert',
      difficultyLevel: 4,
      timeLimitSec: 1080,
      pointsWeight: 500,
      problemStatement:
        'Implement `ConsistentHashRing(replicas)` using deterministic 32-bit FNV-1a hashing (`hashFn(str)`).\n' +
        'Methods: `addNode(nodeId)`, `removeNode(nodeId)`, and `getNode(key): string | null` returning the first ring node clockwise (`>= keyHash`, wrapping to index 0).',
      examples: [{ input: '3 nodes, 50 replicas each', output: 'Minimal key remapping on node removal' }],
      constraints: ['Use binary search over sorted ring positions for O(log(N*replicas)) lookup'],
      functionSignature:
        'class ConsistentHashRing { constructor(replicas: number); addNode(nodeId: string): void; removeNode(nodeId: string): void; getNode(key: string): string | null; }',
      starterTemplates: {
        typescript: `class ConsistentHashRing {
  constructor(replicas: number) {}
  addNode(nodeId: string): void {}
  removeNode(nodeId: string): void {}
  getNode(key: string): string | null { return null; }
}`,
        javascript: `class ConsistentHashRing {
  constructor(replicas) {}
  addNode(nodeId) {}
  removeNode(nodeId) {}
  getNode(key) { return null; }
}`,
      },
      testCases: [
        {
          id: 'be-4-t1',
          description: 'Routes consistently and preserves unaffected keys on node removal',
          input: '3 nodes, 50 keys',
          expected: '>= 90% stability or exact unaffected preservation',
          runnerCode:
            'const ring=new ConsistentHashRing(40); ring.addNode("n1"); ring.addNode("n2"); ring.addNode("n3"); const before=[]; for(let i=0;i<30;i++) before.push(ring.getNode("k"+i)); ring.removeNode("n2"); const kept=before.every((n,i)=> n==="n2" ? ring.getNode("k"+i)!=="n2" : ring.getNode("k"+i)===n); return { actual: String(kept), passed: kept };',
        },
        {
          id: 'be-4-h1',
          description: 'Empty ring returns null',
          input: 'No nodes',
          expected: 'null',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const ring=new ConsistentHashRing(10); const actual=ring.getNode("abc"); return { actual: String(actual), passed: actual === null };',
        },
      ],
    },
  },
  frontend_ui: {
    1: {
      title: 'Cancellable Debounce & Leading-Edge Flush',
      domain: 'frontend_ui',
      domainLabel: 'Frontend & Interactive Systems',
      difficulty: 'Easy',
      difficultyLevel: 1,
      timeLimitSec: 420,
      pointsWeight: 100,
      problemStatement:
        'Implement a deterministic scheduler-independent `EventCoalescer(waitMs)` representing debounced UI search inputs with `.trigger(value, nowMs)`, `.poll(nowMs)`, and `.cancel()`.\n' +
        '`.poll(nowMs)` returns and clears the pending `value` once `nowMs - lastTriggerMs >= waitMs`, or `null` otherwise.',
      examples: [
        {
          input: 'waitMs=200: trigger("re",0), poll(100)->null, trigger("react",150), poll(300)->null, poll(350)->"react"',
          output: 'Emits only final settled query',
        },
      ],
      constraints: ['Pure timestamp state machine — no setTimeout required'],
      functionSignature:
        'class EventCoalescer<T> { constructor(waitMs: number); trigger(val: T, nowMs: number): void; cancel(): void; poll(nowMs: number): T | null; }',
      starterTemplates: {
        typescript: `class EventCoalescer<T> {
  constructor(waitMs: number) {}
  trigger(val: T, nowMs: number): void {}
  cancel(): void {}
  poll(nowMs: number): T | null { return null; }
}`,
        javascript: `class EventCoalescer {
  constructor(waitMs) {}
  trigger(val, nowMs) {}
  cancel() {}
  poll(nowMs) { return null; }
}`,
      },
      testCases: [
        {
          id: 'fe-1-t1',
          description: 'Resets debounce timer on rapid keystrokes',
          input: 'trigger @0, trigger @150',
          expected: '[null, null, "react", null]',
          runnerCode:
            'const d=new EventCoalescer(200); d.trigger("re",0); const p1=d.poll(100); d.trigger("react",150); const p2=d.poll(300); const p3=d.poll(350); const p4=d.poll(500); const actual=[p1,p2,p3,p4]; return { actual: JSON.stringify(actual), passed: __deepEqual(actual,[null,null,"react",null]) };',
        },
        {
          id: 'fe-1-h1',
          description: 'Cancel discards pending trigger',
          input: 'trigger then cancel',
          expected: 'null',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const d=new EventCoalescer(100); d.trigger("abc",0); d.cancel(); const actual=d.poll(500); return { actual: String(actual), passed: actual === null };',
        },
      ],
    },
    2: {
      title: 'Virtual List Viewport Window Calculator',
      domain: 'frontend_ui',
      domainLabel: 'Frontend & Interactive Systems',
      difficulty: 'Medium',
      difficultyLevel: 2,
      timeLimitSec: 600,
      pointsWeight: 200,
      problemStatement:
        'Given `heights: number[]`, `scrollTop`, `viewportHeight`, and `overscan`, compute `{ startIndex: number; endIndex: number; offsetTop: number; totalHeight: number }` for variable-height virtualized rendering (`endIndex` inclusive, clamped to `[0, heights.length - 1]`).',
      examples: [{ input: 'Variable row heights virtualizer', output: 'Exact visible range + overscan' }],
      constraints: ['Use prefix sums + binary search for O(log N) lookup'],
      functionSignature:
        'function computeVirtualWindow(heights: number[], scrollTop: number, viewportHeight: number, overscan: number): { startIndex: number; endIndex: number; offsetTop: number; totalHeight: number }',
      starterTemplates: {
        typescript: `function computeVirtualWindow(
  heights: number[],
  scrollTop: number,
  viewportHeight: number,
  overscan: number
): { startIndex: number; endIndex: number; offsetTop: number; totalHeight: number } {
  return { startIndex: 0, endIndex: -1, offsetTop: 0, totalHeight: 0 };
}`,
        javascript: `function computeVirtualWindow(heights, scrollTop, viewportHeight, overscan) {
  return { startIndex: 0, endIndex: -1, offsetTop: 0, totalHeight: 0 };
}`,
      },
      testCases: [
        {
          id: 'fe-2-t1',
          description: 'Computes visible range and offsetTop with overscan',
          input: 'heights=[50,50,100,50,50], scrollTop=110, viewport=90, overscan=1',
          expected: '{startIndex:1,endIndex:3,offsetTop:50,totalHeight:300}',
          runnerCode:
            'const actual=computeVirtualWindow([50,50,100,50,50],110,90,1); return { actual: JSON.stringify(actual), passed: __deepEqual(actual,{startIndex:1,endIndex:3,offsetTop:50,totalHeight:300}) };',
        },
        {
          id: 'fe-2-h1',
          description: 'Empty heights returns zeroed bounds',
          input: 'heights=[]',
          expected: 'endIndex: -1, totalHeight: 0',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const actual=computeVirtualWindow([],0,300,2); return { actual: JSON.stringify(actual), passed: actual.endIndex === -1 && actual.totalHeight === 0 };',
        },
      ],
    },
    3: {
      title: 'Reactive Signal Dependency Graph Topological Evaluator',
      domain: 'frontend_ui',
      domainLabel: 'Frontend & Interactive Systems',
      difficulty: 'Hard',
      difficultyLevel: 3,
      timeLimitSec: 840,
      pointsWeight: 350,
      problemStatement:
        'Implement `evaluateSignalGraph(inputs, derived, updates)` avoiding diamond-problem glitches: recompute derived nodes in topological order and return final node values map.',
      examples: [{ input: 'Diamond A -> (B,C) -> D', output: 'Each node recomputed at most once' }],
      constraints: ['Derived nodes specify deps[] and op ("sum" | "product" | "diff")'],
      functionSignature:
        'function evaluateSignalGraph(inputs: Record<string, number>, derived: Record<string, { deps: string[]; op: "sum" | "product" }>, updates: Record<string, number>): Record<string, number>',
      starterTemplates: {
        typescript: `function evaluateSignalGraph(
  inputs: Record<string, number>,
  derived: Record<string, { deps: string[]; op: 'sum' | 'product' }>,
  updates: Record<string, number>
): Record<string, number> {
  return {};
}`,
        javascript: `function evaluateSignalGraph(inputs, derived, updates) {
  return {};
}`,
      },
      testCases: [
        {
          id: 'fe-3-t1',
          description: 'Evaluates diamond dependency graph accurately after updates',
          input: 'A=2 -> B=A+1, C=A*3 -> D=B+C',
          expected: 'D matches topological sum',
          runnerCode:
            'const res=evaluateSignalGraph({a:2,k:3},{b:{deps:["a","k"],op:"sum"},c:{deps:["a","k"],op:"product"},d:{deps:["b","c"],op:"sum"}},{a:5}); return { actual: JSON.stringify(res), passed: res.a===5 && res.b===8 && res.c===15 && res.d===23 };',
        },
      ],
    },
    4: {
      title: 'Keyed List Myers/LIS DOM Reconciliation Patches',
      domain: 'frontend_ui',
      domainLabel: 'Frontend & Interactive Systems',
      difficulty: 'Expert',
      difficultyLevel: 4,
      timeLimitSec: 1080,
      pointsWeight: 500,
      problemStatement:
        'Compute minimal DOM reorder move count to transform `oldKeys: string[]` into `newKeys: string[]` (assuming set of kept keys may have insertions/deletions). Using Longest Increasing Subsequence over surviving indices, return `{ insertions: number; deletions: number; moves: number }`.',
      examples: [{ input: 'old=["a","b","c","d"], new=["b","d","a","e"]', output: '{insertions:1,deletions:1,moves:1}' }],
      constraints: ['O(N log N) LIS keeps move count strictly minimal'],
      functionSignature:
        'function computeMinimalDomPatches(oldKeys: string[], newKeys: string[]): { insertions: number; deletions: number; moves: number }',
      starterTemplates: {
        typescript: `function computeMinimalDomPatches(
  oldKeys: string[],
  newKeys: string[]
): { insertions: number; deletions: number; moves: number } {
  return { insertions: 0, deletions: 0, moves: 0 };
}`,
        javascript: `function computeMinimalDomPatches(oldKeys, newKeys) {
  return { insertions: 0, deletions: 0, moves: 0 };
}`,
      },
      testCases: [
        {
          id: 'fe-4-t1',
          description: 'Computes exact minimal moves via LIS',
          input: 'old=["a","b","c","d"], new=["b","d","a","e"]',
          expected: '{insertions:1,deletions:1,moves:1}',
          runnerCode:
            'const actual=computeMinimalDomPatches(["a","b","c","d"],["b","d","a","e"]); return { actual: JSON.stringify(actual), passed: __deepEqual(actual,{insertions:1,deletions:1,moves:1}) };',
        },
      ],
    },
  },
  algorithms: {
    1: {
      title: 'Merge Overlapping Service Maintenance Windows',
      domain: 'algorithms',
      domainLabel: 'Software Engineering & Algorithms',
      difficulty: 'Easy',
      difficultyLevel: 1,
      timeLimitSec: 420,
      pointsWeight: 100,
      problemStatement:
        'Given an array of time intervals `[start, end]`, merge all overlapping or touching (`a.end >= b.start`) intervals and return them sorted ascending.',
      examples: [{ input: '[[1,3],[2,6],[8,10],[10,12]]', output: '[[1,6],[8,12]]' }],
      constraints: ['0 <= intervals.length <= 10^4', 'O(N log N) time'],
      functionSignature: 'function mergeIntervals(intervals: number[][]): number[][]',
      starterTemplates: {
        typescript: `function mergeIntervals(intervals: number[][]): number[][] {
  return [];
}`,
        javascript: `function mergeIntervals(intervals) {
  return [];
}`,
      },
      testCases: [
        {
          id: 'alg-1-t1',
          description: 'Merges overlapping & adjacent intervals',
          input: '[[1,3],[2,6],[8,10],[10,12]]',
          expected: '[[1,6],[8,12]]',
          runnerCode:
            'const actual=mergeIntervals([[1,3],[2,6],[8,10],[10,12]]); return { actual: JSON.stringify(actual), passed: __deepEqual(actual,[[1,6],[8,12]]) };',
        },
        {
          id: 'alg-1-t2',
          description: 'Sorts unsorted intervals before merging',
          input: '[[5,9],[1,4],[2,6]]',
          expected: '[[1,9]]',
          runnerCode:
            'const actual=mergeIntervals([[5,9],[1,4],[2,6]]); return { actual: JSON.stringify(actual), passed: __deepEqual(actual,[[1,9]]) };',
        },
        {
          id: 'alg-1-h1',
          description: 'Empty list edge case',
          input: '[]',
          expected: '[]',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const actual=mergeIntervals([]); return { actual: JSON.stringify(actual), passed: __deepEqual(actual,[]) };',
        },
      ],
    },
    2: {
      title: 'Longest Substring with At Most K Distinct Tokens',
      domain: 'algorithms',
      domainLabel: 'Software Engineering & Algorithms',
      difficulty: 'Medium',
      difficultyLevel: 2,
      timeLimitSec: 600,
      pointsWeight: 200,
      problemStatement:
        'Implement `longestKDistinct(s, k)` returning the maximum length of a contiguous substring containing at most `k` distinct characters.',
      examples: [{ input: 's="eceba", k=2', output: '3 ("ece")' }],
      constraints: ['Sliding window O(N) time', 'Return 0 when k === 0 or s empty'],
      functionSignature: 'function longestKDistinct(s: string, k: number): number',
      starterTemplates: {
        typescript: `function longestKDistinct(s: string, k: number): number {
  return 0;
}`,
        javascript: `function longestKDistinct(s, k) {
  return 0;
}`,
      },
      testCases: [
        {
          id: 'alg-2-t1',
          description: 'Finds longest substring with K=2 distinct chars',
          input: '("eceba", 2)',
          expected: '3',
          runnerCode:
            'const actual=longestKDistinct("eceba",2); return { actual: String(actual), passed: actual === 3 };',
        },
        {
          id: 'alg-2-h1',
          description: 'k=0 returns 0',
          input: '("abc", 0)',
          expected: '0',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const actual=longestKDistinct("abc",0); return { actual: String(actual), passed: actual === 0 };',
        },
      ],
    },
    3: {
      title: 'Minimum Meeting Rooms / Concurrent Worker Slots',
      domain: 'algorithms',
      domainLabel: 'Software Engineering & Algorithms',
      difficulty: 'Hard',
      difficultyLevel: 3,
      timeLimitSec: 840,
      pointsWeight: 350,
      problemStatement:
        'Given interview schedule intervals `[[start, end], ...]`, compute the minimum number of rooms required so no two overlapping intervals share a room (intervals ending at `t` free the room for intervals starting at `t`).',
      examples: [{ input: '[[0,30],[5,10],[15,20]]', output: '2' }],
      constraints: ['O(N log N) sweep line or min-heap'],
      functionSignature: 'function minMeetingRooms(intervals: number[][]): number',
      starterTemplates: {
        typescript: `function minMeetingRooms(intervals: number[][]): number {
  return 0;
}`,
        javascript: `function minMeetingRooms(intervals) {
  return 0;
}`,
      },
      testCases: [
        {
          id: 'alg-3-t1',
          description: 'Counts overlapping peak intervals accurately',
          input: '[[0,30],[5,10],[15,20]]',
          expected: '2',
          runnerCode:
            'const actual=minMeetingRooms([[0,30],[5,10],[15,20]]); return { actual: String(actual), passed: actual === 2 };',
        },
        {
          id: 'alg-3-h1',
          description: 'Back-to-back intervals reuse 1 room',
          input: '[[1,5],[5,10],[10,15]]',
          expected: '1',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const actual=minMeetingRooms([[1,5],[5,10],[10,15]]); return { actual: String(actual), passed: actual === 1 };',
        },
      ],
    },
    4: {
      title: 'Median of Two Sorted Streams in Logarithmic Time',
      domain: 'algorithms',
      domainLabel: 'Software Engineering & Algorithms',
      difficulty: 'Expert',
      difficultyLevel: 4,
      timeLimitSec: 1080,
      pointsWeight: 500,
      problemStatement:
        'Given two sorted numeric arrays `nums1` and `nums2`, return their combined median in `O(log(min(m, n)))` time.',
      examples: [{ input: 'nums1=[1,3], nums2=[2]', output: '2.0' }],
      constraints: ['Handles empty arrays cleanly', 'O(log(min(m, n)))'],
      functionSignature: 'function findMedianSortedArrays(nums1: number[], nums2: number[]): number',
      starterTemplates: {
        typescript: `function findMedianSortedArrays(nums1: number[], nums2: number[]): number {
  return 0;
}`,
        javascript: `function findMedianSortedArrays(nums1, nums2) {
  return 0;
}`,
      },
      testCases: [
        {
          id: 'alg-4-t1',
          description: 'Odd combined length',
          input: '[1,3], [2]',
          expected: '2',
          runnerCode:
            'const actual=findMedianSortedArrays([1,3],[2]); return { actual: String(actual), passed: actual === 2 };',
        },
        {
          id: 'alg-4-t2',
          description: 'Even combined length',
          input: '[1,2], [3,4]',
          expected: '2.5',
          runnerCode:
            'const actual=findMedianSortedArrays([1,2],[3,4]); return { actual: String(actual), passed: actual === 2.5 };',
        },
      ],
    },
  },
};

function validateGeneratedProblemWithVm(problem: CodingChallengeProblem): boolean {
  if (
    !problem.title ||
    !problem.starterTemplates?.typescript ||
    !problem.starterTemplates?.javascript ||
    !Array.isArray(problem.testCases) ||
    problem.testCases.length < 2
  ) {
    return false;
  }

  for (const tc of problem.testCases) {
    if (!tc.runnerCode || !tc.runnerCode.includes('return')) return false;
    if (/\b(require|process|import|child_process|eval|Function)\b/.test(tc.runnerCode)) {
      return false;
    }
    try {
      new vm.Script(`(() => {\n${tc.runnerCode}\n})()`);
    } catch {
      return false;
    }
  }

  // Smoke-execute starter TypeScript code against tests to make sure syntax & function symbols align
  const smoke = executeRealJsTsSandbox({
    code: problem.starterTemplates.typescript,
    language: 'typescript',
    testCases: problem.testCases,
  });

  // If there is a compileError or ReferenceError because starter signature differs from test runner call, reject!
  if (smoke.compileError) return false;
  const hasRefError = smoke.testResults.some(
    (r) => typeof r.error === 'string' && r.error.includes('ReferenceError')
  );
  if (hasRefError) return false;

  return true;
}

export async function generateRuntimeCodingProblem(input: {
  targetRole: string;
  requirements?: string;
  candidateSkills?: string[];
  candidateDetectedTitle?: string;
  resumeSummary?: string;
  preferredDomain?: CodingProblemDomain;
  adaptationReason?: string;
  difficultyLevel: 1 | 2 | 3 | 4;
  previousTitles?: string[];
  elapsedRoundSec?: number;
}): Promise<CodingChallengeProblem> {
  const adaptiveProfile = detectCandidateAdaptiveDomain({
    detectedTitle: input.candidateDetectedTitle,
    extractedSkills: input.candidateSkills,
    resumeText: input.resumeSummary,
    briefTitle: input.targetRole,
    briefRequirements: input.requirements,
    preferredDomain: input.preferredDomain,
  });
  const { domain, domainLabel } = adaptiveProfile;
  const level = (Math.max(1, Math.min(4, input.difficultyLevel)) as 1 | 2 | 3 | 4);
  const difficulty = LEVEL_TO_DIFFICULTY[level];
  const fallbackTemplate = FALLBACK_PROBLEMS[domain]?.[level] || FALLBACK_PROBLEMS.algorithms[level];

  const makeFallback = (): CodingChallengeProblem => ({
    ...fallbackTemplate,
    id: `prob-${domain}-L${level}-${Date.now()}`,
    engine: `Self-Adapting Domain Engine (${adaptiveProfile.adaptationSource === 'resume_stack' ? 'Resume Stack Match' : 'Verified VM Bank'})`,
    generatedAt: new Date().toISOString(),
  });

  if (!process.env.GEMINI_API_KEY?.trim()) {
    return makeFallback();
  }

  const ai = getAiClient();
  const model = getModelName();
  const previousList = (input.previousTitles || []).filter(Boolean).join(', ') || 'None yet';

  try {
    const res = await ai.models.generateContent({
      model,
      contents: [
        `Target Interview Role Focus: ${adaptiveProfile.effectiveFocusRole}`,
        `Brief Role Reference: ${input.targetRole}`,
        input.candidateDetectedTitle ? `Candidate Uploaded Resume Title: ${input.candidateDetectedTitle}` : '',
        `Detected Assessment Domain: ${domainLabel} (${domain})`,
        `Adaptation Basis: ${input.adaptationReason || adaptiveProfile.adaptationReason}`,
        `Target Difficulty Tier: Level ${level} (${difficulty})`,
        `Candidate Extracted Tech Stack: ${(input.candidateSkills || []).slice(0, 14).join(', ') || 'General'}`,
        input.resumeSummary ? `Candidate Resume Context Excerpt:\n${input.resumeSummary.slice(0, 900)}` : '',
        `Role Requirements: ${(input.requirements || 'Core domain proficiency').slice(0, 600)}`,
        `Previously Solved/Attempted Titles (DO NOT REPEAT): ${previousList}`,
        `Time Elapsed So Far In Round: ${input.elapsedRoundSec || 0}s`,
      ]
        .filter(Boolean)
        .join('\n'),
      config: {
        systemInstruction:
          'You are a Principal Self-Adapting Coding Interview Architect creating HackerRank/LeetCode coding problems at runtime. ' +
          'CRITICAL RESUME & TECH-STACK SELF-ADAPTATION RULE: The coding problem MUST match the Detected Assessment Domain (`domain`) and the candidate\'s uploaded resume tech stack. ' +
          '- If `domain` is `ml_ai` (AI / ML / LLM resume): build a problem grounded in AI/ML workflows such as RAG token budgeting/reranking, cosine embedding retrieval, softmax/attention weighting, prompt router scoring, or quantization error analysis. ' +
          '- If `domain` is `backend_systems` (Backend / Systems / API resume): build a problem grounded in backend engineering such as distributed rate limiting, sliding-window throttling, consistent hashing, WAL/Kafka consumer offset compaction, connection pool lease allocation, or circuit breakers. ' +
          '- If `domain` is `data_science` (Data Science / Analytics resume): build a problem grounded in correlation, quantile estimation, TF-IDF, ROC-AUC, anomaly detection, A/B z-test, or cohort retention. ' +
          '- If `domain` is `frontend_ui` (Frontend / React / UI resume): build a problem grounded in event coalescing, virtual list viewport math, reactive signal graphs, or URL/route state diffing. ' +
          'Implement cleanly in TypeScript/JavaScript so it executes directly in our isolated V8 sandbox. ' +
          'DIFFICULTY RULE: Strictly calibrate complexity and constraints to the requested Difficulty Tier (Level 1 Easy -> Level 4 Expert). ' +
          'EXECUTABLE TEST CASE RULE: Provide 4 to 5 testCases (3 visible + 2 hidden with isHidden=true). Every testCase MUST have valid pure JavaScript `runnerCode` wrapped later inside `(() => { <runnerCode> })()`, calling the exact top-level function/class declared in `starterTemplates.typescript` & `starterTemplates.javascript`, using `__deepEqual(a, b)` for deep array/object equality, and ending with `return { actual: JSON.stringify(actual), passed: BooleanExpression };`. NEVER use import/require/process.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            problemStatement: { type: Type.STRING },
            functionSignature: { type: Type.STRING },
            constraints: { type: Type.ARRAY, items: { type: Type.STRING } },
            examples: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  input: { type: Type.STRING },
                  output: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                },
                required: ['input', 'output'],
              },
            },
            starterTypescript: { type: Type.STRING },
            starterJavascript: { type: Type.STRING },
            interviewerHint: { type: Type.STRING },
            testCases: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  description: { type: Type.STRING },
                  input: { type: Type.STRING },
                  expected: { type: Type.STRING },
                  runnerCode: { type: Type.STRING },
                  isHidden: { type: Type.BOOLEAN },
                  isEdgeCase: { type: Type.BOOLEAN },
                },
                required: ['description', 'input', 'expected', 'runnerCode'],
              },
            },
          },
          required: [
            'title',
            'problemStatement',
            'functionSignature',
            'constraints',
            'examples',
            'starterTypescript',
            'starterJavascript',
            'testCases',
          ],
        },
      },
    });

    const parsed = JSON.parse((res.text ?? '{}').trim()) as {
      title?: string;
      problemStatement?: string;
      functionSignature?: string;
      constraints?: string[];
      examples?: Array<{ input: string; output: string; explanation?: string }>;
      starterTypescript?: string;
      starterJavascript?: string;
      interviewerHint?: string;
      testCases?: Array<Partial<CodingChallengeTestCase>>;
    };

    const candidateProblem: CodingChallengeProblem = {
      id: `prob-${domain}-L${level}-${Date.now()}`,
      title: String(parsed.title || fallbackTemplate.title).trim(),
      domain,
      domainLabel,
      difficulty,
      difficultyLevel: level,
      timeLimitSec: LEVEL_TIME_LIMIT_SEC[level],
      pointsWeight: DIFFICULTY_WEIGHT_POINTS[difficulty],
      problemStatement: String(parsed.problemStatement || '').trim(),
      examples: Array.isArray(parsed.examples) ? parsed.examples.slice(0, 3) : [],
      constraints: Array.isArray(parsed.constraints) ? parsed.constraints.slice(0, 6) : [],
      functionSignature: String(parsed.functionSignature || '').trim(),
      starterTemplates: {
        typescript: String(parsed.starterTypescript || '').trim(),
        javascript: String(parsed.starterJavascript || '').trim(),
      },
      testCases: (Array.isArray(parsed.testCases) ? parsed.testCases : [])
        .slice(0, 6)
        .map((tc, idx) => ({
          id: `tc-rt-${Date.now()}-${idx + 1}`,
          description: String(tc.description || `Test Case ${idx + 1}`).trim(),
          input: String(tc.input || '').trim(),
          expected: String(tc.expected || '').trim(),
          runnerCode: String(tc.runnerCode || '').trim(),
          isHidden: Boolean(tc.isHidden || idx >= 3),
          isEdgeCase: Boolean(tc.isEdgeCase || idx >= 3),
        })),
      interviewerHint: parsed.interviewerHint ? String(parsed.interviewerHint).trim() : undefined,
      engine: `Gemini Runtime Problem Architect (${model})`,
      generatedAt: new Date().toISOString(),
    };

    if (!validateGeneratedProblemWithVm(candidateProblem)) {
      return makeFallback();
    }
    return candidateProblem;
  } catch {
    return makeFallback();
  }
}

export async function analyzeProctorFrameWithGemini(input: {
  imageBase64?: string;
  localMotionScore?: number;
  headShiftScore?: number;
  consecutiveMotionSpikes?: number;
  tabSwitchCount?: number;
}): Promise<ProctorFrameAnalysisResult> {
  const localMotion = Number(input.localMotionScore || 0);
  const headShift = Number(input.headShiftScore || 0);
  const spikes = Number(input.consecutiveMotionSpikes || 0);

  const deterministicFallback = (engineNote: string): ProctorFrameAnalysisResult => {
    const heavyMove = localMotion >= 42 || headShift >= 38 || spikes >= 3;
    return {
      phoneDetected: false,
      phoneConfidence: 0,
      heavyNeckOrBodyMovement: heavyMove,
      movementSeverity: heavyMove ? 'heavy' : localMotion > 20 ? 'mild' : 'none',
      multipleFacesOrAbsent: false,
      gazeAwaySustained: headShift >= 30,
      severity: heavyMove ? 'critical_violation' : localMotion > 24 ? 'warning' : 'clear',
      violationType: heavyMove ? 'heavy_movement' : 'clear',
      reason: heavyMove
        ? 'Heavy movement of neck and upper body detected across consecutive webcam intervals.'
        : 'Candidate posture within normal monitoring bounds.',
      evidence: `Motion score=${localMotion.toFixed(1)}, head-zone shift=${headShift.toFixed(1)}, spike streak=${spikes}`,
      engine: engineNote,
      analyzedAt: new Date().toISOString(),
    };
  };

  const cleanBase64 = (input.imageBase64 || '')
    .replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '')
    .trim();

  if (!process.env.GEMINI_API_KEY?.trim() || cleanBase64.length < 200) {
    return deterministicFallback('Deterministic Motion & Posture Proctor');
  }

  const ai = getAiClient();
  const model = getModelName();

  try {
    const res = await ai.models.generateContent({
      model,
      contents: [
        {
          inlineData: {
            mimeType: 'image/jpeg',
            data: cleanBase64,
          },
        },
        {
          text:
            `Inspect this live candidate proctoring webcam frame during a coding assessment.\n` +
            `Client telemetry: localMotionScore=${localMotion}, headZoneShift=${headShift}, consecutiveMovementSpikes=${spikes}, tabSwitches=${input.tabSwitchCount || 0}.\n` +
            `Check strictly for:\n` +
            `1. Mobile phone / smartphone visible in hand, held near face, desk, or reflected in screen/glasses.\n` +
            `2. Heavy/abnormal neck twisting, turning head sharply away to read notes/another screen, or heavy body movement/leaning out of frame.\n` +
            `3. Multiple faces/assistants or candidate completely absent from frame.\n` +
            `Set severity='critical_violation' ONLY if there is clear evidence of a phone, multiple people helping, absence, or severe sustained head/body turn/movement.`,
        },
      ],
      config: {
        systemInstruction:
          'You are an Automated Exam Integrity Vision Proctor. Be accurate and conservative against false positives on normal micro-blinks/typing, ' +
          'but strictly flag mobile phones (phoneDetected=true) and severe neck twisting / heavy body departure (heavyNeckOrBodyMovement=true).',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            phoneDetected: { type: Type.BOOLEAN },
            phoneConfidence: { type: Type.NUMBER },
            heavyNeckOrBodyMovement: { type: Type.BOOLEAN },
            movementSeverity: { type: Type.STRING },
            multipleFacesOrAbsent: { type: Type.BOOLEAN },
            gazeAwaySustained: { type: Type.BOOLEAN },
            severity: { type: Type.STRING },
            violationType: { type: Type.STRING },
            reason: { type: Type.STRING },
            evidence: { type: Type.STRING },
          },
          required: [
            'phoneDetected',
            'phoneConfidence',
            'heavyNeckOrBodyMovement',
            'movementSeverity',
            'multipleFacesOrAbsent',
            'gazeAwaySustained',
            'severity',
            'violationType',
            'reason',
            'evidence',
          ],
        },
      },
    });

    const parsed = JSON.parse((res.text ?? '{}').trim()) as Partial<ProctorFrameAnalysisResult>;
    const phoneDetected = Boolean(parsed.phoneDetected && Number(parsed.phoneConfidence ?? 0.8) >= 0.65);
    const heavyMovement = Boolean(parsed.heavyNeckOrBodyMovement) || spikes >= 4;
    const multipleOrAbsent = Boolean(parsed.multipleFacesOrAbsent);

    let severity: ProctorFrameAnalysisResult['severity'] =
      parsed.severity === 'critical_violation' || parsed.severity === 'warning'
        ? parsed.severity
        : 'clear';
    let violationType: ProctorFrameAnalysisResult['violationType'] = 'clear';

    if (phoneDetected) {
      severity = 'critical_violation';
      violationType = 'phone_detected';
    } else if (multipleOrAbsent) {
      severity = 'critical_violation';
      violationType = 'absent_or_multiple_persons';
    } else if (heavyMovement && (parsed.severity === 'critical_violation' || spikes >= 3)) {
      severity = 'critical_violation';
      violationType = 'heavy_movement';
    } else if (heavyMovement || parsed.gazeAwaySustained) {
      severity = 'warning';
      violationType = 'heavy_movement';
    }

    return {
      phoneDetected,
      phoneConfidence: Number(parsed.phoneConfidence ?? (phoneDetected ? 0.85 : 0)),
      heavyNeckOrBodyMovement: heavyMovement,
      movementSeverity:
        parsed.movementSeverity === 'heavy' || parsed.movementSeverity === 'mild'
          ? parsed.movementSeverity
          : heavyMovement
            ? 'heavy'
            : 'none',
      multipleFacesOrAbsent: multipleOrAbsent,
      gazeAwaySustained: Boolean(parsed.gazeAwaySustained),
      severity,
      violationType,
      reason: String(parsed.reason || 'Webcam frame analyzed by AI Vision Proctor.').trim(),
      evidence: String(parsed.evidence || `Vision frame checked (${model})`).trim(),
      engine: `Gemini Vision Proctor (${model})`,
      analyzedAt: new Date().toISOString(),
    };
  } catch {
    return deterministicFallback('Deterministic Motion Proctor Fallback');
  }
}
