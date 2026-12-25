import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import yaml from 'js-yaml'
import {
  buildBenchmarkShellCommand,
  buildCheckoutCommand,
  buildEnvDiffSections,
  detectRegression,
  executeBenchmarks,
  findResultFileByPrefix,
  maybeBuildEnvDiffSection,
  parseBoolInput,
  readAsvCompareJson,
  readAsvCompareLatex,
  readComparisonTextFile,
  resolveInputs,
  resultFilesForCommit,
  run,
  selectResultFile,
  writeCommentBodyFile,
} from '../src/run'
import { parseCompareMany, parseComparison } from '../src/parse'

// Mock @actions/core
vi.mock('@actions/core', () => ({
  getInput: vi.fn(),
  setOutput: vi.fn(),
  setFailed: vi.fn(),
  info: vi.fn(),
  notice: vi.fn(),
  warning: vi.fn(),
  summary: { addRaw: vi.fn().mockReturnThis(), write: vi.fn() },
}))

// Mock @actions/github
vi.mock('@actions/github', () => ({
  context: { repo: { owner: 'test-owner', repo: 'test-repo' } },
  getOctokit: vi.fn(),
}))

// Mock @actions/exec
vi.mock('@actions/exec', () => ({
  exec: vi.fn(),
  getExecOutput: vi.fn(),
}))

// Mock @actions/glob
vi.mock('@actions/glob', () => ({
  create: vi.fn(),
}))

const fixture = readFileSync(
  join(__dirname, 'fixtures', 'comparison.txt'),
  'utf-8',
)

// Helper: set up getInput mock with defaults for all known keys.
// Cast instead of vi.mocked so bun test (no vi.mocked) and vitest both work.
async function mockInputs(overrides: Record<string, string>): Promise<void> {
  const core = await import('@actions/core')
  const getInput = core.getInput as ReturnType<typeof vi.fn>
  getInput.mockImplementation((name: string) => {
    if (name in overrides) {
      return overrides[name]
    }
    // Defaults for all known inputs
    const defaults: Record<string, string> = {
      'github-token': 'ghp_test',
      'results-path': '',
      'base-sha': '',
      'pr-sha': '',
      'base-file': '',
      'pr-file': '',
      'metadata-file': '',
      'comparison-text-file': '',
      'comparison-mode': 'compare',
      'baseline-sha': '',
      'contender-shas': '',
      'baseline-file': '',
      'contender-files': '',
      'baseline': '',
      'contenders': '',
      'benchmark-command': '',
      'init-command': '',
      'preserve-paths': '',
      'baseline-label': '',
      'contender-labels': '',
      'asv-spyglass-args': '',
      'regression-threshold': '10',
      'auto-draft-on-regression': 'false',
      'comment-marker': '<!-- asv-benchmark-result -->',
      'label-before': 'main',
      'label-after': 'pr',
      'asv-spyglass-ref': 'enh-multiple-comparisons',
      'runner-info': 'ubuntu-latest',
      'dashboard-url': '',
      'env-diff': 'true',
      'post-comment': 'true',
      'upload-comment-artifact': 'false',
      'comment-artifact-name': 'asv-perch-comment',
      'comment-artifact-path': 'asv-perch-comment.md',
    }
    return defaults[name] || ''
  })
}

describe('parseBoolInput', () => {
  it('defaults when empty', () => {
    expect(parseBoolInput('', true)).toBe(true)
    expect(parseBoolInput('', false)).toBe(false)
    expect(parseBoolInput('  ', true)).toBe(true)
  })

  it('accepts true/false forms', () => {
    expect(parseBoolInput('true', false)).toBe(true)
    expect(parseBoolInput('TRUE', false)).toBe(true)
    expect(parseBoolInput('1', false)).toBe(true)
    expect(parseBoolInput('yes', false)).toBe(true)
    expect(parseBoolInput('false', true)).toBe(false)
    expect(parseBoolInput('0', true)).toBe(false)
    expect(parseBoolInput('no', true)).toBe(false)
  })
})

