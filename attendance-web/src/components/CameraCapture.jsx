import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n.jsx';

// Opens the camera, shows what it sees, and gives back one small JPEG ("data:image/jpeg;base64,...") when "capture" is pressed.
// The browser only allows this on https or on localhost.
export default function CameraCapture({ onCapture, onClose }) {
  const { t } = useI18n();
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } }, audio: false })
      .then((stream) => {
        if (cancelled) { stream.getTracks().forEach((tr) => tr.stop()); return; }
        streamRef.current = stream;
        const v = videoRef.current;
        if (v) { v.srcObject = stream; v.play().catch(() => {}); }
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      if (streamRef.current) streamRef.current.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  function capture() {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const scale = Math.min(1, 480 / Math.max(v.videoWidth, v.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(v.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(v.videoHeight * scale));
    canvas.getContext('2d').drawImage(v, 0, 0, canvas.width, canvas.height);
    onCapture(canvas.toDataURL('image/jpeg', 0.7));
  }

  return (
    <div className="lightbox cam" role="dialog" aria-label={t('ck.camera')}>
      <div className="cam-box">
        {failed ? (
          <p className="error">{t('ck.cameraFail')}</p>
        ) : (
          <>
            <video ref={videoRef} className="cam-video" playsInline muted onLoadedData={() => setReady(true)} />
            <p className="muted small">{ready ? t('ck.lookCam') : t('ck.starting')}</p>
          </>
        )}
        <div className="actions">
          {!failed && <button className="btn" onClick={capture} disabled={!ready}>{t('ck.camera')}</button>}
          <button className="btn secondary" onClick={onClose}>{t('adj.cancel')}</button>
        </div>
      </div>
    </div>
  );
}