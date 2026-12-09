# vo-utils

## Shared design packages

| Directory | Package | Consumer |
| --- | --- | --- |
| `packages/design-tokens` | `@vocollege/design-tokens@1.1.0` | Framework-independent ESM and TypeScript exports for brand colors and the font stack |
| `packages/theme-modern` | `@vocollege/theme@2.0.0-next.5` | MUI 9 and React 19, first used by vo-front2 |
| `packages/theme` | `@vocollege/theme@0.0.35` | Existing MUI 5 and React 18 sites |

Import `@vocollege/theme/fonts.css` once in the application entry point to serve the bundled Lato and Roboto fonts. The tokens `fontFamily` and `uiFontFamily` provide the body and interface stacks.

The new packages ship ESM and TypeScript declarations directly. Run these commands from the vo-utils root to pack local tarballs for vo-front2:

```sh
npm pack ./packages/design-tokens --pack-destination ../vo-front2/vendor
npm pack ./packages/theme-modern --pack-destination ../vo-front2/vendor
```

Use a new package version and update vo-front2's local file dependencies and Yarn lock when a tarball changes. Use this isolated packing workflow for the MUI 9 theme: it shares its npm name with the MUI 5 theme, so a yalc push can replace the installed theme in other local projects. The MUI 9 package sets the npm dist-tag to `next` for a future explicit prerelease.

## Legacy package builds
Run the build.sh script in root from either package folder or specify which package to build(```./build.sh app```). 

## Commands
YALC
```npm run build && yalc push --replace --sig```

NPM
```npm publish --access public```
