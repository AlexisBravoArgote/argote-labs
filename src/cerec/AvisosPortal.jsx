import { useEffect, useState } from "react";
import { supabase } from "../supabase";
import { resumenItemsPedido } from "./kitsDraNathalie";

const MENSAJES_ESTADO_KIT_DOCTOR = {
    preparando: "Logística está preparando tu pedido de kits",
    entregado: "Tu pedido de kits fue entregado",
    cancelado: "Logística canceló tu pedido de kits",
};

const TEXTO_BANNER = {
    logistica: "Activa las notificaciones para enterarte cuando un doctor envíe un trabajo o pida kits.",
    staff: "Activa las notificaciones para enterarte cuando un doctor envíe un trabajo nuevo.",
    doctor: "Activa las notificaciones para saber cuando el laboratorio termine tus trabajos y cuando Logística entregue tus kits.",
};

function nombreTratamiento(job) {
    if (job.treatment_name) return job.treatment_name;
    const t = (job.treatment_type || "Trabajo").replace(/_/g, " ");
    return t.charAt(0).toUpperCase() + t.slice(1);
}

function resumenTrabajo(job) {
    return [nombreTratamiento(job), job.patient_name && `Paciente: ${job.patient_name}`, job.pieza && `Pieza ${job.pieza}`]
        .filter(Boolean)
        .join(" · ");
}

function sonarAviso() {
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        [880, 1175].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.frequency.value = freq;
            osc.connect(gain);
            gain.connect(ctx.destination);
            const t = ctx.currentTime + i * 0.18;
            gain.gain.setValueAtTime(0.15, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
            osc.start(t);
            osc.stop(t + 0.17);
        });
    } catch {
        // Algunos navegadores bloquean audio sin interacción previa.
    }
}

function notificacionNavegador(titulo, cuerpo) {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    try {
        // requireInteraction: en Windows la notificación se queda en pantalla hasta que la cierren.
        const n = new Notification(titulo, { body: cuerpo, icon: "/favicon.png", tag: `${titulo}-${cuerpo}`, requireInteraction: true });
        n.onclick = () => { window.focus(); n.close(); };
    } catch {
        // En móviles sin service worker `new Notification` lanza error; queda el aviso en pantalla.
    }
}

/**
 * modo "logistica": trabajo nuevo de un doctor + pedido de kits nuevo.
 * modo "staff": trabajo nuevo de un doctor.
 * modo "doctor": trabajo propio finalizado + cambio de estado de un pedido de kits propio.
 */
