// ── The merge lane's rules (docs/decisions.md, 2026-12-03) ──
//
// A pull request labelled `auto-ok` merges itself once CI is green, but only
// if every file it touches is low-risk: docs that hold no ruling, tests, and
// a lockfile-only dependency bump. Anything that changes the library, the
// demo or how the package builds waits for a person, whatever the label says.

export const LABEL = 'auto-ok'

// Checked first: a match keeps a PR out of the lane even when an allowed
// pattern also matches. Each line says why it needs a person's eyes.
const NEVER = [
  [/^CLAUDE\.md$/, 'session rules'],
  [/^\.claude\//, 'skills, hooks and settings'],
  [/^\.github\//, 'workflows, the lane itself among them'],
  [/(^|\/)\.env/, 'secrets'],
  [/\.mei$/i, 'MEI files are fetched, never committed'],
  [/^package\.json$/, 'a dependency is a decision'],
  [/^docs\/decisions\.md$/, 'the rulings'],
  [/^docs\/interface-text\.md$/, 'the rules for interface text'],
]

const ALLOWED = [
  /^docs\//,
  // Tests only run in CI; they never reach the package or the demo.
  /^src\/test\/[^/]+\.tsx?$/,
  /^demo\/[^/]+\.test\.ts$/,
  /^scripts\/lib\/[^/]+\.test\.mjs$/,
  // Alone, with package.json untouched (NEVER above), a lockfile change is
  // a patch or minor bump inside ranges the maintainer already chose.
  /^package-lock\.json$/,
]

/**
 * Decides whether a PR's files keep it in the lane.
 * @param {string[]} files paths the PR changes, relative to the repo root
 * @returns {{ ok: boolean, outside: { file: string, why: string }[] }}
 */
export function laneVerdict(files) {
  const outside = []
  for (const file of files) {
    const never = NEVER.find(([re]) => re.test(file))
    if (never) outside.push({ file, why: never[1] })
    else if (!ALLOWED.some((re) => re.test(file))) outside.push({ file, why: 'not on the allowlist' })
  }
  // An empty file list means the API failed us, not that the PR is safe.
  return { ok: files.length > 0 && outside.length === 0, outside }
}

/**
 * Decides whether a commit's check runs are all finished and passing.
 * The lane's own run is left out, or it would wait on itself.
 * @param {{ name: string, status: string, conclusion: string | null }[]} runs
 * @param {string} self the lane's own check name
 * @param {string} required the check that must have run (CI's job)
 * @returns {{ ready: boolean, why: string }}
 */
export function checksVerdict(runs, self, required) {
  const others = runs.filter((r) => r.name !== self)
  if (!others.some((r) => r.name === required)) return { ready: false, why: `${required} has not run on this commit` }
  const pending = others.filter((r) => r.status !== 'completed')
  if (pending.length) return { ready: false, why: `still running: ${pending.map((r) => r.name).join(', ')}` }
  const bad = others.filter((r) => !['success', 'skipped', 'neutral'].includes(r.conclusion ?? ''))
  if (bad.length) return { ready: false, why: `not green: ${bad.map((r) => `${r.name} (${r.conclusion})`).join(', ')}` }
  return { ready: true, why: 'all checks green' }
}
