import { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { camposService } from './services/camposService';
import { AuthScreen } from './modules/m1_nucleo/AuthScreen';
import { OnboardingWizard } from './modules/m1_nucleo/OnboardingWizard';
import { CamposManager } from './modules/m1_nucleo/CamposManager';
import { ColaboradoresManager } from './modules/m1_nucleo/ColaboradoresManager';
import { RolesManager } from './modules/m1_nucleo/RolesManager';
import { AuditLogViewer } from './modules/m1_nucleo/AuditLogViewer';
import { ExportBackupButton } from './modules/m1_nucleo/ExportBackupButton';
import { ParametrosGeneralesManager } from './modules/m1_nucleo/ParametrosGeneralesManager';
import { CultivosParamManager } from './modules/m2_agricola/CultivosParamManager';
import { ModuloAgricolaHub } from './modules/m2_agricola/ModuloAgricolaHub';
import { ModuloGanaderoHub } from './modules/m3_ganaderia/ModuloGanaderoHub';
import { ModuloStockHub } from './modules/m4_stock/ModuloStockHub';
import { ModuloFinanzasHub } from './modules/m5_finanzas/ModuloFinanzasHub';
import { LockScreen } from './modules/m1_nucleo/LockScreen';
import { useInactivityLock } from './hooks/useInactivityLock';
import { FloatingDockNav, NavModuleKey } from './components/FloatingDockNav';
import { ModuleHeaderNav } from './components/ModuleHeaderNav';
import { PermisoRestringidoCard } from './components/PermisoRestringidoCard';
import { PwaInstallPrompt } from './components/PwaInstallPrompt';
import {
  Building2,
  ShieldCheck,
  Users,
  FileText,
  Download,
  RefreshCw,
  LogOut,
  User,
  Sprout,
  Settings,
  Sliders
} from 'lucide-react';

type ModuleKey = 'M1' | 'M2' | 'M3' | 'M4' | 'M5';

const ALL_MODULES: ModuleKey[] = ['M1', 'M2', 'M3', 'M4', 'M5'];

function resolveEnabledModules(): ModuleKey[] {
  const raw = import.meta.env.VITE_ENABLED_MODULES as string | undefined;
  if (raw && raw.trim().length > 0) {
    const parsed = raw
      .split(',')
      .map((m) => m.trim().toUpperCase())
      .filter((m): m is ModuleKey => (ALL_MODULES as string[]).includes(m));
    if (parsed.length > 0) {
      return parsed;
    }
  }
  if (typeof window !== 'undefined' && window.location.hostname.startsWith('stage.')) {
    return ['M1', 'M2', 'M3'];
  }
  return ALL_MODULES;
}

const ENABLED_MODULES = resolveEnabledModules();
const isModuleEnabled = (mod: ModuleKey) => ENABLED_MODULES.includes(mod);

function DashboardView() {
  const { user, setUser, tenant, rolActivo, esAdmin, funcionesActivas, cambiarRolActivo, puedeVerPrecios, isTenantLoading, logout } = useAuth();
  const puedeVerConfiguracion =
    esAdmin ||
    funcionesActivas.includes('fn_1_2_usuarios') ||
    funcionesActivas.includes('fn_1_4_auditoria') ||
    funcionesActivas.includes('fn_1_5_exportacion');
  const visibleModules = ENABLED_MODULES.filter((m) => (m === 'M1' ? puedeVerConfiguracion : true));
  const [showWizard, setShowWizard] = useState(false);
  const [moduloActivo, setModuloActivo] = useState<ModuleKey>(
    ENABLED_MODULES[ENABLED_MODULES.length - 1] ?? 'M1'
  );
  const [bentoOpen, setBentoOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'campos' | 'colaboradores' | 'roles' | 'auditoria' | 'respaldo' | 'parametros_agricolas' | 'parametros_generales'>('campos');
  const [navRequest, setNavRequest] = useState<{ mod: ModuleKey; tab?: string; seq: number }>({
    mod: ENABLED_MODULES[ENABLED_MODULES.length - 1] ?? 'M1',
    seq: 0,
  });
  const [superficieCamposHa, setSuperficieCamposHa] = useState<number>(0);

  useEffect(() => {
    if (!tenant) {
      setSuperficieCamposHa(0);
      return;
    }
    const recalcularSuperficie = () => {
      const lista = camposService.getCampos(tenant.id);
      const total = lista.reduce((acc, c) => acc + (Number(c.superficieHa) || 0), 0);
      setSuperficieCamposHa(Number(total.toFixed(1)));
    };
    recalcularSuperficie();
    window.addEventListener('landa360:campos-updated', recalcularSuperficie);
    return () => window.removeEventListener('landa360:campos-updated', recalcularSuperficie);
  }, [tenant]);

  useEffect(() => {
    if (moduloActivo === 'M1' && !puedeVerConfiguracion) {
      const fallbackMod = visibleModules[visibleModules.length - 1] ?? 'M3';
      setModuloActivo(fallbackMod);
    }
  }, [moduloActivo, puedeVerConfiguracion, visibleModules]);

  const handleSelectModulo = (mod: NavModuleKey, subTabId?: string) => {
    const targetMod = mod as ModuleKey;
    if (!isModuleEnabled(targetMod)) return;
    if (targetMod === 'M1' && !puedeVerConfiguracion) return;
    setModuloActivo(targetMod);
    if (subTabId) {
      if (targetMod === 'M1') {
        setActiveTab(subTabId as typeof activeTab);
      } else {
        setNavRequest((prev) => ({ mod: targetMod, tab: subTabId, seq: prev.seq + 1 }));
      }
    }
  };

  // Blindaje Zero-Trust: Auto-Logout por inactividad a los 15 minutos
  const { isLocked, unlock } = useInactivityLock(15, Boolean(user && tenant));

  // 1. Si no está autenticado, muestra Pantalla de Login / Registro
  if (!user) {
    return (
      <AuthScreen
        onAuthSuccess={(authenticatedUser, initialRolId) => {
          setUser(authenticatedUser);
          if (initialRolId) {
            cambiarRolActivo(initialRolId);
          }
        }}
      />
    );
  }

  // 2. Bloqueo por inactividad
  if (isLocked) {
    return <LockScreen onUnlock={unlock} />;
  }

  // 2.5. Esperar recuperación del establecimiento existente antes de mostrar Onboarding
  if (isTenantLoading && !tenant) {
    return (
      <div className="min-h-screen bg-campo-blanco flex flex-col items-center justify-center p-6 text-campo-texto">
        <div className="w-14 h-14 rounded-2xl bg-white border border-campo-borde p-2 shadow-sm flex items-center justify-center mb-3 animate-pulse">
          <img src="/isotipo_landa360.png" alt="Landa360" className="w-full h-full object-contain" />
        </div>
        <p className="text-sm font-bold text-campo-bosque">Cargando tu establecimiento...</p>
      </div>
    );
  }

  // 3. Onboarding: solo si el usuario aún no configuró su campo por primera vez (o lo reabrió manualmente)
  if (!tenant || showWizard) {
    return (
      <div className="min-h-screen bg-campo-blanco p-4 sm:p-8 flex flex-col justify-center">
        <OnboardingWizard
          onComplete={() => setShowWizard(false)}
          onCancel={tenant ? () => setShowWizard(false) : undefined}
        />
      </div>
    );
  }

  // 4. Dashboard Principal
  return (
    <div className="min-h-screen bg-campo-blanco text-campo-texto flex flex-col font-sans">
      {/* Top Navbar en Verde Bosque Profundo */}
      <header className="bg-campo-bosque text-white shadow-md sticky top-0 z-50 px-4 lg:px-8 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white/95 p-1 flex items-center justify-center shrink-0 shadow-sm">
            <img
              src="/isotipo_landa360.png"
              alt="Landa360"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-base tracking-tight text-white">Landa360</span>
            </div>
            {/* Establecimiento activo */}
            <div className="flex items-center gap-2 text-[11px] text-campo-arena">
              <Building2 className="w-3 h-3 text-campo-verde" />
              <span className="text-white font-medium">{tenant.nombreFantasia}</span>
              <span className="font-mono text-campo-arena/80">CUIT: {tenant.cuit}</span>
            </div>
          </div>
        </div>

        {/* Usuario, Rol y Acciones */}
        <div className="flex items-center gap-3">
          {/* Rol del Usuario (resuelto desde la base, solo lectura) */}
          {rolActivo && (
            <div className="hidden sm:flex items-center gap-1.5 bg-black/20 px-3 py-1 rounded-lg border border-white/10 text-xs">
              <ShieldCheck className="w-3.5 h-3.5 text-campo-verde" />
              <span className="text-white font-semibold">{rolActivo.nombre}</span>
            </div>
          )}

          {/* Badge Usuario Logueado */}
          <div className="hidden lg:flex items-center gap-1.5 text-xs text-white bg-black/20 px-2.5 py-1 rounded-lg border border-white/10">
            <User className="w-3.5 h-3.5 text-campo-verde" />
            <span className="truncate max-w-[130px]">{user.nombreCompleto}</span>
          </div>

          {esAdmin && (
            <button
              onClick={() => setShowWizard(true)}
              title="Reconfigurar Campo (Asistente)"
              className="p-1.5 rounded-lg bg-white/10 text-campo-arena hover:text-white hover:bg-white/20 transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          )}

          {/* Botón Cerrar Sesión */}
          <button
            onClick={logout}
            title="Cerrar Sesión Segura"
            className="p-1.5 rounded-lg bg-campo-error/20 text-red-200 hover:text-white hover:bg-campo-error transition-colors border border-campo-error/40"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Body */}
      <main key={tenant.id} className="flex-1 max-w-[1440px] w-full mx-auto p-4 lg:p-6 pb-28 space-y-6">

        {/* ================================================================== */}
        {/* VISTAS DEL MÓDULO 5: FINANZAS BIMONETARIAS & OCR (8 FUNCIONES)     */}
        {/* ================================================================== */}
        {isModuleEnabled('M5') && moduloActivo === 'M5' && (
          <ModuloFinanzasHub canViewFinancials={puedeVerPrecios} />
        )}

        {/* ================================================================== */}
        {/* VISTAS DEL MÓDULO 4: STOCK DE GRANOS & GALPÓN (7 FUNCIONALIDADES)  */}
        {/* ================================================================== */}
        {isModuleEnabled('M4') && moduloActivo === 'M4' && (
          <ModuloStockHub canViewFinancials={puedeVerPrecios} />
        )}

        {/* ================================================================== */}
        {/* VISTAS DEL MÓDULO 3: GANADERÍA & RFID (9 FUNCIONALIDADES)          */}
        {/* ================================================================== */}
        {isModuleEnabled('M3') && moduloActivo === 'M3' && (
          <ModuloGanaderoHub
            canViewFinancials={puedeVerPrecios}
            requestedTab={navRequest.mod === 'M3' ? navRequest.tab : undefined}
            requestedTabSeq={navRequest.mod === 'M3' ? navRequest.seq : 0}
          />
        )}

        {/* ================================================================== */}
        {/* VISTAS DEL MÓDULO 2: GESTIÓN AGRÍCOLA (8 FUNCIONES COMPLETAS)      */}
        {/* ================================================================== */}
        {isModuleEnabled('M2') && moduloActivo === 'M2' && (
          <ModuloAgricolaHub
            requestedTab={navRequest.mod === 'M2' ? navRequest.tab : undefined}
            requestedTabSeq={navRequest.mod === 'M2' ? navRequest.seq : 0}
          />
        )}

        {/* ================================================================== */}
        {/* VISTAS DEL MÓDULO 1: CONFIGURACIÓN                                 */}
        {/* ================================================================== */}
        {isModuleEnabled('M1') && moduloActivo === 'M1' && puedeVerConfiguracion && (
          <ModuleHeaderNav
            icon={Settings}
            title="Configuración"
            subtitle={`Gestión de colaboradores, roles dinámicos, auditoría, respaldo y parámetros de ${tenant.nombreFantasia}.`}
            activeTab={activeTab}
            onTabChange={(id) => setActiveTab(id as typeof activeTab)}
            rightSlot={
              <div className="flex items-center gap-3 text-xs font-mono bg-campo-arena/70 px-3 py-2 rounded-xl border border-campo-borde">
                <div>
                  <span className="text-campo-muted block text-[10px] uppercase font-semibold">Superficie</span>
                  <span className="text-campo-texto font-bold text-sm">{superficieCamposHa.toLocaleString('es-AR')} ha</span>
                </div>
                <div className="border-l border-campo-borde pl-3">
                  <span className="text-campo-muted block text-[10px] uppercase font-semibold">Perfil</span>
                  <span className="text-campo-oliva font-bold text-sm capitalize">{tenant.perfilProductivo || 'Mixto'}</span>
                </div>
              </div>
            }
            groups={[
              {
                id: 'equipo',
                label: 'Establecimiento & Equipo',
                tabs: [
                  { id: 'campos', label: 'Mis Campos', icon: Building2 },
                  { id: 'colaboradores', label: 'Colaboradores', icon: Users },
                  { id: 'roles', label: 'Roles y Permisos', icon: ShieldCheck },
                ],
              },
              {
                id: 'gobierno',
                label: 'Gobierno',
                tabs: [
                  { id: 'auditoria', label: 'Auditoría', icon: FileText },
                  { id: 'respaldo', label: 'Respaldo', icon: Download },
                ],
              },
              {
                id: 'parametros',
                label: 'Parámetros',
                tabs: [
                  { id: 'parametros_agricolas', label: 'Parámetros Agrícolas', icon: Sprout },
                  { id: 'parametros_generales', label: 'Parámetros Ganaderos', icon: Sliders },
                ],
              },
            ]}
          >
            {/* Vistas Módulo 1 (controladas dinámicamente por permisos RBAC) */}
            {activeTab === 'campos' && <CamposManager />}
            {activeTab === 'colaboradores' && <ColaboradoresManager />}
            {activeTab === 'roles' && <RolesManager enabledModules={ENABLED_MODULES} />}
            {activeTab === 'auditoria' && (
              esAdmin || funcionesActivas.includes('fn_1_4_auditoria') ? (
                <AuditLogViewer />
              ) : (
                <PermisoRestringidoCard
                  codigo="FN-1.4"
                  titulo="Bitácora de Auditoría Restringida"
                  descripcion="Tu rol actual no tiene habilitado el permiso FN-1.4 (Bitácora de Auditoría Inmutable)."
                />
              )
            )}
            {activeTab === 'respaldo' && (
              esAdmin || funcionesActivas.includes('fn_1_5_exportacion') ? (
                <ExportBackupButton />
              ) : (
                <PermisoRestringidoCard
                  codigo="FN-1.5"
                  titulo="Respaldo de Datos Restringido"
                  descripcion="Tu rol actual no tiene habilitado el permiso FN-1.5 (Respaldo y Descarga de Datos en 1 Clic)."
                />
              )
            )}
            {activeTab === 'parametros_agricolas' && (
              esAdmin || funcionesActivas.includes('fn_2_1_catastro_lotes') ? (
                <CultivosParamManager />
              ) : (
                <PermisoRestringidoCard
                  codigo="FN-2.1"
                  titulo="Parámetros Agrícolas Restringidos"
                  descripcion="Tu rol actual no tiene habilitado el permiso FN-2.1 (Catastro de Lotes y Campañas)."
                />
              )
            )}
            {activeTab === 'parametros_generales' && (
              esAdmin || funcionesActivas.includes('fn_3_1_inventario_hacienda') ? (
                <ParametrosGeneralesManager />
              ) : (
                <PermisoRestringidoCard
                  codigo="FN-3.1"
                  titulo="Parámetros Ganaderos Restringidos"
                  descripcion="Tu rol actual no tiene habilitado el permiso FN-3.1 (Inventario de Hacienda)."
                />
              )
            )}
          </ModuleHeaderNav>
        )}

      </main>

      {/* Footer */}
      <footer className="border-t border-campo-borde p-4 pb-24 text-center text-xs text-campo-muted font-mono bg-campo-blanco">
        Landa360 &bull; Plataforma Integral de Gestión Agropecuaria &bull; Sistema Oficial
      </footer>

      {/* Isla Flotante Glassmorphic + Bento Launcher 360° */}
      <FloatingDockNav
        enabledModules={visibleModules}
        moduloActivo={moduloActivo}
        activeSubTab={moduloActivo === 'M1' ? activeTab : navRequest.mod === moduloActivo ? navRequest.tab : undefined}
        onSelectModulo={handleSelectModulo}
        onOpenWizard={esAdmin ? () => setShowWizard(true) : undefined}
        tenantName={tenant.nombreFantasia}
        bentoOpen={bentoOpen}
        onToggleBento={setBentoOpen}
      />
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <DashboardView />
      <PwaInstallPrompt />
    </AuthProvider>
  );
}

export default App;
