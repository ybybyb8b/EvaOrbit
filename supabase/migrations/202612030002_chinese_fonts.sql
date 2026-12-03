begin;
alter table public.ui_preferences drop constraint if exists ui_preferences_chinese_font_check;
alter table public.ui_preferences add constraint ui_preferences_chinese_font_check
  check (chinese_font in ('canger', 'lxgw', 'alimama', 'ibm', 'chiron', 'zhisong'));
commit;
