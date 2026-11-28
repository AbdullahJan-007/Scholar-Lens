import { getRuntime, DEFAULT_WORKSPACE_ID } from "@/shared/runtime";
import { askGroundedQuestion } from "@/modules/chat";

interface EvalCase {
  id: string;
  paperId: string;
  question: string;
  answerable: boolean;
  expectedSection?: string;
}

const SMOKE_CASES: EvalCase[] = [
  {
    id: "Q1",
    paperId: "pap_attention_2017",
    question: "What BLEU score did the big Transformer achieve on WMT 2014 English-to-German?",
    answerable: true,
    expectedSection: "6. Results",
  },
  {
    id: "Q2",
    paperId: "pap_attention_2017",
    question: "What optimizer and GPUs were used to train the Transformer?",
    answerable: true,
    expectedSection: "5. Training & Datasets",
  },
  {
    id: "Q3",
    paperId: "pap_attention_2017",
    question: "What computational complexity limitation does self-attention have?",
    answerable: true,
    expectedSection: "7. Limitations & Future Work",
  },
  {
    id: "Q4",
    paperId: "pap_verifiable_rag_2024",
    question: "What datasets and metrics were used in the verifiable RAG experiments?",
    answerable: true,
    expectedSection: "5. Experiments & Metrics",
  },
  {
    id: "Q5",
    paperId: "pap_attention_2017",
    question: "Who won the 2018 FIFA World Cup in Russia?",
    answerable: false,
  },
  {
    id: "Q6",
    paperId: "pap_verifiable_rag_2024",
    question: "What stock price did NVIDIA reach in December 2025?",
    answerable: false,
  },
];

async function runEval() {
  const runtime = getRuntime();
  await runtime.ensureSeeded();

  let answerableTotal = 0;
  let retrievalHit = 0;
  let groundedSum = 0;
  let citationVerifiedTotal = 0;
  let citationsTotal = 0;
  let hallucinations = 0;

  let unanswerableTotal = 0;
  let correctRefusals = 0;

  for (const tc of SMOKE_CASES) {
    const out = await askGroundedQuestion(
      {
        workspaceId: DEFAULT_WORKSPACE_ID,
        paperIds: [tc.paperId],
        question: tc.question,
        similarityThreshold: 0.1,
      },
      {
        llm: runtime.llm,
        embedder: runtime.embedder,
        vectorSource: runtime.vectorSource,
      },
    );

    if (tc.answerable) {
      answerableTotal += 1;
      const hit = out.citations.some((c) => c.section === tc.expectedSection);
      if (hit) retrievalHit += 1;
      groundedSum += out.metrics.groundedness;
      citationsTotal += out.citations.length;
      citationVerifiedTotal += out.citations.filter((c) => c.verified).length;
      if (!out.insufficientEvidence && out.citations.length === 0) {
        hallucinations += 1;
      }
    } else {
      unanswerableTotal += 1;
      if (out.insufficientEvidence) correctRefusals += 1;
      else hallucinations += 1;
    }
  }

  const report = {
    suite: "smoke",
    cases: SMOKE_CASES.length,
    retrievalHitRate: Number((retrievalHit / Math.max(1, answerableTotal)).toFixed(3)),
    groundedness: Number((groundedSum / Math.max(1, answerableTotal)).toFixed(3)),
    citationAccuracy: Number((citationVerifiedTotal / Math.max(1, citationsTotal)).toFixed(3)),
    hallucinationRate: Number((hallucinations / SMOKE_CASES.length).toFixed(3)),
    correctRefusalRate: Number((correctRefusals / Math.max(1, unanswerableTotal)).toFixed(3)),
  };

  console.log("ScholarLens RAG Evaluation Report:");
  console.log(JSON.stringify(report, null, 2));

  if (report.hallucinationRate > 0.03 || report.correctRefusalRate < 0.9) {
    process.exit(1);
  }
}

void runEval();
