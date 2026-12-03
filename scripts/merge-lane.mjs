// ── The merge lane (docs/decisions.md, 2026-12-03) ──
//
// Run by .github/workflows/merge-lane.yml. Finds the pull request for a commit,
// and merges it only when all three hold: it carries the `auto-ok` label, every
// file it changes is on the lane's allowlist (lib/merge-lane.mjs), and every
// other check on that commit is green. Otherwise it says why in the log and
// exits cleanly: a PR outside the lane simply waits for a person.

import { LABEL, laneVerdict, checksVerdict } from './lib/merge-lane.mjs'

const SELF = 'Merge lane'
const { GITHUB_TOKEN, GITHUB_REPOSITORY, PR, HEAD_SHA } = process.env
const api = 'https://api.github.com'

async function gh(path, init = {}) {
  const res = await fetch(`${api}/repos/${GITHUB_REPOSITORY}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${GITHUB_TOKEN}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      ...(init.body ? { 'content-type': 'application/json' } : {}),
    },
  })
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path}: ${res.status} ${await res.text()}`)
  return res.json()
}

// Page by page: the API returns at most 100 a page, and a long PR has more.
async function all(path, key) {
  const out = []
  for (let page = 1; ; page++) {
    const sep = path.includes('?') ? '&' : '?'
    const got = await gh(`${path}${sep}per_page=100&page=${page}`)
    const items = key ? got[key] : got
    out.push(...items)
    if (items.length < 100) return out
  }
}

async function main() {
  let number = PR ? Number(PR) : null
  if (!number && HEAD_SHA) {
    const prs = await gh(`/commits/${HEAD_SHA}/pulls`)
    number = prs.find((p) => p.state === 'open')?.number ?? null
  }
  if (!number) return console.log('No open pull request for this run: nothing to do.')

  const pr = await gh(`/pulls/${number}`)
  const stop = (why) => console.log(`#${number} waits for a person: ${why}.`)
  if (pr.state !== 'open') return stop('it is not open')
  if (pr.draft) return stop('it is a draft')
  if (pr.base.ref !== 'main') return stop(`it targets ${pr.base.ref}, not main`)
  if (!pr.labels.some((l) => l.name === LABEL)) return stop(`it has no ${LABEL} label`)

  const files = (await all(`/pulls/${number}/files`)).map((f) => f.filename)
  const lane = laneVerdict(files)
  if (!lane.ok) {
    for (const o of lane.outside) console.log(`  outside the lane: ${o.file} (${o.why})`)
    return stop('a file is outside the lane')
  }

  const sha = pr.head.sha
  const runs = await all(`/commits/${sha}/check-runs`, 'check_runs')
  const checks = checksVerdict(runs, SELF, 'check')
  if (!checks.ready) return stop(checks.why)

  // `sha` makes GitHub refuse the merge if a push landed after the checks ran.
  await gh(`/pulls/${number}/merge`, {
    method: 'PUT',
    body: JSON.stringify({ merge_method: 'squash', sha }),
  })
  console.log(`#${number} merged through the lane: ${files.length} file(s), ${checks.why}.`)
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
