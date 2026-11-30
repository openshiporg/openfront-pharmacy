-- Patient archive: owner/pharmacist can hide a patient from the patient list and prescription pickers.
-- Additive only; every existing patient stays visible.
ALTER TABLE "PatientProfile" ADD COLUMN "archived" BOOLEAN NOT NULL DEFAULT false;
