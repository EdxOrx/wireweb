-- Chat backend for the webchat admin app and the website widget.
--
-- Visitors sign in anonymously from the widget and can only see their own conversation.
-- Admins are regular Supabase users listed in chat_admins and can see everything.
-- Every new conversation and message is broadcast over Realtime to:
--   chat:admin                 -> admins (the app)
--   chat:conversation:<id>     -> the visitor of that conversation (the widget) and admins

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.chat_admins (
  user_id uuid primary key references auth.users on delete cascade
);

create table public.chat_conversations (
  id uuid primary key default gen_random_uuid(),
  visitor_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null default 'Unknown',
  email text,
  phone text,
  -- Always set by a trigger, so visitors can't pick it
  created_at timestamptz not null default now(),
  constraint chat_conversations_details_length
    check (length(name) <= 200 and length(email) <= 320 and length(phone) <= 50)
);

create index chat_conversations_visitor_id_idx on public.chat_conversations (visitor_id);
create index chat_conversations_created_at_idx on public.chat_conversations (created_at desc);

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations on delete cascade,
  sender_id uuid not null default auth.uid() references auth.users on delete cascade,
  -- Set by a trigger from chat_admins, so visitors can't pretend to be the admin
  from_admin boolean not null default false,
  sender_name text constraint chat_messages_sender_name_length check (length(sender_name) <= 200),
  text text not null check (length(text) between 1 and 4000),
  -- Always set by a trigger, so visitors can't pick it
  created_at timestamptz not null default now()
);

create index chat_messages_conversation_created_idx on public.chat_messages (conversation_id, created_at desc);

-- How far each admin has read each conversation, for unread counts
create table public.chat_read_markers (
  conversation_id uuid not null references public.chat_conversations on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  last_read_at timestamptz not null,
  primary key (conversation_id, user_id)
);

-- Expo push tokens of the admins' devices, read by the chat-push Edge Function
create table public.chat_push_tokens (
  token text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function public.chat_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.chat_admins where user_id = (select auth.uid()));
$$;

create function public.chat_set_from_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.from_admin := public.chat_is_admin();
  return new;
end;
$$;

create trigger chat_messages_set_from_admin
  before insert on public.chat_messages
  for each row execute function public.chat_set_from_admin();

-- Creation times come from the database. A date in the future would pin a conversation to
-- the top of the list and hide later messages from unread counts.
create function public.chat_set_created_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_at := now();
  return new;
end;
$$;

create trigger chat_conversations_set_created_at
  before insert on public.chat_conversations
  for each row execute function public.chat_set_created_at();

create trigger chat_messages_set_created_at
  before insert on public.chat_messages
  for each row execute function public.chat_set_created_at();

-- ---------------------------------------------------------------------------
-- Limits how much one visitor can send, so nobody floods the inbox. Admins aren't limited.
--
-- A visitor could still sign in anonymously again to start over. The captcha and Supabase's
-- own limit on anonymous sign-ins (Authentication -> Rate Limits) slow that down.
-- ---------------------------------------------------------------------------

create function public.chat_limit_conversations()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.chat_is_admin() then
    return new;
  end if;

  -- One at a time per visitor, so parallel requests can't slip past the count
  perform pg_advisory_xact_lock(hashtextextended('chat_limit:' || new.visitor_id, 0));

  if (
    select count(*) from public.chat_conversations
    where visitor_id = new.visitor_id and created_at > now() - interval '1 day'
  ) >= 5 then
    raise exception 'Too many conversations. Try again later.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger chat_conversations_limit
  before insert on public.chat_conversations
  for each row execute function public.chat_limit_conversations();

create function public.chat_limit_messages()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.chat_is_admin() then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('chat_limit:' || new.sender_id, 0));

  if (
    select count(*) from public.chat_messages
    where conversation_id = new.conversation_id
      and sender_id = new.sender_id
      and created_at > now() - interval '1 minute'
  ) >= 20 then
    raise exception 'Too many messages. Wait a minute and try again.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger chat_messages_limit
  before insert on public.chat_messages
  for each row execute function public.chat_limit_messages();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.chat_admins enable row level security;
alter table public.chat_conversations enable row level security;
alter table public.chat_messages enable row level security;
alter table public.chat_read_markers enable row level security;
alter table public.chat_push_tokens enable row level security;

create policy "Admins can see who is an admin" on public.chat_admins
  for select to authenticated
  using ((select public.chat_is_admin()));

create policy "Visitors see their conversation, admins see all" on public.chat_conversations
  for select to authenticated
  using (visitor_id = (select auth.uid()) or (select public.chat_is_admin()));

create policy "Visitors start their own conversations" on public.chat_conversations
  for insert to authenticated
  with check (visitor_id = (select auth.uid()));

create policy "Participants see the conversation's messages" on public.chat_messages
  for select to authenticated
  using (
    (select public.chat_is_admin())
    or exists (
      select 1 from public.chat_conversations c
      where c.id = conversation_id and c.visitor_id = (select auth.uid())
    )
  );

create policy "Participants send messages as themselves" on public.chat_messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and (
      (select public.chat_is_admin())
      or exists (
        select 1 from public.chat_conversations c
        where c.id = conversation_id and c.visitor_id = (select auth.uid())
      )
    )
  );

