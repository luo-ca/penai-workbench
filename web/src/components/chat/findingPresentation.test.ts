import { describe, expect, it } from 'vitest';
import type { ResultItem } from '../../api/results';
import type { WorkTimelineFinding } from '../../api/chat';
import {
  collectFinishedVulnerabilities,
  extractCaseItemSummary,
  extractFindingPresentation,
} from './findingPresentation';

function makeFinding(overrides: Partial<WorkTimelineFinding> = {}): WorkTimelineFinding {
  return {
    id: 1,
    task_id: 10,
    agent_id: 20,
    type: 'VULNERABILITY',
    content: '',
    severity: 'HIGH',
    status: 'PROJECTED',
    is_dead_end: false,
    metadata: null,
    created_at: '2026-12-09T09:00:00Z',
    ...overrides,
  };
}

describe('extractFindingPresentation', () => {
  it('strips technical details section and extracts structured summary for contract vulnerabilities', () => {
    const content = [
      '## 漏洞来源',
      '在授权测试流程对 http://192.168.215.2/levell14.php 的实际验证中，确认目标未能维持既定安全边界。',
      '',
      '## 漏洞产生点',
      'http://192.168.215.2/levell14.php 未能维持安全约束：禁止未授权校验绕过。',
      '',
      '## 漏洞发现过程',
      'Action #33293 的原始请求与执行回执已归档。',
      '',
      '## 漏洞详细描述',
      '在 http://192.168.215.2/levell14.php 触发 AUTH_BYPASS 漏洞后，已观测到的直接安全影响为：以数组形式提交 param1/param2 使 md5() 均返回 NULL 且严格比较 NULL===NULL 成立，校验门被绕过并直接输出 $flag。',
      '',
      '## 技术细节',
      '- exploit_contract:',
      '  - core: param1[]=1&param2[]=2',
      '  - sink:',
      '    - component: PHP 登录校验条件',
      '  - success_oracle:',
      '    - evidence_action_id: 33293',
      '  - transport:',
      '    - method: POST',
    ].join('\n');

    const finding = makeFinding({
      security_case_id: 88,
      verification_state: 'IMPACT_PROVEN',
      content,
      metadata: {
        title: 'levell14.php 数组参数 MD5 严格比较认证绕过',
        vuln_type: 'AUTH_BYPASS',
        entrypoint: 'http://192.168.215.2/levell14.php',
        parameter: 'param1,param2',
        case_id: 88,
        exploit_contract: {
          core: 'param1[]=1&param2[]=2',
          method: 'POST',
        },
      },
    });

    const result = extractFindingPresentation(finding);
    expect(result.title).toBe('levell14.php 数组参数 MD5 严格比较认证绕过');
    expect(result.summary).toContain('以数组形式提交 param1/param2');
    expect(result.summary).not.toContain('exploit_contract');
    expect(result.summary).not.toContain('技术细节');
    expect(result.bodyWithoutTech).toContain('## 漏洞详细描述');
    expect(result.bodyWithoutTech).not.toContain('## 技术细节');
    expect(result.bodyWithoutTech).not.toContain('exploit_contract');
    expect(result.technicalDetailsMd).toContain('exploit_contract:');
    expect(result.technicalDetailsMd).toContain('param1[]=1&param2[]=2');
    expect(result.entrypoint).toBe('http://192.168.215.2/levell14.php');
    expect(result.parameter).toBe('param1,param2');
    expect(result.vulnType).toBe('AUTH_BYPASS');
    expect(result.caseId).toBe(88);
    expect(result.proofStateLabel).toBe('影响已证明');
    expect(result.hasTechnicalDetails).toBe(true);
  });

  it('falls back cleanly without metadata.title and never uses 漏洞来源 as title', () => {
    const content = [
      '## 漏洞来源',
      '来自授权测试验证。',
      '',
      '## 漏洞产生点',
      'http://target.test/login 存在弱口令校验缺陷。',
      '',
      '## 漏洞详细描述',
      '攻击者可通过默认凭据直接进入后台。',
      '',
      '## 技术细节',
      '- method: POST',
    ].join('\n');

    const finding = makeFinding({
      content,
      metadata: {
        class_id: 'AUTH_BYPASS',
        location: 'http://target.test/login',
      },
    });

    const result = extractFindingPresentation(finding);
    expect(result.title).toBe('AUTH_BYPASS · http://target.test/login');
    expect(result.title).not.toContain('漏洞来源');
    expect(result.summary).toBe('攻击者可通过默认凭据直接进入后台。');
    expect(result.technicalDetailsMd).toBe('- method: POST');
  });

  it('strips markdown for short findings and avoids repeating identical title and summary', () => {
    const singleLine = makeFinding({
      type: 'SSTI',
      content: '### 位置\n参数 `name` 渲染 **49**\n- 证据项',
      metadata: { parameter: 'name' },
    });
    const res1 = extractFindingPresentation(singleLine);
    expect(res1.title).toBe('位置');
    expect(res1.title).not.toContain('###');
    expect(res1.summary).toContain('参数 name 渲染 49 证据项');
    expect(res1.vulnType).toBe('SSTI');

    const plainSingle = makeFinding({
      type: 'SSTI',
      content: '根路径 `name` 参数存在 **SSTI**',
    });
    const res2 = extractFindingPresentation(plainSingle);
    expect(res2.title).toBe('根路径 name 参数存在 SSTI');
    expect(res2.summary).toBe('');

    const multiLineIntel = makeFinding({
      type: 'OBSERVATION',
      content: [
        '主目标 http://192.168.215.2/ 可达，跳转到 GET /leveldo4.php 登录表单。',
        'hint: select * from admin where password=md5($pass,true)',
        '该语句使用 raw 16 字节输出模式，可用于构造 magic hash 绕过。',
      ].join('\n'),
    });
    const res3 = extractFindingPresentation(multiLineIntel);
    expect(res3.title).toBe('主目标 http://192.168.215.2/ 可达，跳转到 GET /leveldo4.php 登录表单。');
    expect(res3.summary).toContain('hint: select * from admin');
    expect(res3.summary).not.toContain('主目标 http://192.168.215.2/ 可达');
  });
});

