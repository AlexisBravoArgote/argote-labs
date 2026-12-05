import { parsePiezas, formatPiezas } from "./odontogramaUtils";

/** Tratamientos CEREC contabilizados por piezas (restauraciones) */
export const TIPOS_RESTAURACION = new Set([
    "carillas",
    "corona_implante",
    "coronas",
    "incrustaciones",
    "provisional_pmma",
    "rehabilitacion_completa",
    "rpa",
]);

/** Tratamientos EXOCAD contabilizados por trabajo */
export const TIPOS_EXOCAD = {
    guardas: "Guardas",
    modelo_ortodoncia: "Modelos de ortodoncia",
    modelos_guarda_acetato: "Modelos para guarda de acetato",
    guia_quirurgica: "Guías quirúrgicas",
    diseno_sonrisa: "Diseño de sonrisa",
    encerado_digital: "Encerado digital",
};

export function esRestauracion(treatmentType) {
    return TIPOS_RESTAURACION.has(treatmentType);
}

export function esExocad(treatmentType) {
    return treatmentType in TIPOS_EXOCAD;
}

/** Cuenta piezas dentales válidas de un trabajo (0 si no hay piezas) */
export function contarRestauracionesEnTrabajo(trabajo) {
    return parsePiezas(trabajo.pieza).length;
}

export function piezasTexto(trabajo) {
    const piezas = parsePiezas(trabajo.pieza);
    if (piezas.length > 0) return formatPiezas(piezas);
    return trabajo.pieza?.trim() || "—";
}

export function rangoMes(mesYYYYMM) {
    const [y, m] = mesYYYYMM.split("-").map(Number);
    const inicio = new Date(y, m - 1, 1, 0, 0, 0, 0);
    const fin = new Date(y, m, 0, 23, 59, 59, 999);
    return { inicio: inicio.toISOString(), fin: fin.toISOString() };
}

export function etiquetaMes(mesYYYYMM) {
    const [y, m] = mesYYYYMM.split("-").map(Number);
    const d = new Date(y, m - 1, 1);
    return d.toLocaleDateString("es-MX", { month: "long", year: "numeric" });
}

export const SIN_REGISTRO = "Sin registro";

export const ETIQUETA_REPORTE = { error: "Error", falla: "Falla" };

function fechaCorta(iso) {
    return iso ? new Date(iso).toLocaleDateString("es-MX") : "";
}

/** "Error: texto (Ana, 3/12/2026) | Falla: texto (Luis, 4/12/2026)" */
function textoReportes(reportes) {
    return (reportes ?? [])
        .map((r) => `${ETIQUETA_REPORTE[r.tipo] || r.tipo}: ${r.descripcion} (${r.reportado_por}, ${fechaCorta(r.fecha)})`)
        .join(" | ");
}

export function buildReporteMensual(trabajos, obtenerNombreTratamiento) {
    let totalRestauraciones = 0;
    let totalConReporte = 0;
    let totalConError = 0;
    let totalConFalla = 0;
    const conteosExocad = Object.fromEntries(Object.keys(TIPOS_EXOCAD).map((k) => [k, 0]));
    const grupos = new Map();
    const personas = new Map();

    const filasDetalle = [];

    for (const t of trabajos) {
        const tipo = t.treatment_type;
        const label = obtenerNombreTratamiento(t);
        const piezas = parsePiezas(t.pieza);
        const piezasStr = piezasTexto(t);
        const fecha = t.completed_at
            ? new Date(t.completed_at).toLocaleString("es-MX")
            : "—";

        const fila = {
            id: t.id,
            treatment_type: tipo,
            treatment_label: label,
            patient_name: t.patient_name,
            piezas: piezasStr,
            piezas_count: piezas.length,
            doctor: t.doctor || "—",
            finalizado_por: t.completed_by_name || SIN_REGISTRO,
            completed_at: t.completed_at,
            completed_at_fmt: fecha,
            reportes: t.reportes ?? [],
            reportes_texto: textoReportes(t.reportes),
        };
        filasDetalle.push(fila);
        if (fila.reportes.length > 0) {
            totalConReporte += 1;
            if (fila.reportes.some((r) => r.tipo === "error")) totalConError += 1;
            if (fila.reportes.some((r) => r.tipo === "falla")) totalConFalla += 1;
        }

        if (!personas.has(fila.finalizado_por)) {
            personas.set(fila.finalizado_por, {
                nombre: fila.finalizado_por,
                totalTrabajos: 0,
                restauraciones: 0,
                exocad: 0,
                conReporte: 0,
                trabajos: [],
            });
        }
        const persona = personas.get(fila.finalizado_por);
        persona.totalTrabajos += 1;
        if (fila.reportes.length > 0) persona.conReporte += 1;
        persona.trabajos.push(fila);
        if (esRestauracion(tipo) || tipo === "otra") persona.restauraciones += contarRestauracionesEnTrabajo(t);
        if (esExocad(tipo)) persona.exocad += 1;

        if (esRestauracion(tipo) || tipo === "otra") {
            totalRestauraciones += contarRestauracionesEnTrabajo(t);
        }

        if (esExocad(tipo)) {
            conteosExocad[tipo] += 1;
        }

        const grupoKey = tipo;
        if (!grupos.has(grupoKey)) {
            grupos.set(grupoKey, {
                treatment_type: tipo,
                label,
                esRestauracion: esRestauracion(tipo) || tipo === "otra",
                esExocad: esExocad(tipo),
                count: 0,
                piezasTotal: 0,
                trabajos: [],
            });
        }
        const g = grupos.get(grupoKey);
        g.trabajos.push(fila);
        if (g.esRestauracion) {
            g.piezasTotal += contarRestauracionesEnTrabajo(t);
            g.count = g.piezasTotal;
        } else {
            g.count += 1;
        }
    }

    const gruposOrdenados = [...grupos.values()].sort((a, b) =>
        a.label.localeCompare(b.label, "es")
    );
    const gruposCerec = gruposOrdenados.filter((g) => !g.esExocad);
    const gruposExocad = gruposOrdenados.filter((g) => g.esExocad);

    const totalExocadGuardas = conteosExocad.guardas || 0;
    const totalExocadModelos =
        (conteosExocad.modelo_ortodoncia || 0) + (conteosExocad.modelos_guarda_acetato || 0);

    const porPersona = [...personas.values()].sort((a, b) => {
        if (a.nombre === SIN_REGISTRO) return 1;
        if (b.nombre === SIN_REGISTRO) return -1;
        return b.totalTrabajos - a.totalTrabajos || a.nombre.localeCompare(b.nombre, "es");
    });

    return {
        porPersona,
        totalConReporte,
        totalConError,
        totalConFalla,
        totalTrabajos: trabajos.length,
        totalRestauraciones,
        conteosExocad,
        totalExocadGuardas,
        totalExocadModelos,
        grupos: gruposOrdenados,
        gruposCerec,
        gruposExocad,
        filasDetalle,
    };
}

