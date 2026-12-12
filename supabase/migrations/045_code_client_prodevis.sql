-- Code client ProDevis (ex. DIV46325382013) : rapproche les devis suivants du même client
alter table clients add column if not exists code_externe text;
create index if not exists clients_code_externe_idx on clients (code_externe) where code_externe is not null;