describe('resolveInputs', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('reads explicit SHA inputs', async () => {
    await mockInputs({
      'results-path': '/tmp/results',
      'base-sha': 'abc123def456',
      'pr-sha': 'def456abc123',
    })

    const result = resolveInputs()
    expect(result.baseSha).toBe('abc123def456')
    expect(result.prSha).toBe('def456abc123')
    expect(result.token).toBe('ghp_test')
  })

  it('reads SHAs from metadata file', async () => {
    const fs = await import('node:fs')
    const tmpDir = join(__dirname, 'fixtures')
    const metaPath = join(tmpDir, 'test_metadata.txt')
    fs.writeFileSync(metaPath, 'main_sha=aabbccdd11223344\npr_sha=55667788aabbccdd\n')

    await mockInputs({
      'results-path': '/tmp/results',
      'metadata-file': metaPath,
    })

    const result = resolveInputs()
    expect(result.baseSha).toBe('aabbccdd11223344')
    expect(result.prSha).toBe('55667788aabbccdd')

    fs.unlinkSync(metaPath)
  })

  it('reads base_sha= key from metadata file', async () => {
    const fs = await import('node:fs')
    const tmpDir = join(__dirname, 'fixtures')
    const metaPath = join(tmpDir, 'test_metadata2.txt')
    fs.writeFileSync(metaPath, 'base_sha=aabbccdd11223344\npr_sha=55667788aabbccdd\n')

    await mockInputs({
      'results-path': '/tmp/results',
      'metadata-file': metaPath,
    })

    const result = resolveInputs()
    expect(result.baseSha).toBe('aabbccdd11223344')

    fs.unlinkSync(metaPath)
  })

  it('throws when SHAs are missing', async () => {
    await mockInputs({
      'results-path': '/tmp/results',
    })

    expect(() => resolveInputs()).toThrow('base-sha/pr-sha (or base-file/pr-file, or baseline/contenders YAML) are required unless comparison-text-file is provided')
  })

  it('explicit SHAs override metadata file', async () => {
    const fs = await import('node:fs')
    const tmpDir = join(__dirname, 'fixtures')
    const metaPath = join(tmpDir, 'test_metadata3.txt')
    fs.writeFileSync(metaPath, 'main_sha=frommetadata1234\npr_sha=frommetadata5678\n')

    await mockInputs({
      'results-path': '/tmp/results',
      'base-sha': 'explicit_base_sha',
      'pr-sha': 'explicit_pr_sha',
      'metadata-file': metaPath,
    })

    const result = resolveInputs()
    expect(result.baseSha).toBe('explicit_base_sha')
    expect(result.prSha).toBe('explicit_pr_sha')

    fs.unlinkSync(metaPath)
  })
})

describe('detectRegression', () => {
  it('detects critical regression above threshold', () => {
    const parsed = parseComparison(fixture)
    expect(detectRegression(parsed, 10)).toBe(true)
  })

  it('no critical regression below threshold', () => {
    const parsed = parseComparison(fixture)
    expect(detectRegression(parsed, 20)).toBe(false)
  })

  it('exact threshold match is regression', () => {
    const parsed = parseComparison(fixture)
    expect(detectRegression(parsed, 15)).toBe(true)
  })

  it('no regression in improvements-only input', () => {
    const input = `| Change | Before | After | Ratio | Benchmark (Parameter) |
|--------|--------|-------|-------|-----------------------|
| -      | 100ns  | 50ns  |  0.50 | benchmarks.Fast.test   |`
    const parsed = parseComparison(input)
    expect(detectRegression(parsed, 10)).toBe(false)
  })

  it('no regression in empty input', () => {
    const parsed = parseComparison('')
    expect(detectRegression(parsed, 10)).toBe(false)
  })
})