function filasHojaPorGrupos(grupos, unidad) {
    const rows = [];
    for (const grupo of grupos) {
        rows.push([grupo.label, `Total: ${grupo.count} ${unidad}`]);
        rows.push(["ID paciente", "Piezas", "Doctor", "Finalizado por", "Fecha finalización", "Error / falla reportado"]);
        for (const t of grupo.trabajos) {
            rows.push([t.patient_name, t.piezas, t.doctor, t.finalizado_por, t.completed_at_fmt, t.reportes_texto]);
        }
        rows.push([]);
    }
    return rows;
}

export async function exportReporteExcel(reporte, mesYYYYMM, etiquetaMesStr) {
    const XLSX = await import("xlsx");

    const wb = XLSX.utils.book_new();

    const cerecRows = [
        ["CEREC — Producción del mes"],
        ["Mes", etiquetaMesStr],
        ["Total restauraciones (piezas)", reporte.totalRestauraciones],
        [],
        ...filasHojaPorGrupos(reporte.gruposCerec, "piezas"),
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(cerecRows), "CEREC");

    const exocadRows = [
        ["EXOCAD — Producción del mes"],
        ["Mes", etiquetaMesStr],
        [],
        ...filasHojaPorGrupos(reporte.gruposExocad, "trabajos"),
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(exocadRows), "EXOCAD");

    const personaRows = [
        ["Trabajos finalizados por persona"],
        ["Mes", etiquetaMesStr],
        [],
        ["Persona", "Trabajos finalizados", "Restauraciones (piezas)", "EXOCAD (trabajos)", "Con error / falla"],
        ...reporte.porPersona.map((p) => [p.nombre, p.totalTrabajos, p.restauraciones, p.exocad, p.conReporte]),
        [],
    ];
    for (const p of reporte.porPersona) {
        personaRows.push([p.nombre, `Total: ${p.totalTrabajos} trabajos`]);
        personaRows.push(["Tratamiento", "ID paciente", "Piezas", "Doctor", "Fecha finalización", "Error / falla reportado"]);
        for (const t of p.trabajos) {
            personaRows.push([t.treatment_label, t.patient_name, t.piezas, t.doctor, t.completed_at_fmt, t.reportes_texto]);
        }
        personaRows.push([]);
    }
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(personaRows), "Por persona");

    const erroresRows = [
        ["Errores y fallas reportados"],
        ["Mes", etiquetaMesStr],
        ["Trabajos con reporte", reporte.totalConReporte],
        ["Con error", reporte.totalConError],
        ["Con falla", reporte.totalConFalla],
        [],
        ["Tipo", "Descripción", "Reportado por", "Fecha del reporte", "Tratamiento", "ID paciente", "Piezas", "Doctor", "Finalizado por", "Fecha finalización"],
    ];
    for (const t of reporte.filasDetalle) {
        for (const r of t.reportes) {
            erroresRows.push([
                ETIQUETA_REPORTE[r.tipo] || r.tipo,
                r.descripcion,
                r.reportado_por,
                fechaCorta(r.fecha),
                t.treatment_label,
                t.patient_name,
                t.piezas,
                t.doctor,
                t.finalizado_por,
                t.completed_at_fmt,
            ]);
        }
    }
    if (reporte.totalConReporte === 0) erroresRows.push(["Sin errores ni fallas reportados este mes."]);
    const hojaErrores = XLSX.utils.aoa_to_sheet(erroresRows);
    hojaErrores["!cols"] = [8, 60, 18, 14, 22, 16, 12, 14, 18, 20].map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(wb, hojaErrores, "Errores");

    XLSX.writeFile(wb, `reporte-laboratorio-${mesYYYYMM}.xlsx`);
}
