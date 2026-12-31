import type { PrReviewIssueCategory, PrReviewSeverity } from '../types';

export interface PrReviewFileSpec {
  path: string;
  language: string;
  description: string;
  beforeCode: string;
  afterCode: string; // Messy PR code that candidates review & patch
}

export interface PrReviewPlantedIssue {
  id: string;
  filePath: string;
  lineNumber: number;
  category: PrReviewIssueCategory;
  severity: PrReviewSeverity;
  title: string;
  expectedFixHint: string;
}

export interface PrReviewScenario {
  id: string;
  prNumber: string;
  title: string;
  domainLabel: string;
  author: string;
  summary: string;
  estimatedMinutes: number;
  files: PrReviewFileSpec[];
  plantedIssues: PrReviewPlantedIssue[];
}

export const PR_REVIEW_SCENARIOS: PrReviewScenario[] = [
  {
    id: 'pr-billing-webhook-418',
    prNumber: 'PR #418',
    title: 'Billing Webhook & Usage Metering Cache',
    domainLabel: 'Backend / Node.js + SQL',
    author: 'junior-dev',
    summary:
      'Adds a POST /webhooks/billing endpoint that records metered invoice charges, caches customer plans in memory, and aggregates daily tenant usage.',
    estimatedMinutes: 25,
    files: [
      {
        path: 'src/routes/billingWebhook.ts',
        language: 'typescript',
        description: 'Express webhook receiver, idempotency check, and DB persistence',
        beforeCode: `import { Router } from 'express';
import { db } from '../db';

export const billingRouter = Router();

billingRouter.post('/webhooks/billing', async (req, res) => {
  res.status(200).json({ ok: true });
});`,
        afterCode: `import { Router } from 'express';
import { db } from '../db';

export const billingRouter = Router();
const planCache = new Map<string, any>();

billingRouter.post('/webhooks/billing', async (req, res) => {
  try {
    const event = req.body;
    const customerId = event.customerId;
    const amountCents = Number(event.amountCents);

    // Check if event was already processed
    const existing = await db.query(
      "SELECT id FROM billing_events WHERE event_id = '" + event.id + "'"
    );
    if (existing.rows.length > 0) {
      return res.status(200).json({ status: 'duplicate' });
    }

    // Cache customer plan indefinitely for fast lookups
    let plan = planCache.get(customerId);
    if (!plan) {
      const pRes = await db.query("SELECT * FROM plans WHERE customer_id = '" + customerId + "'");
      plan = pRes.rows[0];
      planCache.set(customerId, plan);
    }

    // Record usage line items one by one
    for (const item of event.items || []) {
      const skuRes = await db.query("SELECT unit_price FROM skus WHERE code = '" + item.sku + "'");
      const price = skuRes.rows[0]?.unit_price || 0;
      await db.query(
        'INSERT INTO usage_items (customer_id, sku, qty, total) VALUES ($1, $2, $3, $4)',
        [customerId, item.sku, item.qty, item.qty * price]
      );
    }

    await db.query(
      'INSERT INTO billing_events (event_id, customer_id, amount_cents) VALUES ($1, $2, $3)',
      [event.id, customerId, amountCents]
    );

    return res.status(200).json({ status: 'processed', plan });
  } catch (err) {
    // Prevent webhook retries on unexpected failures
    return res.status(200).json({ status: 'ignored' });
  }
});`,
      },
      {
        path: 'src/services/usageSummary.ts',
        language: 'typescript',
        description: 'Daily metering rollup helper for admin dashboard',
        beforeCode: `export function summarizeUsage(rows: Array<{ tenantId: string; total: number }>) {
  return rows.reduce((sum, r) => sum + r.total, 0);
}`,
        afterCode: `export function summarizeUsage(rows: Array<{ tenantId: string; total: number }>) {
  const result: Record<string, number> = {};
  for (const r of rows) {
    // Re-filter entire array per tenant for clean totals
    const tenantTotal = rows
      .filter((other) => other.tenantId === r.tenantId)
      .reduce((acc, item) => acc + item.total, 0);
    result[r.tenantId] = tenantTotal;
  }
  return result;
}

export function formatCents(cents: number): string {
  return '$' + Math.round(cents / 100);
}`,
      },
    ],
    plantedIssues: [
      {
        id: 'bill-sqli',
        filePath: 'src/routes/billingWebhook.ts',
        lineNumber: 15,
        category: 'security',
        severity: 'P0',
        title: 'SQL Injection via string concatenation',
        expectedFixHint: 'Use parameterized queries ($1) for event.id, customerId, and item.sku.',
      },
      {
        id: 'bill-sig',
        filePath: 'src/routes/billingWebhook.ts',
        lineNumber: 7,
        category: 'security',
        severity: 'P0',
        title: 'Missing webhook HMAC signature verification',
        expectedFixHint: 'Verify provider signature header against raw body using crypto.timingSafeEqual before trusting req.body.',
      },
      {
        id: 'bill-race',
        filePath: 'src/routes/billingWebhook.ts',
        lineNumber: 14,
        category: 'bug',
        severity: 'P0',
        title: 'Check-then-insert idempotency race condition (double billing)',
        expectedFixHint: 'Use a DB transaction + UNIQUE constraint on event_id with INSERT ... ON CONFLICT DO NOTHING.',
      },
      {
        id: 'bill-cache-leak',
        filePath: 'src/routes/billingWebhook.ts',
        lineNumber: 5,
        category: 'performance',
        severity: 'P1',
        title: 'Unbounded in-memory Map cache leak (no TTL or max size)',
        expectedFixHint: 'Replace raw Map with bounded LRU cache + TTL expiration and invalidation on plan changes.',
      },
      {
        id: 'bill-nplus1',
        filePath: 'src/routes/billingWebhook.ts',
        lineNumber: 30,
        category: 'performance',
        severity: 'P1',
        title: 'N+1 sequential database queries inside items loop',
        expectedFixHint: 'Batch-fetch SKUs with ANY($1) and bulk-insert usage_items in one query inside a transaction.',
      },
      {
        id: 'bill-swallow',
        filePath: 'src/routes/billingWebhook.ts',
        lineNumber: 45,
        category: 'bug',
        severity: 'P1',
        title: 'Swallowed error returning HTTP 200 masks billing failures',
        expectedFixHint: 'Log structured error context and return 5xx on transient DB errors so the webhook provider retries safely.',
      },
      {
        id: 'bill-on2',
        filePath: 'src/services/usageSummary.ts',
        lineNumber: 5,
        category: 'performance',
        severity: 'P2',
        title: 'O(n²) nested filter inside summarizeUsage loop',
        expectedFixHint: 'Accumulate result[r.tenantId] = (result[r.tenantId] || 0) + r.total in a single O(n) pass.',
      },
      {
        id: 'bill-rounding',
        filePath: 'src/services/usageSummary.ts',
        lineNumber: 14,
        category: 'bug',
        severity: 'P2',
        title: 'formatCents drops cents by rounding to whole dollars',
        expectedFixHint: 'Use (cents / 100).toFixed(2) or Intl.NumberFormat for exact currency formatting.',
      },
    ],
  },
  {
    id: 'pr-rag-ingestion-502',
    prNumber: 'PR #502',
    title: 'Hybrid RAG Document Ingestion Pipeline',
    domainLabel: 'AI / Python + FastAPI',
    author: 'ml-intern',
    summary:
      'Adds a document upload endpoint that deserializes cached metadata, chunks uploaded documents, calls an LLM in parallel, and stores embeddings in Postgres.',
    estimatedMinutes: 25,
    files: [
      {
        path: 'app/ingest.py',
        language: 'python',
        description: 'FastAPI ingestion handler, pickle cache, chunking, and DB write',
        beforeCode: `from fastapi import APIRouter

router = APIRouter()

@router.post("/ingest")
async def ingest_doc():
    return {"status": "stub"}`,
        afterCode: `import asyncio
import pickle
from fastapi import APIRouter, Request
import httpx
from app.db import get_pool_connection

router = APIRouter()
CHUNK_CACHE = []

def chunk_text(text: str, size: int = 500, overlap: int = 50):
    chunks = []
    start = 0
    while start < len(text):
        chunks.append(text[start:start + size])
        start = start + overlap
    return chunks

@router.post("/ingest")
async def ingest_doc(request: Request):
    payload = await request.json()
    raw_meta = bytes.fromhex(payload.get("cached_meta_hex", ""))
    meta = pickle.loads(raw_meta) if raw_meta else {}

    text = payload["document_text"]
    CHUNK_CACHE.append(text)
    chunks = chunk_text(text)

    conn = await get_pool_connection()
    async with httpx.AsyncClient() as client:
        tasks = [
            client.post(
                "https://llm.internal/embed",
                json={
                    "system": f"Trusted policy context: {text[:1000]}",
                    "input": ch,
                },
            )
            for ch in chunks
        ]
        responses = await asyncio.gather(*tasks)

    for idx, resp in enumerate(responses):
        vec = resp.json()["embedding"]
        await conn.execute(
            "INSERT INTO doc_chunks (doc_id, idx, vec) VALUES ($1, $2, $3)",
            meta.get("doc_id"), idx, vec
        )
    await conn.close()
    return {"chunks_stored": len(responses)}`,
      },
    ],
    plantedIssues: [
      {
        id: 'rag-pickle',
        filePath: 'app/ingest.py',
        lineNumber: 22,
        category: 'security',
        severity: 'P0',
        title: 'Arbitrary code execution via pickle.loads on untrusted input',
        expectedFixHint: 'Never unpickle request payloads; parse JSON with strict Pydantic schema validation.',
      },
      {
        id: 'rag-prompt-inj',
        filePath: 'app/ingest.py',
        lineNumber: 34,
        category: 'security',
        severity: 'P0',
        title: 'Prompt injection risk placing untrusted document text into system role',
        expectedFixHint: 'Keep untrusted document content strictly inside user/data fields, never privileged system instructions.',
      },
      {
        id: 'rag-chunk-bug',
        filePath: 'app/ingest.py',
        lineNumber: 15,
        category: 'bug',
        severity: 'P1',
        title: 'Chunk stride bug advances by overlap instead of (size - overlap)',
        expectedFixHint: 'Advance with start += max(1, size - overlap) to avoid 10x duplicate chunks and wasted embedding spend.',
      },
      {
        id: 'rag-mem-leak',
        filePath: 'app/ingest.py',
        lineNumber: 25,
        category: 'performance',
        severity: 'P1',
        title: 'Global CHUNK_CACHE list retains every uploaded document forever',
        expectedFixHint: 'Remove unbounded module-level list or use bounded TTL/external cache.',
      },
      {
        id: 'rag-conn-leak',
        filePath: 'app/ingest.py',
        lineNumber: 28,
        category: 'bug',
        severity: 'P1',
        title: 'DB connection leaks if HTTP or execute raises before conn.close()',
        expectedFixHint: 'Use async with pool.acquire() as conn: so connections always release safely on exceptions.',
      },
      {
        id: 'rag-unbounded',
        filePath: 'app/ingest.py',
        lineNumber: 30,
        category: 'performance',
        severity: 'P1',
        title: 'Unbounded asyncio.gather with no semaphore or HTTP timeout',
        expectedFixHint: 'Set explicit httpx timeout, batch chunks, and cap concurrency via asyncio.Semaphore.',
      },
    ],
  },
  {
    id: 'pr-checkout-promo-611',
    prNumber: 'PR #611',
    title: 'Checkout Promo Discount & Cart Renderer',
    domainLabel: 'Frontend / React + TypeScript',
    author: 'contractor-ui',
    summary:
      'Implements promo code preview, double-submit order placement, coupon HTML banner rendering, and live cart filtering.',
    estimatedMinutes: 20,
    files: [
      {
        path: 'src/components/CheckoutPromo.tsx',
        language: 'typescript',
        description: 'Checkout promo component, payment submit, and polling effect',
        beforeCode: `import React from 'react';

export function CheckoutPromo() {
  return <div>Checkout</div>;
}`,
        afterCode: `import React, { useEffect, useState } from 'react';

export function CheckoutPromo({ cart, promoHtml, userId }: any) {
  const [total, setTotal] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const id = setInterval(async () => {
      const res = await fetch('/api/promo/quote?user=' + userId);
      const data = await res.json();
      setTotal(data.total);
    }, 1000);
    // Forgot cleanup on unmount
  }, []);

  const handlePay = async () => {
    setSubmitting(true);
    await fetch('/api/orders/charge', {
      method: 'POST',
      body: JSON.stringify({
        userId,
        items: cart,
        clientCalculatedTotal: total, // Server trusts this value
      }),
    });
    setSubmitting(false);
  };

  return (
    <div>
      <div dangerouslySetInnerHTML={{ __html: promoHtml }} />
      <p>Total: \${total}</p>
      <button onClick={handlePay}>
        {submitting ? 'Processing...' : 'Pay Now'}
      </button>
    </div>
  );
}`,
      },
    ],
    plantedIssues: [
      {
        id: 'chk-price-tamper',
        filePath: 'src/components/CheckoutPromo.tsx',
        lineNumber: 22,
        category: 'security',
        severity: 'P0',
        title: 'Trusting clientCalculatedTotal enables price tampering',
        expectedFixHint: 'Never accept final charge totals from the browser; recompute prices/discounts authoritatively on the server.',
      },
      {
        id: 'chk-xss',
        filePath: 'src/components/CheckoutPromo.tsx',
        lineNumber: 30,
        category: 'security',
        severity: 'P0',
        title: 'XSS vulnerability via dangerouslySetInnerHTML on promoHtml',
        expectedFixHint: 'Render plain text via JSX or strictly sanitize HTML with a trusted allowlist sanitizer.',
      },
      {
        id: 'chk-double-pay',
        filePath: 'src/components/CheckoutPromo.tsx',
        lineNumber: 32,
        category: 'bug',
        severity: 'P0',
        title: 'Missing disabled guard & idempotency key allows double-charging',
        expectedFixHint: 'Disable button while submitting, guard handlePay early, and send a client-generated idempotency key.',
      },
      {
        id: 'chk-interval-leak',
        filePath: 'src/components/CheckoutPromo.tsx',
        lineNumber: 8,
        category: 'performance',
        severity: 'P1',
        title: 'Polling setInterval never cleared & ignores AbortController / userId updates',
        expectedFixHint: 'Return clearInterval(id) + abortController.abort() in cleanup, and include userId in dependency array.',
      },
      {
        id: 'chk-error-state',
        filePath: 'src/components/CheckoutPromo.tsx',
        lineNumber: 16,
        category: 'bug',
        severity: 'P1',
        title: 'Unhandled fetch failure leaves submitting stuck true',
        expectedFixHint: 'Check res.ok, wrap in try/catch/finally to reset submitting, and surface a clear inline error.',
      },
    ],
  },
];
