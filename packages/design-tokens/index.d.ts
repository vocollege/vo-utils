export declare const fontFamily: string;
export declare const uiFontFamily: string;

type Shades = Readonly<Record<"lighter" | "light" | "main" | "dark" | "darker", string>>;

export declare const colors: {
  readonly blue: Shades;
  readonly green: Shades & { readonly extra: string };
  readonly grey: Readonly<Record<100 | 300 | 700, string>>;
  readonly text: string;
  readonly white: string;
  readonly custom: Readonly<Record<
    "orangeLighter" | "orangeLight" | "orange" | "wineRedLight" | "wineRed" | "lilaLight" | "lila",
    string
  >>;
};
