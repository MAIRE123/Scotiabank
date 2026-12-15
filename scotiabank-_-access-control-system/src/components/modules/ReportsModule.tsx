import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import { apiFetch, ApiError, exportCsvFile, formatDateTimeEs } from '../../api/client';

const REPORT_TYPES = [
  { id: 'users', title: '1. Reporte de usuarios', desc: 'Directorio de empleados, roles, estados y último acceso.' },
  { id: 'roles', title: '2. Reporte de roles y permisos', desc: 'Matriz RBAC vigente y responsable de autorización.' },
  { id: 'activities', title: '3. Reporte de actividades', desc: 'Historial cronológico completo de eventos del sistema.' },
  { id: 'rejected', title: '4. Reporte de operaciones rechazadas', desc: 'Intentos denegados e incidentes por falta de permisos.' },
  { id: 'audit', title: '5. Reporte de auditoría', desc: 'Trazabilidad integral con valores anteriores, nuevos y hashes.' },
  { id: 'reviews', title: '6. Reporte de revisión de accesos', desc: 'Estado de certificaciones periódicas por empleado.' },
  { id: 'alerts', title: '7. Reporte de alertas', desc: 'Alertas de seguridad por nivel de severidad y estado.' },
];

interface ReportPayload {
  type: string;
  title: string;
  generatedAt: string;
  generatedBy: string;
  columns: string[];
  rows: (string | number)[][];
}

export function ReportsModule({
  onNotify,
}: {
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', title: string, detail?: string) => void;
}) {
  const [selectedType, setSelectedType] = useState('users');
  const [report, setReport] = useState<ReportPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReport = async (type: string) => {
    setSelectedType(type);
    setLoading(true);
    try {
      const res = await apiFetch<ReportPayload>(`/api/reports/${type}`);
      setReport(res);
    } catch (err) {
      if (err instanceof ApiError) {
        onNotify('error', 'No se pudo generar el reporte', err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport('users');
  }, []);

  const handleExportCsv = () => {
    if (!report) return;
    exportCsvFile(
      `reporte_${report.type}_scotiabank_caso4_${new Date().toISOString().slice(0, 10)}.csv`,
      report.columns,
      report.rows
    );
    onNotify('success', 'Reporte exportado en CSV', `${report.title} descargado correctamente.`);
  };

  return (
    <div className="space-y-6">
      {/* Report Selector Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 no-print">
        {REPORT_TYPES.map((rep) => {
          const active = selectedType === rep.id;
          return (
            <button
              key={rep.id}
              type="button"
              onClick={() => loadReport(rep.id)}
              className={`text-left p-4 rounded-lg border transition-colors cursor-pointer ${
                active ? 'bg-white border-[#EC111A] ring-1 ring-[#EC111A]' : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <FileSpreadsheet className={`w-4 h-4 shrink-0 ${active ? 'text-[#EC111A]' : 'text-slate-400'}`} />
                <span>{rep.title}</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">{rep.desc}</p>
            </button>
          );
        })}
      </div>

      {/* Report Preview Surface */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-[11px] font-medium text-slate-500">
              SCOTIABANK | ACCESS CONTROL SYSTEM · PROTOTIPO ACADÉMICO – DATOS FICTICIOS
            </p>
            <h3 className="text-base font-bold text-slate-900 mt-0.5">
              {report?.title || 'Generando reporte...'}
            </h3>
            {report && (
              <p className="text-xs text-slate-500 mt-1">
                Generado por: <strong className="text-slate-700">{report.generatedBy}</strong> · Fecha: <span className="font-mono">{formatDateTimeEs(report.generatedAt)}</span> · Filas: <span className="font-mono">{report.rows.length}</span>
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 no-print shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!report}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Versión imprimible</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!report}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#EC111A] hover:bg-[#C80D15] rounded-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Exportar CSV</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-10 text-center text-xs text-slate-500">Compilando datos del reporte...</div>
          ) : !report || report.rows.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No existen registros para este reporte en el estado actual.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  {report.columns.map((col) => (
                    <th key={col} className="py-3 px-4 whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {report.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="py-2.5 px-4 text-slate-700">
                        {String(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
