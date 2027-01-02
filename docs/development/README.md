# Development

Maintainer and contributor documentation for working on the Mapsight monorepo.

| Document                                            | About                                                |
| --------------------------------------------------- | ---------------------------------------------------- |
| [Code of Conduct](../../CODE_OF_CONDUCT.md)         | Community standards (Contributor Covenant 3.0)       |
| [Contributing](CONTRIBUTING.md)                     | PR workflow, ADRs, documentation, releases           |
| [Standards](STANDARDS.md)                           | Toolchain, testing, checks                           |
| [Linked host apps](LINKED_HOST_APPS.md)             | Local `link:` hosts, Vite/Sass, worktree hygiene     |
| [npm Trusted Publishing](NPM_TRUSTED_PUBLISHING.md) | New package npm release setup                        |
| [Demo deployments](PREVIEW_DEPLOYMENTS.md)          | Automatic PR previews, cleanup, and deployment setup |

[Feature-list selection subscriptions](FEATURE_LIST_SELECTION_PERFORMANCE.md) documents the bounded row-render fix and controlled local measurements.

[Feature-list view subscriptions](FEATURE_LIST_VIEW_SUBSCRIPTIONS.md) describes shared view observations, compatibility and callback measurements.

[Combined-source observation](COMBINED_SOURCE_OBSERVATION.md) explains equal-replacement comparison caching and its regression coverage.

[Feature-source V8 heap calibration and eviction design notes](FEATURE_SOURCE_EVICTION_AND_HEAP.md) summarizes measured V8 retained heap vs flat multipliers, GDSF eviction with 80% hysteresis, and the transitive protection graph.