describe('resolveInputs with comparison-text-file', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('does not require SHAs when comparison-text-file is provided', async () => {
    await mockInputs({
      'comparison-text-file': '/tmp/comparison.txt',
    })

    const result = resolveInputs()
    expect(result.comparisonTextFile).toBe('/tmp/comparison.txt')
    expect(result.baseSha).toBe('')
    expect(result.prSha).toBe('')
  })

  it('parses contender-shas and contender-labels', async () => {
    await mockInputs({
      'results-path': '/tmp/results',
      'comparison-text-file': '/tmp/comparison.txt',
      'comparison-mode': 'compare-many',
      'baseline-sha': 'aabb1234',
      'contender-shas': 'ccdd5678, eeff9012',
      'baseline-label': 'py311',
      'contender-labels': 'opt-build, debug-build',
      'asv-spyglass-args': '--split --only-changed',
    })

    const result = resolveInputs()
    expect(result.comparisonMode).toBe('compare-many')
    expect(result.baselineSha).toBe('aabb1234')
    expect(result.contenderShas).toEqual(['ccdd5678', 'eeff9012'])
    expect(result.baselineLabel).toBe('py311')
    expect(result.contenderLabels).toEqual(['opt-build', 'debug-build'])
    expect(result.asvSpyglassArgs).toEqual(['--split', '--only-changed'])
  })

  it('throws for compare-many without baseline-sha/file and no comparison-text-file', async () => {
    await mockInputs({
      'results-path': '/tmp/results',
      'comparison-mode': 'compare-many',
    })

    expect(() => resolveInputs()).toThrow('are required for compare-many mode')
  })

  it('accepts direct file paths for compare-many without SHAs', async () => {
    await mockInputs({
      'results-path': '/tmp/results',
      'comparison-mode': 'compare-many',
      'baseline-file': '/tmp/results/py311/result.json',
      'contender-files': '/tmp/results/py312/result.json, /tmp/results/gpu/result.json',
      'baseline-label': 'py311',
      'contender-labels': 'py312, gpu',
    })

    const result = resolveInputs()
    expect(result.baselineFile).toBe('/tmp/results/py311/result.json')
    expect(result.contenderFiles).toEqual(['/tmp/results/py312/result.json', '/tmp/results/gpu/result.json'])
    expect(result.baselineSha).toBe('')
    expect(result.contenderShas).toEqual([])
  })

  it('accepts direct file paths for compare without SHAs', async () => {
    await mockInputs({
      'results-path': '/tmp/results',
      'base-file': '/tmp/results/base.json',
      'pr-file': '/tmp/results/pr.json',
    })

    const result = resolveInputs()
    expect(result.baseFile).toBe('/tmp/results/base.json')
    expect(result.prFile).toBe('/tmp/results/pr.json')
    expect(result.baseSha).toBe('')
    expect(result.prSha).toBe('')
  })
})

describe('yaml baseline/contenders parsing', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('parses baseline YAML config', async () => {
    const baselineYaml = 'label: main\nsha: abc12345\nrun-prefix: pixi run -e bench'
    await mockInputs({
      'comparison-text-file': '/tmp/comparison.txt',
      'comparison-mode': 'compare-many',
      'baseline': baselineYaml,
      'contenders': '- label: pr\n  sha: def67890',
    })

    const result = resolveInputs()
    expect(result.baselineConfig).not.toBeNull()
    expect(result.baselineConfig!.label).toBe('main')
    expect(result.baselineConfig!.sha).toBe('abc12345')
    expect(result.baselineConfig!.runPrefix).toBe('pixi run -e bench')
    expect(result.baselineSha).toBe('abc12345')
    expect(result.baselineLabel).toBe('main')
  })

  it('parses contenders YAML list', async () => {
    const contendersYaml = [
      '- label: pr',
      '  sha: def67890',
      '  run-prefix: pixi run -e bench',
      '- label: pr-debug',
      '  sha: def67890',
      '  run-prefix: pixi run -e bench-debug',
      '  env: bench-debug',
      '  description: Debug build with sanitizers',
    ].join('\n')
    await mockInputs({
      'comparison-text-file': '/tmp/comparison.txt',
      'comparison-mode': 'compare-many',
      'baseline-sha': 'abc12345',
      'contenders': contendersYaml,
    })

    const result = resolveInputs()
    expect(result.contenderConfigs).toHaveLength(2)
    expect(result.contenderConfigs[0].label).toBe('pr')
    expect(result.contenderConfigs[0].runPrefix).toBe('pixi run -e bench')
    expect(result.contenderConfigs[1].label).toBe('pr-debug')
    expect(result.contenderConfigs[1].env).toBe('bench-debug')
    expect(result.contenderConfigs[1].description).toBe('Debug build with sanitizers')
    expect(result.contenderLabels).toEqual(['pr', 'pr-debug'])
  })

  it('contenders YAML extracts SHAs into contenderShas', async () => {
    await mockInputs({
      'comparison-text-file': '/tmp/comparison.txt',
      'comparison-mode': 'compare-many',
      'baseline-sha': 'abc12345',
      'contenders': '- label: pr\n  sha: def67890\n- label: pr2\n  sha: ghi11111',
    })

    const result = resolveInputs()
    expect(result.contenderShas).toEqual(['def67890', 'ghi11111'])
  })

  it('structured baseline/contenders satisfy compare-many requirements', async () => {
    await mockInputs({
      'results-path': '/tmp/results',
      'comparison-mode': 'compare-many',
      'baseline': 'label: main\nsha: abc12345\nrun-prefix: pixi run -e bench',
      'contenders': '- label: pr\n  sha: def67890\n  run-prefix: source ./bench.sh',
    })

    // Should not throw -- structured config satisfies requirements
    const result = resolveInputs()
    expect(result.baselineConfig).not.toBeNull()
    expect(result.contenderConfigs).toHaveLength(1)
  })

  it('structured baseline/contenders satisfy compare requirements and map SHAs', async () => {
    await mockInputs({
      'results-path': '/tmp/results',
      'baseline': 'label: main\nsha: abc12345\nsetup: meson setup bbdir\nrun-prefix: pixi run',
      'contenders': '- label: pr\n  sha: def67890\n  setup: meson setup bbdir\n  run-prefix: pixi run',
    })

    // Should not throw -- structured config maps to baseSha/prSha
    const result = resolveInputs()
    expect(result.baseSha).toBe('abc12345')
    expect(result.prSha).toBe('def67890')
    expect(result.labelBefore).toBe('main')
    expect(result.labelAfter).toBe('pr')
  })

  it('benchmark-command is passed through', async () => {
    await mockInputs({
      'base-sha': 'abc12345',
      'pr-sha': 'def67890',
      'benchmark-command': 'asv run --quick {sha}^!',
    })

    const result = resolveInputs()
    expect(result.benchmarkCommand).toBe('asv run --quick {sha}^!')
  })
})

