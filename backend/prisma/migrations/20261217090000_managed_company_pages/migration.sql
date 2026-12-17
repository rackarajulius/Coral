-- Existing employer profiles and memberships retain their IDs and constraints.
-- NULL means the page has no recruiter identity. PostgreSQL's unique index
-- continues to enforce a single personal profile for each non-null user.
BEGIN;
ALTER TABLE "employer_profiles" ALTER COLUMN "user_id" DROP NOT NULL;

CREATE TABLE "company_page_management" (
  "company_id" TEXT PRIMARY KEY REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "owner_id" TEXT REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "parent_company_id" TEXT REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ("parent_company_id" IS DISTINCT FROM "company_id"),
  CHECK (num_nonnulls("owner_id", "parent_company_id") <= 1)
);
CREATE INDEX "company_page_management_owner_id_idx" ON "company_page_management"("owner_id");
CREATE INDEX "company_page_management_parent_company_id_idx" ON "company_page_management"("parent_company_id");
ALTER TABLE "company_page_management" ENABLE ROW LEVEL SECURITY;

-- If an owner account or parent is permanently removed, retain the history
-- but take the orphaned pages out of the directory and off their public URLs.
CREATE FUNCTION deactivate_orphaned_company_page() RETURNS TRIGGER LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.owner_id IS NULL AND NEW.parent_company_id IS NULL THEN
    UPDATE companies SET deactivated_at = COALESCE(deactivated_at, CURRENT_TIMESTAMP)
    WHERE id = NEW.company_id;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER deactivate_orphaned_company_page
AFTER UPDATE OF owner_id, parent_company_id ON company_page_management
FOR EACH ROW EXECUTE FUNCTION deactivate_orphaned_company_page();

-- Showcases follow a parent takedown. Each keeps its own visibility setting
-- so a private showcase stays private if the parent is restored.
CREATE FUNCTION sync_showcase_status() RETURNS TRIGGER LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE companies SET deactivated_at = NEW.deactivated_at
  WHERE id IN (
    SELECT company_id FROM company_page_management WHERE parent_company_id = NEW.id
  ) AND deactivated_at IS NOT DISTINCT FROM OLD.deactivated_at;
  RETURN NEW;
END;
$$;
CREATE TRIGGER sync_showcase_status
AFTER UPDATE OF deactivated_at ON companies
FOR EACH ROW WHEN (OLD.deactivated_at IS DISTINCT FROM NEW.deactivated_at)
EXECUTE FUNCTION sync_showcase_status();
COMMIT;
