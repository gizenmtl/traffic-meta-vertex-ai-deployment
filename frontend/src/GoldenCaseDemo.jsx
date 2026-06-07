import { useEffect, useState } from "react";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  "https://traffic-meta-backend-320546476729.us-central1.run.app";

function PredictionBox({ title, prediction }) {
  if (!prediction) return null;

  return (
    <div style={styles.predictionBox}>
      <h4 style={styles.predictionTitle}>{title}</h4>
      <div style={styles.predictionGrid}>
        <span>Sürücü Ölü:</span>
        <strong>{prediction.driver_dead}</strong>

        <span>Sürücü Yaralı:</span>
        <strong>{prediction.driver_injured}</strong>

        <span>Toplam Ölü:</span>
        <strong>{prediction.total_dead}</strong>

        <span>Toplam Yaralı:</span>
        <strong>{prediction.total_injured}</strong>
      </div>
    </div>
  );
}

export default function GoldenCaseDemo() {
  const [cases, setCases] = useState([]);
  const [loadingCases, setLoadingCases] = useState(true);
  const [runningId, setRunningId] = useState(null);
  const [results, setResults] = useState({});
  const [error, setError] = useState("");

  async function loadCases() {
    try {
      setLoadingCases(true);
      setError("");

      const res = await fetch(`${API_BASE_URL}/demo/golden-cases`);
      const body = await res.json();

      if (!res.ok) {
        throw new Error(body.error || "Golden case listesi alınamadı.");
      }

      setCases(body.cases || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingCases(false);
    }
  }

  async function runCase(caseId) {
    try {
      setRunningId(caseId);
      setError("");

      const res = await fetch(`${API_BASE_URL}/demo/golden-cases/${caseId}/predict`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
      });

      const body = await res.json();

      if (!res.ok) {
        throw new Error(body.error || "Golden case tahmini başarısız oldu.");
      }

      setResults((prev) => ({
        ...prev,
        [caseId]: body,
      }));
    } catch (err) {
      setError(err.message);
    } finally {
      setRunningId(null);
    }
  }

  async function runAllCases() {
    for (const c of cases) {
      await runCase(c.caseId);
    }
  }

  useEffect(() => {
    loadCases();
  }, []);

  const completedCount = Object.keys(results).length;
  const matchedCount = Object.values(results).filter((r) => r.all_match).length;

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <h1 style={styles.title}>Golden Case Demo Paneli</h1>
          <p style={styles.subtitle}>
            Gerçek test satırları için lokal notebook tahmini ile Vertex AI tahmini birebir karşılaştırılır.
          </p>
        </div>

        <a href="/" style={styles.homeLink}>
          Ana sayfaya dön
        </a>
      </div>

      <div style={styles.summaryCard}>
        <div>
          <strong>Backend:</strong> {API_BASE_URL}
        </div>
        <div>
          <strong>Golden case:</strong> {cases.length}
        </div>
        <div>
          <strong>Tamamlanan:</strong> {completedCount}/{cases.length}
        </div>
        <div>
          <strong>Eşleşen:</strong> {matchedCount}/{completedCount || 0}
        </div>
      </div>

      {error && <div style={styles.error}>{error}</div>}

      <div style={styles.actions}>
        <button
          onClick={loadCases}
          disabled={loadingCases || runningId !== null}
          style={styles.secondaryButton}
        >
          Listeyi Yenile
        </button>

        <button
          onClick={runAllCases}
          disabled={loadingCases || runningId !== null || cases.length === 0}
          style={styles.primaryButton}
        >
          Tüm Golden Case’leri Çalıştır
        </button>
      </div>

      {loadingCases ? (
        <div style={styles.loading}>Golden case listesi yükleniyor...</div>
      ) : (
        <div style={styles.caseList}>
          {cases.map((c) => {
            const result = results[c.caseId];

            return (
              <div key={c.caseId} style={styles.caseCard}>
                <div style={styles.caseHeader}>
                  <div>
                    <h3 style={styles.caseTitle}>{c.caseId}</h3>
                    <p style={styles.caseMeta}>Kaynak satır indeksi: {c.sourceRowIndex}</p>
                  </div>

                  <button
                    onClick={() => runCase(c.caseId)}
                    disabled={runningId !== null}
                    style={styles.primaryButton}
                  >
                    {runningId === c.caseId ? "Çalışıyor..." : "Vertex ile Test Et"}
                  </button>
                </div>

                <div style={styles.predictionRow}>
                  <PredictionBox title="Lokal Notebook Tahmini" prediction={c.local_prediction} />
                  <PredictionBox title="Vertex AI Tahmini" prediction={result?.vertex_prediction} />
                </div>

                {result && (
                  <div
                    style={{
                      ...styles.resultBadge,
                      background: result.all_match ? "#e8f7ee" : "#fdeaea",
                      color: result.all_match ? "#147a3d" : "#b42318",
                    }}
                  >
                    {result.all_match ? "Tüm çıktılar eşleşti" : "Eşleşmeyen çıktı var"}
                    {" · "}
                    HTTP {result.httpStatus}
                    {" · "}
                    {result.latencyMs} ms
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const styles = {
  page: {
    maxWidth: "1100px",
    margin: "0 auto",
    padding: "32px 20px",
    fontFamily: "Arial, sans-serif",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    gap: "20px",
    alignItems: "flex-start",
    marginBottom: "24px",
  },
  title: {
    margin: 0,
    fontSize: "30px",
  },
  subtitle: {
    marginTop: "8px",
    color: "#555",
    lineHeight: 1.5,
  },
  homeLink: {
    textDecoration: "none",
    color: "#1a73e8",
    fontWeight: 600,
    whiteSpace: "nowrap",
  },
  summaryCard: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
    gap: "12px",
    padding: "16px",
    border: "1px solid #ddd",
    borderRadius: "12px",
    background: "#fafafa",
    marginBottom: "18px",
  },
  actions: {
    display: "flex",
    gap: "12px",
    marginBottom: "20px",
  },
  primaryButton: {
    border: "none",
    borderRadius: "8px",
    padding: "10px 14px",
    background: "#1a73e8",
    color: "white",
    cursor: "pointer",
    fontWeight: 600,
  },
  secondaryButton: {
    border: "1px solid #ccc",
    borderRadius: "8px",
    padding: "10px 14px",
    background: "white",
    color: "#222",
    cursor: "pointer",
    fontWeight: 600,
  },
  caseList: {
    display: "grid",
    gap: "16px",
  },
  caseCard: {
    border: "1px solid #ddd",
    borderRadius: "14px",
    padding: "18px",
    background: "white",
    boxShadow: "0 2px 8px rgba(0,0,0,0.04)",
  },
  caseHeader: {
    display: "flex",
    justifyContent: "space-between",
    gap: "16px",
    alignItems: "center",
  },
  caseTitle: {
    margin: 0,
    fontSize: "20px",
  },
  caseMeta: {
    margin: "6px 0 0",
    color: "#666",
  },
  predictionRow: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
    gap: "14px",
    marginTop: "16px",
  },
  predictionBox: {
    border: "1px solid #eee",
    borderRadius: "10px",
    padding: "14px",
    background: "#fcfcfc",
  },
  predictionTitle: {
    margin: "0 0 12px",
  },
  predictionGrid: {
    display: "grid",
    gridTemplateColumns: "1fr auto",
    rowGap: "8px",
    columnGap: "12px",
  },
  resultBadge: {
    marginTop: "14px",
    padding: "10px 12px",
    borderRadius: "8px",
    fontWeight: 700,
  },
  error: {
    padding: "12px",
    borderRadius: "8px",
    background: "#fdeaea",
    color: "#b42318",
    marginBottom: "16px",
  },
  loading: {
    padding: "20px",
    color: "#666",
  },
};