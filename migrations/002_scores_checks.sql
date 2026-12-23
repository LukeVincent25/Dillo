alter table scores
  add constraint scores_player_name_len check (char_length(player_name) between 1 and 16);

alter table scores
  add constraint scores_score_range check (score >= 0 and score <= 100000);

alter table scores
  add constraint scores_level_range check (level >= 1 and level <= 30);

alter table scores
  add constraint scores_time_range check (time_ms >= 0 and time_ms <= 120000);

alter table scores
  add constraint scores_lives_range check (lives >= 1 and lives <= 3);
