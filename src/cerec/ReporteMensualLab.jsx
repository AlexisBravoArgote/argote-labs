import { Fragment, useEffect, useMemo, useState } from "react";
import { supabase } from "../supabase";
import {
    buildReporteMensual,
    etiquetaMes,
    exportReporteExcel,
    rangoMes,
    SIN_REGISTRO,
    ETIQUETA_REPORTE,
} from "./reporteMensualUtils";

function mesActual() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function ReporteMensualLab({ obtenerNombreTratamiento }) {
    const [mes, setMes] = useState(mesActual);
    const [trabajos, setTrabajos] = useState([]);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState("");
    const [exportando, setExportando] = useState(false);
    const [grupoAbierto, setGrupoAbierto] = useState(null);
    const [persona, setPersona] = useState("");

    useEffect(() => {
        let cancelado = false;

        async function cargar() {
            setCargando(true);
            setError("");
            const { inicio, fin } = rangoMes(mes);

            const { data, error: err } = await supabase
                .from("jobs")
                .select(
                    "id, treatment_type, treatment_name, patient_name, pieza, doctor, status, completed_at, completed_by"
                )
                .eq("status", "completed")
                .gte("completed_at", inicio)
                .lte("completed_at", fin)
                .order("completed_at", { ascending: false });

            if (cancelado) return;

            if (err) {
                setError(err.message);
                setTrabajos([]);
                setCargando(false);
                return;
            }

            const jobIds = (data ?? []).map((t) => t.id);
            const reportes = [];
            // `.in()` va por query string: en lotes para no romper la URL en meses con muchos trabajos.
            for (let i = 0; i < jobIds.length; i += 80) {
                const { data: lote } = await supabase
                    .from("job_reports")
                    .select("id, job_id, report_type, description, reported_by, created_at")
                    .in("job_id", jobIds.slice(i, i + 80))
                    .order("created_at", { ascending: true });
                reportes.push(...(lote ?? []));
            }
            if (cancelado) return;

            const ids = [...new Set([
                ...(data ?? []).map((t) => t.completed_by),
                ...reportes.map((r) => r.reported_by),
            ].filter(Boolean))];
            const { data: perfiles } = ids.length
                ? await supabase.from("profiles").select("id, full_name").in("id", ids)
                : { data: [] };
            if (cancelado) return;

            const nombres = new Map((perfiles ?? []).map((p) => [p.id, p.full_name || "Sin nombre"]));
            const reportesPorTrabajo = new Map();
            for (const r of reportes) {
                if (!reportesPorTrabajo.has(r.job_id)) reportesPorTrabajo.set(r.job_id, []);
                reportesPorTrabajo.get(r.job_id).push({
                    id: r.id,
                    tipo: r.report_type,
                    descripcion: r.description,
                    reportado_por: nombres.get(r.reported_by) || "Usuario desconocido",
                    fecha: r.created_at,
                });
            }

            setTrabajos(
                (data ?? []).map((t) => ({
                    ...t,
                    completed_by_name: t.completed_by ? nombres.get(t.completed_by) || "Usuario desconocido" : null,
                    reportes: reportesPorTrabajo.get(t.id) ?? [],
                }))
            );
            setCargando(false);
        }

        void cargar();
        return () => {
            cancelado = true;
        };
    }, [mes]);

    const reporteCompleto = useMemo(
        () => buildReporteMensual(trabajos, obtenerNombreTratamiento),
        [trabajos, obtenerNombreTratamiento]
    );

    const reporte = useMemo(() => {
        if (!persona) return reporteCompleto;
        const filtrados = trabajos.filter((t) => (t.completed_by_name || SIN_REGISTRO) === persona);
        return buildReporteMensual(filtrados, obtenerNombreTratamiento);
    }, [persona, trabajos, reporteCompleto, obtenerNombreTratamiento]);

    async function handleExportar() {
        setExportando(true);
        try {
            await exportReporteExcel(reporte, persona ? `${mes}-${persona}` : mes, etiquetaMes(mes));
        } catch (e) {
            setError(`No se pudo exportar: ${e.message}`);
        } finally {
            setExportando(false);
        }
    }

    const etiqueta = etiquetaMes(mes);

    return (
        <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
                <div>
                    <h2 className="text-2xl font-bold text-gray-800">Producción del mes</h2>
                    <p className="text-sm text-gray-500 mt-1">
                        Trabajos finalizados en <span className="capitalize">{etiqueta}</span>
                        {persona && <> · por <span className="font-semibold text-gray-700">{persona}</span></>}
                    </p>
                </div>
                <div className="flex flex-wrap gap-3">
                    <label className="text-sm font-medium text-gray-600 w-48">
                        Mes
                        <input
                            type="month"
                            value={mes}
                            onChange={(e) => { setMes(e.target.value); setPersona(""); }}
                            className="mt-1 block w-full h-10 border border-gray-200 rounded-xl px-3 text-sm bg-white"
                        />
                    </label>
                    <label className="text-sm font-medium text-gray-600 w-48">
                        Finalizado por
                        <select
                            value={persona}
                            onChange={(e) => { setPersona(e.target.value); setGrupoAbierto(null); }}
                            className="mt-1 block w-full h-10 border border-gray-200 rounded-xl px-3 text-sm bg-white"
                        >
                            <option value="">Todos</option>
                            {reporteCompleto.porPersona.map((p) => (
                                <option key={p.nombre} value={p.nombre}>{p.nombre} ({p.totalTrabajos})</option>
                            ))}
                        </select>
                    </label>
                    <label className="text-sm font-medium text-gray-600 w-48">
                        Exportar
                        <button
                            type="button"
                            onClick={() => void handleExportar()}
                            disabled={exportando || cargando || trabajos.length === 0}
                            className="mt-1 flex w-full h-10 items-center justify-center gap-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
                        >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                            />
                        </svg>
                        {exportando ? "Exportando…" : "Exportar Excel"}
                        </button>
                    </label>
                </div>
            </div>

            {error && (
                <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                    {error}
                </div>
            )}

            {cargando ? (
                <div className="text-center py-12">
                    <div className="w-10 h-10 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin mx-auto mb-3" />
                    <p className="text-gray-500 text-sm">Cargando reporte…</p>
                </div>
            ) : (
                <>
                    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                        <StatCard
                            label="Restauraciones"
                            value={reporte.totalRestauraciones}
                            sub="piezas contabilizadas"
                            color="blue"
                        />
                        <StatCard
                            label="Guardas"
                            value={reporte.totalExocadGuardas}
                            sub="EXOCAD"
                            color="orange"
                        />
                        <StatCard
                            label="Modelos"
                            value={reporte.totalExocadModelos}
                            sub="EXOCAD"
                            color="orange"
                        />
                        <StatCard
                            label="Trabajos"
                            value={reporte.totalTrabajos}
                            sub="finalizados"
                            color="gray"
                        />
                        <StatCard
                            label="Con error / falla"
                            value={reporte.totalConReporte}
                            sub={`${reporte.totalConError} error · ${reporte.totalConFalla} falla`}
                            color="red"
                        />
                    </div>

                    {reporte.totalTrabajos === 0 ? (
                        <div className="text-center py-12 bg-white rounded-2xl border border-gray-200">
                            <p className="text-gray-500">No hay trabajos finalizados en este mes.</p>
                        </div>
                    ) : (
                        <div className="space-y-6">
                            <PorPersonaSeccion
                                personas={reporteCompleto.porPersona}
                                totalTrabajos={reporteCompleto.totalTrabajos}
                                seleccionada={persona}
                                onSeleccionar={(nombre) => { setPersona(persona === nombre ? "" : nombre); setGrupoAbierto(null); }}
                            />

                            <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide">
                                Por tipo de tratamiento{persona && ` · ${persona}`}
                            </h3>

                            <GruposSeccion
                                titulo="CEREC"
                                badgeClass="bg-blue-100 text-blue-800"
                                grupos={reporte.gruposCerec}
                                grupoAbierto={grupoAbierto}
                                setGrupoAbierto={setGrupoAbierto}
                                unidad="piezas"
                            />

                            <GruposSeccion
                                titulo="EXOCAD"
                                badgeClass="bg-orange-100 text-orange-800"
                                grupos={reporte.gruposExocad}
                                grupoAbierto={grupoAbierto}
                                setGrupoAbierto={setGrupoAbierto}
                                unidad="trabajos"
                            />
                        </div>
                    )}
                </>
            )}
        </div>
    );
}

