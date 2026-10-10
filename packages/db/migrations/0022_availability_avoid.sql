-- 0022_availability_avoid — avoid-times on an availability answer (#571, D-2, D-1; for #383).
--
-- A respondent can mark slots they would *rather not* have, as well as the ones they are busy
-- in. `avoid` is the same grid and encoding as `slots` (`0018`): base64, 1 = rather not, kept as
-- sent; the API checks its length with core's `decodeSlotBitmap`, as it does `slots`. `null`
-- means nothing is avoided, which is what every answer made before this holds.
--
-- The existing RLS policies cover the column, and `delete_expired_availability` removes it with
-- its row (NFR-5).
--
-- The three respondent functions gain the column. A function's parameters and result can't be
-- changed in place, so each is dropped and made again in this one transaction. The new
-- parameter defaults to `null`, so the API before #571, which calls them by name without it,
-- keeps working until it is redeployed. Signed by all three (relayed by the owner, 2026-10-09).
--
-- Additive.

alter table availability_response
  add column avoid text;

drop function submit_availability_response(text, text, text);
drop function availability_response_by_token(text, text);
drop function update_availability_response(text, text, text, text);

-- 0018's, with `avoid`.
create function submit_availability_response(
  link_token text, label text, response_slots text, response_avoid text default null
)
returns text
language plpgsql security definer set search_path = public as $$
declare
  link availability_link;
  respondent text;
begin
  select * into link from availability_link
   where token = link_token and expires_at > now();
  if not found then
    raise exception 'no live link' using errcode = 'P0002';
  end if;
  respondent := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into availability_response
    (job_id, link_id, respondent_token, respondent_label, slots, avoid, expires_at)
  values (link.job_id, link.id, respondent, label, response_slots, response_avoid, link.expires_at);
  return respondent;
end
$$;

-- 0018's, with `avoid`.
create function availability_response_by_token(link_token text, respondent text)
returns table (respondent_label text, slots text, avoid text)
language sql stable security definer set search_path = public as $$
  select availability_response.respondent_label, availability_response.slots,
         availability_response.avoid
    from availability_response
    join availability_link on availability_link.id = availability_response.link_id
   where availability_link.token = link_token
     and availability_response.respondent_token = respondent
     and availability_response.expires_at > now()
$$;

-- 0018's, with `avoid`: an answer sent without it avoids nothing.
create function update_availability_response(
  link_token text, respondent text, label text, response_slots text,
  response_avoid text default null
)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update availability_response
     set respondent_label = label, slots = response_slots, avoid = response_avoid,
         updated_at = now()
   where respondent_token = respondent
     and expires_at > now()
     and link_id = (select id from availability_link where token = link_token);
  return found;
end
$$;

grant execute on function submit_availability_response(text, text, text, text) to anon, authenticated;
grant execute on function availability_response_by_token(text, text) to anon, authenticated;
grant execute on function update_availability_response(text, text, text, text, text)
  to anon, authenticated;
