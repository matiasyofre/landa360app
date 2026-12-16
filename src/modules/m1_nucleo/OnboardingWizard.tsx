import { useState } from 'react';
import { useAuth, ROLES_PREDETERMINADOS } from '../../context/AuthContext';
import { tenantService, rbacService, isValidUUID } from '../../services/tenantRbacService';
import { agricolaService } from '../../services/agricolaService';
import { supabase } from '../../config/supabase';
import { 
  Building2, 
  MapPin, 
  CheckCircle2, 
  ArrowRight, 
  ArrowLeft, 
  Tractor,
  Layers,
  Loader2,
  LogOut,
  X
} from 'lucide-react';

interface OnboardingProps {
  onComplete?: () => void;
  onCancel?: () => void;
}

export function OnboardingWizard({ onComplete, onCancel }: OnboardingProps) {
  const { user, tenant, setTenant, logout } = useAuth();
  const [paso, setPaso] = useState<number>(1);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Form State (precarga datos actuales si se reabre para reconfigurar)
  const [nombreFantasia, setNombreFantasia] = useState(tenant?.nombreFantasia || 'Establecimiento La Juanita');
  const [cuit, setCuit] = useState(tenant?.cuit || '30-71894523-4');
  const [razonSocial, setRazonSocial] = useState(tenant?.razonSocial || 'La Juanita Agropecuaria S.R.L.');
  const [localidad, setLocalidad] = useState(tenant?.localidad || 'Trenque Lauquen, Buenos Aires');
  const [hectareasTotales, setHectareasTotales] = useState(
    tenant?.hectareasTotales ? String(tenant.hectareasTotales) : '1250'
  );
  const [perfil, setPerfil] = useState<'agricola' | 'ganadero' | 'mixto'>(tenant?.perfilProductivo || 'mixto');
  
  // Primer lote
  const [nombreLote1, setNombreLote1] = useState('Lote 1 - El Bajo');
  const [haLote1, setHaLote1] = useState('145');
  const [cultivoLote1, setCultivoLote1] = useState('Soja de 1ra');

  const handleSubmit = async () => {
    setIsSubmitting(true);
    setErrorMsg(null);

    const input = {
      cuit,
      razonSocial,
      nombreFantasia,
      localidad,
      hectareasTotales: Number(hectareasTotales) || 1000,
      perfilProductivo: perfil
    };

    const { data, error } = await tenantService.crearTenant(input);

    let tenantCreado = data;
    if (error || !tenantCreado) {
      const fallbackId = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : '00000000-0000-4000-8000-000000000001';
      tenantCreado = {
        id: fallbackId,
        cuit: input.cuit,
        razonSocial: input.razonSocial,
        nombreFantasia: input.nombreFantasia,
        localidad: input.localidad,
        activo: true,
        createdAt: new Date().toISOString(),
        hectareasTotales: input.hectareasTotales,
        perfilProductivo: input.perfilProductivo
      };
    }

    setTenant(tenantCreado);

    // FN-1.2: Sembrar roles nativos con UUID reales y registrar al propietario en public.usuarios
    if (isValidUUID(tenantCreado.id)) {
      try {
        const seededRoles = await rbacService.sembrarRolesIniciales(
          tenantCreado.id,
          ROLES_PREDETERMINADOS(tenantCreado.id)
        );
        const rolDueno = seededRoles.find((r) => r.nombre.toLowerCase().includes('dueño')) || seededRoles[0];
        if (user?.email && rolDueno && isValidUUID(rolDueno.id)) {
          await supabase.from('usuarios').insert({
            id: isValidUUID(user.id) ? user.id : crypto.randomUUID(),
            tenant_id: tenantCreado.id,
            email: user.email.trim().toLowerCase(),
            nombre_completo: user.nombreCompleto || 'Dueño / Administrador',
            rol_id: rolDueno.id,
            activo: true
          });
        }
      } catch (errRoles) {
        console.warn('No se pudo sembrar roles/propietario en Onboarding (no bloqueante):', errRoles);
      }
    }

    // FN-1.6 (Paso 3): Persistir efectivamente el primer lote configurado en el Catastro Agrícola (M2)
    const haInicial = Number(haLote1);
    if (nombreLote1.trim() && haInicial > 0) {
      try {
        const [campanas, cultivos] = await Promise.all([
          agricolaService.obtenerCampanas(tenantCreado.id),
          agricolaService.obtenerCultivos(tenantCreado.id)
        ]);
        // Asegurar campaña real persistida en public.campanas (evita 409 FK lotes_campana_id_fkey)
        let campanaActiva = campanas.find((c) => c.activa && c.id !== '00000000-0000-4000-8000-000020252026');
        if (!campanaActiva) {
          campanaActiva = await agricolaService.crearCampana(tenantCreado.id, {
            nombre: 'Campaña 2025/2026',
            fechaInicio: '2025-07-01',
            fechaFin: '2026-06-30',
            activa: true
          });
        }
        const cultivoNorm = cultivoLote1.trim().toLowerCase();
        const cultivoMatch = cultivos.find(
          (c) =>
            c.nombre.toLowerCase().includes(cultivoNorm) ||
            cultivoNorm.includes(c.nombre.toLowerCase())
        );

        if (campanaActiva) {
          await agricolaService.guardarLote(tenantCreado.id, {
            campanaId: campanaActiva.id,
            cultivoId: cultivoMatch?.id,
            nombre: nombreLote1.trim(),
            superficieHa: haInicial,
            aptitud: perfil === 'ganadero' ? 'ganadero' : perfil === 'mixto' ? 'mixto' : 'agricola',
            colorHex: cultivoMatch?.colorHex || '#83A653',
            notas: cultivoLote1.trim() ? `Creado en Onboarding (Cultivo: ${cultivoLote1.trim()})` : 'Creado en Onboarding'
          });
        }
      } catch (errLote) {
        console.warn('No se pudo crear el primer lote de onboarding (no bloqueante):', errLote);
      }
    }

    setIsSubmitting(false);
    if (onComplete) onComplete();
  };

  return (
    <div className="bg-campo-card border border-campo-borde rounded-3xl shadow-lg p-6 sm:p-8 max-w-3xl mx-auto my-6 text-campo-texto">
      {/* Header con Badge de Tiempo QA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-campo-borde pb-5 mb-6">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-campo-texto">
            Armá tu Campo en 3 Simples Pasos
          </h2>
          <p className="text-xs sm:text-sm text-campo-muted mt-1">
            Configuración inicial de tu establecimiento y activación del espacio privado.
          </p>
        </div>

        {/* Indicador de Pasos y Salir */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            {[1, 2, 3].map((p) => (
              <div
                key={p}
                className={`w-8 h-8 rounded-lg flex items-center justify-center font-mono text-xs font-bold transition-all ${
                  paso === p
                    ? 'bg-campo-verde text-white shadow-sm scale-105'
                    : paso > p
                    ? 'bg-campo-arena text-campo-bosque border border-campo-borde'
                    : 'bg-campo-blanco text-campo-muted border border-campo-borde'
                }`}
              >
                {paso > p ? <CheckCircle2 className="w-4 h-4" /> : p}
              </div>
            ))}
          </div>

          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              title="Cancelar y volver al Dashboard"
              className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-campo-blanco text-campo-texto hover:bg-campo-arena border border-campo-borde text-xs font-semibold transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              <span>Volver</span>
            </button>
          )}

          <button
            type="button"
            onClick={logout}
            title="Cerrar sesión y volver al Login"
            className="p-2 rounded-lg bg-campo-blanco text-campo-muted hover:text-campo-error hover:bg-red-50 border border-campo-borde transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="mb-4 p-3 bg-red-50 border border-campo-error/30 rounded-xl text-xs text-campo-error">
          {errorMsg}
        </div>
      )}

      {/* PASO 1: Identidad del Establecimiento */}
      {paso === 1 && (
        <div className="space-y-4 animate-in fade-in duration-200">
          <div className="flex items-center gap-2 text-campo-oliva font-bold text-sm">
            <Building2 className="w-4 h-4" />
            <span>Paso 1: Identidad Fiscal y Operativa del Campo</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs font-medium text-campo-texto">Nombre de Fantasía del Campo *</label>
              <input
                type="text"
                value={nombreFantasia}
                onChange={(e) => setNombreFantasia(e.target.value)}
                placeholder="Ej. Establecimiento La Juanita"
                className="w-full bg-campo-blanco border border-campo-borde rounded-xl px-3 py-2 text-xs text-campo-texto focus:outline-none focus:border-campo-verde"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-campo-texto">CUIT del Productor / Empresa *</label>
              <input
                type="text"
                value={cuit}
                onChange={(e) => setCuit(e.target.value)}
                placeholder="30-xxxxxxxx-x"
                className="w-full bg-campo-blanco border border-campo-borde rounded-xl px-3 py-2 text-xs text-campo-texto focus:outline-none focus:border-campo-verde font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-campo-texto">Razón Social *</label>
              <input
                type="text"
                value={razonSocial}
                onChange={(e) => setRazonSocial(e.target.value)}
                placeholder="Razón Social Oficial"
                className="w-full bg-campo-blanco border border-campo-borde rounded-xl px-3 py-2 text-xs text-campo-texto focus:outline-none focus:border-campo-verde"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs font-medium text-campo-texto">Localidad y Provincia</label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-campo-muted absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={localidad}
                  onChange={(e) => setLocalidad(e.target.value)}
                  placeholder="Ej. Trenque Lauquen, Buenos Aires"
                  className="w-full bg-campo-blanco border border-campo-borde rounded-xl pl-9 pr-3 py-2 text-xs text-campo-texto focus:outline-none focus:border-campo-verde"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PASO 2: Perfil Productivo y Superficie */}
      {paso === 2 && (
        <div className="space-y-4 animate-in fade-in duration-200">
          <div className="flex items-center gap-2 text-campo-oliva font-bold text-sm">
            <Tractor className="w-4 h-4" />
            <span>Paso 2: Superficie Total y Perfil Productivo</span>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-campo-texto">Superficie Total Estimada (Hectáreas) *</label>
            <input
              type="number"
              value={hectareasTotales}
              onChange={(e) => setHectareasTotales(e.target.value)}
              placeholder="1250"
              className="w-full bg-campo-blanco border border-campo-borde rounded-xl px-3 py-2 text-xs text-campo-texto focus:outline-none focus:border-campo-verde font-mono"
            />
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium text-campo-texto">Tipo de Explotación Principal</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { id: 'agricola', label: 'Agrícola Puro', desc: 'Granos, siembra y pulverización' },
                { id: 'ganadero', label: 'Ganadero Puro', desc: 'Cría, invernada y manga RFID' },
                { id: 'mixto', label: 'Mixto (Recomendado)', desc: 'Agrícola + Ganadero integrado' }
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPerfil(item.id as 'agricola' | 'ganadero' | 'mixto')}
                  className={`p-3 rounded-2xl border text-left transition-all ${
                    perfil === item.id
                      ? 'bg-campo-arena border-campo-verde text-campo-texto shadow-sm'
                      : 'bg-campo-blanco border-campo-borde text-campo-muted hover:border-campo-oliva'
                  }`}
                >
                  <span className="block font-bold text-xs">{item.label}</span>
                  <span className="text-[11px] text-campo-muted mt-1 block leading-snug">{item.desc}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PASO 3: Primer Lote y Activación */}
      {paso === 3 && (
        <div className="space-y-4 animate-in fade-in duration-200">
          <div className="flex items-center gap-2 text-campo-oliva font-bold text-sm">
            <Layers className="w-4 h-4" />
            <span>Paso 3: Creación de tu Primer Lote de Prueba</span>
          </div>

          <p className="text-xs text-campo-muted">
            Podrás importar tus polígonos KML/KMZ de Google Earth en cualquier momento. Creemos el primer lote para que el tablero nazca con datos:
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-campo-arena/50 p-4 rounded-2xl border border-campo-borde">
            <div className="space-y-1">
              <label className="text-xs font-medium text-campo-texto">Nombre del Lote</label>
              <input
                type="text"
                value={nombreLote1}
                onChange={(e) => setNombreLote1(e.target.value)}
                className="w-full bg-campo-card border border-campo-borde rounded-lg px-3 py-1.5 text-xs text-campo-texto"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-campo-texto">Superficie (ha)</label>
              <input
                type="number"
                value={haLote1}
                onChange={(e) => setHaLote1(e.target.value)}
                className="w-full bg-campo-card border border-campo-borde rounded-lg px-3 py-1.5 text-xs text-campo-texto font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-campo-texto">Cultivo Asignado</label>
              <input
                type="text"
                value={cultivoLote1}
                onChange={(e) => setCultivoLote1(e.target.value)}
                className="w-full bg-campo-card border border-campo-borde rounded-lg px-3 py-1.5 text-xs text-campo-texto"
              />
            </div>
          </div>
        </div>
      )}

      {/* Botones de Navegación */}
      <div className="flex items-center justify-between pt-6 mt-6 border-t border-campo-borde">
        {paso > 1 ? (
          <button
            type="button"
            onClick={() => setPaso((prev) => prev - 1)}
            disabled={isSubmitting}
            className="flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded-xl bg-campo-arena text-campo-texto hover:bg-campo-borde transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Atrás</span>
          </button>
        ) : <div />}

        {paso < 3 ? (
          <button
            type="button"
            onClick={() => setPaso((prev) => prev + 1)}
            className="flex items-center gap-1.5 text-xs font-bold px-5 py-2.5 rounded-xl bg-campo-verde text-white hover:bg-campo-oliva transition-colors shadow-sm"
          >
            <span>Siguiente</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting}
            className="flex items-center gap-2 text-xs font-bold px-6 py-2.5 rounded-xl bg-campo-verde text-white hover:bg-campo-oliva transition-all shadow-md font-mono uppercase tracking-wider disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Creando Campo...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Activar Mi Landa360</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
