Changelog
=========

Release notes are collected with `towncrier <https://towncrier.readthedocs.io/en/stable/>`_.
Fragments live in ``changelog.d/``. ``towncrier.toml`` does not store a version.
``scripts/towncrier_build.sh`` reads ``package.json`` and passes ``--version``
(https://towncrier.readthedocs.io/en/stable/tutorial.html#detecting-version).

The link below is generated with `cog <https://cog.readthedocs.io/en/latest/>`_.

.. [[[cog
   import pathlib
   import sys
   import cog
   root = pathlib.Path("package.json").resolve().parent
   sys.path.insert(0, str(root / "scripts"))
   from project_version import changelog_cog_output, read_version
   version = read_version(root / "package.json")
   cog.out(changelog_cog_output(version))

.. ]]]

Current release: `1.3.0 <https://github.com/HaoZeke/asv-perch/releases/tag/v1.3.0>`_.

.. [[[end]]]

.. towncrier release notes start

asv-perch 1.3.0 (2026-12-17)
----------------------------

Features
~~~~~~~~

- Compare comments render ``asv compare --format json`` when this asv advertises it, including memory units and a ratio that is not called unchanged when significance is missing.
- ``latex-table`` writes a booktabs table when ``asv compare`` accepts ``--format=latex``.
- Add ``comment-mode: artifact``. The action writes the comparison markdown to a file, exposes that path as ``comment-body-path``, and does not call the GitHub API.

Bugfixes
~~~~~~~~

- Contender benchmarks run one after another. Concurrent timing runs on one runner perturb each other.
- Result files are chosen by the JSON ``commit_hash``, not an 8-character filename prefix. An ``~aa`` copy is ignored when the real result for that commit is present.
- Compare-many environment notes include every contender.
- ``benchmark-command`` warns when it uses ``--quick`` or ``-q``, because one sample is not a significance test.
- ``asv-spyglass-ref`` defaults to ``v0.3.1``.

Improved Documentation
~~~~~~~~~~~~~~~~~~~~~~

- The project version is stored in one field. The readme badge and changelog link are generated from it, and the docs config reads it at build time.

