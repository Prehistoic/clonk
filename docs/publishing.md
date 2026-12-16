# Publishing to npm

clonk is published with npm **trusted publishing**: the release workflow proves its identity to npm
with a short-lived OpenID Connect token, so no npm token is stored in GitHub. Versions published
this way carry a provenance statement that links the package to the commit and workflow that built
it.

## One-time setup

The package is published under your scope as `@prehistoic/clonk` (npm refused the unscoped name
`clonk` as too similar to existing packages). The command it installs is still `clonk`.

npm can only attach a trusted publisher to a package that already exists, so the first version is
published by hand.

1. **Publish the first version yourself**, from a clean checkout of a release tag:

   ```sh
   git switch --detach v<version>
   npm ci && npm run build
   npm login
   npm publish --access public
   ```

   Use two-factor authentication on the account. (For later versions you can stage from your
   machine instead: `npm stage publish --access public`, then approve it as below.)

2. **Add the trusted publisher** on npmjs.com: package `@prehistoic/clonk` → Settings → Trusted publisher →
   GitHub Actions, with

   - Organization or user: `Prehistoic`
   - Repository: `clonk`
   - Workflow filename: `release.yml`
   - Environment: (leave empty)
   - Allowed commands: **stage publish** only (the CLI equivalent is
     `npm trust github ... --allow-stage-publish`), not direct publish

3. **Switch the workflow on**: in the repository, Settings → Secrets and variables → Actions →
   Variables, add `NPM_PUBLISH` = `true`.

4. Optional, once it works: on npmjs.com, package Settings → Publishing access, choose "Require
   two-factor authentication and disallow tokens", so only trusted publishing can publish.

## What happens on each release

After the GitHub release is published, the `npm` job in `release.yml` builds the package and runs
`npm stage publish --provenance`. The package is **staged**, not public: nobody can install it
until you approve it with two-factor authentication.

```sh
npm stage list @prehistoic/clonk          # find the stage id
npm stage download <stage-id>             # optional: inspect the tarball
npm stage approve <stage-id>              # publishes it (asks for 2FA)
npm stage reject <stage-id>               # or discard it
```

The job skips staging if that version is already published. Staged versions share the version
number with published ones, so a version that is staged must be approved or rejected before it can
be staged again.
