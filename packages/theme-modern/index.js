import { alpha, createTheme } from "@mui/material/styles";
import { colors, uiFontFamily } from "@vocollege/design-tokens";

export function createVoTheme({ typography, focusVisible } = {}) {
  return createTheme({
    cssVariables: true,
    palette: {
      primary: { ...colors.blue, contrastText: colors.white },
      secondary: { ...colors.green, contrastText: colors.white },
      warning: { lighter: colors.custom.orangeLighter, light: colors.custom.orangeLight, main: colors.custom.orange },
      success: { main: colors.green.darker, contrastText: colors.white },
      text: { primary: colors.text },
      grey: colors.grey,
      custom: colors.custom,
    },
    typography: {
      fontFamily: uiFontFamily,
      button: { textTransform: "none", fontWeight: 600 },
      ...typography,
    },
    shape: { borderRadius: 0 },
    focusVisible: focusVisible ?? { outline: `3px solid ${colors.custom.wineRed}`, outlineOffset: 5 },
    components: {
      MuiButton: { defaultProps: { disableElevation: true } },
      MuiTextField: { defaultProps: { variant: "filled" } },
      MuiFilledInput: {
        defaultProps: { disableUnderline: true },
        styleOverrides: {
          root: ({ theme }) => ({
            border: `1px solid ${theme.palette.grey[300]}`,
            borderRadius: theme.spacing(1),
            backgroundColor: theme.palette.grey[100],
            transition: theme.transitions.create(["border-color", "box-shadow"]),
            "&:hover:not(.Mui-disabled), &.Mui-focused": { backgroundColor: theme.palette.background.paper },
            "&.Mui-focused": {
              // The field's box shadow already marks focus. InputBase adds a second outline.
              "@media (forced-colors: none)": { outline: "none" },
              borderColor: theme.palette.primary.main,
              boxShadow: `0 0 0 2px ${alpha(theme.palette.primary.main, 0.25)}`,
            },
            "&.Mui-error": { borderColor: theme.palette.error.dark },
            "&.Mui-focused.Mui-error": { boxShadow: `0 0 0 2px ${alpha(theme.palette.error.dark, 0.25)}` },
          }),
        },
      },
      MuiInputLabel: {
        styleOverrides: {
          filled: {
            lineHeight: 1.2,
            marginTop: 2,
            maxWidth: "calc(100% - 24px)",
            "&.Mui-focused:not(.Mui-error, .Mui-disabled)": { color: "#1976d2" },
          },
        },
      },
    },
  });
}