describe('buildBenchmarkShellCommand', () => {
  it('substitutes {sha} in benchmark command', () => {
    const cmd = buildBenchmarkShellCommand(undefined, undefined, 'abc123', 'asv run --record-samples {sha}^!')
    expect(cmd).toBe('asv run --record-samples abc123^!')
  })

  it('prepends run-prefix when provided', () => {
    const cmd = buildBenchmarkShellCommand(undefined, 'pixi run -e bench', 'abc123', 'asv run --record-samples {sha}^!')
    expect(cmd).toBe('pixi run -e bench asv run --record-samples abc123^!')
  })

  it('prepends setup with && when provided', () => {
    const cmd = buildBenchmarkShellCommand('source ./env.sh', undefined, 'abc123', 'asv run --record-samples {sha}^!')
    expect(cmd).toBe('source ./env.sh && asv run --record-samples abc123^!')
  })

  it('combines setup and run-prefix', () => {
    const cmd = buildBenchmarkShellCommand('export FOO=1', 'pixi run -e bench', 'abc123', 'asv run --record-samples {sha}^!')
    expect(cmd).toBe('export FOO=1 && pixi run -e bench asv run --record-samples abc123^!')
  })

  it('handles multiple {sha} placeholders', () => {
    const cmd = buildBenchmarkShellCommand(undefined, undefined, 'abc123', 'echo {sha} && asv run {sha}^!')
    expect(cmd).toBe('echo abc123 && asv run abc123^!')
  })

  it('works with no setup/prefix and custom command', () => {
    const cmd = buildBenchmarkShellCommand(undefined, undefined, 'def456', 'pixi run bench {sha}')
    expect(cmd).toBe('pixi run bench def456')
  })

  it('replaces {sha} in setup field', () => {
    const cmd = buildBenchmarkShellCommand(
      'git checkout -f {sha} && meson install',
      'pixi run',
      'abc123',
      'asv run --record-samples {sha}^!',
    )
    expect(cmd).toBe('git checkout -f abc123 && meson install && pixi run asv run --record-samples abc123^!')
  })

  it('replaces {sha} in run-prefix field', () => {
    const cmd = buildBenchmarkShellCommand(
      undefined,
      'nix develop .#{sha} -c',
      'abc123',
      'asv run {sha}^!',
    )
    expect(cmd).toBe('nix develop .#abc123 -c asv run abc123^!')
  })
})

describe('readComparisonTextFile', () => {
  it('reads an existing file', () => {
    const fixturePath = join(__dirname, 'fixtures', 'comparison.txt')
    const result = readComparisonTextFile(fixturePath)
    expect(result).toContain('TimeSuite')
  })

  it('throws for non-existent file', () => {
    expect(() => readComparisonTextFile('/tmp/nonexistent_file_12345.txt'))
      .toThrow('Comparison text file not found')
  })
})

