-- Single current draft per order. No credentials or provider session data.
create table public.bill_drafts (
  order_id uuid primary key references public.orders(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  customer text not null check(length(customer) between 1 and 200),
  recipient text not null check(length(recipient) between 3 and 320),
  description text not null check(length(description) between 1 and 500),
  invoice_number text not null check(length(invoice_number) between 1 and 100),
  amount numeric(10,2) not null check(amount>0),
  saved_at timestamptz not null default now()
);
alter table public.bill_drafts enable row level security;
revoke all on public.bill_drafts from public,anon,authenticated;
grant select,insert,delete on public.bill_drafts to authenticated;
create policy own_bill_draft on public.bill_drafts for all to authenticated
using (user_id=(select auth.uid()) and exists (select 1 from public.orders o where o.id=bill_drafts.order_id and o.user_id=(select auth.uid())))
with check (user_id=(select auth.uid()) and exists (select 1 from public.order_summary o where o.id=bill_drafts.order_id and o.user_id=(select auth.uid()) and o.status<>'cancelled' and o.balance>=bill_drafts.amount));
