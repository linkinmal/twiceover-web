/**
 * lane — the post-only review lane (ADR 1090 Decision 5, Security consult 1091 conditions).
 *
 * A pull request that touches a post, a post image or a share image is a POST pull request, and it may touch
 * only those, by exact path. Anything else in it fails. A pull request that touches none of them is not a post
 * pull request; the lane has nothing to say and passes it, to its normal review.
 *
 * One exception (ADR 1090 Amendment 4, ADR 1088 Amendment 3): a pull request that carries a live card AND a path of
 * the generator chain that made it stale (the REGEN set) is a REGEN pull request. It passes only if every file is in
 * that closed set or is a valid card, and it carries no post and no post image. A green regen check is a path check,
 * not a review: the pull request takes the normal lane's Architect and Security gates.
 *
 * A second exception (ADR 1090 Amendment 5, stock-analyst-platform#4707): a pull request that touches the book's
 * data file is a BOOK pull request. It passes only if that file is its one file, modified, a plain file under its
 * cap, JSON with only the contract's top-level keys, and holding no row that is not yet due on the real New York
 * clock (src/book/rule.mjs). Such a pull request may merge on green checks with no role review. Anything beside the file fails this
 * check, and the change is split: code and schema through the normal lane first, then the data alone.
 *
 * This module only decides. It reads nothing and runs nothing from the pull request: `ci/blog-lane.mjs`
 * hands it the file list, the tree at the head commit (for file mode and size) and two readers, all from
 * the GitHub API, and the workflow that calls it is defined on `main` (`.github/workflows/lane.yml`).
 *
 * Beyond path, mode, type and size, one rule protects a published address: a post that is already live (its
 * base `publishAt` has passed) cannot be removed, renamed, or given a different `publishAt`. A pull request
 * builds with the clock far ahead and cannot see that on its own (PR 5b's stable-address check catches it
 * only after merge).
 */
import { readStrictFrontMatter } from "./frontmatter-grammar.mjs";
import { isValidSlug, parsePublishTime } from "./publish.mjs";
import { isIsoDay } from "../book/trading-days.mjs";
import { dueDate, isDue, newYorkMoment, switchProblems } from "../book/rule.mjs";

export const POST_DIR = "src/content/blog/";
/** The one post-image directory. Flat; `schema.mjs` allows `/blog-images/<name>` only. */
export const IMAGE_DIR = "public/blog-images/";
/** The one share-image directory: `public/blog-share/<slug>.png`, the card the post's page names (PR 5d). */
export const SHARE_DIR = "public/blog-share/";
export const LANE_PREFIXES = Object.freeze([POST_DIR, IMAGE_DIR, SHARE_DIR]);

export const LIMITS = Object.freeze({ postBytes: 200_000, imageBytes: 2_000_000, shareBytes: 1_000_000, imagesTotalBytes: 8_000_000, maxFiles: 400 });

const POST = /^src\/content\/blog\/([a-z0-9-]{1,64})\.md$/;
const IMAGE = /^public\/blog-images\/[a-z0-9][a-z0-9._-]*\.(png|jpe?g|webp|avif)$/;
const SHARE = /^public\/blog-share\/([a-z0-9-]{1,64})\.png$/;

/** @returns {"post" | "image" | "share" | null} what an exact path is, or null when it is not an allowed path */
export function kindOf(path) {
  let m = POST.exec(path);
  if (m) return isValidSlug(m[1]) ? "post" : null;
  if (IMAGE.test(path)) return "image";
  m = SHARE.exec(path);
  if (m) return isValidSlug(m[1]) ? "share" : null;
  return null;
}

/**
 * The regen set (ADR 1090 Amendment 4). These constants ARE the set: the predicate below reads nothing else, and the
 * pinning test compares each one to its literal, so adding a path, an extension or a level breaks it and needs an amendment.
 */