function makeCaseItem(overrides: Partial<ResultItem> = {}): ResultItem {
  return {
    ref: { kind: 'case', id: '101', project_id: 1, work_id: 10 },
    title: '默认漏洞标题',
    verification: 'VERIFIED',
    occurred_at: '2026-12-10T06:00:00Z',
    sources: [{ task_id: 1, task_name: 't', work_id: 10, work_name: 'w', revision: 1 }],
    ...overrides,
  };
}

describe('extractCaseItemSummary & collectFinishedVulnerabilities', () => {
  it('never leaks raw contract headers or exploit_contract from case summary', () => {
    const rawWall = '## 漏洞来源\n超级冗长的原始技术细节字段 exploit_contract '.repeat(10);
    const item = makeCaseItem({ summary: rawWall });
    expect(extractCaseItemSummary(item)).toBe('');

    const itemWithDetail = makeCaseItem({
      summary:
        '## 漏洞来源\n授权验证。\n\n## 漏洞详细描述\n在 /login 触发 AUTH_BYPASS 漏洞后，已观测到的直接安全影响为：绕过登录校验并回显敏感会话。\n\n## 技术细节\n- exploit_contract:\n  - core: a=1',
    });
    expect(extractCaseItemSummary(itemWithDetail)).toBe('绕过登录校验并回显敏感会话。');
  });

  it('merges case items with matched findings, sorts by severity, and falls back to timeline findings when no case items exist', () => {
    const lowCase = makeCaseItem({
      ref: { kind: 'case', id: '11', project_id: 1, work_id: 10 },
      title: '低危配置提示',
      severity: 'LOW',
      verification: 'VERIFIED',
    });
    const highCase = makeCaseItem({
      ref: { kind: 'case', id: '12', project_id: 1, work_id: 10 },
      title: '高危认证绕过',
      severity: 'HIGH',
      verification: 'VERIFIED',
      proof_state: 'IMPACT_PROVEN',
    });
    const refutedCase = makeCaseItem({
      ref: { kind: 'case', id: '13', project_id: 1, work_id: 10 },
      title: '已证伪问题',
      severity: 'CRITICAL',
      verification: 'REFUTED',
    });

    const highFinding = makeFinding({
      id: 201,
      security_case_id: 12,
      type: 'VULNERABILITY',
      severity: 'HIGH',
      content: '## 漏洞详细描述\n已观测到的直接安全影响为：可无凭据读取 flag。',
      metadata: {
        vuln_type: 'AUTH_BYPASS',
        entrypoint: 'http://target.test/levell14.php',
        parameter: 'param1,param2',
      },
    });

    const cards = collectFinishedVulnerabilities(
      [lowCase, refutedCase, highCase],
      [highFinding],
      10,
    );
    expect(cards).toHaveLength(2);
    expect(cards[0]).toMatchObject({
      title: '高危认证绕过',
      severity: 'HIGH',
      vulnType: 'AUTH_BYPASS',
      proofStateLabel: '影响已证明',
      entrypoint: 'http://target.test/levell14.php',
      parameter: 'param1,param2',
      summary: '可无凭据读取 flag。',
    });
    expect(cards[1].title).toBe('低危配置提示');

    // 回退分支：暂无 case 成果时，从 timeline.findings 去重提取并过滤死路与普通观察
    const fallbackFindingA = makeFinding({
      id: 301,
      security_case_id: 55,
      type: 'EXPLOIT_RESULT',
      severity: 'MEDIUM',
      metadata: { title: '候选利用记录', case_id: 55 },
    });
    const fallbackFindingB = makeFinding({
      id: 302,
      security_case_id: 55,
      type: 'VULNERABILITY',
      severity: 'CRITICAL',
      metadata: { title: '正式投影漏洞', vuln_type: 'SQLI', case_id: 55 },
    });
    const deadEndFinding = makeFinding({
      id: 303,
      type: 'VULNERABILITY',
      severity: 'HIGH',
      is_dead_end: true,
      metadata: { title: '死路漏洞' },
    });
    const obsFinding = makeFinding({
      id: 304,
      type: 'OBSERVATION',
      severity: 'INFO',
      content: '普通观察日志',
    });

    const fallbackCards = collectFinishedVulnerabilities(
      [],
      [fallbackFindingA, fallbackFindingB, deadEndFinding, obsFinding],
      99,
    );
    expect(fallbackCards).toHaveLength(1);
    expect(fallbackCards[0]).toMatchObject({
      title: '正式投影漏洞',
      severity: 'CRITICAL',
      vulnType: 'SQLI',
      selectionKey: 'finding:99:302',
    });
  });
});
