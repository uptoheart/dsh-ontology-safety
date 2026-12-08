/* ═════════════ AI 助手：文档解析 / 逻辑推理 / 结果验证 ═════════════ */

const AI_SAMPLE = `GB 18218-2018 危险化学品重大危险源辨识（节选）
4.1 危险化学品储罐区临界量：液氨 10 t，液化石油气 50 t，汽油 200 t。
4.2 单元内存在多种危险化学品时，按 q1/Q1 + q2/Q2 + … ≥ 1 判定为重大危险源。
5.1 构成重大危险源的罐区应设置独立的安全仪表系统（SIS），并每三年进行一次安全评估。
5.2 可燃气体检测报警器应每季度校验一次，报警信号应接入 24 小时有人值守的控制室。
《化工过程安全管理导则》AQ/T 3034-2022
6.3 动火作业前应完成气体分析，分析结果超过 30 分钟未作业的应重新分析。
7.1 变更管理应覆盖工艺、设备、仪表与操作程序变更，变更前完成风险评估。`

let aiInited = false
let aiIncidents = []

function aiSetState(id, text) {
  const el = $('#' + id)
  if (el) el.textContent = text || ''
}

function aiRenderParse(data) {
  const out = $('#aiParseOut')
  const regs = data.regulations || []
  const regHtml = regs.map(r => `
    <div class="ai-block">
      <h4>${esc(r.code || '未编号')} ${esc(r.name || '')}</h4>
      <div class="dim">${esc(r.type || '')} ${r.issuer ? ' · ' + esc(r.issuer) : ''}</div>
      ${(r.clauses || []).map(c => `
        <div class="ai-line"><span class="ai-tag ${c.mandatory === false ? '' : 'warn'}">${c.mandatory === false ? '建议' : '强制'}</span>
        <span>${esc(c.text)}${(c.controls || []).length ? `<span class="dim">（管控：${c.controls.map(esc).join('、')}）</span>` : ''}</span></div>`).join('')}
    </div>`).join('')

  const assets = (data.assets || []).map(a => `<span class="ai-tag">${esc(a.name)}${a.category ? ' · ' + esc(a.category) : ''}</span>`).join(' ')
  const ops = (data.operations || []).map(o => `<span class="ai-tag">${esc(o.name)}${o.operationType ? ' · ' + esc(o.operationType) : ''}</span>`).join(' ')

  out.innerHTML = `
    ${data.summary ? `<p class="dim" style="margin:0 0 8px">${esc(data.summary)}</p>` : ''}
    ${regHtml || '<div class="dim">未解析出法规条款</div>'}
    <div class="ai-split"></div>
    <div class="ai-block"><h4>设备 / 区域（${(data.assets || []).length}）</h4><div>${assets || '<span class="dim">无</span>'}</div></div>
    <div class="ai-block"><h4>作业（${(data.operations || []).length}）</h4><div>${ops || '<span class="dim">无</span>'}</div></div>`
}

function aiRenderReason(data) {
  state.hypotheses = data.hypotheses || []
  const det = data.deterministic || {}
  const items = state.hypotheses.map((h, i) => `
    <div class="ai-block">
      <div class="ai-line"><span class="ai-tag bad">#${i + 1}</span><b>${esc(h.cause)}</b>
        <span class="ai-conf">${Math.round((h.confidence || 0) * 100)}%</span></div>
      ${h.evidence.length ? `<div class="dim">证据：${h.evidence.map(esc).join('；')}</div>` : ''}
      ${h.verifyBy ? `<div class="dim">验证：${esc(h.verifyBy)}</div>` : ''}
    </div>`).join('')

  $('#aiReasonOut').innerHTML = `
    <div class="ai-block">
      <h4>确定性链路</h4>
      <div class="dim">节点 ${det.nodeCount || 0} · 连线 ${det.edgeCount || 0}
      ${(det.topCauses || []).length ? ' · 主要根因：' + det.topCauses.map(esc).join('、') : ''}</div>
    </div>
    ${items || '<div class="dim">模型未给出补充假设</div>'}
    ${data.narrative ? `<div class="ai-split"></div><div class="ai-block"><h4>因果链说明</h4><p>${esc(data.narrative)}</p></div>` : ''}`
}