export const REGEN_EXACT = Object.freeze(["tokens/blog-themes.tokens.json", "src/styles/blog.css", "ci/blog-style.test.mjs"]);
export const GENERATOR_DIR = "scripts/blog-share/";
/** The extensions that exist in the generator's folder at the base commit. */
export const GENERATOR_EXTENSIONS = Object.freeze(["mjs", "png"]);
/** Directories allowed between the generator's folder and the file ("depth at most 3" read as three levels in all). */
export const GENERATOR_MAX_DIRS = 2;
export const FIXTURE_DIR = "test-fixtures/blog-share/";
/** The set as the amendment names it, derived from the constants above. */
export const REGEN_GROUPS = Object.freeze([`${GENERATOR_DIR}**`, ...REGEN_EXACT, `${FIXTURE_DIR}<name>.png`]);
const SEG = "[A-Za-z0-9][A-Za-z0-9._-]*";
const escapeRe = (t) => t.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
const GENERATOR = new RegExp(`^${escapeRe(GENERATOR_DIR)}(${SEG}/){0,${GENERATOR_MAX_DIRS}}${SEG}\\.(${GENERATOR_EXTENSIONS.join("|")})$`);
const FIXTURE_CARD = new RegExp(`^${escapeRe(FIXTURE_DIR)}${SEG}\\.png$`);

/** @returns {"regen" | null} whether an exact path is in the regen set. Never `.github/`, `ci/blog-lane*`, `src/blog/lane*`, `package*.json` or a deploy path. */
export function regenKind(path) {
  if (path.includes("..")) return null;
  return REGEN_EXACT.includes(path) || GENERATOR.test(path) || FIXTURE_CARD.test(path) ? "regen" : null;
}

export const REGEN_LIMITS = Object.freeze({ textBytes: 200_000, pngBytes: 1_000_000 });

/** The book's data file (ADR 1090 Amendment 5): the only path a book pull request may touch. */
export const BOOK_DATA = "src/data/book.json";
export const BOOK_LIMITS = Object.freeze({ bytes: 500_000 });
/** The file's top-level keys (src/book/record.mjs BookSchema; the build checks every field). */
export const BOOK_KEYS = Object.freeze(["asOf", "opened", "rows", "sameDayFrom", "sameDayUntil", "score", "waiting"]);
/** The keys that are not always there: the switch's two from its day, and the score once it has a point. */
export const BOOK_SWITCH_KEYS = Object.freeze(["sameDayFrom", "sameDayUntil", "score"]);

/** Whether a path is in a lane directory at all (allowed or not). */
export const inLaneDir = (path) => LANE_PREFIXES.some((p) => path.startsWith(p));

const startsWith = (b, bytes, at = 0) => bytes.every((x, i) => b[at + i] === x);
const ascii = (b, at, s) => [...s].every((c, i) => b[at + i] === c.charCodeAt(0));

/** @param {Uint8Array} b @returns {"png" | "jpeg" | "webp" | "avif" | null} the type the leading bytes say */
export function magicKind(b) {
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(b, [0xff, 0xd8, 0xff])) return "jpeg";
  if (ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP")) return "webp";
  if (ascii(b, 4, "ftyp") && (ascii(b, 8, "avif") || ascii(b, 8, "avis"))) return "avif";
  return null;
}

const extType = (path) => {
  const e = path.slice(path.lastIndexOf(".") + 1);
  return e === "jpg" ? "jpeg" : e;
};

/** A path made safe to print: JSON-quoted (no control character, no line that begins with `::`), and cut short. */
export const show = (p) => JSON.stringify(String(p)).slice(0, 200);

/**
 * @param {object} a
 * @param {{filename: string, previous_filename?: string, status: string}[]} a.files the pull request's files, from the API
 * @param {Map<string, {type: string, mode: string, size: number, sha: string}>} a.tree entries of the head commit's tree, by path
 * @param {(path: string, sha: string) => Promise<Uint8Array>} a.readHead the bytes of a file at the head commit
 * @param {(path: string) => Promise<string | null>} a.readBase a post's text at the base commit, or null if it was not there
 * @param {number} a.now the real clock, in epoch milliseconds
 * @returns {Promise<{post: boolean, kind: "none" | "post" | "regen" | "book", problems: string[], lines: string[]}>}
 */
