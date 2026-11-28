#!/usr/bin/env python3
# 서비스 동작 점검 (./check_project.sh verify 에서 호출). 시험용 인증으로 역할별 로그인 → RBAC 거부·허용 → 실습 1건 완주·채점 → 전문가·관리자·IT 흐름을 확인한다.
# 주의: 시드 계정으로 실습 1건과 역할 부여·회수 이력(순변경 없음)을 남긴다. 시험용 인증(TEST_AUTH_ENABLED=true)에서만 동작한다.
# 사용: python3 deploy/smoke_check.py [API 기준 URL, 기본 http://localhost:9514/api/v1]
import json, sys, urllib.request, http.cookiejar
B = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:9514/api/v1'
def client():
    cj = http.cookiejar.CookieJar(); op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    def call(method, path, body=None):
        req = urllib.request.Request(B + path, method=method, data=json.dumps(body).encode() if body is not None else None, headers={'Content-Type': 'application/json'})
        try:
            r = op.open(req); t = r.read(); return r.status, (json.loads(t) if t else None)
        except urllib.error.HTTPError as e:
            t = e.read(); return e.code, (json.loads(t) if t else None)
    return call
ok = True
def check(label, cond, extra=''):
    global ok
    print(('PASS ' if cond else 'FAIL ') + label, extra); ok &= bool(cond)

# 비로그인: 대시보드 기능 소개는 공개, 보호 API 는 401
c = client()
s, f = c('GET', '/dashboard/features'); check('dashboard/features public', s == 200 and len(f['features']) >= 6, f"features={len(f['features'])}")
s, _ = c('GET', '/me'); check('/me anon 401', s == 401)
s, _ = c('GET', '/runs'); check('/runs anon 401', s == 401)

# 신입사원 (payroll, user 16)
t = client(); s, me = t('POST', '/auth/test-login', {'userId': 16}); check('trainee login', s == 200 and me['activeRole'] == 'trainee')
s, _ = t('GET', '/admin/gradings'); check('trainee -> admin api 403', s == 403)
s, _ = t('GET', '/users'); check('trainee -> users 403', s == 403)
s, r = t('GET', '/runs'); check('trainee runs', s == 200, f"scenarios={len(r['scenarios'])} history={len(r['history'])}")
sc = r['scenarios'][0]
s, st = t('POST', '/runs', {'scenarioId': sc['scenario_id'], 'startFresh': True}); check('start run', s == 201, str(st))
rid = st['runId']
s, d = t('GET', f'/runs/{rid}'); check('get run', s == 200)
steps = {x['step_id']: x for m in d['version']['missions'] for x in m['steps']}
n = 0
while d['progress']['currentStepId'] and n < 20:
    n += 1; sid = d['progress']['currentStepId']; stp = steps[sid]
    body = {'stepId': sid, 'values': {}, 'llmMode': 'match'}
    if stp['step_type'] == 'branch': body['choiceId'] = stp['choices'][0]['choice_id']
    elif stp['step_type'] == 'narrative': body['values'] = {'answer': '규정에 따라 근태 마감 후 급여를 계산하고 검토자 승인을 받습니다.'}
    else:
        scr = next(cs for cs in d['version']['clone_screens'] if cs['screen_key'] == stp['clone_screen_key'])
        # 첫 시도는 빈 값 → G4 기대
        s0, e0 = t('POST', f'/runs/{rid}/attempts', body)
        req_fields = [f for f in scr['fields'] if f['field_type'] != 'readonly' and json.loads(f['rule'] or '{}').get('required')]
        if req_fields: check(f'G4 on empty form step {sid}', s0 == 409 and e0.get('gate', {}).get('gate_code') == 'G4')
        vals = {}
        for fd in scr['fields']:
            if fd['field_type'] == 'readonly': continue
            rule = json.loads(fd['rule'] or '{}')
            if rule.get('options'): vals[fd['field_key']] = rule['options'][0]
            elif fd['field_type'] == 'date' or rule.get('date'): vals[fd['field_key']] = '2026-11-20'
            elif fd['field_type'] == 'number' or rule.get('numeric'): vals[fd['field_key']] = str(rule.get('min', 1) if rule.get('min') is not None else 1)
            else: vals[fd['field_key']] = 'A1'
        body['values'] = vals
    s, a = t('POST', f'/runs/{rid}/attempts', body)
    if s != 201: print('  attempt fail', s, json.dumps(a, ensure_ascii=False)[:400]); break
    s, d = t('GET', f'/runs/{rid}')
check('reached terminal', d['progress']['complete'], f'steps={n}')
s, e = t('POST', f'/runs/{rid}/end', {'llmMode': 'match'}); check('end run + grading', s == 200 and e['gradingIds'], str(e))
if s == 200:
    s, g = t('GET', f"/mission-gradings/{e['gradingIds'][0]}"); check('grading view own', s == 200 and g['viewer'] == 'owner', g.get('display_status') if g else '')
s, gl = t('GET', '/mission-gradings'); check('trainee grading list', s == 200 and len(gl) > 0, f'n={len(gl)}')
s, w = t('GET', '/worklist'); check('trainee worklist', s == 200)

# 다른 신입사원은 남의 결과 403
o = client(); o('POST', '/auth/test-login', {'userId': 17})
s, _ = o('GET', f"/mission-gradings/{e['gradingIds'][0]}"); check('other trainee grading 403', s == 403)

# 전문가 (payroll 10)
x = client(); x('POST', '/auth/test-login', {'userId': 10})
s, q = x('GET', '/expert-queue'); check('expert queue', s == 200, f'n={len(q)}')
if q:
    s, dd = x('GET', f"/expert-queue/{q[0]['item_kind']}/{q[0]['item_id']}"); check('expert detail', s == 200)
s, _ = x('GET', '/users'); check('expert -> users 403', s == 403)

# 관리자
ad = client(); ad('POST', '/auth/test-login', {'userId': 1})
s, ag = ad('GET', '/admin/gradings'); check('admin gradings', s == 200, f'n={len(ag)}')
s, us = ad('GET', '/users'); check('admin users read', s == 200)
s, _ = ad('PUT', '/users/16/roles/hr', {}); check('admin cannot grant role 403', s == 403)
s, sm = ad('GET', '/dashboard/summary'); check('admin dashboard summary', s == 200)

# IT 담당자: 역할 부여/회수
it = client(); it('POST', '/auth/test-login', {'userId': 3})
s, _ = it('PUT', '/users/3/roles/admin', {}); check('IT self-grant rejected', s in (400, 403), str(s))
s, gr = it('PUT', '/users/16/roles/hr', {}); check('IT grant hr to 16', s in (200, 201, 204), str(s))
s, rv = it('DELETE', '/users/16/roles/hr'); check('IT revoke hr from 16', s in (200, 204), str(s))
s, _ = it('PUT', '/users/16/roles/expert', {}); check('expert grant w/o job 400', s == 400, str(s))

# 다중 역할 전환 (9: hr+admin)
m = client(); m('POST', '/auth/test-login', {'userId': 9, 'role': 'hr'})
s, _ = m('GET', '/admin/gradings'); check('hr-active cannot admin', s == 403)
s, me = m('POST', '/auth/switch-role', {'role': 'admin'}); check('switch to admin', s == 200 and me['activeRole'] == 'admin')
s, _ = m('GET', '/admin/gradings'); check('admin-active can admin', s == 200)
print('ALL OK' if ok else 'SOME FAILED')
sys.exit(0 if ok else 1)
