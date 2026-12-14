import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./PhotoPreview.css";

const historyKey = "vehiclePhotoPreview";

export default function PhotoPreview({ src, alt }) {
  const id = useId();
  const dialogRef = useRef(null);
  const closingRef = useRef(false);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    const dialog = dialogRef.current;
    function handleHistory(event) {
      if (event.state?.[historyKey] !== id) setIsOpen(false);
    }

    window.addEventListener("popstate", handleHistory);
    dialog.showModal();
    return () => {
      window.removeEventListener("popstate", handleHistory);
      dialog.close();
    };
  }, [id, isOpen]);

  function openPreview() {
    closingRef.current = false;
    if (window.history.state?.[historyKey] !== id) {
      window.history.pushState({ ...window.history.state, [historyKey]: id }, "");
    }
    setIsOpen(true);
  }

  function closePreview() {
    if (closingRef.current) return;
    closingRef.current = true;
    if (window.history.state?.[historyKey] === id) {
      window.history.back();
    } else {
      setIsOpen(false);
    }
  }

  return (
    <>
      <button type="button" className="photoPreviewTrigger" aria-haspopup="dialog" onClick={openPreview}>
        <img src={src} alt={alt} loading="lazy" />
      </button>
      {isOpen && createPortal(
        <dialog
          ref={dialogRef}
          className="photoPreviewDialog"
          aria-label={alt}
          onCancel={(event) => {
            event.preventDefault();
            closePreview();
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) closePreview();
          }}
        >
          <button type="button" className="photoPreviewClose" onClick={closePreview}>Zavřít fotku</button>
          <img className="photoPreviewImage" src={src} alt={alt} />
        </dialog>,
        document.body
      )}
    </>
  );
}
