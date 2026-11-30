import { useEffect, useState } from 'react';

// Shows a picture that the server only gives to logged-in people (an <img> cannot send the login token itself).
export default function AuthImage({ path, alt, className }) {
  const [src, setSrc] = useState(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let url = null;
    let cancelled = false;
    let token = null;
    try { token = localStorage.getItem('attendance_token'); } catch { /* ignore */ }
    fetch(`/api${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => { if (b && !cancelled) { url = URL.createObjectURL(b); setSrc(url); } })
      .catch(() => {});
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [path]);

  if (!src) return <span className="photo-ph" aria-hidden="true" />;
  return (
    <>
      <img className={className || 'thumb'} src={src} alt={alt || ''} onClick={() => setOpen(true)} />
      {open && (
        <div className="lightbox" onClick={() => setOpen(false)} role="dialog" aria-label={alt || ''}>
          <img src={src} alt={alt || ''} />
        </div>
      )}
    </>
  );
}