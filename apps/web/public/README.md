# Public Web assets

Static files served verbatim from the site root by Next.js.

The `catalog/` child directory is the same-origin runtime delivery location for
verified offline reference catalogs. Generated catalog files stay outside Git.

## Rules

- Use stable, lowercase, descriptive filenames.
- Optimize images and other large assets before committing them.
- Never store secrets, source files, private health data, or downloadable dumps.
- Prefer imported assets when hashing and build-time optimization are required.
- Verify licensing and update `THIRD_PARTY_NOTICES.md` when attribution is needed.

[Nutrixx Web](../README.md) · [Nutrixx brand assets](brand/README.md) · [Local catalog artifacts](catalog/README.md) · [Solver assets](solver-assets/README.md)
