import { useState, useEffect } from 'react';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../context/AuthContext';
import { isValidUUID } from '../../services/tenantRbacService';
import { 
  Users, 
  UserPlus, 
  Mail, 
  Shield, 
  CheckCircle2, 
  Clock, 
  Trash2, 
  X,
  Loader2,
  KeyRound,
  Eye,
  EyeOff,
  Copy,
  Check,
  AlertCircle
} from 'lucide-react';

export interface Colaborador {
  id: string;
  email: string;
  nombreCompleto: string;
  rolId: string;
  rolNombre?: string;
  estado: 'activo' | 'invitado';
  telefono?: string;
  createdAt: string;
}

export function ColaboradoresManager() {
  const { tenant, roles, user, esAdmin, funcionesActivas } = useAuth();
  const puedeGestionarColaboradores = esAdmin || funcionesActivas.includes('fn_1_2_usuarios');
  const [colaboradores, setColaboradores] = useState<Colaborador[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);

  const [email, setEmail] = useState('');
  const [nombreCompleto, setNombreCompleto] = useState('');
  const [rolId, setRolId] = useState(roles[1]?.id || roles[0]?.id || '');
  const [telefono, setTelefono] = useState('');
  const [passwordInicial, setPasswordInicial] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [credencialesCreadas, setCredencialesCreadas] = useState<{
    nombre: string;
    email: string;
    rol: string;
    password: string;
  } | null>(null);
  const [copiado, setCopiado] = useState(false);

  const cargarColaboradores = async () => {
    if (!tenant) return;
    setIsLoading(true);

    if (!isValidUUID(tenant.id)) {
      setColaboradores([
        {
          id: 'usr_owner',
          email: user?.email || 'administrador@landa360.com',
          nombreCompleto: user?.nombreCompleto || 'Dueño / Administrador',
          rolId: 'rol_dueno',
          rolNombre: 'Dueño / Administrador',
          estado: 'activo',
          telefono: '+54 9 11 4455-8899',
          createdAt: new Date().toISOString()
        }
      ]);
      setIsLoading(false);
      return;
    }

    try {
      const { data, error } = await supabase
        .from('usuarios')
        .select('id, email, nombre_completo, rol_id, activo, telefono, created_at')
        .eq('tenant_id', tenant.id);

      if (error) throw error;

      if (data && data.length > 0) {
        const mapeados: Colaborador[] = data.map((u) => {
          const r = roles.find((rol) => rol.id === u.rol_id);
          return {
            id: u.id,
            email: u.email,
            nombreCompleto: u.nombre_completo,
            rolId: u.rol_id,
            rolNombre: r ? r.nombre : 'Sin Rol Asignado',
            estado: u.activo ? 'activo' : 'invitado',
            telefono: u.telefono,
            createdAt: u.created_at
          };
        });
        setColaboradores(mapeados);
      } else {
        setColaboradores([
          {
            id: 'usr_owner',
            email: user?.email || 'administrador@landa360.com',
            nombreCompleto: user?.nombreCompleto || 'Dueño / Administrador',
            rolId: roles[0]?.id || 'rol_dueno',
            rolNombre: roles[0]?.nombre || 'Dueño / Administrador',
            estado: 'activo',
            telefono: '+54 9 11 4455-8899',
            createdAt: new Date().toISOString()
          }
        ]);
      }
    } catch {
      setColaboradores([
        {
          id: 'usr_owner',
          email: user?.email || 'administrador@landa360.com',
          nombreCompleto: user?.nombreCompleto || 'Dueño / Administrador',
          rolId: roles[0]?.id || 'rol_dueno',
          rolNombre: roles[0]?.nombre || 'Dueño / Administrador',
          estado: 'activo',
          telefono: '+54 9 11 4455-8899',
          createdAt: new Date().toISOString()
        }
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    cargarColaboradores();
  }, [tenant, roles]);

  useEffect(() => {
    if (!rolId && roles.length > 0) {
      setRolId(roles[1]?.id || roles[0]?.id || '');
    }
  }, [roles, rolId]);

  const handleInvitar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !nombreCompleto.trim() || !tenant) return;

    const passLimpia = passwordInicial.trim();
    if (passLimpia) {
      if (passLimpia.length < 8 || !/[A-Z]/.test(passLimpia) || !/[0-9]/.test(passLimpia)) {
        setFeedbackMsg({
          tipo: 'error',
          texto: 'La contraseña inicial debe tener al menos 8 caracteres, una mayúscula y un número.'
        });
        return;
      }
    }

    setIsSaving(true);
    setFeedbackMsg(null);
    setCredencialesCreadas(null);

    const rolIdFinal = rolId || roles[1]?.id || roles[0]?.id || '';
    const rolSeleccionado = roles.find((r) => r.id === rolIdFinal);

    try {
      if (!isValidUUID(tenant.id) || !isValidUUID(rolIdFinal)) {
        throw new Error('El establecimiento o el rol seleccionado no tienen un UUID válido en la base de datos.');
      }

      const { data: fnData, error: fnError } = await supabase.functions.invoke('crear-colaborador', {
        body: {
          tenantId: tenant.id,
          email: email.trim().toLowerCase(),
          nombreCompleto: nombreCompleto.trim(),
          telefono: telefono.trim() || null,
          rolId: rolIdFinal,
          password: passLimpia || undefined
        }
      });

      if (fnError) {
        let detalle = fnError.message || 'No se pudo invocar la función crear-colaborador.';
        try {
          const ctx = (fnError as { context?: Response }).context;
          if (ctx) {
            const errJson = await ctx.json();
            if (errJson?.error) detalle = errJson.error;
          }
        } catch {}
        throw new Error(detalle);
      }

      if (!fnData?.ok || !fnData?.colaborador) {
        throw new Error(fnData?.error || 'Respuesta inesperada al crear el colaborador.');
      }

      const creado: Colaborador = fnData.colaborador;
      setColaboradores((prev) => {
        const sinDuplicado = prev.filter((c) => c.id !== creado.id && c.email.toLowerCase() !== creado.email.toLowerCase());
        return [...sinDuplicado, creado];
      });

      if (fnData.passwordTemporal) {
        setCredencialesCreadas({
          nombre: creado.nombreCompleto,
          email: creado.email,
          rol: creado.rolNombre || rolSeleccionado?.nombre || 'Colaborador',
          password: fnData.passwordTemporal
        });
      }

      setFeedbackMsg({
        tipo: 'ok',
        texto: fnData.usuarioExistente
          ? `Cuenta existente ${creado.email} vinculada al establecimiento con rol "${creado.rolNombre}" (activa al instante).`
          : `Colaborador ${creado.email} creado y confirmado automáticamente con rol "${creado.rolNombre}".`
      });

      setEmail('');
      setNombreCompleto('');
      setTelefono('');
      setPasswordInicial('');
      setShowPassword(false);
      setModalOpen(false);
    } catch (err: unknown) {
      const error = err as Error;
      console.error('Error al crear colaborador:', error);
      setFeedbackMsg({
        tipo: 'error',
        texto: error.message || 'Ocurrió un error al crear al colaborador. Verificá que la Edge Function crear-colaborador esté desplegada.'
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopiarCredenciales = async () => {
    if (!credencialesCreadas || !tenant) return;
    const texto = [
      `Acceso a Landa360 — ${tenant.nombreFantasia}`,
      `URL: ${window.location.origin}`,
      `Usuario: ${credencialesCreadas.email}`,
      `Contraseña inicial: ${credencialesCreadas.password}`,
      `Rol asignado: ${credencialesCreadas.rol}`
    ].join('\n');
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {}
  };

  const handleEliminar = async (id: string, nombre: string) => {
    if (!confirm(`¿Estás seguro de desvincular a ${nombre} del campo?`)) return;

    setColaboradores((prev) => prev.filter((c) => c.id !== id));
    if (tenant) {
      await supabase.from('usuarios').delete().eq('id', id);
      await supabase.from('audit_log').insert({
        tenant_id: tenant.id,
        tabla_afectada: 'usuarios',
        registro_id: id,
        accion: 'BAJA_COLABORADOR',
        valores_anteriores: { nombre }
      });
    }
  };

  return (
    <div className="space-y-4">
      {/* Barra de Título y Botón */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-campo-card p-5 rounded-2xl border border-campo-borde shadow-sm">
        <div>
          <h2 className="text-lg font-bold text-campo-texto">
            Colaboradores e Invitaciones por Email
          </h2>
          <p className="text-xs text-campo-muted">
            Administrá quién tiene acceso a tu campo y qué rol jerárquico desempeña.
          </p>
        </div>

        {puedeGestionarColaboradores ? (
          <button
            onClick={() => setModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-campo-verde hover:bg-campo-oliva text-white font-bold text-xs uppercase tracking-wider font-mono transition-all shadow-sm self-start sm:self-auto shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            <span>Invitar Colaborador</span>
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-campo-arena text-campo-muted border border-campo-borde text-[11px] font-mono font-semibold self-start sm:self-auto shrink-0">
            <Shield className="w-3.5 h-3.5" />
            <span>Solo lectura (Rol Operativo)</span>
          </span>
        )}
      </div>

      {/* Feedback Alert */}
      {feedbackMsg && (
        <div className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 animate-in fade-in ${
          feedbackMsg.tipo === 'ok'
            ? 'bg-emerald-50 border-campo-exito/30 text-campo-exito'
            : 'bg-red-50 border-campo-error/30 text-campo-error'
        }`}>
          <div className="flex items-center gap-2">
            {feedbackMsg.tipo === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedbackMsg.texto}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackMsg(null)}
            className="opacity-60 hover:opacity-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Tarjeta de Credenciales Listas para Compartir */}
      {credencialesCreadas && (
        <div className="p-4 rounded-2xl bg-emerald-50/80 border border-campo-exito/40 text-xs space-y-2 animate-in fade-in">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-campo-bosque">
              <KeyRound className="w-4 h-4 text-campo-verde" />
              <span>Acceso inmediato creado para {credencialesCreadas.nombre} (sin confirmación de email)</span>
            </div>
            <button
              type="button"
              onClick={() => setCredencialesCreadas(null)}
              className="text-campo-muted hover:text-campo-texto"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-white/80 p-3 rounded-xl border border-campo-borde font-mono text-[11px]">
            <div>
              <span className="text-campo-muted block text-[10px]">CORREO</span>
              <span className="font-bold text-campo-texto">{credencialesCreadas.email}</span>
            </div>
            <div>
              <span className="text-campo-muted block text-[10px]">CONTRASEÑA INICIAL</span>
              <span className="font-bold text-campo-bosque">{credencialesCreadas.password}</span>
            </div>
            <div>
              <span className="text-campo-muted block text-[10px]">ROL ASIGNADO</span>
              <span className="font-bold text-campo-oliva">{credencialesCreadas.rol}</span>
            </div>
          </div>
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={handleCopiarCredenciales}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-campo-verde hover:bg-campo-oliva text-white font-bold text-[11px] transition-colors"
            >
              {copiado ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiado ? '¡Credenciales copiadas!' : 'Copiar credenciales para WhatsApp'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Tabla de Colaboradores */}
      <div className="bg-campo-card border border-campo-borde rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-campo-arena/60 text-campo-texto font-mono uppercase text-[11px] border-b border-campo-borde">
              <tr>
                <th className="py-3 px-4">Colaborador</th>
                <th className="py-3 px-4">Correo Electrónico</th>
                <th className="py-3 px-4">Rol Asignado</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-campo-borde/70 text-campo-texto">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-campo-muted font-mono">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-campo-verde" />
                    <span>Cargando colaboradores de Supabase...</span>
                  </td>
                </tr>
              ) : colaboradores.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-campo-muted font-mono">
                    No hay colaboradores cargados todavía. Hacé clic en "Invitar Colaborador".
                  </td>
                </tr>
              ) : (
                colaboradores.map((c) => (
                  <tr key={c.id} className="hover:bg-campo-arena/30 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-bold text-campo-texto flex items-center gap-2">
                        <Users className="w-3.5 h-3.5 text-campo-verde" />
                        <span>{c.nombreCompleto}</span>
                      </div>
                      {c.telefono && (
                        <span className="text-[10px] text-campo-muted block font-mono">{c.telefono}</span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-campo-muted">
                      {c.email}
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-campo-arena text-campo-bosque border border-campo-borde font-semibold text-[11px]">
                        <Shield className="w-3 h-3 text-campo-verde" />
                        <span>{c.rolNombre}</span>
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {c.estado === 'activo' ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-campo-exito bg-emerald-50 px-2 py-0.5 rounded border border-campo-exito/30 font-semibold">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Activo</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-campo-alerta bg-amber-50 px-2 py-0.5 rounded border border-campo-alerta/30 font-semibold">
                          <Clock className="w-3 h-3" />
                          <span>Invitación Pendiente</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {puedeGestionarColaboradores &&
                        c.id !== 'usr_owner' &&
                        c.id !== user?.id &&
                        c.email.toLowerCase() !== (user?.email || '').toLowerCase() &&
                        !(c.rolNombre || '').toLowerCase().includes('dueño') && (
                        <button
                          onClick={() => handleEliminar(c.id, c.nombreCompleto)}
                          title="Desvincular del campo"
                          className="p-1.5 rounded-lg text-campo-muted hover:text-campo-error hover:bg-red-50 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL INVITAR COLABORADOR */}
      {modalOpen && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-campo-card border border-campo-borde rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 animate-in fade-in zoom-in-95 text-campo-texto">
            <div className="flex items-center justify-between border-b border-campo-borde pb-3">
              <div className="flex items-center gap-2 font-bold text-sm text-campo-texto">
                <UserPlus className="w-4 h-4 text-campo-verde" />
                <span>Invitar Colaborador al Campo</span>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="text-campo-muted hover:text-campo-texto"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleInvitar} autoComplete="off" className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-campo-texto">Nombre Completo *</label>
                <input
                  type="text"
                  name="colaborador_nombre"
                  autoComplete="off"
                  value={nombreCompleto}
                  onChange={(e) => setNombreCompleto(e.target.value)}
                  placeholder="Ej. Ing. Martín Gómez"
                  className="w-full bg-campo-blanco border border-campo-borde rounded-xl px-3 py-2 text-xs text-campo-texto focus:outline-none focus:border-campo-verde"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-campo-texto">Correo Electrónico *</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-campo-muted absolute left-3 top-2.5" />
                  <input
                    type="email"
                    name="colaborador_email"
                    autoComplete="off"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="martin.gomez@agroempresa.com"
                    className="w-full bg-campo-blanco border border-campo-borde rounded-xl pl-9 pr-3 py-2 text-xs text-campo-texto focus:outline-none focus:border-campo-verde font-mono"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-campo-texto">Teléfono / WhatsApp (Opcional)</label>
                <input
                  type="tel"
                  name="colaborador_telefono"
                  autoComplete="off"
                  value={telefono}
                  onChange={(e) => setTelefono(e.target.value)}
                  placeholder="+54 9 2392 458921"
                  className="w-full bg-campo-blanco border border-campo-borde rounded-xl px-3 py-2 text-xs text-campo-texto focus:outline-none focus:border-campo-verde font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-campo-texto">Contraseña Inicial (Opcional — Auto-generada si queda vacía)</label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-campo-muted absolute left-3 top-2.5" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="colaborador_nueva_clave"
                    autoComplete="new-password"
                    value={passwordInicial}
                    onChange={(e) => setPasswordInicial(e.target.value)}
                    placeholder="Dejar vacío para generar clave segura automática"
                    className="w-full bg-campo-blanco border border-campo-borde rounded-xl pl-9 pr-9 py-2 text-xs text-campo-texto focus:outline-none focus:border-campo-verde font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-2.5 text-campo-muted hover:text-campo-texto"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <span className="text-[10px] text-campo-muted block">
                  La cuenta se crea ya confirmada y activa al instante (mín. 8 caracteres, 1 mayúscula y 1 número si la definís manualmente).
                </span>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-campo-texto">Rol a Asignar *</label>
                <select
                  value={rolId}
                  onChange={(e) => setRolId(e.target.value)}
                  className="w-full bg-campo-blanco border border-campo-borde rounded-xl px-3 py-2 text-xs text-campo-texto focus:outline-none focus:border-campo-verde font-semibold cursor-pointer"
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id} className="bg-campo-card text-campo-texto">
                      {r.nombre} ({r.funcionesIds.length} funciones activas)
                    </option>
                  ))}
                </select>
                <span className="text-[10px] text-campo-muted block mt-1">
                  El colaborador heredará los permisos del rol seleccionado.
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-campo-borde">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="text-xs font-semibold px-4 py-2 rounded-xl bg-campo-arena text-campo-texto hover:bg-campo-borde"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex items-center gap-1.5 text-xs font-bold px-5 py-2 rounded-xl bg-campo-verde text-white hover:bg-campo-oliva font-mono uppercase tracking-wider transition-all disabled:opacity-50"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Enviando...</span>
                    </>
                  ) : (
                    <>
                      <span>Enviar Invitación</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
