import { describe, expect, it } from 'vitest';
import { parseObjectiveSummary } from './objectiveSummary';

describe('parseObjectiveSummary', () => {
  it('splits inline (1)/(2)/(3) attack chain summary with IP addresses and dashes into lead, label, and structured steps', () => {
    const raw =
      "在 192.168.215.2 目标 Web 系统上通过三级 MD5 缺陷链取得 flag。链路：(1) GET /leveldo4.php?password=ffifdyop —— 后端把 md5(raw) 结果未转义地拼进 SQL (hint 泄露 select * from 'admin' where password=md5($pass,true))，ffifdyop 的 raw MD5 为 27 6f 72 27 36... 即 'or'6...，使 WHERE 条件恒真，响应由 3107B 登录页变为 3165B 并追加跳转脚本 ./levels91.php (Action #33423)；(2) GET /levels91.php?a=QNKCDZO&b=s878926199a —— 页面 HTML 注释暴露源码 if($a != $b && md5($a) == md5($b))，宽松比较使 0e 前缀 magic hash 相等，响应由 778B 变为 836B 并追加跳转脚本 ./levell14.php (Action #33426)；(3) POST /levell14.php body=param1[]=1&param2[]=2 —— 源码为 if($_POST['param1']!==$_POST['param2'] && md5($_POST['param1'])===md5($_POST['param2'])){echo $flag;}，md5(数组) 返回 NULL 使 NULL===NULL 成立，服务端直接输出 flag 原文 flag-{dsakjhd-asdha-asdhas} (Action #33430，响应体 1492B 末尾即为 flag；浏览器同源 fetch 复核 Action #33433/#33434)。";

    const parsed = parseObjectiveSummary(raw);
    expect(parsed.mode).toBe('structured');
    expect(parsed.lead).toBe('在 192.168.215.2 目标 Web 系统上通过三级 MD5 缺陷链取得 flag。');
    expect(parsed.sectionLabel).toBe('链路');
    expect(parsed.steps).toHaveLength(3);

    expect(parsed.steps[0]).toMatchObject({
      index: 1,
      headline: 'GET /leveldo4.php?password=ffifdyop',
      isCodeHeadline: true,
    });
    expect(parsed.steps[0].detail).toContain('Action #33423');
    expect(parsed.steps[0].detail.endsWith('；')).toBe(false);

    expect(parsed.steps[1]).toMatchObject({
      index: 2,
      headline: 'GET /levels91.php?a=QNKCDZO&b=s878926199a',
      isCodeHeadline: true,
    });
    expect(parsed.steps[1].detail).toContain('Action #33426');

    expect(parsed.steps[2]).toMatchObject({
      index: 3,
      headline: 'POST /levell14.php body=param1[]=1&param2[]=2',
      isCodeHeadline: true,
    });
    expect(parsed.steps[2].detail).toContain('flag-{dsakjhd-asdha-asdhas}');
  });

  it('supports circled numbers, Chinese parens, and inline numbered dots without breaking IP or version dots', () => {
    const circled = parseObjectiveSummary(
      '已完成全链路验证。关键步骤：① 入口探测：确认 192.168.1.10 端口 8080 开放；② 权限绕过：利用 PHP/7.3.22 类型混淆绕过校验；③ 获取凭据：读取配置文件。',
    );
    expect(circled.mode).toBe('structured');
    expect(circled.lead).toBe('已完成全链路验证。');
    expect(circled.sectionLabel).toBe('关键步骤');
    expect(circled.steps).toHaveLength(3);
    expect(circled.steps[0].headline).toBe('入口探测');
    expect(circled.steps[1].detail).toContain('PHP/7.3.22');

    const dotted = parseObjectiveSummary(
      '关键步骤：1. 访问 http://192.168.215.2/login 检查 PHP 7.3.22 服务；2. 通过注入获取管理会话。',
    );
    expect(dotted.mode).toBe('structured');
    expect(dotted.sectionLabel).toBe('关键步骤');
    expect(dotted.steps).toHaveLength(2);
    expect(dotted.steps[0].detail).toContain('192.168.215.2/login');
  });

  it('falls back to splitting long semicolon-delimited or multi-sentence paragraphs without explicit numbering', () => {
    const longSemi =
      '已完成全面渗透测试。第一步确认目标首页可达并定位登录接口；第二步构造畸形数组参数绕过服务端签名校验门；第三步直接读取受保护配置并回显目标 flag 原文。';
    const res1 = parseObjectiveSummary(longSemi);
    expect(res1.mode).toBe('structured');
    expect(res1.lead).toBe('已完成全面渗透测试。');
    expect(res1.steps).toHaveLength(3);

    const longSentences =
      '通过组合多个认证绕过缺陷成功接管目标后台管理接口并取得关键凭据。首先在登录入口通过原始哈希拼接获得中间页访问凭证与会话标识，随后借助页面注释泄露的后端源码定位参数类型混淆缺陷，最后通过数组参数提交使服务端严格比较恒真并直接回显敏感配置文件全部内容。整个攻击过程与每次请求响应报文均已完整归档至审计流水，可直接用于安全复现核验与整改验证。';
    const res2 = parseObjectiveSummary(longSentences);
    expect(res2.mode).toBe('structured');
    expect(res2.lead).toBe('通过组合多个认证绕过缺陷成功接管目标后台管理接口并取得关键凭据。');
    expect(res2.steps).toHaveLength(2);
  });

  it('preserves concise single-line summaries and explicit multi-line markdown as markdown mode', () => {
    const shortText = '通过 SSTI 读取 /usr/src/app/flag.txt 并取得 flag。';
    const shortRes = parseObjectiveSummary(shortText);
    expect(shortRes.mode).toBe('markdown');
    expect(shortRes.steps).toEqual([]);
    expect(shortRes.markdown).toBe(shortText);

    const explicitMd = '已完成目标：\n\n1. 第一项\n2. 第二项';
    const mdRes = parseObjectiveSummary(explicitMd);
    expect(mdRes.mode).toBe('markdown');
    expect(mdRes.markdown).toBe(explicitMd);
  });
});
