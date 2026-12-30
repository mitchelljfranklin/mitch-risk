-- Deleting a certification removes its linked responsibility actions.
ALTER TABLE "customer_responsibility_actions"
  DROP CONSTRAINT "customer_responsibility_actions_certificationId_fkey",
  ADD CONSTRAINT "customer_responsibility_actions_certificationId_fkey"
  FOREIGN KEY ("certificationId") REFERENCES "vendor_certifications"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
