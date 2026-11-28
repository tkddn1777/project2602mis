-- 서버 측 세션 저장소. 재기동해도 세션이 유지되고 무동작 만료(FR-007)는 last_seen 으로 판단한다.
-- 세션에는 활성 역할 하나만 둔다 (FR-002). 개인 작업 내용은 담지 않는다.
CREATE TABLE IF NOT EXISTS app_session (
  sid          CHAR(48)     NOT NULL,
  user_id      BIGINT       NOT NULL,
  active_role  VARCHAR(20)  NOT NULL,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen    BIGINT       NOT NULL,
  CONSTRAINT pk_app_session PRIMARY KEY (sid),
  CONSTRAINT fk_session_user FOREIGN KEY (user_id) REFERENCES app_user (user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_session_user ON app_session (user_id);

-- 시나리오 판 저장 이력: 같은 직무 다른 전문가의 수정도 이력으로 남긴다 (T059, T064)
CREATE TABLE IF NOT EXISTS scenario_edit_log (
  log_id      BIGINT      NOT NULL AUTO_INCREMENT,
  version_id  BIGINT      NOT NULL,
  action      VARCHAR(10) NOT NULL,
  revision    INTEGER     NOT NULL,
  edited_by   BIGINT      NOT NULL,
  edited_at   TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pk_scenario_edit_log PRIMARY KEY (log_id),
  CONSTRAINT fk_sel_version FOREIGN KEY (version_id) REFERENCES scenario_version (version_id),
  CONSTRAINT fk_sel_user FOREIGN KEY (edited_by) REFERENCES app_user (user_id),
  CONSTRAINT chk_sel_action CHECK (action IN ('create','save','publish'))
);
