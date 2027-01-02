# SBOM and Dependency Inventory

Mapsight provides a repeatable, zero-external-dependency workflow for generating Software Bills of Materials (SBOMs) in
both **CycloneDX** and **SPDX** formats alongside a procurement-ready license and risk inventory.

For repository-level licensing, trademark rules, and third-party asset notices, see [Licensing](LICENSING.md),
[REUSE.toml](../REUSE.toml), and [Trademark policy](TRADEMARK.md).

---

## Quick start

Run from the repository root after `pnpm install --frozen-lockfile`:

```bash
# Generate CycloneDX, SPDX, license reports, and SHA-256 manifest in artifacts/sbom/
pnpm run sbom:generate

# Verify schemas, manifest integrity, and pinned license policy (re-generates by default)
pnpm run sbom:check

# Verify previously generated artifacts plus byte-for-byte determinism
pnpm run sbom:check -- --existing --verify-determinism
```

Pin a custom UTC timestamp with `SOURCE_DATE_EPOCH` (Unix seconds) or `--timestamp`:

```bash
SOURCE_DATE_EPOCH=1767312000 pnpm run sbom:generate
```

When neither `SOURCE_DATE_EPOCH` nor `--timestamp` is supplied, the generator uses the UTC commit timestamp of `HEAD`
so repeated runs on the same commit remain byte-for-byte reproducible.

---

## Artifact layout

Generated files are written to `artifacts/sbom/` (gitignored):

| File                  | Format                    | Scope                                                                                       |
| --------------------- | ------------------------- | ------------------------------------------------------------------------------------------- |
| `bom.cdx.json`        | CycloneDX 1.7 JSON        | Full workspace lockfile graph                                                               |
| `bom.spdx.json`       | SPDX 2.3 JSON             | Full workspace lockfile graph                                                               |
| `bom.prod.cdx.json`   | CycloneDX 1.7 JSON        | Production & optional dependencies (`--prod`)                                               |
| `bom.prod.spdx.json`  | SPDX 2.3 JSON             | Production & optional dependencies (`--prod`)                                               |
| `license-report.json` | JSON (`schemaVersion: 1`) | Installed dependencies separated by `prod` vs `dev`, unique license counts, policy findings |
| `license-report.md`   | Markdown                  | Procurement-ready summary of policy status, license counts, and flagged dependencies        |
| `manifest.json`       | JSON (`schemaVersion: 1`) | Artifact SHA-256 checksums, byte sizes, pinned pnpm version, and schema versions            |

Local host filesystem paths are never written into `license-report.json` or `license-report.md`.

---

## How repeatable generation works

The generator (`scripts/sbom-inventory.mts`) invokes the pinned `pnpm` version (`packageManager` in root `package.json`,
currently `pnpm@11.1.2`):

1. **Native SBOM generation:** Runs `pnpm sbom --sbom-format cyclonedx` and `pnpm sbom --sbom-format spdx` (both full
   and `--prod`) for store-enriched component metadata (licenses, descriptions, homepage/VCS URLs, SHA-512 hashes).
2. **Deterministic dependency graph:** Combines store-enriched metadata with the synchronous `--lockfile-only` output so
   dependency edges and SPDX relationships do not vary with concurrent store I/O timing.
3. **Canonical normalization:**
    - Sorts components, packages, dependency edges, relationships, licenses, and external references lexicographically.
    - Assigns traversal-independent `SPDXID` values derived from each package `purl` instead of list indices.
    - Derives CycloneDX `serialNumber` (RFC 4122 UUIDv5) and SPDX `documentNamespace` deterministically from the
      canonical document content hash.
    - Sets `metadata.timestamp` / `creationInfo.created` from `--timestamp`, `SOURCE_DATE_EPOCH`, or the `HEAD` commit
      timestamp.
4. **License inventory:** Runs `pnpm licenses list --json --prod`, `--dev`, and full workspace views to cleanly separate
   production dependencies from dev-only dependencies.

---

## License policy and flagging

