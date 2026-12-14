alter table public.billing_events add column merchant_bill text check (merchant_bill is null or (method='charge_anywhere' and merchant_bill ~ '^[0-9]{8,22}$'));
create unique index billing_unique_merchant_bill on public.billing_events(merchant_bill) where merchant_bill is not null;
