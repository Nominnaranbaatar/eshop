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
        <svg width="120" height="120" viewBox="0 0 64 64" style={{ marginBottom: 40 }}>
          <path d="M12 58V30a20 20 0 0 1 40 0v28z" fill="#2b221c" />
          <circle cx="32" cy="45" r="6" fill="#c08a5b" />
        </svg>
        <div style={{ fontSize: 110, letterSpacing: 28, textTransform: "uppercase" }}>{STORE_NAME}</div>
        <div style={{ fontSize: 44, color: "#7b6e63", marginTop: 12 }}>{STORE_TAGLINE}</div>
      </div>
    ),
    size,
  );
}
