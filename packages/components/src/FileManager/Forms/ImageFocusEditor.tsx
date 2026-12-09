import React, { useEffect, useState } from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import { ImageFocalPoint } from "../global";

const center = { x: 0.5, y: 0.5 };
const formats = [
  { title: "Nyhetskort", ratio: 506 / 286 },
  { title: "Kontaktporträtt", ratio: 1 },
  { title: "Bred toppbild", ratio: 3 },
];

const clamp = (n: number) => Math.min(1, Math.max(0, n));

function previewPosition(sourceRatio: number, ratio: number, point: ImageFocalPoint) {
  // CSS positions use the excess image size as their coordinate space.
  const position = (coordinate: number, visible: number) =>
    visible >= 1 ? 50 : 100 * clamp((coordinate - visible / 2) / (1 - visible));
  return `${position(point.x, ratio / sourceRatio)}% ${position(point.y, sourceRatio / ratio)}%`;
}

interface Props {
  file?: File;
  src?: string;
  title: string;
  point?: ImageFocalPoint | null;
  previewFormats?: { title: string; ratio: number }[];
  inheritedPoint?: ImageFocalPoint | null;
  onChange: (point: ImageFocalPoint | null) => void;
}

export default function ImageFocusEditor({ file, src, title, point, inheritedPoint, previewFormats = formats, onChange }: Props) {
  const [localUrl, setLocalUrl] = useState("");
  useEffect(() => {
    if (!file) {
      setLocalUrl("");
      return;
    }
    const url = URL.createObjectURL(file);
    setLocalUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const url = file ? localUrl : src;
  const [loaded, setLoaded] = useState({ url: "", ratio: 1 });
  const [failed, setFailed] = useState("");
  const placement = inheritedPoint !== undefined;
  const focus = point || inheritedPoint || center;
  const ready = url && url === loaded.url;
  const move = (x: number, y: number) =>
    onChange({ x: Math.round(clamp(x) * 100) / 100, y: Math.round(clamp(y) * 100) / 100 });

  return (
    <Box component="section" sx={{ borderTop: 1, borderColor: "divider", pt: 2 }}>
      <Typography component="h3" variant="h6">{placement ? "Fokuspunkt för den här bilden i innehållet" : "Bildens fokuspunkt"}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        {placement && "Ändringen gäller bara här. "}Klicka på det motiv som ska synas vid beskärning. Du kan också flytta punkten med piltangenterna.
      </Typography>
      {url && (
        <Box sx={{ bgcolor: "grey.100", display: "flex", justifyContent: "center", p: 1 }}>
          <Box component="button" type="button" aria-label="Välj fokuspunkt på bilden"
            disabled={!ready} sx={{ position: "relative", display: "block", maxWidth: "100%", p: 0,
              border: 0, bgcolor: "transparent", cursor: "crosshair", overflow: "hidden",
              "&:focus-visible": { outline: "3px solid", outlineColor: "primary.main" } }}
            onClick={(event) => {
              if (event.detail === 0) { move(focus.x, focus.y); return; }
              const rect = event.currentTarget.getBoundingClientRect();
              move((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height);
            }}
            onKeyDown={(event) => {
              const step = event.shiftKey ? 0.1 : 0.01;
              const offsets: Record<string, [number, number]> = {
                ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
              };
              const offset = offsets[event.key];
              if (!offset) return;
              event.preventDefault();
              move(focus.x + offset[0], focus.y + offset[1]);
            }}>
            <Box component="img" src={url} alt={title} draggable={false}
              sx={{ display: "block", width: "auto", height: "auto", maxWidth: "100%", maxHeight: 270 }}
              onLoad={(event) => {
                const img = event.currentTarget;
                setLoaded({ url, ratio: img.naturalWidth / img.naturalHeight });
                setFailed("");
              }}
              onError={() => { setFailed(url); setLoaded({ url: "", ratio: 1 }); }} />
            {ready && <Box aria-hidden sx={{ position: "absolute", top: `${focus.y * 100}%`, left: `${focus.x * 100}%`,
              transform: "translate(-50%, -50%)", pointerEvents: "none", width: 24, height: 24, borderRadius: "50%",
              border: "3px solid white", bgcolor: "rgba(0,0,0,.2)", boxShadow: "0 0 0 2px #17445b",
              "&::after": { content: '""', position: "absolute", inset: "8px", borderRadius: "50%", bgcolor: "white" } }} />}
          </Box>
        </Box>
      )}
      {url && failed === url && <Typography role="status" variant="body2">Originalbilden kunde inte visas.</Typography>}
      {(ready || point) && (
        <Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", my: 1 }}>
          <Typography variant="caption" aria-live="polite">
            {point ? `Fokuspunkt: ${Math.round(point.x * 100)} % från vänster, ${Math.round(point.y * 100)} % uppifrån` : placement ? "Använder bildbankens fokuspunkt" : "Automatisk centrering"}
          </Typography>
          <Button size="small" disabled={!point} onClick={() => onChange(null)}>{placement ? "Använd bildbankens fokuspunkt" : "Återställ"}</Button>
        </Box>
      )}
      {ready && <>
        <Typography component="h4" variant="subtitle2" sx={{ mb: 1 }}>Förhandsvisning</Typography>
        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(115px, 100%), 1fr))", gap: 1.5 }}>
          {previewFormats.map(({ title: label, ratio }) => (
            <Box component="figure" key={label} sx={{ m: 0 }}>
              <Box component="img" src={url} alt="" sx={{ display: "block", width: "100%", aspectRatio: String(ratio),
                objectFit: "cover", objectPosition: previewPosition(loaded.ratio, ratio, focus) }} />
              <Typography component="figcaption" variant="caption">{label}</Typography>
            </Box>
          ))}
        </Box>
      </>}
    </Box>
  );
}
