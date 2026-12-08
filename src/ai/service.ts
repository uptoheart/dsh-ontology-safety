import { callModel, loadSuite } from 'dsh-ontology/engine'
import { buildIndex } from '../safety/graph.js'
import { buildContexts } from '../safety/scoring/context.js'
import { evaluateRules } from '../safety/rules/evaluator.js'
import { analyzeIncident } from '../safety/rca/engine.js'
import { getIncident, getRules, getScoreModel, listIncidents, SAFETY_SUITE_ID } from '../safety/store.js'

/**
 * 安全域 AI 能力：
 *   1. 文档解析：从法规/制度原文抽取结构化条款与管控要求
 *   2. 逻辑推理：在确定性根因链路之上补充因果假设
 *   3. 结果验证：核对根因结论与本体的证据一致性
 *
 * 统一走底座解析出的 DSH 默认模型；未配置模型时抛出可读错误，由前端提示。
 */

export interface AiParseResult {
  regulations: Array<{
    code: string
    name: string
    type?: string
    issuer?: string
    clauses: Array<{ text: string; mandatory?: boolean; controls?: string[] }>
  }>
  assets: Array<{ name: string; category?: string; note?: string }>
  operations: Array<{ name: string; operationType?: string; note?: string }>
  summary?: string
}

export interface AiReasonResult {
  deterministic: {
    incidentId: string
    nodeCount: number
    edgeCount: number
    topCauses: string[]
  }
  hypotheses: Array<{ cause: string; confidence: number; evidence: string[]; verifyBy: string }>
  narrative: string
}

export interface AiVerifyResult {
  verdict: 'consistent' | 'partial' | 'conflict'
  score: number
  issues: Array<{ level: 'info' | 'warn' | 'error'; message: string; target?: string }>
  suggestions: string[]
  summary: string
}

function extractJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim()
  try { return JSON.parse(t) } catch { /* 继续截取 */ }
  const start = t.indexOf('{')
  const end = t.lastIndexOf('}')
  if (start >= 0 && end > start) return JSON.parse(t.slice(start, end + 1))
  throw new Error('模型输出不是合法 JSON，请重试或缩短原文')
}

const PARSE_SYSTEM = `你是化工安全法规与现场资料解析专家。
把用户提供的原文解析为结构化 JSON，只输出 JSON，不要解释。
JSON 契约：
{
  "regulations": [{
    "code": "法规编号，如 GB 18218-2018",
    "name": "法规名称",
    "type": "法律/行政法规/部门规章/标准",
    "issuer": "发布机构",
    "clauses": [{ "text": "条款原文要点（≤120字）", "mandatory": true, "controls": ["对应的管控措施"] }]
  }],
  "assets": [{ "name": "设备/区域/物料名称", "category": "类别", "note": "备注" }],
  "operations": [{ "name": "作业名称", "operationType": "动火/受限空间/高处/检维修等", "note": "备注" }],
  "summary": "≤100字解析摘要"
}
要求：条款不得编造编号；原文没有的字段可省略；controls 用动词短语。`

const REASON_SYSTEM = `你是化工过程安全管理（PSM）根因分析专家。
输入包含：事件信息、本体实体与关系的确定性根因链路、规则命中。
请在确定性结论之上补充"可验证的"因果假设，只输出 JSON：
{
  "hypotheses": [{ "cause": "根因假设（≤60字）", "confidence": 0.0-1.0, "evidence": ["引用链路中的节点/规则/实体 id 或名称"], "verifyBy": "如何现场验证（≤60字）" }],
  "narrative": "≤300字的因果链说明，必须区分已证实与待验证"
}
要求：不得与确定性链路矛盾；evidence 必须来自输入；最多 6 条假设。`

const VERIFY_SYSTEM = `你是安全评审员，负责验证根因分析结论的证据一致性。
输入包含：确定性链路节点/边、规则命中、AI 补充假设、本体实体清单。
只输出 JSON：
{
  "verdict": "consistent | partial | conflict",
  "score": 0-100,
  "issues": [{ "level": "info|warn|error", "message": "问题描述", "target": "涉及节点/假设" }],
  "suggestions": ["补证或整改建议"],
  "summary": "≤150字验证结论"
}
判定标准：证据能支撑结论=consistent；部分缺证=partial；与链路冲突=conflict。`

export async function parseDocument(text: string): Promise<AiParseResult> {
  const src = String(text || '').trim()
  if (!src) throw new Error('请先粘贴要解析的法规或现场资料原文')
  const raw = await callModel(PARSE_SYSTEM, [
    { role: 'user', content: `请解析以下原文：\n${src.slice(0, 12000)}` },
  ])
  const data = extractJson(raw) as Partial<AiParseResult>
  return {
    regulations: Array.isArray(data.regulations) ? data.regulations : [],
    assets: Array.isArray(data.assets) ? data.assets : [],
    operations: Array.isArray(data.operations) ? data.operations : [],
    summary: typeof data.summary === 'string' ? data.summary : '',
  }
}

