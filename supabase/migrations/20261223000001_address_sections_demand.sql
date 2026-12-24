-- Seed writes the "demand" section (who brings customers, SectionKey in packages/contracts); the check did not know it,
-- so a clean database could not be seeded.
alter table address_sections drop constraint if exists address_sections_key_check;
alter table address_sections add constraint address_sections_key_check
  check (key in ('people', 'nearby', 'demand', 'money', 'district', 'rent', 'sources'));
