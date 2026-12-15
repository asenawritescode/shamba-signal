# Contributing

## Feature branch workflow

Keep `main` releasable. Make changes on a feature branch, push that branch, and merge through a pull request rather than pushing feature work directly to `main`.

```sh
git switch main
git pull --ff-only
git switch -c feature/short-description
# make and commit your changes
git push -u origin feature/short-description
```

Open a pull request from the feature branch into `main`. Include a summary, screenshots for UI changes, and notes about data sources. After review and merge, update local `main` before starting the next feature branch.

Never commit `.env`, API keys, credentials, or private farmer/KADIC/KIAMIS data. Do not add synthetic or placeholder data values; show missing data as missing. Document public dataset attribution and licensing.
