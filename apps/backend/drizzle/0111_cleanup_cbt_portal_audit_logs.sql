-- Bersihkan entri audit_logs dari aktivitas pengerjaan ujian CBT peserta (/cbt/portal/* kecuali reopen)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'audit_logs'
  ) THEN
    DELETE FROM "audit_logs"
    WHERE "module" = 'cbt'
      AND (
        "detail" LIKE '%/cbt/portal/session/answer%'
        OR "detail" LIKE '%/cbt/portal/session/answers%'
        OR "detail" LIKE '%/cbt/portal/session/heartbeat%'
        OR "detail" LIKE '%/cbt/portal/session/start%'
        OR "detail" LIKE '%/cbt/portal/session/finish%'
        OR "detail" LIKE '%/cbt/portal/auth/login%'
        OR "detail" LIKE '%/cbt/portal/upload%'
        OR COALESCE("metadata"->>'path', '') LIKE '%/cbt/portal/session/answer%'
        OR COALESCE("metadata"->>'path', '') LIKE '%/cbt/portal/session/answers%'
        OR COALESCE("metadata"->>'path', '') LIKE '%/cbt/portal/session/heartbeat%'
        OR COALESCE("metadata"->>'path', '') LIKE '%/cbt/portal/session/start%'
        OR COALESCE("metadata"->>'path', '') LIKE '%/cbt/portal/session/finish%'
        OR COALESCE("metadata"->>'path', '') LIKE '%/cbt/portal/auth/login%'
        OR COALESCE("metadata"->>'path', '') LIKE '%/cbt/portal/upload%'
      );
  END IF;
END $$;
