export default function AppNavbar() {
  return (
    <nav style={styles.navbar}>
      <a href="/" style={styles.brand}>
        Trafik Kaza Tahmin Sistemi
      </a>

      <div style={styles.links}>
        <a href="/" style={styles.navLink}>
          Ana Sayfa
        </a>

        <a
          href="/golden-cases"
          target="_blank"
          rel="noreferrer"
          style={styles.goldenButton}
        >
          Golden Case Demo
        </a>
      </div>
    </nav>
  );
}

const styles = {
  navbar: {
    width: "100%",
    boxSizing: "border-box",
    padding: "16px 32px",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottom: "1px solid #e5e7eb",
    background: "rgba(255, 255, 255, 0.95)",
    position: "sticky",
    top: 0,
    zIndex: 100,
    boxShadow: "0 2px 10px rgba(15, 23, 42, 0.04)",
  },
  brand: {
    textDecoration: "none",
    fontSize: "18px",
    fontWeight: 800,
    color: "#111827",
    letterSpacing: "-0.02em",
  },
  links: {
    display: "flex",
    alignItems: "center",
    gap: "14px",
  },
  navLink: {
    textDecoration: "none",
    color: "#374151",
    fontSize: "14px",
    fontWeight: 600,
  },
  goldenButton: {
    textDecoration: "none",
    padding: "10px 16px",
    borderRadius: "999px",
    background: "linear-gradient(135deg, #1a73e8, #4f46e5)",
    color: "white",
    fontSize: "14px",
    fontWeight: 700,
    boxShadow: "0 8px 18px rgba(26, 115, 232, 0.22)",
  },
};