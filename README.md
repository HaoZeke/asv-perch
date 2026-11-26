A GitHub Action that posts asv benchmark comparisons as pull request comments, with Mann-Whitney U significance tests and multi-way comparisons.


# Table of Contents

1.  [About](#orga6b751b)
2.  [Quick Start (Two-Way)](#org0ea12e4)
3.  [Quick Start (Multi-Way)](#org4ff1e12)
4.  [Quick Start (Full Pipeline &#x2013; Single Job)](#org48c083b)
5.  [Essential Inputs](#org04bd128)
6.  [Using with GitHub Actions](#orge9de173)
7.  [Why This Action](#orgedb9160)
    1.  [Outputs](#org0d2b461)
8.  [Development](#org58b8b26)
9.  [License](#org9fcb389)


<a id="orga6b751b"></a>

# About

[![CI](https://github.com/HaoZeke/asv-perch/actions/workflows/ci.yml/badge.svg)](https://github.com/HaoZeke/asv-perch/actions/workflows/ci.yml)
[![Docs](https://github.com/HaoZeke/asv-perch/actions/workflows/ci_docs.yml/badge.svg)](https://asv-perch.rgoswami.me)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![GitHub](https://img.shields.io/badge/GitHub-HaoZeke%2Fasv--perch-blue?logo=github)](https://github.com/HaoZeke/asv-perch)
<!-- [[[cog
import pathlib
import sys
import cog
root = pathlib.Path("package.json").resolve().parent
sys.path.insert(0, str(root / "scripts"))
from project_version import read_version, readme_badge
version = read_version(root / "package.json")
cog.outl(readme_badge(version))
]]] -->
[![Version](https://img.shields.io/badge/version-1.2.2-blue)](https://github.com/HaoZeke/asv-perch/releases/tag/v1.2.2)
<!-- [[[end]]] -->

A GitHub Action that posts ASV benchmark comparison results as PR comments with
Mann-Whitney U statistical significance testing, rich GFM formatting, and
multi-way comparison support. Built on [asv-spyglass](https://github.com/airspeed-velocity/asv_spyglass).

****Docs:**** [asv-perch.rgoswami.me](https://asv-perch.rgoswami.me) · ****Source:**** [HaoZeke/asv-perch](https://github.com/HaoZeke/asv-perch) · pin `@v1` in workflows.

The action can run benchmarks and post results in one step, or work as a pure
presentation layer with pre-existing result files. Either way, it never manages
your build environment &#x2013; use conda, pixi, virtualenv, nix, Docker, GPU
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

Pair with [asv-tachyon](https://github.com/HaoZeke/asv_tachyon) for the local/published dashboard (Overview · Compare · Inventory) and [asv-spyglass](https://github.com/airspeed-velocity/asv_spyglass) for the CLI that powers both.


<a id="org0ea12e4"></a>

# Quick Start (Two-Way)

    - uses: HaoZeke/asv-perch@v1
      with:
        github-token: ${{ secrets.GITHUB_TOKEN }}
        results-path: results/
        metadata-file: results/metadata.txt


<a id="org4ff1e12"></a>

# Quick Start (Multi-Way)

    - uses: HaoZeke/asv-perch@v1
      with:
        github-token: ${{ secrets.GITHUB_TOKEN }}
        results-path: results/
        comparison-mode: compare-many
        baseline-sha: ${{ env.BASELINE_SHA }}
        contender-shas: '${{ env.OPT_SHA }}, ${{ env.DEBUG_SHA }}'
        contender-labels: 'optimized, debug'


<a id="org48c083b"></a>

# Quick Start (Full Pipeline &#x2013; Single Job)

Run benchmarks and compare in one step. The action handles git checkout
(`preserve-paths`), environment activation (`run-prefix` or `setup`), and
the ASV invocation automatically.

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

For pure Python projects with `run-prefix` only (no build step):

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


<a id="org04bd128"></a>

# Essential Inputs

<table border="2" cellspacing="0" cellpadding="6" rules="groups" frame="hsides">


<colgroup>
<col  class="org-left" />

<col  class="org-left" />

<col  class="org-left" />

<col  class="org-left" />
</colgroup>
<thead>
<tr>
<th scope="col" class="org-left">Input</th>
<th scope="col" class="org-left">Required</th>
<th scope="col" class="org-left">Default</th>
<th scope="col" class="org-left">Description</th>
</tr>
</thead>
<tbody>
<tr>
<td class="org-left"><code>github-token</code></td>
<td class="org-left">conditional</td>
<td class="org-left"><code>${{ github.token }}</code></td>
<td class="org-left">Token for comments and auto-draft. Not required for <code>comment-mode: artifact</code></td>
</tr>

<tr>
<td class="org-left"><code>results-path</code></td>
<td class="org-left">conditional</td>
<td class="org-left">--</td>
<td class="org-left">Path to ASV results dir (not needed with <code>comparison-text-file</code>)</td>
</tr>

<tr>
<td class="org-left"><code>comparison-text-file</code></td>
<td class="org-left">no</td>
<td class="org-left">--</td>
<td class="org-left">Pre-computed comparison output (skips asv-spyglass)</td>
</tr>

<tr>
<td class="org-left"><code>comparison-mode</code></td>
<td class="org-left">no</td>
<td class="org-left"><code>compare</code></td>
<td class="org-left"><code>compare</code> (two-way) or <code>compare-many</code> (multi-way)</td>
</tr>

<tr>
<td class="org-left"><code>base-sha</code> / <code>pr-sha</code></td>
<td class="org-left">conditional</td>
<td class="org-left">--</td>
<td class="org-left">SHAs for <code>compare</code> mode</td>
</tr>

<tr>
<td class="org-left"><code>base-file</code> / <code>pr-file</code></td>
<td class="org-left">conditional</td>
<td class="org-left">--</td>
<td class="org-left">Direct file paths for <code>compare</code> mode</td>
</tr>

<tr>
<td class="org-left"><code>baseline-sha</code></td>
<td class="org-left">conditional</td>
<td class="org-left">--</td>
<td class="org-left">SHA for <code>compare-many</code> baseline</td>
</tr>

<tr>
<td class="org-left"><code>contender-shas</code></td>
<td class="org-left">conditional</td>
<td class="org-left">--</td>
<td class="org-left">Comma-separated SHAs for <code>compare-many</code> contenders</td>
</tr>

<tr>
<td class="org-left"><code>baseline-file</code></td>
<td class="org-left">conditional</td>
<td class="org-left">--</td>
<td class="org-left">Direct path to baseline result JSON</td>
</tr>

<tr>
<td class="org-left"><code>contender-files</code></td>
<td class="org-left">conditional</td>
<td class="org-left">--</td>
<td class="org-left">Comma-separated direct paths to contender JSONs</td>
</tr>

<tr>
<td class="org-left"><code>contender-labels</code></td>
<td class="org-left">no</td>
<td class="org-left">--</td>
<td class="org-left">Comma-separated labels for contenders</td>
</tr>

<tr>
<td class="org-left"><code>baseline</code></td>
<td class="org-left">no</td>
<td class="org-left">--</td>
<td class="org-left">YAML config for baseline (label, sha, run-prefix/setup)</td>
</tr>

<tr>
<td class="org-left"><code>contenders</code></td>
<td class="org-left">no</td>
<td class="org-left">--</td>
<td class="org-left">YAML list of contenders (label, sha, run-prefix/setup)</td>
</tr>

<tr>
<td class="org-left"><code>benchmark-command</code></td>
<td class="org-left">no</td>
<td class="org-left"><code>asv run --record-samples {sha}^!</code></td>
<td class="org-left">Shell command template; <code>{sha}</code> replaced in all fields</td>
</tr>

<tr>
<td class="org-left"><code>init-command</code></td>
<td class="org-left">no</td>
<td class="org-left">--</td>
<td class="org-left">One-time setup before benchmarks (e.g. <code>asv machine --yes</code>)</td>
</tr>

<tr>
<td class="org-left"><code>preserve-paths</code></td>
<td class="org-left">no</td>
<td class="org-left">--</td>
<td class="org-left">Paths to preserve across git checkouts (e.g. <code>benchmarks/, asv.conf.json</code>)</td>
</tr>

<tr>
<td class="org-left"><code>asv-spyglass-args</code></td>
<td class="org-left">no</td>
<td class="org-left">--</td>
<td class="org-left">Extra flags for asv-spyglass CLI</td>
</tr>

<tr>
<td class="org-left"><code>regression-threshold</code></td>
<td class="org-left">no</td>
<td class="org-left"><code>10</code></td>
<td class="org-left">Ratio for critical regression</td>
</tr>

<tr>
<td class="org-left"><code>auto-draft-on-regression</code></td>
<td class="org-left">no</td>
<td class="org-left"><code>false</code></td>
<td class="org-left">Convert PR to draft on regression</td>
</tr>

<tr>
<td class="org-left"><code>env-diff</code></td>
<td class="org-left">no</td>
<td class="org-left"><code>true</code></td>
<td class="org-left">Append <code>## Environment inventory</code> from result JSON (pure TS)</td>
</tr>

<tr>
<td class="org-left"><code>comment-mode</code></td>
<td class="org-left">no</td>
<td class="org-left"><code>comment</code></td>
<td class="org-left"><code>comment</code> posts a PR comment (needs a token). <code>artifact</code> writes markdown, sets <code>comment-body-path</code>, and does not call the GitHub API</td>
</tr>

<tr>
<td class="org-left"><code>post-comment</code></td>
<td class="org-left">no</td>
<td class="org-left"><code>true</code></td>
<td class="org-left">Post/update PR comment. Ignored when <code>comment-mode</code> is <code>artifact</code></td>
</tr>

<tr>
<td class="org-left"><code>upload-comment-artifact</code></td>
<td class="org-left">no</td>
<td class="org-left"><code>false</code></td>
<td class="org-left">Write comment markdown and upload as workflow artifact</td>
</tr>

<tr>
<td class="org-left"><code>comment-artifact-name</code></td>
<td class="org-left">no</td>
<td class="org-left"><code>asv-perch-comment</code></td>
<td class="org-left">Artifact name when uploading</td>
</tr>

<tr>
<td class="org-left"><code>comment-artifact-path</code></td>
<td class="org-left">no</td>
<td class="org-left"><code>asv-perch-comment.md</code></td>
<td class="org-left">Path for prepared comment body</td>
</tr>
</tbody>
</table>

See [full documentation](https://asv-perch.rgoswami.me) for all
inputs, outputs, and configuration details.


<a id="orge9de173"></a>

# Using with GitHub Actions

Minimal compare + comment:

    - uses: HaoZeke/asv-perch@v1
      with:
        github-token: ${{ secrets.GITHUB_TOKEN }}
        results-path: results/
        metadata-file: results/metadata.txt

Token-less artifact mode (`comment-mode: artifact`) writes the comparison
markdown and does not need a token. The `pull_request` job uploads it with
`actions/upload-artifact@v7.0.2`; a `workflow_run` job with
`pull-requests: write` downloads it with `actions/download-artifact@v8.0.2`
and posts the comment. `post-comment` / `upload-comment-artifact` still work
when `comment-mode` stays `comment`.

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

CI recipe context for ASV itself: [asv#1448](https://github.com/airspeed-velocity/asv/issues/1448),
[asv#796](https://github.com/airspeed-velocity/asv/issues/796). Full
workflow patterns: [Using with GitHub Actions](https://asv-perch.rgoswami.me/howto/github_actions.html).


<a id="orgedb9160"></a>

# Why This Action

-   **Statistical rigor:** Mann-Whitney U test + 99% confidence intervals via ASV,
    not naive ratio comparison
-   **Environment freedom:** The action never touches your build system. Run ASV in
    conda, pixi, nix, Docker, GPU runners &#x2013; whatever you need
-   **Multi-way comparison:** Compare a baseline against multiple build configs or
    environments in a single table

See [the
full comparison](https://asv-perch.rgoswami.me/explanation/why_this_action.html) with CodSpeed, benchmark-action, and inline scripts.


<a id="org0d2b461"></a>

## Outputs

<table border="2" cellspacing="0" cellpadding="6" rules="groups" frame="hsides">


<colgroup>
<col  class="org-left" />

<col  class="org-left" />
</colgroup>
<thead>
<tr>
<th scope="col" class="org-left">Output</th>
<th scope="col" class="org-left">Description</th>
</tr>
</thead>
<tbody>
<tr>
<td class="org-left"><code>comparison</code></td>
<td class="org-left">Raw asv-spyglass comparison output</td>
</tr>

<tr>
<td class="org-left"><code>regression-detected</code></td>
<td class="org-left"><code>'true'</code> or <code>'false'</code></td>
</tr>

<tr>
<td class="org-left"><code>comment-id</code></td>
<td class="org-left">ID of created/updated comment</td>
</tr>

<tr>
<td class="org-left"><code>pr-number</code></td>
<td class="org-left">Number of the associated PR</td>
</tr>

<tr>
<td class="org-left"><code>comment-body-path</code></td>
<td class="org-left">Path to markdown when <code>comment-mode</code> is <code>artifact</code> or <code>upload-comment-artifact</code> is true</td>
</tr>

<tr>
<td class="org-left"><code>comment-artifact-name</code></td>
<td class="org-left">Artifact name when upload succeeds</td>
</tr>
</tbody>
</table>


<a id="org58b8b26"></a>

# Development

Built with [bun](https://bun.sh) and TypeScript.

    bun install
    bun run build      # tsc + vite
    bun run test       # vitest
    bun run lint       # eslint
    bun run typecheck  # tsc --noEmit


<a id="org9fcb389"></a>

# License

MIT

