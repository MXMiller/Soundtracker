-- The delete-account Edge Function uses the server-only service_role key.
-- Grant only the table operations that function needs for account cleanup.
GRANT USAGE ON SCHEMA public TO service_role;

GRANT SELECT, DELETE
ON TABLE public.soundtracker_soundtrack_documents
TO service_role;

-- DELETE filters reference user_id and soundtrack_id, so PostgreSQL also
-- requires SELECT on those columns while applying the filters.
GRANT SELECT, DELETE
ON TABLE
  public.soundtracker_document_access,
  public.soundtracker_favorites,
  public.soundtracker_user_library_order
TO service_role;

-- Some installations also contain the older normalized soundtrack table.
DO $$
BEGIN
  IF to_regclass('public.soundtracks') IS NOT NULL THEN
    EXECUTE 'GRANT SELECT, DELETE ON TABLE public.soundtracks TO service_role';
  END IF;
END
$$;
