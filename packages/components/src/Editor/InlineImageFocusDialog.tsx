import React, { useState } from "react";
import { gql, useQuery } from "@apollo/client";
import Typography from "@mui/material/Typography";
import EditDialog from "../EditDialog";
import ImageFocusEditor from "../FileManager/Forms/ImageFocusEditor";
import type { ImageFocalPoint } from "../FileManager/global";

const BANK_FOCUS = gql`
  query InlineImageBankFocus($paths: [String!]!) {
    publicImageFocusPoints(paths: $paths) { path focal_point { x y } }
  }
`;

function publicImagePath(src: string) {
  try {
    const url = new URL(src);
    if (url.protocol === "https:" && !url.username && !url.password && !url.port &&
        ["vofront-files.vo-college.se", "vofront-files-local.vo-college.se"].includes(url.hostname))
      return decodeURIComponent(url.pathname.slice(1));
  } catch { /* Relative or external images have no image-bank reference. */ }
}

const legacyPositions: Record<string, ImageFocalPoint> = {
  "position-center": { x: 0.5, y: 0.5 }, "position-left": { x: 0, y: 0.5 },
  "position-right": { x: 1, y: 0.5 }, "position-top": { x: 0.5, y: 0 },
  "position-bottom": { x: 0.5, y: 1 },
};

function readInlineFocus(image: HTMLImageElement): ImageFocalPoint | null {
  const saved = image.getAttribute("data-vo-focus");
  if (saved === "inherit") return null;
  const match = /^(100|[1-9]?\d),(100|[1-9]?\d)$/.exec(saved || "");
  if (match) return { x: Number(match[1]) / 100, y: Number(match[2]) / 100 };
  // Older authored directions are manual placement choices too.
  const legacy = Object.keys(legacyPositions).reverse().find(name => image.classList.contains(name));
  return legacy ? legacyPositions[legacy] : null;
}

type Props = {
  image: HTMLImageElement;
  onClose: () => void;
  onApply: (point: ImageFocalPoint | null) => void;
};

export default function InlineImageFocusDialog({ image, onClose, onApply }: Props) {
  const [point, setPoint] = useState(() => readInlineFocus(image));
  const [changed, setChanged] = useState(false);
  const path = publicImagePath(image.src);
  const { data, loading, error } = useQuery(BANK_FOCUS, {
    variables: { paths: path ? [path] : [] }, skip: !path, fetchPolicy: "no-cache",
  });
  const crop = /(?:^|\s)(landscape|square|portrait)-(?:half|small)(?:\s|$)/.exec(image.className)?.[1];
  const ratio = crop === "square" ? 1 : crop === "portrait" ? 220 / 300 : 392 / 220;
  const bankPoint = data?.publicImageFocusPoints?.[0]?.focal_point ?? null;

  return <EditDialog open title="Bildens fokus i brödtexten" onCancel={onClose}
    confirmButtonLabel="Använd" saveDisabled={!changed} onConfirm={() => onApply(point)}>
    <Typography variant="body2" sx={{ mb: 2 }}>
      {crop ? "Valet gäller bara den här bilden i brödtexten." :
        "Hela bilden visas i det här formatet. Fokuspunkten används om du väljer ett beskuret bildformat."}
    </Typography>
    {loading && <Typography role="status">Hämtar bildbankens fokuspunkt…</Typography>}
    {error && <Typography role="status">Bildbankens fokuspunkt kunde inte hämtas.</Typography>}
    <ImageFocusEditor src={image.src} title={image.alt} point={point} onChange={next => { setPoint(next); setChanged(true); }}
      inheritedPoint={bankPoint} previewFormats={crop ? [{ title: "Bild i brödtexten", ratio }] : undefined} />
  </EditDialog>;
}
