ALTER TABLE domains ADD COLUMN dns_config TEXT;
ALTER TABLE domains ADD COLUMN renewal_price REAL CHECK (renewal_price IS NULL OR (renewal_price >= 0 AND renewal_price <= 1000000));
ALTER TABLE domains ADD COLUMN renewal_currency TEXT;
ALTER TABLE domains ADD COLUMN renewal_period_months INTEGER CHECK (renewal_period_months IS NULL OR (renewal_period_months BETWEEN 1 AND 120));
ALTER TABLE domains ADD COLUMN renewal_price_checked_date TEXT;
