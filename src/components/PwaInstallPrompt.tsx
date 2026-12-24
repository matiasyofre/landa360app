import React, { useEffect, useState } from 'react';
import { Download, PlusSquare, Share, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_KEY = 'landa360_pwa_install_dismissed_at';
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 7 días

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches
  );
}

function detectIosInfo(): { isIos: boolean; isSafari: boolean } {
  if (typeof window === 'undefined') return { isIos: false, isSafari: false };
  const ua = window.navigator.userAgent || '';
  const platform = window.navigator.platform || '';
  const maxTouchPoints = window.navigator.maxTouchPoints || 0;

  const isIos =
    /iPad|iPhone|iPod/i.test(ua) ||
    (platform === 'MacIntel' && maxTouchPoints > 1);

  const isNonSafariIos = /CriOS|FxiOS|EdgiOS|OPiOS|FBAN|FBAV|Instagram|Line|WhatsApp/i.test(ua);
  const isSafari = isIos && /Safari/i.test(ua) && !isNonSafariIos;

  return { isIos, isSafari };
}

function wasRecentlyDismissed(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    return Number.isFinite(ts) && Date.now() - ts < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

export const PwaInstallPrompt: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [isSafariIos, setIsSafariIos] = useState(true);
  const [isInstalling, setIsInstalling] = useState(false);

  useEffect(() => {
    if (isStandaloneMode() || wasRecentlyDismissed()) return;

    const { isIos, isSafari } = detectIosInfo();
    if (isIos) {
      setIsSafariIos(isSafari);
      // Pequeño delay para no tapar el primer render
      const timer = window.setTimeout(() => setShowIosGuide(true), 1200);
      return () => window.clearTimeout(timer);
    }

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setShowIosGuide(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const handleDismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {}
    setShowIosGuide(false);
    setDeferredPrompt(null);
  };

  const handleInstallAndroid = async () => {
    if (!deferredPrompt) return;
    setIsInstalling(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferredPrompt(null);
      }
    } catch {
      // Ignorar si el usuario cancela el diálogo nativo
    } finally {
      setIsInstalling(false);
    }
  };

  if (!showIosGuide && !deferredPrompt) return null;

  return (
    <div
      role="dialog"
      aria-label="Instalar aplicación Landa360"
      className="fixed bottom-24 sm:bottom-6 left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 sm:right-6 z-[60] w-[calc(100vw-2rem)] max-w-sm animate-in fade-in slide-in-from-bottom-4 duration-300"
    >
      <div className="bg-[#1C2D23]/95 backdrop-blur-xl text-white border border-[#83A653]/45 rounded-2xl shadow-2xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-white p-1.5 shadow-sm shrink-0 flex items-center justify-center">
              <img
                src="/isotipo_landa360.png"
                alt="Landa360"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <h3 className="text-sm font-extrabold tracking-tight text-white">
                Instalá Landa360 en tu teléfono
              </h3>
              <p className="text-[11px] text-[#C8D3C5] leading-snug">
                Accedé en pantalla completa y trabajá más rápido desde el campo.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Cerrar aviso de instalación"
            className="p-1 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {showIosGuide ? (
          <div className="bg-black/25 border border-white/10 rounded-xl p-3 space-y-2 text-xs">
            <div className="flex items-center gap-2.5">
              <span className="w-5 h-5 rounded-full bg-[#83A653] text-white font-bold text-[10px] flex items-center justify-center shrink-0">
                1
              </span>
              <span className="text-white/95 leading-snug">
                Tocá el ícono <strong>Compartir</strong>{' '}
                <Share className="w-3.5 h-3.5 inline-block text-[#A7C975] -mt-0.5 mx-0.5" /> en la barra inferior de Safari.
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-5 h-5 rounded-full bg-[#83A653] text-white font-bold text-[10px] flex items-center justify-center shrink-0">
                2
              </span>
              <span className="text-white/95 leading-snug">
                Deslizá y tocá <strong>&ldquo;Agregar a inicio&rdquo;</strong>{' '}
                <PlusSquare className="w-3.5 h-3.5 inline-block text-[#A7C975] -mt-0.5 mx-0.5" />.
              </span>
            </div>
            {!isSafariIos && (
              <p className="text-[10px] text-amber-200/95 pt-1 border-t border-white/10">
                Nota iPhone: si abriste este enlace desde WhatsApp o Chrome, tocá el menú para abrirlo en <strong>Safari</strong> y poder instalarla.
              </p>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={handleDismiss}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold text-white/75 hover:text-white hover:bg-white/10 transition-colors"
            >
              Ahora no
            </button>
            <button
              type="button"
              onClick={handleInstallAndroid}
              disabled={isInstalling}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#83A653] hover:bg-[#6E9141] text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isInstalling ? 'Instalando...' : 'Instalar App'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
