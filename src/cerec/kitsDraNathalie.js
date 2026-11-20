import FotoKitLimpieza from "../assets/kits/kit_limpieza.jpg";
import FotoKitAnestesiaAislamiento from "../assets/kits/kit_anestesia_aislamiento.jpg";
import FotoKitResinas from "../assets/kits/kit_resinas.jpg";

export const KITS_DRA_NATHALIE = [
    {
        id: "limpieza",
        nombre: "Kit de Limpieza Dental",
        subtitulo: "Profilaxis completa con ultrasonido, chorro de bicarbonato y flúor",
        foto: FotoKitLimpieza,
        color: "sky",
        descripcion:
            "Charola lista para una limpieza dental completa. Todo el instrumental viene en bolsas estériles selladas y fechadas. Incluye lo necesario para exploración, remoción de sarro con ultrasonido y curetas, pulido con chorro de bicarbonato y aplicación final de barniz de flúor.",
        contenido: [
            "Espejo bucal (estéril)",
            "Explorador / sonda periodontal (estéril)",
            "Pinza de curación (estéril)",
            "Cureta / raspador de mango negro (estéril)",
            "Punta (inserto) de ultrasonido para cavitrón (estéril, fechada)",
            "Pieza de mano de profilaxis por chorro de bicarbonato",
            "Cartucho / adaptador del equipo de profilaxis",
            "Manguera / tubo de conexión (estéril)",
            "Lentes de protección para el paciente",
            "Barniz de flúor 3M Clinpro White Varnish (fluoruro de sodio 5%, sabor menta)",
        ],
    },
    {
        id: "anestesia_aislamiento",
        nombre: "Kit de Anestesia y Aislamiento",
        subtitulo: "Jeringa carpule + aislamiento absoluto con dique de hule",
        foto: FotoKitAnestesiaAislamiento,
        color: "amber",
        descripcion:
            "Charola para anestesiar y aislar el campo operatorio con dique de hule. Incluye la jeringa carpule armada con aguja y cartucho, y todo el instrumental para colocar el dique: perforadora, portagrapas, grapas y arco. Instrumental en bolsas estériles; incluye plantilla de perforación personalizada de la Dra. Nathalie.",
        contenido: [
            "Jeringa carpule (estéril)",
            "Aguja dental (tapa amarilla)",
            "Cartucho de anestesia",
            "Portagrapas (estéril)",
            "Perforadora de dique (estéril)",
            "Arco de Young para dique (estéril)",
            "Grapas para dique (estériles)",
            "Tijera (estéril)",
            "Plantilla para marcar perforaciones del dique",
            "Hojas de dique de hule",
        ],
    },
    {
        id: "resinas",
        nombre: "Kit de Resinas",
        subtitulo: "Adhesión, resinas en jeringa, acabado y pulido",
        foto: FotoKitResinas,
        color: "emerald",
        descripcion:
            "Charola para restauraciones con resina, con los materiales que usa la Dra. Nathalie (frascos y jeringas etiquetados a su nombre). Incluye ácido grabador, sistema adhesivo Clearfil SE Bond, resinas en distintos tonos, instrumental para modelar y fresas para acabado y pulido.",
        contenido: [
            "3 instrumentos para resina: espátula / modelador / punta de titanio (estériles)",
            "Clearfil SE Bond: Primer y Bond",
            "2 frascos adicionales de adhesivo / primer (etiquetados Dra. Nathalie)",
            "Ácido grabador en jeringa (Select HV Etch y otros)",
            "Resinas en jeringa de distintos tonos (etiquetadas Dra. Nathalie)",
            "Resina fluida",
            "Tira metálica de acabado interproximal",
            "Fresas y puntas para acabado y pulido (copa, cepillo, punta blanca)",
            "Pinza porta papel de articular (estéril)",
        ],
    },
];

export const ESTADOS_PEDIDO_KIT = {
    pendiente: { label: "Pendiente", cls: "bg-amber-100 text-amber-800 border-amber-200" },
    preparando: { label: "Preparando", cls: "bg-sky-100 text-sky-800 border-sky-200" },
    entregado: { label: "Entregado", cls: "bg-emerald-100 text-emerald-800 border-emerald-200" },
    cancelado: { label: "Cancelado", cls: "bg-gray-100 text-gray-600 border-gray-200" },
};

export function obtenerKit(id) {
    return KITS_DRA_NATHALIE.find((k) => k.id === id);
}

export function resumenItemsPedido(items) {
    return (items || [])
        .map((it) => `${it.cantidad}× ${obtenerKit(it.kit_id)?.nombre ?? it.kit_id}`)
        .join(", ");
}
