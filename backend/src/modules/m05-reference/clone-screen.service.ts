// M05 클론 화면 정의 (T063, R9, FR-026). 정의는 판(version_id)에 귀속하고 새 판을 만들 때 함께 복사한다.
// 쓰기 소유: clone_screen, clone_field — 다른 모듈은 이 함수로만 정의를 만든다
import type { Db } from '../../platform/db.js'
export async function copyCloneScreens(c: Db, fromVersion: number | null, toVersion: number) {
  if (!fromVersion) return
  await c.exec('INSERT INTO clone_screen (version_id, screen_key, program_name, title) SELECT ?, screen_key, program_name, title FROM clone_screen WHERE version_id=?', [toVersion, fromVersion])
  await c.exec(`INSERT INTO clone_field (version_id, screen_key, field_key, sort_no, label, field_type, rule, error_code, dataset_field_name)
    SELECT ?, screen_key, field_key, sort_no, label, field_type, rule, error_code, dataset_field_name FROM clone_field WHERE version_id=?`, [toVersion, fromVersion])
}