export async function evaluateLane({ files, tree, readHead, readBase, now }) {
  const names = (f) => [f.filename, f.previous_filename].filter((x) => typeof x === "string");
  if (files.some((f) => names(f).includes(BOOK_DATA))) return evaluateBook({ files, tree, readHead, now });
  const post = files.some((f) => names(f).some(inLaneDir));
  if (!post) return { post: false, kind: "none", problems: [], lines: [`not a post pull request: ${files.length} file(s), none in a post directory`] };
  if (files.some((f) => names(f).some((n) => regenKind(n)))) return evaluateRegen({ files, tree, readHead });

  const problems = [];
  const lines = [];
  if (files.length > LIMITS.maxFiles) problems.push(`${files.length} files; a post pull request carries at most ${LIMITS.maxFiles}`);

  let imageBytes = 0;
  for (const f of files) {
    const path = f.filename;
    for (const n of names(f)) if (kindOf(n) === null) problems.push(`${show(n)} is not an allowed path (a post pull request touches only src/content/blog/<slug>.md, public/blog-images/<name>.<png|jpg|jpeg|webp|avif> and public/blog-share/<slug>.png)`);
    if (kindOf(path) === null) continue;
    if (!["added", "modified", "removed", "renamed", "copied", "changed"].includes(f.status)) {
      problems.push(`${show(path)} has the status ${show(f.status)}, which the lane does not know`);
      continue;
    }

    const kind = kindOf(path);
    const prev = typeof f.previous_filename === "string" ? f.previous_filename : null;

    // A live post's address is never removed, renamed away, or re-dated.
    for (const old of [f.status === "removed" ? path : null, f.status === "renamed" ? prev : null]) {
      if (old && kindOf(old) === "post") {
        const base = await readBase(old);
        if (base === null) problems.push(`${show(old)}: its text at the base could not be read, so it cannot be shown not to be live`);
        else if (isLive(base, now)) problems.push(`${show(old)} is a live post; a published address is never removed or renamed`);
      }
    }
    if (f.status === "removed") continue;

    const entry = tree.get(path);
    if (!entry) {
      problems.push(`${show(path)} is not in the head commit's tree`);
      continue;
    }
    if (entry.type !== "blob" || entry.mode !== "100644") problems.push(`${show(path)} is not a plain file (mode ${show(entry.mode)}, type ${show(entry.type)}); no symlink, no executable`);
    const cap = kind === "post" ? LIMITS.postBytes : kind === "share" ? LIMITS.shareBytes : LIMITS.imageBytes;
    if (!(entry.size <= cap)) {
      problems.push(`${show(path)} is ${entry.size} bytes; the cap is ${cap}`);
      continue;
    }
    if (entry.type !== "blob" || entry.mode !== "100644") continue;

    const bytes = await readHead(path, entry.sha);
    if (!(bytes.length <= cap)) {
      problems.push(`${show(path)} reads as ${bytes.length} bytes; the cap is ${cap}`);
      continue;
    }
    if (kind !== "post") imageBytes += bytes.length;
    if (kind === "post") {
      // The lane reads a post only through the strict grammar (frontmatter-grammar.mjs), never as YAML: on text the
      // grammar accepts, its reading and the build's cannot differ. Anything else fails closed.
      const fm = readStrictFrontMatter(Buffer.from(bytes).toString("utf8"));
      if (!fm.ok) {
        problems.push(`${show(path)}: its front matter is outside the strict form the lane reads (line ${fm.line}: ${fm.reason})`);
        continue;
      }
      const headAt = parsePublishTime(fm.publishAt);
      if (headAt === null) {
        problems.push(`${show(path)}: no readable publishAt in its front matter`);
        continue;
      }
      if (f.status === "modified" || f.status === "changed") {
        const base = await readBase(path);
        if (base === null) problems.push(`${show(path)}: its text at the base could not be read`);
        else {
          const baseAt = publishTime(base);
          if (baseAt === null) problems.push(`${show(path)}: its text at the base is outside the strict form or has no readable publishAt, so it cannot be shown not to be live`);
          else if (baseAt <= now && baseAt !== headAt) problems.push(`${show(path)} is a live post; its publishAt cannot change`);
        }
      }
    } else {
      const got = magicKind(bytes);
      const want = kind === "share" ? "png" : extType(path);
      if (got !== want) problems.push(`${show(path)}: its first bytes say ${got ?? "no image type the lane allows"}, its name says ${want}`);
    }
    lines.push(`${kind} ${show(path)} (${f.status})`);
  }
  if (imageBytes > LIMITS.imagesTotalBytes) problems.push(`images total ${imageBytes} bytes; the cap is ${LIMITS.imagesTotalBytes}`);
  return { post: true, kind: "post", problems, lines };
}

