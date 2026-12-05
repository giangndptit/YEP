import { useEffect, useState } from 'react';

// Probe an optional asset (e.g. /assets/logo.png); true only if it really is an image.
// Missing files fall through to the SPA's index.html, which fails to decode → false.
export function useOptionalImage(url) {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    let alive = true;
    const img = new Image();
    img.onload = () => alive && setOk(img.naturalWidth > 0);
    img.onerror = () => alive && setOk(false);
    img.src = url;
    return () => { alive = false; };
  }, [url]);
  return ok;
}
