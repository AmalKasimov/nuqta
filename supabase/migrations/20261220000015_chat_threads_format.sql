-- Place chat thread remembers the business format the place was viewed for (sidebar shows it, card scores by it).
alter table chat_threads add column format text check (format in ('coffee', 'lavash', 'pharmacy', 'minimarket'));