/** A post is live when its publishAt has passed. A time that cannot be read counts as live: fail closed. */
function isLive(text, now) {
  const at = publishTime(text);
  return at === null || at <= now;
}

/** A post's publishAt as an instant, read through the strict grammar; null when the text is outside it or has none. */
function publishTime(text) {
  const fm = readStrictFrontMatter(text);
  return fm.ok ? parsePublishTime(fm.publishAt) : null;
}

/**
 * A regen pull request (ADR 1090 Amendment 4). Every name, `previous_filename` included, is a regen-set path or a
 * share card, by exact path. No post and no post image. Cards are checked as a post pull request checks them; a
 * regen-set file is a plain blob under its cap, and every `.png` has PNG magic bytes.
 */
async function evaluateRegen({ files, tree, readHead }) {
  const names = (f) => [f.filename, f.previous_filename].filter((x) => typeof x === "string");
  const all = files.flatMap(names);
  const problems = [];
  const lines = [];
  if (files.length > LIMITS.maxFiles) problems.push(`${files.length} files; a pull request carries at most ${LIMITS.maxFiles}`);

  const content = all.filter((n) => ["post", "image"].includes(kindOf(n)));
  if (content.length) {
    for (const n of all.filter((x) => regenKind(x))) problems.push(`${show(n)} is not allowed beside a post or post image (${show(content[0])}); a regen pull request carries neither`);
    for (const n of content) problems.push(`${show(n)} is a post or post image, and a regen pull request carries neither`);
  }
  for (const n of all) if (kindOf(n) === null && regenKind(n) === null) problems.push(`${show(n)} is not an allowed path (a regen pull request touches only a share card and the generator chain: ${REGEN_GROUPS.join(", ")})`);

  for (const f of files) {
    const path = f.filename;
    if (!names(f).every((n) => kindOf(n) === "share" || regenKind(n))) continue;
    if (!["added", "modified", "removed", "renamed", "copied", "changed"].includes(f.status)) {
      problems.push(`${show(path)} has the status ${show(f.status)}, which the lane does not know`);
      continue;
    }
    if (f.status === "removed") continue;
    const isCard = kindOf(path) === "share";
    const entry = tree.get(path);
    if (!entry) {
      problems.push(`${show(path)} is not in the head commit's tree`);
      continue;
    }
    if (entry.type !== "blob" || entry.mode !== "100644") {
      problems.push(`${show(path)} is not a plain file (mode ${show(entry.mode)}, type ${show(entry.type)}); no symlink, no executable`);
      continue;
    }
    const png = path.endsWith(".png");
    const cap = isCard ? LIMITS.shareBytes : png ? REGEN_LIMITS.pngBytes : REGEN_LIMITS.textBytes;
    if (!(entry.size <= cap)) {
      problems.push(`${show(path)} is ${entry.size} bytes; the cap is ${cap}`);
      continue;
    }
    const bytes = await readHead(path, entry.sha);
    if (!(bytes.length <= cap)) {
      problems.push(`${show(path)} reads as ${bytes.length} bytes; the cap is ${cap}`);
      continue;
    }
    if (png && magicKind(bytes) !== "png") problems.push(`${show(path)}: its first bytes say ${magicKind(bytes) ?? "no image type the lane allows"}, its name says png`);
    lines.push(`${isCard ? "share" : "regen"} ${show(path)} (${f.status})`);
  }
  return { post: true, kind: "regen", problems, lines };
}

/**
 * A book pull request (ADR 1090 Amendment 5). Exactly one file, the book's data file, modified in place. The lane
 * cannot run the build's schema (it installs nothing), so it checks what it can from main: the file is a plain blob
 * under its cap, it is JSON with only the contract's top-level keys, and no row is ahead of its public time on the
 * real New York clock, under the switch the file itself declares. The build checks every field.
 */
