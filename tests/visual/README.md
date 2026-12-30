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

## Published packages

CI installs the pinned `ui-preview-kit` and `repnix` releases from npm using the
lockfile. Update the dependencies and lockfile together when adopting new releases.

The design audit compares `ui-preview.baseline.json` on every run. To review an
intentional design change, run `pnpm exec ui-preview record --write`, inspect the
diff and commit the approved baseline. Use the CI browser and OS when recording.
