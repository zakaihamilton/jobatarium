# Preview screenshots

Playwright compares committed references for desktop light and mobile dark. CI uses
`mcr.microsoft.com/playwright:v1.65.1-noble`. Generate updates in that same image with
Playwright 1.65.1, inspect the images, and commit approved files. Tests never update
references by default.

```sh
pnpm exec playwright test --update-snapshots=all
pnpm health:visual
```

Run the commands above inside the pinned Linux image to match CI. RepNix runs
`health:visual` and the UI design audit through `pnpm health`. Browser checks run
serially because both start the preview server on the same port.

## Published packages

CI installs the pinned `ui-preview-kit` and `repnix` releases from npm using the
lockfile. Update the dependencies and lockfile together when adopting new releases.

The design audit compares `ui-preview.baseline.json` on every run. To review an
intentional design change, run `pnpm exec ui-preview record --write`, inspect the
diff and commit the approved baseline. Use the CI browser and OS when recording.
