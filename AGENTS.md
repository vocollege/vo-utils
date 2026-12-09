# AGENT Guide - vo-utils

## Role-Based Permissions
Before changing authorization or introducing permissions, read
[the shared permission workflow](../vo-app/docs/permissions.md). It identifies the owning
catalogues, preserves administratively managed role assignments, and distinguishes
the current non-idempotent seeders from the proposed repeatable provisioning flow.
Add permissions to the owning complete catalogue. The current complete seeders
must be made idempotent before they can be safely rerun.

## Project Purpose
`vo-utils` contains shared npm packages used by VO-College frontend projects.

Packages in this repository:
- `packages/app`: shared logic (for example authentication and app-level utilities)
- `packages/components`: shared React UI components (for example forms/buttons)
- `packages/theme`: existing MUI 5 theme
- `packages/design-tokens`: framework-independent brand values
- `packages/theme-modern`: MUI 9 prerelease of `@vocollege/theme`

For `design-tokens` and `theme-modern`, use the isolated `npm pack` workflow in [README.md](README.md#shared-design-packages). The yalc build instructions below apply to the legacy packages.

## Build and Local yalc Workflow
`build.sh` builds one package and, after a successful build, runs
`yalc push --replace --sig`. It does not build all packages from the repository
root without an argument.

From the `vo-utils` root, build and push the affected package:

```sh
./build.sh app
./build.sh components
./build.sh theme
```

Alternatively, from an individual package directory:

```sh
npm run build
yalc push --replace --sig
```

In a consumer (`vo-admin`, `vo-app`, `vo-cert`, `vo-front`, `vo-pages`, or
`vo-validig`), add a package to the local yalc workflow once:

```sh
yalc add @vocollege/components
```

Replace the package name with `@vocollege/app` or `@vocollege/theme` as needed.
Subsequent successful `./build.sh <package>` runs push the new build to consumers
registered by yalc. If a consumer does not pick it up, run
`yalc update <package-name>` there, then restart its development server. Verify
the installed code under `.yalc/@vocollege/<package>` or
`node_modules/@vocollege/<package>` rather than assuming the source checkout is
what the application executes.

`.yalc/` and `yalc.lock` are local development artifacts and must remain
uncommitted. Before a normal dependency install or release build, remove local
yalc substitutions with `yalc remove <package-name>` and confirm that
`package.json` and the committed package lock resolve a registry version.

## Registry Publishing

Local yalc pushes are not deployments. To release a shared change:

1. Update the affected package version in its `package.json`.
2. Build and validate it through yalc in every affected consumer.
3. From the affected package directory, publish with
   `npm publish --access public` only when explicitly authorized.
4. Update/install the published version in each affected consumer with that
   project's package manager, commit its manifest and lockfile, and build/test
   the consumer.

Never publish merely as a side effect of fixing or testing a consumer.

## Dependency/Compatibility Rules
- `components` depends on theme and app-level contracts.
- Keep peer dependencies aligned with consumer expectations (`vo-admin`, `vo-validig`, etc).
- Avoid unnecessary major dependency shifts unless explicitly requested.

## Recommended Change Process
1. Implement changes in the correct package scope.
2. Build and push the changed package with `./build.sh <package>`.
3. Add/update it through yalc in each affected consumer.
4. Link/update in consumer app(s) and verify usage.
5. Only then publish to npm if required.

## Code Conventions For Agents
- Keep shared APIs stable and backwards compatible where possible.
- Prefer additive exports over breaking renames/removals.
- Update typings when changing public component/utility APIs.
- Keep package boundaries clear; avoid circular dependencies.

## Validation Checklist
After non-trivial shared changes:
1. Build changed package(s).
2. Validate usage in at least one consumer app (commonly `vo-admin`).
3. Confirm no regression in package dist output.

## Focused Guidance
- [Package URL and configuration contracts](.agents/url-map.md)
