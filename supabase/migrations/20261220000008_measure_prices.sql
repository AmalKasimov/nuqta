-- Measurement prices (decision 20.12): $49 / $129 / $249 / $690 for 1 / 3 / 7 / 30 days. Returned as a Fact with the tariff source.
alter table measure_options add column price_usd numeric check (price_usd >= 0);
alter table measure_options add column price_source jsonb;
