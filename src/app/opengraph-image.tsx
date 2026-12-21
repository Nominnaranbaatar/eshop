import { ImageResponse } from "next/og";
import { STORE_NAME, STORE_TAGLINE } from "@/lib/config";

/** Site-wide share image (used until a page sets its own, e.g. a product photo). Latin text only: the built-in font has no Cyrillic. */
export const alt = `${STORE_NAME} — ${STORE_TAGLINE}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 96px",
          background: "#f6f2ec",
          color: "#3b2f27",
        }}
      >
        <div style={{ display: "flex", width: 96, height: 96, borderRadius: 22, background: "#3b2f27", marginBottom: 40 }} />
        <div style={{ fontSize: 120, fontStyle: "italic", letterSpacing: -3 }}>{STORE_NAME}</div>
        <div style={{ fontSize: 44, color: "#7b6e63", marginTop: 12 }}>{STORE_TAGLINE}</div>
      </div>
    ),
    size,
  );
}
