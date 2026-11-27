-- Notificaciones de trabajos CEREC (nuevo trabajo -> logística/staff, trabajo terminado -> doctor).
-- Ejecutar en Supabase SQL Editor. Se puede volver a ejecutar sin problema.

-- Los UPDATE en realtime traen el estado anterior: así se avisa al doctor solo cuando el trabajo pasa a "completed".
ALTER TABLE public.jobs REPLICA IDENTITY FULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'jobs'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.jobs;
    END IF;
END $$;