create policy "Admins manage their read markers" on public.chat_read_markers
  for all to authenticated
  using (user_id = (select auth.uid()) and (select public.chat_is_admin()))
  with check (user_id = (select auth.uid()) and (select public.chat_is_admin()));

create policy "Admins manage their push tokens" on public.chat_push_tokens
  for all to authenticated
  using (user_id = (select auth.uid()) and (select public.chat_is_admin()))
  with check (user_id = (select auth.uid()) and (select public.chat_is_admin()));

grant select on public.chat_admins to authenticated;
grant select, insert on public.chat_conversations to authenticated;
grant select, insert on public.chat_messages to authenticated;
grant select, insert, update on public.chat_read_markers to authenticated;
grant select, insert, update, delete on public.chat_push_tokens to authenticated;

-- The chat-push function. Newer Supabase projects don't give service_role access to new tables.
grant select on public.chat_admins, public.chat_conversations, public.chat_messages to service_role;
grant select, delete on public.chat_push_tokens to service_role;

-- ---------------------------------------------------------------------------
-- Queries used by the app (RLS still applies, they run as the caller)
-- ---------------------------------------------------------------------------

-- Latest message of each given conversation
create function public.chat_last_messages(ids uuid[])
returns setof public.chat_messages
language sql
stable
set search_path = ''
as $$
  select distinct on (m.conversation_id) m.*
  from public.chat_messages m
  where m.conversation_id = any (ids)
  order by m.conversation_id, m.created_at desc;
$$;

-- Visitor messages newer than the caller's read marker, per conversation
create function public.chat_unread_counts(ids uuid[])
returns table (conversation_id uuid, unread_count int)
language sql
stable
set search_path = ''
as $$
  select m.conversation_id, count(*)::int
  from public.chat_messages m
  left join public.chat_read_markers r
    on r.conversation_id = m.conversation_id and r.user_id = (select auth.uid())
  where m.conversation_id = any (ids)
    and not m.from_admin
    and (r.last_read_at is null or m.created_at > r.last_read_at)
  group by m.conversation_id;
$$;

-- Marks a conversation as read up to and including the given message. Uses the message's
-- stored timestamp, since the client's copy loses the microseconds.
create function public.chat_mark_read(message_id uuid)
returns void
language sql
set search_path = ''
as $$
  insert into public.chat_read_markers (conversation_id, user_id, last_read_at)
  select m.conversation_id, (select auth.uid()), m.created_at
  from public.chat_messages m
  where m.id = message_id
  on conflict (conversation_id, user_id)
    do update set last_read_at = greatest(public.chat_read_markers.last_read_at, excluded.last_read_at);
$$;

grant execute on function public.chat_last_messages(uuid[]) to authenticated;
grant execute on function public.chat_unread_counts(uuid[]) to authenticated;
grant execute on function public.chat_mark_read(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Push tokens belong to whichever admin signed in last on the device. Row level security
-- hides another admin's token, so moving it needs a security definer function.
-- ---------------------------------------------------------------------------

create function public.chat_register_push_token(push_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.chat_is_admin() then
    raise exception 'Only chat admins can register for notifications' using errcode = '42501';
  end if;

  insert into public.chat_push_tokens (token, user_id)
  values (push_token, (select auth.uid()))
  on conflict (token) do update set user_id = excluded.user_id;
end;
$$;

revoke execute on function public.chat_register_push_token(text) from public, anon;
grant execute on function public.chat_register_push_token(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: broadcast new rows to private channels
-- ---------------------------------------------------------------------------

create function public.chat_broadcast_conversation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(to_jsonb(new), 'conversation', 'chat:admin', true);
  return null;
end;
$$;

create trigger chat_conversations_broadcast
  after insert on public.chat_conversations
  for each row execute function public.chat_broadcast_conversation();

create function public.chat_broadcast_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(to_jsonb(new), 'message', 'chat:admin', true);
  perform realtime.send(to_jsonb(new), 'message', 'chat:conversation:' || new.conversation_id, true);
  return null;
end;
$$;

create trigger chat_messages_broadcast
  after insert on public.chat_messages
  for each row execute function public.chat_broadcast_message();

-- Who may join which private channel
create policy "Chat participants receive their broadcasts" on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (
      (select public.chat_is_admin())
      or exists (
        select 1 from public.chat_conversations c
        where c.visitor_id = (select auth.uid())
          and realtime.topic() = 'chat:conversation:' || c.id
      )
    )
  );

-- Who is online: the visitor's browser announces itself on its conversation's own channel,
-- and admins watch it
create policy "Chat participants join the presence channel" on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and realtime.topic() like 'chat:presence:%'
    and (
      (select public.chat_is_admin())
      or exists (
        select 1 from public.chat_conversations c
        where c.visitor_id = (select auth.uid())
          and realtime.topic() = 'chat:presence:' || c.id
      )
    )
  );

create policy "Visitors announce that they are online" on realtime.messages
  for insert to authenticated
  with check (
    realtime.messages.extension = 'presence'
    and exists (
      select 1 from public.chat_conversations c
      where c.visitor_id = (select auth.uid())
        and realtime.topic() = 'chat:presence:' || c.id
    )
  );