describe('buildCheckoutCommand', () => {
  it('builds simple checkout without preserve-paths', () => {
    const cmd = buildCheckoutCommand('abc123', [])
    expect(cmd).toBe('git checkout -f abc123 && git clean -fd')
  })

  it('stashes and restores preserve-paths', () => {
    const cmd = buildCheckoutCommand('abc123', ['benchmarks/', 'asv.conf.json'])
    expect(cmd).toContain('mkdir -p /tmp/_asv_preserve')
    expect(cmd).toContain('cp -r benchmarks/ /tmp/_asv_preserve/')
    expect(cmd).toContain('cp -r asv.conf.json /tmp/_asv_preserve/')
    expect(cmd).toContain('git checkout -f abc123 && git clean -fd')
    expect(cmd).toContain('rm -rf benchmarks/ && cp -r /tmp/_asv_preserve/benchmarks benchmarks/')
    expect(cmd).toContain('rm -rf asv.conf.json && cp -r /tmp/_asv_preserve/asv.conf.json asv.conf.json')
  })

  it('handles single preserve path', () => {
    const cmd = buildCheckoutCommand('def456', ['benchmarks/'])
    expect(cmd).toContain('cp -r benchmarks/ /tmp/_asv_preserve/')
    expect(cmd).toContain('rm -rf benchmarks/ && cp -r /tmp/_asv_preserve/benchmarks benchmarks/')
  })
})

describe('compare-many parsing integration', () => {
  it('parses compare-many fixture and detects regressions', () => {
    const compareManyFixture = readFileSync(
      join(__dirname, 'fixtures', 'compare_many.txt'),
      'utf-8',
    )
    const parsed = parseCompareMany(compareManyFixture)
    const hasRegression = parsed.summaryPerContender.some((s) => s.regressed > 0)
    expect(hasRegression).toBe(true)
  })
})

describe('env-diff / comment delivery inputs', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('defaults env-diff true and post-comment true', async () => {
    await mockInputs({
      'results-path': '/tmp/results',
      'base-sha': 'abc123def456',
      'pr-sha': 'def456abc123',
    })
    const result = resolveInputs()
    expect(result.envDiff).toBe(true)
    expect(result.postComment).toBe(true)
    expect(result.regressionOnVerdict).toBe(false)
    expect(result.latexTable).toBe(false)
    expect(result.latexTablePath).toBe('asv-compare.tex')
    expect(result.uploadCommentArtifact).toBe(false)
  })

  it('parses env-diff false and upload-comment-artifact true', async () => {
    await mockInputs({
      'comparison-text-file': '/tmp/comparison.txt',
      'env-diff': 'false',
      'post-comment': 'false',
      'upload-comment-artifact': 'true',
      'regression-on-verdict': 'true',
      'latex-table': 'true',
      'latex-table-path': 'out/compare.tex',
      'comment-artifact-name': 'bench-md',
      'comment-artifact-path': 'out/comment.md',
    })
    const result = resolveInputs()
    expect(result.envDiff).toBe(false)
    expect(result.postComment).toBe(false)
    expect(result.uploadCommentArtifact).toBe(true)
    expect(result.regressionOnVerdict).toBe(true)
    expect(result.latexTable).toBe(true)
    expect(result.latexTablePath).toBe('out/compare.tex')
    expect(result.commentArtifactName).toBe('bench-md')
    expect(result.commentArtifactPath).toBe('out/comment.md')
  })

  it('allows missing github-token when post-comment is false', async () => {
    await mockInputs({
      'comparison-text-file': '/tmp/comparison.txt',
      'post-comment': 'false',
      'github-token': '',
    })
    const result = resolveInputs()
    expect(result.token).toBe('')
    expect(result.postComment).toBe(false)
  })
})

describe('maybeBuildEnvDiffSection', () => {
  it('returns undefined when disabled', () => {
    expect(maybeBuildEnvDiffSection(false, '/a.json', '/b.json')).toBeUndefined()
  })

  it('returns undefined when paths missing', () => {
    expect(maybeBuildEnvDiffSection(true, '', '/b.json')).toBeUndefined()
    expect(maybeBuildEnvDiffSection(true, '/a.json', '')).toBeUndefined()
  })

  it('builds section from fixture result files', () => {
    const base = join(__dirname, 'fixtures', 'a0f29428-virtualenv-py3.12.json')
    const cont = join(__dirname, 'fixtures', 'a0f29428-virtualenv-py3.12-numpy.json')
    const section = maybeBuildEnvDiffSection(true, base, cont)
    expect(section).toBeDefined()
    expect(section).toContain('## Environment inventory')
    expect(section).toContain('numpy')
  })
})

