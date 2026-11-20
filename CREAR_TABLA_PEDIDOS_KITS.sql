-- Pedidos de kits (limpieza, anestesia/aislamiento, resinas) del portal Doctor a Logística.
-- Ejecutar en Supabase SQL Editor. Se puede volver a ejecutar completo sin problema.
-- Al final del script se activa Realtime para kit_orders.

CREATE TABLE IF NOT EXISTS public.kit_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    doctor_name TEXT NOT NULL,
    -- [{ "kit_id": "limpieza", "cantidad": 2 }, ...]
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    fecha_requerida DATE,
    consultorio TEXT,
    notas TEXT,
    status TEXT NOT NULL DEFAULT 'pendiente'
        CHECK (status IN ('pendiente', 'preparando', 'entregado', 'cancelado')),
    notas_logistica TEXT,
    handled_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    delivered_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_kit_orders_created_by ON public.kit_orders(created_by);
CREATE INDEX IF NOT EXISTS idx_kit_orders_status ON public.kit_orders(status);
CREATE INDEX IF NOT EXISTS idx_kit_orders_created_at ON public.kit_orders(created_at DESC);

CREATE OR REPLACE FUNCTION public.update_kit_orders_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_update_kit_orders_updated_at ON public.kit_orders;
CREATE TRIGGER trigger_update_kit_orders_updated_at
    BEFORE UPDATE ON public.kit_orders
    FOR EACH ROW
    EXECUTE FUNCTION public.update_kit_orders_updated_at();

ALTER TABLE public.kit_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "kit_orders_select" ON public.kit_orders;
DROP POLICY IF EXISTS "kit_orders_insert" ON public.kit_orders;
DROP POLICY IF EXISTS "kit_orders_update_logistica" ON public.kit_orders;
DROP POLICY IF EXISTS "kit_orders_cancel_own" ON public.kit_orders;
DROP POLICY IF EXISTS "kit_orders_delete_admin" ON public.kit_orders;

-- El doctor/asistente ve sus pedidos; logística y admin ven todos.
CREATE POLICY "kit_orders_select"
    ON public.kit_orders FOR SELECT TO authenticated
    USING (
        created_by = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role IN ('admin', 'logistica')
        )
    );

CREATE POLICY "kit_orders_insert"
    ON public.kit_orders FOR INSERT TO authenticated
    WITH CHECK (created_by = auth.uid() AND status = 'pendiente');

-- Logística/admin cambian el estado del pedido.
CREATE POLICY "kit_orders_update_logistica"
    ON public.kit_orders FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role IN ('admin', 'logistica')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role IN ('admin', 'logistica')
        )
    );

-- El doctor solo puede cancelar su propio pedido mientras siga pendiente.
CREATE POLICY "kit_orders_cancel_own"
    ON public.kit_orders FOR UPDATE TO authenticated
    USING (created_by = auth.uid() AND status = 'pendiente')
    WITH CHECK (created_by = auth.uid() AND status = 'cancelado');

CREATE POLICY "kit_orders_delete_admin"
    ON public.kit_orders FOR DELETE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role = 'admin'
        )
    );

-- Realtime: pedidos y notificaciones en vivo.
-- REPLICA IDENTITY FULL hace que los UPDATE traigan el estado anterior (para avisar solo cuando cambia el status).
ALTER TABLE public.kit_orders REPLICA IDENTITY FULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'kit_orders'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.kit_orders;
    END IF;
END $$;