export async function reasonIncident(incidentId: string, extra?: string): Promise<AiReasonResult> {
  const incident = await getIncident(incidentId)
  if (!incident) throw new Error(`事件 ${incidentId} 不存在`)
  const suite = await loadSuite(SAFETY_SUITE_ID)
  if (!suite) throw new Error(`安全套件 ${SAFETY_SUITE_ID} 不存在，请先导入样例数据`)

  const model = await getScoreModel()
  const deterministic = analyzeIncident(suite, incident, model)
  const rules = await getRules('default')
  const index = buildIndex(suite)
  const hits = evaluateRules(rules, buildContexts(index, Date.now()), Date.now())

  const nodes = (deterministic.graph?.nodes ?? []).map(n => ({
    id: n.id, type: n.type, label: n.label, unverified: n.unverified,
  }))
  const edges = (deterministic.graph?.edges ?? []).map(e => ({
    source: e.source, target: e.target, confidence: e.confidence, label: e.label,
  }))
  const ruleHits = hits.slice(0, 40).map(h => ({
    ruleId: String((h as { ruleId?: string }).ruleId ?? ''),
    severity: String((h as { severity?: string }).severity ?? ''),
    message: String((h as { message?: string }).message ?? ''),
  }))
  const entityBrief = index.ofKind('SAFETY_EQUIPMENT').slice(0, 40).map(e => ({
    id: e.id, name: e.name, status: e.properties.status,
  }))

  const payload = {
    incident: {
      id: incident.id, title: incident.title, facts: incident.facts,
      consequences: incident.consequences, occurredAt: incident.occurredAt, category: incident.category,
    },
    chain: { nodes, edges },
    ruleHits,
    entities: entityBrief,
    extra: String(extra || '').slice(0, 2000),
  }

  const raw = await callModel(REASON_SYSTEM, [
    { role: 'user', content: `根因分析输入：\n${JSON.stringify(payload, null, 2).slice(0, 16000)}` },
  ])
  const data = extractJson(raw) as { hypotheses?: unknown; narrative?: unknown }
  const hypotheses = Array.isArray(data.hypotheses)
    ? data.hypotheses
      .filter((h): h is Record<string, unknown> => !!h && typeof h === 'object')
      .slice(0, 6)
      .map(h => ({
        cause: String(h.cause ?? ''),
        confidence: Math.max(0, Math.min(1, Number(h.confidence) || 0)),
        evidence: Array.isArray(h.evidence) ? h.evidence.map(String) : [],
        verifyBy: String(h.verifyBy ?? ''),
      }))
    : []

  const topCauses = (deterministic.roots ?? []).slice(0, 5).map(r => r.causeLabel)

  return {
    deterministic: {
      incidentId: incidentId,
      nodeCount: nodes.length,
      edgeCount: edges.length,
      topCauses,
    },
    hypotheses,
    narrative: typeof data.narrative === 'string' ? data.narrative : '',
  }
}

export async function verifyResult(incidentId: string, hypotheses?: unknown[]): Promise<AiVerifyResult> {
  const incident = await getIncident(incidentId)
  if (!incident) throw new Error(`事件 ${incidentId} 不存在`)
  const suite = await loadSuite(SAFETY_SUITE_ID)
  if (!suite) throw new Error(`安全套件 ${SAFETY_SUITE_ID} 不存在，请先导入样例数据`)

  const model = await getScoreModel()
  const deterministic = analyzeIncident(suite, incident, model)
  const index = buildIndex(suite)
  const rules = await getRules('default')
  const hits = evaluateRules(rules, buildContexts(index, Date.now()), Date.now())

  const payload = {
    incident: { id: incident.id, title: incident.title, facts: incident.facts, consequences: incident.consequences },
    chainNodes: (deterministic.graph?.nodes ?? []).map(n => ({ id: n.id, type: n.type, label: n.label, unverified: n.unverified })),
    chainEdges: (deterministic.graph?.edges ?? []).map(e => ({ source: e.source, target: e.target, confidence: e.confidence })),
    roots: (deterministic.roots ?? []).map(r => ({ id: r.causeId, label: r.causeLabel, score: r.rankScore })),
    ruleHits: hits.slice(0, 40).map(h => ({
      ruleId: String((h as { ruleId?: string }).ruleId ?? ''),
      severity: String((h as { severity?: string }).severity ?? ''),
      message: String((h as { message?: string }).message ?? ''),
    })),
    hypotheses: Array.isArray(hypotheses) ? hypotheses.slice(0, 8) : [],
    entities: index.ofKind('SAFETY_EQUIPMENT').slice(0, 60).map(e => ({ id: e.id, name: e.name, status: e.properties.status })),
  }

  const raw = await callModel(VERIFY_SYSTEM, [
    { role: 'user', content: `待验证输入：\n${JSON.stringify(payload, null, 2).slice(0, 16000)}` },
  ])
  const data = extractJson(raw) as Partial<AiVerifyResult>
  const verdict = data.verdict === 'consistent' || data.verdict === 'conflict' || data.verdict === 'partial'
    ? data.verdict : 'partial'
  const rawIssues = (data.issues ?? []) as unknown as Array<Record<string, unknown>>
  return {
    verdict,
    score: Math.max(0, Math.min(100, Number(data.score) || 0)),
    issues: rawIssues
      .filter(i => !!i && typeof i === 'object')
      .map(i => ({
        level: i.level === 'error' || i.level === 'warn' ? i.level : 'info',
        message: String(i.message ?? ''),
        target: i.target === undefined ? undefined : String(i.target),
      })),
    suggestions: Array.isArray(data.suggestions) ? data.suggestions.map(String) : [],
    summary: typeof data.summary === 'string' ? data.summary : '',
  }
}

/** 供 UI 下拉：事件清单（避免前端各自请求） */
export async function listIncidentBrief(): Promise<Array<{ id: string; title: string; occurredAt?: string }>> {
  const list = await listIncidents(SAFETY_SUITE_ID)
  return list.map(i => ({ id: i.id, title: i.title, occurredAt: i.occurredAt }))
}