`scripts/sbom-inventory.mts` parses SPDX license expressions (`AND`, `OR`, `WITH`, parentheses) and classifies every
installed dependency against a pinned policy (`DEFAULT_LICENSE_POLICY`):

| Tier                              | Examples                                                                                                                        | `sbom:check` result                                                             |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| **Allowed permissive**            | `MIT`, `ISC`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `0BSD`, `BlueOak-1.0.0`, `CC0-1.0`, `Zlib`, `PSF-2.0`, `Python-2.0` | Pass                                                                            |
| **Allowed attribution**           | `CC-BY-3.0`, `CC-BY-4.0`                                                                                                        | Pass (listed under _Attribution-Notice Dependencies_)                           |
| **Reviewed weak copyleft**        | Pinned package exceptions (e.g. `LGPL-3.0-or-later` / `MPL-2.0` build or audit tools not shipped in browser bundles)            | Pass (always listed under _Reviewed Weak-Copyleft Dependencies_ with rationale) |
| **Unreviewed weak copyleft**      | Any `LGPL-*`, `MPL-*`, `EPL-*`, `CDDL-*`, or `CPL-*` package not in the pinned exception list                                   | **Fail (exit code 1)**                                                          |
| **Strong copyleft**               | `GPL-*`, `AGPL-*`, `SSPL-*`, `EUPL-*`, `OSL-*`, `CPAL-*`, `RPL-*`, `Sleepycat`                                                  | **Fail (exit code 1)**                                                          |
| **Unknown, missing, or unlisted** | Empty, `UNKNOWN`, `UNLICENSED`, `NOASSERTION`, `SEE LICENSE IN …`, or any SPDX ID outside the pinned lists                      | **Fail (exit code 1)**                                                          |

For disjunctive dual licenses (`A OR B`), the policy evaluates the lowest-risk branch a consumer may elect (for example,
`(MIT OR WTFPL)` resolves via `MIT`). For conjunctive licenses (`A AND B`), all clauses must be satisfied and the
strictest tier governs (for example, `(MIT AND GPL-3.0-only)` fails as strong copyleft).

### Uninstalled platform-optional lockfile entries

`pnpm-lock.yaml` records optional native binary packages for every OS/CPU architecture (such as `win32`, `darwin`, or
`arm64` binaries when running on Linux `x64`). Because `pnpm` only downloads optional packages matching the current
host into the store, non-host optional entries appear in the lockfile SBOMs without store-read license metadata. The
report counts these entries transparently under _Uninstalled Platform-Optional Lockfile Entries_ without guessing or
fabricating their licenses.

### Updating a weak-copyleft exception

When a new weak-copyleft dependency is introduced intentionally (for example, a build-time or CLI audit tool):

1. Inspect why it entered the graph (`pnpm why -r <package>`).
2. Confirm whether it ships in published browser bundles or stays build/server/CLI-only.
3. Add a targeted entry with a clear rationale to `DEFAULT_LICENSE_POLICY.reviewedWeakCopyleftPackages` in
   `scripts/sbom-inventory.mts` and document the decision in the pull request.

---

## CI workflow

[`.github/workflows/sbom.yml`](../.github/workflows/sbom.yml) runs with read-only permissions (`contents: read`) on:

- Manual runs (`workflow_dispatch`)
- Published GitHub Releases (`release: [published]`)
- Pushes to `main` and pull requests that modify `pnpm-lock.yaml`, workspace manifests, `scripts/sbom-inventory.mts`, or
  the workflow file itself

Each run generates `artifacts/sbom/`, publishes `license-report.md` to the GitHub Actions job summary, uploads the
complete artifact bundle (`sbom-and-license-inventory`, 30-day retention), and enforces
`pnpm run sbom:check -- --existing --verify-determinism`.

---

## Related

- [Licensing](LICENSING.md) — public framework MIT scope and file-level exceptions
- [Trademark policy](TRADEMARK.md) — Mapsight name and logo rules
- `scripts/check-package-licenses.mts` — verifies that every publishable workspace package declares `MIT` and ships a
  `LICENSE` file (`pnpm run check:package-licenses`)
