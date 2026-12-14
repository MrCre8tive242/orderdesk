-- Single shop. Service role only. Keep the audit row if a provider call times out.
create table public.billing_events (
  id uuid primary key,
  order_id uuid not null references public.orders(id) on delete restrict,
  invoice_id text not null,
  invoice_number text not null,
  before_cents bigint not null,
  amount_cents bigint not null check(amount_cents between 1 and before_cents),
  method public.payment_method not null,
  payment_date date not null,
  provider_id text unique,
  mirrored_id uuid unique references public.payments(id) on delete restrict,
  emailed_at timestamptz,
  created_at timestamptz default now(),
  unique(invoice_id,before_cents),
  unique(order_id,before_cents)
);
alter table public.billing_events enable row level security;
revoke all on public.billing_events from public, anon, authenticated;
grant select,insert,update on public.billing_events to service_role;
create unique index billing_pending on public.billing_events(order_id) where mirrored_id is null;

create function public.mirror_zoho_payment(event_id uuid) returns void
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  e billing_events;
  owner_id uuid;
  pid uuid;
begin
  select * into strict e from billing_events where id=event_id for update;
  if e.mirrored_id is not null then return; end if;
  if e.provider_id is null then raise exception 'Missing Zoho payment'; end if;
  select user_id into strict owner_id from orders where id=e.order_id for update;
  if (select balance*100 from order_summary where id=e.order_id) is distinct from e.before_cents then
    raise exception 'Order balance changed';
  end if;
  insert into payments(user_id, order_id, amount, method, paid_at, reference)
    values(owner_id,e.order_id,e.amount_cents/100.0,e.method,e.payment_date,'Zoho '||e.provider_id)
    returning id into pid;
  update billing_events set mirrored_id=pid where id=e.id;
end $$;
revoke execute on function public.mirror_zoho_payment(uuid) from public,anon,authenticated;
grant execute on function public.mirror_zoho_payment(uuid) to service_role;
