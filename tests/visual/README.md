# Preview screenshots

These Playwright tests are ready for reference screenshots. Generate them explicitly in the
same operating system and browser environment used for comparison, inspect the images, and
commit the approved files.

```sh
pnpm exec playwright install chromium
pnpm exec playwright test --update-snapshots
pnpm exec playwright test
```

Once the references have been reviewed, add `"health:visual": "playwright test"` to
package.json to enable RepNix's visual regression provider. The UI design audit already runs
through `pnpm health` without screenshot baselines. Screenshot baselines are never updated by
that audit.

## Package snapshots

CI installs the integrity-locked tarballs in `vendor/` without sibling checkouts.
The snapshots contain the current pilot changes. Once releases are available, replace
the file dependencies with published versions and refresh the lockfile.

To refresh a snapshot before release, install dependencies in the sibling source
repositories, then run `pnpm vendor:ui-preview <new-snapshot-number>`.
The script builds and packs both projects and records their source revisions and
SHA-256 hashes in `vendor/manifest.json`. Run `pnpm install --no-frozen-lockfile`,
review the changes and remove superseded tarballs. The manifest marks snapshots
built from uncommitted source changes as dirty.

The design audit compares `ui-preview.baseline.json` on every run. To review an
intentional design change, run `pnpm exec ui-preview record --write`, inspect the
diff and commit the approved baseline. Use the CI browser and OS when recording.