async function evaluateBook({ files, tree, readHead, now }) {
  const names = (f) => [f.filename, f.previous_filename].filter((x) => typeof x === "string");
  const problems = [];
  const lines = [];
  for (const n of files.flatMap(names)) if (n !== BOOK_DATA) problems.push(`${show(n)} is not allowed beside ${show(BOOK_DATA)}; a book pull request touches that one file only`);
  const f = files.find((x) => x.filename === BOOK_DATA);
  if (!f) problems.push(`${show(BOOK_DATA)} is renamed or removed; a book pull request only modifies it`);
  else if (f.status !== "modified" || f.previous_filename !== undefined) problems.push(`${show(BOOK_DATA)} has the status ${show(f.status)}; a book pull request only modifies it`);
  else {
    const entry = tree.get(BOOK_DATA);
    if (!entry) problems.push(`${show(BOOK_DATA)} is not in the head commit's tree`);
    else if (entry.type !== "blob" || entry.mode !== "100644") problems.push(`${show(BOOK_DATA)} is not a plain file (mode ${show(entry.mode)}, type ${show(entry.type)})`);
    else if (!(entry.size <= BOOK_LIMITS.bytes)) problems.push(`${show(BOOK_DATA)} is ${entry.size} bytes; the cap is ${BOOK_LIMITS.bytes}`);
    else {
      const bytes = await readHead(BOOK_DATA, entry.sha);
      problems.push(...bookDataProblems(bytes, now));
      if (problems.length === 0) lines.push(`book ${show(BOOK_DATA)} (modified)`);
    }
  }
  return { post: true, kind: "book", problems, lines };
}

/** What is wrong with the book's data file's bytes on the real clock `now` (epoch ms); empty when it passes. */
export function bookDataProblems(bytes, now) {
  if (!(bytes.length <= BOOK_LIMITS.bytes)) return [`${show(BOOK_DATA)} reads as ${bytes.length} bytes; the cap is ${BOOK_LIMITS.bytes}`];
  let data;
  try {
    data = JSON.parse(Buffer.from(bytes).toString("utf8"));
  } catch {
    return [`${show(BOOK_DATA)} is not JSON`];
  }
  if (data === null || typeof data !== "object" || Array.isArray(data)) return [`${show(BOOK_DATA)} is not a JSON object`];
  const keys = Object.keys(data).sort();
  const required = BOOK_KEYS.filter((k) => !BOOK_SWITCH_KEYS.includes(k));
  if (keys.some((k) => !BOOK_KEYS.includes(k)) || required.some((k) => !keys.includes(k))) {
    return [`${show(BOOK_DATA)} has the keys ${show(keys.join(","))}; the contract's are ${required.join(",")}, and as they apply ${BOOK_SWITCH_KEYS.join(",")}`];
  }
  if (!Array.isArray(data.rows) || !Array.isArray(data.waiting)) return [`${show(BOOK_DATA)}: rows and waiting must be lists`];
  const at = newYorkMoment(now);
  const today = at.day;
  const problems = [];
  if (!isIsoDay(data.asOf) || data.asOf > today) problems.push(`${show(BOOK_DATA)}: asOf ${show(data.asOf)} is not a day on or before today (${today})`);
  const bad = switchProblems(data);
  if (bad.length) return [...problems, ...bad.map((b) => `${show(BOOK_DATA)}: ${show(b)}`)];
  // The switch is written from its own day: one dated ahead would be a promise, not a rule in force.
  if (data.sameDayFrom != null && data.sameDayFrom > today) problems.push(`${show(BOOK_DATA)}: sameDayFrom ${show(data.sameDayFrom)} is after today (${today})`);
  for (const [i, row] of data.rows.entries()) {
    const date = row && typeof row === "object" ? row.date : undefined;
    if (!isIsoDay(date)) {
      problems.push(`${show(BOOK_DATA)}: rows[${i}] has no readable fill date`);
      continue;
    }
    try {
      if (!isDue(date, at, data)) {
        const due = dueDate(date, data);
        problems.push(`${show(BOOK_DATA)}: rows[${i}] filled ${date} is public only from ${due}${due === date ? ", 16:00 New York" : ""}; today is ${today}`);
      }
    } catch (e) {
      problems.push(`${show(BOOK_DATA)}: rows[${i}] ${show(e.message)}`);
    }
  }
  return problems;
}
