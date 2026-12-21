"use client";

/**
 * Replaces the root layout when it fails: no global CSS, fonts or providers here, so styles
 * are inline and text is hard-coded (the dictionary import is kept out on purpose).
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="mn">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#f6f2ec", color: "#3b2f27", fontFamily: "system-ui, sans-serif" }}>
        <title>Алдаа гарлаа · Maison</title>
        <main style={{ textAlign: "center", padding: 24 }}>
          <h1 style={{ fontFamily: "Georgia, serif", fontWeight: 400, fontSize: 36 }}>Ямар нэг зүйл буруу боллоо</h1>
          <p style={{ color: "#7b6e63" }}>Түр зуурын алдаа байж магадгүй. Дахин оролдоно уу.</p>
          <button
            onClick={() => retry()}
            style={{ marginTop: 16, padding: "12px 24px", borderRadius: 999, border: 0, background: "#3b2f27", color: "#fff", fontSize: 15, cursor: "pointer" }}
          >
            Дахин оролдох
          </button>
        </main>
      </body>
    </html>
  );
}
