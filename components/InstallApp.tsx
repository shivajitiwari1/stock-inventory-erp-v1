'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { FiDownload } from 'react-icons/fi';

type InstallEvent = Event & { prompt: () => Promise<unknown> };

// The browser offers installation once per page load, often before the button is on screen.
let offer: InstallEvent | null = null;
const listeners = new Set<() => void>();
const setOffer = (next: InstallEvent | null) => { offer = next; listeners.forEach((notify) => notify()); };
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); setOffer(event as InstallEvent); });
  window.addEventListener('appinstalled', () => setOffer(null));
}
const subscribe = (notify: () => void) => { listeners.add(notify); return () => { listeners.delete(notify); }; };

const never = () => () => {};
// iPhones and iPads have no install prompt; iPads identify themselves as Macs.
const canAddOnApple = () =>
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1))
  && !matchMedia('(display-mode: standalone)').matches;

export function RegisterServiceWorker() {
  useEffect(() => {
    if ('serviceWorker' in navigator)
      navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .catch((error) => console.warn('App install support is unavailable:', error));
  }, []);
  return null;
}

/** Shown only where installing is possible and the app is not already installed. */
export default function InstallApp({ className, showLabel = true }: { className?: string; showLabel?: boolean }) {
  const ready = useSyncExternalStore(subscribe, () => offer, () => null);
  const isApple = useSyncExternalStore(never, canAddOnApple, () => false);
  const [help, setHelp] = useState(false);

  if (!ready && !isApple) return null;
  const install = async () => {
    if (!ready) return setHelp(!help);
    await ready.prompt();
    setOffer(null);
  };
  return (
    <>
      <button type="button" onClick={install} className={className} title="Install app" aria-label="Install app" aria-expanded={ready ? undefined : help}>
        <FiDownload className="w-[17px] h-[17px] shrink-0" />{showLabel && <span className="text-[12.5px] font-medium">Install app</span>}
      </button>
      {help && <p role="status" className="px-3 pb-2 text-xs leading-relaxed text-gray-600 dark:text-slate-300">Tap the Share button in your browser, then <b>Add to Home Screen</b>.</p>}
    </>
  );
}
