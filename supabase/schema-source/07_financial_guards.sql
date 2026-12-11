-- Ledger and revenue splits: private server-only primitive functions, not a live payment integration.
create function playgo_private.prevent_mutation() returns trigger language plpgsql set search_path='' as $$ begin raise exception 'Immutable record' using errcode='55000';end $$;
create trigger ledger_tx_immutable before update or delete on playgo_private.ledger_transactions for each row execute function playgo_private.prevent_mutation();
create trigger ledger_entry_immutable before update or delete on playgo_private.ledger_entries for each row execute function playgo_private.prevent_mutation();
create trigger audit_immutable before update or delete on playgo_private.audit_logs for each row execute function playgo_private.prevent_mutation();
-- Only the posting function can insert ledger rows as service_role; direct write grants revoked.
revoke insert,update,delete on playgo_private.ledger_transactions,playgo_private.ledger_entries from service_role;
revoke update,delete on playgo_private.audit_logs from service_role;
-- Owner-only private security-definer, granted exclusively to service_role. No user-supplied authorization identity.
create function playgo_private.post_journal(p_key text,p_description text,p_entries jsonb,p_period uuid default null) returns uuid language plpgsql security definer set search_path='' as $$
declare v_tx uuid;v_item jsonb;v_account uuid;v_currency char(3);v_debit bigint;v_credit bigint;v_prior jsonb;v_normalized jsonb;v_prior_desc text;v_prior_period uuid;
begin
 if p_key is null or length(p_key) not between 1 and 200 or p_description is null or length(p_description) not between 1 and 500 or jsonb_typeof(p_entries) is distinct from 'array' or jsonb_array_length(p_entries) not between 2 and 1000 then raise exception 'Invalid journal' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_key,0));
 -- Normalize before checking retries, preserving duplicates and comparing exact integer amounts.
 select jsonb_agg(jsonb_build_object('account_id',x.account_id,'debit_minor',coalesce(x.debit_minor,0),'credit_minor',coalesce(x.credit_minor,0)) order by x.account_id,coalesce(x.debit_minor,0),coalesce(x.credit_minor,0)) into v_normalized from jsonb_to_recordset(p_entries) as x(account_id uuid,debit_minor bigint,credit_minor bigint);
 select id,description,period_id into v_tx,v_prior_desc,v_prior_period from playgo_private.ledger_transactions where idempotency_key=p_key;
 if found then
 select jsonb_agg(jsonb_build_object('account_id',e.account_id,'debit_minor',e.debit_minor,'credit_minor',e.credit_minor) order by e.account_id,e.debit_minor,e.credit_minor) into v_prior from playgo_private.ledger_entries e where transaction_id=v_tx;
 if v_prior is distinct from v_normalized or v_prior_desc is distinct from p_description or v_prior_period is distinct from p_period then raise exception 'Idempotency conflict' using errcode='23505';end if;
 return v_tx;
 end if;
 if p_period is not null and not exists(select 1 from playgo_private.settlement_periods p where p.id=p_period and p.status='approved' and p.reviewer_id is not null and p.approver_id is not null and p.reviewer_id<>p.approver_id) then raise exception 'Settlement not approved' using errcode='42501';end if;
 insert into playgo_private.ledger_transactions(idempotency_key,description,period_id) values(p_key,p_description,p_period) returning id into v_tx;
 for v_item in select value from jsonb_array_elements(v_normalized) loop
 v_account:=(v_item->>'account_id')::uuid;v_debit:=(v_item->>'debit_minor')::bigint;v_credit:=(v_item->>'credit_minor')::bigint;
 select currency into v_currency from playgo_private.ledger_accounts where id=v_account for share;
 if not found then raise exception 'Unknown account' using errcode='22023';end if;
 insert into playgo_private.ledger_entries(transaction_id,account_id,currency,debit_minor,credit_minor) values(v_tx,v_account,v_currency,v_debit,v_credit);
 end loop;
 if exists(select 1 from playgo_private.ledger_entries where transaction_id=v_tx group by currency having sum(debit_minor)<>sum(credit_minor)) then raise exception 'Unbalanced journal' using errcode='23514';end if;
 return v_tx;
end $$;
revoke all on function playgo_private.post_journal(text,text,jsonb,uuid) from public,anon,authenticated;
grant execute on function playgo_private.post_journal(text,text,jsonb,uuid) to service_role;
-- Immutable effective splits; no overlapping active periods, enforce exact 10000 bps at activation.
create function playgo_private.guard_split_version() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' then if old.status<>'draft' then raise exception 'Historical split immutable';end if;return old;end if;
 if tg_op='UPDATE' and old.status<>'draft' then
  if old.status='active' and new.status='retired' and (to_jsonb(new)-'status')=(to_jsonb(old)-'status') then return new;end if;
  raise exception 'Historical split immutable';
 end if;
 if new.status='active' then
 perform pg_advisory_xact_lock(hashtextextended(new.license_id::text,1));
 if not exists(select 1 from playgo_private.track_licenses l where l.id=new.license_id and l.status='verified') then raise exception 'License not verified';end if;
 if (select coalesce(sum(basis_points),0) from playgo_private.revenue_split_parties where split_version_id=new.id)<>10000 then raise exception 'Split must total 10000';end if;
 if exists(select 1 from playgo_private.revenue_split_versions x where x.license_id=new.license_id and x.id<>new.id and x.status='active' and tstzrange(x.effective_from,x.effective_to,'[)') && tstzrange(new.effective_from,new.effective_to,'[)')) then raise exception 'Overlapping active split';end if;
 end if;return new;
