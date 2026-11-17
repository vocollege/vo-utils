---
name: develop-vo-utils-packages
description: Build, change, locally link, validate, version, or release the shared @vocollege/app, @vocollege/components, and @vocollege/theme npm packages. Use for yalc workflows, shared-package bugs, dependency upgrades, exports, component APIs, authentication/configuration utilities, themes, or changes that must propagate from vo-utils into VO consumer applications.
---

# Develop VO Utils Packages

Read `../../../AGENTS.md` before acting. Read `../../url-map.md` when changing
runtime configuration, service URLs, asset URLs, or URL composition.

## Select the package

- Change `packages/app` for authentication, runtime configuration, API clients,
  i18n, and application utilities.
- Change `packages/components` for reusable React/MUI components and forms.
- Change `packages/theme` for tokens, shared styles, fonts, and visual assets.
- Inspect dependencies between packages before choosing validation consumers;
  components depend on app and theme contracts.

## Develop locally

1. Inspect every consumer of the changed export or behavior with `rg`.
2. Make the smallest backward-compatible change and update public typings.
3. From the repository root run `./build.sh <app|components|theme>`. The script
   builds that package and runs `yalc push --replace --sig`.
4. In each affected consumer run `yalc add @vocollege/<package>` once. Use
   `yalc update @vocollege/<package>` if an existing consumer does not refresh.
5. Restart the consumer development server. Verify the effective files in
   `.yalc/@vocollege/<package>` or `node_modules/@vocollege/<package>`.
6. Run the package build and each affected consumer's build/tests and smoke
   tests. Validate all consumers when changing shared contracts.

## Release

Treat yalc as local development only. Do not publish without explicit user
authorization.

1. Remove local yalc substitutions from release inputs and inspect manifest and
   lockfile diffs.
2. Increment the affected package version deliberately.
3. Build and publish from that package directory with
   `npm publish --access public` only when authorized.
4. Install the published version in each consumer using its package manager.
5. Commit the consumer manifest and package lock together and rebuild it.

Never commit `.yalc/`, local `file:` substitutions, or accidental yalc lockfile
changes.
