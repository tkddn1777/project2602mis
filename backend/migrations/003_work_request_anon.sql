-- F4: 미식별 SSO 실패자도 접근 권한 확인 요청을 보낼 수 있어야 한다 (FR-004)
ALTER TABLE work_request MODIFY requested_by BIGINT NULL;
ALTER TABLE work_request ADD COLUMN requester_auth_id BIGINT NULL;
ALTER TABLE work_request ADD CONSTRAINT fk_wr_auth FOREIGN KEY (requester_auth_id) REFERENCES auth_attempt (auth_id);
ALTER TABLE work_request ADD CONSTRAINT chk_wr_requester CHECK (requested_by IS NOT NULL OR requester_auth_id IS NOT NULL);