describe('selectResultFile', () => {
  const sha = '2bd67fb24b18483faa6a393370cb511a0e91897d'
  const primary = '/results/ci/2bd67fb2-virtualenv-py3.12.json'
  const aaCopy = '/results/ci/2bd67fb2-virtualenv-py3.12~aa.json'
  const head = '/results/ci/08d496fd-virtualenv-py3.12.json'

  it('keeps the real result when an A/A copy shares the hash prefix', () => {
    expect(selectResultFile([primary, aaCopy, head], sha)).toBe(primary)
    expect(selectResultFile([aaCopy, primary], sha)).toBe(primary)
  })

  it('uses the A/A copy only when it is the only match', () => {
    expect(selectResultFile([aaCopy, head], sha)).toBe(aaCopy)
  })

  it('returns empty when nothing matches', () => {
    expect(selectResultFile([head], sha)).toBe('')
    expect(selectResultFile([primary], '')).toBe('')
  })
})

describe('readAsvCompareJson', () => {
  it('returns schema_version 1 when asv advertises json', async () => {
    const exec = await import('@actions/exec')
    const mocked = exec.getExecOutput as ReturnType<typeof vi.fn>
    const payload = '{"schema_version":1,"before":{},"after":{},"records":[]}\n'
    mocked.mockImplementation(async (_cmd: string, args: string[] = []) => {
      if (args.includes('--help')) {
        return { exitCode: 0, stdout: '--format {github,latex,json}\n', stderr: '' }
      }
      return { exitCode: 0, stdout: payload, stderr: '' }
    })
    await expect(readAsvCompareJson('abc', 'def')).resolves.toBe(payload)
  })

  it('returns null for older asv that has no json format', async () => {
    const exec = await import('@actions/exec')
    const mocked = exec.getExecOutput as ReturnType<typeof vi.fn>
    mocked.mockClear()
    mocked.mockResolvedValue({
      exitCode: 0,
      stdout: '--format {github,latex}\n',
      stderr: '',
    })
    await expect(readAsvCompareJson('abc', 'def')).resolves.toBeNull()
    expect(mocked).toHaveBeenCalledTimes(1)
  })

  it('returns null when the json compare command fails', async () => {
    const exec = await import('@actions/exec')
    const mocked = exec.getExecOutput as ReturnType<typeof vi.fn>
    mocked.mockImplementation(async (_cmd: string, args: string[] = []) => {
      if (args.includes('--help')) {
        return { exitCode: 0, stdout: '--format {github,latex,json}\n', stderr: '' }
      }
      return { exitCode: 2, stdout: '', stderr: 'not a project' }
    })
    await expect(readAsvCompareJson('abc', 'def')).resolves.toBeNull()
  })

  it('returns null when asv is not on PATH', async () => {
    const exec = await import('@actions/exec')
    const mocked = exec.getExecOutput as ReturnType<typeof vi.fn>
    mocked.mockRejectedValue(new Error('spawn asv ENOENT'))
    await expect(readAsvCompareJson('abc', 'def')).resolves.toBeNull()
  })

  it('skips the probe when a revision is missing', async () => {
    const exec = await import('@actions/exec')
    const mocked = exec.getExecOutput as ReturnType<typeof vi.fn>
    mocked.mockClear()
    await expect(readAsvCompareJson('', 'def')).resolves.toBeNull()
    expect(mocked).not.toHaveBeenCalled()
  })
})

describe('readAsvCompareLatex', () => {
  it('returns the booktabs table when asv advertises latex', async () => {
    const exec = await import('@actions/exec')
    const mocked = exec.getExecOutput as ReturnType<typeof vi.fn>
    const tex = '% Requires \\usepackage{booktabs,siunitx}\n\\begin{tabular}{llrrrc}\n\\end{tabular}\n'
    mocked.mockImplementation(async (_cmd: string, args: string[] = []) => {
      if (args.includes('--help')) {
        return { exitCode: 0, stdout: '--format {github,latex,json}\n', stderr: '' }
      }
      return { exitCode: 0, stdout: tex, stderr: '' }
    })
    await expect(readAsvCompareLatex('abc', 'def')).resolves.toBe(tex)
    const latexCall = mocked.mock.calls.find((call) => (call[1] as string[]).includes('latex'))
    expect(latexCall?.[1]).toEqual(['compare', 'abc', 'def', '--format', 'latex'])
  })

  it('notices and skips asv 0.6.6, which has no latex format', async () => {
    const exec = await import('@actions/exec')
    const core = await import('@actions/core')
    const mocked = exec.getExecOutput as ReturnType<typeof vi.fn>
    const skipped = core.notice as ReturnType<typeof vi.fn>
    mocked.mockClear()
    skipped.mockClear()
    mocked.mockResolvedValue({
      exitCode: 0,
      stdout: 'usage: asv compare [-h] [--factor FACTOR] [--sort {name,ratio,default}] revision1 revision2\n',
      stderr: '',
    })
    await expect(readAsvCompareLatex('abc', 'def')).resolves.toBeNull()
    expect(mocked).toHaveBeenCalledTimes(1)
    expect(skipped).toHaveBeenCalledWith(expect.stringContaining('no --format=latex'))
  })
})

