-- 2026-11-18 명확화 반영: 보안 담당자 역할, 전문가 직무, 공휴일, 역할 변경 이력 (data-model.md)
ALTER TABLE user_role DROP CONSTRAINT chk_user_role;
ALTER TABLE user_role ADD CONSTRAINT chk_user_role CHECK (role IN ('trainee','expert','hr','it','security','admin'));
ALTER TABLE work_request DROP CONSTRAINT chk_wr_role;
ALTER TABLE work_request ADD CONSTRAINT chk_wr_role CHECK (target_role IN ('trainee','expert','hr','it','security','admin'));

CREATE TABLE IF NOT EXISTS user_role_audit (
  audit_id    BIGINT       NOT NULL AUTO_INCREMENT,
  user_id     BIGINT       NOT NULL,
  role        VARCHAR(20)  NOT NULL,
  action      VARCHAR(10)  NOT NULL,
  job_family  VARCHAR(20)  NULL,
  changed_by  BIGINT       NOT NULL,
  changed_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pk_user_role_audit PRIMARY KEY (audit_id),
  CONSTRAINT fk_ura_user FOREIGN KEY (user_id) REFERENCES app_user (user_id),
  CONSTRAINT fk_ura_by FOREIGN KEY (changed_by) REFERENCES app_user (user_id),
  CONSTRAINT chk_ura_action CHECK (action IN ('grant','revoke'))
);

CREATE TABLE IF NOT EXISTS expert_job (
  user_id    BIGINT      NOT NULL,
  job_family VARCHAR(20) NOT NULL,
  CONSTRAINT pk_expert_job PRIMARY KEY (user_id, job_family),
  CONSTRAINT fk_ej_user FOREIGN KEY (user_id) REFERENCES app_user (user_id),
  CONSTRAINT chk_ej_job CHECK (job_family IN ('payroll','accounting','sales'))
);

CREATE TABLE IF NOT EXISTS holiday (
  holiday_date  DATE         NOT NULL,
  name          VARCHAR(100) NOT NULL,
  registered_by BIGINT       NOT NULL,
  registered_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pk_holiday PRIMARY KEY (holiday_date),
  CONSTRAINT fk_holiday_by FOREIGN KEY (registered_by) REFERENCES app_user (user_id)
);
