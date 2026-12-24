// SPDX-License-Identifier: Apache-2.0
/**
 * First-visit coach marks: one hint per page, said once, dismissible, remembered per user and
 * per page.
 *
 * Three rules, and the storage design follows from them:
 *
 *  - **Once.** A hint that comes back is a nag. The record is written on dismissal, and a page
 *    whose hint was dismissed never shows it again.
 *  - **Per user.** Two people share a browser far more often than a codebase admits. The key is
 *    `nexus.coach.<userId>.<page>`, so signing out and in as someone else does not inherit their
 *    dismissals — and an anonymous browser gets its own bucket rather than nobody's.
 *  - **Per page, not per app.** A user who learned the knowledge page has not learned workflows.
 *
 * The hint text lives here, next to the key, so a hint cannot exist without a page to attach it
 * to — and `apps/ui/tests/coach-marks.test.ts` fails if a hint names a page that is not in the
 * navigation registry.
 */

/** Prefix for every dismissal key. Changing it re-shows every hint — a migration, of a sort. */
export const COACH_PREFIX = "nexus.coach";

export interface CoachMark {
  /** Route the hint belongs to, exactly as `app/lib/nav.ts` spells it. */
  page: string;
  title: string;
  body: string;
  /** The single next action, phrased as a verb. Shown on the dismiss button when set. */
  action?: string;
}

/**
 * The hints, one per page that needs one. Pages absent from this list have no coach mark —
 * which is most of them, and `/chat` on purpose: its empty state already explains the council
 * and offers starter questions, so a hint above it would say the same thing twice, worse.
 */
export const COACH_MARKS: CoachMark[] = [
  {
    page: "/knowledge",
    title: "Add your documents once",
    body: "Every answer can then use and cite them. Start with the file you would hand a new colleague.",
    action: "Upload a document",
  },
  {
    page: "/workflows",
    title: "A workflow repeats the same steps",
    body: "Each step can ask a model, make a choice or run code. Press Run to see what every step produced.",
    action: "Create a workflow",
  },
  {
    page: "/templates",
    title: "Start from a working example",
    body: "Read what a template does before you use it. You get your own copy to change.",
  },
  {
    page: "/knowledge-graph",
    title: "See how things in your documents connect",
    body: "Choose a knowledge base, and your default model finds the people, places and products in it and how they relate.",
    action: "Choose a knowledge base",
  },
  {
    page: "/costs",
    title: "What this page adds up",
    body: "Every call to a model, priced from the provider's published prices.",
  },
  {
    page: "/sandbox",
    title: "Code runs apart from your files",
    body: "It cannot read your files, and has no internet unless an admin allowed it. Only you see the results.",
    action: "Try it",
  },
];

/** The key a dismissal is stored under. */
export function coachKey(page: string, userId?: string | null): string {
  return `${COACH_PREFIX}.${userId ?? "anonymous"}.${page}`;
}

/** The hint for a page, or undefined when that page has none. */
export function coachMarkFor(page: string): CoachMark | undefined {
  return COACH_MARKS.find((mark) => mark.page === page);
}

/** A storage-like object: `localStorage` in the app, a stub in the test. */
export interface CoachStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Whether this user has dismissed this page's hint. A store that throws counts as dismissed. */
export function isDismissed(
  page: string,
  userId: string | null | undefined,
  store: CoachStore,
): boolean {
  try {
    return store.getItem(coachKey(page, userId)) === "1";
  } catch {
    // Private mode, a full quota, a blocked storage: never show a hint we cannot remember.
    return true;
  }
}

/** Remember the dismissal. Failure is silent, for the same reason. */
export function dismissCoachMark(
  page: string,
  userId: string | null | undefined,
  store: CoachStore,
): void {
  try {
    store.setItem(coachKey(page, userId), "1");
  } catch {
    // Nothing to do: the hint simply appears again next visit.
  }
}

/** The hint this user should see on this page, or undefined. */
export function pendingCoachMark(
  page: string,
  userId: string | null | undefined,
  store: CoachStore,
): CoachMark | undefined {
  const mark = coachMarkFor(page);
  if (!mark) return undefined;
  return isDismissed(page, userId, store) ? undefined : mark;
}
