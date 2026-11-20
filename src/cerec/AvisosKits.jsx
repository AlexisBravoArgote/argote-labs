import { useEffect, useState } from "react";
import { supabase } from "../supabase";
import { resumenItemsPedido } from "./kitsDraNathalie";

const MENSAJES_ESTADO_DOCTOR = {
    preparando: "Logística está preparando tu pedido de kits",
    entregado: "Tu pedido de kits fue entregado",
    cancelado: "Logística canceló tu pedido de kits",
};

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
        const n = new Notification(titulo, { body: cuerpo, icon: "/favicon.png", tag: `${titulo}-${cuerpo}` });
        n.onclick = () => { window.focus(); n.close(); };
    } catch {
        // En móviles sin service worker `new Notification` lanza error; queda el aviso en pantalla.
    }
}

/**
 * modo "logistica": avisa cuando llega un pedido nuevo.
 * modo "doctor": avisa cuando cambia el estado de un pedido propio.
 */
export default function AvisosKits({ modo, userId, onVerPedidos }) {
    const [avisos, setAvisos] = useState([]);
    const [permiso, setPermiso] = useState(() => ("Notification" in window ? Notification.permission : "unsupported"));
    useEffect(() => {
        if (!userId) return;

        function agregarAviso(titulo, cuerpo) {
            const id = `${Date.now()}-${Math.random()}`;
            setAvisos((prev) => [...prev, { id, titulo, cuerpo }].slice(-4));
            setTimeout(() => setAvisos((prev) => prev.filter((a) => a.id !== id)), 12000);
            sonarAviso();
            notificacionNavegador(titulo, cuerpo);
        }

        const channel = supabase.channel(`avisos-kits-${modo}-${userId}`);

        if (modo === "logistica") {
            channel.on("postgres_changes", { event: "INSERT", schema: "public", table: "kit_orders" }, ({ new: p }) => {
                agregarAviso(`Nuevo pedido de kits · Dr(a). ${p.doctor_name}`, resumenItemsPedido(p.items));
            });
        } else {
            channel.on(
                "postgres_changes",
                { event: "UPDATE", schema: "public", table: "kit_orders", filter: `created_by=eq.${userId}` },
                ({ new: p, old }) => {
                    if (old?.status === p.status) return;
                    const titulo = MENSAJES_ESTADO_DOCTOR[p.status];
                    if (!titulo) return;
                    agregarAviso(titulo, [resumenItemsPedido(p.items), p.notas_logistica].filter(Boolean).join(" · "));
                }
            );
        }

        channel.subscribe();
        return () => { supabase.removeChannel(channel); };
    }, [modo, userId]);

    async function activarNotificaciones() {
        const r = await Notification.requestPermission();
        setPermiso(r);
        if (r === "granted") notificacionNavegador("Notificaciones activadas", "Te avisaremos de los pedidos de kits.");
    }

    return (
        <>
            {permiso === "default" && (
                <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-4">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm text-amber-900">
                        <span className="flex-1">
                            {modo === "logistica"
                                ? "Activa las notificaciones para enterarte cuando un doctor pida kits."
                                : "Activa las notificaciones para saber cuando Logística prepare o entregue tus kits."}
                        </span>
                        <button onClick={activarNotificaciones} className="px-4 py-1.5 bg-amber-500 text-white rounded-lg font-semibold hover:bg-amber-600 self-start sm:self-auto">
                            Activar notificaciones
                        </button>
                    </div>
                </div>
            )}

            <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 w-[calc(100%-2rem)] max-w-sm">
                {avisos.map((a) => (
                    <div key={a.id} className="bg-white border-l-4 border-emerald-500 shadow-xl rounded-xl p-4 flex gap-3">
                        <div className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center flex-shrink-0">
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6 6 0 10-12 0v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                            </svg>
                        </div>
                        <div className="flex-1 min-w-0">
                            <div className="text-sm font-bold text-gray-900">{a.titulo}</div>
                            {a.cuerpo && <div className="text-xs text-gray-600 mt-0.5">{a.cuerpo}</div>}
                            {onVerPedidos && (
                                <button
                                    onClick={() => { onVerPedidos(); setAvisos((prev) => prev.filter((x) => x.id !== a.id)); }}
                                    className="text-xs font-semibold text-emerald-700 hover:underline mt-1"
                                >
                                    Ver pedidos
                                </button>
                            )}
                        </div>
                        <button onClick={() => setAvisos((prev) => prev.filter((x) => x.id !== a.id))} className="text-gray-400 hover:text-gray-600 self-start">
                            ×
                        </button>
                    </div>
                ))}
            </div>
        </>
    );
}
