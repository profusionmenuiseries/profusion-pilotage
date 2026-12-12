-- Chat : une notification (cloche + push sur téléphone) pour chaque destinataire d'un message
create or replace function tg_chat_notifier() returns trigger language plpgsql security definer set search_path = public as $$
declare v_conv chat_conversations; v_auteur text; v_titre text; v_lien text;
begin
  select * into v_conv from chat_conversations where id = new.conversation_id;
  select regexp_replace(trim(coalesce(prenom, '') || ' ' || coalesce(nom, '')), '\s+', ' ', 'g') into v_auteur from profils where id = new.auteur_id;
  v_titre := '💬 ' || coalesce(nullif(v_auteur, ''), 'Message') || case when v_conv.type <> 'direct' and v_conv.titre is not null then ' · ' || v_conv.titre else '' end;
  v_lien := '/chat?c=' || new.conversation_id;
  -- Une seule notification non lue par conversation : la plus récente remplace la précédente
  delete from notifications n where n.lien = v_lien and not n.lu and n.user_id <> new.auteur_id;
  insert into notifications (user_id, titre, message, lien)
  select d.id, v_titre, left(new.texte, 160), v_lien
  from profils d
  where d.actif and d.id <> new.auteur_id and (
    exists (select 1 from chat_membres m where m.conversation_id = new.conversation_id and m.user_id = d.id)
    or (v_conv.type = 'equipe' and (d.agence_id = v_conv.agence_id or d.admin_reseau)));
  return new;
end $$;
drop trigger if exists chat_notifier on chat_messages;
create trigger chat_notifier after insert on chat_messages for each row execute function tg_chat_notifier();

-- Ouvrir la conversation marque aussi ses notifications comme lues
create or replace function chat_marquer_lu(p_conv uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not est_membre_chat(p_conv) then return; end if;
  insert into chat_lus (conversation_id, user_id, lu_le) values (p_conv, auth.uid(), now())
    on conflict (conversation_id, user_id) do update set lu_le = now();
  update notifications set lu = true where user_id = auth.uid() and not lu and lien = '/chat?c=' || p_conv;
end $$;
