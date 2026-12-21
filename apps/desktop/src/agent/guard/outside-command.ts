import { basename } from "node:path";

const NETWORK_PROGRAMS = new Set([
  "curl",
  "wget",
  "http",
  "httpie",
  "nc",
  "ssh",
  "scp",
  "rsync",
  "yt-dlp",
]);
const DOCUMENT_PROGRAMS = new Set([
  "pdftotext",
  "pdftohtml",
  "pdfinfo",
  "mutool",
  "qpdf",
  "pandoc",
  "textutil",
  "unzip",
  "tar",
  "7z",
  "ebook-convert",
  "markitdown",
]);
const INTERPRETERS = new Set(["python", "python3", "node", "ruby", "perl", "bun", "deno"]);
const METADATA_PROGRAMS = new Set(["ls", "stat", "du", "find", "test", "[", "wc", "file", "mkdir", "cp", "mv"]);
const GIT_OPTIONS_WITH_VALUE = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--config-env"]);
const LIBRARY_RAW_PATH = /(?:^|[^A-Za-z0-9_-])(?:raw|clippings)(?=\/|$|[^A-Za-z0-9_.-])/;

type Segment = string[];

export function readsOutsideText(command: string): boolean {
  const segments = splitSegments(command);
  if (command.includes("http://") || command.includes("https://")) return true;
  if (segments.some(isNetworkSegment)) return true;
  if (segments.some(isDocumentSegment)) return true;
  if (hasLibraryRawPath(command) && !segments.every(isMetadataOnly)) return true;
  if (segments.some(isInterpreterSegment) && hasInterpreterSource(command)) return true;
  return false;
}

function splitSegments(command: string): Segment[] {
  const segments: Segment[] = [];
  let tokens: string[] = [];
  let token = "";
  let hasToken = false;
  let quote: "'" | '"' | null = null;
  const pushToken = (): void => {
    if (!hasToken) return;
    tokens.push(token);
    token = "";
    hasToken = false;
  };
  const pushSegment = (): void => {
    pushToken();
    if (tokens.length === 0) return;
    segments.push(tokens);
    tokens = [];
  };
  for (let index = 0; index < command.length; index += 1) {
    const ch = command.charAt(index);
    if (quote !== null) {
      if (ch === quote) {
        quote = null;
        continue;
      }
      if (ch === "\\" && quote === '"' && index + 1 < command.length) {
        index += 1;
        token += command.charAt(index);
        hasToken = true;
        continue;
      }
      token += ch;
      hasToken = true;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      hasToken = true;
      continue;
    }
    if (ch === "\\" && index + 1 < command.length) {
      index += 1;
      token += command.charAt(index);
      hasToken = true;
      continue;
    }
    if (ch === "\n" || ch === ";") {
      pushSegment();
      continue;
    }
    if (ch === "|") {
      if (command.charAt(index + 1) === "|") index += 1;
      pushSegment();
      continue;
    }
    if (ch === "&" && command.charAt(index + 1) === "&") {
      index += 1;
      pushSegment();
      continue;
    }
    if (/\s/.test(ch)) {
      pushToken();
      continue;
    }
    token += ch;
    hasToken = true;
  }
  pushSegment();
  return segments;
}

function programIndex(segment: Segment): number {
  let index = 0;
  while (index < segment.length) {
    const name = basename(segment[index] ?? "");
    if (name === "env") {
      index += 1;
      while (index < segment.length && isAssignment(segment[index] ?? "")) index += 1;
      continue;
    }
    if (name === "sudo" || name === "command") {
      index += 1;
      continue;
    }
    break;
  }
  return index;
}

function isAssignment(token: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_]*=/.test(token);
}

function programName(segment: Segment): string | null {
  const token = segment[programIndex(segment)];
  return token === undefined ? null : basename(token);
}

function isNetworkSegment(segment: Segment): boolean {
  const name = programName(segment);
  if (name === null) return false;
  if (NETWORK_PROGRAMS.has(name)) return true;
  if (name !== "git") return false;
  const subcommand = gitSubcommand(segment, programIndex(segment) + 1);
  return subcommand === "clone" || subcommand === "fetch" || subcommand === "pull";
}

function gitSubcommand(segment: Segment, start: number): string | null {
  let index = start;
  while (index < segment.length) {
    const token = segment[index] ?? "";
    if (!token.startsWith("-")) return token;
    index += GIT_OPTIONS_WITH_VALUE.has(token) ? 2 : 1;
  }
  return null;
}

function isDocumentSegment(segment: Segment): boolean {
  const name = programName(segment);
  return name !== null && DOCUMENT_PROGRAMS.has(name);
}

function isInterpreterSegment(segment: Segment): boolean {
  const name = programName(segment);
  return name !== null && INTERPRETERS.has(name);
}

function hasLibraryRawPath(command: string): boolean {
  return LIBRARY_RAW_PATH.test(command);
}

function hasInterpreterSource(command: string): boolean {
  return (
    hasLibraryRawPath(command) ||
    command.includes(".pdf") ||
    command.includes(".epub") ||
    command.includes(".docx") ||
    command.includes("http")
  );
}

function isMetadataOnly(segment: Segment): boolean {
  const index = programIndex(segment);
  const token = segment[index];
  if (token === undefined) return false;
  const name = basename(token);
  if (!METADATA_PROGRAMS.has(name)) return false;
  const args = segment.slice(index + 1);
  if (name === "find") return !args.some((arg) => arg === "-exec" || arg === "-execdir");
  if (name === "wc") return wcCountsOnly(args);
  return true;
}

function wcCountsOnly(args: string[]): boolean {
  const flags = args.filter((arg) => arg.startsWith("-") && arg !== "-");
  if (flags.length === 0) return false;
  return flags.every((flag) => /^-[cl]+$/.test(flag));
}