function aiRenderVerify(data) {
  const verdictText = { consistent: '一致', partial: '部分缺证', conflict: '存在冲突' }[data.verdict] || data.verdict
  const cls = { consistent: 'good', partial: 'warn', conflict: 'bad' }[data.verdict] || 'warn'
  const issues = (data.issues || []).map(i => `
    <div class="ai-line"><span class="ai-tag ${i.level === 'error' ? 'bad' : i.level === 'warn' ? 'warn' : ''}">${i.level}</span>
    <span>${esc(i.message)}${i.target ? `<span class="dim">（${esc(i.target)}）</span>` : ''}</span></div>`).join('')
  const sugg = (data.suggestions || []).map(s => `<div class="ai-line">· ${esc(s)}</div>`).join('')

  $('#aiVerifyOut').innerHTML = `
    <div class="ai-verdict ${cls}">${verdictText} · 评分 ${data.score ?? 0}</div>
    ${data.summary ? `<p class="dim" style="margin:0 0 8px">${esc(data.summary)}</p>` : ''}
    <div class="ai-block"><h4>问题清单（${(data.issues || []).length}）</h4>${issues || '<div class="dim">未发现问题</div>'}</div>
    <div class="ai-block"><h4>补证建议</h4>${sugg || '<div class="dim">无</div>'}</div>`
}

async function loadAiIncidents() {
  try {
    aiIncidents = await api('/api/safety/incidents') || []
    const sel = $('#aiIncident')
    if (sel) {
      sel.innerHTML = aiIncidents.map(i => `<option value="${esc(i.id)}">${esc(i.title)}</option>`).join('')
      if (aiIncidents.length) sel.value = aiIncidents[0].id
    }
    state.incidentId = aiIncidents[0]?.id || null
  } catch (err) {
    toast('加载事件失败：' + err.message, 'err')
  }
}

async function runAiParse() {
  const text = $('#aiDocText')?.value || ''
  if (!text.trim()) { toast('请先粘贴原文', 'err'); return }
  aiSetState('aiParseState', '解析中…')
  $('#aiParse').disabled = true
  try {
    const data = await api('/api/safety/ai/parse', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    })
    aiRenderParse(data)
    aiSetState('aiParseState', `完成：${(data.regulations || []).length} 部法规`)
    toast('AI 解析完成', 'ok')
  } catch (err) {
    aiSetState('aiParseState', '失败')
    toast('解析失败：' + err.message, 'err')
  } finally {
    $('#aiParse').disabled = false
  }
}

async function runAiReason() {
  const incidentId = $('#aiIncident')?.value || state.incidentId
  if (!incidentId) { toast('请选择事件', 'err'); return }
  aiSetState('aiReasonState', '推理中…')
  $('#aiReason').disabled = true
  try {
    const data = await api('/api/safety/ai/reason', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ incidentId }),
    })
    aiRenderReason(data)
    aiSetState('aiReasonState', `完成：${(data.hypotheses || []).length} 条假设`)
    toast('AI 推理完成', 'ok')
  } catch (err) {
    aiSetState('aiReasonState', '失败')
    toast('推理失败：' + err.message, 'err')
  } finally {
    $('#aiReason').disabled = false
  }
}

async function runAiVerify() {
  const incidentId = $('#aiIncident')?.value || state.incidentId
  if (!incidentId) { toast('请选择事件', 'err'); return }
  aiSetState('aiVerifyState', '验证中…')
  $('#aiVerify').disabled = true
  try {
    const data = await api('/api/safety/ai/verify', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ incidentId, hypotheses: state.hypotheses }),
    })
    aiRenderVerify(data)
    aiSetState('aiVerifyState', '完成')
    toast('AI 验证完成', 'ok')
  } catch (err) {
    aiSetState('aiVerifyState', '失败')
    toast('验证失败：' + err.message, 'err')
  } finally {
    $('#aiVerify').disabled = false
  }
}

function initAi() {
  if (aiInited) return
  aiInited = true
  const ta = $('#aiDocText')
  if (ta && !ta.value) ta.value = AI_SAMPLE
  $('#aiParse')?.addEventListener('click', runAiParse)
  $('#aiReason')?.addEventListener('click', runAiReason)
  $('#aiVerify')?.addEventListener('click', runAiVerify)
  $('#aiReloadIncidents')?.addEventListener('click', loadAiIncidents)
  $('#aiIncident')?.addEventListener('change', (e) => { state.incidentId = e.target.value; state.hypotheses = [] })
  loadAiIncidents()
}