export default function AvisosPortal({ modo, userId, onVerTrabajos, onVerKits }) {
    const [avisos, setAvisos] = useState([]);
    const [permiso, setPermiso] = useState(() => ("Notification" in window ? Notification.permission : "unsupported"));

    useEffect(() => {
        if (!userId) return;

        const yaAvisados = new Set();
        let ultimaConexion = null;
        let activo = true;

        function agregarAviso(clave, tipo, titulo, cuerpo) {
            if (!activo || yaAvisados.has(clave)) return;
            yaAvisados.add(clave);
            const id = `${Date.now()}-${Math.random()}`;
            setAvisos((prev) => [...prev, { id, tipo, titulo, cuerpo }].slice(-4));
            setTimeout(() => setAvisos((prev) => prev.filter((a) => a.id !== id)), 12000);
            sonarAviso();
            notificacionNavegador(titulo, cuerpo);
        }

        function avisarTrabajoNuevo(job) {
            if (job.created_by === userId) return;
            agregarAviso(`job-new-${job.id}`, "trabajo", `Nuevo trabajo · Dr(a). ${job.doctor || "Sin doctor"}`, resumenTrabajo(job));
        }
        function avisarKitNuevo(p) {
            agregarAviso(`kit-new-${p.id}`, "kit", `Nuevo pedido de kits · Dr(a). ${p.doctor_name}`, resumenItemsPedido(p.items));
        }
        function avisarTrabajoTerminado(job) {
            agregarAviso(`job-done-${job.id}`, "trabajo", "¡Tu trabajo está terminado!", resumenTrabajo(job));
        }
        function avisarEstadoKit(p) {
            const titulo = MENSAJES_ESTADO_KIT_DOCTOR[p.status];
            if (!titulo) return;
            agregarAviso(`kit-${p.id}-${p.status}`, "kit", titulo, [resumenItemsPedido(p.items), p.notas_logistica].filter(Boolean).join(" · "));
        }

        // Si la conexión se cayó (PC suspendida, wifi, pestaña congelada), recupera lo que pasó mientras tanto.
        async function recuperarPerdidos(desde) {
            if (modo === "logistica" || modo === "staff") {
                const { data } = await supabase.from("jobs").select("*").gt("created_at", desde).order("created_at");
                (data || []).forEach(avisarTrabajoNuevo);
            }
            if (modo === "logistica") {
                const { data } = await supabase.from("kit_orders").select("*").gt("created_at", desde).order("created_at");
                (data || []).forEach(avisarKitNuevo);
            }
            if (modo === "doctor") {
                const { data: jobs } = await supabase
                    .from("jobs").select("*")
                    .eq("created_by", userId).eq("status", "completed").gt("completed_at", desde);
                (jobs || []).forEach(avisarTrabajoTerminado);
                const { data: kits } = await supabase
                    .from("kit_orders").select("*")
                    .eq("created_by", userId).gt("updated_at", desde);
                (kits || []).forEach(avisarEstadoKit);
            }
        }

        const channel = supabase.channel(`avisos-${modo}-${userId}`);

        if (modo === "logistica" || modo === "staff") {
            channel.on("postgres_changes", { event: "INSERT", schema: "public", table: "jobs" }, ({ new: job }) => avisarTrabajoNuevo(job));
        }

        if (modo === "logistica") {
            channel.on("postgres_changes", { event: "INSERT", schema: "public", table: "kit_orders" }, ({ new: p }) => avisarKitNuevo(p));
        }

        if (modo === "doctor") {
            channel.on(
                "postgres_changes",
                { event: "UPDATE", schema: "public", table: "jobs", filter: `created_by=eq.${userId}` },
                ({ new: job, old }) => {
                    if (job.status !== "completed") return;
                    if (old?.status === "completed") return;
                    // Sin REPLICA IDENTITY FULL `old` solo trae el id: evitar avisar en ediciones de trabajos ya terminados.
                    if (old?.status === undefined && Date.now() - new Date(job.completed_at).getTime() > 2 * 60 * 1000) return;
                    avisarTrabajoTerminado(job);
                }
            );
            channel.on(
                "postgres_changes",
                { event: "UPDATE", schema: "public", table: "kit_orders", filter: `created_by=eq.${userId}` },
                ({ new: p, old }) => {
                    if (old?.status === p.status) return;
                    avisarEstadoKit(p);
                }
            );
        }

        channel.subscribe((status) => {
            if (status !== "SUBSCRIBED") return;
            const desde = ultimaConexion;
            ultimaConexion = new Date().toISOString();
            if (desde) void recuperarPerdidos(desde);
        });

        function alVolver() {
            if (document.visibilityState === "visible" && ultimaConexion) {
                const desde = ultimaConexion;
                ultimaConexion = new Date().toISOString();
                void recuperarPerdidos(desde);
            }
        }
        document.addEventListener("visibilitychange", alVolver);

        return () => {
            activo = false;
            document.removeEventListener("visibilitychange", alVolver);
            supabase.removeChannel(channel);
        };
    }, [modo, userId]);

    async function activarNotificaciones() {
        const r = await Notification.requestPermission();
        setPermiso(r);
        if (r === "granted") notificacionNavegador("Notificaciones activadas", "Te avisaremos aquí de los trabajos y pedidos de kits.");
    }

    function quitar(id) {
        setAvisos((prev) => prev.filter((x) => x.id !== id));
    }

    return (
        <>
            {permiso === "default" && (
                <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-4">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm text-amber-900">
                        <span className="flex-1">{TEXTO_BANNER[modo]}</span>
                        <button onClick={activarNotificaciones} className="px-4 py-1.5 bg-amber-500 text-white rounded-lg font-semibold hover:bg-amber-600 self-start sm:self-auto">
                            Activar notificaciones
                        </button>
                    </div>
                </div>
            )}

            <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 w-[calc(100%-2rem)] max-w-sm">
                {avisos.map((a) => {
                    const accion = a.tipo === "kit" ? onVerKits : onVerTrabajos;
                    const esTrabajo = a.tipo === "trabajo";
                    return (
                        <div key={a.id} className={`bg-white border-l-4 shadow-xl rounded-xl p-4 flex gap-3 ${esTrabajo ? "border-blue-500" : "border-emerald-500"}`}>
                            <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${esTrabajo ? "bg-blue-100 text-blue-700" : "bg-emerald-100 text-emerald-700"}`}>
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6 6 0 10-12 0v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                                </svg>
                            </div>
                            <div className="flex-1 min-w-0">
                                <div className="text-sm font-bold text-gray-900">{a.titulo}</div>
                                {a.cuerpo && <div className="text-xs text-gray-600 mt-0.5">{a.cuerpo}</div>}
                                {accion && (
                                    <button
                                        onClick={() => { accion(); quitar(a.id); }}
                                        className={`text-xs font-semibold hover:underline mt-1 ${esTrabajo ? "text-blue-700" : "text-emerald-700"}`}
                                    >
                                        {esTrabajo ? "Ver trabajos" : "Ver pedidos"}
                                    </button>
                                )}
                            </div>
                            <button onClick={() => quitar(a.id)} className="text-gray-400 hover:text-gray-600 self-start">
                                ×
                            </button>
                        </div>
                    );
                })}
            </div>
        </>
    );
}
