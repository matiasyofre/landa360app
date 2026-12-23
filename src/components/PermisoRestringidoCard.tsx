import React from 'react';
import { Lock } from 'lucide-react';

interface PermisoRestringidoCardProps {
  codigo: string;
  titulo: string;
  descripcion: string;
}

export const PermisoRestringidoCard: React.FC<PermisoRestringidoCardProps> = ({
  codigo,
  titulo,
  descripcion,
}) => {
  return (
    <div className="bg-campo-card border border-campo-borde rounded-2xl p-10 text-center max-w-xl mx-auto my-8 shadow-sm">
      <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto mb-3">
        <Lock className="w-6 h-6" />
      </div>
      <span className="inline-block px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-mono text-[10px] font-bold uppercase mb-2">
        Permiso Requerido: {codigo}
      </span>
      <h3 className="text-base font-extrabold text-campo-texto">{titulo}</h3>
      <p className="text-xs text-campo-muted mt-1.5 leading-relaxed">{descripcion}</p>
    </div>
  );
};
