begin;
alter table public.daily_journal_entries add column if not exists journal_payload jsonb, add column if not exists journal_end_date date, add column if not exists journal_time text;
alter table public.daily_journal_entries add constraint daily_journal_document_shape check (
  (journal_payload is null and journal_end_date is null and journal_time is null)
  or (jsonb_typeof(journal_payload)='object' and journal_end_date is not null and journal_end_date>=date and
    (journal_time is null or journal_time~'^([01][0-9]|2[0-3]):[0-5][0-9]$'))
);
create index if not exists journal_documents_date on public.daily_journal_entries(user_id,date desc,journal_time desc,id desc) where journal_payload is not null;
commit;
