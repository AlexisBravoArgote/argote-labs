import { useEffect, useMemo, useState } from "react";
import { supabase } from "../supabase";
import { ESTADOS_PEDIDO_KIT, obtenerKit } from "./kitsDraNathalie";
import { KitFotoModal, ListaContenidoKit } from "./PedirKitsTab";

const FILTROS = [
    { v: "activos", label: "Activos" },
    { v: "pendiente", label: "Pendientes" },
    { v: "preparando", label: "Preparando" },
    { v: "entregado", label: "Entregados" },
    { v: "cancelado", label: "Cancelados" },
    { v: "todos", label: "Todos" },
];

export default function PedidosKitsLogistica({ user }) {
    const [pedidos, setPedidos] = useState([]);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState("");
    const [filtro, setFiltro] = useState("activos");
    const [kitAmpliado, setKitAmpliado] = useState(null);
    const [abierto, setAbierto] = useState(null);
    const [notasEdit, setNotasEdit] = useState({});

    async function cargar(options = {}) {
        const { silent = false } = options;
        if (!silent) setCargando(true);
        const { data, error: err } = await supabase
            .from("kit_orders")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(200);
        if (err) setError(`Error al cargar pedidos: ${err.message}`);
        else setPedidos(data || []);
        if (!silent) setCargando(false);
    }

    useEffect(() => {
        cargar();
        const channel = supabase
            .channel("logistica-kit-orders")
            .on("postgres_changes", { event: "*", schema: "public", table: "kit_orders" }, () => cargar({ silent: true }))
            .subscribe();
        return () => { supabase.removeChannel(channel); };
    }, []);

    const conteo = useMemo(() => {
        const c = { pendiente: 0, preparando: 0, entregado: 0, cancelado: 0 };
        pedidos.forEach((p) => { if (c[p.status] !== undefined) c[p.status]++; });
        return c;
    }, [pedidos]);

    const filtrados = useMemo(() => {
        if (filtro === "todos") return pedidos;
        if (filtro === "activos") return pedidos.filter((p) => p.status === "pendiente" || p.status === "preparando");
        return pedidos.filter((p) => p.status === filtro);
    }, [pedidos, filtro]);

    async function cambiarEstado(pedido, status) {
        setError("");
        const cambios = {
            status,
            handled_by: user.id,
            delivered_at: status === "entregado" ? new Date().toISOString() : null,
        };
        const notas = notasEdit[pedido.id];
        if (notas !== undefined) cambios.notas_logistica = notas.trim() || null;
        const { error: err } = await supabase.from("kit_orders").update(cambios).eq("id", pedido.id);
        if (err) setError(`No se pudo actualizar: ${err.message}`);
        else void cargar({ silent: true });
    }

    async function guardarNotas(pedido) {
        const { error: err } = await supabase
            .from("kit_orders")
            .update({ notas_logistica: (notasEdit[pedido.id] || "").trim() || null })
            .eq("id", pedido.id);
        if (err) setError(`No se pudo guardar la nota: ${err.message}`);
        else void cargar({ silent: true });
    }

    return (
        <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                <div>
                    <h2 className="text-2xl font-bold text-gray-800">Pedidos de Kits</h2>
                    <p className="text-sm text-gray-500">Kits de la Dra. Nathalie solicitados desde el portal de doctores</p>
                </div>
                <button onClick={() => cargar()} className="px-4 py-2 bg-white border border-gray-300 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50">
                    Actualizar
                </button>
            </div>

            {error && <div className="text-red-700 bg-red-50 border border-red-200 rounded-xl p-3 text-sm">{error}</div>}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {["pendiente", "preparando", "entregado", "cancelado"].map((s) => (
                    <button
                        key={s}
                        onClick={() => setFiltro(s)}
                        className={`rounded-xl border px-4 py-3 text-left transition-all hover:shadow-md ${filtro === s ? "ring-2 ring-emerald-400 ring-offset-2" : ""} ${ESTADOS_PEDIDO_KIT[s].cls}`}
                    >
                        <div className="text-2xl font-bold tabular-nums">{conteo[s]}</div>
                        <div className="text-xs font-semibold uppercase tracking-wide opacity-80">{ESTADOS_PEDIDO_KIT[s].label}</div>
                    </button>
                ))}
            </div>

            <div className="flex gap-2 flex-wrap">
                {FILTROS.map((f) => (
                    <button
                        key={f.v}
                        onClick={() => setFiltro(f.v)}
                        className={`px-3 py-1.5 rounded-xl text-sm font-medium transition-all ${filtro === f.v ? "bg-emerald-600 text-white" : "bg-white border border-gray-300 text-gray-700 hover:bg-gray-50"}`}
                    >
                        {f.label}
                    </button>
                ))}
            </div>

            {cargando ? (
                <div className="text-center py-12">
                    <div className="w-10 h-10 border-4 border-emerald-200 border-t-emerald-600 rounded-full animate-spin mx-auto mb-3" />
                    <p className="text-gray-500 text-sm">Cargando pedidos…</p>
                </div>
            ) : filtrados.length === 0 ? (
                <div className="text-center py-16 bg-white rounded-2xl border border-dashed border-gray-200 text-gray-500">
                    No hay pedidos en esta vista.
                </div>
            ) : (
                <div className="grid gap-4">
                    {filtrados.map((p) => {
                        const estado = ESTADOS_PEDIDO_KIT[p.status] || ESTADOS_PEDIDO_KIT.pendiente;
                        const estaAbierto = abierto === p.id;
                        return (
                            <div key={p.id} className={`bg-white rounded-2xl border p-5 ${p.status === "pendiente" ? "border-amber-300" : "border-gray-200"}`}>
                                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-4">
                                    <div>
                                        <div className="flex items-center gap-2 mb-1">
                                            <span className={`text-xs font-semibold px-2.5 py-1 rounded-lg border ${estado.cls}`}>{estado.label}</span>
                                            <span className="text-lg font-bold text-gray-900">Dr(a). {p.doctor_name}</span>
                                        </div>
                                        <div className="text-xs text-gray-500">
                                            Pedido el {new Date(p.created_at).toLocaleString("es-MX", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                                            {p.consultorio && ` · ${p.consultorio}`}
                                            {p.delivered_at && ` · Entregado ${new Date(p.delivered_at).toLocaleString("es-MX", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}`}
                                        </div>
                                    </div>
                                    {p.fecha_requerida && (
                                        <div className="text-sm font-semibold text-gray-800 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 self-start">
                                            Para: {new Date(p.fecha_requerida + "T00:00:00").toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" })}
                                        </div>
                                    )}
                                </div>

                                <div className="grid gap-3 sm:grid-cols-3 mb-4">
                                    {(p.items || []).map((it) => {
                                        const kit = obtenerKit(it.kit_id);
                                        return (
                                            <div key={it.kit_id} className="flex items-center gap-3 bg-gray-50 rounded-xl p-2 border border-gray-100">
                                                {kit && (
                                                    <button type="button" onClick={() => setKitAmpliado(kit)} title="Ver foto">
                                                        <img src={kit.foto} alt={kit.nombre} className="w-16 h-16 rounded-lg object-cover" />
                                                    </button>
                                                )}
                                                <div className="min-w-0">
                                                    <div className="text-2xl font-bold text-emerald-700 leading-none">{it.cantidad}×</div>
                                                    <div className="text-sm font-semibold text-gray-800 truncate">{kit?.nombre ?? it.kit_id}</div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>

                                {p.notas && (
                                    <div className="text-sm text-gray-700 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2 mb-4">
                                        <span className="font-semibold">Notas del doctor:</span> {p.notas}
                                    </div>
                                )}

                                <button
                                    type="button"
                                    onClick={() => setAbierto(estaAbierto ? null : p.id)}
                                    className="text-sm font-semibold text-emerald-700 hover:underline mb-3"
                                >
                                    {estaAbierto ? "Ocultar lista de armado" : "Ver lista de armado"}
                                </button>
                                {estaAbierto && (
                                    <div className="space-y-3 mb-4">
                                        {(p.items || []).map((it) => {
                                            const kit = obtenerKit(it.kit_id);
                                            if (!kit) return null;
                                            return (
                                                <div key={it.kit_id} className="bg-gray-50 rounded-xl p-3 border border-gray-100">
                                                    <div className="text-sm font-bold text-gray-800 mb-2">{kit.nombre} × {it.cantidad}</div>
                                                    <ListaContenidoKit kit={kit} />
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}

                                <div className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-gray-100">
                                    <input
                                        type="text"
                                        value={notasEdit[p.id] ?? p.notas_logistica ?? ""}
                                        onChange={(e) => setNotasEdit((prev) => ({ ...prev, [p.id]: e.target.value }))}
                                        onBlur={() => notasEdit[p.id] !== undefined && notasEdit[p.id] !== (p.notas_logistica ?? "") && guardarNotas(p)}
                                        placeholder="Nota para el doctor (opcional)"
                                        className="flex-1 px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                                    />
                                    {p.status === "pendiente" && (
                                        <button onClick={() => cambiarEstado(p, "preparando")} className="px-4 py-2 bg-sky-600 text-white rounded-xl text-sm font-semibold hover:bg-sky-700">
                                            Preparando
                                        </button>
                                    )}
                                    {(p.status === "pendiente" || p.status === "preparando") && (
                                        <>
                                            <button onClick={() => cambiarEstado(p, "entregado")} className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700">
                                                Entregado
                                            </button>
                                            <button
                                                onClick={() => confirm("¿Cancelar este pedido?") && cambiarEstado(p, "cancelado")}
                                                className="px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-xl text-sm font-semibold hover:bg-gray-50"
                                            >
                                                Cancelar
                                            </button>
                                        </>
                                    )}
                                    {(p.status === "entregado" || p.status === "cancelado") && (
                                        <button onClick={() => cambiarEstado(p, "pendiente")} className="px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-xl text-sm font-semibold hover:bg-gray-50">
                                            Reabrir
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {kitAmpliado && <KitFotoModal kit={kitAmpliado} onClose={() => setKitAmpliado(null)} />}
        </div>
    );
}
