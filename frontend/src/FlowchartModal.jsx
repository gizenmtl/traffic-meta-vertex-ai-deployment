import React, { useEffect, useState } from "react";

function FlowchartModal({ flow, onClose }) {
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    setZoom(1);
  }, [flow]);

  useEffect(() => {
    if (!flow) {
      document.body.style.overflow = "auto";
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleEsc = (event) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener("keydown", handleEsc);

    return () => {
      document.removeEventListener("keydown", handleEsc);
      document.body.style.overflow = previousOverflow || "auto";
    };
  }, [flow, onClose]);

  if (!flow) return null;

  const zoomIn = () => {
    setZoom((prev) => Math.min(Number((prev + 0.2).toFixed(2)), 3));
  };

  const zoomOut = () => {
    setZoom((prev) => Math.max(Number((prev - 0.2).toFixed(2)), 0.6));
  };

  const resetZoom = () => {
    setZoom(1);
  };

  const handleImageClick = () => {
    setZoom((prev) => {
      if (prev >= 2) return 1;
      return Math.min(Number((prev + 0.4).toFixed(2)), 3);
    });
  };

  return (
    <div style={modalStyles.overlay} onClick={onClose}>
      <div style={modalStyles.modal} onClick={(e) => e.stopPropagation()}>
        <div style={modalStyles.header}>
          <div>
            <h2 style={modalStyles.title}>{flow.title}</h2>
            <p style={modalStyles.subtitle}>{flow.subtitle}</p>
          </div>

          <button style={modalStyles.closeButton} onClick={onClose}>
            ×
          </button>
        </div>

        <div style={modalStyles.descriptionBox}>
          <p style={modalStyles.description}>{flow.description}</p>
        </div>

        <div style={modalStyles.toolbar}>
          <span style={modalStyles.zoomLabel}>
            Yakınlaştırma: %{Math.round(zoom * 100)}
          </span>

          <div style={modalStyles.zoomButtons}>
            <button
              type="button"
              style={modalStyles.zoomButton}
              onClick={zoomOut}
              disabled={zoom <= 0.6}
            >
              −
            </button>

            <button
              type="button"
              style={modalStyles.resetButton}
              onClick={resetZoom}
            >
              Sıfırla
            </button>

            <button
              type="button"
              style={modalStyles.zoomButton}
              onClick={zoomIn}
              disabled={zoom >= 3}
            >
              +
            </button>
          </div>
        </div>

        <div style={modalStyles.imageWrapper}>
          <img
            src={flow.image}
            alt={flow.title}
            style={{
              ...modalStyles.image,
              transform: `scale(${zoom})`,
              cursor: zoom > 1 ? "zoom-out" : "zoom-in",
            }}
            onClick={handleImageClick}
            onDoubleClick={resetZoom}
            onError={(e) => {
              e.currentTarget.style.display = "none";
              const parent = e.currentTarget.parentElement;

              if (parent && !parent.querySelector(".image-error-message")) {
                const message = document.createElement("div");
                message.className = "image-error-message";
                message.innerText =
                  "Akış şeması görseli yüklenemedi. Lütfen dosya adını, uzantısını ve PNG formatını kontrol edin.";
                message.style.padding = "24px";
                message.style.color = "#b91c1c";
                message.style.fontWeight = "700";
                message.style.textAlign = "center";
                parent.appendChild(message);
              }
            }}
          />
        </div>

        <div style={modalStyles.footerNote}>
          Görselin üzerine tıklayarak yakınlaştırabilir, çift tıklayarak
          varsayılan boyuta döndürebilirsiniz. Nihai tahminler backend tarafında
          temel mantıksal tutarlılık kontrollerinden geçirilmektedir.
        </div>
      </div>
    </div>
  );
}

const modalStyles = {
  overlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(15, 23, 42, 0.72)",
    zIndex: 9999,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "24px",
  },

  modal: {
    width: "min(1180px, 96vw)",
    maxHeight: "92vh",
    overflowY: "auto",
    background: "#ffffff",
    borderRadius: "22px",
    boxShadow: "0 24px 80px rgba(15, 23, 42, 0.35)",
    padding: "24px",
  },

  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "16px",
    marginBottom: "16px",
  },

  title: {
    margin: 0,
    fontSize: "24px",
    fontWeight: 800,
    color: "#0f172a",
  },

  subtitle: {
    margin: "6px 0 0",
    fontSize: "14px",
    color: "#64748b",
  },

  closeButton: {
    border: "none",
    background: "#f1f5f9",
    color: "#0f172a",
    width: "40px",
    height: "40px",
    borderRadius: "12px",
    fontSize: "26px",
    lineHeight: "36px",
    cursor: "pointer",
  },

  descriptionBox: {
    background: "#f8fafc",
    border: "1px solid #e2e8f0",
    borderRadius: "16px",
    padding: "14px 16px",
    marginBottom: "14px",
  },

  description: {
    margin: 0,
    fontSize: "15px",
    lineHeight: 1.6,
    color: "#334155",
  },

  toolbar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "12px",
    marginBottom: "12px",
    flexWrap: "wrap",
  },

  zoomLabel: {
    fontSize: "13px",
    fontWeight: 700,
    color: "#475569",
  },

  zoomButtons: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
  },

  zoomButton: {
    width: "38px",
    height: "38px",
    borderRadius: "10px",
    border: "1px solid #cbd5e1",
    background: "#f8fafc",
    color: "#0f172a",
    fontSize: "22px",
    fontWeight: 800,
    cursor: "pointer",
  },

  resetButton: {
    height: "38px",
    padding: "0 14px",
    borderRadius: "10px",
    border: "1px solid #cbd5e1",
    background: "#ffffff",
    color: "#334155",
    fontSize: "13px",
    fontWeight: 800,
    cursor: "pointer",
  },

  imageWrapper: {
    border: "1px solid #e2e8f0",
    borderRadius: "18px",
    background: "#ffffff",
    padding: "12px",
    overflow: "auto",
    maxHeight: "68vh",
  },

  image: {
    width: "100%",
    objectFit: "contain",
    display: "block",
    transformOrigin: "top left",
    transition: "transform 0.18s ease",
  },

  footerNote: {
    marginTop: "14px",
    fontSize: "13px",
    lineHeight: 1.5,
    color: "#64748b",
    background: "#f8fafc",
    borderRadius: "12px",
    padding: "10px 12px",
  },
};

export default FlowchartModal;