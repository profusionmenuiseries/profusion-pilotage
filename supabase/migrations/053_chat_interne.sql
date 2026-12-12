-- Chat interne : canal d'équipe par agence, groupes et messages directs
create table if not exists chat_conversations (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('equipe', 'groupe', 'direct')),
  titre text,
  agence_id uuid references agences(id) on delete cascade,
  created_by uuid references profils(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  dernier_message_le timestamptz
);
create table if not exists chat_membres (
  conversation_id uuid not null references chat_conversations(id) on delete cascade,
  user_id uuid not null references profils(id) on delete cascade,
  primary key (conversation_id, user_id)
);
create table if not exists chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references chat_conversations(id) on delete cascade,
  auteur_id uuid not null references profils(id) on delete cascade default auth.uid(),
  texte text not null check (length(trim(texte)) > 0 and length(texte) <= 4000),
  chantier_id uuid references chantiers(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_conv on chat_messages (conversation_id, created_at);
create table if not exists chat_lus (
  conversation_id uuid not null references chat_conversations(id) on delete cascade,
  user_id uuid not null references profils(id) on delete cascade,
  lu_le timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

-- Membre : inscrit, ou canal d'équipe de son agence (l'admin réseau voit tous les canaux d'équipe)
create or replace function est_membre_chat(p_conv uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select pr.actif and (
      exists (select 1 from chat_membres m where m.conversation_id = p_conv and m.user_id = pr.id)
      or exists (select 1 from chat_conversations c where c.id = p_conv and c.type = 'equipe' and (pr.admin_reseau or c.agence_id = pr.agence_id)))
    from profils pr where pr.id = auth.uid()), false)
$$;

alter table chat_conversations enable row level security;
alter table chat_membres enable row level security;
alter table chat_messages enable row level security;
alter table chat_lus enable row level security;
drop policy if exists chat_conv_lire on chat_conversations;
create policy chat_conv_lire on chat_conversations for select using (est_membre_chat(id));
drop policy if exists chat_conv_renommer on chat_conversations;
create policy chat_conv_renommer on chat_conversations for update using (est_membre_chat(id) and type = 'groupe') with check (type = 'groupe');
drop policy if exists chat_membres_lire on chat_membres;
create policy chat_membres_lire on chat_membres for select using (est_membre_chat(conversation_id));
drop policy if exists chat_msg_lire on chat_messages;
create policy chat_msg_lire on chat_messages for select using (est_membre_chat(conversation_id));
drop policy if exists chat_msg_ecrire on chat_messages;
create policy chat_msg_ecrire on chat_messages for insert with check (auteur_id = auth.uid() and est_membre_chat(conversation_id));
drop policy if exists chat_msg_suppr on chat_messages;
create policy chat_msg_suppr on chat_messages for delete using (auteur_id = auth.uid());
drop policy if exists chat_lus_moi on chat_lus;
create policy chat_lus_moi on chat_lus for all using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, delete on chat_messages to authenticated;
grant select, update (titre) on chat_conversations to authenticated;
grant select on chat_membres to authenticated;
grant select, insert, update on chat_lus to authenticated;

create or replace function tg_chat_dernier() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update chat_conversations set dernier_message_le = new.created_at where id = new.conversation_id;
  insert into chat_lus (conversation_id, user_id, lu_le) values (new.conversation_id, new.auteur_id, new.created_at)
    on conflict (conversation_id, user_id) do update set lu_le = greatest(chat_lus.lu_le, excluded.lu_le);
  return new;
end $$;
drop trigger if exists chat_dernier on chat_messages;
create trigger chat_dernier after insert on chat_messages for each row execute function tg_chat_dernier();

-- Mes conversations avec dernier message et non lus
create or replace function chat_mes_conversations()
returns table (id uuid, type text, titre text, agence_id uuid, membres uuid[], dernier_texte text, dernier_auteur uuid, dernier_le timestamptz, non_lus int)
language sql stable security definer set search_path = public as $$
  select c.id, c.type, c.titre, c.agence_id,
    coalesce((select array_agg(m.user_id) from chat_membres m where m.conversation_id = c.id), '{}'),
    d.texte, d.auteur_id, coalesce(d.created_at, c.created_at),
    (select count(*)::int from chat_messages x where x.conversation_id = c.id and x.auteur_id <> auth.uid()
       and x.created_at > coalesce((select l.lu_le from chat_lus l where l.conversation_id = c.id and l.user_id = auth.uid()), '-infinity'))
  from chat_conversations c
  left join lateral (select texte, auteur_id, created_at from chat_messages x where x.conversation_id = c.id order by created_at desc limit 1) d on true
  where est_membre_chat(c.id)
  order by coalesce(d.created_at, c.created_at) desc
$$;

create or replace function chat_non_lus() returns int language sql stable security definer set search_path = public as $$
  select coalesce(sum(non_lus), 0)::int from chat_mes_conversations()
$$;

create or replace function chat_marquer_lu(p_conv uuid) returns void language sql security definer set search_path = public as $$
  insert into chat_lus (conversation_id, user_id, lu_le) select p_conv, auth.uid(), now() where est_membre_chat(p_conv)
  on conflict (conversation_id, user_id) do update set lu_le = now()
$$;

-- Crée un groupe ou un message direct (un direct existant est réutilisé)
create or replace function chat_creer(p_type text, p_titre text, p_membres uuid[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_moi uuid := auth.uid(); v_membres uuid[];
begin
  if not est_actif() then raise exception 'Accès refusé'; end if;
  select array_agg(distinct x) into v_membres from unnest(coalesce(p_membres, '{}') || v_moi) x
    where exists (select 1 from profils p where p.id = x and p.actif);
  if p_type = 'direct' then
    if coalesce(array_length(v_membres, 1), 0) <> 2 then raise exception 'Choisissez une personne'; end if;
    select c.id into v_id from chat_conversations c where c.type = 'direct'
      and (select array_agg(m.user_id order by m.user_id) from chat_membres m where m.conversation_id = c.id) = (select array_agg(x order by x) from unnest(v_membres) x)
      limit 1;
    if v_id is not null then return v_id; end if;
  elsif p_type = 'groupe' then
    if coalesce(array_length(v_membres, 1), 0) < 2 then raise exception 'Ajoutez au moins une personne'; end if;
  else raise exception 'Type inconnu';
  end if;
  insert into chat_conversations (type, titre, created_by) values (p_type, nullif(trim(p_titre), ''), v_moi) returning id into v_id;
  insert into chat_membres (conversation_id, user_id) select v_id, x from unnest(v_membres) x;
  return v_id;
end $$;

-- Ajoute des personnes à un groupe
create or replace function chat_ajouter(p_conv uuid, p_membres uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not est_membre_chat(p_conv) or not exists (select 1 from chat_conversations where id = p_conv and type = 'groupe') then raise exception 'Accès refusé'; end if;
  insert into chat_membres (conversation_id, user_id) select p_conv, x from unnest(p_membres) x
    where exists (select 1 from profils p where p.id = x and p.actif) on conflict do nothing;
end $$;

-- Quitter un groupe
create or replace function chat_quitter(p_conv uuid) returns void language sql security definer set search_path = public as $$
  delete from chat_membres m using chat_conversations c where c.id = m.conversation_id and c.type = 'groupe' and m.conversation_id = p_conv and m.user_id = auth.uid()
$$;

revoke all on function chat_mes_conversations(), chat_non_lus(), chat_marquer_lu(uuid), chat_creer(text, text, uuid[]), chat_ajouter(uuid, uuid[]), chat_quitter(uuid) from public, anon;
grant execute on function chat_mes_conversations(), chat_non_lus(), chat_marquer_lu(uuid), chat_creer(text, text, uuid[]), chat_ajouter(uuid, uuid[]), chat_quitter(uuid), est_membre_chat(uuid) to authenticated;

-- Canal d'équipe de chaque agence (et des agences futures)
insert into chat_conversations (type, titre, agence_id)
  select 'equipe', 'Équipe ' || a.nom, a.id from agences a
  where not exists (select 1 from chat_conversations c where c.type = 'equipe' and c.agence_id = a.id);
create or replace function tg_agence_canal() returns trigger language plpgsql security definer set search_path = public as $$
begin insert into chat_conversations (type, titre, agence_id) values ('equipe', 'Équipe ' || new.nom, new.id); return new; end $$;
drop trigger if exists agence_canal on agences;
create trigger agence_canal after insert on agences for each row execute function tg_agence_canal();

do $$ begin
  alter publication supabase_realtime add table chat_messages;
exception when others then null; end $$;
