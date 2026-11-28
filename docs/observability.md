# Observability — ScholarLens

You cannot operate a RAG platform safely without seeing **infrastructure health, pipeline reliability, LLM cost, and answer quality** in real time.

## 1. Three Pillars

| Pillar | Tool | Purpose |
|---|---|---|
| **Structured Logs** | Pino (JSON) → Loki / stdout | Request lifecycle, worker stages, errors, audit trail |
| **Metrics** | OpenTelemetry + Prometheus → Grafana | Latency, throughput, queue depth, RAG quality, token spend |
| **Traces & Errors** | OpenTelemetry → Tempo/Jaeger + Sentry | Cross-service spans (web → DB → retrieval → LLM), exception tracking |

## 2. Logging Standards

- Format: single-line JSON (`level`, `time`, `service`, `requestId`, `traceId`, `workspaceId`, `userIdHash`, `event`, `durationMs`).
- **Correlation:** every HTTP request generates/propagates `X-Request-Id`; BullMQ jobs carry `requestId` and `paperId` so web upload and worker stages link together.
- **Redaction (mandatory):** Pino `redact` strips `authorization`, `cookie`, `apiKey`, `content`, `prompt`, `answer`, `quote`, `email` (emails are SHA-256 hashed if needed for debugging).
- Log levels: `info` (key lifecycle events), `warn` (retries, fallbacks, rate limits), `error` (failures, circuit opens). No `debug` in production.

## 3. Key Metrics

### 3.1 Application & API

| Metric | Type | Labels |
|---|---|---|
| `http_requests_total` | Counter | `route`, `method`, `status` |
| `http_request_duration_ms` | Histogram | `route`, `method` |
| `rate_limit_hits_total` | Counter | `bucket` |
| `authz_denied_total` | Counter | `reason` (spike = probe/attack) |

### 3.2 Ingestion Pipeline

| Metric | Type | Labels |
|---|---|---|
| `ingestion_jobs_total` | Counter | `status` (`READY`, `FAILED_*`) |
| `ingestion_stage_duration_ms` | Histogram | `stage`, `parser` (`grobid`, `pdfjs`, `ocr`) |
| `ingestion_queue_depth` | Gauge | `state` (`waiting`, `active`, `delayed`, `failed`) |
| `ingestion_dlq_size` | Gauge | — |
| `ocr_pages_total` | Counter | — |

### 3.3 RAG Quality & Cost

| Metric | Type | Labels |
|---|---|---|
| `rag_retrieval_duration_ms` | Histogram | `scope` |
| `rag_top_similarity` | Histogram | — |
| `rag_groundedness_score` | Histogram | — |
| `rag_citations_stripped_total` | Counter | `reason` (`unknown_ref`, `quote_mismatch`, `cross_paper`) |
| `rag_refusals_total` | Counter | `reason` (`low_similarity`, `no_verified_citations`, `model_refused`) |
| `llm_tokens_total` | Counter | `model`, `operation` (`rewrite`, `qa`, `summary`, `embed`), `direction` (`in`, `out`) |
| `llm_cost_usd_total` | Counter | `model`, `operation` |
| `llm_provider_errors_total` | Counter | `provider`, `code` |
| `user_feedback_total` | Counter | `rating` (`UP`, `DOWN`) |

## 4. Distributed Tracing Spans

- **Q&A trace:** `POST /api/chats/:id/messages` → `authz.check` → `chat.rewrite` → `embed.query` → `pgvector.search` → `retrieval.rerank` → `llm.generate` → `citation.validate` → `db.saveMessage`.
- **Ingestion trace:** `worker.ingest` → `stage.validate` → `stage.scan` → `stage.extract` → `stage.chunk` → `stage.embed` → `stage.index`.
- Sampling: 100% of errors and slow requests (> 5 s); 10% head-based sampling on normal traffic.

## 5. SLOs & Alerts

| SLO | Target | Alert condition | Severity |
|---|---|---|---|
| API availability | 99.5% (30 d) | 5xx rate > 2% for 5 min | P1 (page) |
| Q&A latency (first token) | p95 ≤ 3 s | p95 > 5 s for 10 min | P2 |
| Ingestion success rate | ≥ 97% | Failure rate > 10% over 15 min | P2 |
| Ingestion queue lag | < 50 waiting | Queue depth > 100 or oldest job > 15 min | P2 |
| DLQ growth | 0 | `ingestion_dlq_size` increases by ≥ 5 in 15 min | P2 |
| Citation stripping spike | < 5% of citations | Stripped rate > 20% over 30 min (prompt/model drift) | P2 |
| Daily LLM spend | Within budget | > 80% daily cap (warn), > 100% (hard throttle) | P1/P2 |
| AuthZ denial spike | Baseline | > 50 denials/min from one IP/user | P1 (security) |
| Disk / Postgres connections | < 80% | > 85% disk or > 85% max_connections | P1 |

## 6. Dashboards (Grafana)

1. **System Health:** RPS, error rate, p50/p95/p99 latency, Postgres/Redis/disk/RAM.
2. **Ingestion Pipeline:** active jobs, stage timings, GROBID vs pdfjs vs OCR split, failure codes, DLQ.
3. **RAG Quality & Cost:** top similarity distribution, refusal rate, citation-strip rate, groundedness, thumbs-up %, tokens & daily USD spend.
4. **Security & Audit:** auth failures, 404/403 spikes, rate-limit triggers, malware detections.
