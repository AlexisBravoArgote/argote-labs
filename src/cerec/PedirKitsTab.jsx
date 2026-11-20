import { useEffect, useMemo, useState } from "react";
import { supabase } from "../supabase";
import { DOCTORES_CEREC } from "./doctoresCerec";
import { KITS_DRA_NATHALIE, ESTADOS_PEDIDO_KIT, resumenItemsPedido } from "./kitsDraNathalie";

export function KitFotoModal({ kit, onClose }) {
    return (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={onClose}>
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                <div className="sticky top-0 bg-white border-b border-gray-100 px-5 py-3 flex items-center justify-between rounded-t-2xl">
                    <h3 className="text-lg font-bold text-gray-800">{kit.nombre}</h3>
                    <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-xl transition-colors">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                </div>
                <img src={kit.foto} alt={kit.nombre} className="w-full object-contain bg-gray-100" />
                <div className="p-5 space-y-3">
                    <p className="text-sm text-gray-700">{kit.descripcion}</p>
                    <ListaContenidoKit kit={kit} />
                </div>
            </div>
        </div>
    );
}

export function ListaContenidoKit({ kit }) {
    return (
        <ul className="grid sm:grid-cols-2 gap-x-4 gap-y-1.5">
            {kit.contenido.map((c) => (
                <li key={c} className="flex items-start gap-2 text-sm text-gray-700">
                    <svg className="w-4 h-4 text-emerald-500 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                    </svg>
                    <span>{c}</span>
                </li>
            ))}
        </ul>
    );
}

