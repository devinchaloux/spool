// Only low-risk files merge without a person: docs that hold no ruling,
// tests and a lockfile-only bump. Nothing that ships in the package.

import { describe, expect, it } from 'vitest'
import { checksVerdict, laneVerdict } from './merge-lane.mjs'

describe('laneVerdict', () => {
  it('lets docs, tests and a lockfile-only bump through', () => {
    expect(laneVerdict(['docs/fixtures.md', 'src/test/tempo.test.ts', 'demo/share.test.ts']).ok).toBe(true)
    expect(laneVerdict(['scripts/lib/merge-lane.test.mjs']).ok).toBe(true)
    expect(laneVerdict(['package-lock.json']).ok).toBe(true)
  })

  it('keeps the library, the demo and the build out', () => {
    for (const f of [
      'src/mei/parseNative.ts',
      'src/roll/MeiPianoRoll.tsx',
      'src/index.ts',
      'demo/main.tsx',
      'demo/public/files/x.mei',
      'vite.config.ts',
      'README.md',
      'scripts/merge-lane.mjs',
      'scripts/lib/merge-lane.mjs',
    ]) {
      expect(laneVerdict([f]).ok, f).toBe(false)
    }
  })

  it('keeps rulings, rules, workflows, dependencies and MEI files out', () => {
    for (const f of [
      'docs/decisions.md',
      'docs/interface-text.md',
      'CLAUDE.md',
      '.github/workflows/ci.yml',
      '.github/dependabot.yml',
      'package.json',
      'src/test/fixture.mei',
      'docs/sample.MEI',
    ]) {
      expect(laneVerdict([f]).ok, f).toBe(false)
    }
  })

  it('refuses an empty file list', () => {
    expect(laneVerdict([]).ok).toBe(false)
  })

  it('names each file outside the lane and why', () => {
    expect(laneVerdict(['docs/fixtures.md', 'package.json']).outside).toEqual([
      { file: 'package.json', why: 'a dependency is a decision' },
    ])
  })
})

describe('checksVerdict', () => {
  const run = (name, status = 'completed', conclusion = 'success') => ({ name, status, conclusion })

  it('waits for CI, refuses red, and ignores its own run', () => {
    expect(checksVerdict([run('Merge lane')], 'Merge lane', 'check').ready).toBe(false)
    expect(checksVerdict([run('check', 'in_progress', null)], 'Merge lane', 'check').ready).toBe(false)
    expect(checksVerdict([run('check', 'completed', 'failure')], 'Merge lane', 'check').ready).toBe(false)
    expect(checksVerdict([run('check'), run('Merge lane', 'in_progress', null)], 'Merge lane', 'check').ready).toBe(true)
  })
})