describe('writeCommentBodyFile', () => {
  it('writes markdown body to path', async () => {
    const fs = await import('node:fs')
    const path = join(__dirname, 'fixtures', '_tmp_comment_body.md')
    writeCommentBodyFile(path, '## Benchmark Results\nhello')
    expect(fs.readFileSync(path, 'utf-8')).toContain('## Benchmark Results')
    fs.unlinkSync(path)
  })
})

describe('comment-mode artifact', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('writes markdown, sets the path output, and does not call octokit without a token', async () => {
    const fs = await import('node:fs')
    const core = await import('@actions/core')
    const github = await import('@actions/github')
    const outPath = join(__dirname, 'fixtures', '_tmp_artifact_comment.md')
    const rawPath = join(__dirname, 'fixtures', '_tmp_artifact_comparison.txt')
    fs.rmSync(outPath, { force: true })
    fs.rmSync(rawPath, { force: true })
    await mockInputs({
      'comment-mode': 'artifact',
      'github-token': '',
      'comparison-text-file': join(__dirname, 'fixtures', 'comparison.txt'),
      'comment-artifact-path': outPath,
      'comparison-path': rawPath,
      'env-diff': 'false',
    })
    await run()
    expect(fs.readFileSync(rawPath, 'utf-8').trimEnd()).toBe(fixture.trimEnd())
    fs.rmSync(rawPath, { force: true })
    const body = fs.readFileSync(outPath, 'utf-8')
    expect(body).toContain('<!-- asv-benchmark-result -->')
    expect(body).toContain('time_values')
    const setOutput = core.setOutput as ReturnType<typeof vi.fn>
    expect(setOutput).toHaveBeenCalledWith('comment-body-path', outPath)
    expect(setOutput).toHaveBeenCalledWith('comment-artifact-name', 'asv-perch-comment')
    const getOctokit = github.getOctokit as ReturnType<typeof vi.fn>
    expect(getOctokit).not.toHaveBeenCalled()
    fs.rmSync(outPath, { force: true })
  })

  it('does not require a token and forces the artifact hand-off', async () => {
    await mockInputs({
      'comment-mode': 'artifact',
      'github-token': '',
      'comparison-text-file': '/tmp/comparison.txt',
    })
    const result = resolveInputs()
    expect(result.commentMode).toBe('artifact')
    expect(result.postComment).toBe(false)
    expect(result.uploadCommentArtifact).toBe(true)
    expect(result.autoDraftOnRegression).toBe(false)
    expect(result.token).toBe('')
    const core = await import('@actions/core')
    const getInput = core.getInput as ReturnType<typeof vi.fn>
    expect(getInput).toHaveBeenCalledWith('github-token', { required: false })
  })

  it('rejects an unknown comment-mode', async () => {
    await mockInputs({
      'comment-mode': 'gist',
      'comparison-text-file': '/tmp/comparison.txt',
    })
    expect(() => resolveInputs()).toThrow(/comment-mode/)
  })
})

describe('contender execution order', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('awaits each contender before starting the next', async () => {
    const execMod = await import('@actions/exec')
    const calls: string[] = []
    let releaseFirst: (() => void) | undefined
    const gate = new Promise<void>((resolve) => {
      releaseFirst = resolve
    })
    ;(execMod.exec as ReturnType<typeof vi.fn>).mockImplementation(async (_bin: string, args: string[]) => {
      const cmd = String(args[1])
      calls.push(`start:${cmd}`)
      if (calls.length === 1) {
        await gate
      }
      calls.push(`end:${cmd}`)
    })

    const pending = executeBenchmarks(
      null,
      [
        { label: 'a', sha: 'aaaaaaaa', setup: 'echo A' },
        { label: 'b', sha: 'bbbbbbbb', setup: 'echo B' },
      ],
      'asv run {sha}',
    )
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(calls.some((c) => c.includes('echo B'))).toBe(false)
    releaseFirst!()
    await pending
    const endA = calls.findIndex((c) => c.startsWith('end:') && c.includes('echo A'))
    const startB = calls.findIndex((c) => c.startsWith('start:') && c.includes('echo B'))
    expect(endA).toBeGreaterThanOrEqual(0)
    expect(startB).toBeGreaterThan(endA)
  })
})

