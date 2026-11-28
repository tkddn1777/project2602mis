-- T015: 초기 수료 기준. 수치 출처: spec.md 수치 출처 기록 — 객관 득점률 80%, 소유자 결정 2026-11-07 (원칙 IV)
INSERT INTO completion_criteria (objective_rate_pct, decided_by, decided_at, source_note)
SELECT 80, '프로젝트 소유자', '2026-11-07', 'spec.md 수치 출처 기록: 수료 기준 객관 항목 득점률 80% (소유자 결정 2026-11-07)'
WHERE NOT EXISTS (SELECT 1 FROM completion_criteria);
