// SPDX-License-Identifier: Apache-2.0
const ROUND_MARK = /\n*――― round \d+ \(sees other members' answers\) ―――\n*/;

/** A member's stream split at each debate round, with its stated final answer pulled out. */
export function opinionParts(text: string): { body: string; final?: string }[] {
  return text.split(ROUND_MARK).map((seg) => {
    const at = seg.search(/(^|\n)\s*\**FINAL\**:?\**/);
    if (at < 0) return { body: seg.trim() };
    const final = seg
      .slice(at)
      .replace(/^\s*\**FINAL\**:?\**\s*/, "")
      .trim();
    return { body: seg.slice(0, at).trim(), final };
  });
}

/**
 * The server leads a final answer with one line about agreement, meant for code. This turns it into a
 * plain sentence and who thinks otherwise, and returns the written answer after it.
 */
export function verdictParts(text: string): { status?: string; disagree?: string; body: string } {
  const m = /^Debate complete \([^)]*\): ([^\n]*)/.exec(text);
  if (!m) return { body: text };
  const line = m[1] ?? "";
  const body = text.slice(m[0].length).trim();
  const failed = Number(/\((\d+) member\(s\) failed/.exec(line)?.[1] ?? 0);
  const failure = failed ? `. ${failed} ${failed === 1 ? "model" : "models"} did not answer` : "";
  const sides = (found: string | undefined) =>
    found?.replace(/;? ?by word overlap$/, "").replace(/; /g, ". ") || undefined;

  const agreed = /^(\d+)\/(\d+) members converged/.exec(line);
  if (!agreed || agreed[1] === "1") {
    const disagree = sides(/(?:^no majority position \(|; disagree: )(.*?)\) — /.exec(line)?.[1]);
    return {
      status: `The models did not agree${failure}`,
      ...(disagree ? { disagree } : {}),
      body,
    };
  }
  const [, n, of] = agreed;
  const disagree = sides(/; disagree: (.*?)\) — /.exec(line)?.[1]);
  const status = n === of ? `All ${of} models agree` : `${n} of ${of} models agree`;
  return { status: status + failure, ...(disagree ? { disagree } : {}), body };
}

/** A final answer as text to copy or save: no machine line, and no unanswered model hidden. */
export function plainVerdict(text: string): string {
  const { status, disagree, body } = verdictParts(text);
  return [body, status && `${status}.`, disagree && `Where they disagree: ${disagree}`]
    .filter(Boolean)
    .join("\n\n");
}
