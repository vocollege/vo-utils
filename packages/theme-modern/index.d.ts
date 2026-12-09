import type { Theme, ThemeOptions } from "@mui/material/styles";
import type { colors } from "@vocollege/design-tokens";

declare module "@mui/material/styles" {
  interface Palette { custom: typeof colors.custom }
  interface PaletteOptions { custom?: typeof colors.custom }
  interface PaletteColor { lighter?: string; darker?: string; extra?: string }
  interface SimplePaletteColorOptions { lighter?: string; darker?: string; extra?: string }
}

export declare function createVoTheme(options?: {
  typography?: Exclude<ThemeOptions["typography"], Function>;
  focusVisible?: ThemeOptions["focusVisible"];
}): Theme;
