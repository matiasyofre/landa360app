import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../config/supabase';
import { Lock, ShieldCheck, KeyRound, LogOut, ArrowRight, AlertCircle, Loader2 } from 'lucide-react';

interface LockScreenProps {
  onUnlock: () => void;
}

export function LockScreen({ onUnlock }: LockScreenProps) {
  const { user, tenant, logout } = useAuth();
  const [pin, setPin] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);

  const isDemoUser = Boolean(user?.id?.startsWith('usr_demo_'));

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (pin.trim().length < 4) {
      setErrorMsg('Ingresá tu contraseña o PIN de seguridad (mínimo 4 caracteres).');
      return;
    }

    // Para sesiones Demo sin cuenta Supabase, exigir PIN oficial de prueba ('1234' o 'landa360')
    if (isDemoUser) {
      if (pin.trim() !== '1234' && pin.trim().toLowerCase() !== 'landa360') {
        setErrorMsg('PIN incorrecto para sesión de prueba (usá "1234" o "landa360").');
        return;
      }
      setPin('');
      onUnlock();
      return;
    }

    // Para cuentas reales de Supabase Auth, re-verificar la contraseña del usuario activo
    if (!user?.email) {
      setErrorMsg('No se pudo identificar el correo de la sesión. Cerrá sesión e ingresá nuevamente.');
      return;
    }

    setIsVerifying(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: pin.trim()
      });

      if (error) {
        setErrorMsg('Contraseña incorrecta. Verificá tu clave o cerrá sesión completamente.');
        return;
      }

      setPin('');
      onUnlock();
    } catch {
      setErrorMsg('No se pudo verificar la clave en este momento. Intentá nuevamente.');
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-md flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-sm bg-campo-card border border-campo-borde rounded-3xl p-6 sm:p-8 shadow-2xl text-center space-y-5 animate-in fade-in zoom-in-95 text-campo-texto">
        
        {/* Candado de Seguridad */}
        <div className="w-16 h-16 rounded-2xl bg-campo-arena border border-campo-borde text-campo-bosque flex items-center justify-center mx-auto shadow-sm">
          <Lock className="w-8 h-8 text-campo-verde" />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-center gap-1.5 text-xs font-mono text-campo-oliva font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Seguridad Zero-Trust Activa</span>
          </div>
          <h2 className="text-xl font-extrabold text-campo-texto">
            Sesión Bloqueada por Inactividad
          </h2>
          <p className="text-xs text-campo-muted">
            Por protección de datos financieros en {tenant?.nombreFantasia || 'el campo'}, tu sesión se bloqueó tras 15 minutos sin uso.
          </p>
        </div>

        {/* Info del Usuario */}
        <div className="bg-campo-blanco p-3 rounded-xl border border-campo-borde text-xs">
          <span className="text-campo-muted block text-[10px] uppercase font-mono font-semibold">Usuario activo</span>
          <span className="text-campo-texto font-bold">{user?.nombreCompleto}</span>
          <span className="text-campo-muted text-[11px] block font-mono">{user?.email}</span>
        </div>

        {errorMsg && (
          <div className="p-2.5 bg-red-50 border border-campo-error/30 rounded-xl text-xs text-campo-error flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Formulario de Desbloqueo */}
        <form onSubmit={handleUnlock} className="space-y-3">
          <div className="relative">
            <KeyRound className="w-4 h-4 text-campo-muted absolute left-3 top-3" />
            <input
              type="password"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Ingresá tu clave o PIN..."
              className="w-full bg-campo-blanco border border-campo-borde rounded-xl pl-9 pr-3 py-2.5 text-xs text-campo-texto focus:outline-none focus:border-campo-verde font-mono text-center tracking-widest"
              autoFocus
            />
          </div>

          <button
            type="submit"
            disabled={isVerifying}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-campo-verde hover:bg-campo-oliva text-white font-bold text-xs uppercase tracking-wider font-mono transition-all shadow-sm disabled:opacity-50"
          >
            {isVerifying ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Verificando...</span>
              </>
            ) : (
              <>
                <span>Desbloquear Pantalla</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
          {isDemoUser && (
            <p className="text-[10px] font-mono text-campo-muted">
              Modo demo activo &bull; PIN de desbloqueo: <strong className="text-campo-texto">1234</strong>
            </p>
          )}
        </form>

        {/* Botón Salir */}
        <div className="pt-2 border-t border-campo-borde">
          <button
            type="button"
            onClick={logout}
            className="text-xs text-campo-muted hover:text-campo-error flex items-center justify-center gap-1.5 mx-auto transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Cerrar sesión completamente</span>
          </button>
        </div>

      </div>
    </div>
  );
}
