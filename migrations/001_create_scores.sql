create table if not exists scores (
  id integer generated always as identity primary key,
  player_name text not null,
  score integer not null,
  level integer not null,
  time_ms integer not null,
  lives integer not null,
  created_at timestamptz not null default now()
);

create index if not exists scores_level_score_idx
  on scores (level, score desc, created_at asc);