describe('result file commit hash', () => {
  it('selects the file whose commit_hash matches, not an 8-character filename prefix', async () => {
    const fs = await import('node:fs')
    const dir = join(__dirname, 'fixtures', 'sha-match')
    fs.mkdirSync(dir, { recursive: true })
    const shared = 'abcdef01'
    const fullA = `${shared}${'a'.repeat(32)}`
    const fullB = `${shared}${'b'.repeat(32)}`
    const fileA = join(dir, `${shared}-env-a.json`)
    const fileB = join(dir, `${shared}-env-b.json`)
    const body = (commit: string) => JSON.stringify({ commit_hash: commit, results: {} })
    fs.writeFileSync(fileA, body(fullA))
    fs.writeFileSync(fileB, body(fullB))
    const notes = join(dir, `${shared}-notes.json`)
    fs.writeFileSync(notes, JSON.stringify({ note: true }))
    const glob = await import('@actions/glob')
    ;(glob.create as ReturnType<typeof vi.fn>).mockResolvedValue({
      glob: async () => [fileB, notes, fileA],
    })

    const matches = await resultFilesForCommit(dir, fullA)
    expect(matches).toEqual([fileA])
    expect(await findResultFileByPrefix(dir, fullB)).toBe(fileB)
    await expect(resultFilesForCommit(dir, shared)).rejects.toThrow(/multiple commits/)
    fs.rmSync(dir, { recursive: true, force: true })
  })
})

describe('buildEnvDiffSections', () => {
  it('includes every contender, not only the first', async () => {
    const fs = await import('node:fs')
    const dir = join(__dirname, 'fixtures', 'env-diff-many')
    fs.mkdirSync(dir, { recursive: true })
    const base = join(dir, 'base.json')
    const one = join(dir, 'one.json')
    const two = join(dir, 'two.json')
    const result = (name: string, req: Record<string, string>) => JSON.stringify({
      commit_hash: 'a'.repeat(40),
      env_name: name,
      python: '3.12',
      params: { machine: 'bench', python: '3.12' },
      requirements: req,
    })
    fs.writeFileSync(base, result('base', {}))
    fs.writeFileSync(one, result('one', { alpha: '1' }))
    fs.writeFileSync(two, result('two', { beta: '2' }))
    const section = buildEnvDiffSections(true, base, [one, two])
    expect(section).toContain('alpha')
    expect(section).toContain('beta')
    fs.rmSync(dir, { recursive: true, force: true })
  })
})

describe('asv-spyglass-ref default', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('defaults to a pinned release tag', async () => {
    await mockInputs({
      'base-sha': 'abc123',
      'pr-sha': 'def456',
      'asv-spyglass-ref': '',
    })

    expect(resolveInputs().asvSpyglassRef).toBe('v0.3.1')
  })

  it('matches the action.yml default', () => {
    const action = yaml.load(readFileSync(join(__dirname, '..', 'action.yml'), 'utf-8')) as {
      inputs: Record<string, { default?: string }>
    }
    expect(action.inputs['asv-spyglass-ref'].default).toBe('v0.3.1')
  })

  it('keeps an explicit ref', async () => {
    await mockInputs({
      'base-sha': 'abc123',
      'pr-sha': 'def456',
      'asv-spyglass-ref': 'main',
    })

    expect(resolveInputs().asvSpyglassRef).toBe('main')
  })
})

describe('executeBenchmarks --quick warning', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  async function warnings(benchmarkCommand: string): Promise<string[]> {
    const core = await import('@actions/core')
    await executeBenchmarks({ label: 'main', sha: 'abc123' }, [], benchmarkCommand)
    return (core.warning as ReturnType<typeof vi.fn>).mock.calls.map((c) => String(c[0]))
  }

  it('warns when benchmark-command uses --quick', async () => {
    const calls = await warnings('asv run --quick {sha}^!')
    expect(calls).toHaveLength(1)
    expect(calls[0]).toContain('--quick')
    expect(calls[0]).toContain('significance')
  })

  it('warns when --quick ends the command', async () => {
    expect(await warnings('asv run {sha}^! --quick')).toHaveLength(1)
  })

  it('warns on the -q short flag', async () => {
    expect(await warnings('asv continuous -q main {sha}')).toHaveLength(1)
  })

  it('does not warn without --quick', async () => {
    expect(await warnings('asv run --record-samples {sha}^!')).toEqual([])
    expect(await warnings('')).toEqual([])
    expect(await warnings('asv run --quicker {sha}^!')).toEqual([])
  })
})
