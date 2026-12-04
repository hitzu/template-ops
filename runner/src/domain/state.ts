// Issue states are GitHub labels. Only the runner moves them, except
// ready-to-implement, which only an approver adds.
export const STATES = [
  'needs-plan',
  'awaiting-human',
  'ready-to-implement',
  'in-progress',
  'in-review',
  'awaiting-approval',
  'blocked',
] as const;

export type State = (typeof STATES)[number];

// The order the runner picks work in: finish what is started before starting new work.
// blocked and awaiting-approval belong to humans and are never picked.
export const PICK_ORDER: readonly State[] = [
  'in-progress',
  'in-review',
  'ready-to-implement',
  'awaiting-human',
  'needs-plan',
];

// Labels an approval may sit on top of: a human adds ready-to-implement
// without removing the planning label, and the runner cleans up.
const REPLACED_BY_APPROVAL: readonly State[] = ['needs-plan', 'awaiting-human', 'blocked'];

// Returns the issue state, or null when it has none or the labels are ambiguous.
export function stateOf(labels: readonly string[]): State | null {
  let present = STATES.filter((s) => labels.includes(s));
  if (present.includes('ready-to-implement')) {
    present = present.filter((s) => !REPLACED_BY_APPROVAL.includes(s));
  }
  return present.length === 1 ? (present[0] ?? null) : null;
}

// Every comment the runner writes carries this marker, so its own comments
// are never mistaken for a human answer.
export const RUNNER_MARKER = '<!-- factory:runner -->';
