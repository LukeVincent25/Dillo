alter table scores drop constraint if exists scores_lives_range;

alter table scores
  add constraint scores_lives_range check (lives >= 0 and lives <= 3);
