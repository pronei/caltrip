import { useState } from "react";
import type { PanePhoto as Photo } from "../lib/stationPane";
import s from "./PanePhoto.module.css";

/**
 * The station, edge to edge at the top of its pane, with its credit over the lower left. Its place is kept while it
 * comes; one that can't be had takes its place with it.
 */
export function PanePhoto({ photo }: { photo: Photo }) {
  const [state, setState] = useState<"coming" | "here" | "gone">("coming");
  if (state === "gone") return null;
  return (
    <figure className={s.photo}>
      <img src={photo.src} alt={photo.alt} width={960} height={540} loading="lazy" decoding="async" data-here={state === "here" || undefined} onLoad={() => setState("here")} onError={() => setState("gone")} />
      <figcaption>
        Photo: <a href={photo.page} rel="external noreferrer">{photo.by}</a> · {photo.licenceUrl ? <a href={photo.licenceUrl} rel="license external noreferrer">{photo.licence}</a> : photo.licence}{photo.year ? `, ${photo.year}` : ""} · Wikimedia Commons · cropped
      </figcaption>
    </figure>
  );
}