export default function PedirKitsTab({ user, perfil, esAsistenteDental = false }) {
    const [cantidades, setCantidades] = useState({});
    const [doctor, setDoctor] = useState("");
    const [fechaRequerida, setFechaRequerida] = useState("");
    const [consultorio, setConsultorio] = useState("");
    const [notas, setNotas] = useState("");
    const [enviando, setEnviando] = useState(false);
    const [error, setError] = useState("");
    const [exito, setExito] = useState("");
    const [pedidos, setPedidos] = useState([]);
    const [cargandoPedidos, setCargandoPedidos] = useState(true);
    const [kitAmpliado, setKitAmpliado] = useState(null);
    const [kitExpandido, setKitExpandido] = useState(null);

    async function cargarPedidos(options = {}) {
        const { silent = false } = options;
        if (!silent) setCargandoPedidos(true);
        const { data, error: err } = await supabase
            .from("kit_orders")
            .select("*")
            .eq("created_by", user.id)
            .order("created_at", { ascending: false })
            .limit(50);
        if (err) setError(`Error al cargar pedidos: ${err.message}`);
        else setPedidos(data || []);
        if (!silent) setCargandoPedidos(false);
    }

    useEffect(() => {
        if (!user?.id) return;
        cargarPedidos();
        const channel = supabase
            .channel("doctor-kit-orders")
            .on("postgres_changes", { event: "*", schema: "public", table: "kit_orders" }, () => cargarPedidos({ silent: true }))
            .subscribe();
        return () => { supabase.removeChannel(channel); };
    }, [user?.id]);

    const totalKits = useMemo(
        () => Object.values(cantidades).reduce((s, n) => s + (n || 0), 0),
        [cantidades]
    );

    function cambiarCantidad(kitId, delta) {
        setExito("");
        setCantidades((prev) => {
            const nueva = Math.max(0, Math.min(20, (prev[kitId] || 0) + delta));
            return { ...prev, [kitId]: nueva };
        });
    }

    async function enviarPedido() {
        setError("");
        setExito("");
        if (totalKits === 0) {
            setError("Selecciona al menos un kit.");
            return;
        }
        if (esAsistenteDental && !doctor) {
            setError("Selecciona el doctor para el que es el pedido.");
            return;
        }

        const items = KITS_DRA_NATHALIE
            .filter((k) => cantidades[k.id] > 0)
            .map((k) => ({ kit_id: k.id, cantidad: cantidades[k.id] }));

        setEnviando(true);
        const { error: err } = await supabase.from("kit_orders").insert({
            created_by: user.id,
            doctor_name: esAsistenteDental ? doctor : (perfil?.full_name || "Doctor"),
            items,
            fecha_requerida: fechaRequerida || null,
            consultorio: consultorio.trim() || null,
            notas: notas.trim() || null,
        });
        setEnviando(false);

        if (err) {
            setError(`Error al enviar pedido: ${err.message}`);
            return;
        }
        setCantidades({});
        setFechaRequerida("");
        setConsultorio("");
        setNotas("");
        setExito("Pedido enviado a Logística. Verás aquí abajo cuando lo estén preparando o lo entreguen.");
        void cargarPedidos({ silent: true });
    }

    async function cancelarPedido(pedido) {
        if (!confirm("¿Cancelar este pedido de kits?")) return;
        const { error: err } = await supabase
            .from("kit_orders")
            .update({ status: "cancelado" })
            .eq("id", pedido.id)
            .eq("status", "pendiente");
        if (err) setError(`No se pudo cancelar: ${err.message}`);
        else void cargarPedidos({ silent: true });
    }

    return (
        <div className="space-y-6">
            <div className="bg-gradient-to-r from-emerald-600 to-teal-600 rounded-2xl p-6 text-white shadow-lg shadow-emerald-500/20">
                <h2 className="text-2xl font-bold mb-1">Pedir Kits a Logística</h2>
                <p className="text-emerald-50 text-sm">
                    Kits personalizados por la Dra. Nathalie. Elige cuántos necesitas y Logística recibirá tu pedido al instante.
                </p>
            </div>

            {error && <div className="text-red-700 bg-red-50 border border-red-200 rounded-xl p-3 text-sm">{error}</div>}
            {exito && <div className="text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-sm">{exito}</div>}

            <div className="grid gap-5 lg:grid-cols-3">
                {KITS_DRA_NATHALIE.map((kit) => {
                    const cant = cantidades[kit.id] || 0;
                    const expandido = kitExpandido === kit.id;
                    return (
                        <div
                            key={kit.id}
                            className={`bg-white rounded-2xl border overflow-hidden flex flex-col transition-all ${cant > 0 ? "border-emerald-400 ring-2 ring-emerald-200" : "border-gray-200 hover:shadow-md"}`}
                        >
                            <button type="button" onClick={() => setKitAmpliado(kit)} className="relative group" title="Ver foto completa">
                                <img src={kit.foto} alt={kit.nombre} className="w-full h-52 object-cover" />
                                <span className="absolute bottom-2 right-2 text-xs font-semibold bg-black/60 text-white px-2 py-1 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity">
                                    Ver foto
                                </span>
                                {cant > 0 && (
                                    <span className="absolute top-2 right-2 bg-emerald-600 text-white text-sm font-bold w-8 h-8 rounded-full flex items-center justify-center shadow">
                                        {cant}
                                    </span>
                                )}
                            </button>
                            <div className="p-5 flex flex-col flex-1">
                                <div className="text-xs font-semibold uppercase tracking-wide text-emerald-700 mb-1">Personalizado · Dra. Nathalie</div>
                                <h3 className="text-lg font-bold text-gray-900">{kit.nombre}</h3>
                                <p className="text-sm text-gray-500 mb-3">{kit.subtitulo}</p>
                                <p className="text-sm text-gray-700 mb-3">{kit.descripcion}</p>

                                <button
                                    type="button"
                                    onClick={() => setKitExpandido(expandido ? null : kit.id)}
                                    className="text-sm font-semibold text-emerald-700 hover:underline text-left mb-3"
                                >
                                    {expandido ? "Ocultar contenido" : `Ver contenido (${kit.contenido.length} artículos)`}
                                </button>
                                {expandido && (
                                    <div className="mb-4 bg-gray-50 rounded-xl p-3 border border-gray-100">
                                        <ListaContenidoKit kit={kit} />
                                    </div>
                                )}

                                <div className="mt-auto flex items-center justify-between pt-3 border-t border-gray-100">
                                    <span className="text-sm font-medium text-gray-600">Cantidad</span>
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => cambiarCantidad(kit.id, -1)}
                                            disabled={cant === 0}
                                            className="w-9 h-9 rounded-xl border border-gray-200 text-lg font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40"
                                        >
                                            −
                                        </button>
                                        <span className="w-8 text-center text-lg font-bold tabular-nums">{cant}</span>
                                        <button
                                            type="button"
                                            onClick={() => cambiarCantidad(kit.id, 1)}
                                            className="w-9 h-9 rounded-xl bg-emerald-600 text-white text-lg font-bold hover:bg-emerald-700"
                                        >
                                            +
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>

            <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-4">
                <h3 className="text-lg font-bold text-gray-800">Datos del pedido</h3>
                <div className="grid gap-4 sm:grid-cols-3">
                    {esAsistenteDental && (
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">Doctor *</label>
                            <select
                                value={doctor}
                                onChange={(e) => setDoctor(e.target.value)}
                                className="w-full px-3 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none bg-white"
                            >
                                <option value="">Selecciona…</option>
                                {DOCTORES_CEREC.map((d) => <option key={d} value={d}>{d}</option>)}
                            </select>
                        </div>
                    )}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">¿Para cuándo?</label>
                        <input
                            type="date"
                            value={fechaRequerida}
                            onChange={(e) => setFechaRequerida(e.target.value)}
                            className="w-full px-3 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Consultorio / sillón</label>
                        <input
                            type="text"
                            value={consultorio}
                            onChange={(e) => setConsultorio(e.target.value)}
                            placeholder="Ej: Consultorio 3"
                            className="w-full px-3 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                        />
                    </div>
                </div>
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Notas para Logística</label>
                    <textarea
                        value={notas}
                        onChange={(e) => setNotas(e.target.value)}
                        rows={2}
                        placeholder="Ej: resina tono A2 extra, paciente a las 10:00…"
                        className="w-full px-3 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none resize-none"
                    />
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-gray-100">
                    <div className="text-sm text-gray-600">
                        {totalKits === 0 ? "Aún no seleccionas kits." : (
                            <>Total: <span className="font-bold text-gray-900">{totalKits} kit{totalKits !== 1 ? "s" : ""}</span></>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={enviarPedido}
                        disabled={enviando || totalKits === 0}
                        className="px-6 py-3 bg-gradient-to-r from-emerald-600 to-teal-600 text-white rounded-xl font-semibold hover:from-emerald-700 hover:to-teal-700 transition-all disabled:opacity-50 shadow-md shadow-emerald-500/20"
                    >
                        {enviando ? "Enviando…" : "Enviar pedido a Logística"}
                    </button>
                </div>
            </div>

            <div className="bg-white rounded-2xl border border-gray-200 p-5">
                <h3 className="text-lg font-bold text-gray-800 mb-3">Mis pedidos de kits</h3>
                {cargandoPedidos ? (
                    <p className="text-sm text-gray-500">Cargando…</p>
                ) : pedidos.length === 0 ? (
                    <p className="text-sm text-gray-500">Aún no has pedido kits.</p>
                ) : (
                    <div className="divide-y divide-gray-100">
                        {pedidos.map((p) => {
                            const estado = ESTADOS_PEDIDO_KIT[p.status] || ESTADOS_PEDIDO_KIT.pendiente;
                            return (
                                <div key={p.id} className="py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                                    <span className={`self-start text-xs font-semibold px-2.5 py-1 rounded-lg border ${estado.cls}`}>{estado.label}</span>
                                    <div className="flex-1 min-w-0">
                                        <div className="text-sm font-semibold text-gray-800">{resumenItemsPedido(p.items)}</div>
                                        <div className="text-xs text-gray-500">
                                            Pedido el {new Date(p.created_at).toLocaleString("es-MX", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                                            {p.fecha_requerida && ` · Para el ${new Date(p.fecha_requerida + "T00:00:00").toLocaleDateString("es-MX")}`}
                                            {esAsistenteDental && ` · Dr(a). ${p.doctor_name}`}
                                        </div>
                                        {p.notas_logistica && (
                                            <div className="text-xs text-sky-800 bg-sky-50 rounded-lg px-2 py-1 mt-1 inline-block">Logística: {p.notas_logistica}</div>
                                        )}
                                    </div>
                                    {p.status === "pendiente" && (
                                        <button onClick={() => cancelarPedido(p)} className="text-xs font-semibold text-red-600 hover:underline self-start sm:self-auto">
                                            Cancelar
                                        </button>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {kitAmpliado && <KitFotoModal kit={kitAmpliado} onClose={() => setKitAmpliado(null)} />}
        </div>
    );
}
