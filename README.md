# asv-perch

[![CI](https://github.com/HaoZeke/asv-perch/actions/workflows/ci.yml/badge.svg)](https://github.com/HaoZeke/asv-perch/actions/workflows/ci.yml)
[![Docs](https://github.com/HaoZeke/asv-perch/actions/workflows/docs.yml/badge.svg)](https://asv-perch.rgoswami.me)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![GitHub](https://img.shields.io/badge/GitHub-HaoZeke%2Fasv--perch-blue?logo=github)](https://github.com/HaoZeke/asv-perch)
[![Version](https://img.shields.io/badge/version-1.3.0-blue)](https://github.com/HaoZeke/asv-perch/releases/tag/v1.3.0)

A GitHub Action that posts ASV benchmark comparison results as PR comments with
Mann-Whitney U statistical significance testing, rich GFM formatting, and
multi-way comparison support. Built on [asv-spyglass](https://github.com/airspeed-velocity/asv_spyglass).

The [manual](https://asv-perch.rgoswami.me) has tutorials, guides and the reference. Pin `@v1` in workflows.

The action can run benchmarks and post results in one step, or work as a pure
presentation layer with pre-existing result files. Either way, it never manages
your build environment: use conda, pixi, virtualenv, nix, Docker, GPU
runners, or whatever you need.

<p align="center">
  <img src="https://raw.githubusercontent.com/HaoZeke/asv-perch/main/docs/images/pr-comment.jpg"
       alt="asv-perch PR comment with regressions and improvements"
       width="920" />
</p>

<p align="center"><em>What lands on the PR: emoji summary, ratio tables, Mann-Whitney aware marks</em></p>

| Multi-way PR table | Same ratios in asv-tachyon |
|:---:|:---:|
| <img src="https://raw.githubusercontent.com/HaoZeke/asv-perch/main/docs/images/pr-comment-many.jpg" alt="Multi-way compare PR comment" width="440" /> | <img src="https://raw.githubusercontent.com/HaoZeke/asv-perch/main/docs/images/tachyon-compare.jpg" alt="asv-tachyon Compare view" width="440" /> |
| `compare-many` contenders in one comment | Explore/Compare on the published site |

Pair with [asv-tachyon](https://github.com/HaoZeke/asv_tachyon) for the local/published dashboard (Overview, Compare, Inventory) and [asv-spyglass](https://github.com/airspeed-velocity/asv_spyglass) for the CLI that powers both.

## Quick Start (Pull Requests)

Two workflows of this repository do the whole job, for pull requests from forks too.
The first one benchmarks the base and the head of a pull request on one runner:

```yaml
name: Benchmark PR
on:
  pull_request:
    branches: [main]
permissions:
  contents: read
jobs:
  benchmark:
    uses: HaoZeke/asv-perch/.github/workflows/benchmark.yml@<commit> # v1.4.0
    with:
      pixi: bench   # an environment of pixi with asv
      # build: pip install asv .   # or shell commands that build and install a commit
```

The second one posts the comparison. It has write access, and runs no code of the pull request:

```yaml
name: Comment benchmark results
on:
  workflow_run:
    workflows: [Benchmark PR]
    types: [completed]
permissions: {}
jobs:
  comment:
    permissions:
      actions: read
      issues: write
      pull-requests: write
    uses: HaoZeke/asv-perch/.github/workflows/comment.yml@<commit> # v1.4.0
```

The other sections call the action itself, in a job of your own.

## Quick Start (Two-Way)

```yaml
- uses: HaoZeke/asv-perch@v1
  with:
    github-token: ${{ secrets.GITHUB_TOKEN }}
    results-path: results/
    metadata-file: results/metadata.txt
```

## Quick Start (Multi-Way)

```yaml
- uses: HaoZeke/asv-perch@v1
  with:
    github-token: ${{ secrets.GITHUB_TOKEN }}
    results-path: results/
    comparison-mode: compare-many
    baseline-sha: ${{ env.BASELINE_SHA }}
    contender-shas: '${{ env.OPT_SHA }}, ${{ env.DEBUG_SHA }}'
    contender-labels: 'optimized, debug'
```

## Quick Start (Full Pipeline, Single Job)

Run benchmarks and compare in one step. The action handles git checkout
(`preserve-paths`), environment activation (`run-prefix` or `setup`), and
the ASV invocation automatically.

```yaml
- uses: prefix-dev/setup-pixi@v0.8.10
  with:
    activate-environment: true
- uses: HaoZeke/asv-perch@v1
  with:
    github-token: ${{ secrets.GITHUB_TOKEN }}
    results-path: .asv/results/
    init-command: pixi run bash -c "pip install asv && asv machine --yes"
    preserve-paths: benchmarks/, asv.conf.json
    benchmark-command: >-
      asv run -E "existing:$(which python)"
      --set-commit-hash {sha} --record-samples --quick
    baseline: |
      label: main
      sha: ${{ github.event.pull_request.base.sha }}
      setup: >-
        pixi run bash -c "meson setup bbdir
        --prefix=$CONDA_PREFIX --libdir=lib
        --buildtype release --wipe 2>/dev/null
        || meson setup bbdir --prefix=$CONDA_PREFIX
        --libdir=lib --buildtype release" &&
        pixi run meson install -C bbdir
      run-prefix: pixi run
    contenders: |
      - label: pr
        sha: ${{ github.event.pull_request.head.sha }}
        setup: >-
          pixi run bash -c "meson setup bbdir
          --prefix=$CONDA_PREFIX --libdir=lib
          --buildtype release --wipe 2>/dev/null
          || meson setup bbdir --prefix=$CONDA_PREFIX
          --libdir=lib --buildtype release" &&
          pixi run meson install -C bbdir
        run-prefix: pixi run
    label-before: main
    label-after: pr
```

For pure Python projects with `run-prefix` only (no build step):

```yaml
- uses: HaoZeke/asv-perch@v1
  with:
    github-token: ${{ secrets.GITHUB_TOKEN }}
    results-path: .asv/results/
    baseline: |
      label: main
      sha: ${{ env.BASE_SHA }}
      run-prefix: pixi run -e bench
    contenders: |
      - label: pr
        sha: ${{ env.PR_SHA }}
        run-prefix: pixi run -e bench
```

## Essential Inputs

| Input                      | Required    | Default                            | Description                                                                                                                          |
|----------------------------|-------------|------------------------------------|--------------------------------------------------------------------------------------------------------------------------------------|
| `github-token`             | conditional | `${{ github.token }}`              | Token for comments and auto-draft. Not required for `comment-mode: artifact`                                                         |
| `results-path`             | conditional | -                                  | Path to ASV results dir (not needed with `comparison-text-file`)                                                                     |
| `comparison-text-file`     | no          | -                                  | Pre-computed comparison output (skips asv-spyglass)                                                                                  |
| `comparison-mode`          | no          | `compare`                          | `compare` (two-way) or `compare-many` (multi-way)                                                                                    |
| `base-sha` / `pr-sha`      | conditional | -                                  | SHAs for `compare` mode                                                                                                              |
| `base-file` / `pr-file`    | conditional | -                                  | Direct file paths for `compare` mode                                                                                                 |
| `baseline-sha`             | conditional | -                                  | SHA for `compare-many` baseline                                                                                                      |
| `contender-shas`           | conditional | -                                  | Comma-separated SHAs for `compare-many` contenders                                                                                   |
| `baseline-file`            | conditional | -                                  | Direct path to baseline result JSON                                                                                                  |
| `contender-files`          | conditional | -                                  | Comma-separated direct paths to contender JSONs                                                                                      |
| `contender-labels`         | no          | -                                  | Comma-separated labels for contenders                                                                                                |
| `baseline`                 | no          | -                                  | YAML config for baseline (label, sha, run-prefix/setup)                                                                              |
| `contenders`               | no          | -                                  | YAML list of contenders (label, sha, run-prefix/setup)                                                                               |
| `benchmark-command`        | no          | `asv run --record-samples {sha}^!` | Shell command template; `{sha}` replaced in all fields                                                                               |
| `init-command`             | no          | -                                  | One-time setup before benchmarks (e.g. `asv machine --yes`)                                                                          |
| `preserve-paths`           | no          | -                                  | Paths to preserve across git checkouts (e.g. `benchmarks/, asv.conf.json`)                                                           |
| `asv-spyglass-args`        | no          | -                                  | Extra flags for asv-spyglass CLI                                                                                                     |
| `regression-threshold`     | no          | `10`                               | Ratio for critical regression                                                                                                        |
| `auto-draft-on-regression` | no          | `false`                            | Convert PR to draft on regression                                                                                                    |
| `env-diff`                 | no          | `true`                             | Append `## Environment inventory` from result JSON (pure TS)                                                                         |
| `comment-mode`             | no          | `comment`                          | `comment` posts a PR comment (needs a token). `artifact` writes markdown, sets `comment-body-path`, and does not call the GitHub API |
| `post-comment`             | no          | `true`                             | Post/update PR comment. Ignored when `comment-mode` is `artifact`                                                                    |
| `upload-comment-artifact`  | no          | `false`                            | Write comment markdown and upload as workflow artifact                                                                               |
| `comment-artifact-name`    | no          | `asv-perch-comment`                | Artifact name when uploading                                                                                                         |
| `comment-artifact-path`    | no          | `asv-perch-comment.md`             | Path for prepared comment body                                                                                                       |

See [full documentation](https://asv-perch.rgoswami.me) for all
inputs, outputs, and configuration details.

## Using with GitHub Actions

Minimal compare + comment:

```yaml
- uses: HaoZeke/asv-perch@v1
  with:
    github-token: ${{ secrets.GITHUB_TOKEN }}
    results-path: results/
    metadata-file: results/metadata.txt
```

Token-less artifact mode (`comment-mode: artifact`) writes the comparison
markdown and does not need a token. The `pull_request` job uploads it with
`actions/upload-artifact@v7.0.2`; a `workflow_run` job with
`pull-requests: write` downloads it with `actions/download-artifact@v8.0.2`
and posts the comment. `post-comment` / `upload-comment-artifact` still work
when `comment-mode` stays `comment`.

```yaml
# .github/workflows/asv-perch-compare.yml
name: ASV Perch compare
on:
  pull_request:
permissions:
  contents: read
  actions: write
jobs:
  compare:
    runs-on: ubuntu-latest
    steps:
      - uses: HaoZeke/asv-perch@v1
        id: perch
        with:
          comment-mode: artifact
          github-token: ''
          results-path: results/
          metadata-file: results/metadata.txt
      - uses: actions/upload-artifact@v7.0.2
        with:
          name: ${{ steps.perch.outputs.comment-artifact-name }}
          path: ${{ steps.perch.outputs.comment-body-path }}
```

```yaml
# .github/workflows/asv-perch-comment.yml
name: ASV Perch comment
on:
  workflow_run:
    workflows: ["ASV Perch compare"]
    types: [completed]
permissions:
  actions: read
  pull-requests: write
  issues: write
jobs:
  comment:
    if: >-
      github.event.workflow_run.event == 'pull_request' &&
      github.event.workflow_run.conclusion == 'success'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/download-artifact@v8.0.2
        with:
          name: asv-perch-comment
          path: asv-perch-comment
          run-id: ${{ github.event.workflow_run.id }}
          github-token: ${{ secrets.GITHUB_TOKEN }}
      - name: Post comparison comment
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          HEAD_SHA: ${{ github.event.workflow_run.head_sha }}
        run: |
          pr="$(gh api "repos/${GITHUB_REPOSITORY}/pulls" --paginate \
            --jq ".[] | select(.head.sha==\"${HEAD_SHA}\") | .number" | head -n 1)"
          gh pr comment "$pr" --body-file asv-perch-comment/asv-perch-comment.md
```

CI recipe context for ASV itself: [asv#1448](https://github.com/airspeed-velocity/asv/issues/1448),
[asv#796](https://github.com/airspeed-velocity/asv/issues/796). Full
workflow patterns: [Using with GitHub Actions](https://asv-perch.rgoswami.me/howto/github_actions.html).

## Why This Action

- **Statistical rigor:** Mann-Whitney U test + 99% confidence intervals via ASV,
  not naive ratio comparison
- **Environment freedom:** The action never touches your build system. Run ASV in
  conda, pixi, nix, Docker, GPU runners, whatever you need
- **Multi-way comparison:** Compare a baseline against multiple build configs or
  environments in a single table

See [the full comparison](https://asv-perch.rgoswami.me/explanation/why_this_action.html) with CodSpeed, benchmark-action, and inline scripts.

### Outputs

| Output                  | Description                                                                             |
|-------------------------|-----------------------------------------------------------------------------------------|
| `comparison`            | Raw asv-spyglass comparison output                                                      |
| `regression-detected`   | `'true'` or `'false'`                                                                   |
| `comment-id`            | ID of created/updated comment                                                           |
| `pr-number`             | Number of the associated PR                                                             |
| `comment-body-path`     | Path to markdown when `comment-mode` is `artifact` or `upload-comment-artifact` is true |
| `comment-artifact-name` | Artifact name when upload succeeds                                                      |

## Development

Built with [bun](https://bun.sh) and TypeScript.

```bash
bun install
bun run build      # tsc + vite
bun run test       # vitest
bun run lint       # eslint
bun run typecheck  # tsc --noEmit
```

- `src/`: the parser of the comparison, the comment renderer and the action itself
- `dist/`: the bundle that GitHub runs, which `bun run build` writes and which is committed
- `test/`: the test suite and its fixtures
- `docs/orgmode/`: the sources of the manual, which `pixi run -e docs docbld` builds

Releases follow the [shared guide](https://github.com/stackhands/.github/blob/main/RELEASING.md).

## License

MIT