function GruposSeccion({ titulo, badgeClass, grupos, grupoAbierto, setGrupoAbierto, unidad }) {
    if (grupos.length === 0) {
        return (
            <div>
                <div className="flex items-center gap-2 mb-3">
                    <span className={`text-xs font-bold uppercase tracking-wide px-2.5 py-1 rounded-lg ${badgeClass}`}>
                        {titulo}
                    </span>
                </div>
                <p className="text-sm text-gray-400 pl-1">Sin trabajos finalizados en este mes.</p>
            </div>
        );
    }

    return (
        <div>
            <div className="flex items-center gap-2 mb-3">
                <span className={`text-xs font-bold uppercase tracking-wide px-2.5 py-1 rounded-lg ${badgeClass}`}>
                    {titulo}
                </span>
            </div>
            <div className="space-y-3">
                {grupos.map((grupo) => {
                    const key = `${titulo}-${grupo.treatment_type}`;
                    const abierto = grupoAbierto === key;
                    return (
                        <div
                            key={key}
                            className="bg-white rounded-2xl border border-gray-200 overflow-hidden"
                        >
                            <button
                                type="button"
                                onClick={() => setGrupoAbierto(abierto ? null : key)}
                                className="w-full flex items-center justify-between gap-3 px-4 py-3 sm:px-5 sm:py-4 text-left hover:bg-gray-50 transition-colors"
                            >
                                <div className="min-w-0">
                                    <div className="font-semibold text-gray-900">{grupo.label}</div>
                                </div>
                                <div className="flex items-center gap-3 shrink-0">
                                    <span className="text-lg font-bold text-blue-700 tabular-nums">
                                        {grupo.count}
                                    </span>
                                    <span className="text-xs text-gray-500 hidden sm:inline">{unidad}</span>
                                    <svg
                                        className={`w-5 h-5 text-gray-400 transition-transform ${abierto ? "rotate-180" : ""}`}
                                        fill="none"
                                        stroke="currentColor"
                                        viewBox="0 0 24 24"
                                    >
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                    </svg>
                                </div>
                            </button>

                            {abierto && (
                                <div className="border-t border-gray-100 px-2 pb-3 sm:px-4 sm:pb-4 overflow-x-auto">
                                    <table className="w-full text-sm mt-2 min-w-[560px]">
                                        <thead>
                                            <tr className="text-left text-xs text-gray-500 uppercase">
                                                <th className="py-2 px-2 font-semibold">ID paciente</th>
                                                <th className="py-2 px-2 font-semibold">Piezas</th>
                                                <th className="py-2 px-2 font-semibold hidden sm:table-cell">Doctor</th>
                                                <th className="py-2 px-2 font-semibold">Finalizado por</th>
                                                <th className="py-2 px-2 font-semibold">Finalizado</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {grupo.trabajos.map((t) => (
                                                <Fragment key={t.id}>
                                                    <tr className={`border-t border-gray-50 hover:bg-gray-50/80 ${t.reportes.length ? "bg-red-50/40" : ""}`}>
                                                        <td className="py-2.5 px-2 font-medium text-gray-800">
                                                            {t.patient_name}
                                                            {t.reportes.length > 0 && (
                                                                <span className="ml-2 text-[10px] font-bold uppercase bg-red-100 text-red-700 px-1.5 py-0.5 rounded">
                                                                    {t.reportes.length === 1 ? ETIQUETA_REPORTE[t.reportes[0].tipo] : `${t.reportes.length} reportes`}
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td className="py-2.5 px-2 text-gray-700">{t.piezas}</td>
                                                        <td className="py-2.5 px-2 text-gray-600 hidden sm:table-cell">{t.doctor}</td>
                                                        <td className="py-2.5 px-2 text-gray-700 font-medium">{t.finalizado_por}</td>
                                                        <td className="py-2.5 px-2 text-gray-500 text-xs whitespace-nowrap">{t.completed_at_fmt}</td>
                                                    </tr>
                                                    {t.reportes.length > 0 && (
                                                        <tr className="bg-red-50/40">
                                                            <td colSpan={5} className="px-2 pb-3">
                                                                <div className="space-y-1.5">
                                                                    {t.reportes.map((r) => (
                                                                        <div key={r.id} className="flex gap-2 text-xs bg-white border border-red-200 rounded-lg px-3 py-2">
                                                                            <span className={`font-bold uppercase flex-shrink-0 ${r.tipo === "error" ? "text-red-700" : "text-orange-700"}`}>
                                                                                {ETIQUETA_REPORTE[r.tipo] || r.tipo}
                                                                            </span>
                                                                            <span className="text-gray-800 flex-1">{r.descripcion}</span>
                                                                            <span className="text-gray-400 whitespace-nowrap">
                                                                                {r.reportado_por} · {new Date(r.fecha).toLocaleDateString("es-MX")}
                                                                            </span>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    )}
                                                </Fragment>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

function PorPersonaSeccion({ personas, totalTrabajos, seleccionada, onSeleccionar }) {
    const maximo = Math.max(1, ...personas.map((p) => p.totalTrabajos));
    return (
        <div>
            <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide mb-3">
                Finalizados por persona
            </h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {personas.map((p) => {
                    const activa = seleccionada === p.nombre;
                    const porcentaje = Math.round((p.totalTrabajos / totalTrabajos) * 100);
                    return (
                        <button
                            key={p.nombre}
                            type="button"
                            onClick={() => onSeleccionar(p.nombre)}
                            className={`text-left bg-white rounded-2xl border p-4 transition-all hover:shadow-md ${activa ? "border-blue-500 ring-2 ring-blue-200" : "border-gray-200"}`}
                        >
                            <div className="flex items-start justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center flex-shrink-0">
                                        {p.nombre.charAt(0).toUpperCase()}
                                    </div>
                                    <div className="min-w-0">
                                        <div className="font-semibold text-gray-900 truncate">{p.nombre}</div>
                                        <div className="text-xs text-gray-500">{porcentaje}% del mes</div>
                                    </div>
                                </div>
                                <div className="text-right">
                                    <div className="text-3xl font-bold text-blue-700 tabular-nums leading-none">{p.totalTrabajos}</div>
                                    <div className="text-xs text-gray-500 mt-1">trabajos</div>
                                </div>
                            </div>
                            <div className="w-full h-1.5 bg-gray-100 rounded-full overflow-hidden mt-3">
                                <div className="h-full bg-blue-500 rounded-full" style={{ width: `${(p.totalTrabajos / maximo) * 100}%` }} />
                            </div>
                            <div className="flex gap-4 mt-3 text-xs text-gray-600">
                                <span><span className="font-bold text-gray-800 tabular-nums">{p.restauraciones}</span> piezas CEREC</span>
                                <span><span className="font-bold text-gray-800 tabular-nums">{p.exocad}</span> EXOCAD</span>
                                {p.conReporte > 0 && (
                                    <span className="text-red-700"><span className="font-bold tabular-nums">{p.conReporte}</span> con error</span>
                                )}
                            </div>
                        </button>
                    );
                })}
            </div>
            <p className="text-xs text-gray-400 mt-2">Toca una persona para ver solo sus trabajos.</p>
        </div>
    );
}

function StatCard({ label, value, sub, color }) {
    const colors = {
        blue: "border-blue-200 bg-blue-50 text-blue-800",
        orange: "border-orange-200 bg-orange-50 text-orange-800",
        gray: "border-gray-200 bg-gray-50 text-gray-800",
        red: "border-red-200 bg-red-50 text-red-800",
    };
    return (
        <div className={`rounded-2xl border p-4 ${colors[color] || colors.gray}`}>
            <div className="text-xs font-semibold uppercase tracking-wide opacity-80">{label}</div>
            <div className="text-3xl font-bold mt-1 tabular-nums">{value}</div>
            <div className="text-xs mt-1 opacity-70">{sub}</div>
        </div>
    );
}
