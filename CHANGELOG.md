# Changelog

<!-- towncrier release notes start -->

## [1.3.0](https://github.com/HaoZeke/asv-perch/releases/tag/v1.3.0) - 2026-12-17

### Features

- Compare comments render `asv compare --format json` when this asv advertises it, including memory units and a ratio that is not called unchanged when significance is missing.
- `latex-table` writes a booktabs table when `asv compare` accepts `--format=latex`.
- Add `comment-mode: artifact`. The action writes the comparison markdown to a file, exposes that path as `comment-body-path`, and does not call the GitHub API.

### Bugfixes

- Contender benchmarks run one after another. Concurrent timing runs on one runner perturb each other.
- Result files are chosen by the JSON `commit_hash`, not an 8-character filename prefix. An `~aa` copy is ignored when the real result for that commit is present.
- Compare-many environment notes include every contender.
- `benchmark-command` warns when it uses `--quick` or `-q`, because one sample is not a significance test.
- `asv-spyglass-ref` defaults to `v0.3.1`.

### Improved Documentation

- The project version is stored in one field. The readme badge and changelog link are generated from it, and the docs config reads it at build time.

## [1.2.2](https://github.com/HaoZeke/asv-perch/releases/tag/v1.2.2) - 2026-07-21

### Bugfixes

- The width of a ratio bar is computed from a number.

## [1.2.1](https://github.com/HaoZeke/asv-perch/releases/tag/v1.2.1) - 2026-07-21

### Features

- The tables of a comment show the ratio as a bar.

## [1.2.0](https://github.com/HaoZeke/asv-perch/releases/tag/v1.2.0) - 2026-07-21

### Features

- `env-diff` adds the differences between the environments to the comment.
- `upload-comment-artifact` keeps the comment as an artifact, for a job without a token.

### Improved Documentation

- A guide shows the action in GitHub Actions workflows.

## [1.1.0](https://github.com/HaoZeke/asv-perch/releases/tag/v1.1.0) - 2026-03-01

### Features

- The comparison comes from the asv-spyglass of the airspeed-velocity project.

## [1.0.1](https://github.com/HaoZeke/asv-perch/releases/tag/v1.0.1) - 2026-02-23

### Bugfixes

- `preserve-paths` copies a folder without nesting it in itself.

## [1.0.0](https://github.com/HaoZeke/asv-perch/releases/tag/v1.0.0) - 2026-02-22

First release.
