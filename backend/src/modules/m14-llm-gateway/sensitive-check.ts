// 자유 입력(추가 질문, 서술 답안)의 민감 패턴 점검 (FR-055, 원칙 III, T076).
// 검출되면 입력을 어디에도 저장·전송하지 않고 종류만 돌려준다.
import { detectKinds } from '../../platform/sensitive-patterns.js'
import { HttpError } from '../../platform/errors.js'

export function assertNoSensitive(...texts: (string | null | undefined)[]) {
  const kinds = new Set<string>()
  for (const t of texts) for (const p of detectKinds(t)) kinds.add(p.label)
  if (kinds.size) {
    throw new HttpError(422, 'sensitive_input',
      `입력에 ${[...kinds].join('·')} 형식이 있어 전송·저장하지 않았습니다. 해당 내용을 지우고 다시 입력해 주세요.`, undefined, { kinds: [...kinds] })
  }
}
