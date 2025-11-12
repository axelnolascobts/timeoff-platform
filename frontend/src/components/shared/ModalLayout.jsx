import React, { useEffect } from "react";
import ReactDOM from "react-dom";

export default function ModalLayout({
  isOpen,
  onClose,
  title,
  children,
  footer = null,
  isLoading = false,
  loadingMessage = "Loading...",
  showCloseButton = true,
  size = "default",
  headerExtras = null, 
}) {
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "auto";
    }

    return () => {
      document.body.style.overflow = "auto";
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return ReactDOM.createPortal(
    <div
      className="modalOverlay"
      onClick={showCloseButton ? onClose : undefined}
    >
      <div
        className={`modalContent ${
          size === "compact" ? "modalContent-compact" : ""
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="modalHeader">
          <div className="modalHeaderLeft">
            <img className="logoHeader" src="/logocircle.png" alt="logo" />
            <h2>{title}</h2>
            {headerExtras}
          </div>
          {showCloseButton && (
            <button className="closeBtn" onClick={onClose}>
              ×
            </button>
          )}
        </header>

        <div className="modalBody" style={{ position: "relative" }}>
          {isLoading && (
            <div className="simple-loading-overlay">
              <div className="simple-spinner"></div>
              <div>{loadingMessage}</div>
            </div>
          )}
          {children}
        </div>

        {footer && <div className="modalFooter">{footer}</div>}
      </div>
    </div>,
    document.getElementById("modal-root")
  );
}