end $$;
create trigger guard_split_version before insert or update or delete on playgo_private.revenue_split_versions for each row execute function playgo_private.guard_split_version();
create function playgo_private.guard_split_party() returns trigger language plpgsql set search_path='' as $$
declare v_id uuid;v_status text;
begin
 if tg_op='UPDATE' and new.split_version_id<>old.split_version_id then raise exception 'Cannot move split party';end if;
 v_id:=case when tg_op='DELETE' then old.split_version_id else new.split_version_id end;
 select status into v_status from playgo_private.revenue_split_versions where id=v_id for update;
 if v_status is distinct from 'draft' then raise exception 'Active or historical split immutable';end if;
 if tg_op='DELETE' then return old;else return new;end if;
end $$;
create trigger guard_split_party before insert or update or delete on playgo_private.revenue_split_parties for each row execute function playgo_private.guard_split_party();
-- Reservation primitive for fixed integer-minor-unit ad pricing only; CPM batching is deferred.
create function playgo_private.reserve_ad(p_campaign uuid,p_session uuid,p_placement uuid,p_amount bigint,p_decision uuid) returns uuid language plpgsql security invoker set search_path='' as $$
declare c playgo_private.campaigns%rowtype;d playgo_private.ad_decisions%rowtype;
begin
 if p_decision is null or p_amount is null or p_amount<=0 then raise exception 'Invalid reservation';end if;
 select * into c from playgo_private.campaigns where id=p_campaign for update;
 if not found then raise exception 'Unknown campaign';end if;
 select * into d from playgo_private.ad_decisions where id=p_decision;
 if found then if d.campaign_id<>p_campaign or d.session_id is distinct from p_session or d.placement_id<>p_placement or d.amount_minor<>p_amount then raise exception 'Idempotency conflict';end if;return d.id;end if;
 if c.status<>'active' or c.start_at>now() or c.end_at<=now() or c.pricing_model<>'fixed' or p_amount<>c.rate_minor or c.spent_minor+c.reserved_minor+p_amount>least(c.budget_minor,c.funded_minor) then raise exception 'Campaign unavailable';end if;
 if not exists(select 1 from playgo_private.placements where id=p_placement and enabled) or not exists(select 1 from playgo_private.creatives x join playgo_private.assets a on a.id=x.asset_id where x.campaign_id=p_campaign and x.status='approved' and a.status='ready') then raise exception 'Placement or creative unavailable';end if;
 update playgo_private.campaigns set reserved_minor=reserved_minor+p_amount where id=p_campaign;
 insert into playgo_private.ad_decisions(id,campaign_id,session_id,placement_id,amount_minor,expires_at) values(p_decision,p_campaign,p_session,p_placement,p_amount,now()+interval '5 minutes');
 return p_decision;
end $$;
-- Validity must be established by trusted ad verification before calling this primitive.
create function playgo_private.finalize_ad(p_decision uuid,p_event uuid,p_valid boolean) returns boolean language plpgsql security invoker set search_path='' as $$
declare d playgo_private.ad_decisions%rowtype;c playgo_private.campaigns%rowtype;v_charge boolean;
begin
 select * into d from playgo_private.ad_decisions where id=p_decision for update;
 if not found then raise exception 'Unknown decision';end if;
 if d.status<>'reserved' then return false;end if;
 select * into c from playgo_private.campaigns where id=d.campaign_id for update;
 v_charge:=coalesce(p_valid,false) and d.expires_at>now() and c.status='active' and c.end_at>now();
 if v_charge then
 insert into playgo_private.ad_impressions(event_id,decision_id,validity) values(p_event,p_decision,'valid');
 insert into playgo_private.campaign_charges(campaign_id,decision_id,amount_minor,currency) values(c.id,d.id,d.amount_minor,c.currency);
 end if;
 update playgo_private.campaigns set reserved_minor=reserved_minor-d.amount_minor,spent_minor=spent_minor+case when v_charge then d.amount_minor else 0 end where id=c.id;
 update playgo_private.ad_decisions set status=case when v_charge then 'charged' when d.expires_at<=now() then 'expired' else 'invalid' end where id=d.id;
 return v_charge;
end $$;
revoke all on function playgo_private.reserve_ad(uuid,uuid,uuid,bigint,uuid),playgo_private.finalize_ad(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function playgo_private.reserve_ad(uuid,uuid,uuid,bigint,uuid),playgo_private.finalize_ad(uuid,uuid,boolean) to service_role;
