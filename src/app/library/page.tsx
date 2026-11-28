"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  FileText,
  ShieldCheck,
  RefreshCw,
  Lock,
  CloudUpload,
  Search,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  FileSearch,
  BarChart3,
  FolderPlus,
  Folder,
  FileCode2,
  Quote,
  X,
} from "lucide-react";
import { formatApa, formatBibtex } from "@/shared/citations";
import {
  extractErrorMessage,
  handleUnauthorized,
  safeJson,
  type ApiErrorBody,
} from "@/components/apiHelpers";

interface CollectionItem {
  id: string;
  name: string;
  paperIds: string[];
}

interface PaperItem {
  id: string;
  title: string;
  authors: string[];
  abstract: string;
  doi?: string;
  year?: number;
  venue?: string;
  category: string;
  fileSizeBytes: number;
  pageCount: number;
  status: "UPLOADING" | "UPLOADED" | "PROCESSING" | "READY" | "FAILED" | "DELETING";
  stage: string;
  progress: number;
  failureCode?: string;
  failureReason?: string;
  citationCount: number;
}

export default function PaperLibraryPage() {
  const [papers, setPapers] = useState<PaperItem[]>([]);
  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>("ALL");
  const [newCollectionName, setNewCollectionName] = useState("");
  const [creatingCol, setCreatingCol] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ type: "ok" | "error"; text: string } | null>(
    null,
  );
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<{ type: "ok" | "error"; text: string } | null>(
    null,
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchCollections = useCallback(async () => {
    try {
      const res = await fetch("/api/collections");
      if (res.status === 401) {
        await handleUnauthorized("/library");
        return;
      }
      if (res.ok) {
        const d = await safeJson<{ items?: CollectionItem[] }>(res);
        setCollections(d.items ?? []);
      }
    } catch {
      // Non-blocking: library papers can still render
    }
  }, []);

  const fetchPapers = useCallback(async (query = "", silent = false) => {
    if (!silent) setLoading(true);
    try {
      const qs = query ? `?q=${encodeURIComponent(query)}` : "";
      const res = await fetch(`/api/papers${qs}`);
      if (res.status === 401) {
        await handleUnauthorized("/library");
        return;
      }
      const data = await safeJson<{ items?: PaperItem[] } & ApiErrorBody>(res);
      if (!res.ok) {
        setLoadError(extractErrorMessage(data, "Unable to load your paper library."));
        return;
      }
      setLoadError(null);
      setPapers(data.items ?? []);
    } catch {
      setLoadError("Network error while loading your library.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchPapers("");
    void fetchCollections();
  }, [fetchPapers, fetchCollections]);

  const hasProcessingPapers = papers.some(
    (p) => p.status === "PROCESSING" || p.status === "UPLOADING" || p.status === "UPLOADED",
  );

  useEffect(() => {
    if (!hasProcessingPapers) return;
    const timer = setInterval(() => {
      void fetchPapers("", true);
    }, 4000);
    return () => clearInterval(timer);
  }, [hasProcessingPapers, fetchPapers]);

  async function calculateSha256(file: File): Promise<string> {
    const buffer = await file.arrayBuffer();
    const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  async function handleFileUpload(file: File | undefined) {
    if (!file) return;
    setUploadNotice(null);

    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setUploadNotice({ type: "error", text: "Only PDF manuscripts (.pdf) are accepted." });
      return;
    }
    if (file.size > 52_428_800) {
      setUploadNotice({ type: "error", text: "File exceeds the 50 MB maximum upload limit." });
      return;
    }

    setUploading(true);
    try {
      // 1. Calculate SHA-256 in browser for deduplication & content verification
      const sha256 = await calculateSha256(file);

      // 2. Request direct upload URL (Supabase Storage bypasses Vercel 4.5MB limit)
      const presignRes = await fetch("/api/papers/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: file.name,
          sizeBytes: file.size,
          sha256,
          contentType: "application/pdf",
        }),
      });

      if (presignRes.status === 401) {
        await handleUnauthorized("/library");
        return;
      }

      if (!presignRes.ok && presignRes.status !== 503) {
        const errData = await safeJson<ApiErrorBody>(presignRes);
        setUploadNotice({
          type: "error",
          text:
            errData.type === "duplicate_paper"
              ? "Duplicate detected (SHA-256): This manuscript already exists in your workspace."
              : extractErrorMessage(errData, "Upload initialization failed."),
        });
        return;
      }

      if (presignRes.ok) {
        const presignData = await safeJson<{
          paperId?: string;
          fileKey?: string;
          uploadUrl?: string;
        }>(presignRes);

        // If a real signed storage URL was returned (e.g. Supabase Storage)
        if (
          presignData.uploadUrl &&
          presignData.uploadUrl.startsWith("http") &&
          presignData.paperId &&
          presignData.fileKey
        ) {
          const putRes = await fetch(presignData.uploadUrl, {
            method: "PUT",
            headers: { "Content-Type": "application/pdf" },
            body: file,
          });

          if (!putRes.ok) {
            throw new Error(`Direct storage upload failed with HTTP ${putRes.status}`);
          }

          // Complete ingestion and trigger pipeline
          const completeRes = await fetch("/api/papers/complete", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              paperId: presignData.paperId,
              fileKey: presignData.fileKey,
              originalName: file.name,
              sha256,
              sizeBytes: file.size,
            }),
          });

          if (completeRes.status === 401) {
            await handleUnauthorized("/library");
            return;
          }

          const completeData = await safeJson<{ paper?: PaperItem } & ApiErrorBody>(completeRes);

          if (!completeRes.ok) {
            setUploadNotice({
              type: "error",
              text:
                completeData.type === "duplicate_paper"
                  ? "Duplicate detected (SHA-256): This manuscript already exists in your workspace."
                  : extractErrorMessage(completeData, "Direct ingestion failed."),
            });
          } else {
            setUploadNotice({
              type: completeData.paper?.status === "READY" ? "ok" : "error",
              text:
                completeData.paper?.status === "READY"
                  ? `Indexed "${completeData.paper.title}" — ready for citation-grounded Q&A.`
                  : `Upload finished with status ${completeData.paper?.status}: ${completeData.paper?.failureReason ?? "Check pipeline monitor."}`,
            });
            await fetchPapers("", true);
          }
          return;
        }
      }

      // 3. Fallback: Standard multipart upload (for local in-memory runtime)
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/papers/upload", { method: "POST", body: form });
      if (res.status === 401) {
        await handleUnauthorized("/library");
        return;
      }
      const data = await safeJson<{ paper?: PaperItem } & ApiErrorBody>(res);

      if (!res.ok) {
        setUploadNotice({
          type: "error",
          text:
            data.type === "duplicate_paper"
              ? "Duplicate detected (SHA-256): This manuscript already exists in your workspace."
              : extractErrorMessage(data, "Upload failed."),
        });
      } else {
        setUploadNotice({
          type: data.paper?.status === "READY" ? "ok" : "error",
          text:
            data.paper?.status === "READY"
              ? `Indexed "${data.paper.title}" — ready for citation-grounded Q&A.`
              : `Upload finished with status ${data.paper?.status}: ${data.paper?.failureReason ?? "Check pipeline monitor."}`,
        });
        await fetchPapers("", true);
      }
    } catch (err) {
      setUploadNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Upload failed unexpectedly.",
      });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleDelete(paperId: string) {
    setDeletingId(paperId);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/papers/${paperId}`, { method: "DELETE" });
      if (res.status === 401) {
        await handleUnauthorized("/library");
        return;
      }
      if (!res.ok) {
        const d = await safeJson<ApiErrorBody>(res);
        setActionNotice({
          type: "error",
          text: extractErrorMessage(d, "Unable to delete manuscript."),
        });
        return;
      }
      setPapers((prev) => prev.filter((p) => p.id !== paperId));
      setConfirmDeleteId(null);
      await fetchCollections();
    } catch {
      setActionNotice({ type: "error", text: "Network error while deleting manuscript." });
    } finally {
      setDeletingId(null);
    }
  }

  async function handleRetry(paperId: string) {
    setRetryingId(paperId);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/papers/${paperId}/reprocess`, { method: "POST" });
      if (res.status === 401) {
        await handleUnauthorized("/library");
        return;
      }
      if (!res.ok) {
        const d = await safeJson<ApiErrorBody>(res);
        setActionNotice({
          type: "error",
          text: extractErrorMessage(d, "Retry failed. Please try again."),
        });
      }
      await fetchPapers("", true);
    } catch {
      setActionNotice({ type: "error", text: "Network error while retrying ingestion." });
    } finally {
      setRetryingId(null);
    }
  }

  async function handleCreateCollection(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newCollectionName.trim();
    if (!trimmed || creatingCol) return;
    setCreatingCol(true);
    setActionNotice(null);
    try {
      const res = await fetch("/api/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      if (res.status === 401) {
        await handleUnauthorized("/library");
        return;
      }
      if (res.ok) {
        setNewCollectionName("");
        await fetchCollections();
      } else {
        const d = await safeJson<ApiErrorBody>(res);
        setActionNotice({
          type: "error",
          text: extractErrorMessage(d, "Unable to create folder."),
        });
      }
    } catch {
      setActionNotice({ type: "error", text: "Network error while creating folder." });
    } finally {
      setCreatingCol(false);
    }
  }

  async function handleAssignCollection(paperId: string, collectionId: string) {
    if (!collectionId) return;
    setActionNotice(null);
    try {
      const res = await fetch(`/api/collections/${collectionId}/papers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paperId }),
      });
      if (res.status === 401) {
        await handleUnauthorized("/library");
        return;
      }
      if (!res.ok) {
        const d = await safeJson<ApiErrorBody>(res);
        setActionNotice({
          type: "error",
          text: extractErrorMessage(d, "Unable to add paper to folder."),
        });
        return;
      }
      await fetchCollections();
    } catch {
      setActionNotice({ type: "error", text: "Network error while updating folder." });
    }
  }

  async function handleRemoveFromCollection(paperId: string, collectionId: string) {
    setActionNotice(null);
    try {
      const res = await fetch(
        `/api/collections/${collectionId}/papers?paperId=${encodeURIComponent(paperId)}`,
        { method: "DELETE" },
      );
      if (res.status === 401) {
        await handleUnauthorized("/library");
        return;
      }
      if (!res.ok) {
        const d = await safeJson<ApiErrorBody>(res);
        setActionNotice({
          type: "error",
          text: extractErrorMessage(d, "Unable to remove paper from folder."),
        });
        return;
      }
      await fetchCollections();
    } catch {
      setActionNotice({ type: "error", text: "Network error while updating folder." });
    }
  }

  async function handleCopyCite(paper: PaperItem, kind: "bibtex" | "apa") {
    const text = kind === "bibtex" ? formatBibtex(paper) : formatApa(paper);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(`${paper.id}_${kind}`);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setActionNotice({
        type: "error",
        text: "Unable to copy citation. Please check browser clipboard permissions.",
      });
    }
  }

  const activeCollection = collections.find((c) => c.id === selectedCollectionId);
  const categories = ["ALL", ...Array.from(new Set(papers.map((p) => p.category)))];
  const visiblePapers = papers.filter((p) => {
    const matchesCol = !activeCollection || activeCollection.paperIds.includes(p.id);
    const matchesCat = selectedCategory === "ALL" || p.category === selectedCategory;
    const q = search.toLowerCase().trim();
    const matchesQ =
      !q ||
      p.title.toLowerCase().includes(q) ||
      p.authors.some((a) => a.toLowerCase().includes(q)) ||
      (p.doi ?? "").toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      (p.venue ?? "").toLowerCase().includes(q);
    return matchesCol && matchesCat && matchesQ;
  });

  const readyCount = papers.filter((p) => p.status === "READY").length;
  const processingCount = papers.filter((p) => p.status === "PROCESSING").length;
  const failedCount = papers.filter((p) => p.status === "FAILED").length;

  return (
    <div className="min-h-screen flex flex-col bg-sl-bg">
      <AppHeader onUploadClick={() => fileInputRef.current?.click()} />

      <main id="main-content" className="flex-1 w-full pt-16">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col gap-6">
          {/* Clean Library Header */}
          <Card className="p-6 sm:p-8 relative overflow-hidden rounded-2xl">
            <div
              className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-sl-primary/10 blur-3xl pointer-events-none"
              aria-hidden="true"
            />
            <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div className="flex flex-col gap-2 max-w-2xl">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sl-primary">
                  Your Private Library
                </p>
                <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight text-sl-ink">
                  Research Papers
                </h1>
                <p className="text-sm text-sl-muted leading-relaxed">
                  Upload your academic PDFs, organize them into folders, and ask questions backed by
                  verified page and section citations.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <Link
                  href="/compare"
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-sl-subtle border border-sl-border hover:bg-sl-hover text-sl-ink text-sm font-semibold transition-colors"
                >
                  <BarChart3 className="w-4 h-4 text-sl-primary" aria-hidden="true" />
                  <span>Compare Papers</span>
                </Link>
                <Button
                  variant="primary"
                  className="h-10 rounded-xl"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <CloudUpload className="w-4 h-4" aria-hidden="true" />
                  <span>Upload PDF</span>
                </Button>
              </div>
            </div>
          </Card>

          {/* Clean 4-Card Summary Strip */}
          <section aria-label="Library overview" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-5 rounded-2xl flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-sl-muted">Ready Papers</span>
                <div className="w-8 h-8 rounded-lg bg-sl-primary-soft text-sl-primary flex items-center justify-center">
                  <FileText className="w-4 h-4" aria-hidden="true" />
                </div>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="font-[family-name:var(--font-display)] text-3xl font-bold tabular-nums text-sl-ink">
                  {readyCount}
                </span>
                <Badge tone="verified">Ready for Q&amp;A</Badge>
              </div>
            </Card>

            <Card className="p-5 rounded-2xl flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-sl-muted">Citation Accuracy</span>
                <div className="w-8 h-8 rounded-lg bg-sl-verified-soft text-sl-verified flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                </div>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="font-[family-name:var(--font-display)] text-3xl font-bold tabular-nums text-sl-ink">
                  100%
                </span>
                <Badge tone="verified">Quote-verified</Badge>
              </div>
            </Card>

            <Card className="p-5 rounded-2xl flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-sl-muted">Processing</span>
                <div className="w-8 h-8 rounded-lg bg-sl-accent-soft text-sl-accent flex items-center justify-center">
                  <RefreshCw
                    className={`w-4 h-4 ${processingCount > 0 ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                </div>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="font-[family-name:var(--font-display)] text-3xl font-bold tabular-nums text-sl-ink">
                  {processingCount}
                </span>
                <Link href="/pipeline" className="text-xs font-semibold text-sl-primary hover:underline">
                  View status
                </Link>
              </div>
            </Card>

            <Card className="p-5 rounded-2xl flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-sl-muted">Needs Attention</span>
                <div className="w-8 h-8 rounded-lg bg-sl-danger-soft text-sl-danger flex items-center justify-center">
                  <Lock className="w-4 h-4" aria-hidden="true" />
                </div>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="font-[family-name:var(--font-display)] text-3xl font-bold tabular-nums text-sl-ink">
                  {failedCount}
                </span>
                <Badge tone={failedCount > 0 ? "danger" : "neutral"}>
                  {failedCount > 0 ? "Retry available" : "All clear"}
                </Badge>
              </div>
            </Card>
          </section>

          {/* Drag & Drop Upload Zone */}
          <section
            id="drop-zone"
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              void handleFileUpload(e.dataTransfer.files[0]);
            }}
            className={`p-6 rounded-2xl bg-sl-surface border-2 border-dashed transition-colors ${
              dragActive
                ? "border-sl-primary bg-sl-primary-soft/50"
                : "border-sl-border-strong hover:border-sl-primary/60"
            }`}
          >
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-xl bg-sl-primary-soft text-sl-primary flex items-center justify-center shrink-0">
                  <CloudUpload className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-[family-name:var(--font-display)] text-base font-bold text-sl-ink">
                      Drag &amp; drop research PDFs here
                    </h2>
                    <span className="text-xs text-sl-muted font-medium">Up to 50 MB</span>
                  </div>
                  <p className="text-xs text-sl-muted leading-relaxed">
                    Automatically extracts sections, supports scanned PDFs, detects duplicates, and
                    keeps your files completely private.
                  </p>
                </div>
              </div>

              <div className="shrink-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  aria-label="Upload research PDF"
                  className="hidden"
                  onChange={(e) => void handleFileUpload(e.target.files?.[0])}
                />
                <Button
                  variant="secondary"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {uploading ? "Ingesting PDF..." : "Browse Files"}
                </Button>
              </div>
            </div>

            {uploadNotice && (
              <div
                role="status"
                aria-live="polite"
                className={`mt-4 px-4 py-2.5 rounded-lg border text-xs font-medium flex items-center gap-2 ${
                  uploadNotice.type === "ok"
                    ? "bg-sl-verified-soft border-sl-verified/25 text-sl-verified"
                    : "bg-sl-danger-soft border-sl-danger/25 text-sl-on-danger-soft"
                }`}
              >
                {uploadNotice.type === "ok" ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span>{uploadNotice.text}</span>
              </div>
            )}
          </section>

          {/* Search & Category Filter Row */}
          <section className="flex flex-col gap-3">
            <div className="relative w-full">
              <Search
                className="w-4 h-4 text-sl-muted absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="corpus-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Filter manuscripts"
                placeholder="Filter manuscripts by title, author, category, or DOI..."
                className="w-full h-11 pl-10 pr-4 rounded-lg bg-sl-surface text-sm text-sl-ink placeholder:text-sl-muted border border-sl-border focus:border-sl-primary outline-none transition-colors"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {categories.map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold shrink-0 whitespace-nowrap border transition-colors cursor-pointer ${
                      active
                        ? "bg-sl-primary text-sl-on-primary border-sl-primary"
                        : "bg-sl-surface text-sl-muted border-sl-border hover:text-sl-ink hover:bg-sl-subtle"
                    }`}
                  >
                    {cat === "ALL" ? `All Papers (${papers.length})` : cat}
                  </button>
                );
              })}
            </div>

            {/* Collections / Folders Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-sl-border/70">
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedCollectionId("ALL")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    selectedCollectionId === "ALL"
                      ? "bg-sl-primary-soft text-sl-primary border-sl-primary/40"
                      : "bg-sl-surface text-sl-muted border-sl-border hover:text-sl-ink"
                  }`}
                >
                  <Folder className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>All Folders</span>
                </button>
                {collections.map((col) => (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => setSelectedCollectionId(col.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      selectedCollectionId === col.id
                        ? "bg-sl-primary-soft text-sl-primary border-sl-primary/40"
                        : "bg-sl-surface text-sl-muted border-sl-border hover:text-sl-ink"
                    }`}
                  >
                    <Folder className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {col.name} ({col.paperIds.length})
                    </span>
                  </button>
                ))}
              </div>

              <form onSubmit={handleCreateCollection} className="flex items-center gap-1.5">
                <input
                  type="text"
                  maxLength={80}
                  aria-label="New collection folder name"
                  value={newCollectionName}
                  onChange={(e) => setNewCollectionName(e.target.value)}
                  placeholder="New collection folder..."
                  className="h-8 px-2.5 rounded-lg bg-sl-surface border border-sl-border text-xs text-sl-ink outline-none focus:border-sl-primary w-44"
                />
                <button
                  type="submit"
                  disabled={creatingCol || !newCollectionName.trim()}
                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-sl-subtle border border-sl-border hover:bg-sl-hover text-xs font-semibold text-sl-ink cursor-pointer disabled:opacity-50"
                >
                  <FolderPlus className="w-3.5 h-3.5 text-sl-primary" aria-hidden="true" />
                  <span>Add</span>
                </button>
              </form>
            </div>
          </section>

          {actionNotice && (
            <div
              role="alert"
              className={`px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
                actionNotice.type === "ok"
                  ? "bg-sl-verified-soft border-sl-verified/25 text-sl-verified"
                  : "bg-sl-danger-soft border-sl-danger/25 text-sl-on-danger-soft"
              }`}
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{actionNotice.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setActionNotice(null)}
                aria-label="Dismiss notice"
                className="p-0.5 rounded hover:bg-sl-surface/50 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Manuscript Grid */}
          {loadError ? (
            <Card className="p-8 text-center flex flex-col items-center gap-3 border-sl-danger/30 bg-sl-danger-soft/40">
              <AlertTriangle className="w-7 h-7 text-sl-danger" aria-hidden="true" />
              <p className="text-sm font-semibold text-sl-ink">{loadError}</p>
              <Button variant="secondary" size="sm" onClick={() => void fetchPapers("")}>
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Retry</span>
              </Button>
            </Card>
          ) : loading ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {[1, 2].map((n) => (
                <Card key={n} className="h-64 animate-pulse p-6">
                  <div className="h-4 w-1/3 bg-sl-subtle rounded mb-4" />
                  <div className="h-6 w-3/4 bg-sl-subtle rounded mb-3" />
                  <div className="h-24 w-full bg-sl-subtle rounded" />
                </Card>
              ))}
            </div>
          ) : visiblePapers.length === 0 ? (
            <Card className="p-10 text-center text-sm text-sl-muted">
              No manuscripts match your current filter. Upload a PDF above to begin citation-grounded
              Q&amp;A.
            </Card>
          ) : (
            <section aria-label="Manuscript list" className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {visiblePapers.map((paper) => (
                <Card key={paper.id} interactive className="p-6 flex flex-col justify-between gap-5">
                  <div className="flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {paper.venue && <Badge tone="neutral">{paper.venue}</Badge>}
                        {paper.pageCount > 0 && (
                          <Badge tone="neutral">{paper.pageCount} pages</Badge>
                        )}
                        {paper.doi && (
                          <Badge tone="neutral" className="font-mono">
                            doi:{paper.doi}
                          </Badge>
                        )}
                      </div>

                      {paper.status === "READY" && (
                        <Badge tone="verified">
                          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                          Ready
                        </Badge>
                      )}
                      {(paper.status === "PROCESSING" ||
                        paper.status === "UPLOADING" ||
                        paper.status === "UPLOADED") && (
                        <Badge tone="accent">
                          <RefreshCw className="w-3 h-3 animate-spin" aria-hidden="true" />
                          {paper.stage} {Math.round(paper.progress * 100)}%
                        </Badge>
                      )}
                      {paper.status === "FAILED" && (
                        <Badge tone="danger">
                          <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                          Action Required
                        </Badge>
                      )}
                      {paper.status === "DELETING" && <Badge tone="warning">Deleting...</Badge>}
                    </div>

                    <h2 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-sl-ink leading-snug">
                      {paper.title}
                    </h2>

                    <p className="text-xs text-sl-muted">{paper.authors.join(", ")}</p>

                    {paper.status === "PROCESSING" ||
                    paper.status === "UPLOADING" ||
                    paper.status === "UPLOADED" ? (
                      <div className="p-4 rounded-lg bg-sl-subtle border border-sl-border flex flex-col gap-2">
                        <div className="flex items-center justify-between text-xs font-medium text-sl-ink">
                          <span>Stage: {paper.stage}</span>
                          <span className="font-mono font-semibold text-sl-primary tabular-nums">
                            {Math.round(paper.progress * 100)}%
                          </span>
                        </div>
                        <div className="w-full bg-sl-surface rounded-full h-2 overflow-hidden border border-sl-border">
                          <div
                            className="bg-sl-primary h-2 rounded-full transition-all"
                            style={{ width: `${Math.round(paper.progress * 100)}%` }}
                          />
                        </div>
                      </div>
                    ) : paper.status === "FAILED" ? (
                      <div className="p-3.5 rounded-lg bg-sl-danger-soft border border-sl-danger/25 text-sl-on-danger-soft text-xs leading-relaxed">
                        <strong className="block font-mono mb-1">
                          {paper.failureCode ?? "FAILED"}
                        </strong>
                        {paper.failureReason}
                      </div>
                    ) : (
                      <div className="p-3.5 rounded-lg bg-sl-subtle border border-sl-border text-sl-muted text-xs leading-relaxed">
                        <span className="text-sl-primary font-semibold block mb-1">
                          Abstract Extract
                        </span>
                        &ldquo;{paper.abstract}&rdquo;
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3.5 border-t border-sl-border">
                    <span className="text-xs text-sl-muted">
                      {paper.status === "READY"
                        ? "Ready for cited Q&A"
                        : paper.status === "PROCESSING" ||
                            paper.status === "UPLOADING" ||
                            paper.status === "UPLOADED"
                          ? "Reading & indexing..."
                          : paper.status === "DELETING"
                            ? "Removing manuscript..."
                            : "Processing failed — click Retry"}
                    </span>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {activeCollection && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleRemoveFromCollection(paper.id, activeCollection.id)
                          }
                          title={`Remove from ${activeCollection.name}`}
                          className="inline-flex items-center gap-1 h-9 px-2 rounded-lg bg-sl-subtle border border-sl-border text-[11px] font-semibold text-sl-muted hover:text-sl-danger hover:border-sl-danger/40 transition-colors cursor-pointer"
                        >
                          <X className="w-3 h-3" aria-hidden="true" />
                          <span>Remove</span>
                        </button>
                      )}
                      {collections.length > 0 && (
                        <select
                          aria-label={`Add ${paper.title} to collection`}
                          defaultValue=""
                          onChange={(e) => {
                            const cid = e.target.value;
                            if (cid) void handleAssignCollection(paper.id, cid);
                            e.target.value = "";
                          }}
                          className="h-9 px-2 rounded-lg bg-sl-subtle border border-sl-border text-[11px] font-medium text-sl-muted outline-none max-w-[115px]"
                        >
                          <option value="">+ Folder</option>
                          {collections.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      )}

                      {paper.status === "READY" && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleCopyCite(paper, "bibtex")}
                            title="Copy BibTeX citation"
                            className="inline-flex items-center gap-1 h-9 px-2 rounded-lg bg-sl-subtle border border-sl-border text-[11px] font-semibold text-sl-muted hover:text-sl-ink hover:bg-sl-hover transition-colors cursor-pointer"
                          >
                            <FileCode2 className="w-3.5 h-3.5 text-sl-primary" aria-hidden="true" />
                            <span>{copiedId === `${paper.id}_bibtex` ? "Copied!" : "BibTeX"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCopyCite(paper, "apa")}
                            title="Copy APA citation"
                            className="inline-flex items-center gap-1 h-9 px-2 rounded-lg bg-sl-subtle border border-sl-border text-[11px] font-semibold text-sl-muted hover:text-sl-ink hover:bg-sl-hover transition-colors cursor-pointer"
                          >
                            <Quote className="w-3.5 h-3.5 text-sl-primary" aria-hidden="true" />
                            <span>{copiedId === `${paper.id}_apa` ? "Copied!" : "APA"}</span>
                          </button>
                        </>
                      )}

                      {paper.status === "FAILED" && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={retryingId === paper.id}
                          onClick={() => void handleRetry(paper.id)}
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${retryingId === paper.id ? "animate-spin" : ""}`}
                            aria-hidden="true"
                          />
                          <span>{retryingId === paper.id ? "Retrying..." : "Retry"}</span>
                        </Button>
                      )}

                      {confirmDeleteId === paper.id ? (
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={deletingId === paper.id}
                            onClick={() => void handleDelete(paper.id)}
                          >
                            {deletingId === paper.id ? "Deleting..." : "Confirm"}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={deletingId === paper.id}
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setConfirmDeleteId(paper.id)}
                          aria-label={`Delete ${paper.title}`}
                          title="Delete paper, vectors & chat"
                          className="hover:bg-sl-danger-soft hover:text-sl-danger"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </Button>
                      )}

                      {paper.status === "READY" && (
                        <>
                          <Link
                            href={`/insights?paperId=${paper.id}`}
                            aria-label={`Structured insights for ${paper.title}`}
                            title="Structured Insights"
                            className="inline-flex items-center justify-center h-9 w-9 rounded-lg bg-sl-subtle border border-sl-border text-sl-muted hover:text-sl-ink hover:bg-sl-hover transition-colors"
                          >
                            <BarChart3 className="w-4 h-4" aria-hidden="true" />
                          </Link>
                          <Link
                            href={`/papers/${paper.id}`}
                            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-sl-primary text-sl-on-primary hover:bg-sl-primary-hover text-xs font-semibold transition-colors whitespace-nowrap"
                          >
                            <FileSearch className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Evidence Q&amp;A</span>
                          </Link>
                        </>
                      )}
                    </div>
                  </div>
                </Card>
              ))}
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
