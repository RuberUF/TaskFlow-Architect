import { useEffect, useState } from 'react';

const DELAY_MS = 4_000;

/** Explica las esperas largas: un servicio suspendido puede tardar cerca de un minuto en arrancar. */
export function ColdStartHint() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  return visible ? <p className="hint">El servidor se está iniciando. Puede tardar alrededor de un minuto.</p> : null;
}
