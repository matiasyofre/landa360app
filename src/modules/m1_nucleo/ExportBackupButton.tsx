import { useState } from 'react';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../context/AuthContext';
import { isValidUUID } from '../../services/tenantRbacService';
import { agricolaService } from '../../services/agricolaService';
import { ganaderiaService } from '../../services/ganaderiaService';
import { stockService } from '../../services/stockService';
import { finanzasService } from '../../services/finanzasService';
import { climaMaquinariaService } from '../../services/climaMaquinariaService';
import { 
  Download, 
  ShieldCheck, 
  Database, 
  Loader2,
  HardDrive
} from 'lucide-react';

export function ExportBackupButton() {
  const { tenant, user } = useAuth();
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [lastExportDate, setLastExportDate] = useState<string | null>(null);

  const handleExport = async () => {
    if (!tenant) return;
    setIsExporting(true);

    try {
      const tenantUuid = isValidUUID(tenant.id);
      const [
        tenantsRes,
        rolesRes,
        rolFuncionesRes,
        usuariosRes,
        auditRes,
        campanasM2,
        cultivosM2,
        lotesM2,
        otsM2,
        monitoreosM2,
        silosM4,
        movGranosM4,
        insumosM4,
        movInsumosM4,
        pedidosM4,
        auditoriasM4,
        cuentasM5,
        comprobantesM5,
        chequesM5,
        movCajaM5,
        cobranzasM5,
        pluviometrosM6,
        lluviasM6,
        eventosM6,
        maquinariaM6,
        lecturasM6,
        servicesM6,
        nominaM6
      ] = await Promise.all([
        tenantUuid ? supabase.from('tenants').select('*').eq('id', tenant.id) : Promise.resolve({ data: [tenant] }),
        tenantUuid ? supabase.from('roles').select('*').eq('tenant_id', tenant.id) : Promise.resolve({ data: [] }),
        tenantUuid ? supabase.from('rol_funciones').select('*').eq('tenant_id', tenant.id) : Promise.resolve({ data: [] }),
        tenantUuid ? supabase.from('usuarios').select('*').eq('tenant_id', tenant.id) : Promise.resolve({ data: [] }),
        tenantUuid ? supabase.from('audit_log').select('*').eq('tenant_id', tenant.id) : Promise.resolve({ data: [] }),
        agricolaService.obtenerCampanas(tenant.id).catch(() => []),
        agricolaService.obtenerCultivos(tenant.id).catch(() => []),
        agricolaService.obtenerLotes(tenant.id).catch(() => []),
        agricolaService.obtenerOTs(tenant.id).catch(() => []),
        agricolaService.obtenerMonitoreos(tenant.id).catch(() => []),
        stockService.obtenerSilos(tenant.id).catch(() => []),
        stockService.obtenerMovimientosGranos(tenant.id).catch(() => []),
        stockService.obtenerInsumos(tenant.id).catch(() => []),
        stockService.obtenerMovimientosInsumos(tenant.id).catch(() => []),
        stockService.obtenerPedidosReposicion(tenant.id).catch(() => []),
        stockService.obtenerAjustesAuditoria(tenant.id).catch(() => []),
        finanzasService.obtenerCuentas(tenant.id).catch(() => []),
        finanzasService.obtenerComprobantes(tenant.id).catch(() => []),
        finanzasService.obtenerCheques(tenant.id).catch(() => []),
        finanzasService.obtenerMovimientosCaja(tenant.id).catch(() => []),
        finanzasService.obtenerCobranzas(tenant.id).catch(() => []),
        climaMaquinariaService.obtenerPluviometros(tenant.id).catch(() => []),
        climaMaquinariaService.obtenerLluvias(tenant.id).catch(() => []),
        climaMaquinariaService.obtenerEventosAdversos(tenant.id).catch(() => []),
        climaMaquinariaService.obtenerMaquinaria(tenant.id).catch(() => []),
        climaMaquinariaService.obtenerLecturasHorometro(tenant.id).catch(() => []),
        climaMaquinariaService.obtenerServicesMaquinaria(tenant.id).catch(() => []),
        climaMaquinariaService.obtenerNomina(tenant.id).catch(() => [])
      ]);

      const campanaActiva = campanasM2.find((c) => c.activa) || campanasM2[0];
      const margenesM2 = campanaActiva
        ? await agricolaService.obtenerMargenesBrutos(tenant.id, campanaActiva.id).catch(() => [])
        : [];

      const backupData = {
        metadata: {
          sistema: 'Landa360',
          version: 'Escenario A (M1–M6 Completo)',
          tenantId: tenant.id,
          cuit: tenant.cuit,
          nombreFantasia: tenant.nombreFantasia,
          fechaExportacion: new Date().toISOString(),
          generadoPor: user?.nombreCompleto || 'Propietario / Administrador'
        },
        m1_nucleo: {
          establecimiento: tenantsRes.data || [tenant],
          roles: rolesRes.data || [],
          rolFunciones: rolFuncionesRes.data || [],
          usuarios: usuariosRes.data || [],
          bitacoraAuditoria: auditRes.data || []
        },
        m2_agricola: {
          campanas: campanasM2,
          cultivos: cultivosM2,
          lotes: lotesM2,
          ordenesTrabajo: otsM2,
          monitoreosPlagas: monitoreosM2,
          margenesBrutos: margenesM2
        },
        m3_ganaderia: {
          categorias: ganaderiaService.getCategorias(),
          rodeos: ganaderiaService.getRodeos(),
          potreros: ganaderiaService.getPotreros(),
          razas: ganaderiaService.getRazas(),
          farmacos: ganaderiaService.getFarmacos(),
          animales: ganaderiaService.getAnimales(),
          movimientos: ganaderiaService.getMovimientos(),
          pesadas: ganaderiaService.getPesadas(),
          eventosSanitarios: ganaderiaService.getEventosSanitarios(),
          costos: ganaderiaService.getCostos()
        },
        m4_stock: {
          silos: silosM4,
          movimientosGranos: movGranosM4,
          insumos: insumosM4,
          movimientosInsumos: movInsumosM4,
          pedidosReposicion: pedidosM4,
          auditoriasGalpon: auditoriasM4
        },
        m5_finanzas: {
          cuentas: cuentasM5,
          comprobantes: comprobantesM5,
          cheques: chequesM5,
          movimientosCaja: movCajaM5,
          cobranzasProyectadas: cobranzasM5
        },
        m6_clima_maquinaria: {
          pluviometros: pluviometrosM6,
          lluvias: lluviasM6,
          eventosAdversos: eventosM6,
          maquinaria: maquinariaM6,
          lecturasHorometro: lecturasM6,
          servicesMaquinaria: servicesM6,
          nominaPrestadores: nominaM6
        }
      };

      const blob = new Blob([JSON.stringify(backupData, null, 2)], {
        type: 'application/json;charset=utf-8'
      });
      const objectUrl = URL.createObjectURL(blob);

      const downloadAnchor = document.createElement('a');
      const filename = `backup_landa360_${tenant.cuit.replace(/[^0-9]/g, '')}_${new Date().toISOString().split('T')[0]}.json`;
      downloadAnchor.setAttribute('href', objectUrl);
      downloadAnchor.setAttribute('download', filename);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

      if (tenantUuid) {
        await supabase.from('audit_log').insert({
          tenant_id: tenant.id,
          tabla_afectada: 'sistema',
          accion: 'EXPORTACION_BACKUP_COMPLETO',
          valores_nuevos: { archivo: filename, modulos: ['M1', 'M2', 'M3', 'M4', 'M5'], fecha: new Date().toISOString() }
        });
      }

      setLastExportDate(new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }));
    } catch (err) {
      console.error('Error al exportar datos:', err);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="bg-campo-card border border-campo-borde rounded-2xl p-6 space-y-4 shadow-sm text-campo-texto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-campo-borde pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-campo-arena text-campo-bosque border border-campo-borde">
              FN-1.5 &bull; Soberanía Total de Datos
            </span>
            <span className="text-xs text-campo-muted">Resguardo Patrimonial</span>
          </div>
          <h3 className="text-lg font-bold text-campo-texto mt-1">
            Respaldo Integral y Exportación en 1 Clic
          </h3>
          <p className="text-xs text-campo-muted">
            Tus datos son 100% tuyos. Podés descargar una copia completa y estructurada de la información de tu campo en cualquier momento sin depender de nadie.
          </p>
        </div>

        <button
          onClick={handleExport}
          disabled={isExporting}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-campo-verde hover:bg-campo-oliva text-white font-bold text-xs uppercase tracking-wider font-mono transition-all shadow-sm disabled:opacity-50 shrink-0 self-start sm:self-auto"
        >
          {isExporting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Compilando Backup...</span>
            </>
          ) : (
            <>
              <Download className="w-4 h-4" />
              <span>Descargar Copia Completa</span>
            </>
          )}
        </button>
      </div>

      {/* Grid de Estado del Respaldo */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-campo-blanco p-4 rounded-xl border border-campo-borde flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-campo-arena text-campo-bosque flex items-center justify-center shrink-0">
            <Database className="w-5 h-5 text-campo-verde" />
          </div>
          <div>
            <span className="text-[10px] font-mono text-campo-muted block uppercase font-semibold">Formato de Exportación</span>
            <span className="text-xs font-bold text-campo-texto font-mono">JSON Estándar Universal</span>
          </div>
        </div>

        <div className="bg-campo-blanco p-4 rounded-xl border border-campo-borde flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-campo-arena text-campo-bosque flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-campo-oliva" />
          </div>
          <div>
            <span className="text-[10px] font-mono text-campo-muted block uppercase font-semibold">Cifrado de Base</span>
            <span className="text-xs font-bold text-campo-texto font-mono">PostgreSQL AES-256</span>
          </div>
        </div>

        <div className="bg-campo-blanco p-4 rounded-xl border border-campo-borde flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-campo-arena text-campo-bosque flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5 text-campo-tierra" />
          </div>
          <div>
            <span className="text-[10px] font-mono text-campo-muted block uppercase font-semibold">Última Descarga</span>
            <span className="text-xs font-bold text-campo-oliva font-mono">
              {lastExportDate ? `Hoy a las ${lastExportDate}` : 'Sin descargas previas'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
