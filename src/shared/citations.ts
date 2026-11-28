export interface CitablePaper {
  id: string;
  title: string;
  authors: string[];
  year?: number;
  venue?: string;
  doi?: string;
}

function makeCiteKey(paper: CitablePaper): string {
  const firstAuthor = (paper.authors[0] ?? "author")
    .trim()
    .split(/\s+/)
    .pop()
    ?.toLowerCase()
    .replace(/[^a-z0-9]/g, "") || "author";
  const year = paper.year ?? new Date().getFullYear();
  const firstWord =
    paper.title
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, "")
      .split(/\s+/)
      .find((w) => w.length > 3) ?? "paper";
  return `${firstAuthor}${year}${firstWord}`;
}

export function formatBibtex(paper: CitablePaper): string {
  const key = makeCiteKey(paper);
  const authors = paper.authors.length > 0 ? paper.authors.join(" and ") : "Unknown Author";
  const year = paper.year ?? new Date().getFullYear();
  const venue = paper.venue ?? "Research Manuscript";
  const lines = [
    `@article{${key},`,
    `  title={${paper.title}},`,
    `  author={${authors}},`,
    `  journal={${venue}},`,
    `  year={${year}}${paper.doi ? "," : ""}`,
  ];
  if (paper.doi) {
    lines.push(`  doi={${paper.doi}}`);
  }
  lines.push("}");
  return lines.join("\n");
}

function formatApaAuthor(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return fullName.trim() || "Unknown";
  const last = parts.pop()!;
  const initials = parts.map((p) => `${p[0]?.toUpperCase() ?? ""}.`).join(" ");
  return `${last}, ${initials}`;
}

export function formatApa(paper: CitablePaper): string {
  const formatted = paper.authors.map(formatApaAuthor);
  let authorStr = "Unknown Author.";
  if (formatted.length === 1) {
    authorStr = `${formatted[0]}`;
  } else if (formatted.length === 2) {
    authorStr = `${formatted[0]}, & ${formatted[1]}`;
  } else if (formatted.length > 2) {
    authorStr = `${formatted.slice(0, -1).join(", ")}, & ${formatted[formatted.length - 1]}`;
  }

  const year = paper.year ? `(${paper.year}).` : "(n.d.).";
  const venue = paper.venue ? ` ${paper.venue}.` : "";
  const doi = paper.doi ? ` https://doi.org/${paper.doi.replace(/^https?:\/\/doi\.org\//i, "")}` : "";
  return `${authorStr} ${year} ${paper.title}.${venue}${doi}`.trim();
}
